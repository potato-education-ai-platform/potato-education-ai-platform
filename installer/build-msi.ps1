param(
    [string]$Version = '0.1.0',
    [string]$MysqlBase = '',
    [string]$WixBin = '',
    [switch]$SkipTests
)

$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$webDir = Join-Path $repo 'web'
$serverDir = Join-Path $repo 'server'
$workDir = Join-Path $repo '.tmp-build\msi'
$outDir = Join-Path $PSScriptRoot 'out'

if ($Version -notmatch '^(\d+)\.(\d+)\.(\d+)(?:\.([a-z][a-z0-9]*))?$') {
    throw "Version 必须是 x.y.z 或带字母后缀的 x.y.z.标签（如 0.1.1.a；收到 '$Version'）。"
}
# Windows Installer 的 ProductVersion 仅接受三段纯数字；发布标签/文件名/JAR 可使用字母后缀。
$msiVersion = "$($Matches[1]).$($Matches[2]).$($Matches[3])"
if (-not $MysqlBase) {
    $MysqlBase = $env:MYSQL_BASE
    if (-not $MysqlBase) { $MysqlBase = 'C:\Program Files\MySQL\MySQL Server 9.7' }
}
if (-not (Test-Path -LiteralPath (Join-Path $MysqlBase 'bin\mysqld.exe'))) {
    throw "找不到 MySQL 运行时：$MysqlBase（通过 -MysqlBase 或 MYSQL_BASE 指定包含 bin\mysqld.exe 的目录）"
}

$javaHome = $env:JAVA_HOME
if (-not $javaHome -or -not (Test-Path -LiteralPath (Join-Path $javaHome 'bin\jlink.exe'))) {
    $javaHome = Join-Path $env:USERPROFILE '.edupotato-tools\jdk17'
}
if (-not (Test-Path -LiteralPath (Join-Path $javaHome 'bin\jlink.exe'))) {
    throw '需要 JDK 17（JAVA_HOME 指向带 jlink.exe 的 JDK）。'
}

$npm = (Get-Command npm.cmd -ErrorAction SilentlyContinue).Source
if (-not $npm -and (Test-Path 'C:\Program Files\nodejs\npm.cmd')) { $npm = 'C:\Program Files\nodejs\npm.cmd' }
if (-not $npm) { throw '未找到 npm.cmd，请先安装 Node.js 20+。' }
$mvn = (Get-Command mvn.cmd -ErrorAction SilentlyContinue).Source
if (-not $mvn) { throw '未找到 mvn，请将 Maven bin 加入 PATH。' }

if (-not $WixBin) { $WixBin = $env:WIX_BIN }
if (-not $WixBin) { $WixBin = Join-Path $repo '.tmp-build\tools\wix314' }
if (-not (Test-Path -LiteralPath (Join-Path $WixBin 'candle.exe'))) {
    $tools = Split-Path -Parent $WixBin
    New-Item -ItemType Directory -Force -Path $tools | Out-Null
    $zip = Join-Path $tools 'wix314-binaries.zip'
    if (-not (Test-Path -LiteralPath $zip)) {
        Write-Host 'Downloading WiX Toolset 3.14.1...'
        Invoke-WebRequest -Uri 'https://github.com/wixtoolset/wix3/releases/download/wix3141rtm/wix314-binaries.zip' -OutFile $zip -UseBasicParsing
    }
    $expectedWixSha256 = '6ac824e1642d6f7277d0ed7ea09411a508f6116ba6fae0aa5f2c7daa2ff43d31'
    $actualWixSha256 = (Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash.ToLowerInvariant()
    if ($actualWixSha256 -ne $expectedWixSha256) { throw "WiX 下载包 SHA256 校验失败：$actualWixSha256" }
    Expand-Archive -LiteralPath $zip -DestinationPath $WixBin -Force
}
$candle = Join-Path $WixBin 'candle.exe'
$light = Join-Path $WixBin 'light.exe'
$heat = Join-Path $WixBin 'heat.exe'
foreach ($tool in $candle, $light, $heat) {
    if (-not (Test-Path -LiteralPath $tool)) { throw "WiX 工具缺失：$tool" }
}

$env:JAVA_HOME = $javaHome
$mvnDir = Split-Path -Parent $mvn
$env:Path = "$(Join-Path $javaHome 'bin');$mvnDir;$env:Path"

# 1) Production frontend, same-origin API root.
$env:VITE_API_BASE_URL = '/'
Push-Location $webDir
try {
    if (-not $SkipTests) {
        & $npm run typecheck
        if ($LASTEXITCODE -ne 0) { throw '前端 typecheck 失败。' }
        & $npm run test:unit
        if ($LASTEXITCODE -ne 0) { throw '前端单测失败。' }
    }
    & $npm run build:prod
    if ($LASTEXITCODE -ne 0) { throw '前端生产构建失败。' }
} finally { Pop-Location }

# 2) Backend tests + package with embedded dist-prod.
Push-Location $serverDir
try {
    if (-not $SkipTests) {
        & $mvn -B -ntp "-Drevision=$Version" test
        if ($LASTEXITCODE -ne 0) { throw '后端全量测试失败。' }
    }
    & $mvn -B -ntp "-Drevision=$Version" -Pwith-web -DskipTests package
    if ($LASTEXITCODE -ne 0) { throw '后端 with-web 打包失败。' }
} finally { Pop-Location }
$jar = Join-Path $serverDir "target\mpe-backend-$Version.jar"
if (-not (Test-Path -LiteralPath $jar)) { throw '打包后的后端 JAR 不存在。' }

# 3) Staging payload.
if (Test-Path -LiteralPath $workDir) { Remove-Item -LiteralPath $workDir -Recurse -Force }
$stage = Join-Path $workDir 'stage'
$objDir = Join-Path $workDir 'obj'
New-Item -ItemType Directory -Force -Path $stage, $objDir, $outDir | Out-Null
foreach ($d in 'app', 'mysql\bin', 'mysql\lib', 'scripts') {
    New-Item -ItemType Directory -Force -Path (Join-Path $stage $d) | Out-Null
}
Copy-Item -LiteralPath $jar -Destination (Join-Path $stage 'app\edu-potato-server.jar') -Force
$readmeText = [IO.File]::ReadAllText((Join-Path $PSScriptRoot 'assets\README.txt'), [Text.Encoding]::UTF8).Replace('{{VERSION}}', $Version)
[IO.File]::WriteAllText((Join-Path $stage 'README.txt'), $readmeText, [Text.UTF8Encoding]::new($true))
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'assets\license.rtf') -Destination (Join-Path $stage 'license.rtf') -Force
foreach ($bmp in 'wixui-dialog.bmp', 'wixui-banner.bmp') {
    $bmpSource = Join-Path $PSScriptRoot "assets\$bmp"
    if (-not (Test-Path -LiteralPath $bmpSource)) { throw "找不到安装向导位图：$bmpSource" }
    Copy-Item -LiteralPath $bmpSource -Destination (Join-Path $stage $bmp) -Force
}
$iconSource = Join-Path $PSScriptRoot 'assets\edupotato.ico'
if (-not (Test-Path -LiteralPath $iconSource)) { throw "找不到安装包/快捷方式图标：$iconSource" }
Copy-Item -LiteralPath $iconSource -Destination (Join-Path $stage 'edupotato.ico') -Force
foreach ($f in 'bootstrap.ps1', 'start-demo.ps1', 'stop-demo.ps1', 'start-demo.vbs') {
    if ($f.EndsWith('.vbs')) {
        # VBScript rejects a UTF-8 BOM (800A0408); this launcher is ASCII-only.
        Copy-Item -LiteralPath (Join-Path $PSScriptRoot "assets\$f") -Destination (Join-Path $stage "scripts\$f") -Force
    } else {
        $scriptText = [IO.File]::ReadAllText((Join-Path $PSScriptRoot "assets\$f"), [Text.Encoding]::UTF8)
        # Windows PowerShell 5.1 (used by MSI custom actions and the shortcut) needs a UTF-8 BOM for non-ASCII literals.
        [IO.File]::WriteAllText((Join-Path $stage "scripts\$f"), $scriptText, [Text.UTF8Encoding]::new($true))
    }
}

# Minimal JRE via jlink.
$runtimeStage = Join-Path $stage 'runtime'
if (Test-Path -LiteralPath $runtimeStage) { Remove-Item -LiteralPath $runtimeStage -Recurse -Force }
& (Join-Path $javaHome 'bin\jlink.exe') --module-path (Join-Path $javaHome 'jmods') `
    --add-modules java.se,jdk.unsupported,jdk.crypto.ec,jdk.management,jdk.zipfs `
    --strip-debug --no-man-pages --no-header-files --compress=2 --output $runtimeStage
if ($LASTEXITCODE -ne 0) { throw 'jlink 生成精简 JRE 失败。' }

# Minimal MySQL runtime: server + CLI tools + dependent DLLs + charsets/plugin/private.
foreach ($d in 'share', 'lib\plugin', 'lib\private') {
    robocopy (Join-Path $MysqlBase $d) (Join-Path $stage "mysql\$d") /E /NFL /NDL /NJH /NJS /NP | Out-Null
    if ($LASTEXITCODE -ge 8) { throw "复制 MySQL $d 失败（robocopy exit $LASTEXITCODE）。" }
}
New-Item -ItemType Directory -Force -Path (Join-Path $stage 'mysql\bin') | Out-Null
foreach ($exe in 'mysqld.exe', 'mysql.exe', 'mysqladmin.exe', 'mysqldump.exe') {
    Copy-Item -LiteralPath (Join-Path $MysqlBase "bin\$exe") -Destination (Join-Path $stage "mysql\bin\$exe") -Force
}
Get-ChildItem -LiteralPath (Join-Path $MysqlBase 'bin') -Filter '*.dll' -File | ForEach-Object {
    Copy-Item -LiteralPath $_.FullName -Destination (Join-Path $stage "mysql\bin\$($_.Name)") -Force
}
foreach ($lic in 'LICENSE', 'LICENSE.router', 'README', 'README.router') {
    $src = Join-Path $MysqlBase $lic
    if (Test-Path -LiteralPath $src) { Copy-Item -LiteralPath $src -Destination (Join-Path $stage "mysql\$lic") -Force }
}

# 4) Harvest file trees with WiX heat.
function Invoke-Heat([string]$sourceDir, [string]$directoryId, [string]$group, [string]$outFile, [string]$varName) {
    & $heat dir $sourceDir -dr $directoryId -cg $group -gg -sreg -scom -sfrag -srd -nologo -var $varName -out $outFile
    if ($LASTEXITCODE -ne 0) { throw "heat $group 失败。" }
}
Invoke-Heat (Join-Path $stage 'app') 'APPDIR' 'AppFiles' (Join-Path $workDir 'AppFiles.wxs') 'var.AppDir'
Invoke-Heat (Join-Path $stage 'runtime') 'RUNTIMEDIR' 'RuntimeFiles' (Join-Path $workDir 'RuntimeFiles.wxs') 'var.RuntimeDir'
Invoke-Heat (Join-Path $stage 'mysql') 'MYSQLDIR' 'MysqlFiles' (Join-Path $workDir 'MysqlFiles.wxs') 'var.MysqlDir'

# 5) Compile + link MSI.
Push-Location $workDir
try {
    $wixUiExt = Join-Path $WixBin 'WixUIExtension.dll'
    if (-not (Test-Path -LiteralPath $wixUiExt)) { throw "WiX UI 扩展缺失：$wixUiExt" }
    & $candle -nologo -arch x64 "-dVersion=$msiVersion" "-dStageDir=$stage" `
        "-dAppDir=$(Join-Path $stage 'app')" "-dRuntimeDir=$(Join-Path $stage 'runtime')" `
        "-dMysqlDir=$(Join-Path $stage 'mysql')" `
        -ext $wixUiExt `
        (Join-Path $PSScriptRoot 'EduPotato.wxs') (Join-Path $workDir 'AppFiles.wxs') `
        (Join-Path $workDir 'RuntimeFiles.wxs') (Join-Path $workDir 'MysqlFiles.wxs') `
        -out (Join-Path $objDir '\')
    if ($LASTEXITCODE -ne 0) { throw 'candle 编译 WiX 源失败。' }
    $wixobjs = Get-ChildItem -LiteralPath $objDir -Filter '*.wixobj' | ForEach-Object { $_.FullName }
    $msiName = "EduPotato-Demo-Setup-$Version-x64.msi"
    $msiPath = Join-Path $outDir $msiName
    & $light -nologo -ext $wixUiExt -cultures:zh-cn -sice:ICE38 -sice:ICE64 -sice:ICE50 -out $msiPath @wixobjs
    if ($LASTEXITCODE -ne 0) { throw 'light 链接 MSI 失败。' }
    $hash = (Get-FileHash -LiteralPath $msiPath -Algorithm SHA256).Hash.ToLowerInvariant()
    $hashLine = "$hash  $msiName"
    [IO.File]::WriteAllText((Join-Path $outDir "$msiName.sha256"), "$hashLine`n", [Text.UTF8Encoding]::new($false))
    Write-Host "MSI: $msiPath"
    Write-Host "SHA256: $hash"
    Write-Host "SIZE_MB: $([math]::Round((Get-Item -LiteralPath $msiPath).Length / 1MB, 1))"
} finally { Pop-Location }
