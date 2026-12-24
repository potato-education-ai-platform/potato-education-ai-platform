param([string]$InstallDir = (Split-Path -Parent $PSScriptRoot))
$ErrorActionPreference = 'SilentlyContinue'
$dataDir = Join-Path $env:LOCALAPPDATA 'EduPotatoData'
$runDir = Join-Path $dataDir 'run'
$rootCredentialsFile = Join-Path $dataDir 'config\mysql-root.cnf'

function Stop-Owned([string]$pidFile, [string]$expectedPath) {
    if (-not (Test-Path -LiteralPath $pidFile)) { return }
    $raw = (Get-Content -LiteralPath $pidFile -Raw).Trim()
    if ($raw -match '^\d+$') {
        $p = Get-Process -Id ([int]$raw) -ErrorAction SilentlyContinue
        $prefix = $expectedPath.TrimEnd('\') + '\'
        if ($p -and $p.Path -and $p.Path.StartsWith($prefix, [StringComparison]::OrdinalIgnoreCase)) {
            Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue
        }
    }
    Remove-Item -LiteralPath $pidFile -Force -ErrorAction SilentlyContinue
}

$backendPid = Join-Path $runDir 'backend.pid'
$mysqlPid = Join-Path $runDir 'mysql.pid'
if (Test-Path -LiteralPath $mysqlPid) {
    $admin = Join-Path $InstallDir 'mysql\bin\mysqladmin.exe'
    if (Test-Path -LiteralPath $admin) {
        if (Test-Path -LiteralPath $rootCredentialsFile) {
            & $admin "--defaults-extra-file=$rootCredentialsFile" shutdown 2>$null | Out-Null
        } else {
            # 兼容从 0.1.0 升级、尚未生成 root 凭据文件的旧演示数据。
            & $admin --protocol=TCP --host=127.0.0.1 --port=33306 --user=root shutdown 2>$null | Out-Null
        }
        Start-Sleep -Seconds 2
    }
}
Stop-Owned $backendPid (Join-Path $InstallDir 'runtime')
Stop-Owned $mysqlPid (Join-Path $InstallDir 'mysql')
