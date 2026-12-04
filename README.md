# SublimRebirth

> Nota: los identificadores técnicos (`subliflow-license`, `com.subliflow.designer`, claves `subliflow.*`, marcadores `SUBLIFLOW_*`, prefijo de licencia `SUBF-`, rutas de despliegue) conservan a propósito el nombre histórico `subliflow` por compatibilidad con instalaciones, archivos .ai y activaciones existentes. El nombre visible del producto es SublimRebirth.

Extensión CEP para preparar uniformes deportivos en Adobe Illustrator. Versión **0.9.1**, desarrollada y comprobada en **Windows con Illustrator CC 2017 / CEP 7**. No se anuncia compatibilidad con otras versiones sin probarlas.

Permite gestionar moldes editables por talla, vincular diseños y textos, introducir jugadores manualmente o desde CSV, previsualizar y generar pedidos en un documento con varias mesas. Incluye pantalones opcionales, cuatro distribuciones, etiquetas, reposiciones y recuperación de pedidos guardados.

- [Guía del panel](PANEL-DISENOS.md).
- [Alcance y reglas de desarrollo](proyecto.md).
- [Propuesta de licenciamiento](LICENCIAMIENTO.md): todavía no está implementada.

## Estructura

| Carpeta | Contenido |
|---|---|
| `panel/` | Interfaz CEP y automatización de Illustrator. |
| `src/core/` | Lógica compartida compatible con ExtendScript ES3. |
| `src/data/` | Registro de ejemplo: JSON fuente y JSX generado para Illustrator. |
| `tests/` | Pruebas automáticas con Node. |
| `tools/` | Instalación y verificaciones nativas vigentes. |
| `output/`, `work/` | Archivos locales, excluidos de Git. |

## Desarrollo

Con Node 18 o superior, desde esta carpeta:

```powershell
npm test
npm run build:registry
```

No se requieren paquetes npm externos. `build:registry` genera el JSX del registro de ejemplo a partir del JSON. Conserva ambos: Illustrator carga el JSX y las pruebas leen el JSON.

Para instalar la extensión de desarrollo, con Illustrator disponible:

```powershell
./tools/install-panel.ps1
```

El instalador copia el panel en la carpeta CEP del usuario, respalda la instalación anterior en `work/` y habilita `PlayerDebugMode` para CEP 7. Guarda tus documentos y reinicia Illustrator. Todavía no es un instalador comercial firmado.

## Verificación

Antes de la limpieza se comprobaron **88 pruebas automáticas** y los flujos nativos de modelos, pantalones y pedidos recuperables. Las pruebas de código no certifican resultados físicos de impresión.

```powershell
./tools/test-model-edit.ps1
./tools/test-custom-model.ps1 -WithPants
./tools/test-panel-job.ps1 -ExternalText -ManualInput
```

`test-model-edit.ps1` construye su propio documento. Otras pruebas nativas necesitan muestras locales que no se distribuyen con el repositorio: `output/plantilla1.ai` (plantilla vinculada de camiseta) o `output/uniforme-campos-editables.ai` (asignaciones). `jugadores.csv` contiene los datos ficticios usados por las pruebas y sí se conserva en Git. Las herramientas trabajan con copias o documentos nuevos.

## Licencias

El panel incluye una pestaña **Licencia** que activa el equipo contra `license-server/` (Ed25519, leases firmados con clave fijada en `panel/license-config.js`, funciona sin conexión hasta el fin del lease). Solo se bloquean las funciones de producción; abrir, guardar y exportar nunca. La dirección del servidor se configura únicamente en `panel/license-config.js` (más el CSP de `panel/index.html`). Guía de prueba: `docs/PRUEBA-LICENCIA-PLUGIN.md`. Librerías de terceros fijadas en `panel/vendor/`.

## Límites actuales

- 10 uniformes por generación, tabla de 100 filas y lista de 50 000 caracteres.
- Acomodo rectangular; sin nesting por contornos.
- Adaptación proporcional del arte, con revisión visual de cobertura y logos.
- Una talla por fila para todo el conjunto; sin tallas independientes entre camiseta y pantalón.
- Nombre y dorsal variables en espalda; no se sustituyen automáticamente en pantalones.
- OCR, instalador comercial y nuevas plataformas pendientes. El licenciamiento está implementado pero sin verificar en Illustrator.

## Archivos locales e historial

Los AI, fuentes, pedidos, secretos, salidas y respaldos se excluyen mediante `.gitignore`. Los originales locales se conservan.

El repositorio ya tenía un commit con archivos AI. Excluirlos de los próximos commits **no los borra del historial anterior**. Antes de publicar ese historial, decide si son referencias autorizadas o si se preparará un historial limpio. No se ha reescrito el historial ni publicado este proyecto.
