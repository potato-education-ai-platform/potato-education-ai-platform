# 验收清单（pm 最终核验用）

> 每一项由 pm 在最终集成副本 /tmp/potatoedu-main 与工作区交付物上亲自复核，证据写入 docs/release/2026-12-22-整改交付说明.md 与本文件附录。状态初始为 TODO。

## A. 构建与工程
- [x] A1 npx vue-tsc --noEmit 退出码 0（/tmp 主副本）
- [x] A2 npm run build（demo，单文件）退出码 0；web/dist/index.html 与根 index.html 哈希一致且为最新构建
- [x] A3 npm run build:prod（分块）退出码 0；web/dist-prod 在 workspace；index.html 引用多个外部 js/css
- [x] A4 npm run test / test:unit 全部通过（vitest）
- [x] A5 npm run test:e2e 全部通过（chromium headless；三档 viewport）
- [x] A6 npm run test:prod-scan 通过：dist-prod 不含 STU12345/TEA12345/PAR12345/admin12345/12345678/1234567/演示账号提示/故障注入/mock 注册表/学生演示数据
- [x] A7 测试依赖/脚本写入 package.json/package-lock.json；tests README 命令可复现
- [x] A8 npm audit 说明：3 中危来自 vue-tsc 开发链路，文档记录

## B. M0-1 幂等
- [x] B1 单测：同一写请求连续 3 次（禁用/启用/禁用）resolver 执行 3 次
- [x] B2 单测：并发同键请求只执行 1 次
- [x] B3 单测：每次用户操作新 Idempotency-Key；重试复用同 key；成功后不缓存
- [x] B4 E2E：连点提交按钮只触发 1 次；管理端同一行状态切换 3 次均生效

## C. M0-2 绑定孩子
- [x] C1 未获取验证码提交绑定被拒绝并提示；非法格式被拒绝；演示校验显式标注
- [x] C2 绑定成功后「待学校确认」单列显示、不可切换、不改变当前孩子与顶栏
- [x] C3 刷新后 pending 仍在、当前孩子一致、顶栏与接口 childId 一致
- [x] C4 未知/无效 mpe-child 启动清理；child 不回退 c1、不显示马小薯数据；家长端显示空态
- [x] C5 children/pendingChildren 响应式且持久化；接口未知 childId 返回空态

## D. M0-3 首次改密
- [x] D1 新密码为任一内置初始密码（含 admin12345）时字段级提示、不保存、页面停留
- [x] D2 合法新密码保存进入工作台；原初始密码登录失败、新密码成功
- [x] D3 admin 初始密码 >=6 位；README 与实现一致

## E. M0-4 公开仓库清理
- [x] E1 .gitignore 覆盖 .env*（保留 .env.example）、dist/、node_modules/ 等
- [x] E2 .env.example 未含敏感值
- [x] E3 README 移除真实姓名、矛盾描述与不可验证声明；docs 姓名清理
- [x] E4 未引用图片 4 张仅在 grep 证明零引用后删除；文档同步
- [x] E5 正式构建不含演示账号与演示密码（同 A6）

## F. M1 缺陷与体验
- [x] F1 金额不异常断行（.stat-value 等，390/特大字号）
- [x] F2 财务页/表格/tabs 在特大字号下无横向溢出（可横滚容器）
- [x] F3 营收图横轴日期单行、窄屏隔点显示
- [x] F4 登录按字段校验：仅缺密码时只有密码框 aria-invalid
- [x] F5 切换角色帮助面板收起
- [x] F6 官网「看看平台能做什么」定位到角色入口区
- [x] F7 index.html 有 meta description
- [x] F8 演示日期按当天推算（学生/教师/家长/管理端）

## G. 5.2 体验优化
- [x] G1 学生 AI 学伴手机：聊天区置顶、历史进抽屉、技能横标签在输入框上方且点击回填
- [x] G2 学生首页手机：轮播压低、问候与今日待办上移；大文件拆分组件
- [x] G3 家长首页手机：搜索窄屏收成图标、不挤压切换器

## H. 5.3 无障碍
- [x] H1 辅助文字对比度 >=4.5:1（重扫对比度问题清零）
- [x] H2 ToastHost 容器 role="region" 且命名
- [x] H3 .chat-log 可聚焦键盘滚动（tabindex/role/aria-label）
- [x] H4 HomeHero 非当前页 inert
- [x] H5 手机主要操作触控 >=44px（主要页面抽查）
- [x] H6 axe-core serious/critical = 0（代表页 390 与 1440）
- [x] H7 键盘走查：登录、进入工作台、用户菜单、AI 发送、Modal 焦点陷阱与归还、聊天滚动

## I. 5.4 占位按钮与上传校验
- [x] I1 直接实现：Classroom/Live 全屏、Live 表情面板、Education 文章详情弹窗、Growth AI 评语详情
- [x] I2 公共：Sidebar 占位隐藏/置灰明示；全局搜索改「页面跳转」且可用
- [x] I3 学生：Explore:23、Tools:16、Profile:50、Live:116 已处理
- [x] I4 教师：Home:46、Lessons:110、QuestionBank:204、Community:52、Live:102、Message:48 已处理
- [x] I5 家长：Child:78、Fees:120、Message:123、Profile:32 已处理
- [x] I6 管理：Class:35、Courses:73、Dashboard:63、Finance:96、Teachers:65、Users:87、Settings:245/302 已处理
- [x] I7 无「只弹提示假成功」占位；依赖后端的明确「即将支持」disabled/隐藏
- [x] I8 统一上传校验（Logo/PPT/作业图片与 PDF 类型大小），三端接入

## J. M2 接口层与写操作
- [x] J1 VITE_USE_MOCK 切换 mock/真实请求；统一 VITE_API_BASE_URL；HttpOnly Cookie（credentials include）
- [x] J2 401 清理登录态并跳 /login?expired=1；超时与取消；错误码中文映射保留
- [x] J3 生产构建移除故障注入
- [x] J4 学生写接口与 mock 持久化：作业提交/撤回、课堂笔记、社区发帖/收藏/小组、举报、消息、请假、资料修改/解绑、课程详情 ?id=
- [x] J5 家长端写操作刷新不丢（请假/设置/缴费/消息/会议/咨询/绑定 pending）
- [x] J6 管理端写操作刷新不丢（设置、用户/教师状态、审核、课程、AI 非敏感配置）
- [x] J7 backend/README.md 接口约定齐全且与源码 register 路径一致；边界标注清晰

## K. M3 AI 配置与入口
- [x] K1 AI 表单字段齐全：服务商、接口地址、模型名、API Key、总开关、每日配额、超时降级
- [x] K2 接口地址 https 校验；http://localhost/127.0.0.1 例外
- [x] K3 Key 已配置仅显示脱敏；留空不覆盖；清除需单独二次确认
- [x] K4 测试连接 loading + 防连点；保存 loading + 防连点
- [x] K5 明文 Key 不写 localStorage/sessionStorage/IndexedDB；不直连模型厂商（无厂商域名/无 fetch 厂商）
- [x] K6 mock 仅 mock 适配层模拟并显式标注「演示模拟/未接入真实模型」；不伪造真实成功
- [x] K7 各端 AI 未配置时提示不报错；useChat 模拟/真实分支加载、超时、超配额、未配置
- [x] K8 AiAssistantView 去固定问答与写死 18 次；无数据「—」；使用明细弹窗
- [x] K9 AiTutorView 未配置提示条、技能回填输入框、拍照/语音置灰
- [x] K10 教师端三处 AI 按钮统一请求方法与降级提示

## L. 路由与安全边界
- [x] L1 未登录访问四端首页跳 /login?role=…
- [x] L2 已登录改 hash 不能进入其他角色页面（回自己首页）
- [x] L3 /account-setup 非法 first/from 阻断；直接打开无表单
- [x] L4 登录态仅在本标签页 sessionStorage（demo）；prod 由 /v1/auth/me 恢复
- [x] L5 模拟模式验收仅代表前端交互，交付说明明确边界（非真实联调）

## M. 交付物
- [x] M1 源码（frontend/web）完整；web/dist/index.html 与根 index.html 已同步最新 demo 构建
- [x] M2 web/dist-prod 分块正式构建产物存在
- [x] M3 /sdcard/potatoedu/backend/README.md
- [x] M4 docs/plans/2026-12-22-implementation-plan.md、docs/release/2026-12-22-整改交付说明.md、docs/release/qa/** 证据、README/.gitignore/.env.example
- [x] M5 git diff 摘要（pm 最终提交给 lead，不要求 git commit）
- [x] M6 无 node_modules 落在 /sdcard；无越界遗留文件

---

## 附录：pm 最终核验记录（2026-12-22 11:45，/tmp/potatoedu-main 主验证副本）

- 最终命令结果：`npm run typecheck` 通过（0 错误）；`npm run build` 通过（1,778,164 B 单文件）；`npm run build:prod` 通过（dist-prod 148 文件 / 1,544,865 B：87 JS + 56 CSS + 4 图片 + index.html）；`npm run test:unit` 113/113 通过（mock 98 + 真实模式 15）；`npm run test:e2e` 209/209 通过（smoke 66 + m0 48 + m1-m3 44 + a11y-keyboard 51）；`npm run test:prod-scan` 40/40 PASS；`npm run test:all` PASS（221s）。
- 产物同步：web/dist/index.html 与根 index.html 同哈希 `c1028da00e8c4373d807024fb808998e17cdddf0985051f7826f4d159e85e0b8`；web/dist-prod 已放入工作区。
- 证据：docs/release/qa/（run-all.txt/json、unit-summary.txt、e2e-summary.txt、e2e-*.json、axe-summary.json/txt、prod-scan.txt/json、screenshots 23 张）。
- 残余边界（如实）：① 模拟模式验收只证明前端交互与适配层契约，真实后端/鉴权/AI/支付/上传未联调；② axe 无 serious/critical，但仍有 moderate 28 节点（标题层级 heading-order 等）与 minor 1；③ 触控 44px 以样式规范落地，未逐控件量化；④ 5.4 占位按钮、5.2 体验优化为各 owner 实现 + 代码审阅 + 全页 smoke 无回归，无独立 visual-polish 专项截图走查波次；⑤ 各端写操作仅重点流程 e2e 覆盖，未逐写接口端到端；⑥ 依赖审计：运行时 0 漏洞，devDependencies 11 个（8 moderate + 3 critical，vitest/tinypool 与 vue-tsc 链路），未强制升级。
