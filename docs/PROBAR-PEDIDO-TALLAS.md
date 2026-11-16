# Probar un pedido con moldes por talla

## Qué hace esta entrega

Lee `jugadores.csv`, elige los contornos reales de cada talla y genera un solo documento nuevo con varias mesas y acomodo rectangular. Las espaldas llevan nombre y dorsal editables. Se registraron XS, S, M, L, XL y XXL a partir del archivo `4. Manga Corta Cuello Redondo Hombre.ai`.

**Esta prueba utiliza moldes sin diseño. No aplica el arte azul de la muestra anterior y no es una salida de producción.** Los moldes nuevos tienen medidas diferentes de la muestra azul; no se estira ese diseño ni se cambia la escala de los contornos.

La configuración experimental usa frente, espalda, dos copias de manga y una tira: cinco piezas por uniforme. Las mangas son iguales, sin reflejo. La función de la tira, el número definitivo de piezas, la costura, el sangrado y las medidas físicas deben confirmarse antes de producción.

En la ventana de generación puedes elegir **Rápido**, **Ahorro de material** u **Ordenado por jugador**. El segundo cambia el orden de cálculo, pero conserva la identidad de cada pieza al colocarla; no mezcles piezas por mirar únicamente su posición.

## Paso a paso en Illustrator

1. Guarda tus cambios pendientes en los documentos que ya tengas abiertos.
2. Ve a **File > Scripts > Other Script… / Archivo > Secuencias de comandos > Otra secuencia de comandos…**.
3. Busca la carpeta `Plugin_ai/scripts` y abre **`generar-pedido.jsx`**. Conserva la estructura completa del proyecto: utiliza recursos de `src` y archivos de `scripts`.
4. Cuando lo pida, elige **`Plugin_ai/jugadores.csv`**.
5. Para repetir exactamente la demostración, deja **1200 mm de ancho, 1200 mm de alto, margen 10 mm y separación 8 mm**. Son medidas ilustrativas para esta prueba, no parámetros recomendados para tu impresora.
6. Marca la casilla que indica que entiendes que es una prueba de contornos sin diseño.
7. Pulsa **Revisar pedido**. Comprueba nombres, dorsales, tallas, cantidades, mesas y advertencias. Si no corresponden con tu lista, cancela.
8. Confirma la generación. Se abre un solo documento nuevo con varias mesas de trabajo. No se modifica ni se guarda sobre tus archivos originales.
9. Abre **Window > Artboards / Ventana > Mesas de trabajo** y haz doble clic en cada mesa para recorrer los tramos. Usa **Ctrl+Alt+0** para mostrar todas las mesas o **Ctrl+0** para encuadrar la activa.
10. Para conservar todo el pedido, utiliza **File > Save As…** una sola vez, por ejemplo `pedido-completo.ai`.

No necesitas seleccionar una pieza ni abrir el archivo de tallas: el registro conserva las coordenadas Bézier extraídas del archivo original. Si cambias ese archivo, el registro NO se actualiza automáticamente; requiere nueva inspección y reconstrucción.

## Resultado esperado con el CSV actual

| Jugador | Dorsal | Talla | Cantidad de uniformes | Piezas |
|---|---|---|---|---|
| PÉREZ | 07 | M | 1 | 5 |
| MUÑOZ | 10 | L | 1 | 5 |
| ANA MARÍA | 23 | S | 2 | 10 |
| Total | | | 4 | 20 |

Con los parámetros ilustrativos se obtuvieron **un archivo con ocho mesas**. El acomodo por filas respeta el orden y las dimensiones; no promete el mínimo consumo. Las piezas de un jugador pueden quedar en mesas distintas del mismo archivo.

Comprueba que las dos espaldas S de ANA MARÍA sean iguales, que PÉREZ conserve `07` y que cada pieza indique su talla. En Capas los grupos incluyen identificador de registro, unidad, pieza, nombre, número y talla. Los textos de nombre y dorsal aparecen solamente en las espaldas de esta demostración.

## Alcance de los campos

Los textos son nuevos y editables: no son vínculos al diseño azul anterior. La prueba utiliza Arial Bold e Impact. Si faltan, se detiene antes de crear salidas.

El tamaño inicial se reduce proporcionalmente si el texto supera el ancho reservado. Se conserva la fuente y se utiliza un mínimo de 12 pt; si no cabe, se detiene. Esta política sirve para la prueba y debe ajustarse con el taller. No hay editor de posiciones por talla todavía.

## Límites y errores

- Hasta diez uniformes y veinte mesas por ejecución en este prototipo, además del espacio disponible en un solo lienzo.
- Áreas de hasta 5000 mm por lado, sujetas a cabida de las piezas.
- No hay giros adicionales durante el acomodo; la espalda y manga se orientaron al extraer los moldes, sin escalarlos.
- Una talla desconocida o una pieza que no cabe detiene el proceso antes de generar documentos.
- Las filas idénticas se advierten en la revisión.
- Los nombres multilínea no están admitidos en esta prueba.
- Puedes cancelar antes de generar. Durante la generación hay un botón Cancelar cuya respuesta depende del procesamiento de eventos de Illustrator; la lógica de cancelación entre piezas fue comprobada por automatización, el clic del botón queda pendiente de comprobación manual.
- Ante un fallo de generación se intenta cerrar sin guardar únicamente los documentos creados por esa ejecución.
- No se aplica reflejo, perfil de impresión ni gestión de color para producción.

## Validación realizada

Se ejecutó el motor real en Illustrator CC 2017 (21.0.0), se guardó un archivo `.ai` con ocho mesas y se exportaron sus vistas previas. Se reabrió el archivo y se comprobó que conserva ocho mesas, veinte grupos de piezas y el dorsal `07`. Se compararon cantidad, talla, dimensiones del contorno, nombre/dorsal, márgenes y separación usando los límites reales del DOM. Se revisaron visualmente las primeras áreas y las espaldas de las otras tallas. El archivo original de moldes conservó su SHA256.

La interfaz del script requiere tu comprobación manual. La prueba automatizada ejecuta el mismo planificador y renderizador, sin simular los clics del diálogo.

## Comandos para desarrollo

Desde `Plugin_ai`:

```powershell
npm test
node tools/verify-size-output.cjs
./tools/test-order-cancel.ps1
```

Para volver a generar y guardar otra prueba automatizada, sin sobrescribir la anterior:

```powershell
./tools/test-size-order.ps1
```

Cada ejecución crea una carpeta única `output/pedido-tallas-...`. Los archivos originales y los documentos que tenías abiertos se conservan.

## Pendiente después de esta prueba

Aplicar un diseño a los moldes, registrar vínculos y posiciones de textos por plantilla, confirmar las reglas reales de producción, construir el panel definitivo e integrar la generación de uniformes con arte. Esta entrega no completa esas funciones.

## Un archivo, varias mesas y medidas por negocio

Cada mesa representa un tramo de impresión. El ancho útil, largo por tramo, márgenes y separación se introducen al generar. El ancho útil es el espacio que realmente puede imprimir la máquina, que puede ser menor que el ancho físico del rollo. El largo debe elegirse según impresora, RIP y manejo del taller.

Las mesas se organizan automáticamente en una cuadrícula dentro del mismo archivo, con una capa por tramo. Los 20 mm entre mesas sirven para organizar el documento y no son la separación entre piezas ni un espacio que deba añadirse entre tramos al imprimir.

Illustrator CC 2017 utiliza el lienzo clásico. El planificador aplica un límite conservador de 5500 × 5500 mm para el conjunto de mesas y sus espacios, y comprueba la cabida antes de crear el documento. Si no cabe, muestra un error para ajustar el largo por tramo o reducir el pedido. No superpone mesas, no divide archivos silenciosamente y no reduce los moldes.

Adobe documenta el lienzo clásico de aproximadamente 227 pulgadas por lado y las diferencias con el lienzo grande de versiones posteriores: [FAQ de lienzo grande](https://helpx.adobe.com/illustrator/kb/large-sized-canvas-troubleshooting.html). La cifra 5500 mm es un límite conservador de este prototipo, no la medida máxima anunciada por Adobe.

Un archivo único facilita administrar el pedido, pero no significa que todo el rollo deba representarse como una sola mesa de longitud ilimitada. Antes de producir hay que validar cómo el RIP importa las mesas y mantiene el tamaño original, sin ajustar a página. La versión actual sigue siendo una prueba de contornos sin arte.
