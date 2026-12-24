# Dot-source this file in a PowerShell session:
#   . .\scripts\dev-env.ps1
# It configures the portable tools installed on the current development machine and
# the local-only database defaults. Production must inject its own environment variables.
if (-not $env:SPRING_PROFILES_ACTIVE) { $env:SPRING_PROFILES_ACTIVE = 'dev' }
$toolRoot = Join-Path $env:USERPROFILE '.edupotato-tools'
if (Test-Path -LiteralPath (Join-Path $toolRoot 'jdk17')) {
    $env:JAVA_HOME = Join-Path $toolRoot 'jdk17'
    $env:Path = "$(Join-Path $toolRoot 'jdk17')\bin;$(Join-Path $toolRoot 'maven')\bin;$(Join-Path $toolRoot 'git')\cmd;$env:Path"
}

if (-not $env:MPE_DB_URL) {
    $env:MPE_DB_URL = 'jdbc:mysql://127.0.0.1:3308/mpe_platform?useSSL=false&allowPublicKeyRetrieval=true&connectionTimeZone=UTC&forceConnectionTimeZoneToSession=true&characterEncoding=utf8'
}
if (-not $env:MPE_DB_USERNAME) { $env:MPE_DB_USERNAME = 'mpe_app' }
if (-not $env:MPE_DB_PASSWORD) { $env:MPE_DB_PASSWORD = 'mpe_dev_password' }
if (-not $env:MPE_TEST_DB_URL) {
    $env:MPE_TEST_DB_URL = 'jdbc:mysql://127.0.0.1:3308/mpe_platform_test?useSSL=false&allowPublicKeyRetrieval=true&connectionTimeZone=UTC&forceConnectionTimeZoneToSession=true&characterEncoding=utf8'
}
if (-not $env:MPE_SEED_ENABLED) { $env:MPE_SEED_ENABLED = 'true' }
if (-not $env:MPE_OUTBOX_ENABLED) { $env:MPE_OUTBOX_ENABLED = 'true' }
if (-not $env:MPE_COOKIE_SECURE) { $env:MPE_COOKIE_SECURE = 'false' }
if (-not $env:MPE_CORS_ORIGINS) { $env:MPE_CORS_ORIGINS = 'http://localhost:5173,http://127.0.0.1:5173' }
