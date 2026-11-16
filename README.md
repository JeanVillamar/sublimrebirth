# SUBLIFLOW · Prototipo para Illustrator

Primera entrega de desarrollo, 16 de noviembre de 2026. Nombre de trabajo, pendiente de nombre comercial.

Se implementaron diagnóstico local, prueba de reemplazo de texto y un **generador experimental desde CSV con moldes reales de seis tallas, personalización de espaldas y acomodo rectangular dentro de Illustrator**. La salida nueva utiliza contornos sin arte: no aplica el diseño azul. **No es todavía un plugin de producción ni un producto listo para vender.** El panel CEP, vinculación de diseños por plantilla, instalador y activación comercial están pendientes.

**Nueva prueba:** [Tutorial de pedido con todas las tallas](docs/PROBAR-PEDIDO-TALLAS.md). Ejecuta `scripts/generar-pedido.jsx` desde Other Script y selecciona `jugadores.csv`. Con los parámetros ilustrativos: cuatro uniformes, veinte piezas y un archivo con ocho mesas.

Para comenzar sin experiencia en diseño: **[Guía de revisión paso a paso](docs/GUIA-REVISION.md)**. Incluye textos, medidas, papel, separación, sangrado y cantidades. El ancho útil y la separación real del usuario siguen **por confirmar**.

Se preparó una copia con nombre y dorsal editables: `output/uniforme-campos-editables.ai`. Consulta [cómo editar sus campos y los límites de la reconstrucción](docs/PLANTILLA-EDITABLE.md). El diagnóstico de `uniforme.ai` que figura a continuación corresponde al original intacto.

## Entorno comprobado

- Windows 11 Pro 25H2, x64, compilación 26200.9711.
- Illustrator CC 2017, `app.version = 21.0.0`.
- Bibliotecas PlugPlug 7.0.0 / 7.0.0.67: candidato a panel CEP 7.
- Node 24.14.0 para las pruebas y la vista previa CSV; no hace falta para ejecutar los JSX desde Illustrator.

Las pruebas locales no equivalen a certificación de Adobe de esta combinación de Windows e Illustrator.

## Ejecutar la prueba interactiva

1. Trabaja con una **copia** del diseño.
2. Selecciona un único grupo que contenga una pieza y al menos un texto de punto editable dentro del grupo.
3. En Illustrator abre **File > Scripts > Other Script** y elige `scripts/prueba-tecnica.jsx`. Mantén `host.jsxinc` en la misma carpeta.
4. Selecciona explícitamente el texto, escribe el reemplazo y pulsa **Probar duplicación**.
5. Revisa el nuevo documento. Se mantiene la escala, el anclaje del texto y su tamaño de fuente; no hay ajuste automático de ancho. No se guarda sobre el original.

El diálogo es una prueba ScriptUI modal, no el panel acoplable CEP definitivo. Cancelar el diálogo termina antes de crear la salida. Si la duplicación falla, se intenta cerrar la salida sin guardarla. Una salida interactiva correcta queda abierta y sin guardar para inspección.

## Particularidades del ejemplo

`uniforme.ai` contiene una capa sin piezas nombradas, frente, espalda, dos grupos de mangas, una tira y un texto independiente `Size -M`. **Solo existe un TextFrame editable**. Los gráficos del frente incluyen raster y contornos; la espalda tiene un RasterItem y un PathItem. `RAMEES` y `10` no existen como textos editables.

Para repetir la prueba directamente puedes abrir el archivo `.ai` de `output/`: contiene el frente real con un texto de prueba añadido en una copia. No representa un dorsal personalizado. Para producción se necesita una espalda base sin el nombre/dorsal incrustados y textos editables vinculados. También hacen falta moldes reales de las tallas S y L solicitadas por el CSV; la etiqueta M no acredita por sí sola las medidas del molde.

## Comandos de desarrollo

Desde esta carpeta, con Node 18 o superior y PowerShell 7:

```powershell
npm test
node tools/preview-order.cjs
node tools/demo-layout.cjs
./tools/inspect-sample.ps1
./tools/smoke-illustrator.ps1
```

Los dos últimos comandos necesitan Illustrator instalado y su automatización COM disponible. No ejecutan archivos del usuario mediante `eval`: los scripts de diagnóstico son código propio. Cada ejecución abre una copia única en `work/`; la prueba guarda resultados con nombres únicos en `output/`. Estos directorios están excluidos de Git. Los diagnósticos pueden contener textos del diseño y se mantienen locales.

El lector devuelve `valid` para la lectura del CSV únicamente. Sin una lista de tallas registradas no certifica disponibilidad de moldes; la vista previa lo indica. Repetidos idénticos generan advertencias y deberán requerir revisión en la futura interfaz. Límite inicial explícito: 10000 unidades por fila y por pedido, sujeto a límites inferiores al calcular piezas.

El motor independiente de cálculo rectangular admite hasta 5000 piezas y 100 áreas lógicas por llamada (no son límites certificados de Illustrator). Usa milímetros, filas, márgenes iguales por borde, separación configurable y giro de 90° solo con permiso global y de la pieza. Rechaza piezas que no caben y no devuelve un resultado parcial al superar el límite. No escala. La demostración nueva aplica el acomodo a contornos registrados con límites visibles comprobados; todavía no incorpora máscaras ni apariencias del diseño azul.

La demostración crea `output/demo-acomodo.svg` y `output/demo-acomodo.json`: 45 uniformes ficticios, 180 rectángulos y 15 áreas con su configuración ilustrativa. No es un cálculo del consumo real de `uniforme.ai`. No optimiza contornos irregulares ni garantiza el mejor aprovechamiento.

## Instalación, actualización y retirada del prototipo

No se modifica el registro, la instalación de Adobe ni sus preferencias. Basta conservar `scripts/prueba-tecnica.jsx`, `scripts/diagnostico.jsx` y `scripts/host.jsxinc` juntos y ejecutarlos desde Other Script. Para actualizar, cerrar los diálogos y reemplazar estos tres archivos juntos; guardar antes cualquier salida que interese. Para retirar el prototipo, quitar sus archivos cuando ya no estén en uso, conservando diseños y salidas deseadas. No hay una extensión CEP instalada que desinstalar. Para la nueva prueba de pedido conserva también `scripts/generar-pedido.jsx`, `scripts/pedido-host.jsxinc` y la carpeta `src` completa en su ubicación relativa.

La instalación de un panel CEP firmado, su actualización, desinstalación y recuperación son trabajo posterior y aún no están comprobadas.

Documentación técnica: `docs/ARQUITECTURA.md`. Evidencias y pendientes: `docs/AVANCES.md` y `docs/validacion/`.
