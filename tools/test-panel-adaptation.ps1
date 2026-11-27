$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot 'close-working-copy.ps1')
$projectRoot=Split-Path -Parent $PSScriptRoot
$source=Join-Path $projectRoot 'output/plantilla1.ai'
$before=(Get-FileHash -LiteralPath $source).Hash
$out=Join-Path $projectRoot ('work/adaptation-'+[guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $out -Force | Out-Null
$copy=Join-Path $out 'fuente.ai'
Copy-Item -LiteralPath $source -Destination $copy
$copyJs=ConvertTo-Json $copy.Replace('\','/') -Compress
$extJs=ConvertTo-Json (Join-Path $projectRoot 'panel').Replace('\','/') -Compress
$csvJs=ConvertTo-Json (Join-Path $projectRoot 'jugadores.csv').Replace('\','/') -Compress
$script=@"
(function(){var source=null,preview=null,prev=app.userInteractionLevel;
try{
 app.userInteractionLevel=UserInteractionLevel.DONTDISPLAYALERTS;
 var ext=$extJs;source=app.open(new File($copyJs));source.activate();
 var host=new File(ext+'/host.jsx');host.encoding='UTF-8';host.open('r');var code=host.read();host.close();eval(code);
 var front=null;for(var i=0;i<source.pageItems.length;i++)try{if(source.pageItems[i].tags.getByName('SUBLIFLOW_BINDING_V1').value==='front')front=source.pageItems[i];}catch(e){}
 if(!front)throw new Error('Falta frente');var b=front.geometricBounds;
 var logo=front.pathItems.rectangle((b[1]+b[3])/2+12.5,(b[0]+b[2])/2-20,40,25);logo.name='TEST_LOGO_FIXED';logo.filled=true;logo.stroked=false;
 source.selection=null;logo.selected=true;
 var protectedResult=SFPanel.dispatch('protect','',ext);if(protectedResult.indexOf('"ok":true')<0)throw new Error(protectedResult);
 var result=SFPanel.dispatch('preview','XS,S,M,L,XL,XXL',ext);if(result.indexOf('"ok":true')<0)throw new Error(result);
 preview=app.activeDocument;if(preview===source)throw new Error('No se creó vista previa');var count=0;
 for(i=0;i<preview.pathItems.length;i++)if(preview.pathItems[i].name==='TEST_LOGO_FIXED'){var r=preview.pathItems[i].geometricBounds;if(Math.abs(r[2]-r[0]-40)>.03||Math.abs(r[1]-r[3]-25)>.03)throw new Error('Cambió el tamaño del logo');count++;}
 if(count!==6)throw new Error('Cantidad de logos incorrecta: '+count);
 preview.close(SaveOptions.DONOTSAVECHANGES);preview=null;source.activate();
 source.selection=null;logo.selected=true;var removed=SFPanel.dispatch('unprotect','',ext);if(removed.indexOf('"ok":true')<0)throw new Error(removed);
 var loaded=SFPanel.dispatch('loadCsv',$csvJs,ext);if(loaded.indexOf('"ok":true')<0)throw new Error(loaded);
 logo.hidden=true;var docs=app.documents.length;
 var blocked=SFPanel.dispatch('reviewOrder','',ext,{widthMm:1200,heightMm:1200,marginMm:10,gapMm:8,mode:'material'});
 if(blocked.indexOf('"ok":false')<0||blocked.indexOf('oculto')<0)throw new Error('No bloqueó un objeto oculto: '+blocked);
 if(app.documents.length!==docs)throw new Error('La revisión fallida dejó documentos temporales');
 return 'APROBADO: logo de 40 x 25 pt conserva sus medidas en seis tallas; regla reversible; objeto oculto bloquea producción sin documentos residuales; plantilla original intacta.';
}catch(e){return 'ERROR '+e.message+' linea '+e.line;}
finally{if(preview)preview.close(SaveOptions.DONOTSAVECHANGES);app.userInteractionLevel=prev;}})();
"@
$ai=New-Object -ComObject Illustrator.Application
try{$result=$ai.DoJavaScript($script)}finally{Close-WorkingCopy -Application $ai -CopyPath $copy}
if($result -like 'ERROR*'){throw $result}
if((Get-FileHash -LiteralPath $source).Hash -ne $before){throw 'Cambió el original.'}
Write-Output $result
