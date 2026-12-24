# 马铃薯教育 AI 学习平台

> 学习，但不限于学习

面向学生、教师、家长与学校管理后台的四端一体教育平台。前端使用 Vue 3 + TypeScript + Vite，后端使用 Spring Boot 3 + Java 17 + MySQL + Flyway；Windows 单机演示版通过 GitHub Releases 提供 MSI 安装包。

- 默认分支 `main`：前端交付与下载说明
- 完整后端、BFF、数据库迁移、MSI 打包源码与发布工作流：[`feat/backend-mvp`](https://github.com/potato-education-ai-platform/potato-education-ai-platform/tree/feat/backend-mvp)
- 当前发布：[EduPotato Demo v0.1.1](https://github.com/potato-education-ai-platform/potato-education-ai-platform/releases/tag/v0.1.1)
- 在线预览：[马铃薯教育 AI 学习平台预览站](https://8qoycna4v1hf3.space.mcode.cn/)

## Windows 单机演示版下载安装教程

一个 MSI 完整包含 Spring Boot 后端、生产前端、精简 Java 17 运行时和裁剪版 MySQL 9.7.0 运行时。无需管理员权限，无需另外安装 Java、MySQL 或 Node.js。已在 Windows 11 x64 实测，Windows 10 x64 为目标兼容环境。

### 1. 下载

1. 打开 [GitHub Releases](https://github.com/potato-education-ai-platform/potato-education-ai-platform/releases)。
2. 在最新正式版（当前为 `EduPotato Demo v0.1.1`）的 **Assets** 中下载：
   - [EduPotato-Demo-Setup-0.1.1-x64.msi](https://github.com/potato-education-ai-platform/potato-education-ai-platform/releases/download/v0.1.1/EduPotato-Demo-Setup-0.1.1-x64.msi)（约 100MB）
   - [EduPotato-Demo-Setup-0.1.1-x64.msi.sha256](https://github.com/potato-education-ai-platform/potato-education-ai-platform/releases/download/v0.1.1/EduPotato-Demo-Setup-0.1.1-x64.msi.sha256)（推荐一并下载）
3. Releases 中的 `Runtime dependency: MySQL 9.7.0 ...` 是构建用预发布依赖，普通用户不需要下载。

### 2. 校验（推荐）

在 PowerShell 中运行：

```powershell
Get-FileHash "$env:USERPROFILE\Downloads\EduPotato-Demo-Setup-0.1.1-x64.msi" -Algorithm SHA256
```

将输出 Hash 与 `.sha256` 文件中第一段比较。`v0.1.1` 应为：

```text
65b1ff85858dcd0b6307bf4be10f531e965f180a8010377e50a2b517c7bf296c
```

不一致时不要安装，请重新从 Release 下载。

### 3. 安装

1. 双击 `EduPotato-Demo-Setup-0.1.1-x64.msi`，等待安装完成；这是每用户安装，不需要管理员权限。
2. 安装包当前未做代码签名。若 SmartScreen 提示“Windows 已保护你的电脑”，确认来源并完成 SHA256 校验后，选择“更多信息 → 仍要运行”。
3. 安装会创建开始菜单和桌面快捷方式 **EduPotato Demo**，默认安装目录为 `%LOCALAPPDATA%\Programs\EduPotato`。

### 4. 启动与演示账号

从开始菜单或桌面打开 **EduPotato Demo**。程序会在后台启动本机 MySQL 与后端，首次启动可能需要几秒到几十秒，然后自动打开 <http://127.0.0.1:18080/>。若浏览器没有自动打开，手动访问该地址即可。服务只监听 `127.0.0.1`，不开放局域网。

| 端 | 账号 | 初始密码 |
| --- | --- | --- |
| 管理员 | `admin` | `12345` |
| 教师 | `TEA12345` | `12345678` |
| 学生 | `STU12345` | `123456` |
| 家长 | `PAR12345` | `1234567` |

若首次登录要求修改密码，按页面提示设置新密码。

### 5. 数据、升级与卸载

- 本机数据、配置和日志位于 `%LOCALAPPDATA%\EduPotatoData`。
- **升级**：下载新版 MSI 直接覆盖安装，无需先卸载，数据与本机配置默认保留。
- **卸载**：Windows 设置 → 应用 → 已安装的应用 / 应用和功能 → **EduPotato Demo** → 卸载。卸载会停止本安装启动的 MySQL 和后端进程，并移除程序目录与快捷方式。
- **卸载默认保留用户数据**；确认不再需要后可手动删除：

```powershell
Remove-Item -Recurse -Force "$env:LOCALAPPDATA\EduPotatoData"
```

### 6. 常见问题

- **页面打不开**：首次启动等待 10–30 秒后刷新；查看 `%LOCALAPPDATA%\EduPotatoData\logs` 下的 `backend.out.log`、`backend.err.log`、`mysql.err`。
- **关闭浏览器后服务还在运行**：正常现象；卸载会自动停止。也可以在安装目录运行 `scripts\stop-demo.ps1`。
- **端口冲突**：演示使用 `18080`（网页/后端）和 `33306`（MySQL）；被占用时先关闭占用程序。
- **AI 功能**：安装包不携带真实 AI Provider API Key，需要在管理后台自行配置。

## 当前可用能力与边界

- **已接入真实后端**：四端账号登录与首次改密、管理后台 BFF、教师端课程/作业读取/题库/通知、学生端课程/课堂/作业读取/社区已发布帖子与真实点赞、家长端孩子/累计学情/请假/偏好等。管理员可在后台配置自己的 AI Provider。各端主要页面已通过 BFF 接入真实数据。
- **单机演示部署**：MSI 内置后端、前端、JRE 与 MySQL；不开放局域网，没有公网在线演示站点。
- **已接入的作业主流程**：学生端按题目填写文字答案提交作业，教师批改前可撤回重交并查看真实回执/批改结果；默认演示种子为七年级2班附带一份可提交的演示作业。文件/图片上传与在线考试仍为明确边界。
- **未接入的外部或内部能力**：支付、短信/推送、直播推流、真实文件/图片上传、设备管控、健康安全遥测、第三方内容机审等保持未接入；相关页面/API 会显示明确边界或返回 422/501/空态。部分社区写入、消息发送、家长服务办理等也尚未实现。
- **安全说明**：安装包未做代码签名；演示账号只用于本地演示。生产环境需要重新配置凭据、HTTPS、访问控制与备份。

## 开发与发布

### 前端离线 Mock 演示

仓库根目录的 `index.html` 是不依赖后端的单文件离线 Mock 演示，直接用浏览器打开即可。离线 Mock 的管理员初始密码为 `admin12345`（学生、教师、家长与上表相同）；MSI 中连接真实后端的初始密码是上表的 `admin / 12345`。两套数据相互独立，离线 Mock 账号不能用于正式系统。

### 前端

```powershell
cd web
npm ci
npm run typecheck
npm run test:unit
npm run build:prod
```

`npm run build:prod` 默认使用 `/api` 作为 API 基址；MSI 构建会设置 `VITE_API_BASE_URL=/` 并通过后端同源提供 `web/dist-prod`。前端构建产物不提交到仓库。

### 后端与 MSI

以下源码位于 `feat/backend-mvp` 分支：

- `server/`：Spring Boot 后端、BFF（`/v1/bff/**`）、Flyway 迁移与测试
- `installer/`：WiX MSI、精简 JRE、MySQL 运行时、启动/停止脚本和安装说明
- `.github/workflows/release-msi.yml`：标签发布工作流与手动构建

在功能分支、满足 Node.js 20+、JDK 17、Maven 和本机 MySQL 9.7 运行时的 Windows 环境执行：

```powershell
.\installer\build-msi.ps1 -Version 0.1.1
```

脚本会运行前后端测试、构建同源前端与后端 JAR、生成 JRE、裁剪 MySQL 运行时并输出 `installer/out/EduPotato-Demo-Setup-0.1.1-x64.msi` 和 `.sha256`。WiX 会自动下载；其他 MySQL 路径可用 `-MysqlBase` 指定。后端测试需要本机 MySQL 测试库，详见后端文档。

### 发布版本

发布下一个版本时，推送形如 `v0.1.2` 的新标签即可触发 GitHub Actions，自动测试、构建 MSI 并创建 GitHub Release：

```powershell
git tag v0.1.2
git push origin v0.1.2
```

也可以在 Actions 中手动运行 `Release Windows MSI`（只上传构建产物，不创建 Release）。完整发布与验收信息见 [installer/README.md](https://github.com/potato-education-ai-platform/potato-education-ai-platform/blob/feat/backend-mvp/installer/README.md)。

## 文档与许可

- 测试报告后端问题与修复记录：[后端问题清单.md](后端问题清单.md)
- 测试报告前端遗留问题：[前端问题清单.md](前端问题清单.md)
- 后端说明：[server/README.md](https://github.com/potato-education-ai-platform/potato-education-ai-platform/blob/feat/backend-mvp/server/README.md)
- API 文档：[server/docs/API.md](https://github.com/potato-education-ai-platform/potato-education-ai-platform/blob/feat/backend-mvp/server/docs/API.md)
- 开发日志：[server/docs/DEVELOPMENT_LOG.md](https://github.com/potato-education-ai-platform/potato-education-ai-platform/blob/feat/backend-mvp/server/docs/DEVELOPMENT_LOG.md)
- MSI 构建与验收：[installer/README.md](https://github.com/potato-education-ai-platform/potato-education-ai-platform/blob/feat/backend-mvp/installer/README.md)
- 第三方运行时许可：[installer/THIRD-PARTY-NOTICES.md](https://github.com/potato-education-ai-platform/potato-education-ai-platform/blob/feat/backend-mvp/installer/THIRD-PARTY-NOTICES.md)
- 前端历史交付文档：[docs/release](docs/release)

本项目采用 MIT License，详见 [LICENSE](LICENSE)。《软件项目综合实践》课程设计项目，仅供交流学习。
