# 马铃薯教育前端整改 · 实施计划（2026-12-22）

> 项目经理：pm。方案依据：附件《马铃薯教育前端修复改进方案 v2.0 (export).md》。本计划是唯一分工与验收口径来源。

## 1. 目标与验收口径

- 范围：用户已确认的全部前端 M0 / M1 / M2 / M3 / M4；M0-1/2/3/4、M1-1~8、5.2 三项体验优化、5.3 无障碍、5.4 占位按钮、M2 接口层与学生端写操作及模拟写持久化、M3 AI 配置表单与各端 AI 入口、M4 测试/拆样式/清理。
- 不做：真实后端实现、真实模型调用、真实支付/短信/文件上传。凡模拟能力必须显式标注「前端模拟 / 演示模式」，不得伪造为已完成。真实后端接口约定写入 /sdcard/potatoedu/backend/README.md。
- 验收硬指标（方案第九节逐条）：
  1. npx vue-tsc --noEmit 与 npm run build（离线演示）通过；npm run build:prod（正式分块）通过；测试全部通过。
  2. M0-1：apiPost 默认不永久缓存；同键在途写请求合并；每次用户操作生成新 Idempotency-Key，仅重试复用；禁用/启用/禁用 3 次处理函数执行 3 次；连点提交只执行 1 次。自动化测试覆盖。
  3. M0-2：待确认孩子独立显示且确认前不可切换；未知编号显示空态不回退到 c1；children 响应式；启动校验并清理无效 mpe-child；演示验证码显式标注（未获取/格式错仍拒绝）；刷新后顶栏与接口参数一致。
  4. M0-3：首次改密拒绝任何内置初始密码（含 admin >=6 位后的初始密码）；字段级提示、不保存；改密后原初始密码失效。
  5. M0-4：公开仓库清理（.gitignore、.env.example、README 隐私与矛盾说明、docs/web 引用核对、演示账号隔离）。
  6. M1-1~8 全部完成；5.2 三项体验优化完成；5.3 对比度 >= 4.5:1、ToastHost role=region、聊天区可键盘滚动、HomeHero 非当前页 inert、主要操作触控 44px；5.4 占位按钮按方案处理（能做的补齐，依赖后端的隐藏或置灰并明示「即将支持」，禁止只弹提示假成功）；统一文件上传校验。
  7. M3：Key 脱敏、留空不覆盖、清除单独确认、https 校验（localhost 例外）、测试连接加载态防连点、明文 Key 不写浏览器存储、浏览器不直连模型厂商；mock 仅在 mock 适配层模拟并显式标注；各端 AI 未配置不报错并给出提示；AiAssistantView 去固定问答与写死次数；AiTutorView 未配置提示条、技能回填输入框、拍照语音置灰；教师端三处 AI 按钮统一请求方法并保留降级提示。
  8. 双构建：npm run build = 离线单文件演示版（含明确标注的本地演示账号）；npm run build:prod = 正式构建（分块、无内置账号/演示密码/明文 Key/故障注入，默认 VITE_USE_MOCK=false 走真实 API）。测试必须扫描 dist-prod 断言无泄漏。
  9. 1440px / 390px / 特大字号无横向溢出，金额与日期不异常断行；axe 无 serious/critical；核心流程可键盘完成；未登录访问四端首页跳登录，改 hash 不能跨角色。
  10. 最终交付物落在 /sdcard/potatoedu/frontend（源码、web/dist/index.html、根 index.html、web/dist-prod/、docs/plans、docs/release）与 /sdcard/potatoedu/backend/README.md；禁止在 /sdcard 建 node_modules。

## 2. 环境与构建约定（所有 worker 必读）

- 机器：Linux aarch64（Android proot Ubuntu 24.04），Node v24.22.3，npm 11.19.1，8 核约 4.8GB 可用内存；/sdcard 为 FUSE（noexec、不支持软链），因此：
  - 源码唯一真相在 /sdcard/potatoedu/frontend；/sdcard 里绝不运行 npm install / npm ci，不创建 node_modules 或软链。
  - 主验证副本由 pm 维护：/tmp/potatoedu-main/web（已 npm ci）。
  - 各 worker 自建 /tmp/potatoedu-<name>/web：用 tar 从工作区拷贝源码（排除 node_modules、dist），再软链共享依赖：ln -s /tmp/potatoedu-main/web/node_modules node_modules。不要直接改 /tmp/potatoedu-main；不要 rsync（未安装）。
  - 验证：cd /tmp/potatoedu-<name>/web && npx vue-tsc --noEmit && npx vite build --mode demo。构建产物只留在 /tmp，不要写回工作区（最终由 pm 统一构建同步）。
  - 浏览器：/usr/bin/chromium（131，headless 可用），支持 --no-sandbox；~/.cache/ms-playwright 有 chromium-1148。无 rsync，有 tar/cp/git/node/npm。
  - 依赖新增（仅 tests-qa 改 package.json/package-lock.json）：在 /tmp 执行 npm install --save-dev 后把 package.json / package-lock.json 拷回工作区；并立刻通知 pm 同步主副本依赖。
  - /tmp 是每个 worker 私有的；worker 之间不共享 /tmp 副本。
- 禁止第三方 UI 组件库；禁止外链资源；颜色用设计令牌（var(--color-*)）；遵守 docs/前端实现约定.md（四档字号、间距 8 倍数、.num、中文文案、手机优先、动效约束）。
- 所有写操作 UI 必须：提交处理函数同步置 submitting=true，按钮 :disabled + loading 文案；依赖 apiPost 的在途合并作为第二道保险。
- 所有中文文案、注释与汇报精炼；不要用占位符敷衍；移除「写死日期 / 旧演示伪造数据」：日期按当天推算。
- git：worker 不提交、不建分支、不改 .git；pm 负责最终 diff 审阅与交付。

## 3. 架构决策

### 3.1 双构建与环境变量

- npm run build（= build:demo）= vite build --mode demo：vite-plugin-singlefile 单文件，outDir dist，base ./；__DEMO_MODE__=true、__USE_MOCK__=true、__FAULT_INJECTION__=true（仅演示构建可含故障注入）、__BUILD_KIND__=demo。pm 同步到 web/dist/index.html 与仓库根 index.html（离线演示交付）。
- npm run build:prod = vite build --mode production：分块构建（不使用 singlefile；cssCodeSplit true；图片资源独立文件），outDir dist-prod，base ./；__DEMO_MODE__=false、__USE_MOCK__=false、__FAULT_INJECTION__=false（配置层硬编码，忽略环境变量）、__BUILD_KIND__=prod、__API_BASE_URL__ 取 VITE_API_BASE_URL（默认 /api）。正式构建不得包含演示账号模块、mock 注册表、演示数据模块、故障注入；不内联演示凭据。
- dev（vite，mode development）：默认 demo=true、useMock=true、faultInjection=true，可用环境变量关闭；用于本地联调。
- vite.config.ts 用 loadEnv 解析并通过 define 注入编译期常量（src/env.d.ts 声明）：__DEMO_MODE__、__USE_MOCK__、__FAULT_INJECTION__、__BUILD_KIND__、__API_BASE_URL__。严格布尔字面量便于 Rollup 消除死分支。
- 环境变量（写进 .env.example，.env* 被 .gitignore 忽略但保留 !.env.example）：
  - VITE_API_BASE_URL：真实 API 基础地址（含 /v1 前缀前的根，如 https://api.example.com 或 /api）；demo 忽略。
  - VITE_USE_MOCK：仅 dev 模式可覆盖（true/false）；demo 恒 true；prod 恒 false。
  - VITE_DEMO_MODE：仅 dev 模式可覆盖；demo 恒 true；prod 恒 false。
  - VITE_ENABLE_FAULT_INJECTION：仅 dev 模式可覆盖；demo 恒 true；prod 恒 false。
- 演示账号隔离：新增 src/utils/demoAccounts.ts（仅在演示/开发构建被打包），含四端演示账号（admin 初始密码提升到 >=6 位，例如 admin12345）与统一演示标注文案；localAuth.ts 依赖 demoAccounts；auth.ts 用动态 import（__DEMO_MODE__ 分支）加载 demo 实现，prod 构建运行时不会加载该 chunk，且 Rollup 因死分支不生成该 chunk。LoginView/AccountSetupView 的演示账号预填与提示用 v-if="demoMode"（const demoMode = __DEMO_MODE__）。正式构建账号输入框为空、无演示账号提示、无演示密码字符串。

### 3.2 鉴权边界（M0-2 / M0-3 / M2）

- 身份真相源仍是 session.authedRole，仅认证成功（demo 本地校验 / prod /v1/auth/login 或 /v1/auth/me）后写入；路由守卫保持「未登录去 /login?role=…&redirect=…；跨角色回自己首页；/login 已登录回自己首页；/account-setup 仅合法 first/from 标记可进」。
- 新增 src/api/auth.ts 作为统一认证适配器（core-auth）：
  export interface AuthProvider { isDemo: boolean; login(role, account, password): Promise<AuthLoginResult>; changePassword(role, payload): Promise<AuthOpResult>; updateAccount(role, payload): Promise<AuthOpResult>; fetchProfile(role): Promise<{ name: string } | null>; logout(): Promise<void> }
  AuthLoginResult = { status: "ok" | "first-login" | "bad" | "missing"; name?: string; message?: string }
  AuthOpResult = { ok: boolean; message?: string; field?: "account" | "name" | "password" | "confirm" }
- Demo 适配器包装 localAuth：首次用内置初始密码登录返回 first-login → 跳 /account-setup?role=…&first=1；保存新密码后进入工作台，原初始密码失效。validatePasswordRules 拒绝与任何内置初始密码相同的新密码（四个初始密码集合，含 admin 新初始密码），返回字段错误（password 字段）。AccountSetupView 字段级提示（错误显示在对应字段下方，aria-invalid + aria-describedby），不调用保存。修改密码（from=account）同样拒绝内置初始密码。
- 正式适配器（真实接口，前端仅适配说明，不伪造联调）：POST /v1/auth/login（role/account/password，credentials include）→ { role, name, mustChangePassword? }；GET /v1/auth/me → { role, name }；POST /v1/auth/logout；POST /v1/auth/first-password；POST /v1/auth/account。凭证优先 HttpOnly Cookie；前端不落 token 到 localStorage。401 → 清登录态并跳 /login?expired=1（LoginView 显示「登录已过期，请重新登录」）。
- 启动引导：main.ts 先执行 bootstrapAuth()：demo 模式下 session 从 sessionStorage 恢复（保持现行为）并校验 mpe-child；prod 模式先请求 /v1/auth/me，成功则 session.hydrateAuth(role, name)，401/无会话则清空。守卫在前端体验层生效；真实权限由后端兜底（写入 backend/README.md）。
- 登出：src/api/auth.ts 导出 appLogout()（await provider.logout() 后 session.logout()），UserMenu 使用它；demo 行为等价于原 session.logout()。
- 会话存储 key 保持 mpe-authed-role / mpe-pending-setup-role（sessionStorage）与 mpe-display-names-v1（localStorage）；M2 起正式模式不以这些键作为鉴权依据。

### 3.3 M0-2 绑定孩子（session + parent 数据 + 顶栏 + ChildView）

- session store（core-auth）：children 改为 ref<ChildProfile[]>（已确认孩子，初始为 c1/c2，后续可扩展持久化），childId 启动时仅接受 children 中存在的 id；否则清空并 localStorage.removeItem("mpe-child")，绝不默认回退到 c1（由 UI 选择或提示）。child = computed(() => children.value.find(c => c.id === childId.value) || null)。childId 初始为 "" 若本地无有效值 → 需要产品决策：demo 初始体验默认选第一个已确认孩子，但写入 localStorage（可验证）；无效 mpe-child 启动时必须清理；未知 childId 在任何 API 调用中都不回退。明确规则：启动时若 mpe-child 缺失 → childId=children[0]?.id ?? ""；若 mpe-child 存在但无效 → 移除该键并置 ""（不自动回退，UI 显示空态并可手动选择）；若存在且有效 → 使用。
- pendingChildren = ref<PendingChild[]>([])（ChildProfile & { status: "pending"; source?: "bind"; createdAt?: string }），localStorage key mpe-pending-children-v1；启动时读取并校验（只接受 status=pending 且字段完整）。addPendingChild(c)：校验 id 不重复、不覆盖 confirmed；push + 持久化；绝不调用 setChild、绝不切换当前孩子。removePendingChild(id) 可选。
- setChild(id)：仅当 id 在 confirmed children 中才生效并写 mpe-child；否则忽略并返回 false。
- 对外暴露：children（confirmed）、pendingChildren、childId、child（可空）、addPendingChild、removePendingChild、setChild、setKlass 等；移除旧 addChild 语义（可保留兼容别名但必须走 addPendingChild 且不切换）。TopBar（shell-styles）与 ChildView（parent-views）使用 pendingChildren 单独分组显示「待学校确认」且按钮 disabled/不可切换。
- 接口参数：所有 /v1/parent/* 读接口必须带当前确认孩子的 childId（来自 session.childId）；未确认孩子不进入 childId。
- data/parent.ts + registry.parent.ts（parent-views，M0-2 业务部分）：childOf(params) 只接受 parentChildren 中已确认 id，否则返回 ""（不再回退 c1）；每个 parentView 读函数在 childId 无效/为空时返回带 empty: true、reason: "child-not-found"、childId: "" 的明确空态负载（保持原字段为空数组/空值结构），不得返回任何孩子数据；家长端各视图识别 data.empty 渲染 EmptyState（去绑定/选择孩子），无控制台式报错。
- 绑定流程：ChildView 表单先点「获取验证码」→ POST /v1/parent/children/code {studentNo} → 演示返回 { demo: true, ttl: 300, hint: "演示校验：输入任意 6 位数字验证码即可" }，UI 在按钮旁/字段下明示演示标注并启动倒计时（可重发）；未获取验证码时提交 → 拒绝并提示「请先获取验证码」；验证码非 6 位数字 → 字段级提示；学号格式校验（8 位数字，与现有学号一致）且不能是已确认/待确认孩子；成功后 bind API 返回 pending 负载 → session.addPendingChild，页面出现「待学校确认」分组条目（不可切换），当前孩子不变、顶栏不变。演示模式可明确标注「演示校验，由前端模拟；真实环境由后端核验验证码与学校确认」。
- 家长端所有读请求（registry.parent.ts 与各视图）在 session.child 为空时不发无效 childId 或带 childId:"" 得到空态；顶栏与接口参数刷新后一致。

### 3.4 M0-1 / M2 请求层（core-auth）

- src/api/client.ts 导出（保持向后兼容）：ERR、ApiException、friendly、setFault、getFault、register、hasRoute、apiGet、apiPost、newIdempotencyKey、resetClientForTests、onUnauthorized、getClientMode。
- 语义：apiPost(path, body, keyOrOptions?)。options = { idempotencyKey?: string; timeoutMs?: number; signal?: AbortSignal }。
  - 不再永久缓存任何写请求。在途表 inflight: Map<string, Promise<ApiResponse<any>>>：key = 调用方 idempotencyKey 或 "auto:" + path + ":" + stableStringify(body)；相同 key 的并发请求返回同一 Promise（连点只执行一次）；finally 中删除该 key（请求完成后不再复用结果）。
  - Idempotency-Key：每次用户操作由调用方生成 newIdempotencyKey()（crypto.randomUUID 优先，回退时间戳+随机数）；仅重试时复用同一个 key（重试由调用方带同一 key 调 apiPost 或使用 apiPostRetry 辅助）。不按键缓存响应。
  - mock 模式：保留 160~300ms 模拟延迟（window.__MPE_FAST__ === true 时 0），调用 resolver；fault 仅在 __FAULT_INJECTION__ 为真时生效（setFault 在 prod 被编译为 no-op）。
  - 真实模式（http.ts）：fetch(__API_BASE_URL__ + path)，credentials: "include"，JSON，POST 带 Idempotency-Key 头；默认超时 15s（AbortController），超时 → ApiException(TIMEOUT, MPE-05-002)；外部 signal 取消 → CANCELED (MPE-05-003)；HTTP 401 → 调用 onUnauthorized 回调并抛 UNAUTHORIZED (MPE-02-002)；解析 { code, message, traceId } 错误体；网络错误 → DEPENDENCY (MPE-04-001)**注意保留既有错误码含义，原有 FRIENDLY 映射保留并补充新增码**。真实模式禁止导入 resolver/registry/mockDb/demo 数据（动态 import 仅在 __USE_MOCK__ 分支）。
  - GET 不缓存；可合并在途相同 GET（path+params）但不保留结果。
- src/api/mockDb.ts（demo/mock 层专用，prod 不打包）：以 "mpe-mock-db-v1:" 为前缀的 localStorage JSON 存储，带内存回退；mockDbGet(key, fallback)、mockDbSet(key, value)、mockDbRemove(key)、resetMockDb()。严禁写入 AI Key 明文。mock 写操作（学生作业提交/撤回、课堂笔记草稿、社区发帖/收藏/小组、举报、消息、请假、资料修改/解绑、课程详情；家长绑定/请假/消息/设置/缴费；管理端设置、AI 配置的非敏感字段、其他占位无关）持久化到 mockDb，刷新后可恢复。各端 registry 自行读写自己的 key（按模块命名：student.* / parent.* / admin.* / ai.*），不跨模块改同一 key。
- 兼容：原 registry.*.ts 使用 register(path, fn) 与 apiGet/apiPost 的调用不变；新增写接口由各模块 owner 注册到各自 registry 文件；AI 接口由 ai-services 注册到 registry.ai.ts，由 core-auth 在 registry.ts 的 setupApi 中调用。
- M2 学生端写接口清单（student-views 负责注册与 UI）：/v1/student/homework/submit、/v1/student/homework/withdraw、/v1/student/classroom/notes、/v1/student/community/posts、/v1/student/community/save、/v1/student/community/groups/join、/v1/student/community/reports、/v1/student/messages/send、/v1/student/leave、/v1/student/profile（POST 修改）、/v1/student/unbind、/v1/student/course-detail（GET 带 id）。真实接口约定同步写入 backend/README.md（docs-release 汇总）。

### 3.5 M3 AI 配置与入口（ai-services + admin-views + 各端）

- ai-services 新增 src/api/aiConfig.ts（接口适配层，mock/real 分流由 client 完成）与 src/api/registry.ai.ts（仅 mock 载入）：
  - fetchAiConfig(): Promise<AiConfigMasked>，AiConfigMasked = { provider, baseUrl, model, keyConfigured, keyMasked, enabled, dailyQuota, timeoutFallback, timeoutMs }；不返回明文。
  - saveAiConfig(patch): apiKey 仅在非空时提交；留空不覆盖；返回最新脱敏配置与 simulated 标志。
  - clearAiKey(): 需 UI 单独二次确认后调用。
  - testAiConnection(patch?): mock 适配层延迟 600~900ms 后返回 { ok: true, simulated: true, message: "模拟测试通过（未连接真实模型服务商）" }；先校验 baseUrl（必须是 https://，或 http://localhost[:port] / http://127.0.0.1[:port]）。真实模式 POST /v1/admin/ai/test。
  - fetchAiStatus(role): { configured, enabled, remaining?, dailyQuota?, simulated }；AI 入口据此显示未配置提示条；未配置/被禁用时不抛出错误 toast，send 返回状态并提示。
  - aiChat(role, { text, skill?, history? }): mock 走 mockAi 生成与角色相关的演示回复并返回 { simulated: true, reply }，全部显式标注模拟；真实模式 POST /v1/ai/chat，不直连模型厂商。
- Mock 存储规则：provider/baseUrl/model/enabled/dailyQuota/timeoutFallback/timeoutMs 可存 mockDb("ai.config")；API Key 仅保存在模块内存变量（不写 localStorage/sessionStorage/IndexedDB/日志/URL），刷新后 keyConfigured=false（页面明确标注演示模式密钥仅本页内存有效）；keyMasked 只在有 key 时生成（如 "••••••••" + 后 4 位）。真实模式 Key 只提交给后端，读取仅返回脱敏值。
- 真实接口约定：GET /v1/admin/ai/config；POST /v1/admin/ai/config（body 中 apiKey 可缺省=不修改）；POST /v1/admin/ai/key/clear；POST /v1/admin/ai/test；GET /v1/ai/status?role=…；POST /v1/ai/chat。均由 ai-services 在适配层调用，写进 backend/README.md。
- SettingsView AI 标签页（admin-views）：字段包括服务商（select/input：OpenAI 兼容 / 自定义等）、接口地址（校验 https 或 localhost）、模型名、API Key（password 输入；已配置显示脱敏文本与「已配置」；留空不覆盖；清除 Key 按钮单独 ConfirmDialog 二次确认）、总开关、每日配额、超时降级；保存按钮 loading + 防连点；测试连接按钮 loading + 防连点（testing 时禁用），结果用 AlertBar/字段提示；mock 模式顶部固定显示「演示模拟模式」AlertBar；页面不出现明文 Key。加载骨架、错误重试、保存成功 toast（模拟时注明仅演示）。
- useChat 重构（ai-services）：支持新签名 useChat({ role, initial, replies?, logRef }) → { messages, typing, error, status, simulated, send(text, extra?), retryLast(), cancel(), scroll }；mock 分支延迟回复并置 simulated=true（UI 显示「演示模拟回复」小标签，不伪装真实模型）；真实分支处理 加载中 / 超时 / 超配额（MPE-03 专用状态）/ 未配置（status=not-configured）/ 取消；鉴权走现有 cookie。兼容旧调用统一由各端 owner 迁移。
- AiAssistantView（admin-views，教师/家长/管理端共用路由）：去掉固定问答匹配与写死 18 次请求；使用明细做成弹窗；无数据显示「—」；按角色展示 AI 状态（未配置提示条）；回复区标注模拟。
- AiTutorView（student-views）：未配置提示条（来自 fetchAiStatus("student")），技能按钮把提示语填入输入框（不自动发送），拍照与语音置灰并标注「即将支持」，历史收进抽屉（移动端），聊天区置顶，技能横向标签在输入框上方；输入框、发送按钮可键盘操作。
- 教师端三处 AI 按钮（teacher-views）：统一走 aiChat/useChat 同一请求方法与相同的未配置/超时降级提示；保留降级提示文案。
- 家长端/管理端 AI 入口按各自视图用 useChat；未配置时提示不报错。

### 3.6 文件所有权矩阵（互斥；改动仅限自己名下）

| Owner | 文件/目录 |
| --- | --- |
| pm | docs/plans/**；web/dist/**、web/dist-prod/**、根 index.html（最终同步）；/tmp/potatoedu-main；最终集成修补由 pm 协调后执行 |
| core-auth | web/vite.config.ts、web/tsconfig.json、web/src/env.d.ts、web/src/main.ts、web/src/App.vue、web/src/router/**、web/src/api/client.ts、web/src/api/http.ts（新）、web/src/api/auth.ts（新）、web/src/api/mockDb.ts（新）、web/src/api/registry.ts、web/src/stores/session.ts、web/src/stores/ui.ts、web/src/stores/index.ts、web/src/data/accounts.ts、web/src/utils/localAuth.ts、web/src/utils/demoAccounts.ts（新）、web/src/utils/authRedirect.ts、web/src/utils/date.ts（新）、web/src/views/common/LoginView.vue、web/src/views/common/AccountSetupView.vue |
| shell-styles | web/index.html、web/src/styles/**（含 main.css 拆分与 login.css）、web/src/components/shell/**、web/src/components/common/**、web/src/components/charts/**、web/src/components/art/**、web/src/views/common/SiteHomeView.vue、web/src/views/common/PlaceholderView.vue、web/src/composables/useUpcoming.ts（新）、web/src/utils/upload.ts（新）、web/src/composables/useTheme.ts |
| student-views | web/src/views/student/**、web/src/data/student.ts、web/src/data/extra.ts、web/src/api/registry.student.ts |
| teacher-views | web/src/views/teacher/**、web/src/data/teacher.ts、web/src/api/registry.teacher.ts |
| parent-views | web/src/views/parent/**、web/src/data/parent.ts、web/src/api/registry.parent.ts |
| admin-views | web/src/views/admin/**、web/src/data/admin.ts、web/src/api/registry.admin.ts、web/src/views/common/AiAssistantView.vue |
| ai-services | web/src/api/aiConfig.ts（新）、web/src/api/registry.ai.ts（新）、web/src/api/mockAi.ts（新）、web/src/composables/useChat.ts、web/src/composables/useAiStatus.ts（新）、web/src/utils/aiKeyMask.ts（新）、web/src/data/ai.ts |
| tests-qa | web/package.json、web/package-lock.json、web/vitest.config.ts（新）、web/tests/**、web/playwright.config.*（新，如用）、web/tests/README.md |
| docs-release | README.md、.gitignore（新）、.env.example（新）、/sdcard/potatoedu/backend/README.md、docs/release/**、docs/前端实现约定.md、docs/前端实现说明.md、web/src/assets/{ai-cat.png,ai-room.png,ai-insight-hero.jpg,ai-tutor-avatar.jpg}（grep 确认零引用后删除） |
| visual-polish（后期 wave） | docs/release/visual-audit/**（只写审查报告与截图；修复由各 owner 或 pm 执行） |

共享文件变更规则：不在上表或不在自己名下的文件一律不改；需要别人改时 send_message 给 pm（附文件、行号、原因、期望），由 pm 路由。每个文件只有唯一 owner；发现别人文件有 bug 汇报给 pm。

### 3.7 共享契约速查（供所有 worker 引用）

- nuxt 无关；Vue 3 <script setup lang="ts">，组件 defineOptions({ name: "域-功能-组件" })。
- core-auth 新导出（基础层优先落地，落地后 pm 通知）：
  - client.ts：newIdempotencyKey(prefix?)、apiPost 第三参支持 string | { idempotencyKey?, timeoutMs?, signal? }、resetClientForTests()、onUnauthorized(fn)。
  - mockDb.ts：mockDbGet / mockDbSet / mockDbRemove / resetMockDb。
  - auth.ts：authProvider、appLogout()、bootstrapAuth()。
  - session：children(Ref)、pendingChildren(Ref)、child(ComputedRef<ChildProfile|null>)、setChild(id): boolean、addPendingChild(c)、removePendingChild(id)、hydrateAuth(role, name?)。
  - utils/date.ts：addDays(base, n)、isoDate(d?)、cnDate(d?)、todayOffset(n)、cnWeekday(d?)。
- shell-styles 新导出：utils/upload.ts → validateUpload(file: File, kind: "logo" | "ppt" | "homework" | "image" | "pdf"): string | null（返回中文错误，合法返回 null；logo: png/jpg/webp ≤2MB；ppt: ppt/pptx/pdf ≤20MB；homework: jpg/png/webp ≤5MB 或 pdf ≤10MB；image: jpg/png/webp ≤5MB；pdf: pdf ≤10MB）；components/common/UpcomingBadge.vue（可选，展示「即将支持」）。
- ai-services 新导出：aiConfig 接口（fetchAiConfig/saveAiConfig/clearAiKey/testAiConnection/validateAiBaseUrl/fetchAiStatus/aiChat）、useChat(options)、useAiStatus(role)。
- tests-qa：package.json scripts 约定：typecheck、build、build:prod、test（vitest run）、test:unit、test:e2e、test:prod-scan、test:all；e2e 需要先有构建产物时脚本自行构建（在 /tmp 副本中）。

## 4. Worker 分工与依赖顺序

Wave 1（并行启动，9 人）：
1. core-auth（P0 关键路径）：先落 client.ts/http.ts/mockDb.ts/auth.ts/session.ts/date.ts/main.ts/registry.ts 基础（尽快消息 PM），再完成 LoginView/AccountSetupView/router 守卫/M0-1/M0-2(store)/M0-3/M1-4/M1-5/M2 请求层/双构建配置。
2. shell-styles：main.css 拆分与全局样式/无障碍/对比度/触控/金额日期不换行；index.html meta description；ToastHost/Sidebar/GlobalSearch/HomeHero/TopBar/UserMenu 等壳层、5.4 公共部分、utils/upload.ts、useUpcoming、图表日期标签 M1-3、tabs 滚动 M1-2、HomeHero inert、TopBar 待确认孩子显示。
3. student-views：学生 17 屏 M0-1 连点防抖、M1-8 日期、5.2 首页与 AI 学伴、5.4 占位按钮、M2 学生写操作 + mock 持久化、M3 学生 AI 入口、聊天区键盘滚动、上传校验。
4. teacher-views：教师 11 屏、5.4 占位按钮、M1-8 日期、M3 教师端 AI 按钮与降级提示统一、无障碍/移动端缺陷。
5. parent-views：家长 12 屏、M0-2 数据/接口/ChildView/空态、5.2 家长首页搜索收图标、5.4 占位按钮、M1-8 日期、家长写操作 mock 持久化、AI 入口。
6. admin-views：管理 9 屏、SettingsView AI 配置表单（M3 全部 UI 要求）、5.4 占位按钮、AiAssistantView M3 改造、课程详情按 ?id=、移动端/无障碍。
7. ai-services：aiConfig/mockAi/registry.ai/useChat/useAiStatus/aiKeyMask/data/ai.ts，M3 服务层与模拟适配层；向 PM 提供接口契约（已在本计划）。
8. tests-qa：测试基础设施（vitest/playwright-core/axe-core 等依赖）、单元测试与 e2e 全套、prod 构建扫描脚本、修复 cdp.mjs CHROME 跨平台；随各模块落地增量补齐用例并反馈缺陷给 PM。
9. docs-release：README 重写/修订（隐私姓名移除、去掉矛盾说明、演示 vs 正式双构建说明、测试命令、边界声明）、.gitignore、.env.example、backend/README.md（接口约定汇总）、docs/release/2026-12-22-整改交付说明.md（最后汇总测试证据）、源码引用核对与未用图片清理（先 grep 证明零引用）。

Wave 2（集成验证）：pm 将各 worker 改动同步到 /tmp/potatoedu-main，跑 typecheck、demo/prod 双构建、全部单测/e2e/axe/溢出/prod 扫描；修复集成问题（路由给对应 owner 或 pm 直接小修并记录）。
Wave 3（late）：visual-polish 做 1440/390/特大字号跨端视觉走查与截图、精致度/间距/状态/空态/错误态/响应式问题单，返回 PM 分派修复后复核。

## 5. 测试策略（tests-qa 负责，pm 验收）

- 单元（Vitest + happy-dom/jsdom，tests/unit）：
  - client：POST 默认不缓存（连续 3 次相同写请求 resolver 执行 3 次）；在途同键合并且执行 1 次；不同操作新 key 各执行一次；重试同 key 复用；GET 不缓存；401 触发 onUnauthorized；超时/取消；mock 模式 setFault 仅 fault-injection 开启生效。
  - localAuth/auth：首次登录 first-login；新密码等于任一内置初始密码（含 admin）被拒绝且不写入；改密成功后原初始密码验证失败；新密码可登录；账号/名称/密码校验消息。
  - authRedirect：外链、//、编码穿越、跨角色、合法路径白名单。
  - router guard：四端首页未登录 → /login；角色不符 → 自己首页；/login 已登录回首页；/account-setup 非法进入阻断；/login?expired=1 提示。
  - session（M0-2）：无效 mpe-child 启动清理；child 不回退 c1/可为空；pendingChildren 持久化、添加后不切换、setChild(pendingId) 无效；children 响应式。
  - aiConfig：validateAiBaseUrl（https 通过、http 外网拒绝、http://localhost 与 127.0.0.1 通过）；遮罩函数不泄漏明文；mock save 留空不覆盖；clear 后脱敏状态；明文 Key 不进入 localStorage/sessionStorage（遍历所有存储值断言）；testAiConnection 在途合并/防连点；未配置状态 fetchAiStatus 不抛错。
- 端到端（Playwright 或 CDP，tests/e2e；Chromium 可执行文件路径可用 CHROME_PATH 覆盖，默认 /usr/bin/chromium，加 --no-sandbox）：
  - 全页面冒烟：四端首次登录（适配演示账号与新 admin 初始密码）→ 遍历 SCREENS 50 屏 + 官网 + 账号设置，无 console error / pageerror；1440x900、390x844、390x844+data-font=xl 三档 document.scrollWidth <= innerWidth + 1（核心页与全部页），金额/日期元素检查不拆行（stat-value、表格日期白空格）。
  - M0-1 界面：管理端或任一写操作连点两次只触发一次（网络/resolver 计数或 mockDb 记录）；同一按钮状态切换 3 次（禁用/启用/禁用）成功 3 次。
  - M0-2 界面：家长绑定孩子流程（未获取验证码提交被拒；非法验证码；获取后提交待确认显示、不可切换、当前孩子不变；刷新后顶栏与数据一致；手动写入无效 mpe-child 后刷新清理且显示空态/不显示马小薯数据）。
  - M0-3 界面：首次登录设置新密码=初始密码被拒绝并显示字段级错误且仍停留在设置页；改为合法新密码进入工作台；退出后旧初始密码登录失败、新密码成功。
  - M1：登录只缺密码时仅密码字段 aria-invalid；切换角色帮助面板收起；官网「看看平台能做什么」滚动到角色入口区；description meta 存在；演示日期与当天一致（无写死的过期日期）。
  - M3：管理端 AI 配置：脱敏 Key 显示、留空保存不覆盖、非 https 地址校验（localhost 允许）、清除 Key 二次确认、测试连接 loading 防连点、刷新后明文不在任何存储；清空/关闭 Key 后各端 AI 页显示未配置提示且无报错。
  - 无障碍：axe-core 注入后扫描登录页、官网、四端首页、AI 学伴、设置页等（至少 12 个代表页，390 与 1440），serious/critical 为 0；键盘走查：Tab 可达登录表单与提交、进入工作台、打开用户菜单 Esc 关闭、AI 输入发送、Modal 焦点陷阱与归还、聊天记录可聚焦滚动。
  - prod 扫描（test:prod-scan）：npm run build:prod 后扫描 dist-prod/**：不含 STU12345 / TEA12345 / PAR12345 / admin12345（及实际演示密码）/ 12345678 / "本地演示账号" / setFault 故障注入字符串（如 "__MPE_FAULT__"/"故障注入"/"setFault" 实现）/ 任何 AI Key 明文示例；不含 mock registry/学生演示数据特征；存在多个 JS chunk（非单文件）；引用 /v1/auth/login 等真实接口。
  - demo 构建扫描：根 index.html 与 web/dist/index.html 一致；包含演示标注与演示账号；不含真实密钥。
- 回归门槛：每次集成 pm 在 /tmp/potatoedu-main 重建并重跑全部测试；测试报告（文本摘要 + 截图目录）写入 docs/release/qa/（tests-qa 生成，pm 复核）。

## 6. 里程碑与时间盒（以任务推进为准）

- T0：计划落盘、9 个 worker 启动、/tmp 主副本就绪（pm）。
- T0+基础层：core-auth 交付基础接口（client/mockDb/auth/session/date/双构建）并通知 pm；pm 同步主副本并广播接口状态；各 worker 在 /tmp 私有副本验证。
- T1：各模块首轮实现完成并自测（typecheck + 局部构建 + 冒烟）；worker 回报完成清单。
- T2：tests-qa 全套测试可运行；pm 集成、双构建、全量测试；缺陷分派修复。
- T3：visual-polish 走查 + 无障碍 + 响应式复核；docs-release 完成 README/backend 约定/交付说明；pm 复核 docs 与最终验收清单。
- T4：pm 最终构建同步 web/dist、根 index.html、web/dist-prod；清理 .tmp；给 lead 完整交付报告。

## 7. 风险与回滚

- 风险 1：多人同时改共享层导致类型/行为漂移。对策：单一 owner、契约先行、pm 广播接口变更、每次集成跑 vue-tsc + 单测。
- 风险 2：内存 4.8GB 并发跑 vue-tsc/e2e 导致 OOM/卡顿。对策：worker 避免长时间重复全量构建；e2e 顺序运行；pm 集成时错峰；必要时减少并发。
- 风险 3：/sdcard FUSE 导致依赖/软链失败。对策：所有依赖只在 /tmp；工作区只落源码/文档/构建产物；若 worker 发现工作区写失败立即报 pm（不要尝试 npm install 到 /sdcard）。
- 风险 4：prod 构建仍打入演示模块（动态 import 未消除、字符串常量保留）。对策：使用编译期布尔常量 define 死分支 + 动态 import；test:prod-scan 强制检查字符串与 chunk 列表；pm 人工审阅 dist-prod。
- 风险 5：测试新增依赖导致共享 node_modules 不一致。对策：tests-qa 改完 package.json/lock 后立即通知 pm 在主副本重跑 npm ci；其他 worker 只读用它。
- 风险 6：正式模式无真实后端，不能做真实联调。对策：适配层 + mock 分支隔离 + 在 README/交付说明明确边界；不以 mock 通过冒充真实联调。
- 回滚：整改开始前基线 git commit 为 3e5a967（main）。每个 owner 改动前记录自己文件清单；如集成失败可对单个文件 git checkout 3e5a967 -- <file> 回退；/tmp/potatoedu-main 可从工作区重新拷贝重建。构建产物同步前先备份当前 web/dist/index.html 与根 index.html 到 /tmp，pm 最终同步前校验 dist 哈希一致。

## 8. 沟通规则

- worker 的问题、阻塞、接口变更、偏差统一 send_message 给 pm；不要直接找 lead 或用户。
- worker 完成时回报（中文、简洁）：完成项、改动文件清单、自测命令与结果（粘贴关键输出行）、未完成/偏差/风险、需要 pm 或他人配合的事项。
- pm 负责向 lead 汇报里程碑、阻塞与最终交付报告；lead 只读审阅。
- 每个 worker 在开工和完成时附上项目树 tree-3e17411588e403f5 与 worker 名；任务树 task id 由 lead 分配后由 pm 转告。

## 9. 关键文件参考（已核对）

- 现状缺陷位置：client.ts:94-104 永久缓存；data/parent.ts:58-61 childOf 回退 c1；stores/session.ts:108-115 普通数组与 children[0] 回退；AccountSetupView.vue submit 未拒绝初始密码；LoginView.vue enter 只给单一 errorMsg 且两输入框同时 aria-invalid；settings AI 页仅模型/配额/降级且只 toast 不落盘；useChat.ts 900ms 定时假回复；AiAssistantView 固定问答与写死 18 次；HomeView.vue 轮播；AiTutorView 布局；main.css .stat-value overflow-wrap:anywhere 与 --color-muted 对比度；ToastHost 无 role；tests/lib/cdp.mjs CHROME 写死 Windows 路径。
- 方案 5.4 占位按钮逐条：ClassroomView.vue:46 全屏、LiveView.vue:131 全屏、LiveView.vue:175 表情面板、EducationView.vue:81 文章详情弹窗、GrowthView.vue:59 AI 评语详情（直接实现）；Sidebar.vue:70 与全局搜索（隐藏/置灰，搜索改称「页面跳转」）；学生：ExploreView.vue:23、ToolsView.vue:16、ProfileView.vue:50、LiveView.vue:116；教师：HomeView.vue:46、LessonsView.vue:110、QuestionBankView.vue:204、CommunityView.vue:52、LiveView.vue:102、MessageView.vue:48；家长：ChildView.vue:78、FeesView.vue:120、MessageView.vue:123、ProfileView.vue:32；管理：ClassView.vue:35、CoursesView.vue:73、DashboardView.vue:63、FinanceView.vue:96、TeachersView.vue:65、UsersView.vue:87、SettingsView.vue:245、SettingsView.vue:302。
- 验证命令基线（已在 /tmp/potatoedu-main 实测）：vue-tsc --noEmit 约 6s 通过；vite build 约 4-5s 通过，产物约 1.52MB / gzip 553KB。
