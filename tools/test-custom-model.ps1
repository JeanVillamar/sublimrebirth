param([switch]$WithPants)
$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot 'close-working-copy.ps1')
$projectRoot=Split-Path -Parent $PSScriptRoot
$source=Join-Path $projectRoot 'output/plantilla1.ai'
$before=(Get-FileHash -LiteralPath $source).Hash
$out=Join-Path $projectRoot ('work/model-workflow-'+[guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $out -Force | Out-Null
$copy=Join-Path $out 'fuente.ai';Copy-Item -LiteralPath $source -Destination $copy
$extJs=ConvertTo-Json (Join-Path $env:APPDATA 'Adobe/CEP/extensions/com.subliflow.designer').Replace('\','/') -Compress
$copyJs=ConvertTo-Json $copy.Replace('\','/') -Compress
$outJs=ConvertTo-Json $out.Replace('\','/') -Compress
$pantsJs=if($WithPants){'true'}else{'false'}
$expectedJs=if($WithPants){6}else{4}
$script=@"
(function(){var ext=$extJs,out=$outJs,source=null,preview=null,restored=null,output=null,previous=app.userInteractionLevel,libraryFile=null;
function log(s){var f=new File(out+'/etapas.txt');f.encoding='UTF-8';f.open('a');f.writeln(s);f.close();}
try{
 app.userInteractionLevel=UserInteractionLevel.DONTDISPLAYALERTS;source=app.open(new File($copyJs));source.activate();
 var host=new File(ext+'/host.jsx');host.encoding='UTF-8';host.open('r');var code=host.read();host.close();eval(code);
 function call(action,role,config){var raw=SFPanel.dispatch(action,role||'',ext,config||null),r=$.global.SFJob?$.global.SFJob.parse(raw):null;if(!r||!r.ok)throw new Error(raw);return r;}
 call('modelStatus');$.evalFile(new File(ext+'/data/moldes-hombre.jsxinc'));$.evalFile(new File(ext+'/models.jsxinc'));call('newModel','',{modelName:'PRUEBA AUTOMATICA - MOLDES PROPIOS'});
 var base=SFSizeRegistry.sizes[2],mapping=[['FRENTE','FRENTE'],['ESPALDA','ESPALDA'],['MANGA_IZQ','MANGA'],['MANGA_DER','MANGA']];
 if($pantsJs){mapping.push(['PANTALON_IZQ','TIRA']);mapping.push(['PANTALON_DER','TIRA']);}
 for(var i=0;i<mapping.length;i++){
  var t=null;for(var j=0;j<base.pieces.length;j++)if(base.pieces[j].key===mapping[i][1])t=base.pieces[j];
  var path=source.pathItems.add(),anchors=[];for(j=0;j<t.nodes.length;j++)anchors.push(t.nodes[j].anchor);path.setEntirePath(anchors);path.closed=true;
  for(j=0;j<t.nodes.length;j++){path.pathPoints[j].leftDirection=t.nodes[j].left;path.pathPoints[j].rightDirection=t.nodes[j].right;path.pathPoints[j].pointType=t.nodes[j].smooth?PointType.SMOOTH:PointType.CORNER;}
  if(i>=4){var pw=(i===4?250:270)*72/25.4,ph=(i===4?350:380)*72/25.4;path.setEntirePath([[0,ph],[pw,ph],[pw,0],[pw*.22,0],[0,ph*.46]]);for(j=0;j<path.pathPoints.length;j++){path.pathPoints[j].leftDirection=path.pathPoints[j].anchor;path.pathPoints[j].rightDirection=path.pathPoints[j].anchor;}path.closed=true;
   var design=source.groupItems.add();design.name=mapping[i][0]+' - ARTE DE PRUEBA';var background=design.pathItems.rectangle(ph,0,pw,ph),color=new RGBColor();color.red=i===4?30:40;color.green=i===4?140:80;color.blue=i===4?90:190;background.filled=true;background.stroked=false;background.fillColor=color;source.selection=null;design.selected=true;call('assign',i===4?'pantsLeft':'pantsRight');
  }
  if(i===3)path.resize(95,95,true,true,true,true,95,Transformation.CENTER);
  source.selection=null;path.selected=true;call('captureModel','',{modelSize:'12',modelKey:mapping[i][0],modelRotation:i>=4?0:(t.rotation+360)%360});path.remove();
 }
 var saved=call('saveModel');for(i=saved.models.length-1;i>=0;i--)if(saved.models[i].name==='PRUEBA AUTOMATICA - MOLDES PROPIOS'){libraryFile=new File(Folder.userData+'/SubliFlow/models/'+saved.models[i].id);break;}
 if(saved.activeModel.sizes.join(',')!=='12')throw new Error('Talla propia perdida');log('captura de cuatro contornos y guardado OK');
 call('clear','strip');
 var model=SFModels.fromDocument(source);if(!model||model.sizes[0].pieces[2].boundsPt[2]-model.sizes[0].pieces[2].boundsPt[0]===model.sizes[0].pieces[3].boundsPt[2]-model.sizes[0].pieces[3].boundsPt[0])throw new Error('Mangas distintas no conservadas');
 if(!libraryFile)throw new Error('No se guardó la biblioteca');libraryFile.copy(out+'/modelo.json');var imported=SFModels.read(new File(out+'/modelo.json'));if(imported.sizes[0].size!=='12')throw new Error('Importación incorrecta');log('exportar y leer JSON OK');
 // Guardar copia usa el diálogo real, por eso esta prueba guarda el documento de trabajo con la API nativa.
 var opts=new IllustratorSaveOptions();opts.pdfCompatible=true;source.saveAs(new File(out+'/plantilla.ai'),opts);source.close(SaveOptions.DONOTSAVECHANGES);source=app.open(new File(out+'/plantilla.ai'));source.activate();
 var state=call('modelStatus');if(state.activeModel.sizes.join(',')!=='12')throw new Error('Modelo no conservado en AI');log('guardar y reabrir plantilla OK');
 var pr=call('preview','all');preview=app.activeDocument;if(pr.previewReport.pieces.length!==$expectedJs)throw new Error('Vista previa incompleta');preview.close(SaveOptions.DONOTSAVECHANGES);preview=null;source.activate();log('vista previa de talla propia OK');
 var csv=new File(out+'/jugadores.csv');csv.encoding='UTF-8';csv.open('w');csv.write('nombre,numero,talla,cantidad\nPEREZ,07,12,1');csv.close();call('loadCsv',csv.fsName);
 var config={widthMm:1200,heightMm:1200,marginMm:10,gapMm:8,mode:'section',labelsEnabled:true,labelFontPt:8};call('reviewOrder','',config);var first=call('generateOrder','',config);output=app.activeDocument;if(first.report.pieces.length!==$expectedJs||first.report.labels.length!==$expectedJs||!first.report.recoverable)throw new Error('Pedido incompleto');
 if($pantsJs){if(output.artboards[output.artboards.length-1].name.indexOf('PANTALONES')<0)throw Error('No separó pantalones');output.artboards.setActiveArtboardIndex(output.artboards.length-1);var png=new ExportOptionsPNG24();png.artBoardClipping=true;png.transparency=false;png.horizontalScale=12;png.verticalScale=12;output.exportFile(new File(out+'/pantalones.png'),ExportType.PNG24,png);log('ambos pantalones, etiquetas y mesa propia OK');}
 output.saveAs(new File(out+'/pedido.ai'),opts);output.close(SaveOptions.DONOTSAVECHANGES);output=null;log('generacion con etiquetas y guardado OK');
 source.activate();call('defaultModel');var rr=call('restoreJob',out+'/pedido.ai');restored=app.activeDocument;var rs=call('modelStatus');if(rs.activeModel.sizes.join(',')!=='12')throw new Error('No recuperó modelo embebido');
 var blocked=SFPanel.dispatch('generateOrder','',ext,config);if(blocked.indexOf('"ok":false')<0)throw new Error('Recuperó aprobación anterior');call('reviewOrder','',config);var second=call('generateOrder','',config);output=app.activeDocument;if(second.report.pieces.length!==$expectedJs)throw new Error('Regeneración incompleta');log('recuperar modelo y regenerar OK');
 output.close(SaveOptions.DONOTSAVECHANGES);output=null;
 if($pantsJs){restored.activate();config.replacement={row:2,unit:1,role:'pants'};call('reviewOrder','',config);var replacement=call('generateOrder','',config);output=app.activeDocument;if(replacement.report.pieces.length!==2||replacement.report.adaptedPieces!==2||replacement.report.labels.length!==2)throw Error('Reposición de pantalones incorrecta');output.close(SaveOptions.DONOTSAVECHANGES);output=null;log('reposición de ambos pantalones OK');}
 restored.close(SaveOptions.DONOTSAVECHANGES);restored=null;source.close(SaveOptions.DONOTSAVECHANGES);source=null;
 return 'OK';
}catch(e){log('ERROR '+e.message+' linea '+e.line);return 'ERROR '+e.message;}finally{if(libraryFile&&libraryFile.exists)libraryFile.remove();app.userInteractionLevel=previous;}
})();
"@
$ai=New-Object -ComObject Illustrator.Application
try{$result=$ai.DoJavaScript($script)}finally{
 foreach($name in @('fuente.ai','plantilla.ai','pedido.ai')){
  $workingPath=Join-Path $out $name
  if(Test-Path -LiteralPath $workingPath){Close-WorkingCopy -Application $ai -CopyPath $workingPath}
 }
}
if($result -ne 'OK'){throw $result}
if((Get-FileHash -LiteralPath $source).Hash -ne $before){throw 'Cambió el original.'}
Write-Output $out
Get-Content -LiteralPath (Join-Path $out 'etapas.txt')
