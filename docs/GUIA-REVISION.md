# Cómo revisar un uniforme en Illustrator, desde cero

Esta guía usa los nombres en inglés de tu Illustrator CC 2017 y su equivalente en español. El objetivo es que puedas comprobar un pedido sin tener que dibujar ni acomodar cada jugador a mano.

**Actualización:** ya existe una copia reconstruida, `output/uniforme-campos-editables.ai`, con nombre y dorsal editables. Para usarla directamente consulta [Plantilla editable](PLANTILLA-EDITABLE.md). Las limitaciones descritas sobre el nombre y número rasterizados corresponden al original `uniforme.ai`.

## Qué vamos a automatizar

Preparar la plantilla una vez → importar jugadores → revisar cantidades y tallas → configurar papel y espacios → generar todas las piezas → revisar y guardar la salida.

Una **plantilla** es el diseño preparado para reutilizarse. Un **molde** define la forma y medida de una pieza de una talla. Un **grupo** reúne objetos para tratarlos como una pieza. Una **mesa de trabajo** es el área de salida. Un **texto editable** permite cambiar letras con la herramienta de texto; un nombre dibujado como contornos o incrustado en una imagen no permite ese reemplazo.

El video de referencia combina preparación de moldes/diseños y generación con acomodo. Su demostración usa CorelDRAW; no permite asumir tiempos ni funciones equivalentes en Illustrator. Se consultaron su descripción y su transcripción automática, que puede contener errores. Referencia: [45 uniformes listos para imprimir](https://www.youtube.com/watch?v=eHfe4OSjcEk).

## Primera práctica: mirar sin estropear

1. Abre `uniforme.ai` y usa **File > Save As… / Archivo > Guardar como…** para crear `uniforme-revision.ai` en otra ubicación. Revisa el nombre de la pestaña antes de continuar.
2. Pulsa **Ctrl+0** para encuadrar la mesa activa. Amplía con la lupa o Ctrl y `+`; aleja con Ctrl y `-`.
3. Pulsa **V**, la flecha negra de selección. Haz un clic en el frente. El marco muestra lo que está seleccionado. Si aparecen todas las piezas seleccionadas, pulsa fuera del dibujo y selecciona una sola pieza.
4. Abre **Window > Layers / Ventana > Capas**, también F7. Despliega el triángulo de `Layer 1`. Encontrarás grupos, trazados, imágenes y el texto de talla. Un grupo puede contener más grupos.
5. Abre **Window > Transform / Ventana > Transformar**. Con el frente seleccionado, mira **W** (ancho) y **H** (alto). Anota los valores; no escribas otros. El zoom cambia lo que ves en pantalla, no las medidas del molde.

En la inspección por código el grupo del frente mide aproximadamente **546.44 × 768.77 mm**. Una selección distinta o el uso de límites visibles puede dar otra lectura. Esto sirve para comparar selecciones y detectar cambios, no para acreditar la talla M. Comprueba siempre las medidas de confección con tu proveedor de moldes.

Illustrator permite introducir unidades como `mm`, aunque la pantalla use puntos. Para ver reglas: **Ctrl+R**; puedes elegir milímetros en el menú contextual de la regla. No introduzcas un nuevo W/H para cambiar solamente la unidad: cambiarías el tamaño. [Adobe: reglas](https://helpx.adobe.com/illustrator/desktop/measure-and-align/grids-and-guides/use-rulers.html), [panel Transformar](https://helpx.adobe.com/no/illustrator/desktop/manage-objects/reshape-transform-objects/transform-panel-overview.html).

## Comprobar si un nombre se puede reemplazar

1. En la copia, pulsa **T** para activar texto y haz clic sobre `Size -M`.
2. Si ves el cursor entre letras, es texto editable. Pulsa **Escape** y luego **V** para salir sin cambiarlo.
3. Intenta reconocer el nombre y número de la espalda en Capas. En este archivo no aparecen como textos: la espalda contiene una imagen y un trazado. Pulsar T sobre la imagen puede crear un texto nuevo en vez de editarla; si creas uno accidentalmente, usa **Ctrl+Z** inmediatamente en la copia.

No uses **Type > Create Outlines / Texto > Crear contornos** en los textos variables de la plantilla: perderían su edición. Pide una espalda base sin `RAMEES` ni `10`, y coloca textos editables de nombre y dorsal. Superponer otros textos dejaría los anteriores debajo. No existe una conversión automática fiable que recupere ese contenido rasterizado con su tipografía original.

## Entender los espacios

| Concepto | Qué significa | Cómo revisarlo |
| --- | --- | --- |
| Ancho útil | Parte del papel que realmente puede imprimirse. Puede ser menor que el ancho del rollo. | Confirmarlo con el operador y el equipo. |
| Margen | Franja libre entre el área configurada y las piezas. | Revisar los cuatro bordes. Evitar descontar dos veces el mismo borde no imprimible. |
| Separación | Distancia mínima entre piezas para manipulación/corte. | Configurar en mm y comprobar los vecinos. |
| Sangrado | Diseño que se extiende más allá del contorno de corte. | Debe formar parte del área protegida; no confundir con separación. |
| Margen de costura | Parte del molde reservada para confección. | Confirmarlo con quien hizo el molde. No añadirlo o quitarlo automáticamente. |
| Giro | Rotar una pieza sin cambiar su tamaño. | Confirmar dirección de tela, diseño y proceso. No es reflejarla. |

**Tu ancho útil y separación están por confirmar.** La demostración usa 1600 × 3000 mm, margen de 10 mm y separación de 8 mm solo para explicar el cálculo. No son valores recomendados para tu producción. No envíes esta demostración al plotter.

El espacio se debe medir desde el límite protegido de cada pieza, incluyendo lo que corresponda de sangrado, trazos o apariencia. Las máscaras de recorte y los efectos requieren verificación. Para producción no basta con mirar el espacio vacío entre colores.

El cálculo actual ocupa rectángulos que envuelven las piezas. Puede dejar huecos que otro molde aprovecharía. El acomodo por contornos irregulares es una etapa distinta y todavía no está implementado. Tampoco hay ahora un cálculo automático certificado de sangrado o costura.

## Revisar un pedido generado

1. **Lista:** compara nombres, números, tallas y cantidades con el pedido. `07` debe seguir siendo `07`.
2. **Cantidades:** cuenta piezas por uniforme. Ejemplo: si configuras frente + espalda + dos mangas, 45 uniformes son **180 piezas**. Si además llevan cuello o pantaloneta, el total cambia. Ninguna pieza se debe omitir para hacer caber el pedido.
3. **Tallas:** cada talla necesita su molde. En el CSV actual hay S, M y L; el ejemplo todavía no proporciona moldes registrados de todas esas tallas.
4. **Textos:** revisa un nombre largo, uno con acento, un dorsal con cero inicial y uno de varias cifras. No deben salirse del área reservada ni reducirse sin una regla visible.
5. **Medidas:** compara W/H de una pieza sin giro con su plantilla. Con un giro de 90°, ancho y alto se intercambian; no significa que se haya escalado.
6. **Espacios:** comprueba bordes, separación, recortes y orientación. La vista previa del cálculo debe avisar si algo no cabe.
7. **Salida:** revisa todas las áreas/documentos y compara el total generado con el esperado. Guarda con un nombre distinto del original.
8. **Prueba física:** antes de un lote real, acuerda con el operador una prueba de escala y salida. El zoom al 100% de pantalla no certifica el tamaño impreso; la configuración de impresión debe conservar la escala acordada.

El nuevo motor solo calcula posiciones en memoria. Aún no aplica esas posiciones a las piezas reales de Illustrator. La prueba de texto existente duplica una pieza y un texto de ejemplo: no genera todavía todo el pedido.

## Repetir las demostraciones disponibles

- **Texto en Illustrator:** abre una copia de `output/prueba-b070c35b088f4af18fac168479acf9e8.ai`, selecciona el grupo completo con V y ejecuta **File > Scripts > Other Script…**, archivo `scripts/prueba-tecnica.jsx`. Elige el texto, escribe otro y pulsa Probar duplicación. Quedará otro documento. Este texto está en la zona de talla como ejercicio, no en el dorsal real.
- **CSV:** desde la carpeta del proyecto, `node tools/preview-order.cjs`. Muestra los tres registros y cuatro uniformes, sin producir diseños.
- **Espacios masivos:** `node tools/demo-layout.cjs`. Crea `output/demo-acomodo.svg` (primera área explicada) y `output/demo-acomodo.json` (todas las posiciones). Son 45 uniformes ficticios y 180 rectángulos, sin datos de jugadores.

Cuando confirmes las medidas del equipo, los datos necesarios son: ancho útil en mm, largo máximo manejable por tramo, separación mínima, márgenes adicionales y si se permiten giros. El reflejo para sublimación y la gestión de color también deberán acordarse con el operador; no se aplican automáticamente en estas pruebas.
