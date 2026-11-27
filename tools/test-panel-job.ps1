param([switch]$ExternalText,[switch]$ManualInput)
$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot 'close-working-copy.ps1')
$projectRoot=Split-Path -Parent $PSScriptRoot
$source=Join-Path $projectRoot 'output/plantilla1.ai'
$before=(Get-FileHash -LiteralPath $source).Hash
$out=Join-Path $projectRoot ('output/pedido-recuperable-'+[guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $out | Out-Null
$copy=Join-Path $out 'fuente-prueba.ai';Copy-Item -LiteralPath $source -Destination $copy
$extension=Join-Path $env:APPDATA 'Adobe/CEP/extensions/com.subliflow.designer'
$extJs=ConvertTo-Json $extension.Replace('\','/') -Compress
$copyJs=ConvertTo-Json $copy.Replace('\','/') -Compress
$csvJs=ConvertTo-Json (Join-Path $projectRoot 'jugadores.csv').Replace('\','/') -Compress
$outJs=ConvertTo-Json $out.Replace('\','/') -Compress
$externalJs=if($ExternalText){'true'}else{'false'}
$manualJs=if($ManualInput){'true'}else{'false'}
$manualTextJs=ConvertTo-Json (Get-Content -LiteralPath (Join-Path $projectRoot 'jugadores.csv') -Raw -Encoding utf8) -Compress
$script=@"
(function(){var ext=$extJs,out=$outJs,previous=app.userInteractionLevel;
try{
 app.userInteractionLevel=UserInteractionLevel.DONTDISPLAYALERTS;
 var f=new File(ext+'/host.jsx');f.encoding='UTF-8';f.open('r');var code=f.read();f.close();eval(code);
 var source=app.open(new File($copyJs));source.activate();
 function ok(text){if(text.indexOf('"ok":true')<0)throw new Error(text);return text;}
 var fields=[],originalBounds=[];
 if($externalJs){
  for(var fi=0;fi<source.textFrames.length;fi++)try{var role=source.textFrames[fi].tags.getByName('SUBLIFLOW_BINDING_V1').value;if(role==='name'||role==='number')fields.push({item:source.textFrames[fi],role:role});}catch(e){}
  if(fields.length!==2)throw new Error('Faltan campos para la prueba de textos independientes');
  for(fi=0;fi<fields.length;fi++){var field=fields[fi].item,b=field.geometricBounds;originalBounds.push([b[0],b[1],b[2],b[3]]);field.move(source.layers[0],ElementPlacement.PLACEATEND);var after=field.geometricBounds;field.translate(b[0]-after[0],b[1]-after[1]);field.tags.getByName('SUBLIFLOW_BINDING_V1').remove();source.selection=null;field.textRange.select();ok(SFPanel.dispatch('assign',fields[fi].role,ext));}
 }
 if(!$manualJs)ok(SFPanel.dispatch('loadCsv',$csvJs,ext));
 var settings={widthMm:1200,heightMm:1200,marginMm:10,gapMm:8,mode:'player',labelsEnabled:true,labelFontPt:12,replacement:{row:4,unit:2,role:'back'}};
 if($manualJs){settings.orderText=$manualTextJs;settings.orderName='Pedido manual';}
 ok(SFPanel.dispatch('reviewOrder','',ext,settings));var result=ok(SFPanel.dispatch('generateOrder','',ext,settings));
 if($externalJs)for(fi=0;fi<fields.length;fi++){var field=fields[fi].item,b=field.geometricBounds;if(field.parent.typename!=='Layer')throw new Error('Se movió el texto original');for(var bi=0;bi<4;bi++)if(Math.abs(b[bi]-originalBounds[fi][bi])>.02)throw new Error('Cambió la posición del texto original');}
 var output=app.activeDocument,opts=new IllustratorSaveOptions();opts.pdfCompatible=true;output.saveAs(new File(out+'/reposicion.ai'),opts);
 var dataLayer=output.layers.getByName('SUBLIFLOW - DATOS DEL PEDIDO - NO IMPRIMIR');if(dataLayer.visible||dataLayer.printable)throw new Error('Datos internos visibles o imprimibles');
 return result;
}catch(e){return 'ERROR '+e.message+' linea '+e.line;}finally{app.userInteractionLevel=previous;}})();
"@
$ai=New-Object -ComObject Illustrator.Application
try{$result=$ai.DoJavaScript($script)}finally{Close-WorkingCopy -Application $ai -CopyPath $copy; if(Test-Path -LiteralPath (Join-Path $out 'reposicion.ai')){Close-WorkingCopy -Application $ai -CopyPath (Join-Path $out 'reposicion.ai')}}
if($result -like 'ERROR*'){throw $result}
$first=$result | ConvertFrom-Json
if(!$first.ok -or $first.report.pieces.Count -ne 1 -or $first.report.adaptedPieces -ne 1 -or $first.report.uniforms -ne 1 -or !$first.report.recoverable){throw 'Reposición inicial incorrecta.'}
$first.report | ConvertTo-Json -Depth 20 | Set-Content -LiteralPath (Join-Path $out 'verificacion.json') -Encoding utf8
& node (Join-Path $projectRoot 'tools/verify-art-order.cjs') (Join-Path $out 'verificacion.json')
if($LASTEXITCODE -ne 0){throw 'Geometría de reposición incorrecta.'}
$savedHash=(Get-FileHash -LiteralPath (Join-Path $out 'reposicion.ai')).Hash
$restore=@"
(function(){var ext=$extJs,out=$outJs,working=null,previous=app.userInteractionLevel;
try{
 app.userInteractionLevel=UserInteractionLevel.DONTDISPLAYALERTS;
 var f=new File(ext+'/host.jsx');f.encoding='UTF-8';f.open('r');var code=f.read();f.close();eval(code);
 function ok(text){if(text.indexOf('"ok":true')<0)throw new Error(text);return text;}
 var restored=ok(SFPanel.dispatch('restoreJob',out+'/reposicion.ai',ext));working=app.activeDocument;
 if(restored.indexOf('"row":4,"unit":2,"role":"back"')<0||restored.indexOf('ANA MARÍA')<0||restored.indexOf('"numero":"07"')<0)throw new Error('No recuperó lista o selección: '+restored);
 var check=SFPanel.validate(working);if(check.errors.length)throw new Error(check.errors.join('|'));
 var settings={widthMm:1200,heightMm:1200,marginMm:10,gapMm:8,mode:'player',labelsEnabled:true,labelFontPt:12,replacement:{row:4,unit:2,role:'back'}};
 var early=SFPanel.dispatch('generateOrder','',ext,settings);if(early.indexOf('"ok":false')<0)throw new Error('Recuperó una aprobación antigua');
 ok(SFPanel.dispatch('reviewOrder','',ext,settings));var generated=ok(SFPanel.dispatch('generateOrder','',ext,settings));
 var output=app.activeDocument,opts=new IllustratorSaveOptions();opts.pdfCompatible=true;output.saveAs(new File(out+'/reposicion-recuperada.ai'),opts);
 var png=new ExportOptionsPNG24();png.artBoardClipping=true;png.transparency=false;png.horizontalScale=15;png.verticalScale=15;output.exportFile(new File(out+'/reposicion.png'),ExportType.PNG24,png);
 return generated;
}catch(e){return 'ERROR '+e.message+' linea '+e.line;}finally{if(working){working.activate();working.close(SaveOptions.DONOTSAVECHANGES);}app.userInteractionLevel=previous;}})();
"@
try{$again=$ai.DoJavaScript($restore)}finally{Close-WorkingCopy -Application $ai -CopyPath (Join-Path $out 'reposicion.ai');if(Test-Path -LiteralPath (Join-Path $out 'reposicion-recuperada.ai')){Close-WorkingCopy -Application $ai -CopyPath (Join-Path $out 'reposicion-recuperada.ai')}}
if($again -like 'ERROR*'){throw $again}
$second=$again | ConvertFrom-Json
if(!$second.ok -or $second.report.pieces.Count -ne 1 -or $second.report.adaptedPieces -ne 1 -or $second.report.pieces[0].nameText -ne 'ANA MARÍA' -or $second.report.pieces[0].key -ne 'ESPALDA' -or $second.report.pieces[0].id -ne 'R4-U2-ESPALDA-1'){throw 'Reposición recuperada incorrecta.'}
$second.report | ConvertTo-Json -Depth 20 | Set-Content -LiteralPath (Join-Path $out 'verificacion-recuperada.json') -Encoding utf8
& node (Join-Path $projectRoot 'tools/verify-art-order.cjs') (Join-Path $out 'verificacion-recuperada.json')
if($LASTEXITCODE -ne 0){throw 'Geometría recuperada incorrecta.'}
if((Get-FileHash -LiteralPath $source).Hash -ne $before -or (Get-FileHash -LiteralPath (Join-Path $out 'reposicion.ai')).Hash -ne $savedHash){throw 'Cambió un archivo de origen.'}
Write-Output $out
Write-Output 'APROBADO: una espalda y una etiqueta; AI guardado, cerrado y recuperado sin CSV ni maestro externos; lista y ajustes conservados; requiere revisar; regeneración correcta y originales intactos.'
