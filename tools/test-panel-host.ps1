$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot 'close-working-copy.ps1')
$projectRoot=Split-Path -Parent $PSScriptRoot
$source=Join-Path $projectRoot 'output/uniforme-campos-editables.ai'
$before=(Get-FileHash -LiteralPath $source).Hash
$copy=Join-Path $projectRoot ('work/panel-test-'+[guid]::NewGuid().ToString('N')+'.ai')
Copy-Item -LiteralPath $source -Destination $copy
$rootJs=ConvertTo-Json $projectRoot.Replace('\','/') -Compress
$copyJs=ConvertTo-Json $copy.Replace('\','/') -Compress
$script=@"
(function(){
 var root=$rootJs,doc=null,prev=app.userInteractionLevel;
 try{
  app.userInteractionLevel=UserInteractionLevel.DONTDISPLAYALERTS;
  doc=app.open(new File($copyJs));doc.activate();
  $.evalFile(new File(root+'/panel/host.jsx'));
  function item(name){for(var i=0;i<doc.pageItems.length;i++)if(doc.pageItems[i].name===name)return doc.pageItems[i];throw new Error('Objeto no encontrado '+name);}
  function assign(name,role){doc.selection=null;item(name).selected=true;var s=SFPanel.dispatch('assign',role);if(s.indexOf('"ok":true')<0)throw new Error(s);}
  doc.selection=null;var invalid=SFPanel.dispatch('assign','front');if(invalid.indexOf('"ok":false')<0)throw new Error('Se aceptó selección vacía.');
  assign('FRENTE','front');assign('ESPALDA | CAMPOS EDITABLES','back');
  assign('MANGA_1','sleeveLeft');assign('MANGA_2','sleeveRight');assign('TIRA','strip');
  assign('CAMPO_NOMBRE','name');assign('CAMPO_NUMERO','number');
  var validation=SFPanel.dispatch('validate','');if(validation.indexOf('"ok":true')<0)throw new Error(validation);
  doc.save();
  return validation;
 }catch(e){return 'ERROR '+e.message+' linea '+e.line;}
 finally{app.userInteractionLevel=prev;}
})();
"@
$ai=New-Object -ComObject Illustrator.Application
try{$result=$ai.DoJavaScript($script)}finally{Close-WorkingCopy -Application $ai -CopyPath $copy}
if($result -like 'ERROR*'){throw $result}
$verify=@"
(function(){var root=$rootJs;$.evalFile(new File(root+'/panel/host.jsx'));var d=app.open(new File($copyJs));d.activate();return SFPanel.dispatch('validate','');})();
"@
try{$reopened=$ai.DoJavaScript($verify)}finally{Close-WorkingCopy -Application $ai -CopyPath $copy}
if($reopened -notlike '*"ok":true*'){throw $reopened}
if((Get-FileHash -LiteralPath $source).Hash -ne $before){throw 'Cambió la plantilla original.'}
Write-Output 'APROBADO: selección vacía rechazada, siete vínculos asignados, validación y reapertura con metadatos conservados; original intacto.'
Write-Output $reopened
