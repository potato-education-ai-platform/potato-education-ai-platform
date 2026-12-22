$ErrorActionPreference = 'Stop'
$installDir = Split-Path -Parent $PSScriptRoot
$dataDir = Join-Path $env:LOCALAPPDATA 'EduPotatoData'
$runDir = Join-Path $dataDir 'run'
$logDir = Join-Path $dataDir 'logs'
$configFile = Join-Path $dataDir 'config\application-demo.yml'
$mysqld = Join-Path $installDir 'mysql\bin\mysqld.exe'
$mysqlDir = Join-Path $installDir 'mysql'
$mysqlData = Join-Path $dataDir 'mysql-data'
$java = Join-Path $installDir 'runtime\bin\java.exe'
$jar = Join-Path $installDir 'app\edu-potato-server.jar'
$baseUrl = 'http://127.0.0.1:18080/'

function Show-Error([string]$message) {
    try {
        Add-Type -AssemblyName System.Windows.Forms
        [System.Windows.Forms.MessageBox]::Show($message, 'EduPotato 演示版', 'OK', 'Warning') | Out-Null
    } catch {
        Write-Output $message
    }
}
function Test-Port([int]$port) {
    $client = New-Object System.Net.Sockets.TcpClient
    try { $client.Connect('127.0.0.1', $port); return $true } catch { return $false } finally { $client.Close() }
}
function Test-Health {
    try {
        $r = Invoke-RestMethod -Uri 'http://127.0.0.1:18080/actuator/health' -TimeoutSec 2
        return $r.status -eq 'UP'
    } catch { return $false }
}
try {
    New-Item -ItemType Directory -Force -Path $runDir, $logDir | Out-Null
    if (-not (Test-Path -LiteralPath $configFile)) {
        & (Join-Path $PSScriptRoot 'bootstrap.ps1') -InstallDir $installDir -DataDir $dataDir
        if ($LASTEXITCODE -ne 0) { throw 'EduPotato 数据库初始化失败。' }
    }
    if (-not (Test-Port 33306)) {
        $mysqlArgs = @('--no-defaults', "--basedir=`"$mysqlDir`"", "--datadir=`"$mysqlData`"",
            '--port=33306', '--bind-address=127.0.0.1', '--mysqlx=OFF', '--skip-log-bin',
            '--character-set-server=utf8mb4', '--collation-server=utf8mb4_0900_ai_ci',
            '--default-time-zone=+00:00', '--innodb-buffer-pool-size=128M',
            "--log-error=`"$(Join-Path $logDir 'mysql.err')`"")
        $p = Start-Process -FilePath $mysqld -ArgumentList $mysqlArgs -WindowStyle Hidden -PassThru
        Set-Content -LiteralPath (Join-Path $runDir 'mysql.pid') -Value $p.Id
        $ready = $false
        for ($i = 0; $i -lt 40; $i++) { Start-Sleep -Milliseconds 500; if (Test-Port 33306) { $ready = $true; break } }
        if (-not $ready) { throw "本机 MySQL 没有启动，请查看 $logDir\mysql.err" }
    }
    if (-not (Test-Health)) {
        if (Test-Port 18080) { throw '本机端口 18080 已被其他程序占用，EduPotato 演示服务无法启动。' }
        $backendArgs = @('-Xms128m', '-Xmx512m', '-Dfile.encoding=UTF-8', '-jar', "`"$jar`"",
            "--spring.config.additional-location=file:$(($configFile -replace '\\','/'))")
        $p = Start-Process -FilePath $java -ArgumentList $backendArgs -WorkingDirectory $installDir -WindowStyle Hidden -PassThru `
            -RedirectStandardOutput (Join-Path $logDir 'backend.out.log') -RedirectStandardError (Join-Path $logDir 'backend.err.log')
        Set-Content -LiteralPath (Join-Path $runDir 'backend.pid') -Value $p.Id
        $up = $false
        for ($i = 0; $i -lt 120; $i++) { Start-Sleep -Seconds 1; if (Test-Health) { $up = $true; break }; if ($p.HasExited) { break } }
        if (-not $up) { throw "EduPotato 后端没有启动，请查看 $logDir\backend.out.log 和 backend.err.log" }
    }
    Start-Process $baseUrl
} catch {
    Show-Error ("EduPotato 演示版启动失败：`n" + $_.Exception.Message)
}
