# Prueba de licencias en el panel de Illustrator

Guía para probar la pestaña **Licencia** del panel SubliFlow contra el servidor de licencias (srv01, por Tailscale).
Nada de esto se ha probado todavía dentro de Illustrator: esta guía es justamente para hacerlo. Anota qué falla.

## 1. Configurar la dirección del servidor (una sola vez)

La dirección vive en **un solo archivo**: `panel/license-config.js`.

1. Averigua el nombre MagicDNS de srv01 (`tailscale status` o la consola de Tailscale), por ejemplo `kuskatech-srv01.tuRed.ts.net`.
2. En `panel/license-config.js` cambia `apiBase` (sin barra final): `https://kuskatech-srv01.<tu-red>.ts.net`.
3. En `panel/index.html`, en la etiqueta `Content-Security-Policy`, pon **el mismo origen** en `connect-src`.
   `tests/license-ui.test.cjs` comprueba que ambos coincidan.
4. Mientras quede el marcador `TAILNET`, la vista Licencia muestra un aviso y la activación dará “servicio no disponible”.

El panel solo contiene claves **públicas** (clave de firma del servidor `k4374a663`). Nunca pongas secretos en esos archivos.

## 2. Instalar el panel

En Windows, con Illustrator cerrado y tus documentos guardados:

```powershell
powershell -ExecutionPolicy Bypass -File tools/install-panel.ps1
```

Copia todo `panel/` (incluida la carpeta `vendor/`). Abre Illustrator y ve a Ventana > Extensiones > SubliFlow.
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
| 1 | Abrir la pestaña **Licencia** sin activar | “Este equipo no está activado.” Las funciones de producción (Revisar pedido, Generar, Vista previa, asignar) abren esta pestaña con un aviso. Abrir, guardar y exportar siguen funcionando. |
| 2 | Escribir una clave inválida y pulsar **Activar** | “La clave de licencia no es válida…” |
| 3 | Escribir la clave real (y opcionalmente un nombre del equipo) y **Activar** | “Licencia activada…”; se ven plan, vencimiento y “Funciona sin conexión hasta”. La clave se borra del campo. |
| 4 | Cerrar y reabrir el panel | Sigue activo; se comprueba en segundo plano al abrir. |
| 5 | **Comprobar ahora** | “Licencia comprobada correctamente.” |
| 6 | Desconectar Tailscale y pulsar **Comprobar ahora** | “Sin conexión…: puedes seguir trabajando hasta <fecha>”. Todo sigue funcionando. Reconecta y comprueba: vuelve a “Licencia activa”. |
| 7 | **Desactivar este equipo** | “Equipo desactivado”; las funciones de producción se bloquean. |
| 8 | Límite: activar el mismo plan en una segunda máquina sin desactivar la primera | “Se alcanzó el límite de equipos… Libera otro equipo…” (con las etiquetas). Desactiva en la primera y reintenta. |
| 9 | Cambiar la hora de Windows a un día anterior | “El reloj de este equipo es incorrecto…”; corrige la hora y pulsa Comprobar. |
| 10 | El administrador suspende o revoca la licencia y pulsas **Comprobar ahora** | Mensaje de licencia suspendida/revocada; producción bloqueada. |

Una operación que ya está en curso nunca se interrumpe; el bloqueo solo aplica a operaciones nuevas.

## 5. Lo que NO está verificado (probar y reportar)

- Que CEP 7 / Chromium de Illustrator CC 2017 acepte el certificado TLS de Let's Encrypt de Tailscale.
- Si CEP 7 aplica CORS a las llamadas XHR del panel (origen `null` desde `file://`). El servidor responde CORS en `/v1/*` por si acaso (`CORS_ALLOW_ORIGINS`, por defecto `null`).
- Que `localStorage` del panel persista entre sesiones (si no, habría que reactivar al abrir).
- La versión real de Chromium en CEP 7 y que `XMLHttpRequest`, `crypto.getRandomValues` y `Uint8Array` funcionen como se espera.
- Rendimiento de tweetnacl (JavaScript puro) al firmar y verificar; confirmar que no congela el panel.
- Que Illustrator no muestre diálogos de seguridad al contactar un dominio `.ts.net`.

Limitación conocida: la clave privada del equipo vive en `localStorage`; quien copie los datos del panel podría reutilizar la licencia.
