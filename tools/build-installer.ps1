<#
.SYNOPSIS
Compila y verifica el instalador de pruebas de SublimRebirth.
.PARAMETER Illustrator2026Pilot
Genera el piloto para Illustrator 2026 / CEP 12 en un directorio separado.
.PARAMETER Illustrator2023Pilot
Genera el piloto para Illustrator 2023 / CEP 11 en un directorio separado.
.PARAMETER Illustrator2019Pilot
Genera el piloto para Illustrator CC 2019 / CEP 9 en un directorio separado.
.PARAMETER IllustratorUniversal
Genera un instalador compartido para Illustrator 2017–2026 / CEP 7–12.
.NOTES
Usa como máximo un piloto. Sin opciones se genera el instalador de Illustrator CC 2017.
#>
[CmdletBinding()]
param([switch]$Illustrator2026Pilot,[switch]$Illustrator2023Pilot,[switch]$Illustrator2019Pilot,[switch]$IllustratorUniversal)

$ErrorActionPreference='Stop'
if($Illustrator2023Pilot -and $Illustrator2026Pilot){throw 'No combines -Illustrator2023Pilot y -Illustrator2026Pilot.'}
$selectedPilots=@($Illustrator2019Pilot,$Illustrator2023Pilot,$Illustrator2026Pilot,$IllustratorUniversal) | Where-Object { $_ }
if(@($selectedPilots).Count -gt 1){throw 'Selecciona un solo piloto de Illustrator.'}
$projectRoot=Split-Path -Parent $PSScriptRoot
$version=(Get-Content -LiteralPath (Join-Path $projectRoot 'package.json') -Raw | ConvertFrom-Json).version
if($version -notmatch '^\d+\.\d+\.\d+$'){throw 'Versión inválida.'}
$compiler=Join-Path $env:WINDIR 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
if(!(Test-Path -LiteralPath $compiler)){$compiler=Join-Path $env:WINDIR 'Microsoft.NET/Framework/v4.0.30319/csc.exe'}
if(!(Test-Path -LiteralPath $compiler)){throw 'Se necesita el compilador de .NET Framework incluido en Windows.'}
$build=Join-Path $projectRoot ('work/installer-'+[guid]::NewGuid().ToString('N'))
$payload=Join-Path $build 'payload'
$dist=Join-Path $projectRoot 'dist'
$exeName="SublimRebirth-$version-Instalador.exe"
$readme='LEEME.txt'
$compilerOptions=@()
$pilotYear=$null
if($Illustrator2026Pilot){
 $pilotYear='2026'
 $pilotHostRange='[30.0,30.99]'
 $pilotCepRuntime='12.0'
}elseif($Illustrator2023Pilot){
 $pilotYear='2023'
 $pilotHostRange='[27.0,27.99]'
 $pilotCepRuntime='11.0'
}elseif($Illustrator2019Pilot){
 $pilotYear='2019'
 $pilotHostRange='[23.0,23.99]'
 $pilotCepRuntime='9.0'
}
if($pilotYear){
 $dist=Join-Path $dist "illustrator-$pilotYear-pilot"
 $exeName="SublimRebirth-$version-Illustrator-$pilotYear-Piloto.exe"
 $readme="LEEME-Illustrator-$pilotYear.txt"
 $compilerOptions=@("/define:ILLUSTRATOR_${pilotYear}_PILOT")
}
if($IllustratorUniversal){
 $dist=Join-Path $dist 'illustrator-2017-2026'
 $exeName="SublimRebirth-$version-Illustrator-2017-2026.exe"
 $readme='LEEME-Illustrator-2017-2026.txt'
 $compilerOptions=@('/define:ILLUSTRATOR_UNIVERSAL')
 $pilotHostRange='[21.0,30.99]'
 $pilotCepRuntime='7.0'
}
New-Item -ItemType Directory -Path $payload,$dist -Force | Out-Null
Copy-Item -Path (Join-Path $projectRoot 'panel/*') -Destination $payload -Recurse
if($pilotYear -or $IllustratorUniversal){
 $pilotManifest=Join-Path $payload 'CSXS/manifest.xml'
 $xml=New-Object System.Xml.XmlDocument
 $xml.XmlResolver=$null
 $xml.Load($pilotManifest)
 $xml.SelectSingleNode('/ExtensionManifest/ExecutionEnvironment/HostList/Host[@Name="ILST"]').SetAttribute('Version',$pilotHostRange)
 $xml.SelectSingleNode('/ExtensionManifest/ExecutionEnvironment/RequiredRuntimeList/RequiredRuntime[@Name="CSXS"]').SetAttribute('Version',$pilotCepRuntime)
 $xml.Save($pilotManifest)
}
New-Item -ItemType Directory -Path (Join-Path $payload 'data') -Force | Out-Null
Copy-Item -LiteralPath (Join-Path $projectRoot 'src/data/moldes-hombre.jsxinc') -Destination (Join-Path $payload 'data/moldes-hombre.jsxinc')
foreach($core in @('compat','csv','layout','order','model','job','artboards','preview-layout')){
 Copy-Item -LiteralPath (Join-Path $projectRoot "src/core/$core.js") -Destination (Join-Path $payload "data/$core.js")
}
# Only extension sources and the compiled example registry are packaged. No AI, server or activation cache.
$hashes=Get-ChildItem -LiteralPath $payload -Recurse -File | Sort-Object FullName | ForEach-Object {
 $relative=$_.FullName.Substring($payload.Length+1).Replace('\','/')
 (Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256).Hash.ToLowerInvariant()+'  '+$relative
}
$utf8=New-Object System.Text.UTF8Encoding($false)
[IO.File]::WriteAllLines((Join-Path $payload 'package-manifest.txt'),[string[]]$hashes,$utf8)
$zip=Join-Path $build 'payload.zip'
Compress-Archive -Path (Join-Path $payload '*') -DestinationPath $zip
$assembly=Join-Path $build 'Version.cs'
[IO.File]::WriteAllText($assembly,('[assembly:System.Reflection.AssemblyVersion("'+$version+'.0")][assembly:System.Reflection.AssemblyTitle("SublimRebirth")][assembly:System.Reflection.AssemblyProduct("SublimRebirth · Instalador de pruebas")]'),$utf8)
$manifest=Join-Path $build 'app.manifest'
[IO.File]::WriteAllText($manifest,'<?xml version="1.0" encoding="utf-8"?><assembly manifestVersion="1.0" xmlns="urn:schemas-microsoft-com:asm.v1"><trustInfo xmlns="urn:schemas-microsoft-com:asm.v3"><security><requestedPrivileges><requestedExecutionLevel level="asInvoker" uiAccess="false"/></requestedPrivileges></security></trustInfo></assembly>',$utf8)
$exe=Join-Path $dist $exeName
& $compiler @compilerOptions /nologo /target:winexe /platform:anycpu /optimize+ ("/out:"+$exe) ("/win32manifest:"+$manifest) ("/resource:"+$zip+',payload.zip') /reference:System.Windows.Forms.dll /reference:System.Drawing.dll /reference:System.IO.Compression.dll /reference:System.IO.Compression.FileSystem.dll (Join-Path $PSScriptRoot 'installer/Setup.cs') $assembly
if($LASTEXITCODE -ne 0){throw 'No se pudo compilar el instalador.'}
$report=Join-Path $build 'self-test.txt'
$run=Start-Process -FilePath $exe -ArgumentList @('--self-test',('"'+$report+'"')) -WindowStyle Hidden -Wait -PassThru
if($run.ExitCode -ne 0){throw (Get-Content -LiteralPath $report -Raw)}
Get-Content -LiteralPath $report
$hash=(Get-FileHash -LiteralPath $exe -Algorithm SHA256).Hash.ToLowerInvariant()
[IO.File]::WriteAllText(($exe+'.sha256'),$hash+'  '+[IO.Path]::GetFileName($exe)+"`r`n",$utf8)
Copy-Item -LiteralPath (Join-Path $PSScriptRoot ('installer/'+$readme)) -Destination (Join-Path $dist 'LEEME.txt') -Force
Write-Output "Instalador: $exe"
Write-Output "SHA-256: $hash"
