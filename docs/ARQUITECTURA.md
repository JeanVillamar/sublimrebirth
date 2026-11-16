# Decisión técnica inicial · 2026-11-16

## Recomendación y alternativas

Para el entorno detectado: **panel CEP 7 en HTML/CSS/JavaScript ES5, puente asíncrono hacia ExtendScript ES3 y núcleo independiente**. Primero se prueba el DOM con un diálogo ScriptUI pequeño; el panel completo se construirá sobre capacidades comprobadas. No requiere framework, servidor ni acceso a internet para trabajar.

| Tecnología | Decisión para Illustrator 21.0.0 |
| --- | --- |
| CEP 7 + ExtendScript | Candidato para el panel y automatización. PlugPlug 7 instalado; apertura CEP todavía sin probar. |
| ExtendScript + ScriptUI | Prueba mínima implementada y ejecutada; modal, no sustituye la interfaz final. |
| UXP | No sirve como base para CC 2017. La hoja de ruta actual de Adobe tampoco implica un DOM equivalente disponible para esta versión. |
| SDK C++ nativo | Alternativa si el DOM resulta insuficiente; exige SDK y compilación específicos del host y mayor mantenimiento. No necesario para la prueba actual. |

Adobe documenta [paneles HTML, scripting y SDK C++](https://developer.adobe.com/illustrator/). Su [tabla histórica CEP](https://github.com/Adobe-CEP/CEP-Resources/blob/master/CEP_9.x/Documentation/CEP%209.0%20HTML%20Extension%20Cookbook.md) asocia Illustrator 21 con CEP 7. La [hoja de ruta UXP](https://developer.adobe.com/uxp/migration-center/) sitúa Illustrator en beta privada en MAX 2026, beta pública prevista para Q2 2027 y GA prevista para Q4 2027; son previsiones, no compatibilidad comprobada. Incluye desactivación CEP prevista para diciembre de 2028 y retirada para diciembre de 2029 en las versiones afectadas. Esto es un riesgo de mantenimiento comercial y exige revisar la plataforma al ampliar versiones.

## Matriz concreta

| Sistema / host | Runtime | Estado | Validación necesaria |
| --- | --- | --- | --- |
| Windows 11 Pro 25H2 x64 / Illustrator 21.0.0 | ExtendScript / ScriptUI | Prueba local aprobada | Completar máscaras, fuentes, fallos, cancelación de lotes y pedidos reales. |
| Mismo sistema / Illustrator 21.0.0 | CEP 7 | Candidato, no validado | Manifest ILST 21.0.0, puente, apertura, reinicio, firma e instalación limpia. |
| Otros sistemas Windows / otras revisiones de Illustrator | Sin declarar | No probados | Añadir combinación exacta solo después de ejecutar el protocolo completo. |
| macOS | — | Fuera de alcance V1 | Ninguna implementación prevista en esta entrega. |

No se declara compatible una familia entera `21.x` por haber probado `21.0.0`. El entorno real de desarrollo no establece soporte oficial de Adobe para CC 2017 sobre Windows 11.

## Componentes

```text
Panel CEP (pendiente)
  -> pedido y validación CSV (src/core/csv.js)
  -> configuración versionada de plantilla (pendiente)
  -> puente al host (pendiente)
      -> automatización ExtendScript (scripts/host.jsxinc, prueba mínima)
      -> generación por pasos / ajuste (pendientes)
      -> acomodo (src/core/layout.js calcula; aplicación al host pendiente)
  -> persistencia y diagnósticos locales
  -> proveedor de licencias separado (pendiente)
```

Los diagnósticos actuales tienen `schemaVersion: 1`; no son configuraciones de plantilla. La futura plantilla debe incluir `schemaVersion`, tallas, piezas, obligatoriedad, instancias por uniforme, vínculos múltiples y reglas de orientación/ancho. Rechazar versiones desconocidas sin intentar convertirlas silenciosamente. Los índices de árbol del diagnóstico son informativos y **no son referencias persistentes**. La vinculación deberá registrar identificadores propios en una copia de plantilla y verificar tipo, estructura y firma de dimensiones antes de generar; no escribir identificadores en el original del usuario.

Actualización de esta entrega: el motor rectangular independiente también emite `schemaVersion: 1`, unidades, configuración y posiciones. No es un formato persistente de plantilla. Acomoda por filas hasta 5000 piezas/100 áreas lógicas; esos topes son de cálculo y no acreditan límites del host. Verificación automatizada geométrica aprobada; integración, máscaras y límites de Illustrator pendientes. El ancho útil y la separación de producción siguen por confirmar por el usuario.

## Unidades, límites y texto

- DOM y reportes en puntos. Conversión explícita: `pt = mm * 72 / 25.4`.
- Bounds como `[izquierda, arriba, derecha, abajo]`; ancho = derecha − izquierda, alto = arriba − abajo. Al duplicar entre documentos cambia el origen. Comparar dimensiones y anclaje local de la copia, no coordenadas absolutas entre documentos.
- La prueba compara límites geométricos antes y después de duplicar con tolerancia de 0.01 pt. Usa límites visibles con 20 pt de margen para encuadrar una mesa de inspección. No implementa acomodo ni certifica contornos de corte.
- Las mangas contienen grupos con recorte. Los bounds de grupo pueden incluir arte oculto. Antes del acomodo deberá implementarse y comprobarse un cálculo conservador de límites visibles de recortes; mientras tanto se bloqueará esa categoría para producción. No se ignorarán trazos ni efectos para ganar espacio.
- El acomodo posterior será rectangular, determinista y sin escalado; validará límites reales del host, varias mesas/documentos, separación y orientación. La prueba no determina la cantidad máxima de mesas ni los límites de tamaño de esta instalación.
- Texto inicial: punto, estilo uniforme comprobado y orientación horizontal, sin texto de área, trayecto ni encadenado. La prueba comprueba uniformidad de fuente, tamaño y escala horizontal; no realiza auditoría completa de estilos mixtos, orientación o fuentes sustituidas. Esas validaciones siguen pendientes para producción.
- En esta entrega **no se ajusta el tamaño ni se deforma**. Se conserva el anclaje mediante `translate`, comprobado en 21.0.0; asignar `TextFrame.anchor` dio `Not implemented` en esta instalación.
- Política propuesta para la etapa de ajuste: ancho máximo visible definido por el usuario, medición de contornos temporales de una copia del texto en el documento de salida, seguida de eliminación de la medición. Mantener anclaje; bloquear desbordes por defecto. Una futura reducción de fuente exigirá reglas visibles con mínimo tipográfico y reducción máxima configurados. No aplicar ajustes a textos con estilos mixtos hasta verificarlos. Esta medición y ajuste aún no se han implementado.

## Protección, cancelación y fallos

Los comandos de diagnóstico/prueba abren copias con GUID. No guardan en `uniforme.ai`. La interfaz duplica el grupo seleccionado a un documento nuevo y no modifica contenidos de la fuente. Se verifican texto fuente, conteo de objetos y bandera saved. El SHA256 del original se comprueba adicionalmente desde PowerShell. Estos controles no prueban todas las propiedades posibles de un documento.

Cancelar el diálogo ocurre antes de modificar documentos. Ante excepción de generación se intenta cerrar la salida sin guardar y se vuelve al documento fuente; se activa explícitamente el documento antes de cerrarlo en esta versión. El cierre dentro del script principal no fue fiable en las primeras ejecuciones COM. Los comandos PowerShell añaden una llamada COM separada al terminar y otra para verificar que las copias exactas ya no estén abiertas; este cierre se comprobó. Una caída abrupta de Illustrator puede impedir la limpieza; no prometer recuperación completa. El prototipo identifica su salida como prueba, nunca como producción.

En lotes, el panel enviará pasos acotados al host, validará la identidad del documento y permitirá cancelar entre pasos. Evitar una única llamada ExtendScript larga que bloquee la interfaz. Estados persistentes previstos: pendiente, en curso, cancelado, fallido y completo; verificar cantidades antes de marcar completo. No depender de deshacer global. Todavía no implementado.

## Distribución y licencias

El producto comercial requiere panel CEP empaquetado y firmado, revisión de condiciones de Adobe, instalador local de Windows, actualización y desinstalación verificadas en un perfil limpio. No habilitar depuración de extensiones sin firma como mecanismo de venta. No se incluyeron certificados ni secretos.

El adaptador de licencia estará separado de producción. Durante desarrollo se podrá añadir proveedor simulado identificado como tal; **aún no existe**. El servicio real debe gestionar prueba, activación, límite de dispositivos, traslado, revocación y período sin conexión. Mantener claves privadas y decisiones de autorización en servidor. Un fallo de licencia no alterará documentos ni interrumpirá una salida en curso. Backend, proveedor, pagos y distribución no se han contratado ni desplegado.

## Inventario de dependencias

| Recurso | Uso | Distribución actual |
| --- | --- | --- |
| Código JavaScript/JSX/PowerShell propio | Núcleo y prueba | Sin dependencias npm. Condiciones comerciales del código del proyecto pendientes de definir por su propietario. |
| Node.js / node:test | Desarrollo | Runtime instalado; no se empaqueta dentro del plugin. Node usa licencia MIT y avisos de terceros propios. |
| PowerShell y COM Windows | Desarrollo local | Requiere instalación del entorno; no se redistribuye. |
| Illustrator / ExtendScript / ScriptUI | Host propietario | Requiere Illustrator licenciado del usuario. No se redistribuye. |
| CEP / CSInterface | Panel futuro | No se ha incluido ninguna biblioteca. Revisar licencia y avisos de la versión exacta antes de incorporarla. |
| uniforme.ai / jugadores.csv | Ejemplos del usuario | Originales conservados; derechos y autorización de redistribución comercial no determinados. |

No se envían diseños, listas o diagnósticos a servicios externos. Las consultas de documentación solo usaron términos técnicos generales.
