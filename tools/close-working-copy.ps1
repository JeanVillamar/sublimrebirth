function Close-WorkingCopy {
    param($Application, [string]$CopyPath)
    # Otra llamada COM: CC 2017 puede diferir el cierre al finalizar el script principal.
    $jsPathLiteral = ConvertTo-Json -InputObject $CopyPath.Replace('\', '/') -Compress
    $cleanupJs = @"
(function () {
    var path = $jsPathLiteral, d, i;
    for (i = app.documents.length - 1; i >= 0; i--) {
        d = app.documents[i];
        if (d.fullName.fsName.replace(/\\/g, '/').toLowerCase() === path.toLowerCase()) {
            d.activate(); d.close(SaveOptions.DONOTSAVECHANGES);
        }
    }
    return 'Limpieza de copia solicitada';
})();
"@
    $null = $Application.DoJavaScript($cleanupJs)
    $verifyJs = @"
(function () {
    var path = $jsPathLiteral;
    for (var i = 0; i < app.documents.length; i++) {
        if (app.documents[i].fullName.fsName.replace(/\\/g, '/').toLowerCase() === path.toLowerCase()) return 'ABIERTA';
    }
    return 'CERRADA';
})();
"@
    if ($Application.DoJavaScript($verifyJs) -ne 'CERRADA') { throw 'La copia de trabajo quedó abierta. No se guardó sobre el original.' }
}
