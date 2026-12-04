# SublimRebirth: alcance del proyecto

## Objetivo

Preparar pedidos de uniformes deportivos en Illustrator usando moldes reales del negocio, diseños originales y datos de jugadores. La identidad, interfaz y código de SublimRebirth son propios. Las herramientas de terceros son referencias funcionales, sin copiar código ni recursos.

## Estado actual

Versión 0.9.1 para Windows e Illustrator CC 2017 / CEP 7. Interfaz HTML/CSS/JavaScript y automatización ExtendScript ES3. La lógica compartida está en `src/core/`; no introducir métodos modernos en código de ExtendScript sin comprobar compatibilidad.

El flujo vigente es **Moldes → Plantilla → Vista previa → Pedidos**. Incluye modelos propios editables por talla, camisetas con pantalones opcionales, diseños y textos vinculados, tabla manual/CSV, distribución, etiquetas, reposiciones y recuperación desde el AI. La guía es `PANEL-DISENOS.md`.

El CSV es UTF-8, separador coma, cabecera `nombre,numero,talla,cantidad`. Se conservan acentos, comillas y ceros iniciales. La tabla comparte su validación. Las tallas son etiquetas exactas; sus medidas proceden de contornos registrados.

## Reglas de trabajo

- Inspeccionar el código y las instrucciones existentes antes de modificarlo.
- Conservar los originales de diseño; comprobar sobre copias o documentos nuevos.
- No inferir la estructura interna de un AI a partir de una captura; usar Illustrator cuando sea necesario.
- Conservar las medidas físicas de los moldes. No escalarlos para que quepan ni por el nombre de la talla.
- Invalidar la aprobación del pedido al cambiar datos, configuración o modelo.
- No borrar documentos ni impedir guardar trabajo por errores del panel o de una futura licencia.
- Distinguir implementación, pruebas automáticas, pruebas nativas y resultados físicos comprobados.
- Ejecutar las verificaciones pertinentes. No afirmar compatibilidad o preparación comercial sin evidencia.
- Evitar dependencias, módulos vacíos y abstracciones sin una necesidad actual.
- No publicar, contratar servicios, desplegar infraestructura ni enviar diseños o datos a servicios externos sin autorización.
- Mantener secretos fuera del repositorio y de la extensión distribuida.

## Pendientes comerciales

Validación con moldes reales a escala 1:1 y otros negocios; ajuste visual del arte; cantidades de pedido probadas; instalador firmado; flujo de impresión documentado; licenciamiento y comprobación en otro equipo.

El servicio de licencias se plantea para el servidor Linux/Docker del propietario, con administración privada por Tailscale y API pública HTTPS. No está implementado ni desplegado aquí. Véase `LICENCIAMIENTO.md`. Individual (1 equipo) y Taller (3 equipos) son propuestas; precios y condiciones siguen pendientes.

OCR mediante API, nesting por contornos, tallajes separados entre prendas, colaboración y nuevas plataformas no se implementarán sin una solicitud concreta.

## Repositorio

Conservar `panel/`, `src/`, `tests/`, herramientas vigentes y documentación actual. Los AI y fuentes son referencias locales, no dependencias distribuidas. `jugadores.csv` es una muestra ficticia usada por las pruebas. Los prototipos previos y artefactos históricos se retiraron del árbol activo; no restaurarlos como funcionalidades vigentes.
