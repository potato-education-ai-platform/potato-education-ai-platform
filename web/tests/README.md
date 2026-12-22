# tests/ — 前端自动化测试（tests-qa 维护）

本目录包含单元测试（Vitest）、端到端测试（Playwright-core + Chromium）与正式构建扫描。
所有测试均可在任意 /tmp 副本运行（不要在 /sdcard 运行 npm install）。

## 命令（在 web/ 下）

| 命令 | 说明 |
| --- | --- |
| `npm run test:unit` | Vitest：`tests/unit/**/*.spec.ts`（模拟模式，`__USE_MOCK__=true`）+ `tests/unit/real/**/*.spec.ts`（`vitest.real.config.ts`，`__USE_MOCK__=false`、`__FAULT_INJECTION__=false`） |
| `npm run test:e2e` | 自动执行演示构建（`vite build --mode demo`），本地 HTTP 服务指向 `dist/index.html`，Chromium 无头运行全页面冒烟、M0、M1+M3、axe+键盘模块；已构建可设 `E2E_SKIP_BUILD=1` |
| `npm run test:prod-scan` | 执行正式构建（`vite build --mode production` → `dist-prod`）并扫描凭据/演示数据/故障注入/分块/真实接口路径，报告写 `docs/release/qa/prod-scan.txt` |
| `npm run test:all` | 单元 + 演示构建扫描 + e2e（复用构建）+ prod 扫描；汇总写 `docs/release/qa/run-all.txt` |
| `npm run typecheck` / `npm run build` / `npm run build:prod` | 类型检查 / 演示单文件构建（dist）/ 正式分块构建（dist-prod） |

## 环境变量

- `CHROME_PATH`：Chromium/Chrome 可执行文件（默认优先 `/usr/bin/chromium`，其次常见路径与 `~/.cache/ms-playwright`）。
- `QA_OUT`：证据输出目录（默认写入工作区 `/sdcard/potatoedu/frontend/docs/release/qa`；不存在时退回 `web/../docs/release/qa`）。
- `E2E_MODULES`：只跑指定 e2e 模块（逗号分隔：`smoke,m0,m1-m3,a11y-keyboard`）。
- `E2E_SKIP_BUILD=1`：复用已有 `web/dist`（`E2E_DIST` 可指定其他构建目录）。
- `SCAN_SKIP_BUILD=1` / `PROD_DIST`：prod-scan 复用已有 dist-prod。
- `SKIP_UNIT=1` / `SKIP_E2E=1` / `SKIP_PROD=1`：test:all 跳过对应步骤（调试用，不作为交付结果）。

## 模块

- `tests/unit/`：client（mock/real 两套配置：不缓存、在途合并、幂等键、超时/取消、401、故障注入开关）、localAuth+auth（首次登录、拒绝全部内置初始密码、改密后旧密码失效）、authRedirect、路由守卫、session（mpe-child 清洗、pending 子列表持久化、子列表可空）、aiConfig/mockAi/useAiStatus、useChat 状态机、utils（date/aiKeyMask/mockDb/upload）。
- `tests/e2e/smoke-screens.mjs`：四端首次登录 → 49 个工作台屏 + 登录页 + 官网；三档视口 1440×900 / 390×844 / 390×844+data-font=xl；console/page error、可见标题、`scrollWidth <= innerWidth+1`、金额/日期断行（垂直区间聚类，不误判大号数字+小号单位）。
- `tests/e2e/m0-flows.mjs`：M0-1 管理端禁用/启用三连（UI+mockDb）、连点新增用户只执行一次；M0-2 家长绑定孩子全流程（未获取验证码/非法验证码拒绝、合法绑定进入待确认且不可切换、刷新一致、无效 mpe-child 清洗与空态）；M0-3 首次改密拒绝四个内置初始密码、合法新密码进入、退出后旧密码失败/新密码成功。
- `tests/e2e/m1-m3.mjs`：M1 登录字段级错误、角色切换收起帮助面板、官网按钮滚动到角色入口、meta description、教师首页/作业日期与当天一致；M3 管理端 AI 配置（脱敏、留空不覆盖、清除二次确认、非 https 校验与 localhost 允许、测试连接 loading 防连点、明文 Key 不落存储、刷新后未配置）、关闭总开关、各端 AI 页未配置提示。
- `tests/e2e/a11y-keyboard.mjs`：axe-core 扫描 17 个代表页 × 390/1440（serious+critical 必须 0，摘要写 `axe-summary.txt/json`）；键盘走查（Tab 登录、用户菜单 Esc、AI 输入发送、MessageModal 焦点陷阱/归还、聊天记录可聚焦滚动）。
- `tests/lib/cdp.mjs`：旧版零依赖 CDP 底座，`CHROME` 已改为跨平台（`CHROME_PATH` → 各平台常见路径 → Playwright 缓存）。
- `tests/e2e/lib/harness.mjs`：E2E 共用（Chromium 定位、静态服务、隔离上下文、登录助手、布局/断行检查、axe 注入、截图与证据写入）。

## 证据输出（docs/release/qa/）

`unit`（若单独保存）、`e2e-smoke.json`、`e2e-summary.{txt,json}`、`e2e-m0.json`、`e2e-m1-m3.json`、`e2e-a11y-keyboard.json`、`axe-summary.{txt,json}`、`prod-scan.{txt,json}`、`run-all.{txt,json}`、`screenshots/`。

> 注：模拟模式下的通过只代表前端交互与体验层验收，权限与安全需真实联调另行验收。
