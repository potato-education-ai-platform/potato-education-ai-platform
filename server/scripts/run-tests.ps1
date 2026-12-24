$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'dev-env.ps1')
& (Join-Path $PSScriptRoot 'start-local-mysql.ps1')
Push-Location (Split-Path $PSScriptRoot -Parent)
try {
    & mvn -B test
    exit $LASTEXITCODE
}
finally {
    Pop-Location
}

