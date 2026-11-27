$ErrorActionPreference='Stop'
$projectRoot=Split-Path -Parent $PSScriptRoot
$source=Join-Path $projectRoot 'panel'
$destination=Join-Path $env:APPDATA 'Adobe/CEP/extensions/com.subliflow.designer'
$backup=Join-Path $projectRoot ('work/panel-install-'+[guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $backup -Force | Out-Null
$regPath='HKCU:\Software\Adobe\CSXS.7'
$previous=Get-ItemProperty -LiteralPath $regPath -Name PlayerDebugMode -ErrorAction SilentlyContinue
[pscustomobject]@{registryPath=$regPath;hadValue=($null -ne $previous);previousValue=if($previous){$previous.PlayerDebugMode}else{$null};extensionPath=$destination} | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $backup 'previous-settings.json') -Encoding utf8
if(Test-Path -LiteralPath $destination){Copy-Item -LiteralPath $destination -Destination (Join-Path $backup 'previous-extension') -Recurse}
New-Item -ItemType Directory -Path $destination -Force | Out-Null
Copy-Item -Path (Join-Path $source '*') -Destination $destination -Recurse -Force
New-Item -ItemType Directory -Path (Join-Path $destination 'data') -Force | Out-Null
Copy-Item -LiteralPath (Join-Path $projectRoot 'src/data/moldes-hombre.jsxinc') -Destination (Join-Path $destination 'data/moldes-hombre.jsxinc') -Force
Copy-Item -LiteralPath (Join-Path $projectRoot 'src/core/artboards.js') -Destination (Join-Path $destination 'data/artboards.js') -Force
Copy-Item -LiteralPath (Join-Path $projectRoot 'src/core/preview-layout.js') -Destination (Join-Path $destination 'data/preview-layout.js') -Force
foreach($core in @('compat','csv','layout','order','model','job')){Copy-Item -LiteralPath (Join-Path $projectRoot "src/core/$core.js") -Destination (Join-Path $destination "data/$core.js") -Force}
New-Item -Path $regPath -Force | Out-Null
New-ItemProperty -LiteralPath $regPath -Name PlayerDebugMode -PropertyType String -Value '1' -Force | Out-Null
Write-Output "Panel instalado: $destination"
Write-Output "Configuración anterior respaldada: $backup"
Write-Output 'Activa el modo de desarrollo CEP 7 para esta extensión sin firma comercial. Guarda tus documentos y reinicia Illustrator si el panel no aparece en Ventana > Extensiones.'
