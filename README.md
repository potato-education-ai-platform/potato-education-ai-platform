# 马铃薯教育 AI 学习平台

> 学习，但不限于学习

**项目名称：** 马铃薯教育 AI 学习平台  
**项目标识：** MPE-AI-EDU  
**本轮交付：** 2026-12-22 前端整改、全面清算与 AI 底层接口适配  
**技术栈：** Vue 3 + TypeScript + Vue Router + Pinia + Vite 6 + Tailwind CSS 4

## Windows 单机演示版下载安装教程

这是一个**一个 MSI 完整演示包**，面向 Windows 10/11 x64 单机演示。无需管理员权限，也无需预先安装 Java、MySQL 或 Node.js。

当前版本：[EduPotato Demo v0.1.0](https://github.com/potato-education-ai-platform/potato-education-ai-platform/releases/tag/v0.1.0)

### 1. 下载 MSI

1. 打开本仓库的 [GitHub Releases 页面](https://github.com/potato-education-ai-platform/potato-education-ai-platform/releases)。
2. 在最新的正式版本（目前是 `EduPotato Demo v0.1.0`）下方找到 **Assets**。
3. 点击下载安装包：
   - [EduPotato-Demo-Setup-0.1.0-x64.msi（约 100MB）](https://github.com/potato-education-ai-platform/potato-education-ai-platform/releases/download/v0.1.0/EduPotato-Demo-Setup-0.1.0-x64.msi)
   - 同时下载校验文件 [EduPotato-Demo-Setup-0.1.0-x64.msi.sha256](https://github.com/potato-education-ai-platform/potato-education-ai-platform/releases/download/v0.1.0/EduPotato-Demo-Setup-0.1.0-x64.msi.sha256)（可选，但推荐）
4. 如果浏览器提示下载可能不安全，请先确认文件来自本仓库 Release 页面，并完成下面的 SHA256 校验。

> Releases 列表里还有一个名为 `Runtime dependency: MySQL 9.7.0 ...` 的 Pre-release，它只是给自动构建用的运行时依赖，**普通用户不需要下载**。

### 2. 校验安装包（推荐）

打开 PowerShell，运行：

```powershell
Get-FileHash "$env:USERPROFILE\Downloads\EduPotato-Demo-Setup-0.1.0-x64.msi" -Algorithm SHA256
```

把输出的 `Hash` 与下载的 `.msi.sha256` 文件第一段字符串比较；`v0.1.0` 的值为：

```text
2e35a5d500d8a22d23f80aeab2e247c6b24fd5587c12193d25ed3ffe8f485928
```

两者一致说明文件下载完整；不一致时不要安装，请重新从本仓库 Release 下载。

### 3. 安装

1. 双击下载好的 `EduPotato-Demo-Setup-0.1.0-x64.msi`。
2. 等待安装完成。这个安装包是**每用户安装**，不弹 UAC，也不需要管理员权限。
3. 如果 Windows SmartScreen 提示“Windows 已保护你的电脑”：本安装包当前未做代码签名。确认下载来源并已通过上面的 SHA256 校验后，点击“更多信息” → “仍要运行”。
4. 安装程序会创建开始菜单和桌面快捷方式 **EduPotato Demo**。

默认安装目录：`%LOCALAPPDATA%\Programs\EduPotato`

### 4. 启动和访问

1. 从开始菜单或桌面打开 **EduPotato Demo**。
2. 程序会在后台启动本机 MySQL 与 Spring Boot 后端。第一次启动可能需要几秒到几十秒，请等它完成。
3. 默认浏览器会自动打开 <http://127.0.0.1:18080/>；如果没有自动打开，请手动在浏览器输入这个地址。
4. 单机演示版只监听 `127.0.0.1`，仅本机可访问，不会开放局域网。

演示账号（由本机 seed 初始化）：

| 端 | 账号 | 初始密码 |
| --- | --- | --- |
| 管理员 | `admin` | `12345` |
| 教师 | `TEA12345` | `12345678` |
| 学生 | `STU12345` | `123456` |
| 家长 | `PAR12345` | `1234567` |

如果首次登录要求修改密码，按页面提示设置新密码即可。

### 5. 数据、升级与卸载

- 本机数据、配置和日志：`%LOCALAPPDATA%\EduPotatoData`
- **升级**：从 Releases 下载新版本 MSI，直接双击安装覆盖旧版本，无需先卸载；数据库内容和本机配置默认保留。
- **卸载**：打开 Windows“设置 → 应用 → 已安装的应用”（Windows 10 为“应用和功能”），找到 **EduPotato Demo** → 卸载。卸载会自动停止本安装启动的 MySQL 和后端进程，并移除程序目录、开始菜单和桌面快捷方式。
- **卸载不会删除用户数据**；如果确认不再需要数据，卸载后可手动删除：

```powershell
Remove-Item -Recurse -Force "$env:LOCALAPPDATA\EduPotatoData"
```

### 6. 常见问题

- **浏览器打不开页面**：首次启动稍等 10–30 秒后刷新；可查看 `%LOCALAPPDATA%\EduPotatoData\logs\backend.out.log`、`backend.err.log` 和 `mysql.err`。
- **关闭浏览器后服务还在吗**：关闭浏览器不会停止本机服务，这是正常的；直接卸载即可自动停止。也可运行安装目录下的 `scripts\stop-demo.ps1`。
- **端口冲突**：本机演示使用 `18080`（网页/后端）和 `33306`（MySQL）。如果这两个端口被其他程序占用，先关闭占用程序再启动。
- **AI 功能**：安装包不包含任何真实 AI Provider API Key；需要在管理后台自行配置。

> 当前边界：这是单机演示包，不开放局域网；支付、短信、直播推流、真实文件上传、设备管控、健康遥测等未接入能力保持明确的未接入提示。更多实现与验收记录见 [installer/README.md](installer/README.md)。

## 一、快速体验

- **离线演示（无需服务器）**：用浏览器打开仓库根目录 `index.html`（CSS / JS / 图标 / 插画 / 图片全部内联，无外链资源，`file://` 可运行）。
- **在线预览**：本仓库当前不提供可验证的在线预览地址；历史文档中出现过的外部预览链接均为历史记录，无法验证，不代表当前交付状态。验收请以本地构建与 [docs/release/2026-12-22-前端清算与打磨报告.md](docs/release/2026-12-22-前端清算与打磨报告.md)、[docs/release/2026-12-22-整改交付说明.md](docs/release/2026-12-22-整改交付说明.md) 中的证据为准。
- **页面入口**：官网 `index.html`（hash 根路径 `/`）；统一登录 `index.html#/login`；账号初始设置 `index.html#/account-setup`。
- **四端工作台入口（登录后进入）**：
  - 学生端：`#/student/home`（或 `student/` 快捷跳转页）
  - 教师端：`#/teacher/home`（或 `teacher/`）
  - 家长端：`#/parent/home`（或 `parent/`）
  - 管理后台：`#/admin/dashboard`（或 `admin/`）
- **路由守卫（前端体验层，不是安全边界）**：未登录访问四端工作台任意页面（含上述快捷入口与直接修改 hash）会被重定向到登录页 `#/login?role=<端>&redirect=<站内白名单路径>`；登录后只能进入对应角色页面，跨角色 hash 一律回到本端首页；已登录访问 `#/login` 回到本端首页。**工作台不能绕过登录直接用 hash 打开。**

### 内置演示账号（仅离线单文件演示版 / 开发 Mock 模式）

| 端 | 账号 | 初始密码 | 登录后进入 |
| --- | --- | --- | --- |
| 学生端 | `STU12345` | `123456` | 学生端学习首页 `#/student/home` |
| 教师端 | `TEA12345` | `12345678` | 教师端工作台 `#/teacher/home` |
| 家长端 | `PAR12345` | `1234567` | 家长端成长首页 `#/parent/home` |
| 管理员 | `admin` | `admin12345` | 管理后台「运营大盘」`#/admin/dashboard` |

- 以上账号与密码**只存在于离线演示版 / 开发 Mock 模式**的本地代码中，仅用于本地演示与验收；**正式分块构建（`npm run build:prod`）不包含这些账号、密码及演示提示**。
- 登录页按 **学生端登录 / 教师端登录 / 家长端登录 / 管理员登录** 四个独立标签页组织，支持直达 `/login?role=teacher` 等地址；按字段校验并给出字段级错误（仅缺密码时只标记密码框）。
- **首次登录强制改密**：用内置账号 + 初始密码登录成功后进入「首次登录设置密码」页（`#/account-setup?role=<端>&first=1`），保存新密码后进入工作台；**新密码不得与任何内置初始密码相同（含 `admin12345` 等全部四端初始密码）**，否则在密码字段下提示且不保存；改密成功后原初始密码失效，只能使用新密码登录。
- **已登录账号设置**：右上角用户菜单 →「账号设置」进入 `#/account-setup?role=<端>&from=account`，可修改登录账号、显示名称与登录密码（密码留空表示保留原密码）；保存后回到当前工作台并同步显示名。
- **账号设置防伪造**：直接打开 `#/account-setup` 或伪造 `?first=1` / `?from=account` 时，缺少已验证会话状态会显示「需要先验证身份」阻断页，不渲染表单、不执行任何本地密码重置。
- **切换账号 / 退出**：必须先退出当前登录。用户菜单 →「退出当前账号并重新登录 / 退出登录」→ 二次确认 → 清理本标签页登录态 → `#/login?loggedOut=1`。不提供已登录状态下直接切换到其他角色的入口。
- **账号找回**：不提供自助找回/重设密码，也不提供按姓名查找账号或 URL 直接重设；仅保留学校管理员 / 班主任协助说明（不伪造电话、邮箱或在线工单）。
- **演示数据与日期**：演示数据为内置示例内容，日期按客户端当天动态推算（无写死的过期日期）；页面内凡属模拟的能力均显式标注「AI 模拟 / 演示模拟回复」，不伪造真实成功。

## 二、双构建与环境变量

| 命令 | 模式 | 产物 | 是否含演示账号 / Mock / 故障注入 | 用途 |
| --- | --- | --- | --- | --- |
| `npm run build`（= `npm run build:demo`） | `vite build --mode demo` | `web/dist/index.html`（单文件，全部内联）；仓库根 `index.html` 由维护者同步为同一内容 | **是**（配置层恒为演示模式、Mock、故障注入开启） | 离线演示交付、演示验收 |
| `npm run build:prod` | `vite build --mode production` | `web/dist-prod/`（分块 JS/CSS 与独立资源，非单文件） | **否**（配置层恒为演示模式=false、Mock=false、故障注入=false，并在编译期剔除） | 正式部署；连接真实后端（本阶段后端未实现，未联调） |
| `npm run dev` | vite development | 开发服务器 | 默认开启，可用 `VITE_*` 环境变量覆盖 | 本地开发 / 联调 |

- **正式构建**默认 `__USE_MOCK__=false`，所有数据经 `src/api/http.ts` 发往 `VITE_API_BASE_URL`（默认 `/api`）+ `/v1/...`；凭证优先 HttpOnly Cookie（`credentials: "include"`），不把 token 写入 `localStorage`/`sessionStorage`；收到 401 清理登录态并跳 `/login?expired=1`（登录页提示「登录已过期，请重新登录」）。生产包不含 `demoAccounts` / Mock 注册表 / 演示数据 / `mockDb` 等模块。
- **开发模式（dev）**：默认 `VITE_DEMO_MODE=true`、`VITE_USE_MOCK=true`、`VITE_ENABLE_FAULT_INJECTION=true`，可用环境变量关闭以做真实接口联调预演。
- 环境变量说明见 [`.env.example`](.env.example)（仅变量名、语义与非敏感示例；`.env*` 已被 [`.gitignore`](.gitignore) 忽略，仅保留 `.env.example`）：
  - `VITE_API_BASE_URL`：真实 API 根地址（如 `https://api.example.com` 或 `/api`），仅正式构建与关闭 Mock 的 dev 生效；demo 忽略。
  - `VITE_USE_MOCK`：是否走 Mock 适配层，仅 dev 可覆盖；demo 恒 true，prod 恒 false。
  - `VITE_DEMO_MODE`：演示模式开关，仅 dev 可覆盖；demo 恒 true，prod 恒 false。
  - `VITE_ENABLE_FAULT_INJECTION`：开发故障注入，仅 dev 可覆盖；demo 恒 true，prod 恒 false。
- 注意：前端 `VITE_*` 变量会被编译进产物，**不要写入任何真实密钥、令牌、账号或密码**。

### 本地开发与构建

环境：Node.js 20+（本轮实测 Node 24）、npm；无需全局安装。依赖只在本地 `web/` 安装（共享存储 / FUSE 等不支持软链或 `node_modules` 的目录请先把源码拷到本地磁盘再安装）。

```bash
cd web
npm ci
npm run typecheck          # npx vue-tsc --noEmit
npm run dev                # 本地开发（默认演示/Mock/故障注入，可用 VITE_* 覆盖）
npm run build              # 离线单文件演示版 → web/dist/index.html（= vite build --mode demo）
cp dist/index.html ../index.html   # 维护者同步仓库根离线演示入口（根 index.html 与 web/dist/index.html 同哈希）
npm run build:prod         # 正式分块构建 → web/dist-prod/（正式部署用；默认 VITE_API_BASE_URL=/api）
```

### 测试命令

以下脚本以 `web/package.json` 为准（测试基础设施与用例位于 `web/tests/`，说明见 `web/tests/README.md`，最终以实际文件为准）：

```bash
cd web
npm run typecheck          # 类型检查：vue-tsc --noEmit
npm run build              # 演示单文件构建
npm run build:prod         # 正式分块构建
npm run test               # Vitest 单元测试（= test:unit）
npm run test:e2e           # 无头 Chromium 端到端 / 响应式 / 无障碍 / 双构建扫描
npm run test:prod-scan     # 扫描 web/dist-prod：不得含演示账号、演示密码、Mock 注册表、演示数据、故障注入
npm run test:all           # 汇总执行（以 tests/run-all.mjs 实际实现为准）
```

- E2E 使用系统 Chromium（默认 `/usr/bin/chromium`，headless 加 `--no-sandbox`；可用环境变量 `CHROME_PATH` 覆盖）。测试与构建在临时副本中执行，**不在 `/sdcard` 等 FUSE 目录安装依赖或创建 `node_modules`**。
- 测试结果、构建哈希、axe / 溢出 / 双构建扫描与验收清单逐项结论统一记录在 [docs/release/2026-12-22-前端清算与打磨报告.md](docs/release/2026-12-22-前端清算与打磨报告.md)（含本轮最终验证数字）、[docs/release/2026-12-22-整改交付说明.md](docs/release/2026-12-22-整改交付说明.md)（上一轮 11:45 实测）与 `docs/release/qa/`（由测试与集成验证产出；以其中实际记录为准）。

## 三、页面范围

- **SCREENS = 50 屏**：公共 1（统一登录 `login`）+ 学生 17 + 教师 11 + 家长 12 + 管理后台 9；唯一清单是 [`web/src/data/screens.ts`](web/src/data/screens.ts)。
- **另有 2 个独立公共路由（不计入 SCREENS）**：官网 `/`（SiteHomeView）与账号初始设置 `/account-setup`（AccountSetupView）；合计 52 个路由页面。

| 端 | 屏数 | 主要功能 |
| --- | ---: | --- |
| 学生端 | 17 | 学习首页、课程中心与详情、在线课堂、直播课堂、作业与考试（提交、回执、成绩）、练习中心、AI 学伴、成长报告、探索发现、同伴社区、学习工具、课表考勤、成长档案、家校沟通、个人中心 |
| 教师端 | 11 | 教学工作台、班级管理、课程与备课、作业与测评、学情分析、题库与组卷、直播教学、教研社区、家校沟通、AI 教学助手、个人中心 |
| 家长端 | 12 | 家长首页、学情报告、课表与考勤、成长档案、家校沟通、服务与缴费、身心健康、安全守护、家庭教育、AI 学情助手、个人中心、孩子管理 |
| 管理后台 | 9 | 运营大盘、用户管理、教师管理、班级管理、课程管理、内容审核、订单与财务、AI 运营助手、系统设置 |
| 公共 | 1 + 官网 + 账号初始设置 | 统一登录、官网首页、账号初始设置 |

## 四、目录结构

```text
potatoedu/                          # 工作区（frontend/ 为本仓库；backend/ 只放接口约定）
├── backend/
│   └── README.md                   # 后端接口约定与阶段边界（本阶段无后端实现）
└── frontend/                       # Git 仓库根
    ├── README.md / LICENSE
    ├── .gitignore                  # 忽略 node_modules、dist、dist-prod、.env*（保留 .env.example）等
    ├── .env.example                # 环境变量语义与非敏感示例
    ├── index.html                  # 离线单文件演示入口（与 web/dist/index.html 同步）
    ├── student|parent|teacher|admin/index.html   # 四端快捷跳转页（进入对应 hash，仍受路由守卫约束）
    ├── assets/                     # 品牌 logo 原图（运行时图片已内联）
    ├── docs/
    │   ├── 前端实现约定.md           # 红线、组件 API、样式类与验收口径（含本轮更新）
    │   ├── 前端实现说明.md           # 技术栈、设计语言、演进与轮次记录
    │   ├── 配色与语义色映射表.md
    │   ├── 页面功能导览.html / .md / -v3.html + 截图目录（历史页面导览）
    │   ├── 马铃薯教育-前端开发规格书.md（历史原始规格）
    │   ├── 教育平台市场调研-20261219.md、2026-12-19-第二轮改版记录.md
    │   ├── archive/                # 历史归档（成员实名已按岗位脱敏）
    │   ├── plans/                  # 实施计划与验收清单（上一轮 M0–M4 口径，历史记录）
    │   ├── reviews/                # 审阅汇总索引
    │   └── release/                # 交付说明与验证证据（release/qa/ 为测试证据目录）
    └── web/                        # 前端源码（Vue 3 + TypeScript + Vite 6）
        ├── index.html / vite.config.ts / vite.verify.config.ts / tsconfig.json / package.json / package-lock.json
        ├── build/                  # 构建期 PostCSS 字号联动等脚本
        ├── tools/                  # 截图等辅助脚本
        ├── src/
        │   ├── main.ts / App.vue / env.d.ts / icons.ts
        │   ├── api/                # client、http、auth、mockDb、registry.*（按端拆分）、aiConfig、mockAi
        │   ├── components/         # shell（壳层）、common（通用）、charts（图表）、art（像素插画）
        │   ├── composables/        # useAsync、useChat、useAiStatus、useFocusTrap、usePomodoro、useCountdown、useAvatar、useTheme
        │   ├── data/               # 各端演示数据与 screens.ts 屏清单（仅 mock 构建使用）
        │   ├── router/             # 路由、守卫与按端 loaders
        │   ├── stores/             # Pinia：session、ui
        │   ├── styles/             # main.css 与按模块拆分的样式文件（以实际目录为准）
        │   ├── types/、utils/      # 类型；authRedirect、localAuth、demoAccounts、date、upload、aiKeyMask、localStore、exportDocs 等
        │   └── views/              # common / student / teacher / parent / admin 视图
        ├── tests/                  # 单元测试（unit/）、端到端（e2e/）、扫描与截图审计脚本；报告在 tests/report/
        ├── dist/                   # demo 构建产物（web/dist/index.html；不入库）
        └── dist-prod/              # 正式分块构建产物（交付时存在；不入库）
```

> 说明：产品为 single-file SPA（演示构建）或分块 SPA（正式构建），四端共用同一个 `index.html`，通过 hash 路由进入；`student/` 等目录仅为一键跳转入口，不是四套独立应用。`web/dist/`、`web/dist-prod/` 为构建产物，按 `.gitignore` 不入库，由交付工作区或 CI 构建生成；仓库根 `index.html` 入库作为离线演示入口。

## 五、2026-12-22 交付要点（两轮）

> 逐项证据与验收结论见 [docs/release/2026-12-22-前端清算与打磨报告.md](docs/release/2026-12-22-前端清算与打磨报告.md)（第二轮，含最终验证数字与证据）与 [docs/release/2026-12-22-整改交付说明.md](docs/release/2026-12-22-整改交付说明.md)（第一轮 M0–M4，11:45 实测）；隐私清理清单见 [docs/release/2026-12-22-隐私与公开仓库清理说明.md](docs/release/2026-12-22-隐私与公开仓库清理说明.md)。

### 5.1 第二轮：全面清算与打磨（同日后续，界面与交互以本轮为准）

- **零占位**：删除 `components/common/UpcomingBadge.vue`、`composables/useUpcoming.ts` 与全部「即将支持」入口；侧栏去掉 `todo`「待设计」标记与「正在准备中」toast，全部导航项进入真实页面；`PlaceholderView` 改为通用「没有找到这个页面」；旧 `api/messages.ts` 删除。用户可见界面不再出现占位词（业务词「即将截止」保留）。
- **可做尽做并本机持久化**：学生练习 4 种模式作答与历史、学习工具（番茄钟 + 科学计算器 / 思维导图 / 单词本 / 古诗词 / 公式速查 / 学习计划）、课件与课程资料本机生成 HTML 提纲下载、直播白板/小窗/表情/举手与答题记录、AI 学伴拍照与语音（浏览器支持时）、成长档案导出；教师备课预览与编辑、评论与附件、消息表情/图片/文件、直播白板/屏幕共享本地预览/随机点名/同意连麦/课件本地记录；家长孩子资料编辑、共同监护人邀请与管理、家庭教育文章阅读与已读、电子发票/成长档案/学情报告本机生成 HTML 下载、校园服务办理、消息附件、个人资料/发票抬头/反馈；管理员教师排课/考核、运营报表与对账单 CSV 导出、用户 CSV 真实解析导入与模板下载。新增本机存储前缀 `mpe-local-v1:`（`utils/localStore.ts`），业务写操作仍用 `mpe-mock-db-v1:`。
- **不能做的入口移除**：管理后台「系统设置 → AI 服务配置」表单移除（无真实后端时配置保存与连接测试无法真实完成）；AI 对话/状态适配层保留，模拟回复继续标注。
- **文案中性化**：登录、账号设置、管理端与各业务页的「演示模式……不发送 / 不会真正发送 / 待接入」长句改为「保存在本机 / 在本机生成」等事实表述；删除「初始密码已通过短信发送」「退款将原路退回」等无法兑现的提示；保留「AI 模拟 / 演示模拟回复」标识。
- **视觉与无障碍**：侧栏文字/图标对比度提升与关闭按钮热区加大；新增弹窗与控件补齐 `focus-visible`、44px 触控、`aria-pressed/expanded`、Esc 关闭与焦点归还；提交防连点与字段级错误提示。
- **边界**：仍无真实后端、数据库、短信、支付、直播推流、文件上传存储与真实 AI 模型；导出为浏览器本机生成的可打印 HTML/CSV，不是学校正式发票或服务端归档；清除站点数据即丢失本机记录。详见报告 §七。

### 5.2 第一轮：整改（M0–M4，11:45 定稿，历史事实保留）

- **M0 发布前必改**：写请求不再永久缓存，改为「在途同键合并 + 每次用户操作新 `Idempotency-Key` + 仅重试复用」；家长绑定孩子改为「验证码先获取（演示校验显式标注）、待确认孩子单列不可切换、未知 childId 返回空态不回退 c1、children 响应式并持久化、启动清理无效 `mpe-child`」；首次改密拒绝与任何内置初始密码相同的新密码并给出字段级提示；admin 初始密码提升为 `admin12345`（≥6 位，首次登录仍强制改密）；完成公开仓库清理（.gitignore / .env.example / README 去实名与去矛盾说明 / 未引用图片删除）。
- **M1 缺陷与体验**：金额与日期不异常断行、窄屏图表标签隔点显示、特大字号可横滚容器；登录按字段校验；切换角色重置帮助面板；官网「看看平台能做什么」定位到角色入口区；`index.html` 增加 meta description；演示日期全部按当天推算；学生 AI 学伴聊天区置顶与输入区技能标签；学生首页轮播压低、今日任务上移；家长首页搜索窄屏收成图标；占位按钮按「能做的实现、依赖后端的置灰/隐藏并明示『即将支持』」处理（**该口径已在 5.1 第二轮取代**）；统一文件上传校验（Logo / PPT / 作业图片与 PDF 的类型与大小）。
- **无障碍**：辅助文字对比度提升（≥4.5:1）、ToastHost 容器 `role="region"`、聊天记录区可聚焦键盘滚动、HomeHero 非当前页 `inert`、主要操作触控 ≥44px。
- **M2 接口层与写操作**：`client.ts` 支持 mock / 真实请求切换（`VITE_USE_MOCK` + `VITE_API_BASE_URL`）、超时与取消、401 处理；学生端补齐作业提交/撤回、课堂笔记、社区发帖/收藏/小组、举报、消息、请假、资料修改、解绑、课程详情 `?id=` 等写操作与读接口；学生/教师/家长/管理端写操作在 Mock 模式下持久化到 `mockDb`（浏览器本地存储，刷新可恢复，并明确标注为演示模拟）；所有写接口返回更新后的对象（真实后端约定见 backend/README.md）。
- **M3 AI 配置与入口**：管理后台「系统设置 → AI」补齐服务商、接口地址、模型名、API Key、总开关、每日配额、超时降级；接口地址仅允许 `https://`（本地调试允许 `http://localhost` / `127.0.0.1`）；Key 只显示脱敏与「已配置」，留空不覆盖，清除需单独二次确认，测试连接 loading 防连点；**明文 Key 不写入浏览器存储、不直连模型厂商**（Mock 模式下 Key 仅存内存并在页面标注）；AI 学伴/助手模拟回复显式标注「演示模拟」，未配置时各端提示不报错；`AiAssistantView` 去掉固定问答匹配与写死的「18 次请求」，无数据显示「—」，使用明细改弹窗；`AiTutorView` 未配置提示条、技能回填输入框、拍照与语音置灰（**管理端 AI 服务配置表单已移除、拍照与语音已实现，见 5.1**）；教师端三处 AI 按钮统一请求方法与降级提示。
- **M4 工程质量**：新增 Vitest 单元测试与无头 Chromium 端到端/响应式/axe/双构建扫描；`main.css` 按模块拆分（以 `web/src/styles/` 实际文件为准）；抽离 `utils/date.ts`、`utils/upload.ts`、`api/mockDb.ts`、`api/auth.ts` 等公共模块；删除 4 张零引用图片；保留离线单文件演示构建并新增正式分块构建。

## 六、已知边界（如实说明）

1. **仅前端**：没有后端实现、数据库、真实模型调用、真实支付、短信或文件存储；`backend/README.md` 只是接口约定。模拟模式（demo / Mock）下通过的验收只代表前端交互、状态与适配层契约，**不能代表真实鉴权、权限、安全或联调已通过**；真实鉴权、权限、AI 配置保存、AI 调用、支付、上传均待后端实现后联调验收。
2. **演示构建含内置演示账号**（上表四组，仅本地演示，账号/密码在打包代码内公开可见）；**正式构建不含**内置账号、演示密码、Mock 注册表、演示数据与故障注入（由 `test:prod-scan` 扫描断言）。正式构建在接入真实后端前无法登录或取数，这是预期状态。
3. **路由守卫仅为前端体验层**：可防止误操作与演示串角色，但不是安全边界；真实权限与数据范围必须由后端按角色与资源归属校验。
4. **演示数据与 AI**：页面数据为内置示例内容（日期按当天推算）；AI 回复为模拟/降级文案并显式标注，不代表真实模型输出；新功能（练习历史、学习工具、备课、评论、附件、排课/考核、家长资料等）保存在 `localStorage` 的 `mpe-local-v1:` 前缀下，业务写操作保存在 `mpe-mock-db-v1:` 前缀下，清除站点数据后丢失；导出为浏览器本机生成的 HTML/CSV 文件，不是学校正式发票或服务端归档；AI Key 仅保存在页面内存（Mock），刷新即失效。
5. **依赖审计**（2026-12-22 实测，registry 使用 `https://registry.npmjs.org`，默认 npmmirror 镜像未实现 audit 接口返回 404）：运行时依赖 `npm audit --omit=dev` 为 **0 vulnerabilities**；完整 `npm audit`（含 devDependencies）为 **11 个（8 moderate + 3 critical）**，全部来自开发/测试链路（vitest → tinypool、vue-tsc 等），不会进入演示或正式运行包。本轮未执行 `npm audit fix --force`（vitest 主版本升级属破坏性变更），安排后续单独升级测试工具链并回归全部测试。以实际 `npm audit` 结果为准。
6. **验证范围**：自动化测试覆盖请求层/认证/路由/会话、单元、端到端、三档视口（1440 / 390 / 390 特大字号）溢出、axe 代表性页面扫描、prod 构建泄漏扫描与 demo 构建一致性；**未覆盖**真机、读屏软件人工走查、完整键盘人工走查、真实后端联调、线上部署与渗透测试。测试结果为自动化扫描口径，不等同于完整无障碍合规认证。
7. **历史文档**：`docs/` 中 2026-12-19 及更早的规格、调研、第二轮改版记录与归档 README 为历史资料，其中个别流程描述（如“工作台可直接 hash 打开”、旧演示账号密码、旧单文件体积/哈希、旧预览地址）已被本轮实现取代，以本 README 与最新交付说明为准；历史文档中的成员实名已替换为岗位角色。
8. 未做线上部署与发布；仓库历史中的外部在线预览地址无法验证，请勿作为交付依据。
9. **第二轮清算后的纯前端边界**：家长绑定验证码由本机生成并校验；缴费/退费只更新本机订单状态，不产生真实扣款或原路退款；作业/课件/附件只在本机校验并记录文件名与时间，不上传服务器；直播为本地模拟（摄像头/屏幕共享仅浏览器本地预览，不推流）；语音输入依赖 Web Speech API（不支持时隐藏按钮）；管理端 AI 服务配置入口已移除，AI 对话与状态适配层保留供模拟回复使用。

## 七、文档索引

- [docs/release/2026-12-22-前端清算与打磨报告.md](docs/release/2026-12-22-前端清算与打磨报告.md)：第二轮全面清算与打磨——目标口径、逐项「原占位 → 处理 → 文件」、文案中性化、视觉与交互打磨、测试与构建证据（含最终验证数字）、剩余边界。
- [docs/release/2026-12-22-整改交付说明.md](docs/release/2026-12-22-整改交付说明.md)：第一轮 M0–M4 整改范围、双构建、模块改动、文件清单、11:45 实测结果与验收清单逐项结论；§十一 为第二轮补充说明。
- [docs/reviews/2026-12-22-清算审阅索引.md](docs/reviews/2026-12-22-清算审阅索引.md)：两轮交付文档、QA 证据与待复核项索引。
- [docs/release/2026-12-22-隐私与公开仓库清理说明.md](docs/release/2026-12-22-隐私与公开仓库清理说明.md)：README/docs 去实名、未用图片删除证明、.gitignore 与 .env.example 说明。
- [docs/api/2026-12-22-ai-media-adapter.md](docs/api/2026-12-22-ai-media-adapter.md)：AI 多模态对话 / 图片生成 / 视频生成底层接口契约（给后端工程师：BFF 端点请求/响应、幂等与超时、Agnes 映射参考、限制与安全边界；前端适配模块 `web/src/api/aiMedia.ts`）。
- `docs/release/qa/`：测试与验收证据目录（单元/端到端/axe/溢出/构建扫描报告与截图，由 tests-qa 产出，pm 复核）。
- [docs/plans/2026-12-22-implementation-plan.md](docs/plans/2026-12-22-implementation-plan.md)：第一轮 M0–M4 实施计划（分工、契约、测试与验收口径；历史记录，未改）。
- [docs/plans/2026-12-22-acceptance-checklist.md](docs/plans/2026-12-22-acceptance-checklist.md)：第一轮验收清单（pm 核验记录；历史记录，未改）。
- [docs/前端实现约定.md](docs/前端实现约定.md)：红线、组件 API、样式类清单、验收口径（已同步本轮拆分与新增工具）。
- [docs/前端实现说明.md](docs/前端实现说明.md)：技术栈、设计语言、V2/V3 演进与本轮整改记录（含历史轮次流水，已标注现状）。
- [docs/配色与语义色映射表.md](docs/配色与语义色映射表.md)：主题、语义色、四档字号与品牌规则。
- [docs/页面功能导览-v3.html](docs/页面功能导览-v3.html) / [docs/页面功能导览.md](docs/页面功能导览.md)：页面功能导览与历史截图总览（截图目录 `docs/page-shots-v3/`、`docs/page-shots/`、`docs/screenshots-v2/`）。
- [docs/马铃薯教育-前端开发规格书.md](docs/马铃薯教育-前端开发规格书.md)：前置分析原始规格（历史文档；屏数以 `web/src/data/screens.ts` 为准）。
- [docs/2026-12-19-第二轮改版记录.md](docs/2026-12-19-第二轮改版记录.md)、[docs/release/2026-12-21-修复交付说明.md](docs/release/2026-12-21-修复交付说明.md)：历史轮次记录（事实保留，部分已被本轮取代）。
- [docs/教育平台市场调研-20261219.md](docs/教育平台市场调研-20261219.md)：历史调研资料。
- [docs/archive/planning-readme-v1.md](docs/archive/planning-readme-v1.md)：首版 README 规划归档（成员实名已替换为岗位）。
- 后端接口约定：[backend/README.md](../backend/README.md)（工作区同级目录，不属于本仓库版本库）。

## 八、团队岗位与分工（不列真实姓名）

项目团队共 11 名成员，按管理组、产品开发组、质量保障组和配置管理组开展工作。为保护成员隐私，公开文档只保留岗位与分工：

| 岗位 | 主要分工 |
| --- | --- |
| 项目经理 | 项目统筹、进度管理、里程碑与评审组织、任务协调 |
| 产品/技术经理（组长） | 产品需求分析、技术管理、产品方案与需求确认 |
| 质量管理经理（组长） | 质量保证、测试用例评审、缺陷跟踪与质量管理 |
| 配置管理经理（组长） | Git 配置管理、分支策略、版本管理、发布与文档维护 |
| 项目助理（兼）/ UI 设计师 | 项目协助、进度与资料协调、四端 UI 及交互设计、设计沟通与开发协作 |
| 系统架构师 / 用户（兼） | 系统总体架构、模块结构、公共组件与架构设计 |
| 前端开发工程师 / 测试工程师（兼） | 前端页面开发、UI 交互实现、前端功能测试与联调配合 |
| 后端开发工程师 / 用户（兼） | 后端业务功能、接口开发与数据处理 |
| 系统运维工程师 / 配置管理员（兼） | 系统运维、部署配合与配置管理 |
| 后端开发工程师（兼）/ 测试工程师 | 后端业务开发、接口联调与测试配合 |
| 测试工程师 | 测试用例执行、功能验证、缺陷记录与质量反馈 |

## 九、产品背景

马铃薯教育是面向区域教育集团与中小学校的 AI 辅助全方位教育平台，以自研 AI 学伴「薯小宝」为统一智能入口，将学业精进、兴趣素养、生涯规划、身心健康四类成长需求整合到同一数据底座，形成「教—学—练—评—育」闭环。平台采用「四端一体」设计模式：学生端专注学习、家长端关注成长、教师端辅助教学、学校管理后台统一管理。

本仓库当前实际交付为其前端实现；原规划中关于远端服务、后端技术选型（Java / Spring Boot / MySQL / Redis 等）和完整 AI 服务接入的描述属于后续规划，本版本未包含后端代码，AI 回复、支付、认证、OCR 等为前端模拟数据或未接入状态。

## 十、开源协议与课程声明

- 本项目采用 MIT License 开源协议，详见 [LICENSE](LICENSE)。
- 《软件项目综合实践》课程设计项目，仅供交流学习。
