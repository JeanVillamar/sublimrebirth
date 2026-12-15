$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$version = (Get-Content -Raw -LiteralPath (Join-Path $root 'package.json') | ConvertFrom-Json).version
$scratch = Join-Path ([IO.Path]::GetTempPath()) ('installer-pilot-test-' + [guid]::NewGuid().ToString('N'))

function Assert-Distribution($exe, $readmeSource) {
    $hash = (Get-FileHash -LiteralPath $exe -Algorithm SHA256).Hash.ToLowerInvariant()
    $expectedChecksum = $hash + '  ' + [IO.Path]::GetFileName($exe) + "`r`n"
    if ((Get-Content -LiteralPath ($exe + '.sha256') -Raw) -cne $expectedChecksum) {
        throw "The checksum does not match for $exe."
    }
    $readme = Join-Path (Split-Path -Parent $exe) 'LEEME.txt'
    if ((Get-FileHash -LiteralPath $readme).Hash -cne (Get-FileHash -LiteralPath $readmeSource).Hash) {
        throw "The distribution instructions do not match $readmeSource."
    }
    foreach ($path in @($exe, ($exe + '.sha256'), $readme)) {
        [pscustomobject]@{ Path = $path; Hash = (Get-FileHash -LiteralPath $path).Hash }
    }
}

New-Item -ItemType Directory -Path $scratch -Force | Out-Null
try {
    foreach ($name in @('package.json', 'panel', 'src', 'tools')) {
        Copy-Item -LiteralPath (Join-Path $root $name) -Destination $scratch -Recurse
    }
    $builder = Join-Path $scratch 'tools/build-installer.ps1'
    $installerSources = Join-Path $scratch 'tools/installer'
    $dist = Join-Path $scratch 'dist'
    $work = Join-Path $scratch 'work'
    $sourceManifest = Join-Path $scratch 'panel/CSXS/manifest.xml'
    $sourceHash = (Get-FileHash -LiteralPath $sourceManifest).Hash

    $conflict = $null
    $conflictOutput = @()
    try { & $builder -Illustrator2023Pilot -Illustrator2026Pilot | ForEach-Object { $conflictOutput += $_ } }
    catch { $conflict = $_ }
    if (!$conflict -or $conflict.Exception.Message -cne 'No combines -Illustrator2023Pilot y -Illustrator2026Pilot.' -or $conflictOutput.Count -ne 0) {
        throw "The conflicting pilot switches did not produce only the expected error: $conflict"
    }
    if ((Test-Path -LiteralPath $dist) -or (Test-Path -LiteralPath $work)) {
        throw 'Conflicting pilot switches created build or distribution directories.'
    }

    $legacy = Join-Path $dist "SublimRebirth-$version-Instalador.exe"
    $legacyResult = @(& $builder)
    if (!($legacyResult -clike 'OK: SHA-256 de todos los archivos,*') -or ($legacyResult -clike 'Target:*')) {
        throw "The legacy executable did not report its usual self-test result: $legacyResult"
    }
    $priorFiles = @(Assert-Distribution $legacy (Join-Path $installerSources 'LEEME.txt'))

    $pilots = @(
        @{
            Args = @{ Illustrator2026Pilot = $true }
            Year = '2026'
            Report = 'Target: Illustrator 2026 | ILST [30.0,30.99] | CSXS 12.0 | Software\Adobe\CSXS.12'
        }
        @{
            Args = @{ Illustrator2023Pilot = $true }
            Year = '2023'
            Report = 'Target: Illustrator 2023 | ILST [27.0,27.99] | CSXS 11.0 | Software\Adobe\CSXS.11'
        }
    )
    foreach ($pilot in $pilots) {
        $year = $pilot.Year
        $switches = $pilot.Args
        $exe = Join-Path $dist "illustrator-$year-pilot/SublimRebirth-$version-Illustrator-$year-Piloto.exe"
        $result = @(& $builder @switches)
        if ($result -cnotcontains $pilot.Report -or !($result -clike 'OK: SHA-256 de todos los archivos,*')) {
            throw "The Illustrator $year executable did not verify and report its target: $result"
        }
        foreach ($file in $priorFiles) {
            if ((Get-FileHash -LiteralPath $file.Path).Hash -cne $file.Hash) {
                throw "The Illustrator $year build altered a prior distribution: $($file.Path)"
            }
        }
        $priorFiles += @(Assert-Distribution $exe (Join-Path $installerSources "LEEME-Illustrator-$year.txt"))
        if ((Get-FileHash -LiteralPath $sourceManifest).Hash -cne $sourceHash) {
            throw "The Illustrator $year build altered the source panel manifest."
        }
    }
    $universal = Join-Path $dist "illustrator-2017-2026/SublimRebirth-$version-Illustrator-2017-2026.exe"
    $universalReport = @(& $builder -IllustratorUniversal)
    $target = 'Target: Illustrator 2017–2026 | ILST [21.0,30.99] | CSXS 7.0 | CEP 7, 8, 9, 10, 11, 12'
    if ($universalReport -cnotcontains $target -or !($universalReport -clike 'OK: configuración y restauración de CEP*')) {
        throw "The universal executable did not verify its CEP configuration: $universalReport"
    }
    $null = Assert-Distribution $universal (Join-Path $installerSources 'LEEME-Illustrator-2017-2026.txt')
    foreach ($file in $priorFiles) {
        if ((Get-FileHash -LiteralPath $file.Path).Hash -cne $file.Hash) {
            throw "The universal build altered a prior distribution: $($file.Path)"
        }
    }
    if ((Get-FileHash -LiteralPath $sourceManifest).Hash -cne $sourceHash) {
        throw 'The universal build altered the source panel manifest.'
    }
    Write-Output 'OK: pilot switches are exclusive; the installers verify and preserve prior distributions.'
} finally {
    Remove-Item -LiteralPath $scratch -Recurse -Force
}
