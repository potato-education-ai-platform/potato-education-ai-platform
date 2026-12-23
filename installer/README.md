# EduPotato Demo Windows MSI

单机演示安装包：一个 MSI 内包含

- Spring Boot 后端（内嵌生产前端 `web/dist-prod`，同源访问）
- jlink 精简 Java 17 运行时
- 可移植 MySQL Community Server 运行时（服务端、CLI、必要 DLL、字符集/插件）
- `bootstrap.ps1`（首次安装初始化本机数据库、演示账号与随机本地凭据）
- `start-demo.ps1` / `start-demo.vbs`（快捷方式启动 MySQL + 后端并打开浏览器）
- `stop-demo.ps1`（卸载时停止本次安装启动的进程）

## 用户使用方式

安装（每用户，无需管理员权限）：

```text
双击 EduPotato-Demo-Setup-<version>-x64.msi
```

然后从开始菜单或桌面打开 **EduPotato Demo**。
访问地址：<http://127.0.0.1:18080/>

演示账号（后端 seed，首次登录会要求改密）：

- 管理员 `admin` / `12345`
- 教师 `TEA12345` / `12345678`
- 学生 `STU12345` / `123456`
- 家长 `PAR12345` / `1234567`

根目录离线 `index.html` 演示的管理员初始密码是 `admin12345`，仅用于离线 Mock；本 MSI 使用后端 seed 的 `admin / 12345`，首次登录会强制修改初始密码。

数据保存在 `%LOCALAPPDATA%\EduPotatoData`，默认卸载保留。
安装目录为 `%LOCALAPPDATA%\Programs\EduPotato`。

> 这是单机演示包：服务只监听 `127.0.0.1`，不开放局域网；不携带真实 AI Provider API Key。

## 开发/发布构建

前置：Windows x64、Node.js 20+、JDK 17（带 `jlink`）、Maven、MySQL 可移植运行时。

```powershell
cd web; npm ci; cd ..
./installer/build-msi.ps1 -Version 0.1.0 -MysqlBase 'C:\Program Files\MySQL\MySQL Server 9.7'
```

脚本会自动：
1. 运行前端 typecheck/单测（可用 `-SkipTests` 跳过）
2. `npm run build:prod`（设置 `VITE_API_BASE_URL=/` 实现同源）
3. 后端 `mvn test` 与 `mvn -Pwith-web package`
4. `jlink` 精简 JRE
5. 从本地 MySQL 安装目录裁剪运行时
6. 用 heat/candle/light 构建 MSI

未设置 `-WixBin` / `WIX_BIN` 时自动下载 WiX Toolset 3.14.1。
输出：`installer/out/EduPotato-Demo-Setup-<version>-x64.msi` 与 `.sha256`。

## 版本发布

- 打标签并推送：`git tag v0.1.0 && git push origin v0.1.0`
- `.github/workflows/release-msi.yml` 自动测试、构建并发布 GitHub Release
- 也支持 Actions → Release Windows MSI → Run workflow 手动构建（不会创建正式 Release）
- 升级同前：下载新版本 MSI 安装；`%LOCALAPPDATA%\EduPotatoData` 数据和 `config/application-demo.yml` 保留
- 若升级遇到问题，可先运行安装目录 `scripts\stop-demo.ps1` 停止当前进程再安装

## 验收记录（2026-12-22）

- 本地构建 MSI：约 100MB，SHA256 记录在输出 `.sha256`
- 非管理员账户静默安装：成功（exit 0）
- 安装后通过 VBS → PowerShell 隐藏启动：health UP、首页 200、学生首页/管理员大盘均可访问
- 运行中直接卸载：exit 0；两个进程退出；安装目录、开始菜单、桌面快捷方式移除；`%LOCALAPPDATA%\EduPotatoData` 保留
- 本地覆盖升级：0.1.0 → 0.1.1 exit 0，配置 SHA256 不变；升级后 health UP、首页 200，再卸载确认端口释放、数据保留
- GitHub `v0.1.0` Release（`https://github.com/potato-education-ai-platform/potato-education-ai-platform/releases/tag/v0.1.0`）由 Actions 自动产出成功；实际下载 MSI（104,717,293 bytes）与 `.sha256` 后校验一致：`2e35a5d500d8a22d23f80aeab2e247c6b24fd5587c12193d25ed3ffe8f485928`
- 用 GitHub 下载的 MSI 做全新安装：exit 0；首次 bootstrap 生成 MySQL 数据与随机凭据；快捷方式启动后健康、首页及管理员/教师/学生/家长四端登录均通过；卸载 exit0，快捷方式/程序/进程清理干净、数据保留
- GitHub Actions 运行：分支手动触发 `51104373225` success（只上传 artifact）；标签 `v0.1.0` 触发 `51105593651` success（上传 artifact 并创建 Release）。首次标签运行因 Oracle 下载拒绝失败，已改为发布并校验固定 MySQL 运行时资产 `runtime-mysql-9.7.0`（56.3MB，SHA256 `4b7e504a069b1760a96b332e84afab386f1c90c7e56840aef74d8cf82295a080`）
