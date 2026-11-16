# Plantilla con nombre y dorsal editables

Archivo preparado: `output/uniforme-campos-editables.ai`.

Es una copia reconstruida del ejemplo original. Se retiró de la espalda la imagen que contenía `RAMEES` y `10`. Se reutilizó la textura limpia del frente y un tramo superior de la espalda, recortado y rasterizado sin las letras. La silueta vectorial de la espalda conserva exactamente sus coordenadas originales. No se escalaron los moldes.

Los campos nuevos son textos de punto:

| Objeto | Contenido guardado | Tipografía |
| --- | --- | --- |
| CAMPO_NOMBRE | NOMBRE | Arial Bold (`Arial-BoldMT`) |
| CAMPO_NUMERO | 07 | Impact |

Ambos están dentro del grupo `ESPALDA | CAMPOS EDITABLES`, en la capa `PLANTILLA CON CAMPOS EDITABLES`. El texto de talla original sigue independiente como `ETIQUETA_TALLA_REFERENCIA`. Frente, mangas y tira tienen nombres para facilitar su selección.

## Editar a mano

1. Abre `uniforme-campos-editables.ai` en Illustrator.
2. Pulsa **T**, la herramienta de texto.
3. Haz clic dentro de las letras de **NOMBRE**. Selecciona las letras y escribe el nombre.
4. Haz lo mismo dentro de **07** para cambiar el dorsal. Es texto: conserva el cero si lo escribes.
5. Pulsa **Escape** y después **V** para salir de la edición.
6. Guarda tu variante con **File > Save As…** y otro nombre para conservar la plantilla.

Si cuesta seleccionar el campo, abre **Window > Layers (F7)** y despliega el grupo de la espalda hasta localizar `CAMPO_NOMBRE` o `CAMPO_NUMERO`. No conviertas estos objetos a contornos en la plantilla.

## Comprobaciones realizadas

Se guardó el `.ai`, se creó otra copia desde ese archivo y se abrió dentro de Illustrator 21.0.0. Se recuperaron ambos campos por su nombre de objeto y se comprobó que seguían siendo textos de punto. Se reemplazaron por `PÉREZ` y `23` y se exportó una vista previa. Esta prueba no cambió los contenidos guardados de la plantilla (`NOMBRE` y `07`).

Las vistas previas son `output/uniforme-campos-editables.png` y `output/prueba-campos-editables.png`. Los informes están en `docs/validacion/reconstruccion-campos.json` y `docs/validacion/reemplazo-campos.json`. El SHA256 de `uniforme.ai` sigue siendo `04AF07F6503C0557A4C055E7802B00CCAD0C741BA5E7F18C8A3831E90D88B5DB`. El archivo `uniforme-revision.ai` abierto por el usuario no se modificó ni se guardó.

## Límites de esta reconstrucción

La tipografía es una aproximación; no se recuperó la fuente de la imagen original. La trama cerca del cuello puede variar por la reconstrucción. Es necesario revisar el acabado antes de imprimir y conservar Arial Bold e Impact disponibles al abrir el archivo.

La presencia de textos editables permite continuar con su vinculación en el plugin; no supone que la importación masiva o el ajuste de nombres largos ya estén integrados. El ancho máximo indicado en las notas de los objetos es una referencia, no una restricción aplicada automáticamente. Revisa nombres largos y dorsales de más cifras, especialmente si sobresalen del molde o quedan recortados.

Las tallas S y L, márgenes de costura, sangrado y configuración real del papel siguen pendientes de confirmar. Esta modificación no acredita la talla ni la calidad final de confección.
