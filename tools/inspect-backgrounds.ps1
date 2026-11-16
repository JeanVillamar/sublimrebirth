$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'close-working-copy.ps1')
$projectRoot = Split-Path -Parent $PSScriptRoot
$copyPath = Join-Path $projectRoot ('work/fondos-' + [guid]::NewGuid().ToString('N') + '.ai')
Copy-Item -LiteralPath (Join-Path $projectRoot 'uniforme.ai') -Destination $copyPath
$copyLiteral = ConvertTo-Json -InputObject $copyPath.Replace('\','/') -Compress
$rootLiteral = ConvertTo-Json -InputObject $projectRoot.Replace('\','/') -Compress
$script = @"
(function(){
    var root=$rootLiteral, previous=app.userInteractionLevel, source=null, temp=null;
    try {
        app.userInteractionLevel=UserInteractionLevel.DONTDISPLAYALERTS;
        source=app.open(new File($copyLiteral));
        $.evalFile(new File(root+'/scripts/host.jsxinc'));
        var items=SFHost.directItems(source.layers[0]);
        var front=items[2].groupItems[1].groupItems[0].rasterItems[0];
        var back=items[5].rasterItems[0];
        var rasters=[front,back], labels=['frente-fondo','espalda-original'];
        for(var i=0;i<rasters.length;i++){
            temp=app.documents.add(source.documentColorSpace,1000,1000);temp.activate();
            var dup=rasters[i].duplicate(temp.layers[0],ElementPlacement.PLACEATEND);
            var b=dup.geometricBounds;temp.artboards[0].artboardRect=[b[0],b[1],b[2],b[3]];
            var opts=new ExportOptionsPNG24();opts.transparency=true;opts.artBoardClipping=true;opts.horizontalScale=40;opts.verticalScale=40;
            temp.exportFile(new File(root+'/work/'+labels[i]+'.png'),ExportType.PNG24,opts);
            temp.activate();temp.close(SaveOptions.DONOTSAVECHANGES);temp=null;
        }
        return 'Fondos exportados';
    }catch(e){return 'ERROR '+e.message+' linea '+e.line;}
    finally {if(temp){temp.activate();temp.close(SaveOptions.DONOTSAVECHANGES);}if(source){source.activate();source.close(SaveOptions.DONOTSAVECHANGES);}app.userInteractionLevel=previous;}
})();
"@
$aiApp = New-Object -ComObject Illustrator.Application
try { $aiApp.DoJavaScript($script) }
finally { Close-WorkingCopy -Application $aiApp -CopyPath $copyPath }
