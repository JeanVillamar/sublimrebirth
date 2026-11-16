$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'close-working-copy.ps1')
$projectRoot = Split-Path -Parent $PSScriptRoot
$runId = [guid]::NewGuid().ToString('N')
$copyPath = Join-Path $projectRoot ('work/preparar-editable-' + $runId + '.ai')
$destination = Join-Path $projectRoot 'output/uniforme-campos-editables.ai'
if (Test-Path -LiteralPath $destination) { throw 'Ya existe la salida. Elige otro nombre para conservarla.' }
$beforeHash = (Get-FileHash -LiteralPath (Join-Path $projectRoot 'uniforme.ai')).Hash
Copy-Item -LiteralPath (Join-Path $projectRoot 'uniforme.ai') -Destination $copyPath
$rootLiteral = ConvertTo-Json -InputObject $projectRoot.Replace('\','/') -Compress
$copyLiteral = ConvertTo-Json -InputObject $copyPath.Replace('\','/') -Compress
$script = @"
(function(){
    var root=$rootLiteral,previous=app.userInteractionLevel,doc=null;
    try {
        app.userInteractionLevel=UserInteractionLevel.DONTDISPLAYALERTS;
        doc=app.open(new File($copyLiteral));doc.activate();
        $.evalFile(new File(root+'/scripts/host.jsxinc'));
        $.evalFile(new File(root+'/scripts/preparar-campos.jsx'));
        var report=SFEditable.prepare(doc);
        var opts=new IllustratorSaveOptions();opts.pdfCompatible=true;
        doc.saveAs(new File(root+'/output/uniforme-campos-editables.ai'),opts);
        SFHost.writeJson(new File(root+'/output/uniforme-campos-editables.json'),report);
        // Vistas previas exportadas directamente desde Illustrator, sin editar píxeles.
        var png=new ExportOptionsPNG24();png.transparency=false;png.artBoardClipping=true;png.horizontalScale=22;png.verticalScale=22;
        doc.exportFile(new File(root+'/output/uniforme-campos-editables.png'),ExportType.PNG24,png);
        doc.activate();
        return 'OK';
    }catch(e){return 'ERROR '+e.message+' | linea '+e.line+' | '+e.fileName;}
    finally {app.userInteractionLevel=previous;}
})();
"@
$aiApp = New-Object -ComObject Illustrator.Application
$result = $aiApp.DoJavaScript($script)
if ($result -ne 'OK') {
    Close-WorkingCopy -Application $aiApp -CopyPath $copyPath
    throw $result
}
$afterHash = (Get-FileHash -LiteralPath (Join-Path $projectRoot 'uniforme.ai')).Hash
if ($beforeHash -ne $afterHash) { throw 'Cambió el archivo original.' }
Write-Output ('Archivo creado: ' + $destination)
Write-Output ('SHA256 original intacto: ' + $afterHash)
Get-Content -LiteralPath (Join-Path $projectRoot 'output/uniforme-campos-editables.json') -Raw
