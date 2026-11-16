# Registro de avances · 16 de noviembre de 2026

## Etapa 1: diagnóstico y arquitectura

Completada para el entorno local. Repositorio inicialmente sin código y con tres archivos no rastreados (`proyecto.md`, `uniforme.ai`, `jugadores.csv`), conservados. No se encontraron instrucciones AGENTS.md en la inspección de Desktop. Se consultó documentación oficial de Adobe y se documentó la recomendación CEP 7 + ExtendScript, sus riesgos y la matriz exacta en ARQUITECTURA.md.

Entorno detectado: Windows 11 Pro 25H2 x64 26200.9711, Illustrator CC 2017 21.0.0, PlugPlug 7.0.0.67, Node 24.14.0. El registro ProductName devuelve el nombre heredado Windows 10; Win32_OperatingSystem confirma Windows 11 Pro.

La inspección se realizó dentro de Illustrator sobre una copia del `.ai`, con avisos suprimidos temporalmente y restauración del nivel de interacción. Una capa, una mesa, seis objetos directos: tira, texto independiente, frente, dos mangas y espalda. Hay grupos de recorte en mangas. Solo se encontró `Size -M` como texto editable, fuente resuelta `MyriadPro-Regular`. No se han comprobado todas las fuentes originales ni posibles sustituciones.

Dimensiones geométricas del frente: 1548.96 × 2179.20 pt, aproximadamente 546.44 × 768.77 mm. No se infiere de ello una tabla comercial de tallas.

## Etapa 2: prueba técnica mínima

Implementada y ejecutada sobre Illustrator 21.0.0 mediante COM y ScriptUI. No se ha implementado ni probado todavía un panel CEP.

| Comprobación | Resultado | Alcance |
| --- | --- | --- |
| Inspección del `.ai` mediante DOM | Aprobada | Árbol real, textos, raster y máscaras en copia. |
| Apertura del diálogo español | Aprobada visualmente | Selector explícito, campo y botones visibles. |
| Acción del botón Probar duplicación | Aprobada | Nuevo documento y mensaje de finalización. |
| Duplicación de frente real | Aprobada por DOM | Dimensiones conservadas dentro de 0.01 pt. |
| Reemplazo `PÉREZ 07` | Aprobado por DOM | Texto de talla duplicado dentro del frente de prueba; no reemplaza el dorsal rasterizado. |
| Anclaje, nombre de fuente y tamaño | Conservados por DOM | MyriadPro-Regular, 72.961647 pt. |
| Fuente intacta | Aprobada con alcance limitado | Contenido de texto, conteo y bandera saved; SHA256 del `.ai` original idéntico. |
| Cancelar antes de generar | Implementado, no ejecutado en UI | El diálogo retorna antes de crear documento. |
| Limpieza tras error | Ejecutada durante depuración | Se intenta cerrar la salida; los comandos verifican el cierre mediante llamadas COM separadas. No hay inyección sistemática de fallos. |
| Apariencia completa, máscaras y fuentes | Pendiente | No certificar calidad de impresión por comparar bounds. |

Hallazgos corregidos: setter de `TextFrame.anchor` no implementado en esta instalación; reemplazado por traslación y verificación. El cierre dentro del script principal no fue fiable desde COM; se añadió activación explícita y una llamada COM independiente de limpieza con verificación posterior. Se comprobaron el cierre de las copias creadas y la conservación de la salida interactiva.

## Base independiente para etapa 3

Lector CSV original sin dependencias y vista previa local por consola. Seis pruebas automáticas aprobadas con Node: ejemplo real, BOM y acentos, ceros iniciales, CRLF/LF y vacíos, comas y comillas escapadas, multilínea con filas físicas, cantidades inválidas, talla inexistente, filas idénticas y CSV mal formado/separador incorrecto.

`jugadores.csv`: tres registros válidos sintácticamente, cuatro uniformes, tallas M/L/S; dorsal `07` y acentos conservados. Las tallas todavía no están registradas y la cantidad de piezas no se puede determinar. No se acepta esto como pedido listo para producción.

## Evidencias

- `docs/validacion/inventario-ejemplo.json`: árbol de objetos de la copia inicial.
- `docs/validacion/prueba-host.json`: resultado de la ejecución técnica con Illustrator.
- `docs/validacion/integridad.json`: hashes iniciales y finales de ejemplos.
- `output/prueba-b070c35b088f4af18fac168479acf9e8.ai`: resultado de la última prueba con limpieza verificada, excluido de Git.
- Ejecución de `npm test`: 6 aprobadas, 0 fallidas.

## Próximas etapas y pendientes

1. Preparar una copia de plantilla con nombres de piezas y textos editables de nombre/dorsal. La espalda rasterizada requiere arte base sin esos datos; superponer texto nuevo no elimina los antiguos.
2. Confirmar moldes reales y dimensiones por talla: el CSV requiere S, M y L. No escalar M para inventar otras tallas.
3. Crear y comprobar panel CEP 7 mínimo, comunicación y empaquetado antes de desarrollar toda la interfaz.
4. Registro explícito de piezas/textos, cantidades por uniforme, persistencia versionada, detección de referencias dañadas y vista previa CSV con revisión de advertencias.
5. Generación por pasos, política de texto implementada y comprobada, fuentes, cancelación/fallos y reconciliación de cantidades.
6. Acomodo rectangular, máscaras, separación, giros, mesas y límites del host con pruebas automáticas y dentro de Illustrator.
7. Instalación comercial, distribución firmada, recuperación, licencias y un pedido real completo antes de venta.

La siguiente etapa de software puede continuar con la plantilla y el panel; la validación de un pedido completo depende de los recursos de producción pendientes. Nombre comercial y versiones adicionales siguen sin definir.

## Segunda entrega: referencia masiva, espacios y aprendizaje

El usuario aportó el video `https://www.youtube.com/watch?v=eHfe4OSjcEk` y priorizó automatización masiva y espacios. Indicó que es principiante en herramientas de diseño. Al consultar ancho útil y separación respondió **por confirmar**; no se fija una configuración de producción.

Se revisaron la descripción del autor y la transcripción automática en inglés del video. La demostración combina moldes/diseños, personalización y acomodo en CorelDRAW. También muestra logos, arquero y comparación de motores; no se incorporaron esas ampliaciones ni se asumió rendimiento equivalente en Illustrator. Sigue vigente el alcance V1 del proyecto, con acomodo rectangular y sin biblioteca comercial de moldes.

Implementado `src/core/layout.js`, núcleo ES5 independiente: coordenadas de arriba hacia abajo en mm, acomodo por filas, múltiples áreas, márgenes, separación, giro de 90° con doble permiso y rechazo de piezas que no caben. Misma entrada produce el mismo resultado. No modifica la entrada ni cambia dimensiones para hacerla caber. El orden de las piezas es el orden de entrada; no promete mínimo consumo.

La separación se aplica entre los rectángulos recibidos, no entre contornos de confección inferidos. La integración deberá suministrar rectángulos conservadores que incluyan lo necesario de apariencia y sangrado y transformar coordenadas mm al DOM. Todavía no hay integración con los moldes reales, mesas ni generación de lotes en Illustrator. Esta base se adelantó por ser independiente de los recursos de tallas que faltan.

Validación automática: **11 pruebas aprobadas**, seis CSV y cinco geométricas. Casos geométricos: 45 uniformes ficticios/180 piezas; mezcla de 250 piezas; revisión por pares sin superposiciones ni invasión de separación; márgenes; escala; permisos de giro; cabida exacta; valores inválidos; IDs repetidos; piezas demasiado grandes; límite de áreas y determinismo. No se ejecutaron nuevas pruebas dentro de Illustrator en esta entrega.

La demostración `node tools/demo-layout.cjs` produce SVG explicativo de la primera área y JSON con todas las posiciones: 15 áreas para 180 rectángulos ficticios, configuración ilustrativa 1600 × 3000 mm, margen 10 mm y separación 8 mm, giros desactivados. No son recomendaciones de producción ni medidas tomadas del archivo del usuario.

Se agregó `docs/GUIA-REVISION.md` con una práctica segura sobre una copia, menús de CC 2017, comprobación de textos y medidas, diferencia entre margen/separación/sangrado/costura, revisión de cantidades y salida. El SVG es un esquema geométrico, no un molde imprimible.

## Tercera entrega: copia `.ai` con campos editables

Por petición explícita del usuario se reconstruyó una copia del diseño: `output/uniforme-campos-editables.ai`. Se conservó `uniforme.ai` intacto (SHA256 verificado) y no se modificó ni guardó el archivo de revisión del usuario, que estaba abierto con cambios sin guardar.

Se exportaron las texturas de frente y espalda mediante Illustrator para inspección visual local. Se confirmó que las rayas y paneles son raster con transparencia sobre una silueta vectorial con fondo. La copia de espalda reutiliza la textura sin letras del frente y conserva los primeros 295 pt de textura original superior, recortados y rasterizados a 150 ppp con transparencia para descartar los píxeles del nombre/dorsal. Se retiró el raster original completo. El fondo reconstruido se recorta con la silueta original de espalda; sus coordenadas se comprobaron sin cambios. No se envió el diseño a servicios externos.

Se añadieron `CAMPO_NOMBRE` y `CAMPO_NUMERO`, texto de punto centrado, relleno azul oscuro y contorno blanco, tipografías instaladas Arial Bold e Impact. La plantilla guardada contiene `NOMBRE` y `07`; la talla original permanece editable. Se nombraron grupos de piezas. La reconstrucción puede variar la trama del cuello y no recupera la tipografía original; requiere revisión de acabado antes de producir.

Validación dentro de Illustrator 21.0.0: reapertura de una copia del archivo guardado, recuperación de campos por su nombre, confirmación de tipo TextFrame de punto y sustitución `NOMBRE / 07` por `PÉREZ / 23`. Exportación PNG revisada visualmente: aparecen los campos nuevos y no se ve RAMEES/10. La plantilla guardada no se alteró durante esta validación (hash antes/después idéntico). Se agregaron los informes `docs/validacion/reconstruccion-campos.json` y `docs/validacion/reemplazo-campos.json`, los comandos `tools/prepare-editable.ps1` y `tools/validate-editable.ps1`, y la guía `docs/PLANTILLA-EDITABLE.md`.

Esto prepara la muestra para la próxima vinculación, pero no completa el panel, el lote ni el acomodo dentro de Illustrator. No acredita medidas comerciales de talla, sangrado o costura.

## Cuarta entrega: moldes reales por talla y pedido de contornos

Inspección sobre una copia de `4. Manga Corta Cuello Redondo Hombre.ai`. Original intacto, SHA256 `4e5f2589a2c4bc9eb7df8fdf39c7db558505e2676618675d4500cdddead93b64`. Contiene una capa, una mesa y 609 TextFrames, muchos fragmentados por letras, además de grupos de recorte y numerosos contornos repetidos. No contiene el arte azul del uniforme anterior.

Se identificaron seis contornos distintos para frente, espalda, manga y tira. Tallas XS, S, M, L, XL y XXL, de menor a mayor, cotejadas con etiquetas del documento. Se conserva una instancia de cada geometría Bézier en un registro versionado. Espalda orientada 180 grados y manga -90 grados, sin escalado ni reflejo. Dos copias iguales de manga y una tira por uniforme son configuración experimental pendiente de confirmar con confección. No se interpreta la tira automáticamente como cuello.

Implementados `src/core/order.js`, `scripts/pedido-host.jsxinc` y `scripts/generar-pedido.jsx`: lectura CSV en Illustrator, revisión del pedido, asociación con talla, nombres y dorsales editables en espaldas, ajuste proporcional de fuente con mínimo 12 pt y acomodo rectangular sobre documentos nuevos. Máximo diez uniformes, veinte documentos y áreas hasta 5000 mm por lado. Se agregó compat.js y se adaptaron CSV y layout a ES3 sin modificar prototipos del host; no se evalúa el CSV como código.

Validación real con Illustrator 21.0.0 y el CSV existente: cuatro uniformes (M, L y dos S), veinte piezas y ocho documentos con parámetros ilustrativos 1200 × 1200 mm, margen 10 mm, separación 8 mm. Archivos guardados en `output/pedido-tallas-3098b66255a44c8fa21c2511e035eaf0/`. Informe DOM en `docs/validacion/pedido-tallas.json`; comprobación independiente de dimensiones, tallas, cantidades, textos, márgenes y separación aprobada en `comprobacion-pedido-tallas.json`. Revisión visual de áreas 1, 2, 4, 6 y 8: contornos y textos esperados, sin arte de camiseta.

Quince pruebas automáticas aprobadas. Cancelación inyectada tras la primera pieza ejecutada en Illustrator: salidas cerradas y cinco documentos previos del usuario conservados. La respuesta al clic del botón Cancelar y el diálogo interactivo del nuevo script aún requieren comprobación manual. Se corrigió también el encuadre de la prueba técnica anterior mediante centro y zoom de la vista.

El margen protegido incluye 2 pt conservadores por lado para el trazo de 0.6 pt y sus uniones; se verifican los bounds visibles reales. Esto no añade sangrado ni margen de costura al contorno.

Tutorial: `docs/PROBAR-PEDIDO-TALLAS.md`. Continúan pendientes aplicar el diseño a cada talla, vínculos persistentes y posiciones editables por plantilla, reglas reales de producción, panel CEP y distribución comercial. Los pendientes de tallas y acomodo de las entregas anteriores quedan parcialmente resueltos para contornos, no para uniformes con arte.

## Quinta entrega: un archivo con varias mesas

Por solicitud del usuario, la generación deja de crear un documento por área. Ahora produce un solo documento, con mesas nombradas por tramo y una capa por mesa. Se conservan los contornos originales del archivo de tallas sin escalado. Ancho útil, largo por tramo, margen y separación siguen configurables por impresora/taller; los valores 1200 × 1200, 10 y 8 mm son ilustrativos.

Nuevo núcleo ES3 `src/core/artboards.js`: cuadrícula centrada respecto al lienzo inicial, separación visual de 20 mm entre mesas y límite conservador de conjunto 5500 × 5500 mm para el lienzo clásico. Valida la cabida antes de crear documentos. Si se supera, requiere ajustar tramos o pedido, sin reducir medidas ni abrir documentos adicionales automáticamente. El límite del prototipo de diez uniformes se conserva.

Validación real en Illustrator 21.0.0: `output/pedido-tallas-d8acd5a7b6e14cad8b6ac7c5ca75db7d/pedido-completo.ai`, cuatro uniformes, veinte piezas, ocho mesas en un documento. Archivo guardado y reabierto con ocho mesas, veinte grupos y dorsal 07 conservados. Verificación independiente de los bounds globales respecto a cada mesa: dimensiones, márgenes y separación aprobados. Revisadas visualmente mesas 2 y 6. Diecisiete pruebas automáticas aprobadas; cancelación entre piezas aprobada conservando documentos anteriores. La interfaz interactiva sigue pendiente de comprobación manual.

Se consultaron fuentes oficiales Adobe sobre lienzo clásico/grande y límites de mesas históricos. No se habilita lienzo grande ni se aplican límites modernos a CC 2017. Tutorial actualizado en `docs/PROBAR-PEDIDO-TALLAS.md`. Persisten los pendientes de diseño por talla y validación de producción.
