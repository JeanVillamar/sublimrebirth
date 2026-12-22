# Guía del panel SublimRebirth · 0.9.1

Abre **Window / Ventana → Extensions / Extensiones → SUBLIMREBIRTH · Diseños**. Tras instalar una actualización, guarda tus documentos y reinicia Illustrator. La versión aparece en la esquina superior del panel.

En **Moldes**, **Plantilla**, **Etiqueta**, **Vista previa**, **Pedidos** y **Licencia**, los botones **?** muestran ayuda del control cercano al pasar el cursor o llegar con **Tab**. La ayuda aparece dentro del contenido desplazable, sin tapar los controles, estados ni avisos. Pulsa el botón (también con **Enter** o **Espacio**) para fijar la ayuda. Pasar el cursor o mover el foco no la cambia; pulsa otro **?** para cambiarla. Vuelve a pulsar el mismo botón, usa **Esc** o cambia de pestaña para cerrarla.

## 1. Moldes

Un modelo contiene contornos reales por talla, separados del diseño y de los jugadores.

### Registrar

1. Abre los moldes a **escala 1:1**. El zoom no modifica sus medidas físicas.
2. En **Registrar o editar moldes**, escribe el nombre y pulsa **Iniciar modelo nuevo**.
3. Escribe la talla (`S`, `M`, `8`, `10`, `12`, etc.), elige la pieza y selecciona un único trazado cerrado en Illustrator.
4. Pulsa **Registrar / actualizar contorno**. Repite frente, espalda y ambas mangas para cada talla. Si las mangas son iguales, registra el mismo trazado para ambos lados.
5. La tira es opcional. Los pantalones también: registra izquierdo y derecho en todas las tallas si los incluyes. La tira debe aparecer en todas las tallas o en ninguna.
6. Indica el giro necesario para la posición de impresión y pulsa **Guardar modelo y aplicarlo**.

El modelo queda en la biblioteca del equipo y en el documento activo. Guarda el AI para conservarlo en disco. Aplicarlo al archivo de moldes no lo aplica automáticamente a otro documento: abre el diseño maestro y pulsa **Aplicar modelo** desde la biblioteca.

El contorno debe ser un trazado simple cerrado, sin guías, de 3 a 500 nodos. Resaltar una fila en Capas no siempre selecciona el objeto: comprueba el borde seleccionado en el lienzo. Un grupo con arte o un trazado compuesto no son contornos admitidos para registrar moldes. El panel conserva curvas y medidas; no gradúa tallas.

Las tallas son etiquetas exactas: `08` es distinta de `8`. No se deducen medidas a partir del número. Se admiten hasta 30 tallas por modelo y 190 000 caracteres en los datos de un modelo portátil.

### Editar

1. Selecciona una entrada de la biblioteca y pulsa **Editar modelo…**.
2. Pulsa una pieza de la lista para cargar talla, tipo y giro. Selecciona el trazado nuevo y pulsa **Registrar / actualizar contorno** para sustituirla.
3. Escribe otra talla y registra sus piezas para añadirla. **×** quita una pieza del borrador y **Quitar talla** retira la talla completa. Los objetos originales del AI no se borran.
4. Puedes cambiar el nombre. **Guardar cambios y aplicarlos** actualiza la misma entrada con respaldo anterior. **Cancelar edición** descarta lo pendiente.

Una talla necesita las cuatro piezas obligatorias de camiseta para guardar. Si retiras una, registra su sustituta o quita la talla completa. Un borrador incompleto no sobrescribe el modelo válido. Si la entrada cambió desde que empezaste, se bloquea la sobrescritura.

Si editas sin elegir una entrada, se carga el modelo propio del AI activo y se guarda como entrada nueva. El ejemplo incorporado no se edita mediante esa opción. Las otras plantillas y pedidos mantienen sus copias anteriores; aplica el modelo actualizado a cada plantilla que desees cambiar.

Los respaldos de biblioteca se llaman `modelo-….json.backup-…`. Si la biblioteca se guarda pero falla su aplicación al AI, se informa y el borrador queda disponible para reintentar.

### Importar y exportar

Se intercambian archivos JSON con geometría, sin arte ni fuentes. Los modelos dentro del AI se conservan en una capa oculta no imprimible.

## 2. Plantilla

Con la flecha negra, selecciona el grupo completo de cada diseño o un rectángulo que sea por sí solo la pieza completa. Pulsa **Asignar selección** en su fila. El rectángulo puede estar girado: debe ser un trazado cerrado de cuatro lados rectos y ángulos rectos, sin ser una guía ni una máscara. Si el diseño incluye más objetos, agrúpalos y selecciona el grupo. La tira también admite un trazado simple o compuesto. Tira y pantalones deben coincidir con los moldes del modelo.

Vincula el nombre y el número de espalda como textos editables, dentro o fuera del grupo de espalda. Si la espalda es un rectángulo, vincula los textos por separado; se guardan en la misma capa que la espalda, sin agruparlos con el trazado. Se acepta texto completo, letras en edición o un grupo con un único texto. Las imágenes y letras convertidas en trazados no son texto editable. Para generar se requieren textos de punto.

**Mostrar** selecciona el objeto vinculado. **Quitar vínculo** conserva el arte. **Revisar plantilla** comprueba asignaciones. **Guardar copia de plantilla…** crea otro AI; también puedes guardar desde Illustrator.

Selecciona uno o más escudos, logos o textos y pulsa **Conservar tamaño** para mantener sus medidas al adaptar. **Escalar con la talla** registra el escalado proporcional del objeto y conserva su posición relativa dentro de la pieza. No protejas a la vez un objeto y su grupo contenedor. Usa **Quitar reglas de la selección** para retirar las reglas propias de los objetos seleccionados, o **Quitar todas las reglas** para retirar las reglas de tamaño de la plantilla activa. El arte vuelve a adaptarse junto a su pieza o según la regla de un grupo contenedor, si la tiene. Guarda la plantilla para conservar los vínculos y reglas.

Para adaptar el escudo a cada talla, colócalo dentro del grupo de la pieza vinculada. Si el escudo o su grupo tienen una regla de tamaño fijo, selecciónalos y pulsa **Escalar con la talla**. Comprueba tamaño y posición en dos tallas antes de generar el pedido. Si algún objeto excede los límites de una pieza, el aviso indica la talla, la pieza y el objeto que debes buscar en Capas.

## Etiqueta

Esta pestaña requiere una licencia activa. Abre la plantilla maestra de Illustrator antes de editar.

En **Etiqueta → Etiqueta integrada en el frente**, pulsa **Cargar PNG…** y elige un PNG local, preferiblemente transparente. Se incrusta sin Internet ni dependencia del archivo original, en una capa no imprimible fuera de la mesa. También puedes elegir con la flecha negra un logo independiente (trazados, imagen incrustada o grupo; convierte los textos a contornos) y pulsar **Asignar selección**. El vínculo se conserva en copias de plantilla y pedidos recuperables. Reemplazar o **Quitar vínculo** retira la copia incrustada por el panel, no el PNG original ni el arte seleccionado en Illustrator. Cancelar o rechazar un PNG conserva el vínculo anterior.

Etiqueta y la revisión del pedido muestran si el logo está vinculado, no es válido o está duplicado. **Sin logo vinculado: no se imprimirá etiqueta integrada** indica que la opción está desactivada; no afecta a las etiquetas de identificación para el corte.

La etiqueta integrada, distinta de las etiquetas de identificación para el corte, aparece solo en el frente, incluida una reposición de frente. Sin personalizar, se conserva el diseño original: base blanca de 45 × 20 mm, logo y talla apilados, y talla negra en Arial Bold de 12 pt. La base puede ensancharse para imprimir la talla exacta. Se coloca tras orientar el molde, abajo a la derecha tal como se ve en pantalla, con un margen inicial de 5 mm. Si el borde es curvo o inclinado, se busca hasta 30 mm hacia dentro, con al menos 0,5 mm de separación del contorno. Si no cabe, la vista previa o generación avisa y el maestro queda intacto.

En **Diseño de la etiqueta**, elige **Logo + TALLA S** o **Logo + S**. Ambos sitúan el logo a la izquierda e imprimen la talla real, incluidos los ceros iniciales. Elige una familia y un estilo según las fuentes instaladas en Illustrator. El selector de colores está debajo de las muestras. Abre **Color del fondo** o **Color del texto** para usar la barra de tono, el recuadro de color o una muestra. **Ajuste preciso** incluye controles RGB y HEX. El color de fondo se aplica al modo sólido.

Si usas **Texto de talla desde la mesa**, la etiqueta conserva la tipografía del objeto vinculado. Si aplicas un diseño en el editor, sus opciones definen el orden del logo y la talla, el prefijo **TALLA** y los colores. Si dejas el diseño original, se conserva el color del texto y su posición relativa al logo en la mesa.

Las dos muestras son esquemas: no muestran el arte del logo ni reproducen la tipografía nativa. Pulsa **Aplicar a la plantilla** para guardar los ajustes en el documento maestro y guarda el AI (o usa **Guardar copia de plantilla…** en **Plantilla**) para conservarlos en disco. Consultar o editar el borrador no cambia el AI; volver a abrir **Etiqueta** o pulsar **Actualizar** vuelve a consultar los ajustes aplicados. Si aplicas un cambio, vuelve a revisar el pedido antes de generar. Para ver la etiqueta real, usa **Ir a Vista previa** y luego **Aplicar diseño y previsualizar**.

## 3. Vista previa

Elige una talla o compara todas las del modelo. **Aplicar diseño y previsualizar** genera otro documento y **Volver a plantilla** reactiva el maestro.

El arte se escala proporcionalmente y se centra usando el contorno de recorte, sin contar el estampado oculto exterior. El molde conserva sus dimensiones. Revisa cobertura, orientación, costuras, logos y textos: formas diferentes o contenido inexistente en el arte original pueden dejar huecos. Todavía no hay ajuste visual manual ni detección completa de cobertura.

Esta revisión es de preparación del diseño, no por jugador. Si parece vacío un documento, prueba encuadrar la mesa o la selección en Illustrator.

## 4. Pedidos

**Añadir jugador** crea una fila con nombre, número de espalda, talla y cantidad. **Cargar lista CSV…** importa a esa misma tabla; puedes editar y eliminar filas con **×**. Los números de espalda conservan ceros como `07`.

CSV: UTF-8 y separador coma:

```csv
nombre,numero,talla,cantidad
PEREZ,07,M,1
```

Las tallas disponibles proceden del modelo activo. Las filas con valores inválidos quedan visibles para corregirlas. Un CSV con estructura dañada no reemplaza la tabla. Cancelar una importación conserva lo escrito. Editar la tabla no cambia el CSV original.

Configura ancho útil, largo por tramo, margen y separación en **milímetros**. Puedes escribir decimales con coma o punto. La mesa utiliza las dimensiones indicadas; no se recorta automáticamente al área ocupada. Comprueba las medidas reales de los moldes.

| Distribución | Organización |
|---|---|
| Rápido | Orden de entrada. |
| Ahorro de material | Dimensiones rectangulares de las piezas. |
| Ordenado por jugador | Agrupación por jugador y unidad. |
| Por tipo de pieza | Frentes, espaldas, mangas con tiras y pantalones en categorías separadas. |

Cada categoría continúa en más mesas si hace falta. No se escalan moldes para hacerlos entrar. La optimización es rectangular, no nesting por contornos.

Las **etiquetas** incluyen jugador, número de espalda, talla, pieza e identificador. Se imprimen debajo del molde en una capa separada, reservan espacio y pueden aumentar las mesas. Mantén cada etiqueta junto a su pieza durante el corte.

Pulsa **Revisar datos y distribución**, comprueba las advertencias, marca la confirmación y genera. La revisión no crea uniformes temporales. Al generar se adapta el arte y se comprueban textos y etiquetas. Cualquier cambio invalida la aprobación. Los resultados anteriores no se actualizan automáticamente.

Si el pedido supera el lienzo, la revisión indica cuántos uniformes consecutivos caben en el primer archivo y muestra los lotes propuestos. Elige un lote, confirma y genera su AI. Guárdalo desde Illustrator y vuelve con **Volver a plantilla**. El panel indica si comprobó el guardado y conserva la selección. Revisa de nuevo y elige el siguiente lote de forma explícita. Los lotes conservan el orden y los identificadores del pedido. Al retomar un AI nuevo, el panel muestra qué lote produjo ese archivo. Comprueba por separado los demás archivos. Los pedidos guardados con el formato 2 requieren esta compilación o una posterior compatible para retomarlos. El panel también lee pedidos con formato 1. Si vinculas texto de talla o un número de pantalón, el nuevo pedido usa el formato 3 y requiere una versión compatible para recuperarlo. Si ya guardaste un pedido con etiqueta usando una compilación anterior, retómalo con esta y genera un AI nuevo en formato 2. Conserva el original. Si vuelves a una compilación anterior sin etiquetas integradas, usa esta compilación para las plantillas y los pedidos que las incluyan. Al compartir con el taller, exporta solo el arte de impresión cuando el destinatario no deba recibir la lista completa del pedido. La capacidad depende del modelo, las tallas, el tamaño de mesa, el margen, la separación y las etiquetas.

Durante operaciones de Illustrator la tabla queda bloqueada temporalmente; las medidas siguen editables. Espera a que termine antes de enviar otra operación y completa o cancela los diálogos de archivos abiertos.

### Reponer y retomar

**Reponer piezas** genera una unidad del jugador elegido: uniforme completo, una pieza, ambas mangas o ambos pantalones. Desactiva la opción para generar la lista completa. Editar jugadores desactiva la selección anterior de reposición.

Guarda desde **Archivo → Guardar como** en Illustrator. El pedido incluye datos, modelo y copia del maestro en una capa oculta no imprimible. No la elimines si deseas retomarlo.

**Retomar pedido…** prepara una copia del maestro con los datos y contornos originales, aunque la biblioteca haya cambiado. Exige revisar de nuevo. Las filas nuevas quedan incorporadas al pedido cuando generas y guardas el AI; las preferencias del equipo no guardan jugadores.

## Límites

- 30 uniformes por pedido; tabla de 100 filas y lista de 50 000 caracteres.
- Hasta 20 mesas por pedido; áreas de hasta 5000 mm por lado, sujetas a cabida en el lienzo admitido.
- Una talla por fila para todo el conjunto; sin tallas independientes entre prendas ni modelos autónomos de solo pantalón.
- Nombre y número de espalda variables. El número de pantalón se rellena cuando se vincula un texto de punto dentro del grupo de una de sus piezas. Si el texto está en un subgrupo con regla de tamaño, hereda esa regla.
- Instalación actual de desarrollo. Licencias, instalador comercial, OCR y otras plataformas pendientes.

Comprueba el resultado físico con moldes e impresora reales antes de producir un lote. Las pruebas de código no certifican confección, sangrado ni configuración del RIP.

## Mesa DTF

1. En Illustrator, selecciona con la flecha negra los diseños completos. Agrupa cada diseño que tenga varias partes y selecciona el grupo de recorte completo si lo tiene.
2. En **DTF**, pulsa **Capturar selección**. Indica el ancho en milímetros y la cantidad de cada diseño. El panel calcula el alto proporcional.
3. Ajusta el ancho y alto de la película, el margen y el espacio entre copias. Pulsa **Distribuir diseños** para generar una mesa editable de Illustrator. Si todo el arte no cabe, aumenta el área disponible o reduce las cantidades.
4. Revisa la mesa y pulsa **Exportar PNG**. El archivo incluye la mesa completa y su resolución física de 300 ppp. Verifica el ancho y el alto al importarlo al RIP. Configura en el RIP cualquier ajuste de impresión que requiera tu equipo.

Con el plan gratuito, crear una mesa consume una generación. Exportar su PNG se incluye en esa misma generación.
