param([switch]$Installed,[switch]$AllSizes)
$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot 'close-working-copy.ps1')
$projectRoot=Split-Path -Parent $PSScriptRoot
$source=Join-Path $projectRoot 'output/plantilla1.ai'
$hash=(Get-FileHash -LiteralPath $source).Hash
$out=Join-Path $projectRoot ('output/preview-panel-'+[guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $out | Out-Null
$copy=Join-Path $out 'fuente-prueba.ai'
Copy-Item -LiteralPath $source -Destination $copy
$rootJs=ConvertTo-Json $projectRoot.Replace('\','/') -Compress
$copyJs=ConvertTo-Json $copy.Replace('\','/') -Compress
$outJs=ConvertTo-Json $out.Replace('\','/') -Compress
$extensionRoot=if($Installed){Join-Path $env:APPDATA 'Adobe/CEP/extensions/com.subliflow.designer'}else{Join-Path $projectRoot 'panel'}
$extensionJs=ConvertTo-Json $extensionRoot.Replace('\','/') -Compress
$sizesCode=if($AllSizes){'XS,S,M,L,XL,XXL'}else{'S,M,L'}
$sizesJs=ConvertTo-Json $sizesCode -Compress
$expectedBoards=if($AllSizes){6}else{3}
$script=@"
(function(){var root=$rootJs,out=$outJs,previous=app.userInteractionLevel;
try{
app.userInteractionLevel=UserInteractionLevel.DONTDISPLAYALERTS;
// Cargar desde texto reproduce un arranque sin $.fileName fiable, como ocurre en CEP.
var extension=$extensionJs,hostFile=new File(extension+'/host.jsx');hostFile.encoding='UTF-8';if(!hostFile.open('r'))throw new Error('No se pudo leer host.jsx');var hostCode;try{hostCode=hostFile.read();}finally{hostFile.close();}eval(hostCode);
var source=app.open(new File($copyJs));source.activate();
var result=SFPanel.dispatch('preview',$sizesJs,extension);
if(result.indexOf('"ok":true')<0)return result;
var d=app.activeDocument;if(d===source)throw new Error('No se creó la vista previa.');
if(d.artboards.length!==$expectedBoards)throw new Error('Cantidad de mesas incorrecta.');
var save=new IllustratorSaveOptions();save.pdfCompatible=true;d.saveAs(new File(out+'/vista-previa-S-M-L.ai'),save);
for(var i=0;i<d.artboards.length;i++){
d.artboards.setActiveArtboardIndex(i);var png=new ExportOptionsPNG24();png.artBoardClipping=true;png.transparency=false;png.horizontalScale=15;png.verticalScale=15;
d.exportFile(new File(out+'/talla-'+i+'.png'),ExportType.PNG24,png);
}
return result;
}catch(e){return 'ERROR '+e.message+' linea '+e.line;}
finally{app.userInteractionLevel=previous;}})();
"@
$ai=New-Object -ComObject Illustrator.Application
$result=$ai.DoJavaScript($script)
Close-WorkingCopy -Application $ai -CopyPath $copy
$dest=Join-Path $out 'vista-previa-S-M-L.ai'
if(Test-Path -LiteralPath $dest){Close-WorkingCopy -Application $ai -CopyPath $dest}
if($result -like 'ERROR*'){throw $result}
$parsed=$result | ConvertFrom-Json
if(!$parsed.ok){throw $parsed.message}
$parsed.previewReport | ConvertTo-Json -Depth 20 | Set-Content -LiteralPath (Join-Path $out 'verificacion.json') -Encoding utf8
if($parsed.previewReport.pieces.Count -ne (5*$expectedBoards)){throw 'Cantidad de piezas inesperada.'}
if((Get-FileHash -LiteralPath $source).Hash -ne $hash){throw 'Cambió la plantilla fuente.'}
Write-Output $out
Write-Output "APROBADO: $expectedBoards tallas, $($parsed.previewReport.pieces.Count) piezas, dimensiones y cabida verificadas, plantilla original intacta."
