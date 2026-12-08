# Prueba de licencias en el panel de Illustrator

Guía para probar la pestaña **Licencia** del panel SublimRebirth contra el servidor de licencias público `https://licencias.sublimrebirth.com` (srv01 detrás de un túnel de Cloudflare). El equipo de prueba ya **no** necesita Tailscale.
Nada de esto se ha probado todavía dentro de Illustrator: esta guía es justamente para hacerlo. Anota qué falla.

## 1. Configurar la dirección del servidor (una sola vez)

La dirección vive en **un solo archivo**: `panel/license-config.js`.

Ya viene configurada: `apiBase: 'https://licencias.sublimrebirth.com'`.

1. Si algún día cambia la dirección, edita `apiBase` en `panel/license-config.js` (sin barra final).
2. En `panel/index.html`, en la etiqueta `Content-Security-Policy`, pon **el mismo origen** en `connect-src`.
   `tests/license-ui.test.cjs` comprueba que ambos coincidan.
3. Para pruebas internas por Tailscale sigue disponible `https://kuskatech-srv01.tail7485ba.ts.net` (solo dentro del tailnet).

El panel solo contiene claves **públicas** (clave de firma del servidor `k4374a663`). Nunca pongas secretos en esos archivos.

## 2. Instalar el panel

En Windows, con Illustrator cerrado y tus documentos guardados:

```powershell
powershell -ExecutionPolicy Bypass -File tools/install-panel.ps1
```

Copia todo `panel/` (incluida la carpeta `vendor/`). Abre Illustrator y ve a Ventana > Extensiones > SublimRebirth.
La máquina debe tener Tailscale conectado y con acceso a srv01.

## 3. Emitir una licencia de prueba (la hace el administrador, en el servidor)

```bash
docker compose run --rm admin customers add --name "Prueba" --email prueba@example.com
docker compose run --rm admin licenses issue --customer <id> --plan individual --period monthly --expires +30d
```

La clave `SUBF-XXXX-XXXX-XXXX-XXXX` se muestra una sola vez. El plan `individual` permite 1 equipo (útil para la prueba de límite).

## 4. Pasos de prueba

| # | Qué hacer | Resultado esperado |
|---|---|---|
| 1 | Abrir el panel en un equipo sin activar | Abre en **Licencia**, con el aviso “Este equipo no está activado”. Moldes, Plantilla, Vista previa y Pedidos se ven pero no se pueden abrir. Los menús de Illustrator siguen disponibles para abrir, guardar y exportar. |
| 2 | Escribir una clave inválida y pulsar **Activar** | “La clave de licencia no es válida…” |
| 3 | Escribir la clave real (y opcionalmente un nombre del equipo) y **Activar** | “Licencia activada…”; se habilitan las demás pestañas sin salir de **Licencia**. Se ven los datos de activación y se borra la clave del campo. |
| 4 | Cerrar y reabrir el panel | Sigue activo; se comprueba en segundo plano al abrir. |
| 5 | **Comprobar ahora** | “Licencia comprobada correctamente.” |
| 6 | Desconectar Tailscale y pulsar **Comprobar ahora** | “Sin conexión…: puedes seguir trabajando hasta <fecha>”. Todo sigue funcionando. Reconecta y comprueba: vuelve a “Licencia activa”. |
| 7 | **Desactivar este equipo** | “Equipo desactivado”; solo queda disponible **Licencia**. |
| 8 | Límite: activar el mismo plan en una segunda máquina sin desactivar la primera | “Se alcanzó el límite de equipos… Libera otro equipo…” (con las etiquetas). Desactiva en la primera y reintenta. |
| 9 | Cambiar la hora de Windows a un día anterior | “El reloj de este equipo es incorrecto…”; corrige la hora y pulsa Comprobar. |
| 10 | El administrador suspende o revoca la licencia y pulsas **Comprobar ahora** | Se indica si fue suspendida o revocada y qué hacer; solo queda disponible **Licencia**. |

Una operación que ya está en curso no se interrumpe. Comprueba también que a 330 y 380 px se puedan leer los avisos y los campos, y que la tabla se pueda desplazar dentro de su propio contenedor.

## Diagnóstico de conexión desde Illustrator

Si **Activar licencia** muestra el aviso de conexión, pulsa **Probar conexión** en la misma pestaña. No hace falta escribir una clave: el botón hace un solo `GET /v1/keys` desde el panel CEP, sin cuerpo, firma ni datos de licencia o del equipo. No activa ni renueva la licencia.

- **HTTP 200 (solo GET)**: el panel pudo leer la respuesta al GET. No confirma que el POST de activación ni su comprobación previa de CORS funcionen.
- **Otro HTTP** (por ejemplo, 403 o 502): el panel pudo leer ese estado.
- **Sin respuesta legible**: el panel no recibió un estado HTTP visible. El mensaje no distingue entre bloqueo de CORS, TLS u otro problema de red.
- **Tiempo de espera agotado**: el panel no obtuvo una respuesta a tiempo. No reintenta automáticamente.

Si también aparece una línea **Activación (POST)**, comparte con soporte solo esa línea y el resultado de **Probar conexión**. La línea del POST corresponde al último intento de activación y se borra al iniciar otro. No compartas la clave, identificadores del equipo, cabeceras ni cuerpos. Si Uvicorn tiene desactivado el registro de acceso, que no aparezca una línea nueva en sus logs no demuestra que la petición no haya llegado.

## 4b. Cómo se ve la pestaña Licencia (diseño amigable)

Pensada para personal sin conocimientos técnicos: una sola columna, botones grandes y mensajes en lenguaje sencillo.

- **Sin activar**: tarjeta de bienvenida con 3 pasos (copia tu clave del correo, pégala, pulsa Activar). El campo de clave pasa a mayúsculas y da formato solo (`SUBF-XXXX-XXXX-XXXX-XXXX`), acepta pegar con espacios, guiones o minúsculas, y avisa “Faltan N caracteres” o “La clave debe empezar por SUBF”. **Activar licencia** se habilita solo con la clave completa; Enter también activa. “Opcional: nombre del equipo” está plegado.
- **Activada**: etiqueta de color con icono (verde Activa; ámbar Sin conexión o Requiere conexión; rojo Vencida, Suspendida o Revocada), plan, “Vence el <fecha>”, “Quedan N días”, equipos permitidos y “Comprobada hace N min”. Cada problema muestra una explicación corta y un solo botón recomendado.
- **Desactivar este equipo** pide confirmación en la misma pantalla (Confirmar / Cancelar), sin ventanas emergentes.
- Los botones muestran “Activando…”, “Comprobando…” o “Desactivando…” y se desactivan mientras trabajan; el resultado se anuncia en una zona `aria-live`.
- Siempre visible: “Tus archivos y diseños nunca se envían. Sin licencia puedes abrir, guardar y exportar tu trabajo.”
- **Detalles para soporte** (plegado): clave enmascarada, id corto del equipo, versión y último código de error, con botón **Copiar detalles**.

```
 SIN ACTIVAR                            ACTIVADA
+------------------------------+      +------------------------------+
| Activa tu licencia           |      | [ok] Activa                  |
| 1. Copia tu clave del correo |      | Individual                   |
| 2. Pégala aquí               |      | Vence el 15 de diciembre...  |
| 3. Pulsa Activar             |      | Quedan 20 días               |
| Clave de licencia            |      | Equipos permitidos: 1        |
| [SUBF-ABCD-EF            ]   |      | Comprobada hace 5 min        |
| Faltan 8 caracteres.         |      | [   Comprobar ahora       ]  |
| > Opcional: nombre del equipo|      | [ Desactivar este equipo  ]  |
| [  Activar licencia (gris) ] |      +------------------------------+
+------------------------------+
 Tus archivos y diseños nunca se envían...
 > Detalles para soporte
```

Comprobar al probar (pasos 1-10 de la tabla): los mensajes ahora son los de arriba; en el paso 8 (límite de equipos) se explica cómo liberar otro equipo o escribir a soporte, y en el paso 9 aparece “Revisa la fecha y hora de Windows”.
Pendiente de verificar en Illustrator CC 2017 (CEP 7): el aspecto real (tamaños, colores, iconos Unicode ✓ ⚠ × ℹ en la fuente del panel), el foco con teclado y que “Copiar detalles” funcione.

## 5. Lo que NO está verificado (probar y reportar)

- Que CEP 7 / Chromium de Illustrator CC 2017 acepte el certificado TLS de Cloudflare.
- Si CEP 7 aplica CORS a las llamadas XHR del panel (origen `null` desde `file://`). El servidor responde CORS en `/v1/*` por si acaso (`CORS_ALLOW_ORIGINS`, por defecto `null`).
- Que `localStorage` del panel persista entre sesiones (si no, habría que reactivar al abrir).
- La versión real de Chromium en CEP 7 y que `XMLHttpRequest`, `crypto.getRandomValues` y `Uint8Array` funcionen como se espera.
- Rendimiento de tweetnacl (JavaScript puro) al firmar y verificar; confirmar que no congela el panel.
- Que Illustrator no muestre diálogos de seguridad al contactar `licencias.sublimrebirth.com`.

Limitación conocida: la clave privada del equipo vive en `localStorage`; quien copie los datos del panel podría reutilizar la licencia.
