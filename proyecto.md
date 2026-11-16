# Plugin comercial de Adobe Illustrator para sublimación

## Objetivo

Desarrollar un plugin propio para Adobe Illustrator que permita transformar una lista de jugadores en uniformes personalizados, utilizando moldes existentes por talla y acomodando las piezas para producción.

El producto tendrá código, identidad e interfaz originales. Aimari Nest es una referencia funcional; no se copiarán su código, recursos, marca ni interfaz.

El plugin estará relacionado con SUBLIFLOW, pero la primera versión funcionará de manera independiente.

## Instrucciones para Codex

Actúa como arquitecto de software y desarrollador del proyecto.

1. Inspecciona primero el repositorio y sus instrucciones. Conserva los archivos y cambios existentes.
2. Comprueba la versión de Windows y de Illustrator objetivo. Pregunta los datos imprescindibles que no puedas obtener del entorno.
3. Consulta documentación oficial de Adobe para seleccionar una tecnología compatible y distribuible comercialmente. No asumas que CEP, UXP, ExtendScript y el SDK nativo ofrecen las mismas capacidades.
4. Explica la arquitectura recomendada, sus limitaciones y los requisitos de instalación.
5. Implementa por etapas pequeñas y verificables. Continúa con las partes independientes cuando falten datos.
6. Distingue las pruebas automáticas de las comprobaciones ejecutadas dentro de Illustrator.
7. No declares probado, compatible o listo para comercializar algo que no hayas validado.
8. No publiques, contrates servicios, realices compras ni despliegues infraestructura de pago sin autorización.
9. No modifiques los archivos originales de ejemplo. Trabaja con copias.
10. Documenta decisiones, avances, pruebas y pendientes.
11. No amplíes el alcance hacia versiones futuras sin una instrucción explícita.
12. No accedas al contenido de pedidos, diseños o listas mediante servicios externos sin autorización.

## Entorno inicial

- Plataforma inicial: Windows.
- Aplicación: Adobe Illustrator.
- Versión de Illustrator: pendiente de confirmar.
- Versión de Windows: pendiente de confirmar.
- Nombre comercial del plugin: pendiente de definir.
- Relación con SUBLIFLOW: producto independiente durante la primera versión.
- Compatibilidad con macOS: fuera del alcance inicial.

Antes de elegir la tecnología, define una matriz concreta de versiones compatibles y cómo se comprobará.

## Archivos de referencia

Estructura inicial esperada:

    /
    ├── PROYECTO.md
    └── ejemplos/
        ├── uniforme.ai
        ├── jugadores.csv
        └── jugadores.xlsx    (opcional)

Los nombres reales pueden variar. Inspecciona los archivos disponibles antes de pedir que se vuelvan a proporcionar.

### Archivo de Illustrator

El archivo de muestra debe contener:

- Moldes reales de una o varias tallas.
- Piezas identificables: frente, espalda, mangas u otras.
- Textos editables para nombre, número y talla cuando corresponda.
- Unidades y dimensiones originales conservadas.

Inspecciona cómo están organizados los grupos, capas y máscaras antes de proponer una convención.

No asumas que puedes interpretar completamente un archivo .ai leyendo su contenido desde el sistema de archivos. Cuando sea necesario, inspecciónalo mediante Illustrator.

El plugin debe permitir vincular elementos explícitamente, sin depender únicamente de encontrar un texto como “NOMBRE” dentro del documento.

### Archivo Excel opcional

El archivo .xlsx es una fuente de trabajo del usuario.

La versión 1 importará CSV. No implementes importación directa de Excel salvo que se solicite.

## Formato CSV

### Especificación

- Codificación: UTF-8.
- Aceptar archivos con o sin BOM UTF-8.
- Separador: coma (,).
- Primera fila obligatoria:

    nombre,numero,talla,cantidad

- Admitir saltos de línea de Windows y Unix.
- Usar un lector CSV que respete campos entre comillas, comas internas y comillas escapadas.
- Ignorar filas completamente vacías.
- Mostrar errores con el número de fila correspondiente.

### Ejemplo

    nombre,numero,talla,cantidad
    PÉREZ,07,M,1
    MUÑOZ,10,L,1
    ANA MARÍA,23,S,2

### Reglas de los campos

| Campo | Tipo | Regla |
|---|---|---|
| nombre | Texto | Obligatorio; conservar acentos y contenido |
| numero | Texto | Obligatorio; conservar ceros iniciales |
| talla | Texto | Obligatorio; debe corresponder a una talla registrada |
| cantidad | Entero | Obligatorio y mayor que cero |

Reglas adicionales:

- No convertir el dorsal a número: `07` y `7` deben conservar su representación original.
- No cambiar automáticamente los nombres a mayúsculas.
- Eliminar espacios accidentales al inicio y al final de los campos.
- No aceptar cantidades decimales, negativas ni vacías.
- No considerar automáticamente un nombre o dorsal repetido como un error.
- Advertir sobre filas idénticas y permitir revisarlas antes de generar.
- Mostrar la lista interpretada para confirmar que los datos se leyeron correctamente.
- Si el separador parece incorrecto, informar el problema sin interpretar silenciosamente todo el archivo como una sola columna.
- Si los ceros iniciales ya se perdieron al guardar desde Excel, el plugin no debe inventarlos.

### Preparación en Excel

- nombre: formato Texto.
- numero: formato Texto antes de ingresar los datos.
- talla: formato Texto.
- cantidad: número entero.
- Exportación: CSV UTF-8 delimitado por comas.

## Alcance de la versión 1

### 1. Panel dentro de Illustrator

Crear una interfaz en español para:

- Configurar plantillas.
- Registrar moldes por talla.
- Vincular textos.
- Importar y revisar CSV.
- Configurar la salida.
- Validar el pedido.
- Generar las piezas.
- Consultar progreso y errores.
- Cancelar operaciones largas de forma controlada.

La interfaz debe mostrar las decisiones relevantes para producción y evitar detalles técnicos innecesarios.

### 2. Plantillas y moldes por talla

Permitir:

- Registrar las tallas disponibles.
- Asociar piezas a cada talla.
- Identificar frente, espalda, mangas, pantaloneta, cuello y piezas adicionales.
- Definir qué piezas son obligatorias y cuáles son opcionales.
- Configurar cuántas instancias de cada pieza forman un uniforme.
- Vincular textos de nombre, número y talla por pieza.
- Admitir varias apariciones del mismo campo dentro de una pieza.
- Guardar y volver a abrir la configuración de la plantilla.
- Detectar referencias a objetos que se hayan eliminado o modificado.

Conservar:

- Medidas originales.
- Escala.
- Grupos.
- Máscaras de recorte.
- Estilos y apariencia compatibles con la tecnología elegida.

No generar nuevas tallas mediante escalado automático.

Los moldes los proporciona el usuario. El plugin no incluirá una biblioteca comercial de moldes en esta versión.

### 3. Personalización de textos

Permitir:

- Reemplazar los textos vinculados con los datos del CSV.
- Mantener la posición y el estilo configurados.
- Definir un ancho máximo para nombres y números.
- Configurar el ajuste por plantilla, talla o elemento cuando sea necesario.
- Advertir cuando el texto no pueda ajustarse con las reglas permitidas.
- Detectar fuentes faltantes y textos vinculados que ya no sean editables.

Antes de implementar el ajuste, documentar:

- Cómo se mide el ancho.
- Si se reduce el tamaño de fuente o se utiliza otro método.
- Cómo se conserva el punto de anclaje.
- Qué límites impiden que el resultado pierda legibilidad.
- Cómo se tratan textos con varios estilos.

No deformar ni reducir textos silenciosamente sin una política visible.

La versión inicial puede restringirse a tipos de texto y estilos comprobados, siempre que las restricciones se documenten y validen antes de generar.

### 4. Generación por lote

Para cada fila válida:

1. Localizar la talla correspondiente.
2. Obtener las piezas configuradas para esa talla.
3. Duplicarlas según la cantidad solicitada y la configuración de cada pieza.
4. Reemplazar los campos vinculados.
5. Aplicar las reglas de ajuste.
6. Identificar los grupos generados por registro, jugador, talla y pieza.
7. Enviar las piezas al acomodo de salida.

La generación debe ser determinista: una misma entrada y configuración deben producir las mismas cantidades y un orden predecible.

Antes de generar, mostrar:

- Cantidad de registros.
- Cantidad total de uniformes.
- Cantidad esperada de piezas.
- Tallas involucradas.
- Errores que bloquean la operación.
- Advertencias que necesitan revisión.

### 5. Acomodo rectangular básico

Implementar acomodo basado en los límites rectangulares de las piezas.

Permitir configurar:

- Ancho y alto del área de salida.
- Márgenes.
- Separación mínima.
- Giros de 90 grados permitidos o desactivados.
- Restricciones de orientación por pieza cuando sean necesarias.

Requisitos:

- Conservar la escala original.
- Evitar superposiciones.
- Respetar márgenes y separación.
- Detectar piezas que no caben.
- Crear varias mesas o documentos de salida cuando corresponda.
- Respetar los límites de tamaño y cantidad de mesas de Illustrator.
- No recortar ni reducir piezas automáticamente para hacerlas caber.
- Documentar si se utilizan límites geométricos o visibles y cómo se tratan las máscaras de recorte.

No presentar este método como nesting de contornos irregulares.

### 6. Protección del documento

- Conservar intacto el documento fuente.
- Generar en un documento nuevo o una copia controlada.
- No guardar sobre el archivo original.
- Definir qué ocurre si el usuario cancela.
- Definir qué ocurre si Illustrator o el proceso falla.
- Identificar claramente una salida incompleta.
- Permitir comparar las cantidades generadas con las esperadas.
- Evitar depender exclusivamente de una operación global de deshacer.

Si una operación modifica temporalmente el documento fuente, justificarla y comprobar que el estado original se restaura incluso ante errores.

### 7. Base comercial

Preparar:

- Instalación y desinstalación documentadas para Windows.
- Procedimiento de actualización.
- Formato versionado para configuración y plantillas.
- Registro de errores con información mínima necesaria.
- Guía inicial y ejemplo de uso.
- Inventario de dependencias y sus licencias.

Diseñar una arquitectura para:

- Activación de licencia.
- Prueba temporal.
- Límite de dispositivos.
- Liberación o traslado de activaciones.
- Funcionamiento temporal ante cortes de internet.

No incluir secretos de servidor en el plugin.

Si la licencia necesita backend:

- Separar la integración del plugin del servicio de licencias.
- Usar un proveedor simulado durante el desarrollo cuando sea útil.
- Identificar claramente el modo de desarrollo.
- Documentar qué falta para tener activación comercial real.
- No declarar segura una licencia por estar ofuscada.
- No bloquear el trabajo del usuario ni alterar documentos ante un fallo de licencia.

La venta pública requiere comprobar el sistema real de licencias, distribución, instalación y recuperación.

## Arquitectura y calidad

Separar, en la medida que permita la tecnología elegida:

- Interfaz.
- Modelo de pedidos.
- Lectura y validación de CSV.
- Configuración de plantillas.
- Automatización de Illustrator.
- Ajuste de textos.
- Acomodo rectangular.
- Persistencia.
- Licencias.
- Diagnóstico.

Requisitos técnicos:

- Conversiones de unidades explícitas.
- Política documentada para coordenadas, rotaciones y límites.
- Validación de datos antes de modificar documentos.
- Manejo de errores recuperable.
- Límites razonables para pedidos grandes.
- Procesamiento que permita progreso y cancelación cuando sea viable.
- Dependencias compatibles con distribución comercial.
- Ninguna transmisión de diseños o datos de jugadores por defecto.

Evitar introducir frameworks o servicios que no aporten una necesidad concreta.

## Pruebas

### Pruebas automáticas

Cubrir casos relevantes de:

- CSV con acentos y BOM.
- Dorsales con ceros iniciales.
- Campos entre comillas.
- Filas vacías.
- Cantidades inválidas.
- Tallas inexistentes.
- Cálculo de uniformes y piezas.
- Acomodo sin superposiciones.
- Márgenes, separación y rotaciones.
- Piezas que no caben.
- Persistencia y versiones de configuración.

No crear pruebas que solo repitan la implementación.

### Validación dentro de Illustrator

Comprobar con archivos de muestra:

- Apertura del panel.
- Duplicación de piezas.
- Reemplazo de textos.
- Fuentes y estilos.
- Ajuste de nombres largos.
- Dorsales de una y varias cifras.
- Grupos y máscaras.
- Conservación de medidas.
- Rotaciones.
- Creación de mesas.
- Cantidades por talla y jugador.
- Cancelación.
- Fallos durante la generación.
- Conservación del archivo fuente.
- Instalación en el entorno objetivo.

Documentar las comprobaciones que no puedan ejecutarse en el entorno disponible.

## Criterios de aceptación de la versión 1

1. El panel funciona en las versiones de Illustrator declaradas compatibles.
2. El CSV se interpreta sin perder acentos ni ceros iniciales.
3. Los errores de configuración se detectan antes de generar.
4. Cada registro produce las piezas y cantidades correctas de su talla.
5. Los textos corresponden al jugador indicado.
6. Los moldes conservan sus dimensiones.
7. El acomodo respeta área, márgenes y separación.
8. No existen piezas superpuestas ni omitidas.
9. El documento fuente permanece intacto.
10. La cancelación y los fallos tienen un resultado definido.
11. Las configuraciones pueden guardarse y reutilizarse.
12. La instalación y desinstalación están documentadas y comprobadas.
13. Se distinguen las funciones terminadas, las simuladas y las pendientes.
14. Antes de vender, se valida un pedido real completo y la activación comercial.

## Etapas de implementación

### Etapa 1: diagnóstico y arquitectura

Entregables:

- Inspección del repositorio y ejemplos.
- Confirmación del entorno objetivo.
- Comparación breve de tecnologías viables.
- Arquitectura recomendada.
- Matriz inicial de compatibilidad.
- Riesgos y limitaciones.
- Plan de implementación.

### Etapa 2: prueba técnica mínima

Comprobar dentro de Illustrator:

- Apertura de un panel o mecanismo de interacción viable.
- Lectura de la selección o una pieza de muestra.
- Duplicación en un documento de salida.
- Reemplazo de un texto editable.
- Conservación del documento fuente.

Resolver esta prueba antes de desarrollar toda la interfaz.

### Etapa 3: plantillas e importación

Implementar:

- Modelo de tallas y piezas.
- Vinculación de textos.
- Persistencia de configuración.
- Importación y vista previa del CSV.
- Validación del pedido.

### Etapa 4: generación por lote

Implementar:

- Duplicación por talla y cantidad.
- Reemplazo y ajuste de textos.
- Identificación de piezas.
- Progreso, cancelación y manejo de errores.
- Comprobación de cantidades.

### Etapa 5: acomodo básico

Implementar:

- Distribución rectangular.
- Márgenes y separación.
- Giros permitidos.
- Varias mesas o documentos según los límites del entorno.
- Validación de dimensiones y superposiciones.

### Etapa 6: preparación comercial

Implementar y comprobar:

- Instalador y desinstalación.
- Base de activación y prueba.
- Documentación.
- Ejemplos.
- Diagnóstico.
- Validación con pedidos reales.
- Lista explícita de pendientes antes de la venta pública.

## Hoja de ruta posterior

Estas versiones orientan la arquitectura. No forman parte del alcance inicial.

### Versión 2: personalización avanzada

- Dorsales mediante recursos vectoriales.
- Logos y patrocinadores por talla.
- Estilos reutilizables.
- Vista previa avanzada.
- Edición de listas.
- Guardado y reapertura de pedidos.

### Versión 3: nesting de contornos irregulares

- Acomodo por contorno real.
- Restricciones de giro y orientación.
- Separación entre contornos.
- Optimización de consumo.
- Indicadores de aprovechamiento.
- Equilibrio entre tiempo de cálculo y calidad del resultado.

### Versión 4: integración con SUBLIFLOW

- Recepción de pedidos y jugadores.
- Identificación de piezas.
- Reportes de producción.
- Exportación por lote.
- Regeneración de piezas corregidas o faltantes.
- Comparación de revisiones del pedido.

### Versión 5: equipos y expansión

- macOS.
- Administración de varios puestos.
- Bibliotecas compartidas.
- Roles cuando sean necesarios.
- Actualizaciones y diagnóstico.
- Mayor cobertura de versiones y pedidos grandes.

## Primera acción solicitada

Inspecciona el proyecto y los ejemplos disponibles.

Confirma los datos imprescindibles del entorno, consulta documentación oficial de Adobe y presenta una recomendación técnica breve.

Después avanza con la primera etapa y la prueba técnica mínima. Mantén actualizado un registro de avances, decisiones, validaciones y pendientes.