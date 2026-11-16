$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'close-working-copy.ps1')
$projectRoot = Split-Path -Parent $PSScriptRoot
$workFolder = Join-Path $projectRoot 'work'
New-Item -ItemType Directory -Path $workFolder -Force | Out-Null
$copyPath = Join-Path $workFolder ('uniforme-inspeccion-' + [guid]::NewGuid().ToString('N') + '.ai')
Copy-Item -LiteralPath (Join-Path $projectRoot 'uniforme.ai') -Destination $copyPath
$hostPath = (Join-Path $projectRoot 'scripts/host.jsxinc').Replace('\', '/')
$reportPath = (Join-Path $workFolder 'inventory.json').Replace('\', '/')
$copyJsPath = $copyPath.Replace('\', '/')
$script = @"
(function () {
    $.evalFile(new File('$hostPath'));
    var previous = app.userInteractionLevel, doc = null;
    try {
        app.userInteractionLevel = UserInteractionLevel.DONTDISPLAYALERTS;
        doc = app.open(new File('$copyJsPath'));
        SFHost.writeJson(new File('$reportPath'), SFHost.inspectDocument(doc));
        return 'Inspeccion local completada';
    } finally {
        if (doc) { doc.activate(); doc.close(SaveOptions.DONOTSAVECHANGES); }
        app.userInteractionLevel = previous;
    }
})();
"@
$aiApp = New-Object -ComObject Illustrator.Application
try { $aiApp.DoJavaScript($script) }
finally { Close-WorkingCopy -Application $aiApp -CopyPath $copyPath }
Get-Content -LiteralPath (Join-Path $workFolder 'inventory.json') -Raw
