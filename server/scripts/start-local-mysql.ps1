param(
    [string]$MySqlBase = 'C:\Program Files\MySQL\MySQL Server 9.7',
    [int]$Port = 3308,
    [string]$RuntimeDir = (Join-Path $env:USERPROFILE '.edupotato-runtime\mysql')
)

$ErrorActionPreference = 'Stop'
$mysqld = Join-Path $MySqlBase 'bin\mysqld.exe'
$mysql = Join-Path $MySqlBase 'bin\mysql.exe'
if (-not (Test-Path -LiteralPath $mysqld) -or -not (Test-Path -LiteralPath $mysql)) {
    throw "MySQL binaries not found under $MySqlBase. Pass -MySqlBase for your installation."
}

$dataDir = Join-Path $RuntimeDir 'data'
$errorLog = Join-Path $RuntimeDir 'mysql.err'
$pidFile = Join-Path $RuntimeDir 'mysql.pid'
New-Item -ItemType Directory -Force -Path $RuntimeDir | Out-Null

$listener = Get-NetTCPConnection -State Listen -LocalPort $Port -ErrorAction SilentlyContinue
if (-not $listener) {
    if (-not (Test-Path -LiteralPath (Join-Path $dataDir 'mysql'))) {
        New-Item -ItemType Directory -Force -Path $dataDir | Out-Null
        & $mysqld --no-defaults --initialize-insecure "--basedir=$MySqlBase" "--datadir=$dataDir" "--log-error=$RuntimeDir\init.err"
        if ($LASTEXITCODE -ne 0) { throw 'MySQL initialization failed. See init.err in the runtime directory.' }
    }
    $arguments = "--no-defaults --basedir=`"$MySqlBase`" --datadir=`"$dataDir`" --port=$Port " +
        "--bind-address=127.0.0.1 --mysqlx=OFF --skip-log-bin --character-set-server=utf8mb4 " +
        "--collation-server=utf8mb4_0900_ai_ci --default-time-zone=+00:00 --innodb-buffer-pool-size=128M " +
        "--max-connections=100 --log-error=`"$errorLog`" --pid-file=`"$pidFile`""
    $process = Start-Process -FilePath $mysqld -ArgumentList $arguments -WindowStyle Hidden -PassThru
    Write-Host "Started MySQL process $($process.Id) on port $Port; waiting for readiness..."
    $ready = $false
    for ($i = 0; $i -lt 30; $i++) {
        Start-Sleep -Seconds 1
        if (Get-NetTCPConnection -State Listen -LocalPort $Port -ErrorAction SilentlyContinue) {
            $ready = $true
            break
        }
    }
    if (-not $ready) { throw "MySQL did not start on port $Port. Check $errorLog." }
}

$bootstrap = @"
CREATE DATABASE IF NOT EXISTS mpe_platform CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
CREATE DATABASE IF NOT EXISTS mpe_platform_test CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
CREATE USER IF NOT EXISTS 'mpe_app'@'127.0.0.1' IDENTIFIED BY 'mpe_dev_password';
CREATE USER IF NOT EXISTS 'mpe_app'@'localhost' IDENTIFIED BY 'mpe_dev_password';
ALTER USER 'mpe_app'@'127.0.0.1' IDENTIFIED BY 'mpe_dev_password';
ALTER USER 'mpe_app'@'localhost' IDENTIFIED BY 'mpe_dev_password';
GRANT ALL PRIVILEGES ON mpe_platform.* TO 'mpe_app'@'127.0.0.1';
GRANT ALL PRIVILEGES ON mpe_platform.* TO 'mpe_app'@'localhost';
GRANT ALL PRIVILEGES ON mpe_platform_test.* TO 'mpe_app'@'127.0.0.1';
GRANT ALL PRIVILEGES ON mpe_platform_test.* TO 'mpe_app'@'localhost';
FLUSH PRIVILEGES;
"@
$bootstrap | & $mysql --protocol=TCP --host=127.0.0.1 --port=$Port --user=root --default-character-set=utf8mb4
if ($LASTEXITCODE -ne 0) { throw 'Failed to bootstrap local databases/users.' }
Write-Host "Local MySQL is ready on 127.0.0.1:$Port (databases: mpe_platform, mpe_platform_test)."

