# Guía rápida: primeras licencias (uso local)

Esta guía es para ti (administrador). Todo se hace con Docker; nada se instala en tu Mac.
Importante: el servidor **todavía no está publicado** (sin dominio ni HTTPS). Esto sirve para pruebas locales.

## 1. Preparación (una sola vez)

```bash
cd license-server
cp .env.example .env     # edita LICENSE_KEY_PEPPER con un valor largo y secreto (no lo subas a git)
docker compose run --rm admin keys generate
docker compose up -d api
```

## 2. Registrar al cliente y emitir la licencia

```bash
docker compose run --rm admin customers add --name "Nombre Cliente" --email cliente@correo.com
docker compose run --rm admin licenses issue --customer 1 --plan individual --period monthly --expires +30d
```

- Planes: `individual` (1 equipo) y `workshop` (3 equipos). Se pueden cambiar con `admin plans set`.
- La clave `SUBF-XXXX-XXXX-XXXX-XXXX` se muestra **una sola vez**. Cópiala y envíala al cliente por un canal privado.
  El sistema no puede volver a mostrarla (solo guarda un hash).

## 3. Cuando el cliente paga

El cliente puede enviarte un comprobante, pero **eso no activa nada**. Tú verificas el pago y lo registras:

```bash
docker compose run --rm admin payments register --license lic_xxxxxxxxxxxxxxxx \
  --amount "30.00" --currency USD --reference "REF-123" --period monthly --verified-by tunombre
```

Esto extiende el vencimiento: 30 días (mensual) o 365 días (anual), contados desde el vencimiento actual, o desde hoy
si ya había vencido. Los precios no están en el código; tú decides cuánto cobras.

## 4. Operaciones frecuentes

| Situación | Comando |
|---|---|
| Ver licencias (claves enmascaradas) | `admin licenses list` / `admin licenses show lic_...` |
| Ver equipos activados | `admin activations list --license lic_...` |
| Suspender / reanudar / revocar | `admin licenses suspend|resume|revoke lic_...` |
| Regenerar clave (perdida o filtrada) | `admin licenses regenerate-key lic_...` (muestra la clave nueva una vez; las PC activadas siguen funcionando) |
| Liberar un equipo dañado | `admin activations release act_...` |
| Cliente cambia de PC | El cliente pulsa "Desactivar este equipo" y activa el nuevo; si no puede, tú liberas el equipo viejo. |
| Reinstalación o cambio de hardware | Cuenta como equipo nuevo: libera el anterior (o el cliente lo desactiva antes). |
| Ver historial | `admin audit tail -n 50` |
| Respaldo | `admin backup` |

(Todos con el prefijo `docker compose run --rm admin ...`.)

## 5. Qué esperar

- Suspender o revocar **no corta el programa al instante**: se aplica en la siguiente renovación del equipo. Un equipo sin
  internet sigue funcionando hasta que vence su permiso (máximo 7 días, nunca más allá del vencimiento de la licencia).
- Si el servidor no responde, el programa **no** invalida la licencia; solo deja de funcionar si el permiso offline caduca.
- Si el reloj del equipo está mal o se retrocede, el programa pedirá conectarse para renovar.
- Limitación conocida: la clave del equipo vive en un archivo; alguien con acceso total al equipo podría copiarla.
  La protección del sistema operativo está pendiente de evaluar.

## 6. Pendiente antes de vender de verdad

Publicar el servidor (dominio, túnel Cloudflare con nombre, HTTPS), probar desde otra computadora, respaldos fuera de
esta máquina e integrar el cliente en el panel. Ver `README.md` (tabla de estado).
