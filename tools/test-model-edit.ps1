$ErrorActionPreference='Stop'
$projectRoot=Split-Path -Parent $PSScriptRoot
$out=Join-Path $projectRoot ('work/model-edit-'+[guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $out | Out-Null
$outJs=ConvertTo-Json $out.Replace('\','/') -Compress
$extJs=ConvertTo-Json (Join-Path $env:APPDATA 'Adobe/CEP/extensions/com.subliflow.designer').Replace('\','/') -Compress
$script=@"
(function(){var ext=$extJs,out=$outJs,prior=app.documents.length?app.activeDocument:null,d=null,oldDoc=null,id=null,previous=app.userInteractionLevel;
function log(s){var f=new File(out+'/etapas.txt');f.encoding='UTF-8';f.open('a');f.writeln(s);f.close();}
function textFile(file){file.encoding='UTF-8';if(!file.open('r'))throw Error('Lectura fallida');var text=file.read();file.close();return text;}
try{
 app.userInteractionLevel=UserInteractionLevel.DONTDISPLAYALERTS;d=app.documents.add(DocumentColorSpace.RGB,1000,1400);var layer=d.layers[0];
 var host=new File(ext+'/host.jsx');var code=textFile(host);eval(code);
 function call(action,role,settings){var raw=SFPanel.dispatch(action,role||'',ext,settings||null),result=$.global.SFJob.parse(raw);if(!result.ok)throw Error(raw);return result;}
 call('modelStatus');$.evalFile(new File(ext+'/models.jsxinc'));
 function capture(size,key,width,height){d.activate();if(!d.activeLayer.visible||d.activeLayer.locked)throw Error('Quedó una capa activa no editable');var p=layer.pathItems.rectangle(1000,0,width,height);d.selection=null;p.selected=true;var result=call('captureModel','',{modelSize:size,modelKey:key,modelRotation:0});p.remove();return result;}
 var keys=['FRENTE','ESPALDA','MANGA_IZQ','MANGA_DER'];call('newModel','',{modelName:'PRUEBA EDICION ORIGINAL'});for(var i=0;i<keys.length;i++)capture('08',keys[i],300,500);
 var created=call('saveModel');id=created.savedModelId;if(!id)throw Error('No devolvió identificador');var library=new File(Folder.userData+'/SubliFlow/models/'+id),before=textFile(library);
 var opts=new IllustratorSaveOptions();opts.pdfCompatible=true;d.saveAs(new File(out+'/original.ai'),opts);new File(out+'/original.ai').copy(out+'/copia-anterior.ai');log('modelo original guardado y copia AI conservada');
 var edit=call('editModel',id);if(!edit.modelDraftUpdating||edit.modelDraft.sizes[0].size!=='08')throw Error('No cargó edición');capture('08','FRENTE',340,520);capture('08','TIRA',300,80);for(i=0;i<keys.length;i++)capture('10',keys[i],330,510);
 var invalid=$.global.SFJob.parse(SFPanel.dispatch('saveModel','',ext,{modelName:'PRUEBA EDICION ACTUALIZADA'}));if(invalid.ok||textFile(library)!==before)throw Error('Borrador incompleto sobrescribió original');log('rechazo de modelo incompleto sin sobrescritura OK');
 capture('10','TIRA',300,80);var saved=call('saveModel','',{modelName:'PRUEBA EDICION ACTUALIZADA'});if(saved.savedModelId!==id)throw Error('Creó otra entrada');var updated=SFModels.load(id);if(updated.name!=='PRUEBA EDICION ACTUALIZADA'||updated.sizes.length!==2||Math.abs(updated.sizes[0].pieces[0].boundsPt[2]-updated.sizes[0].pieces[0].boundsPt[0]-340)>.01)throw Error('Actualización incompleta');log('renombrar, sustituir contorno, añadir pieza y talla en la misma entrada OK');
 var backups=new Folder(Folder.userData+'/SubliFlow/models').getFiles(id+'.backup-*');if(backups.length<1||textFile(backups[0])!==before)throw Error('No conservó respaldo original');log('respaldo anterior verificado');
 var savedText=textFile(library);call('editModel',id);call('removeModelPiece','',{modelSize:'08',modelKey:'TIRA'});call('cancelModelEdit');if(textFile(library)!==savedText)throw Error('Cancelar modificó biblioteca');log('cancelar conserva modelo guardado OK');
 call('editModel',id);call('removeModelPiece','',{modelSize:'08',modelKey:'TIRA'});call('removeModelSize','',{modelSize:'10'});call('saveModel','',{modelName:'PRUEBA EDICION FINAL'});var finalModel=SFModels.load(id);if(finalModel.sizes.length!==1||finalModel.sizes[0].pieces.length!==4)throw Error('No quitó talla o pieza');log('quitar pieza y talla, guardar y volver a leer OK');
 oldDoc=app.open(new File(out+'/copia-anterior.ai'));var old=SFModels.fromDocument(oldDoc);if(old.name!=='PRUEBA EDICION ORIGINAL'||old.sizes.length!==1||old.sizes[0].pieces.length!==4||Math.abs(old.sizes[0].pieces[0].boundsPt[2]-old.sizes[0].pieces[0].boundsPt[0]-300)>.01)throw Error('Cambió una plantilla anterior');log('AI anterior conserva nombre, talla y contorno originales OK');
 return 'OK';
}catch(e){log('ERROR '+e.message+' linea '+e.line);return 'ERROR '+e.message;}finally{
 if(oldDoc)oldDoc.close(SaveOptions.DONOTSAVECHANGES);if(d)d.close(SaveOptions.DONOTSAVECHANGES);if(prior)prior.activate();
 if(id){var home=new Folder(Folder.userData+'/SubliFlow/models'),owned=home.getFiles(id+'.backup-*');for(var bi=0;bi<owned.length;bi++){owned[bi].copy(out+'/respaldo-'+bi+'.json');owned[bi].remove();}var file=new File(home+'/'+id);if(file.exists){file.copy(out+'/modelo-final.json');file.remove();}}
 app.userInteractionLevel=previous;
}})();
"@
$ai=New-Object -ComObject Illustrator.Application
$result=$ai.DoJavaScript($script)
if($result -ne 'OK'){throw $result}
Write-Output $out
Get-Content -LiteralPath (Join-Path $out 'etapas.txt')

