# SublimRebirth

> Nota: los identificadores técnicos (`subliflow-license`, `com.subliflow.designer`, claves `subliflow.*`, marcadores `SUBLIFLOW_*`, prefijo de licencia `SUBF-`, rutas de despliegue) conservan a propósito el nombre histórico `subliflow` por compatibilidad con instalaciones, archivos .ai y activaciones existentes. El nombre visible del producto es SublimRebirth.

Extensión CEP para preparar uniformes deportivos en Adobe Illustrator. Versión **0.9.4**, desarrollada y comprobada en **Windows con Illustrator CC 2017 / CEP 7**. No se anuncia compatibilidad con otras versiones sin probarlas.

Permite gestionar moldes editables por talla, vincular diseños y textos, introducir jugadores manualmente o desde CSV, previsualizar y generar pedidos en un documento con varias mesas. Incluye pantalones opcionales, cuatro distribuciones, etiquetas, reposiciones y recuperación de pedidos guardados.

- [Guía del panel](PANEL-DISENOS.md).
- [Alcance y reglas de desarrollo](proyecto.md).
- [Licenciamiento](LICENCIAMIENTO.md) y [servidor de licencias](license-server/README.md).

## Estructura

| Carpeta | Contenido |
|---|---|
| `panel/` | Interfaz CEP y automatización de Illustrator. |
| `src/core/` | Lógica compartida compatible con ExtendScript ES3. |
| `src/data/` | Registro de ejemplo: JSON fuente y JSX generado para Illustrator. |
| `tests/` | Pruebas automáticas con Node. |
| `tools/` | Instalación y verificaciones nativas vigentes. |
| `license-server/` | Servidor de licencias (FastAPI, Docker); ver su README. |
| `landing/` | Sitio público sublimrebirth.com (Astro + Tailwind, Docker); ver `landing/README.md`. |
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

## Instalador de pruebas para otra computadora

Para probar con una sola instalación en Illustrator 2017–2026, ejecuta `./tools/build-installer.ps1 -IllustratorUniversal`. El ejecutable, su SHA-256 y las instrucciones quedan en `dist/illustrator-2017-2026/`. El piloto comparte una sola copia del panel entre las versiones instaladas y configura el modo de pruebas para CEP 7 a 12. Comprueba la carga y la generación de un pedido en cada versión antes de anunciar compatibilidad.

Ejecuta `./tools/build-installer.ps1` desde PowerShell para generar `dist/SublimRebirth-<versión>-Instalador.exe`, su SHA-256 y un `LEEME.txt`. El compilador de .NET Framework viene con Windows; no se descargan herramientas para compilar. La compilación verifica todos los archivos del paquete y prueba instalación y actualización con respaldo en una carpeta temporal.

El `.exe` es autónomo para Windows 10/11 con .NET Framework 4.8 e Illustrator CC 2017. Instala para el usuario actual, conserva la extensión anterior, habilita CEP 7 en modo de pruebas y requiere cerrar Illustrator. No incluye AI, servidor, secretos ni activaciones de otro equipo. Cada equipo activa su propia licencia. Es un instalador de pruebas sin firma digital comercial. Consulta `tools/installer/LEEME.txt`.

### Piloto para Illustrator 2023

En un Windows que permita ejecutar scripts de PowerShell, ejecuta `./tools/build-installer.ps1 -Illustrator2023Pilot`. Genera `SublimRebirth-<versión>-Illustrator-2023-Piloto.exe`, su archivo `.sha256` y un `LEEME.txt` en `dist/illustrator-2023-pilot/`, sin sobrescribir los paquetes de CC 2017 ni de 2026. Usa la versión de `package.json` y una copia del panel actual; solo el manifiesto de esa copia se adapta a Illustrator 2023 (27.x) y CEP 11. La compatibilidad queda pendiente de validación en Illustrator 2023.

Al pulsar **Instalar**, el piloto instala en la carpeta CEP del usuario, respalda la extensión anterior y habilita `PlayerDebugMode` solo en `HKEY_CURRENT_USER\Software\Adobe\CSXS.11`. El panel comparte carpeta con los otros instaladores: el respaldo no permite usar las versiones en paralelo con el mismo usuario. Para validar en otro equipo, lleva los tres archivos y sigue [las instrucciones del piloto](tools/installer/LEEME-Illustrator-2023.txt).

### Piloto para Illustrator 2026

En un Windows que permita ejecutar scripts de PowerShell, ejecuta `./tools/build-installer.ps1 -Illustrator2026Pilot`. Genera `SublimRebirth-<versión>-Illustrator-2026-Piloto.exe`, su SHA-256 y un `LEEME.txt` en `dist/illustrator-2026-pilot/` sin sobrescribir el instalador de CC 2017. El piloto apunta exclusivamente a Illustrator 2026 (30.x) y CEP 12; no supone compatibilidad comprobada en Illustrator.

El piloto instala en la misma carpeta de extensión para el usuario, con respaldo de la versión anterior. Sigue `tools/installer/LEEME-Illustrator-2026.txt` para probar que el panel aparezca, abra y funcione con una copia de una plantilla.

Los dos conmutadores de piloto son mutuamente excluyentes: si pasas ambos, la compilación se rechaza antes de crear archivos. `./tests/installer-pilot.test.ps1` comprueba el rechazo, los tres paquetes y la conservación de los artefactos previos en un directorio temporal aislado, sin tocar Illustrator ni el registro real. Si la política de PowerShell bloquea los scripts, usa un equipo autorizado para compilar y ejecutar esta prueba.

## Licencias

El panel incluye una pestaña **Licencia** que activa el equipo contra `license-server/` (Ed25519, leases firmados con clave fijada en `panel/license-config.js`, funciona sin conexión hasta el fin del lease). Sin una licencia utilizable, el panel abre en **Licencia** y deshabilita las otras pestañas. Puedes seguir abriendo, guardando y exportando desde los menús de Illustrator. La dirección del servidor se configura únicamente en `panel/license-config.js` (más el CSP de `panel/index.html`). Guía de prueba: `docs/PRUEBA-LICENCIA-PLUGIN.md`. Librerías de terceros fijadas en `panel/vendor/`.

## Límites actuales

- 30 uniformes por pedido, tabla de 100 filas y lista de 50 000 caracteres.
- Acomodo rectangular; sin nesting por contornos.
- Adaptación proporcional del arte, con revisión visual de cobertura y logos.
- Una talla por fila para todo el conjunto; sin tallas independientes entre camiseta y pantalón.
- Nombre y número de espalda variables. El número de pantalón se rellena cuando se vincula un texto editable en una de sus piezas.
- OCR, instalador comercial y nuevas plataformas pendientes. El licenciamiento está implementado pero sin verificar en Illustrator.

## Archivos locales e historial

Los AI, fuentes, pedidos, secretos, salidas y respaldos se excluyen mediante `.gitignore`. Los originales locales se conservan.

El repositorio ya tenía un commit con archivos AI. Excluirlos de los próximos commits **no los borra del historial anterior**. Antes de publicar ese historial, decide si son referencias autorizadas o si se preparará un historial limpio. No se ha reescrito el historial ni publicado este proyecto.
