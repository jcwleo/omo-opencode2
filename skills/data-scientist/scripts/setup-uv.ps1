[CmdletBinding()]
param([switch]$Install)
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$localBin = Join-Path $env:USERPROFILE '.local\bin'
if ($null -eq (Get-Command uv -ErrorAction SilentlyContinue)) {
    $env:Path = "$localBin;$env:Path"
}
if ($null -ne (Get-Command uv -ErrorAction SilentlyContinue)) {
    & uv --version
    exit $LASTEXITCODE
}
if (-not $Install) {
    Write-Host '[setup-uv] uv not found; pass -Install only after approval (see references/uv-setup.md).'
    exit 1
}

& powershell -ExecutionPolicy Bypass -c '$ErrorActionPreference = "Stop"; irm https://astral.sh/uv/install.ps1 | iex'
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

& uv --version
exit $LASTEXITCODE
