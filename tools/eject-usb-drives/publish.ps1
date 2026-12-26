$ErrorActionPreference = 'Stop'
$extensionRoot = Join-Path (Join-Path (Split-Path -Parent (Split-Path -Parent $PSScriptRoot)) 'extensions') 'eject-usb-drives'
$npmScript = Get-Command npm.ps1 -ErrorAction Stop
$npmCli = Join-Path (Split-Path -Parent $npmScript.Source) 'node_modules/npm/bin/npm-cli.js'
if (-not (Test-Path -LiteralPath $npmCli)) { throw 'Could not locate the npm CLI.' }
$env:npm_execpath = $npmCli
Push-Location $extensionRoot
try {
    & (Get-Command node.exe -ErrorAction Stop).Source (Join-Path $PSScriptRoot 'publish.cjs') @args
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
} finally {
    Pop-Location
}
