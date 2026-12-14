# Panel de administración (web privada)

Esta guía es para quien administra las licencias de SublimRebirth, sin necesidad de saber programar.
La segunda parte (**Despliegue**) es para quien instale el panel en el servidor.

> Estado: **instalado en srv01 el 2026-12-04** en `https://kuskatech-srv01.tail7485ba.ts.net:8443` (solo tailnet, Tailscale Serve).
> Contenedor `subliflow-license-admin-web-1`, imagen `subliflow-license:prod` (la anterior queda como `:prev`). Los pasos de abajo
> quedan como referencia para reinstalar o revertir.

## Qué es y quién puede entrar

Es una página web **privada**: solo se abre desde tus dispositivos conectados a Tailscale. No está en internet.
Tiene dos candados:

1. **Tu cuenta de Tailscale** debe estar en la lista de personas permitidas (`ADMIN_ALLOWED_LOGINS`). El servidor la lee
   de la cabecera `Tailscale-User-Login` que pone Tailscale Serve. Si no estás en la lista, solo verás "Acceso denegado".
2. **Tu contraseña de administrador.** Se pide al entrar. Tras 5 intentos fallidos se bloquea el acceso 15 minutos.

La sesión se cierra sola tras 30 minutos sin actividad. Usa siempre "Cerrar sesión" cuando termines.

## Qué hace cada pantalla

| Pantalla | Para qué sirve |
|---|---|
| **Inicio** | Cuántas licencias hay activas, vencidas, suspendidas y revocadas; las que vencen en 14 días; lo último que se hizo. |
| **Clientes** | Lista de clientes. Entra a uno para ver sus licencias o emitirle una nueva. Botón "Agregar cliente". |
| **Licencias** | Todas las licencias. Puedes buscar por nombre, correo, código (`lic_...`) o las últimas 4 letras de la clave, y filtrar por estado. |
| **Detalle de licencia** | Plan, periodo, vencimiento, estado, computadoras activadas (con su última conexión) y pagos. Desde aquí registras pagos, suspendes, reactivas, revocas, regeneras la clave o liberas una computadora. |
| **Planes** | Solo consulta: cuántas computadoras permite cada plan. |
| **Historial** | Registro de todo lo que se hizo, con fecha y quién lo hizo. No se puede editar. |

Por seguridad el panel **nunca muestra la clave completa** de una licencia ya emitida: solo el inicio y las últimas 4 letras.

## Cómo emitir una licencia

1. Si el cliente es nuevo: **Clientes → Agregar cliente** (nombre y correo).
2. **Licencias → Emitir licencia nueva** (o el botón dentro del cliente).
3. Elige el cliente, el plan y si paga mensual o anual. Deja vacía la fecha de vencimiento para que sea 30 días
   (mensual) o 365 días (anual) desde hoy, o elige una fecha concreta.
4. Pulsa **Emitir licencia**. Aparece la clave, por ejemplo `SUBF-XXXX-XXXX-XXXX-XXXX`.
5. Pulsa **Copiar clave** y envíasela al cliente **por un medio privado** (mensaje directo o correo personal).

**Importante:** la clave se muestra **una sola vez**. El sistema no la guarda, así que no se puede volver a ver. Si
recargas la página o te la pierdes, no hay forma de recuperarla: se emite otra licencia y se revoca la anterior.
El panel no deja emitir dos veces por error al recargar (te avisa y no crea otra).

## Regenerar clave (cliente que perdió su clave)

Por seguridad el sistema no guarda la clave completa, así que **no se puede recuperar** una clave perdida. Lo que sí se
puede es **cambiarla por una nueva** sin tocar nada más de la licencia:

1. Abre la licencia → **Regenerar clave**.
2. Lee el aviso, marca **Entiendo** y pulsa **Regenerar clave**.
3. Copia la clave nueva (se muestra **una sola vez**) y envíasela al cliente por un medio privado.

Úsalo cuando el cliente **perdió la clave** o cuando **la clave se filtró** (otra persona la vio). Qué pasa:

- La clave anterior **deja de funcionar de inmediato** (nadie podrá activar con ella).
- Las computadoras que **ya estaban activadas siguen funcionando** y no hay que activarlas otra vez.
- El plan, el vencimiento, los pagos y las computadoras no cambian. Queda anotado en el **Historial**.
- Si recargas la página de la clave nueva, no se vuelve a mostrar ni se cambia otra vez; tendrías que regenerarla de nuevo.
- No está disponible para licencias **revocadas**.

Desde la terminal: `licenses regenerate-key <código de licencia>`.

## Renovaciones (cuando el cliente paga)

1. Comprueba que el dinero llegó (transferencia, etc.).
2. Abre la licencia → **Registrar pago**.
3. Escribe el monto, la moneda (por ejemplo USD), una referencia (número de transferencia) y si cubre un mes o un año.
4. Al guardar, el vencimiento se extiende 30 o 365 días. Si la licencia aún no había vencido, se suma al vencimiento
   actual; si ya venció, se cuenta desde hoy. El programa del cliente se actualiza solo en su próxima renovación.

## Suspender, reactivar y revocar

- **Suspender**: pausa la licencia (por ejemplo, falta de pago). Se puede **reactivar** después.
- **Revocar**: termina la licencia para siempre. **No se puede deshacer.** Si el cliente vuelve, se emite una licencia nueva.
- Antes de ejecutar cualquiera de las tres, el panel pide una confirmación (en revocar, además, marcar una casilla).
- El efecto llega al programa del cliente cuando este renueva su permiso (hasta unos 7 días como máximo).

## Anonimizar cliente (pedido de borrado de datos)

Úsalo cuando una persona pide que borremos sus datos personales (ver la política de privacidad). En la ficha del cliente pulsa
**Anonimizar cliente**; el panel pide confirmación y marcar una casilla. **No se puede deshacer.**

- El nombre y el correo pasan a `Cliente anonimizado` y `anon-<número>@invalid`; también se limpian el correo guardado en los
  pedidos de Polar, los nombres de las computadoras y las claves pendientes de mostrar.
- Todas sus licencias quedan **revocadas** y sus computadoras liberadas.
- Los pagos se conservan (monto, fecha, referencia, período), sin datos personales, por obligaciones contables.
- Queda una fila `customer.anonymized` en la auditoría. Repetirlo no hace nada.
- Si la misma persona vuelve a registrarse con ese correo, se crea un cliente nuevo.
- Desde la terminal: `docker compose run --rm admin customers anonymize <id>`. Si tenía una suscripción activa, cancélala aparte en Polar.

## Cambio de computadora

Cada plan permite un número de computadoras (Individual: 1, Taller: 3). Si el cliente cambia de PC:

1. Abre su licencia y mira la tabla **Computadoras**.
2. En la computadora vieja pulsa **Liberar (cambio de PC)** y confirma.
3. Dile al cliente que active la licencia en la computadora nueva con la misma clave.

## Si olvidaste la contraseña

No hay "recuperar contraseña" por correo. Se genera una nueva con el comando del paso 2 del despliegue, se reemplaza el
archivo y se reinicia el servicio `admin-web`.

---

# Despliegue en el servidor (propuesta, NO ejecutado)

Estado: **NO ejecutado**. No se ha tocado ningún servidor. Requiere `sudo` y aprobación explícita del dueño.
Todo se hace sobre el servidor `kuskatech-srv01` con el proyecto Compose `subliflow-license` ya descrito en
[DEPLOY-SRV01-PLAN.md](DEPLOY-SRV01-PLAN.md). La API pública, el túnel de Cloudflare y los demás contenedores **no se tocan**.

## Qué se agrega

- Servicio Compose `admin-web` (misma imagen que la API): escucha solo en `127.0.0.1:8081` del servidor, sistema de
  archivos de solo lectura, sin privilegios extra, con rotación de logs.
- Comparte el volumen de la base de datos (`license_data`). **No** monta las llaves de firma (`license_keys`): emitir una
  licencia no firma nada. Sí necesita el *pepper* (para guardar el hash de las claves nuevas).
- Se publica en la red privada con **Tailscale Serve** en un puerto HTTPS aparte (8443). El túnel de Cloudflare solo
  apunta a `api:8080` y no cambia. **Nunca** actives Tailscale Funnel para este panel.

## Archivos del servidor

| Ruta | Dueño / permisos | Contenido |
|---|---|---|
| `/etc/subliflow-license/admin-password-hash` | `10001:10001`, `0400` | hash scrypt de tu contraseña (no la contraseña) |
| `/etc/subliflow-license/admin-session-secret` | `10001:10001`, `0400` | secreto aleatorio para firmar sesiones (>= 32 bytes) |
| `/etc/subliflow-license/admin-web.env` | `root`, `0600` | `ADMIN_ALLOWED_LOGINS=...` y opciones sin secretos |

El contenedor corre como el usuario `10001`; por eso los secretos son suyos con modo `0400`.

## Pasos propuestos (S = requiere sudo)

1. **Copiar el código y construir la imagen** (igual que en el plan principal):
   `docker build --target runtime -t subliflow-license:prod .`
2. **(S) Crear el hash de la contraseña.** La contraseña se escribe en el terminal sin mostrarse (dos veces, mínimo 12
   caracteres) y el comando imprime **solo** la línea del hash:
   ```bash
   cd /opt/kuskatech/clients/subliflow-license
   sudo docker compose -f docker-compose.yml -f docker-compose.srv01.yml run --rm admin admin-password-hash
   ```
   Copia la línea que empieza con `scrypt$` y guárdala sin que quede en el historial del shell:
   ```bash
   sudo install -m 0400 -o 10001 -g 10001 /dev/null /etc/subliflow-license/admin-password-hash
   sudo tee /etc/subliflow-license/admin-password-hash >/dev/null   # pega la línea, Enter, Ctrl-D
   ```
3. **(S) Crear el secreto de sesión** sin mostrarlo:
   ```bash
   sudo sh -c 'umask 077; openssl rand -hex 32 > /etc/subliflow-license/admin-session-secret'
   sudo chown 10001:10001 /etc/subliflow-license/admin-session-secret
   sudo chmod 0400 /etc/subliflow-license/admin-session-secret
   ```
4. **(S) Crear `admin-web.env`** (sin secretos). Tu login de Tailscale es el que aparece en la consola de administración
   de Tailscale (normalmente tu correo):
   ```bash
   sudo sh -c 'umask 077; printf "ADMIN_ALLOWED_LOGINS=tu-correo@ejemplo.com\nADMIN_SESSION_IDLE_SECONDS=1800\n" > /etc/subliflow-license/admin-web.env'
   ```
5. **(S) Levantar el servicio** y comprobar:
   ```bash
   sudo docker compose -f docker-compose.yml -f docker-compose.srv01.yml up -d admin-web
   sudo docker inspect --format '{{.State.Health.Status}}' subliflow-license-admin-web-1
   curl -s http://127.0.0.1:8081/health          # {"status":"ok"}
   curl -si http://127.0.0.1:8081/ | head -1     # HTTP/1.1 403 (sin cabecera Tailscale-User-Login, es lo correcto)
   ```
   Si arranca y se detiene solo, mira `docker compose ... logs admin-web`: en producción el servicio **se niega a
   arrancar** si falta el hash, el secreto de sesión (< 32 bytes) o la lista de logins.
6. **(S) Publicar con Tailscale Serve** en un puerto aparte (cambia la configuración de Tailscale; es aditivo y reversible):
   ```bash
   sudo tailscale serve --bg --https=8443 http://127.0.0.1:8081
   sudo tailscale serve status
   ```
   Se abre en `https://kuskatech-srv01.<tu-tailnet>.ts.net:8443`. Tailscale Serve añade la cabecera
   `Tailscale-User-Login` con tu identidad; el panel la usa para la lista de personas permitidas.
7. **Probar desde tu Mac** (conectada a Tailscale): abrir la URL, entrar con la contraseña, agregar un cliente de
   prueba y emitir una licencia de prueba. Revoca la licencia de prueba al terminar.

## Reversa

- Quitar la publicación: `sudo tailscale serve --https=8443 off` (solo ese puerto; sin `reset`).
- Detener el panel: `sudo docker compose -f docker-compose.yml -f docker-compose.srv01.yml stop admin-web` y luego `rm -f admin-web`.
  Nunca uses `down -v` (borraría los volúmenes con la base de datos).
- Opcional: borrar `/etc/subliflow-license/admin-password-hash`, `admin-session-secret` y `admin-web.env`.
- La API, el túnel y los respaldos no cambian en ningún paso, así que no hay nada más que revertir.

## Probarlo en local (Docker, sin instalar nada en el Mac)

```bash
# 1) hash de una contraseña de prueba (se pide dos veces; imprime solo la línea del hash)
docker compose run --rm admin admin-password-hash
# 2) crea .env.admin-web (está en .gitignore) con la lista de logins y el hash. Un hash no contiene `$` problemáticos
#    para env_file, pero si tu copia de Compose los interpreta, duplica cada `$` como `$$`:
#    ADMIN_ALLOWED_LOGINS=dev@example.com
#    (el hash por archivo: ADMIN_PASSWORD_HASH_FILE=/ruta/dentro/del/contenedor, montado con un volumen propio)
docker compose up -d admin-web
curl -si http://127.0.0.1:8081/health
```

Sin hash configurado, en desarrollo el panel abre pero nadie puede entrar (útil solo para ver que arranca).

En desarrollo (`APP_ENV=dev`) el servicio acepta cualquier petición como el primer login permitido
(`ADMIN_TRUST_TAILSCALE_HEADERS=false`, por defecto en el compose base; para probar la regla de Tailscale: `ADMIN_TRUST_TAILSCALE_HEADERS=true docker compose up -d admin-web`); en producción `false` está prohibido.

## Variables de configuración

| Variable | Valor por defecto | Significado |
|---|---|---|
| `ADMIN_ALLOWED_LOGINS` | (obligatoria) | Lista separada por comas de logins de Tailscale permitidos. |
| `ADMIN_PASSWORD_HASH_FILE` | (obligatoria en prod) | Archivo con el hash `scrypt$N$r$p$sal$hash`. |
| `ADMIN_SESSION_SECRET_FILE` | (obligatoria en prod) | Archivo con el secreto de sesión, mínimo 32 bytes. |
| `ADMIN_SESSION_IDLE_SECONDS` | `1800` | Minutos sin actividad (en segundos) antes de pedir la contraseña otra vez. |
| `ADMIN_TRUST_TAILSCALE_HEADERS` | `true` | Confiar en la cabecera de Tailscale. Solo `false` en desarrollo local. |
