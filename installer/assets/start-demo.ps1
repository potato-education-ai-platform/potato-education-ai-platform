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
$runtimeDir = Join-Path $installDir 'runtime'
$jar = Join-Path $installDir 'app\edu-potato-server.jar'
$baseUrl = 'http://127.0.0.1:18080/'

function Show-Error([string]$message) {
    try {
        Add-Type -AssemblyName System.Windows.Forms
        [System.Windows.Forms.MessageBox]::Show($message, 'EduPotato Demo', 'OK', 'Warning') | Out-Null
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
function Get-PortOwner([int]$port) {
    try {
        $connection = Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction Stop | Select-Object -First 1
        if ($connection) { return Get-Process -Id $connection.OwningProcess -ErrorAction SilentlyContinue }
    } catch {}
    return $null
}
function Test-OwnedProcess($process, [string]$expectedPath) {
    if (-not $process -or -not $process.Path) { return $false }
    $prefix = $expectedPath.TrimEnd('\') + '\'
    return $process.Path.StartsWith($prefix, [StringComparison]::OrdinalIgnoreCase)
}
function Get-OccupiedMessage([int]$port, $owner) {
    if ($owner) { return "本机端口 $port 已被其他程序占用：$($owner.ProcessName) $($owner.Path)" }
    return "本机端口 $port 已被其他程序占用。"
}

$mutex = New-Object System.Threading.Mutex($false, 'Local\EduPotatoDemoLauncher')
$hasMutex = $false
try {
    try { $hasMutex = $mutex.WaitOne(0) } catch [System.Threading.AbandonedMutexException] { $hasMutex = $true }
    if (-not $hasMutex) {
        # 已有启动流程正在运行：稍后由它打开浏览器，本次静默退出。
        return
    }
    New-Item -ItemType Directory -Force -Path $runDir, $logDir | Out-Null

    # 每次启动都校验已有配置/数据目录/连通性；配置异常会抛出明确错误，而不是静默跳过。
    & (Join-Path $PSScriptRoot 'bootstrap.ps1') -InstallDir $installDir -DataDir $dataDir
    if (-not (Test-Path -LiteralPath $configFile)) { throw '数据库配置文件未生成，无法启动 EduPotato。' }

    $mysqlOwner = Get-PortOwner 33306
    if ($mysqlOwner) {
        if (-not (Test-OwnedProcess $mysqlOwner $mysqlDir)) {
            throw (Get-OccupiedMessage 33306 $mysqlOwner)
        }
    } elseif (Test-Port 33306) {
        throw (Get-OccupiedMessage 33306 $null)
    } else {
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

    $backendOwner = Get-PortOwner 18080
    if ($backendOwner) {
        if (-not (Test-OwnedProcess $backendOwner $runtimeDir)) {
            throw (Get-OccupiedMessage 18080 $backendOwner)
        }
        $up = $false
        for ($i = 0; $i -lt 30; $i++) { if (Test-Health) { $up = $true; break }; Start-Sleep -Milliseconds 500 }
        if (-not $up) { throw "EduPotato 后端进程已存在但健康检查未通过，请查看 $logDir 下的日志。" }
    } elseif (Test-Port 18080) {
        throw (Get-OccupiedMessage 18080 $null)
    } else {
        $configArgument = "--spring.config.additional-location=file:$(($configFile -replace '\\','/'))"
        $backendArgs = @('-Xms128m', '-Xmx512m', '-Dfile.encoding=UTF-8', '-jar', "`"$jar`"",
            "`"$configArgument`"")
        $p = Start-Process -FilePath $java -ArgumentList $backendArgs -WorkingDirectory $installDir -WindowStyle Hidden -PassThru `
            -RedirectStandardOutput (Join-Path $logDir 'backend.out.log') -RedirectStandardError (Join-Path $logDir 'backend.err.log')
        Set-Content -LiteralPath (Join-Path $runDir 'backend.pid') -Value $p.Id
        $up = $false
        for ($i = 0; $i -lt 120; $i++) { Start-Sleep -Seconds 1; if (Test-Health) { $up = $true; break }; if ($p.HasExited) { break } }
        if (-not $up) { throw "EduPotato 后端没有启动，请查看 $logDir\backend.out.log 和 backend.err.log" }
    }
    Start-Process $baseUrl
} catch {
    Show-Error ("EduPotato Demo 启动失败：`n" + $_.Exception.Message)
} finally {
    if ($hasMutex) {
        try { $mutex.ReleaseMutex() } catch {}
    }
    $mutex.Dispose()
}
