$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'close-working-copy.ps1')
$projectRoot = Split-Path -Parent $PSScriptRoot
$copyPath = Join-Path $projectRoot ('work/verificar-editable-' + [guid]::NewGuid().ToString('N') + '.ai')
$editablePath = Join-Path $projectRoot 'output/uniforme-campos-editables.ai'
$beforeHash = (Get-FileHash -LiteralPath $editablePath).Hash
Copy-Item -LiteralPath $editablePath -Destination $copyPath
$rootLiteral = ConvertTo-Json -InputObject $projectRoot.Replace('\','/') -Compress
$copyLiteral = ConvertTo-Json -InputObject $copyPath.Replace('\','/') -Compress
$script = @"
(function(){
    var root=$rootLiteral,previous=app.userInteractionLevel,doc=null;
    try {
        app.userInteractionLevel=UserInteractionLevel.DONTDISPLAYALERTS;
        doc=app.open(new File($copyLiteral));doc.activate();
        $.evalFile(new File(root+'/scripts/host.jsxinc'));
        var name=doc.textFrames.getByName('CAMPO_NOMBRE'),number=doc.textFrames.getByName('CAMPO_NUMERO');
        if(name.contents!=='NOMBRE'||number.contents!=='07') throw new Error('Los campos no se conservaron al guardar.');
        if(name.kind!==TextType.POINTTEXT||number.kind!==TextType.POINTTEXT) throw new Error('Los campos no son texto de punto.');
        var beforeName=name.contents,beforeNumber=number.contents;
        name.contents='PÉREZ';number.contents='23';
        if(name.contents!=='PÉREZ'||number.contents!=='23') throw new Error('Falló el reemplazo.');
        var png=new ExportOptionsPNG24();png.transparency=false;png.artBoardClipping=true;png.horizontalScale=22;png.verticalScale=22;
        doc.exportFile(new File(root+'/output/prueba-campos-editables.png'),ExportType.PNG24,png);
        SFHost.writeJson(new File(root+'/output/validacion-campos-editables.json'),{schemaVersion:1,illustrator:app.version,savedFieldsRecovered:true,nameBefore:beforeName,numberBefore:beforeNumber,nameAfter:name.contents,numberAfter:number.contents,totalTextFrames:doc.textFrames.length,testPerformedOnCopy:true});
        return 'OK';
    }catch(e){return 'ERROR '+e.message+' | linea '+e.line;}
    finally {if(doc){doc.activate();doc.close(SaveOptions.DONOTSAVECHANGES);}app.userInteractionLevel=previous;}
})();
"@
$aiApp = New-Object -ComObject Illustrator.Application
try { $result = $aiApp.DoJavaScript($script) }
finally { Close-WorkingCopy -Application $aiApp -CopyPath $copyPath }
if ($result -ne 'OK') { throw $result }
if ((Get-FileHash -LiteralPath $editablePath).Hash -ne $beforeHash) { throw 'Cambió la plantilla durante la validación.' }
Get-Content -LiteralPath (Join-Path $projectRoot 'output/validacion-campos-editables.json') -Raw
