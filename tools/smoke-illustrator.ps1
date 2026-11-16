$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'close-working-copy.ps1')
$projectRoot = Split-Path -Parent $PSScriptRoot
$workFolder = Join-Path $projectRoot 'work'
$outputFolder = Join-Path $projectRoot 'output'
New-Item -ItemType Directory -Path $workFolder,$outputFolder -Force | Out-Null
$runId = [guid]::NewGuid().ToString('N')
$copyPath = Join-Path $workFolder ('uniforme-prueba-' + $runId + '.ai')
$sourceHash = (Get-FileHash -LiteralPath (Join-Path $projectRoot 'uniforme.ai')).Hash
Copy-Item -LiteralPath (Join-Path $projectRoot 'uniforme.ai') -Destination $copyPath
$hostPath = (Join-Path $projectRoot 'scripts/host.jsxinc').Replace('\', '/')
$copyJsPath = $copyPath.Replace('\', '/')
$outputPath = (Join-Path $outputFolder ('prueba-' + $runId + '.ai')).Replace('\', '/')
$reportPath = (Join-Path $outputFolder ('prueba-' + $runId + '.json')).Replace('\', '/')
$script = @"
(function () {
    $.evalFile(new File('$hostPath'));
    var previous = app.userInteractionLevel, source = null, result = null;
    try {
        app.userInteractionLevel = UserInteractionLevel.DONTDISPLAYALERTS;
        source = app.open(new File('$copyJsPath'));
        var items = SFHost.directItems(source.layers[0]);
        if (items.length !== 6 || items[2].typename !== 'GroupItem' || source.textFrames.length !== 1) throw new Error('La estructura del ejemplo cambió; revisar la selección de la prueba.');
        // Fixture explícito SOLO en la copia: el nombre y dorsal de muestra no son texto editable.
        var fixture = items[2].duplicate(source.layers[0], ElementPlacement.PLACEATEND);
        fixture.name = 'FIXTURE TECNICO: frente y texto de talla duplicado';
        source.textFrames[0].duplicate(fixture, ElementPlacement.PLACEATEND);
        result = SFHost.duplicatePiece(source, fixture, 0, 'PÉREZ 07');
        result.report.fixture = 'Frente real + texto Size -M duplicado dentro del grupo, en copia de trabajo. No es personalizacion del dorsal rasterizado.';
        result.report.sourceOriginalOpened = false;
        var saveOptions = new IllustratorSaveOptions();
        saveOptions.pdfCompatible = true;
        result.document.saveAs(new File('$outputPath'), saveOptions);
        SFHost.writeJson(new File('$reportPath'), result.report);
        result.document.activate();
        result.document.close(SaveOptions.DONOTSAVECHANGES);
        result = null;
        return 'Prueba tecnica completada: $outputPath';
    } catch (e) {
        return 'ERROR: ' + e.message + ' | linea=' + e.line + ' | archivo=' + e.fileName;
    } finally {
        if (result) { result.document.activate(); result.document.close(SaveOptions.DONOTSAVECHANGES); }
        if (source) { source.activate(); source.close(SaveOptions.DONOTSAVECHANGES); }
        app.userInteractionLevel = previous;
    }
})();
"@
$aiApp = New-Object -ComObject Illustrator.Application
try { $resultMessage = $aiApp.DoJavaScript($script) }
finally {
    Close-WorkingCopy -Application $aiApp -CopyPath $copyPath
    Close-WorkingCopy -Application $aiApp -CopyPath $outputPath
}
if ($resultMessage.StartsWith('ERROR:')) { throw $resultMessage }
Write-Output $resultMessage
$afterHash = (Get-FileHash -LiteralPath (Join-Path $projectRoot 'uniforme.ai')).Hash
if ($sourceHash -ne $afterHash) { throw 'El hash del archivo original cambió.' }
Get-Content -LiteralPath $reportPath -Raw
Write-Output ('SHA256 original sin cambios: ' + $afterHash)
