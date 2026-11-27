param([string]$Mode='material',[switch]$Labels,[int]$LabelFontPt=8)
$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot 'close-working-copy.ps1')
$projectRoot=Split-Path -Parent $PSScriptRoot
$source=Join-Path $projectRoot 'output/plantilla1.ai'
$csv=Join-Path $projectRoot 'jugadores.csv'
$before=(Get-FileHash -LiteralPath $source).Hash
$out=Join-Path $projectRoot ('output/pedido-arte-'+[guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $out | Out-Null
$copy=Join-Path $out 'fuente-prueba.ai';Copy-Item -LiteralPath $source -Destination $copy
$extension=Join-Path $env:APPDATA 'Adobe/CEP/extensions/com.subliflow.designer'
$extJs=ConvertTo-Json $extension.Replace('\','/') -Compress
$copyJs=ConvertTo-Json $copy.Replace('\','/') -Compress
$csvJs=ConvertTo-Json $csv.Replace('\','/') -Compress
$outJs=ConvertTo-Json $out.Replace('\','/') -Compress
$modeJs=ConvertTo-Json $Mode -Compress
$labelsJs=if($Labels){'true'}else{'false'}
$script=@"
(function(){var extension=$extJs,out=$outJs,previous=app.userInteractionLevel;
try{
app.userInteractionLevel=UserInteractionLevel.DONTDISPLAYALERTS;
var f=new File(extension+'/host.jsx');f.encoding='UTF-8';f.open('r');var code=f.read();f.close();eval(code);
var source=app.open(new File($copyJs));source.activate();
var loaded=SFPanel.dispatch('loadCsv',$csvJs,extension);if(loaded.indexOf('"ok":true')<0)throw new Error(loaded);
var settings={widthMm:1200,heightMm:1200,marginMm:10,gapMm:8,mode:$modeJs,labelsEnabled:$labelsJs,labelFontPt:$LabelFontPt};
var notReviewed=SFPanel.dispatch('generateOrder','',extension,settings);if(notReviewed.indexOf('"ok":false')<0)throw new Error('Generó sin revisar.');
var reviewed=SFPanel.dispatch('reviewOrder','',extension,settings);if(reviewed.indexOf('"ok":true')<0)throw new Error(reviewed);
if(app.activeDocument!==source)throw new Error('La revisión cambió el documento activo.');
var generated=SFPanel.dispatch('generateOrder','',extension,settings);if(generated.indexOf('"ok":true')<0)throw new Error(generated);
var output=app.activeDocument;if(output===source)throw new Error('No se creó el pedido.');
var destination=new File(out+'/pedido-completo.ai');if(destination.exists)throw new Error('La prueba no sobrescribe archivos.');var saveOptions=new IllustratorSaveOptions();saveOptions.pdfCompatible=true;output.saveAs(destination,saveOptions);
for(var i=0;i<output.artboards.length;i++){output.artboards.setActiveArtboardIndex(i);var png=new ExportOptionsPNG24();png.artBoardClipping=true;png.transparency=false;png.horizontalScale=15;png.verticalScale=15;output.exportFile(new File(out+'/mesa-'+i+'.png'),ExportType.PNG24,png);}
output.close(SaveOptions.DONOTSAVECHANGES);source.activate();
return generated;
}catch(e){return 'ERROR '+e.message+' linea '+e.line;}
finally{app.userInteractionLevel=previous;}})();
"@
$ai=New-Object -ComObject Illustrator.Application
$result=$ai.DoJavaScript($script)
Close-WorkingCopy -Application $ai -CopyPath $copy
$dest=Join-Path $out 'pedido-completo.ai'
if(Test-Path -LiteralPath $dest){Close-WorkingCopy -Application $ai -CopyPath $dest}
if($result -like 'ERROR*'){throw $result}
$parsed=$result | ConvertFrom-Json
if(!$parsed.ok){throw $parsed.message}
$parsed.report | ConvertTo-Json -Depth 20 | Set-Content -LiteralPath (Join-Path $out 'verificacion.json') -Encoding utf8
if($parsed.report.uniforms -ne 4 -or $parsed.report.pieces.Count -ne 20){throw 'Cantidad incorrecta.'}
$backs=@($parsed.report.pieces | Where-Object key -eq 'ESPALDA')
if($backs.Count -ne 4){throw 'Faltan espaldas.'}
foreach($piece in $backs){if($piece.nameText -ne $piece.nombre -or $piece.numberText -ne $piece.numero){throw 'Texto de espalda incorrecto.'}}
if((Get-FileHash -LiteralPath $source).Hash -ne $before){throw 'Cambió el original.'}
$destJs=ConvertTo-Json $dest.Replace('\','/') -Compress
$verify=@"
(function(){var d=app.open(new File($destJs)),count=0,names=[],labelCount=0,rasterCount=d.rasterItems.length;
for(var i=0;i<d.groupItems.length;i++)if(d.groupItems[i].parent.typename==='Layer'&&d.groupItems[i].parent.printable)count++;
for(i=0;i<d.textFrames.length;i++){var t=d.textFrames[i];try{if(t.tags.getByName('SUBLIFLOW_VARIABLE_V1').value==='name')names.push(t.contents);}catch(e){}try{if(t.tags.getByName('SUBLIFLOW_LABEL_V1').value)labelCount++;}catch(e){}}
return count+'|'+d.artboards.length+'|'+names.join(',')+'|'+rasterCount+'|'+labelCount;})();
"@
try{$persisted=$ai.DoJavaScript($verify)}finally{Close-WorkingCopy -Application $ai -CopyPath $dest}
$parts=$persisted -split '\|'
if([int]$parts[0] -ne 20 -or [int]$parts[1] -ne $parsed.report.pageCount -or [int]$parts[3] -le 0){throw "No se conservaron piezas, mesas o arte: $persisted"}
$expectedLabels=if($Labels){20}else{0}
if([int]$parts[4] -ne $expectedLabels){throw "No se conservaron las etiquetas: $persisted"}
foreach($expectedName in @('PÉREZ','MUÑOZ','ANA MARÍA')){if(!$parts[2].Contains($expectedName)){throw "No se recuperó el nombre $expectedName"}}
& node (Join-Path $projectRoot 'tools/verify-art-order.cjs') (Join-Path $out 'verificacion.json')
if($LASTEXITCODE -ne 0){throw 'Falló la comprobación independiente de geometría.'}
Write-Output $out
Write-Output "APROBADO: flujo del panel, método $Mode, cuatro uniformes y veinte piezas con arte."
