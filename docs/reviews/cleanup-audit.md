# 独立审查报告：visual-polish 与前端全面清算验收（cleanup-auditor）

- 时间：2026-12-22（收束版）
- 审查对象：`/sdcard/potatoedu/frontend/web`（当前工作树，只读审查，未改业务代码）
- 方法：静态 grep/模板解析 + 独立副本构建（`/tmp/cleanup-auditor/dist`，`vite build --mode demo`，12:50 构建）+ 无头 Chromium 实跑 + axe-core + 截图抽检
- 证据：截图位于 `docs/reviews/cleanup-audit-shots/`（下文文件名均指该目录）；原始检查数据 `/tmp/cleanup-auditor/summary.json`、`recheck.json`

## 一、结论

**总体：通过（有条件）。** 未发现 P0 阻断缺陷；占位词清零、无“即将支持/暂未开放/待接入/准备中”等空提示、无控制台错误、无横向溢出、无金额/日期断行、无无响应按钮。发现 **3 项 P1 体验/可访问性缺陷**（集中在 2 个移动端新功能页排版与 2 个页面的 axe serious 标签不一致）和若干 P2 打磨项，建议修复后复验。

覆盖：50 屏 + 官网/登录页共 137 次页面检查（1440 桌面重点页 45 次、390 手机全量 50 屏 + 公共页、390 特大字号重点页 42 次）；15 个重点新功能页 axe 扫描；桌面 19 张、手机 35+ 张截图抽检（人工查看约 12 张）。

## 二、P0 / P1 问题（建议立即修）

### P1-1 学生「AI 学伴」手机端聊天头部标题被挤成 4–5 行（key 新功能页）
- 位置：`web/src/views/student/AiTutorView.vue:319-330`（`.chat-head` 结构）/ `:563`（`.ai-chat .chat-head { flex-wrap: wrap; row-gap: 8px; }`）
- 现象：390 宽下 `.grow`（含 h2 + 副标题）被压缩到 **97px**，h2「小薯 AI 学伴 · 24 小时在线答疑」宽 97px、高 128px（4 行），头部总高 199px，严重挤压聊天区；390-xl 下 h2 仅 76px、高 **206px（约 5 行）**，头部 313px。`flex-wrap` 因子项可收缩而未触发，标签/历史按钮仍占同一行。
- 证据：`recheck-ai-tutor-mobile-390.png`、`recheck-ai-tutor-mobile-390-xl.png`、`m-student-student-ai-tutor.png`；实测 `headW=356, h2.w=97/76, h2.h=128/206`。
- 建议：窄屏让标题列 `flex: 1 1 100%`（或在 `.chat-head` 内给标题行 `min-width`/将标签与历史按钮换到第二行），标题至少保留 200px 宽；390 与 390-xl 复验。

### P1-2 家长「家庭教育」推荐卡副标题被截断（key 新功能页）
- 位置：`web/src/views/parent/EducationView.vue:202`（`<p class="text-xs hero-sub num" ...>`）及 `:326`
- 现象：副标题「本期精选 9 篇育儿专栏 · 覆盖青春期心理、学习习惯、亲子沟通与升学规划」带 `.num` 导致 `white-space: nowrap` 且无省略号；390 下 `clientWidth=324 / scrollWidth=446`，右侧被卡片裁掉约 122px（可见文字停在「升学规」）；390-xl 同样溢出。
- 证据：`m-parent-parent-education.png`、`recheck-education-mobile-390.png`、`recheck-education-mobile-390-xl.png`；实测 `whiteSpace=nowrap, overflowX=visible, textOverflow=clip`。
- 建议：去掉 `num` 类或对 `.hero-sub` 设置 `white-space: normal`（或 `overflow:hidden; text-overflow:ellipsis` 并保证有省略号），窄屏允许两行显示。

### P1-3 axe serious：可访问名称与可见文本不一致（label-content-name-mismatch）
- 位置 A：`web/src/views/student/PortfolioView.vue` 记录卡片 `<article role="button" aria-label="'查看记录详情：' + r.title">`（约 62–67 行）→ axe x2 serious。
- 位置 B：`web/src/views/teacher/CommunityView.vue:316,319` 点赞/收藏按钮 `aria-label="点赞"` / `aria-label="收藏"`，可见区含图标与数字 → axe x4 serious。
- 证据：axe（15 个重点页）结果；`student/student-portfolio` serious=2，`teacher/teacher-community` serious=4。
- 建议：卡片 aria-label 包含可见标签（如「查看记录详情：荣誉证书 数学思维竞赛二等奖」或改用 `aria-labelledby` 指向标题）；点赞/收藏按钮让可见数字对读屏隐藏（`aria-hidden`）或把数字并入 aria-label（如「点赞 158」）。注：项目验收口径为 serious+critical=0，此两页当前不满足，请复跑 axe。

## 三、P2 打磨项

1. **手机热区过小**：390 下 27 个页面存在 <28px 的按钮（未计入普通文字链接）。集中在管理端表格行操作（`admin-users / admin-teachers / admin-class / admin-courses / admin-finance` 普遍 **28×22 或 42×22**）、教师班级档案/发消息（**56×22 / 42×22**）、教研社区点赞/收藏/评论按钮（**31×19 / 38×19**）。与文档“手机主要操作热区 ≥44px”不符。证据：`m-admin-admin-teachers.png`、`m-teacher-teacher-community.png`；建议窄屏行操作改底部操作条或加大内边距至 ≥36–44px。
2. **变体占位文案残留**：`web/src/views/teacher/ProfileView.vue:344,352,360` 三个页签末尾均有「更多信息待完善。」；不在禁用词清单内，但语义仍是空占位，建议删除或替换为真实字段。
3. **劝退/模拟说明文案**：教师直播页 `web/src/views/teacher/LiveView.vue:668` 固定显示「互动讨论中的同学回复为本地模拟内容，不会真实发送到学生端。」（手机在折叠下方）。其余模拟标注共 8 页：`AI 模拟`（学生课堂、学生直播、教师首页）、`演示模拟`（学生/教师/家长/管理 AI 页），另有 `本地模拟`（教师直播）。属演示构建的诚实标注，非占位词，但建议收敛为消息级 tag 或帮助说明，避免在核心交互区常驻劝退句。
4. **文档与代码不一致**：`docs/release/2026-12-22-整改交付说明.md` 仍称用 `UpcomingBadge.vue` / `useUpcoming.ts` 标注「即将支持」，但该两文件已删除、`web/src` 内引用数为 0；建议同步文档表述。
5. **axe moderate（非阻断）**：`heading-order`（学生课堂/直播、学生档案、教师社区、家长缴费/孩子管理、管理大盘等 7 页）与 `aria-allowed-role`（学生档案 article 上 role=button，4 节点，minor）。可按需治理。

## 四、静态扫描结果（通过项）

| 检查项 | 结果 | 证据/说明 |
| --- | --- | --- |
| 禁用/占位词 grep：`即将支持|暂未开放|待接入|尚未开放|敬请期待|准备中|开发中|待实现|暂不支持|待开发|即将上线` | **0 命中**（`web/src`） | 另查 `即将推出|功能建设中|稍后开放|后续开放|上线` 等扩展词亦为 0；`即将截止` 是作业业务标签，不算占位。 |
| `href="#"` / `javascript:` 空链接 | **0** | 全量 `.vue` 扫描 |
| 原生 `alert/confirm/prompt` | **0** | 统一走 `ui.confirm`/弹窗 |
| 无 `@click` 按钮 | **0**（复核后） | 多行 `<button>` 完整解析；仅 `TopBar.vue:158-170` 待学校确认孩子按钮为静态 `disabled`，属合理业务条件 |
| 静态 `disabled` 属性（非绑定） | 仅 1 处 | `TopBar.vue:164` 待学校确认孩子，title 说明「待学校确认，暂不可切换」，合理 |
| `:disabled` 绑定 | 253 处，全部为业务条件 | 典型：`submitting/saving/sending/exporting/paying` 等提交中、`!text.trim()` 空输入、`page <= 1`/`page >= pageCount` 分页边界、`quizSubmitted/ended/session.index===0` 已提交/已结束/首步；未见恒真或占位式禁用 |
| `UpcomingBadge`/`useUpcoming`/`UPCOMING_LABEL` 引用 | **0**；两文件已删除 | 仅文档仍有旧描述（见 P2-4） |
| 模板内变体空提示 | 3 处 | 仅教师 ProfileView「更多信息待完善。」（见 P2-2） |
| 关键页持久化钩子静态检查 | 通过 | Practice `readLocal/writeLocal`；Tools `readLocal/writeLocal` + 8 处写接口；Classroom 7 处写接口；Live/Community/Lessons/Parent 各写页均有 localStore 或 apiPost；Portfolio/Report 为只读展示+筛选/下载，无待持久化交互 |

## 五、运行时扫描结果（通过项与数据）

- 运行副本：`/tmp/cleanup-auditor/web`（复制当前工作区，node_modules 软链），构建产物 `/tmp/cleanup-auditor/dist`，Chromium `/usr/bin/chromium` 单实例串行。
- **137 次页面检查**（桌面 1440 的 45 次重点页；手机 390 的全部 49 个工作台屏 + 登录/官网；390-xl 的 42 次重点页）汇总：
  - console/page error：**0**
  - 整页横向溢出：**0**
  - 金额/日期断行：**0**
  - 渲染后可见禁用占位词：**0**（含扩展词）
  - 可见但无点击处理器的按钮：**0**；空/`#` 链接：**0**
  - 可见 h1 缺失：扫描快照 1 次（桌面学生直播页），**定向复核为截图时序问题而非缺陷**：重新登录后 200ms 即完整渲染（h1「直播课堂」、在线师生、聊天室、随堂答题卡均在，console error 0；`recheck-live-desktop-200ms/1200ms/3000ms.png`）。
  - 登录→四端工作台：4 角色 × 3 视口均正常进入，无异常；公共页（官网首页/登录页）三档视口无溢出/无错误。
  - 禁用控件复核：可见的 disabled 只有合理业务态：`发送`（空输入/AI 未就绪/发送中）、`暂停`（番茄钟未运行）、`下一步：确认范围`（未选文件）、分页上一页边界；未见死控件。
  - 模拟标注出现页：8 页（见 P2-3）；无 “演示模式：不会真正发送” 这一原句，但教师直播页有同类固定句。

### axe（15 个手机 390 重点页）
- 0 违规：student-practice、student-ai-tutor、student-tools、teacher-live、teacher-message、parent-message、parent-education、admin-teachers。
- 1–3 项（均非 serious，除下两项）：student-classroom（heading-order）、student-live（heading-order）、parent-fees（heading-order）、parent-child（heading-order）、admin-dashboard（heading-order）。
- **serious**：student-portfolio（label-content-name-mismatch ×2）、teacher-community（label-content-name-mismatch ×4）→ 见 P1-3。

## 六、截图与证据清单

已存 `docs/reviews/cleanup-audit-shots/`：
- 问题证据：`recheck-ai-tutor-mobile-390.png`、`recheck-ai-tutor-mobile-390-xl.png`、`m-parent-parent-education.png`、`recheck-education-mobile-390.png`、`recheck-education-mobile-390-xl.png`、`recheck-live-desktop-200ms.png`、`m-student-student-ai-tutor.png`、`m-admin-admin-teachers.png`、`m-teacher-teacher-community.png`、`m-student-student-portfolio.png`、`d-student-student-ai-tutor.png`

## 七、未覆盖与说明

- 本报告为静态+渲染+抽检级独立验收，未替代 cleanup-finisher 的完整功能 e2e（写操作提交/刷新持久化逐条流程、键盘无障碍、prod-scan）；本轮未逐页点击全部 50 屏交互。
- 390-xl 仅覆盖重点新功能页；axe 仅覆盖 15 个手机重点页；重复运行截图可能受登录后的 toast 与页面进场动画影响（学生直播首次快照即为此类）。
- 审查期间未修改业务代码；仅写入本报告与上述截图。
