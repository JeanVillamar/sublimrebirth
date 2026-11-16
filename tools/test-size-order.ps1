$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'close-working-copy.ps1')
$projectRoot = Split-Path -Parent $PSScriptRoot
$run = 'pedido-tallas-' + [guid]::NewGuid().ToString('N')
$out = Join-Path $projectRoot ('output/' + $run)
New-Item -ItemType Directory -Path $out | Out-Null
$source = Join-Path $projectRoot '4. Manga Corta Cuello Redondo Hombre.ai'
$before = (Get-FileHash -LiteralPath $source).Hash
$rootJs = ConvertTo-Json $projectRoot.Replace('\','/') -Compress
$outJs = ConvertTo-Json $out.Replace('\','/') -Compress
$script = @"
(function(){
 var root=$rootJs,out=$outJs,previous=app.userInteractionLevel,result=null;
 try{
  app.userInteractionLevel=UserInteractionLevel.DONTDISPLAYALERTS;
  var files=['src/core/compat.js','src/core/csv.js','src/core/layout.js','src/core/artboards.js','src/core/order.js','src/data/moldes-hombre.jsxinc','scripts/host.jsxinc','scripts/pedido-host.jsxinc'];
  for(var i=0;i<files.length;i++) $.evalFile(new File(root+'/'+files[i]));
  var f=new File(root+'/jugadores.csv');f.encoding='UTF-8';if(!f.open('r'))throw new Error('CSV inaccesible');
  var text;try{text=f.read();}finally{f.close();}
  var plan=SFOrder.plan(text,SFSizeRegistry,{widthMm:1200,heightMm:1200,marginMm:10,gapMm:8,allowRotation:false,maxPages:20,mode:'material'});
  result=SFOrderHost.render(plan);
  var save=new IllustratorSaveOptions();save.pdfCompatible=true;
  for(i=0;i<result.documents.length;i++){
   var doc=result.documents[i];doc.activate();doc.saveAs(new File(out+'/pedido-completo.ai'),save);
   for(var a=0;a<doc.artboards.length;a++){
    doc.artboards.setActiveArtboardIndex(a);
    var png=new ExportOptionsPNG24();png.artBoardClipping=true;png.transparency=false;png.horizontalScale=25;png.verticalScale=25;
    doc.exportFile(new File(out+'/mesa-'+(a+1)+'.png'),ExportType.PNG24,png);
   }
  }
  result.report.config=plan.layout.config;result.report.sourceRegistrySha256=SFSizeRegistry.sourceSha256;
  SFHost.writeJson(new File(out+'/validacion.json'),result.report);
  SFHost.writeJson(new File(out+'/plan.json'),plan.layout);
  // Reabrir el archivo para comprobar que las mesas y piezas persistieron.
  var saved=app.open(new File(out+'/pedido-completo.ai'));
  if(saved.artboards.length!==plan.layout.pageCount||saved.groupItems.length!==plan.pieces.length)throw new Error('No se conservaron mesas o piezas al guardar.');
  var found07=false;
  for(i=0;i<saved.textFrames.length;i++)if(saved.textFrames[i].name==='CAMPO_NUMERO'&&saved.textFrames[i].contents==='07')found07=true;
  if(!found07)throw new Error('No se recuperó el dorsal 07.');
  result.report.reopenedFileVerified=true;
  SFHost.writeJson(new File(out+'/validacion.json'),result.report);
  return 'OK';
 }catch(e){return 'ERROR '+e.message+' | linea '+e.line+' | '+e.fileName;}
 finally{app.userInteractionLevel=previous;}
})();
"@
$aiApp = New-Object -ComObject Illustrator.Application
$result = $aiApp.DoJavaScript($script)
foreach($file in (Get-ChildItem -LiteralPath $out -Filter '*.ai')){
    Close-WorkingCopy -Application $aiApp -CopyPath $file.FullName
}
if($result -ne 'OK'){throw $result}
if((Get-FileHash -LiteralPath $source).Hash -ne $before){throw 'Cambió el original de tallas.'}
Copy-Item -LiteralPath (Join-Path $out 'validacion.json') -Destination (Join-Path $projectRoot 'docs/validacion/pedido-tallas.json')
Write-Output $out
Get-Content -LiteralPath (Join-Path $out 'validacion.json') -Raw
