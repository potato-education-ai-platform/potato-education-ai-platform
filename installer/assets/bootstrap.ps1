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

if (-not (Test-Path -LiteralPath $mysqld)) { throw "找不到随包携带的 MySQL：$mysqld" }
New-Item -ItemType Directory -Force -Path $DataDir, $configDir, $logDir, $runDir | Out-Null

# 升级或重复启动时已有数据与配置：不做任何破坏性操作。
if (Test-Path -LiteralPath $configFile) {
    exit 0
}

function Test-LocalPort([int]$p) {
    $client = New-Object System.Net.Sockets.TcpClient
    try { $client.Connect('127.0.0.1', $p); return $true } catch { return $false } finally { $client.Close() }
}

if (Test-LocalPort $Port) { throw "本机端口 $Port 已被占用，无法初始化 EduPotato 数据库。请关闭占用端口的程序后重试。" }

New-Item -ItemType Directory -Force -Path $dataDirResolved | Out-Null
if (-not (Test-Path -LiteralPath (Join-Path $dataDirResolved 'mysql'))) {
    & $mysqld --no-defaults --initialize-insecure "--basedir=$mysqlDir" "--datadir=$dataDirResolved" "--log-error=$(Join-Path $logDir 'init.err')"
    if ($LASTEXITCODE -ne 0) { throw "MySQL 初始化失败，请查看 $logDir\init.err" }
}

$mysqlArgs = @('--no-defaults', "--basedir=`"$mysqlDir`"", "--datadir=`"$dataDirResolved`"",
    "--port=$Port", '--bind-address=127.0.0.1', '--mysqlx=OFF', '--skip-log-bin',
    '--character-set-server=utf8mb4', '--collation-server=utf8mb4_0900_ai_ci',
    '--default-time-zone=+00:00', '--innodb-buffer-pool-size=128M',
    "--log-error=`"$(Join-Path $logDir 'mysql.err')`"")
$temporary = Start-Process -FilePath $mysqld -ArgumentList $mysqlArgs -WindowStyle Hidden -PassThru
try {
    $ready = $false
    for ($i = 0; $i -lt 40; $i++) {
        Start-Sleep -Milliseconds 500
        if (Test-LocalPort $Port) { $ready = $true; break }
        if ($temporary.HasExited) { break }
    }
    if (-not $ready) { throw "MySQL 初始化启动失败，请查看 $logDir\mysql.err" }

    $bytes = New-Object byte[] 24
    $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
    $rng.GetBytes($bytes)
    $rng.Dispose()
    $dbPassword = ([Convert]::ToBase64String($bytes) -replace '[+/=]', 'A')
    $hmacBytes = New-Object byte[] 32
    $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
    $rng.GetBytes($hmacBytes)
    $rng.Dispose()
    $hmac = ([BitConverter]::ToString($hmacBytes) -replace '-', '').ToLowerInvariant()
    $sql = @"
CREATE DATABASE IF NOT EXISTS mpe_platform CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
CREATE USER IF NOT EXISTS 'edu_demo'@'127.0.0.1' IDENTIFIED BY '$dbPassword';
ALTER USER 'edu_demo'@'127.0.0.1' IDENTIFIED BY '$dbPassword';
GRANT ALL PRIVILEGES ON mpe_platform.* TO 'edu_demo'@'127.0.0.1';
FLUSH PRIVILEGES;
"@
    $sql | & $mysql --protocol=TCP --host=127.0.0.1 "--port=$Port" --user=root --default-character-set=utf8mb4
    if ($LASTEXITCODE -ne 0) { throw 'MySQL 创建 EduPotato 数据库/用户失败。' }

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
    name: "C:/Users/PLACEHOLDER/logs/backend.log"
"@
    $logFile = ((Join-Path $logDir 'backend.log') -replace '\\', '/')
    $yml = $yml.Replace('C:/Users/PLACEHOLDER/logs/backend.log', $logFile)
    [IO.File]::WriteAllText($configFile, $yml, [Text.UTF8Encoding]::new($false))
} finally {
    if (-not $temporary.HasExited) {
        & $mysqladmin --protocol=TCP --host=127.0.0.1 "--port=$Port" --user=root shutdown 2>$null | Out-Null
        if (-not $temporary.WaitForExit(15000)) {
            try { Stop-Process -Id $temporary.Id -Force -ErrorAction SilentlyContinue } catch {}
        }
    }
}
