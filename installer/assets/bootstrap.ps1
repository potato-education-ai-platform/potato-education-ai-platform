param(
    [string]$InstallDir = (Split-Path -Parent $PSScriptRoot),
    [string]$DataDir = (Join-Path $env:LOCALAPPDATA 'EduPotatoData'),
    [int]$Port = 33306
)

$ErrorActionPreference = 'Stop'
$mysqlDir = Join-Path $InstallDir 'mysql'
$mysqld = Join-Path $mysqlDir 'bin\mysqld.exe'
$mysql = Join-Path $mysqlDir 'bin\mysql.exe'
$mysqladmin = Join-Path $mysqlDir 'bin\mysqladmin.exe'
$dataDirResolved = Join-Path $DataDir 'mysql-data'
$configDir = Join-Path $DataDir 'config'
$logDir = Join-Path $DataDir 'logs'
$runDir = Join-Path $DataDir 'run'
$configFile = Join-Path $configDir 'application-demo.yml'
$rootCredentialsFile = Join-Path $configDir 'mysql-root.cnf'
$appCredentialsFile = Join-Path $configDir 'mysql-app.cnf'

if (-not (Test-Path -LiteralPath $mysqld)) { throw "找不到随包携带的 MySQL：$mysqld" }
New-Item -ItemType Directory -Force -Path $DataDir, $configDir, $logDir, $runDir | Out-Null

function Test-LocalPort([int]$port) {
    $client = New-Object System.Net.Sockets.TcpClient
    try { $client.Connect('127.0.0.1', $port); return $true } catch { return $false } finally { $client.Close() }
}

function Get-Secret([int]$bytes) {
    $buffer = New-Object byte[] $bytes
    $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
    try { $rng.GetBytes($buffer) } finally { $rng.Dispose() }
    return ([Convert]::ToBase64String($buffer) -replace '[+/=]', 'A')
}

function Get-LogTail([string]$name) {
    $path = Join-Path $logDir $name
    if (-not (Test-Path -LiteralPath $path)) { return '' }
    $lines = Get-Content -LiteralPath $path -Tail 5 -ErrorAction SilentlyContinue
    if (-not $lines) { return '' }
    return ' | ' + ($lines -join ' | ')
}

function Save-RootCredentials([string]$password) {
    $text = "[client]`nprotocol=TCP`nhost=127.0.0.1`nport=$Port`nuser=root`npassword=$password`n"
    [IO.File]::WriteAllText($rootCredentialsFile, $text, [Text.Encoding]::ASCII)
    Protect-ConfigFile $rootCredentialsFile
}

function Save-AppCredentials([string]$password) {
    $text = "[client]`nprotocol=TCP`nhost=127.0.0.1`nport=$Port`nuser=edu_demo`npassword=$password`n"
    [IO.File]::WriteAllText($appCredentialsFile, $text, [Text.Encoding]::ASCII)
    Protect-ConfigFile $appCredentialsFile
}

function Protect-ConfigFile([string]$path) {
    if (-not (Test-Path -LiteralPath $path)) { return }
    try {
        $sid = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
        & icacls.exe $path /inheritance:r /grant:r "*${sid}:F" '*S-1-5-18:F' '*S-1-5-32-544:F' | Out-Null
    } catch {}
}

function Invoke-RootSql([string]$sql, [bool]$useSavedRoot) {
    $arguments = @('--protocol=TCP', '--host=127.0.0.1', "--port=$Port", '--default-character-set=utf8mb4')
    if ($useSavedRoot) {
        $arguments = @("--defaults-extra-file=$rootCredentialsFile") + $arguments
    } else {
        $arguments += '--user=root'
    }
    $previousPreference = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try { $output = $sql | & $mysql @arguments 2>&1; $exitCode = $LASTEXITCODE }
    finally { $ErrorActionPreference = $previousPreference }
    if ($exitCode -ne 0) {
        throw ("MySQL 初始化 SQL 失败。$($output -join ' ') " + (Get-LogTail 'mysql.err'))
    }
}

function Stop-TemporaryMySql([System.Diagnostics.Process]$process) {
    if ($process.HasExited) { return }
    $arguments = @('--protocol=TCP', '--host=127.0.0.1', "--port=$Port")
    if (Test-Path -LiteralPath $rootCredentialsFile) {
        $arguments = @("--defaults-extra-file=$rootCredentialsFile") + $arguments
    } else {
        $arguments += '--user=root'
    }
    $arguments += 'shutdown'
    & $mysqladmin @arguments 2>$null | Out-Null
    if (-not $process.WaitForExit(15000)) {
        try { Stop-Process -Id $process.Id -Force -ErrorAction SilentlyContinue } catch {}
    }
}

$mysqlArgs = @('--no-defaults', "--basedir=`"$mysqlDir`"", "--datadir=`"$dataDirResolved`"",
    "--port=$Port", '--bind-address=127.0.0.1', '--mysqlx=OFF', '--skip-log-bin',
    '--character-set-server=utf8mb4', '--collation-server=utf8mb4_0900_ai_ci',
    '--default-time-zone=+00:00', '--innodb-buffer-pool-size=128M',
    "--log-error=`"$(Join-Path $logDir 'mysql.err')`"")

if (Test-Path -LiteralPath $configFile) {
    if (-not (Test-Path -LiteralPath (Join-Path $dataDirResolved 'mysql'))) {
        throw "数据库数据目录缺失：$dataDirResolved。请备份配置后修复或重建数据目录。"
    }
    Protect-ConfigFile $configFile
    if (Test-LocalPort $Port) {
        $configText = [IO.File]::ReadAllText($configFile, [Text.Encoding]::UTF8)
        $match = [regex]::Match($configText, '(?m)^\s*password:\s*"([^"]+)"')
        if (-not $match.Success) {
            throw "演示配置文件缺少数据库密码：$configFile。请备份后删除该文件重新初始化。"
        }
        Save-AppCredentials $match.Groups[1].Value
        $appArguments = @("--defaults-extra-file=$appCredentialsFile", '--default-character-set=utf8mb4',
            '--execute=SELECT 1', 'mpe_platform')
        $previousPreference = $ErrorActionPreference
        $ErrorActionPreference = 'Continue'
        try { $output = & $mysql @appArguments 2>&1; $exitCode = $LASTEXITCODE }
        finally { $ErrorActionPreference = $previousPreference }
        if ($exitCode -ne 0) {
            throw ("MySQL 正在运行，但应用账号无法连接。请重启 MySQL 或备份后修复。$($output -join ' ') " + (Get-LogTail 'mysql.err'))
        }
    }
    if (-not (Test-Path -LiteralPath $rootCredentialsFile)) {
        # 兼容从 0.1.0 升级的旧数据：如果 root 仍是空密码，则生成随机密码和本地凭据文件。
        $migrationProcess = $null
        try {
            if (-not (Test-LocalPort $Port)) {
                $migrationProcess = Start-Process -FilePath $mysqld -ArgumentList $mysqlArgs -WindowStyle Hidden -PassThru
                $ready = $false
                for ($i = 0; $i -lt 40; $i++) {
                    Start-Sleep -Milliseconds 500
                    if (Test-LocalPort $Port) { $ready = $true; break }
                    if ($migrationProcess.HasExited) { break }
                }
                if (-not $ready) { return }
            }
            $probeArguments = @('--protocol=TCP', '--host=127.0.0.1', "--port=$Port", '--user=root',
                '--skip-password', '--execute=SELECT 1')
            $previousPreference = $ErrorActionPreference
            $ErrorActionPreference = 'Continue'
            try { $probeOutput = & $mysql @probeArguments 2>&1; $probeExitCode = $LASTEXITCODE }
            finally { $ErrorActionPreference = $previousPreference }
            if ($probeExitCode -eq 0) {
                $rootPassword = Get-Secret 24
                Invoke-RootSql "ALTER USER 'root'@'localhost' IDENTIFIED BY '$rootPassword'; FLUSH PRIVILEGES;" $false
                Save-RootCredentials $rootPassword
            }
        } finally {
            if ($migrationProcess -and -not $migrationProcess.HasExited) { Stop-TemporaryMySql $migrationProcess }
        }
    }
    return
}

if (Test-LocalPort $Port) {
    throw "本机端口 $Port 已被占用，无法初始化 EduPotato 数据库。请关闭占用端口的程序后重试。"
}

New-Item -ItemType Directory -Force -Path $dataDirResolved | Out-Null
if (-not (Test-Path -LiteralPath (Join-Path $dataDirResolved 'mysql'))) {
    & $mysqld --no-defaults --initialize-insecure "--basedir=$mysqlDir" "--datadir=$dataDirResolved" "--log-error=$(Join-Path $logDir 'init.err')"
    if ($LASTEXITCODE -ne 0) {
        throw ("MySQL 初始化失败，请查看 $logDir\init.err。" + (Get-LogTail 'init.err'))
    }
}

$temporary = Start-Process -FilePath $mysqld -ArgumentList $mysqlArgs -WindowStyle Hidden -PassThru
try {
    $ready = $false
    for ($i = 0; $i -lt 40; $i++) {
        Start-Sleep -Milliseconds 500
        if (Test-LocalPort $Port) { $ready = $true; break }
        if ($temporary.HasExited) { break }
    }
    if (-not $ready) { throw ("MySQL 初始化启动失败，请查看 $logDir\mysql.err。" + (Get-LogTail 'mysql.err')) }

    $dbPassword = Get-Secret 24
    $rootPassword = Get-Secret 24
    $hmacBytes = New-Object byte[] 32
    $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
    try { $rng.GetBytes($hmacBytes) } finally { $rng.Dispose() }
    $hmac = ([BitConverter]::ToString($hmacBytes) -replace '-', '').ToLowerInvariant()
    $useSavedRoot = Test-Path -LiteralPath $rootCredentialsFile
    $sql = @"
CREATE DATABASE IF NOT EXISTS mpe_platform CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
CREATE USER IF NOT EXISTS 'edu_demo'@'127.0.0.1' IDENTIFIED BY '$dbPassword';
ALTER USER 'edu_demo'@'127.0.0.1' IDENTIFIED BY '$dbPassword';
GRANT ALL PRIVILEGES ON mpe_platform.* TO 'edu_demo'@'127.0.0.1';
ALTER USER 'root'@'localhost' IDENTIFIED BY '$rootPassword';
FLUSH PRIVILEGES;
"@
    Invoke-RootSql $sql $useSavedRoot
    Save-RootCredentials $rootPassword
    Save-AppCredentials $dbPassword

    $yml = @"
# 由 EduPotato 演示安装器在本机生成；请勿提交到版本库。
server:
  address: 127.0.0.1
  port: 18080
spring:
  datasource:
    url: "jdbc:mysql://127.0.0.1:$Port/mpe_platform?useSSL=false&allowPublicKeyRetrieval=true&connectionTimeZone=UTC&forceConnectionTimeZoneToSession=true&characterEncoding=utf8"
    username: "edu_demo"
    password: "$dbPassword"
mpe:
  seed:
    enabled: true
  security:
    cookie-secure: false
    cookie-same-site: Lax
  privacy:
    hmac-secret: "$hmac"
logging:
  file:
    name: "$((Join-Path $logDir 'backend.log') -replace '\\', '/')"
"@
    [IO.File]::WriteAllText($configFile, $yml, [Text.UTF8Encoding]::new($false))
    Protect-ConfigFile $configFile
} finally {
    Stop-TemporaryMySql $temporary
}
