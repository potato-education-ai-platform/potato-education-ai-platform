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
