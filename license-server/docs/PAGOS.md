# Pagos en línea (Polar), descargas y plan gratis: guía del operador

Estado: **código listo y probado en local; NO ejecutado contra Polar real ni desplegado en srv01.**
Flujo: el cliente paga en Polar -> Polar llama al webhook firmado -> el servidor crea la licencia y guarda la clave
**cifrada** 24 h -> Polar redirige a `https://sublimrebirth.com/gracias?checkout_id=...` -> la página llama a
`GET /v1/checkout/claim` y muestra la clave **una sola vez** más el botón de descarga. Polar además envía su propio recibo
por correo. (Sin correo propio todavía: si el cliente cierra la página antes de copiar la clave, escríbele y usa
`regenerate-key`, ver `PRIMERAS-LICENCIAS.md`.)

## 1. Crear la organización y los productos en Polar (primero en sandbox)

1. Cuenta de pruebas en <https://sandbox.polar.sh> (aparte de la de producción) y crea una organización.
2. Productos (Products -> New): uno por plan y periodo, p. ej. `Individual mensual` (suscripción, mensual),
   `Individual anual` (suscripción, anual), y los de pago único si los quieres (`billing: one_time`).
3. Copia el **Product ID** de cada uno (UUID).
4. En cada producto/enlace de checkout fija la **Success URL**:
   `https://sublimrebirth.com/gracias?checkout_id={CHECKOUT_ID}` (Polar sustituye `{CHECKOUT_ID}`).
5. Webhook: Settings -> Webhooks -> Add endpoint
   - URL: `https://licencias.sublimrebirth.com/v1/webhooks/polar`, formato **Raw**.
   - Eventos: `order.paid`, `order.refunded`, `subscription.canceled`, `subscription.revoked` (otros se ignoran sin error).
   - Genera el secreto (`whsec_...`) y guárdalo según la sección 3. Se ve **una vez**.
6. Para producción repite todo en <https://polar.sh> (IDs y secreto distintos). Los endpoints de sandbox usan
   `sandbox-api.polar.sh`; el servidor no llama a Polar, solo recibe webhooks, así que no cambia nada en el código.

Firma: los secretos nuevos de Polar (desde el 8-sep-2026) usan Standard Webhooks; los anteriores usan el esquema HMAC
propio de Polar. El servidor acepta ambos. Tolerancia de reloj 5 min; un `webhook-id` repetido no se reprocesa.

## 2. Mapa de productos (no está en el código)

JSON `{ "<product_id de Polar>": {"plan_code": ..., "period": "month"|"year", "billing": "subscription"|"one_time"} }`.
`plan_code` debe existir (`individual`, `workshop`, o uno creado con el CLI de admin). Ejemplo (IDs inventados):

```json
{
  "11111111-aaaa-bbbb-cccc-000000000001": {"plan_code": "individual", "period": "month", "billing": "subscription"},
  "11111111-aaaa-bbbb-cccc-000000000002": {"plan_code": "individual", "period": "year",  "billing": "subscription"},
  "11111111-aaaa-bbbb-cccc-000000000003": {"plan_code": "workshop",   "period": "month", "billing": "subscription"}
}
```

Variables: `POLAR_PRODUCT_MAP` (JSON en línea) o `POLAR_PRODUCT_MAP_FILE` (ruta; es lo que usa srv01). Si llega un pago de
un producto que no está en el mapa, el webhook responde `422`: Polar lo marca como entrega fallida y reintenta; corrige el
mapa, reinicia `api` y reenvía el evento desde el panel de Polar. Queda una fila `polar.unmapped_product` en la auditoría.

Reglas: licencia nueva = fin de periodo (o ahora + 30/365 días) **+ 3 días de gracia** (`LICENSE_GRACE_SECONDS`).
Renovación (`subscription_cycle`) o recompra única del mismo producto por el mismo correo: se extiende la licencia existente,
sin clave nueva. Reembolso = licencia **revocada** (coincide con la política de reembolso). `subscription.revoked` = suspendida.
`subscription.canceled` no hace nada: la licencia vence sola.

## 3. Secretos en srv01 (los escribe el dueño, nunca Claude ni Git)

```bash
sudo install -d -m 0755 /etc/subliflow-license
read -rs -p "Secreto del webhook de Polar (whsec_...): " S; echo
printf '%s' "$S" | sudo tee /etc/subliflow-license/polar-webhook-secret >/dev/null; unset S
openssl rand -base64 48 | sudo tee /etc/subliflow-license/download-link-secret >/dev/null
sudoedit /etc/subliflow-license/polar-products.json        # el mapa de la sección 2
sudo chown 10001 /etc/subliflow-license/{polar-webhook-secret,download-link-secret,polar-products.json}
sudo chmod 0400 /etc/subliflow-license/{polar-webhook-secret,download-link-secret,polar-products.json}
```

Compose se niega a arrancar si falta un archivo de secreto: créalos (aunque `polar-*` queden vacíos) antes del `up`.
En `/etc/subliflow-license/api.env` (no secreto) añade:

```
POLAR_ENABLED=true
# PUBLIC_BASE_URL ya está fijado en docker-compose.srv01.yml (el `environment:` base ganaría a api.env)
# opcional: ALLOWED_ORIGINS=https://sublimrebirth.com,https://www.sublimrebirth.com   (ese es el valor por defecto)
```

Sin `POLAR_ENABLED=true` el endpoint del webhook responde 404. Si falta `download-link-secret` en archivo, el código derivaría
la clave del pepper, pero en srv01 el compose siempre monta el archivo. Cambiar `download-link-secret` invalida los enlaces
ya emitidos (caducan a las 24 h de todos modos). La clave que se muestra en la página se cifra con una clave derivada del pepper.

Privacidad: el `checkout_id` viaja en la URL de la página de gracias y de `/v1/checkout/claim?checkout_id=...`. El servidor
no lo guarda (solo un hash con clave) ni lo registra (uvicorn corre con `--no-access-log`). Revisa que cloudflared/Cloudflare
no guarde query strings en tus logs si los activas.

## 4. Subir el instalador y `downloads.json`

Directorio del host (montado de solo lectura en el contenedor como `/srv/downloads`):
`/opt/kuskatech/clients/subliflow-license/downloads` (legible por el uid 10001, p. ej. `chmod 0755` dir y `0644` archivos).

```bash
# Subshell: el cd no afecta al resto de la sesión (los comandos de Compose se ejecutan desde la carpeta de los compose files).
(
  cd /opt/kuskatech/clients/subliflow-license/downloads
  # copia el .exe (scp/rsync desde tu Windows; NO va a Git)
  sha256sum SublimRebirth-0.9.3-Illustrator-2023-Piloto.exe
  cat > downloads.json <<'JSON'
{"latest": {"version": "0.9.3", "file": "SublimRebirth-0.9.3-Illustrator-2023-Piloto.exe",
            "sha256": "<pega el sha256 de arriba>", "illustrator": "2023"}}
JSON
)
# Desde la carpeta que contiene docker-compose.yml y docker-compose.srv01.yml:
RESTARTED_AT=$(date -u +%Y-%m-%dT%H:%M:%SZ)   # antes del reinicio: solo cuentan las líneas posteriores
docker compose -f docker-compose.yml -f docker-compose.srv01.yml restart api
docker compose -f docker-compose.yml -f docker-compose.srv01.yml logs --since "$RESTARTED_AT" api \
  | grep -Ei "no downloads manifest|installer is not servable|does not match its manifest"
```

El `grep` mira solo lo posterior al reinicio y debe salir **vacío**: cualquier línea (`no downloads manifest/latest entry`, `latest installer is not servable`,
`does not match its manifest sha256`) indica que el manifiesto falta o que el instalador no coincide o no se puede leer.
Como confirmación final, genera un enlace desde el registro gratis (sección 6) y comprueba que la descarga responde `200`.

Si el hash del archivo no coincide con el manifiesto el servidor **se niega a servirlo** (`503 downloads_unavailable`).
Para una nueva versión: sube el archivo nuevo, actualiza `downloads.json` y listo (no hace falta reiniciar; el hash se
revalida cuando cambia el archivo). Los enlaces duran 24 h; se emiten al reclamar la compra y en el registro gratis.

**Al publicar una versión nueva, conserva la anterior.** Un enlace firmado solo se sirve si su archivo sigue en el manifiesto.
Mueve la entrada vieja a `"previous"` (cualquier clave con `file` y `sha256` sirve) y **deja el archivo viejo en disco al
menos 24 h** (lo que dura el enlace); pasado ese plazo puedes quitar `previous` y borrar el archivo. Sigue valiendo la
verificación del hash para cada entrada. Si el instalador existe pero no se puede leer, el servidor arranca igual y responde
`503 downloads_unavailable` a esa descarga.

```json
{"latest":   {"version": "0.9.4", "file": "SublimRebirth-0.9.4-Illustrator-2023-Piloto.exe", "sha256": "...", "illustrator": "2023"},
 "previous": {"version": "0.9.3", "file": "SublimRebirth-0.9.3-Illustrator-2023-Piloto.exe", "sha256": "...", "illustrator": "2023"}}
```

**De dónde sale el período.** En una suscripción, el período (`monthly`/`annual`) de la licencia y del pago es el
`recurring_interval` (`month`/`year`) que Polar envía en la suscripción del pedido, no el del mapa. Si no coinciden, la
licencia se entrega igual con el período de Polar y queda una fila `polar.period_mismatch` en la auditoría (producto, período
del mapa y de Polar) más un aviso WARNING en el log: es la señal de que el mapa tiene un ID cruzado; corrígelo y reinicia `api`.
Los productos de pago único siguen usando el período del mapa.

**Protocolo de reembolso.** Reembolsa siempre sobre la **orden** en Polar: eso dispara `order.refunded` y la licencia queda
revocada. Después cancela la suscripción de inmediato en Polar (si no, seguirá cobrando). Para una solicitud de borrado de
datos usa `docker compose run --rm admin customers anonymize <id>` (o el botón del panel): reemplaza nombre y correo por datos
genéricos, revoca sus licencias y conserva los pagos; los datos que viven en Polar se borran desde el panel de Polar.

## 5. Probar en sandbox antes de abrir al público

1. Tarjeta de prueba de Polar en el checkout de sandbox; comprueba que la página `/gracias` muestra la clave y el botón.
2. En Polar -> Webhooks -> la entrega debe figurar `200`. `GET /v1/checkout/claim` de nuevo debe dar `410 already_claimed`.
3. Reembolsa la orden de prueba: la licencia debe quedar `revoked` (admin web o `docker compose run --rm admin licenses list`).
4. Antes de desplegar, haz un respaldo de la base SQLite (ver `DEPLOY.md`). Las migraciones `004_polar_checkout.sql` y `005_polar_ordering.sql` se
   aplica sola al arrancar.

## 6. Plan gratis (`POST /v1/free/signup`)

La landing envía `{"email": "...", "website": ""}` (`website` es el campo trampa oculto). Una licencia gratis por correo:
la segunda vez responde `409 already_registered` y no revela la clave (el dueño puede usar `regenerate-key`). Límites:
5 registros/hora por IP y 3/hora por correo (`FREE_SIGNUP_IP_PER_HOUR`, `FREE_SIGNUP_EMAIL_PER_HOUR`).
Contrato completo en `API.md`.
