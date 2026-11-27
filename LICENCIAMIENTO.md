# Licencias comerciales: arquitectura propuesta

El panel actual es una extensión de desarrollo y no tiene control de licencias. Copiar sus archivos permite instalarlo en otros equipos con el entorno de desarrollo configurado. La firma del instalador y la ofuscación no sustituyen un servicio de activación.

## Esquema recomendado

1. El cliente recibe una clave de licencia o inicia sesión.
2. El panel solicita una activación a un servidor HTTPS. El servidor controla plan, vencimiento y número de equipos permitidos.
3. La activación se asocia a una identidad de instalación/equipo; hay que definir una huella estable y cómo resolver reinstalaciones, clonación y cambios de hardware. Un UUID local por sí solo es copiable.
4. El servidor devuelve un permiso firmado con fecha de expiración, funciones habilitadas y referencia de activación. La clave privada de firma permanece exclusivamente en el servidor.
5. El cliente verifica el permiso con la clave pública y lo renueva periódicamente. Se define un plazo sin internet para no interrumpir pedidos ante una caída temporal.
6. El comprador puede liberar un equipo y activar otro dentro del límite contratado. Se contemplan recuperación de equipos dañados, revocación, prueba y expiración.

Copiar el panel no debería conceder otra activación válida. Sin embargo, el código ejecutado en el equipo del cliente puede modificarse: no puede garantizarse protección absoluta. Los controles solo en HTML/JSX son especialmente fáciles de retirar. Para mayor resistencia se evalúa un componente compilado o funciones de valor ejecutadas en el servidor, considerando soporte de Illustrator y necesidad de trabajar sin internet.

## Distribución

Entregar un paquete ZXP firmado e instalador probado, con actualizaciones verificadas. La configuración PlayerDebugMode de desarrollo no es el método de instalación para clientes. La firma ayuda a verificar el paquete; no impide por sí sola copiarlo ni sustituye las activaciones.

## Antes de implementar el servicio

Definir licencia por compra o suscripción; uno o varios equipos; período sin conexión; política de traslado y recuperación; versiones de Illustrator compatibles; infraestructura propia o proveedor de licencias. No se ha contratado ni desplegado ningún servicio.

No incluir claves privadas, secretos administrativos ni claves de firma en el panel. Evitar registrar diseños y listas de jugadores: no son necesarios para activar una licencia. Un fallo de licencia no debe borrar documentos ni impedir guardar trabajo existente.

Referencias primarias consultadas:

- [Adobe: empaquetado y firma CEP](https://github.com/Adobe-CEP/Getting-Started-guides/blob/master/Package%20Distribute%20Install/readme.md).
- [Keygen: activación de equipos](https://keygen.sh/docs/activating-machines/).
- [Keygen: licencias firmadas y verificación sin conexión](https://keygen.sh/docs/api/cryptography/).

Son referencias de arquitectura; no se ha seleccionado proveedor.
