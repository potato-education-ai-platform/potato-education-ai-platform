$ErrorActionPreference = 'Stop'
if (-not $env:SPRING_PROFILES_ACTIVE) { $env:SPRING_PROFILES_ACTIVE = 'dev' }
. (Join-Path $PSScriptRoot 'dev-env.ps1')
& (Join-Path $PSScriptRoot 'start-local-mysql.ps1')
Push-Location (Split-Path $PSScriptRoot -Parent)
try {
    & mvn spring-boot:run
    exit $LASTEXITCODE
}
finally {
    Pop-Location
}
