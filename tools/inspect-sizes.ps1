$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'close-working-copy.ps1')
$projectRoot = Split-Path -Parent $PSScriptRoot
$source = Join-Path $projectRoot '4. Manga Corta Cuello Redondo Hombre.ai'
$hash = (Get-FileHash -LiteralPath $source).Hash
$copy = Join-Path $projectRoot ('work/tallas-' + [guid]::NewGuid().ToString('N') + '.ai')
Copy-Item -LiteralPath $source -Destination $copy
$rootJs = ConvertTo-Json $projectRoot.Replace('\','/') -Compress
$copyJs = ConvertTo-Json $copy.Replace('\','/') -Compress
$script = @"
(function(){
    var root=$rootJs, previous=app.userInteractionLevel, doc=null;
    try {
        app.userInteractionLevel=UserInteractionLevel.DONTDISPLAYALERTS;
        doc=app.open(new File($copyJs));
        $.evalFile(new File(root+'/scripts/host.jsxinc'));
        SFHost.writeJson(new File(root+'/docs/validacion/inventario-tallas.json'),SFHost.inspectDocument(doc));
        var candidates=[],i,p,b;
        function color(c){var r={type:c.typename};if(c.typename==='RGBColor'){r.r=c.red;r.g=c.green;r.b=c.blue;}if(c.typename==='CMYKColor'){r.c=c.cyan;r.m=c.magenta;r.y=c.yellow;r.k=c.black;}return r;}
        for(i=0;i<doc.pathItems.length;i++){
            p=doc.pathItems[i];b=p.geometricBounds;
            if(p.closed && b[2]-b[0]>200 && b[1]-b[3]>100 && !p.clipping){
                var nodes=[],j,q;
                for(j=0;j<p.pathPoints.length;j++){q=p.pathPoints[j];nodes.push({anchor:[q.anchor[0],q.anchor[1]],left:[q.leftDirection[0],q.leftDirection[1]],right:[q.rightDirection[0],q.rightDirection[1]],smooth:q.pointType===PointType.SMOOTH});}
                candidates.push({index:i,boundsPt:[b[0],b[1],b[2],b[3]],points:p.pathPoints.length,nodes:nodes,area:p.area,filled:p.filled,fill:color(p.fillColor),stroked:p.stroked,stroke:color(p.strokeColor)});
            }
        }
        SFHost.writeJson(new File(root+'/docs/validacion/contornos-candidatos.json'),candidates);
        var options=new ExportOptionsPNG24();options.artBoardClipping=true;options.transparency=false;
        options.horizontalScale=12;options.verticalScale=12;
        doc.exportFile(new File(root+'/output/moldes-tallas.png'),ExportType.PNG24,options);
        return 'OK';
    }catch(e){return 'ERROR '+e.message+' linea '+e.line;}
    finally{if(doc){doc.activate();doc.close(SaveOptions.DONOTSAVECHANGES);}app.userInteractionLevel=previous;}
})();
"@
$aiApp = New-Object -ComObject Illustrator.Application
try { $result = $aiApp.DoJavaScript($script) }
finally { Close-WorkingCopy -Application $aiApp -CopyPath $copy }
if($result -ne 'OK'){throw $result}
if((Get-FileHash -LiteralPath $source).Hash -ne $hash){throw 'Cambió el original.'}
Write-Output 'Inventario y vista previa creados. Original intacto.'
