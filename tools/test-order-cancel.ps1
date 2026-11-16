$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$rootJs = ConvertTo-Json $projectRoot.Replace('\','/') -Compress
$ai = New-Object -ComObject Illustrator.Application
$initialCount = [int]$ai.DoJavaScript('app.documents.length')
$script = @"
(function(){
var root=$rootJs;
var files=['src/core/compat.js','src/core/csv.js','src/core/layout.js','src/core/artboards.js','src/core/order.js','src/data/moldes-hombre.jsxinc','scripts/pedido-host.jsxinc'];
for(var i=0;i<files.length;i++) $.evalFile(new File(root+'/'+files[i]));
var plan=SFOrder.plan('nombre,numero,talla,cantidad\nPRUEBA,07,M,1',SFSizeRegistry,{widthMm:1200,heightMm:1200,marginMm:10,gapMm:8,allowRotation:false,maxPages:20,mode:'player'});
var calls=0;
try{SFOrderHost.render(plan,{cancelled:function(){return calls++>0;}});return 'ERROR: no canceló';}
catch(e){return e.message==='Generación cancelada.'?'OK':e.message;}
})();
"@
$result=$ai.DoJavaScript($script)
$finalCount=[int]$ai.DoJavaScript('app.documents.length')
if($result -ne 'OK' -or $initialCount -ne $finalCount){throw "Cancelación fallida: $result, documentos antes $initialCount después $finalCount"}
Write-Output "Cancelación tras la primera pieza comprobada; documentos del usuario conservados: $finalCount."
