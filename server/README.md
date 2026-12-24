# 马铃薯教育 AI 学习平台 · 后端 MVP

这是 `potato-education-ai-platform` 仓库中的后端工程（`server/`），依据项目前期概要设计、详细设计以及[后端搭建方案分析](../../后端搭建方案分析.md)实现。当前是 **可运行、可测试的 MVP**，不是 50 个页面的完整业务后端，也没有把当前静态前端切换到真实 API。

## 1. 当前已实现

| 能力 | 已落地内容 |
| --- | --- |
| 工程基础 | Java 17、Spring Boot 3.5、Maven、Spring MVC、Spring Security、Spring JDBC、Flyway、Actuator、JUnit 5 集成测试 |
| API 基础 | 统一 `code / message / traceId / data` 返回；统一异常处理；`X-Trace-Id`；`MPE-*` 错误码；`/v1` 路径；正确使用 HTTP 状态码 |
| 真实认证 | BCrypt 密码哈希；不透明随机访问令牌（数据库只存 SHA-256 摘要，30 分钟）；HttpOnly 刷新 Cookie（7 天）；刷新令牌轮换，检测到旧令牌重放时撤销后续整条会话链；退出撤销；5 次失败锁定 10 分钟；并发请求下用行锁保证计数不丢失 |
| 权限隔离 | 登录时必须选择账号具备的角色，**仅当前 `activeRole` 生效**；教师只能访问自己在该班任教学科的作业及提交，班主任身份的数据范围也按其学科任教学关系；学生只能读写本人数据；家长只能查看有效绑定的孩子；管理员只列本校用户 |
| 组织种子数据 | 演示学校、两个班级、三名学生、两名教师、两名家长、管理员、任教学关系、家长绑定、两个知识点、两道数学题；`MPE_SEED_ENABLED=true` 且 `MPE_SEED_DEMO_HOMEWORK=true`（默认）时为七年级2班附带一份 PUBLISHED 演示作业（2题/20分，截止时间至少顺延到未来7天），旧演示库启动时幂等补齐 |
| 作业主链路 | 教师查看题库 → 发布班级作业 → 学生查看作业并逐题提交 → 教师批改前学生可撤回重交 → 教师查看待复核列表并逐题评分 → 正式成绩回写、错题记录、审计记录、Outbox 事件；复核与撤回用提交行排他锁互斥 |
| 持久化幂等 | `Idem-Key` 必填；按“账号 + 用例 + key”持久化；请求哈希不一致返回 409 `MPE-03-410`；失败事务回滚后同 key 可重试；重放返回首次业务结果 |
| 异步与报告 | 事务性 Outbox；后台 Worker 轮询；默认首次失败后额外重试 3 次，分别使用 1/5/15 分钟三档退避，第 4 次失败进入 `DEAD`；失败记账用行锁重读当前重试次数；`SUBMISSION_CREATED`、`SUBMISSION_REVIEWED`、`SUBMISSION_WITHDRAWN` 事件都按当前事实幂等重建学生报告，提交后 `submittedCount` 即更新，撤回待批改提交后 `submittedCount` 减少，已复核成绩指标不变；学生、已绑定家长可读报告 |
| 课程与学习 | V4 课程表/课时/选课/课时进度/课程审核；教师创建自己课程与课时、提交审核；管理员仅审核本校课程（通过发布/拒绝，教师可修改重提）；学生仅浏览本校 PUBLISHED 课程、选课、更新逐课时不回退进度（播放位置不超时长）、查看逐课时/整体进度并在全部完成时完课 |
| 内容治理与管理读模型 | V5 通用内容先审后发：学校成员提交 POST/COMMENT 进入 `PENDING_REVIEW`；仅本校管理员可查询审核任务并 APPROVE→PUBLISHED 或 REJECT→REJECTED（条件更新防重复裁决）；作者/本校管理员看详情，学校成员读已发布流；管理员可读本校概览统计与按动作筛选的审计日志 |
| 通知与社区 | V7—V9 站内通知及未读/已读接口；课程/内容审核结果同事务通知作者。本校已发布帖子流、已发布评论列表、评论（两入口统一）必须关联本校已发布 POST 并限2000字，先审后发且由 V8 CHECK 兜底；点赞按用户唯一、重复赞/取消自然幂等，查看者得到 `likedByMe`、帖子含点赞数/已发布评论数；通知收件箱/未读专用索引 |
| AI 适配、管理员配置与评测 | V10—V12：保留明确标注 `LOCAL_RULE_DEMO/NOT_A_REAL_LLM` 的本地确定性适配器供旧 `/v1/ai/tutor` 与契约评测；新增管理员后台按学校配置真实 Provider（provider/baseUrl/对话·图片·视频模型/Key/总开关/每日额度/超时），Key 以 AES-256-GCM 密文保存、接口只回脱敏尾4位、留空不覆盖、清除即停用、连接测试可用临时 Key 但不落盘；实现 `/v1/ai/chat`、`/v1/ai/status`、`/v1/ai/usage`、图片生成、视频异步创建/查询（Agnes）与四端 AI 页面 bootstrap；真实聊天日志只存 HMAC 摘要/模型/耗时/状态，不存问题/回答原文（幂等缓存的回复加密保存），调用按账号配额锚点锁原子计数、失败也审计。管理端可运行本地契约评测 |
| 管理后台与账号设置 BFF | V13：新增 `/v1/bff/admin/*` 管理读模型与写接口（运营大盘、用户、教师、班级、课程、内容审核、财务空态、系统设置），复用真实账号/课程/审核数据并留审计；新建学生/教师返回一次性随机初始密码（幂等缓存中加密保存），首次登录响应 `mustChangePassword=true`，认证过滤器强制除 `/v1/auth/{me,account,first-password,logout}` 外业务接口 403，直到真正改密；普通改密需当前密码。课程上/下架仅允许 `PUBLISHED↔OFFLINE`，草稿不能绕过审核。前端管理页切 `/v1/bff/admin` 并保留演示 Mock 回退；原始 `/v1/admin/*`、`/v1/teacher/*` 等 legacy 路径未改 |
| 教师端 BFF（核心批次） | V14：新增 `/v1/bff/me/context` 按当前主体下发教师真实任教班（含 classId）/家长 ACTIVE 绑定孩子/学生班级，正式模式登录、刷新、首次改密后 hydrate 前端 session，解决真实模式空班/空孩子问题。新增 `/v1/bff/teacher/{home,profile,classes,analytics}` 读模型与 `home/tasks`、`profile/save`、`classes/notice`、`analytics/export` 写接口；`classId` 必须是当前教师有效任教班并显式传参，名册/学情只统计本人创建的作业、以 `REVIEWED` 状态和 `final_score*100/total_score` 百分制归一；公告、个人偏好、待办完成态真实持久化并审计。教师备课/作业/题库/社区/消息/直播页面接口尚未切换，继续下一批 |
| 教师端 BFF（备课/作业/题库） | V15：新增 `/v1/bff/teacher/{lessons,homework,question-bank}` 读接口与 `lessons/create`、`question-bank/basket`、`question-bank/paper` 写接口；课程/课时复用 `CurriculumCommandService` 合法性/审计；展示真实教师课程、教案、作业与题库，支持教师课程内建教案、题库试题篮持久化和组卷校验；`homework/create` 因当前前端不采集题目，会明确 422 拒绝，避免发布无法提交/批改的无题作业（不伪造题目）。教师社区/消息/直播及学生、家长 BFF 尚未完成 |
| 教师端 BFF（社区/消息/直播边界） | `GET /v1/bff/teacher/community` 只读本校已发布 POST；`topics` 走既有 `GovernanceService.submitContent` 进入 PENDING_REVIEW（前端提示已提交审核、不立即显示）；`interact` 仅点赞真实持久化，mark/book/follow 明确501。`GET /messages` 空会话+真实班级选项，`messages/broadcast` 仅向本人有效任教班 ACTIVE 学生写站内 `TEACHER_BROADCAST` 通知，`messages/send` 501。`GET /live` 返回明确未接入的离线空壳，quiz/end 501不落状态。教师全部页面已切 `/v1/bff/teacher`；作业创建仍受无题目422边界，真实上传/直播/私信基础设施未接入 |
| 学生端 BFF（核心） | V16：`/v1/bff/student/profile` GET/POST、`/unbind`、`/home`、`/courses`、`/course-detail?id=`、`/classroom`、`/classroom/notes`；个人资料/偏好/目标真实读写并审计（学生不能改班，手机号需验证故明确422），解绑立即撤销家长 ACTIVE/未来绑定；课程与课堂仅本人已选 PUBLISHED 课程/真实进度，课堂笔记按 lessonId 持久化并仅本人已选课程可写；未选课课时状态为 locked 不假装可播。学生作业/练习/社区/消息/直播/成长等其余页面与家长全部 BFF 尚未完成 |
| 学生端 BFF（课表/成长/工具/探索） | V17：新增 `/v1/bff/student/schedule`（课表/考勤无来源时明确空，真实请假列表）、`/leave`（病假/事假/其他+日期+事由，真实写 PENDING 申请并审计）、`/growth`（仅真实已完成课时/已选课程指标，radar/trend/勋章/里程碑空、评语诚实占位，不再声称 AI 模拟）、`/tools`（6个本机工具元数据）、`/explore`（无专题数据源时明确空态，不复制演示专题）；四页已切 BFF。学生作业/练习/社区/消息/直播/成长其余与家长全部 BFF 尚未完成 |
| 学生端 BFF（社区/消息/直播/作品集边界） | `/v1/bff/student/community` 仅静态分类+空帖子/小组/榜单，`community/{save,groups/join,posts}` 全部501不保存/不发帖；`/messages` 空联系人/通知/会话+明确未接入提示，`messages/send` 501；`/live` 返回 `{empty:true,reason:'live-not-connected'}`，LiveView 显示未接入提示、不显示正在直播/不启用连麦；`/portfolio` 静态分类、空metrics/records，不复制演示奖项。四页已切 BFF。尚余学生 Homework/HomeworkSubmit/Practice/AiTutor 四页 |
| 学生端 BFF（作业/练习边界） | `/v1/bff/student/homework` 明确 `unavailable:true`，todo/submitted/graded/exam/stats空、submitFlow null、receipts/results {}；`POST /homework/{submit,withdraw}` 501不保存文件/回执/不撤回；`/practice` unavailable:true，entries/weak/weekBars/bank空、accuracy 0。HomeworkView/HomeworkSubmitView/PracticeView 在正常UI前展示未接入提示并切BFF；不伪造作业/提交/回执/练习成绩。AiTutorView 保留既有真实 `/v1/student/ai-tutor` bootstrap 与 `/v1/ai/chat`，不伪造模型凭据 |
| 学生端 BFF（真实作业读取） | `GET /v1/bff/student/homework` 改为复用 `AssessmentQueryService.studentHomeworks/studentSubmission`，映射真实 PUBLISHED 作业到 todo、真实待批改提交到 submitted、真实已批改结果/评语到 graded/results/receipts；显示真实统计/科目/截止时间。`submissionUnavailable:true` 明确文件上传与网页提交仍未接入，`POST submit/withdraw` 仍501；HomeworkSubmitView 常驻未接入警告，回执按 pageUnit 显示题数。练习题库/作答仍 unavailable。AiTutor 沿用已有真实接口 |
| 学生端 BFF（真实作业提交/撤回） | `POST /v1/bff/student/homework/submit` 接收 `{homeworkId, contentText?, answers:[{questionId,answerText}]}`，复用真实 assessment 提交；`POST /v1/bff/student/homework/withdraw` 在教师批改前撤回本人待批改提交并允许重交。`GET /v1/bff/student/homework` 新增 `questions`、真实回执 `answers/graded/withdrawable` 与批改结果明细，`submitFlow.supported:true`；`files/attachmentKey` 等文件上传仍明确 422 拒绝，BFF 不保存假文件/假回执。旧 raw `POST /v1/homework/{submit,withdraw}` 保持兼容；练习仍 unavailable。`web/` 文件上传式提交页仍需前端按逐题文字作答契约切换（见根目录 `前端问题清单.md`） |
| 家长端 BFF（核心） | V18：`/v1/bff/parent/children`（仅本人当前有效绑定的 ACTIVE 孩子、真实班级/学校/学号）、`home`、`report`（仅累计口径：累计已完成课时/累计课程/请假；考试未接入，不造柱状/雷达/考试结论，建议明确非个性化AI）、`schedule`（课表/考勤无真实数据时为空，真实请假记录），`POST /leave`（仅本人绑定孩子、日期今天起365天内、事由1–200、同学生同日PENDING唯一约束+冲突409、真实写 `mpe_student_leave` PENDING+审计）。首页/报告/课表三页已切 BFF；孩子中心、成长档案、作品集、消息、费用、健康、安全、教育、个人资料及设置/绑定码等仍未切/未实现，外部支付/短信/设备管控/健康安全遥测不伪造 |
| 家长端 BFF（资料/通知/作品集） | V19：`GET /v1/bff/parent/profile`（本人真实显示名/加入月份/绑定孩子数；手机号未建模，明确未绑定；沟通/缴费标未接入）；`POST /notify` 四项提醒偏好白名单持久化到 `mpe_parent_pref` 并审计，但短信/实时推送渠道未接入，只保存开关；`GET /portfolio?childId=` 受绑定 child 限制，无成长档案数据时 chips 分类、overall 0 星并注明、evaluation/records 空，不伪造。Profile/Portfolio 两页切 BFF；ProfileView 本地昵称/手机号编辑仍是本机存储，未接服务端；ChildView/消息/费用/健康/安全/教育等仍未切 |
| 家长端 BFF（孩子设置） | V20：`GET /children` 现在读取家长+孩子维度持久化的 `mpe_parent_child_setting`（无记录默认2.5h/nightOff/community/gameLimit=true，22:00–07:00），`POST /settings/save` 仅本人绑定孩子、maxHours 1–4 且0.5步长、布尔字段严格校验，upsert并审计；仅权限偏好，设备/应用实际管控未接入不限制孩子设备；`POST /children/{code,bind}` 明确501不生成码、不写待确认关系。ChildView 切 BFF；孩子姓名/共同监护人/邀请家人等仍本机 localStorage，未接服务端。消息/费用/健康/安全/教育等仍未切 |
| 家长端 BFF（消息空态） | `GET /v1/bff/parent/messages?childId=` 仅本人绑定 ACTIVE 孩子，明确“消息服务尚未接入”，conversations/dayLabel/reply/meetingStatus 为空；`POST /messages/send`、`/messages/meeting` 明确501不发送/不保存。Parent MessageView 切 BFF；费用/健康/安全/教育仍未切，不伪造家校会话或老师回复 |
| 家长端 BFF（安全/教育边界） | `GET /v1/bff/parent/safety?childId=` 仅绑定 ACTIVE 孩子：真实读取V20权限偏好，使用记录/异常/管控状态标“未接入”，不伪造设备遥测；SafetyView 切BFF并复用 settings/save，页面常驻警告“仅偏好不控制设备”，时长/夜间/社区/游戏控件均改标未接入偏好，关闭假生效文案，alertsTag按text/tone渲染。`GET /v1/bff/parent/education` 无运营数据源时明确空负载；EducationView 对 education-content-not-connected 显示“家庭教育内容尚未接入”空态，不再用内置演示文章/虚构专家与阅读量填充；Fees/Health 仍未切，不接假支付/健康咨询 |
| 家长端 BFF（健康/费用边界） | `GET /health?childId=` 仅绑定 ACTIVE 孩子；全部健康指标/评估明确“未接入”，空图表/预约，不提供医疗或心理诊断；`POST /health/counsel` 501不保存预约。`GET /fees?childId=&paid=` 仅绑定孩子；空账单/订单/发票/服务/支付方式、无待缴；`POST /fees/pay` 501不发起支付/不改订单；FeesView 顶部常驻未接入/不会支付警告，HealthView 预约按钮标未接入；两页切BFF。所有家长页面均已切BFF；不伪造支付、医疗、设备管控、短信等外部能力 |

> 上表为各批次交付历史；个别行中“尚未完成/501/submissionUnavailable”为当时状态。截至 **2026-12-23 后端批次**，学生作业已支持真实逐题文字提交与批改前撤回；文件/图片上传和练习仍为明确边界。管理后台、教师端、家长端和学生端其余可见页面均已切 `/v1/bff/*`（学生 AiTutor 继续使用既有真实 `/v1/student/ai-tutor` 与 `/v1/ai/chat`）。尚未接入的内外能力以 unavailable/422/501/空态明确标注。
| 安全与审计 | 审计日志覆盖作业创建/提交/复核、课程创建/课时创建/提交审核/审核通过/拒绝、选课、进度更新、内容提交/审核通过/拒绝；管理员可查询本校审计日志；通知只能收件人本人读/已读，社区内容仅同校已发布可见；密码/令牌不写日志；刷新令牌只在 HttpOnly Cookie；演示种子默认关闭；空密码/空答案校验；不暴露学生参考答题内容 |
| 数据库 | Flyway V1—V20：身份、组织、课程与学习进度、作业、提交、复核、错题、报告、通用内容审核、通知/点赞/评论父关系与完整性约束、AI 调用/评测/配额锚点、AI 学校配置/每日用量/视频任务、幂等、Outbox、审计（含本校查询复合索引）、文件元数据、管理员设置 JSON/班级扩展资料/账号首次改密标记、教师偏好/待办状态/班级公告、课时章节/作业类型/教师试题篮、学生偏好/课堂笔记/请假申请、同学生同日单条PENDING生成列唯一约束、家长提醒偏好、家长孩子权限偏好；MySQL 8.0+、InnoDB、utf8mb4 |

### 尚未实现（后续迭代）

- 前端 2026-12-22 发布已完成后端兼容的范围：AI 主线（Cookie 会话、Idempotency-Key、AI 配置/聊天/多模态/各端 AI 页面 bootstrap）、管理后台（`/v1/bff/admin/*`、账号首次改密）和教师端核心（`/v1/bff/me/context`、教师首页/资料/班级/学情）。**教师端其余页面（备课、作业、题库、社区、消息、直播）以及学生端、家长端 BFF 仍在后续批次**；财务/支付订单域未实现，因此管理财务页返回诚实空数据，退款不伪造成功；直播推流、真实文件上传、短信/微信通知、健康/心理、设备管控等外部能力也未接入。
- 课程资料/视频仅存对象 key、尚未接入上传与播放服务；管理后台其余写操作（用户禁用/角色授予、班级写操作）；社区关注/通知触发更多事件；无限制私信/家长-教师消息因未成年人安全边界尚未开放；第三方内容机审尚未接入。
- 管理员填写真实 OpenAI 兼容 / Agnes AI 配置与调用链已实现并经本地假上游测试；**未使用任何真实凭据调用供应商**，上线前仍须小额度验证模型名、参数、超时与计费规则；真实对象存储上传、OCR、语音供应商适配未实现。
- 支付（本项目只应做订单登记与状态回写，不做真实扣款）、心理/生涯高敏感域、直播。
- 刷新令牌家族绝对有效期上限、密码修改/找回、短信验证码、管理端令牌管理。
- 软删除、报告规则版本、数据保留定时清理、完整的分页/排序和前端 BFF 聚合接口。

## 2. 架构与模块

```text
server/src/main/java/com/mpe/platform/
├── common/        # API envelope、异常、traceId、幂等、Outbox、持久化辅助
├── identity/      # 账号/角色/会话、学校/班级/任教学/家长绑定、数据范围
├── assessment/    # 题库查询、作业、提交、教师复核、错题
├── analytics/     # 报告读模型、复核事件消费者、学生/家长报告接口
├── curriculum/    # 课程/课时、教师提审、管理员审核、学生选课与学习进度
├── governance/    # 内容先审后发、审核任务/发布流、管理概览与审计日志查询
├── communication/ # 站内通知、已发布社区帖子/评论流、评论提交与点赞
├── ai/            # 真实 Provider 网关、管理员配置/密钥加密、限流配额、媒体任务、模板评测与本地演示适配
└── compliance/    # 追加式审计
```

依赖方向：`assessment` / `analytics` 只调用 `identity` 的公开应用服务；业务写操作与 Outbox、审计在同一数据库事务中提交。当前是一个 Spring Boot 模块化单体、一个 MySQL 库，没有拆微服务。Docker Compose 与 Dockerfile 已提供，但本机未安装 Docker，**容器构建/编排未在本机实际运行验证**。

## 3. 本机环境与工具（已布置）

当前开发机已经准备好以下便携工具，并写入当前用户的环境变量：

| 工具 | 位置/版本 |
| --- | --- |
| JDK 17 | `%USERPROFILE%\.edupotato-tools\jdk17`（Temurin 17.0.21.1），`JAVA_HOME` 已指向它 |
| Maven | `%USERPROFILE%\.edupotato-tools\maven`（3.9.9） |
| Git | `%USERPROFILE%\.edupotato-tools\git`（MinGit 2.56.1） |
| 项目专用 MySQL | 使用已安装的 MySQL 9.7 二进制，独立数据目录在 `%USERPROFILE%\.edupotato-runtime\mysql`，监听 `127.0.0.1:3308`；未改动机器上已有 MySQL 9.7（3306）/MariaDB（3307）服务和密码 |
| 数据库账号 | 开发/测试库 `mpe_platform` / `mpe_platform_test`，本地账号 `mpe_app`，开发密码 `mpe_dev_password`（仅本地开发配置） |

> 该 MySQL 9.7 是当前验证环境；项目目标与 Compose 仍使用 MySQL 8.0。Flyway 对 MySQL 9.7 会打印“新版本未测试”的警告，但实际迁移和测试均成功。生产用 MySQL 8.0/8.4 应使用独立强密码；不要沿用仓库里的开发默认值。

### 启动

在当前机器上直接运行：

```powershell
cd C:\edupotato\EduPotato\server
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\run-dev.ps1
```

脚本会自动：
1. 配置便携版 JDK/Maven/Git 和本地数据库环境变量；
2. 如果项目专用 MySQL `127.0.0.1:3308` 未运行，就初始化/启动并创建库和本地账号；
3. 设置 `MPE_SEED_ENABLED=true` 启动开发后端。

只启动数据库：`powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\start-local-mysql.ps1`。  
等价的手工启动（需先配置 Java 17 / Maven 17）：

```powershell
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass -Force
. .\scripts\dev-env.ps1
mvn spring-boot:run
```

服务默认 `http://127.0.0.1:8080`，健康检查：`GET http://127.0.0.1:8080/actuator/health`。

### 运行测试

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\run-tests.ps1
```

最近一次验证（最终验收 2026-12-22）：`mvn test` **34 个测试全部通过**（既有认证/数据范围/作业/报告/课程/治理/通信/AI 回归，加上管理 BFF、教师各批 BFF、学生核心与边界 BFF、家长各批 BFF）。测试使用独立库 `mpe_platform_test`，每个用例前 Flyway clean + migrate，不会清空开发库；真实 Provider 测试只连接测试内本地 `HttpServer`，不使用真实 API Key 或收费调用。前端 `npm run typecheck`、`vitest` **124+17 项**、`build:prod`、`test:prod-scan` **40/40** 通过；本机后端已重启并迁移到 **V20**，四端真实 HTTP 冒烟通过。

### 使用 Docker Compose（可选，尚未在本机实跑）

```powershell
$env:MPE_SEED_ENABLED = 'true'   # 只有需要演示数据时才开启
docker compose up --build
```

Compose 使用 MySQL 8.0、端口 `3308:3306` 与 `8080:8080`，与本地 MySQL 3308 冲突时先停止本机专用实例或只启动 `mysql` 服务并改端口。不要把 `mpe_dev_password` 用于任何真实环境。该 Compose 是本地开发编排，已为 backend 显式设置 `SPRING_PROFILES_ACTIVE=dev` 并允许本地默认 `MPE_PRIVACY_HMAC_SECRET`（可通过宿主环境覆盖）；生产部署不得使用此开发 Compose 或默认 HMAC 密钥，非 dev/test profile 漏配或弱密钥会 fail-closed 拒绝启动。手工启动时 `scripts/dev-env.ps1` 也会在未设置时补 `SPRING_PROFILES_ACTIVE=dev`，因此上面的等价手工流程可用；生产必须显式提供至少32字符的独立强 `MPE_PRIVACY_HMAC_SECRET`。

## 4. 配置项

所有敏感/环境配置均可通过环境变量注入；完整示例见 [`.env.example`](.env.example)。

| 变量 | 默认/说明 |
| --- | --- |
| `SERVER_PORT` | `8080` |
| `MPE_DB_URL` | 基础配置无默认值，必须通过环境注入；`scripts/dev-env.ps1` 会设为本机专用 MySQL 3308 的 `mpe_platform` |
| `MPE_DB_USERNAME` / `MPE_DB_PASSWORD` | 基础配置无默认值；`scripts/dev-env.ps1` 提供本地 `mpe_app` / `mpe_dev_password`，生产必须用强口令 |
| `MPE_SEED_ENABLED` | **默认 `false`**；仅开发/测试/演示显式设 `true`；开启后会写入已知弱口令演示账号 |
| `MPE_SEED_DEMO_HOMEWORK` | 默认 `true`，仅在 `MPE_SEED_ENABLED=true` 时生效；为演示班附带可提交/撤回的已发布数学作业（2题/20分），旧演示库缺失时幂等补齐、已截止时启动顺延到未来7天；测试 profile 显式关闭以隔离旧测试夹具 |
| `MPE_OUTBOX_ENABLED` | 默认 `true`，定时 Worker 开关；测试 profile 关闭定时器、由测试直接调用处理器 |
| `MPE_OUTBOX_POLL_MS` | 默认 `2000` |
| `MPE_LOGIN_RATE_LIMIT_MAX_ATTEMPTS` / `MPE_LOGIN_RATE_LIMIT_WINDOW_SECONDS` | 登录入口按连接来源固定窗口限速，默认每窗口 `20` 次 / `60` 秒；按解码后路径匹配，超限返回 `429 MPE-02-003`、`Retry-After`、`Cache-Control: no-store` 并保留安全响应头/CORS。不信任 `X-Forwarded-For`，不替代账号 5 次失败锁定策略；计数存于单实例内存（重启清零、多实例不共享），经反向代理部署需由代理限速 |
| `MPE_IDEMPOTENCY_CLEANUP_MS` | 默认 `3600000`（1 小时），定时分批清理超过 24 小时的幂等记录 |
| `MPE_BCRYPT_STRENGTH` | 默认 `12`；测试 profile 为 `4` 加速 |
| `MPE_ACCESS_TOKEN_TTL_MINUTES` / `MPE_REFRESH_TOKEN_TTL_DAYS` | 默认 `30` / `7` |
| `MPE_COOKIE_SECURE` / `MPE_COOKIE_SAME_SITE` | 基础默认 `true` / `Lax`；本地开发脚本与本地 Compose 显式设 `false`。HTTPS 部署禁止设为 `false` |
| `MPE_CORS_ORIGINS` | 基础默认空；本地开发脚本提供 `http://localhost:5173,http://127.0.0.1:5173` |
| `MPE_PRIVACY_HMAC_SECRET` | 请求幂等哈希、AI 问题摘要的 keyed HMAC-SHA256 密钥，同时用于派生管理员 AI API Key 的 AES-256-GCM 加密密钥。**dev/test profile 之外不配置会 fail-closed 拒绝启动**；生产必须设置独立强密钥并持久保存。轮换会使 24 小时内的旧幂等键重放摘要不匹配，且已保存的 AI Key 密文无法解密，必须由管理员在后台重新填写；请按运维窗口安排 |
| `MPE_AI_MAX_REQUESTS_PER_MINUTE` | 单个账号 AI 学习助手最近 60 秒调用上限，默认 `10`；并发用 V11 配额锚点行锁原子计数 |
| `MPE_AI_ALLOWED_HOSTS` | 生产 AI 上游主机允许列表，逗号分隔，默认只允许 `apihub.agnes-ai.com`；**只加入官方可信 HTTPS 主机，不要把任意域名加入 allowlist**。管理员保存/测试/调用都必须通过该列表与公网地址校验 |
| `MPE_AI_USAGE_ZONE` | AI 每日配额的自然日时区，默认 `Asia/Shanghai` |

## 5. 演示账号（仅 `MPE_SEED_ENABLED=true`）

| 角色 | 登录名 | 密码 | 说明 |
| --- | --- | --- | --- |
| 学生 | `STU12345` | `123456` | 马小薯，七年级2班；马妈妈绑定 |
| 学生 | `STU67890` | `123456` | 李同学，同班；李妈妈绑定 |
| 学生 | `STU99999` | `123456` | 王同学，七年级1班（用于跨班范围验证） |
| 教师 | `TEA12345` | `12345678` | 王老师，任教并担任七年级2班班主任 |
| 教师 | `TEA67890` | `12345678` | 李老师，任教七年级1班（无七年级2班权限） |
| 家长 | `PAR12345` | `1234567` | 马妈妈，仅绑定马小薯 |
| 家长 | `PAR67890` | `1234567` | 李妈妈，仅绑定李同学 |
| 管理员 | `admin` | `12345` | 张校长，只能查看本校用户 |

**这些是公开的演示凭据，不是生产账号。** 生产环境保持 `MPE_SEED_ENABLED=false` 并通过正式用户导入/初始化流程创建账号。

种子开启且 `MPE_SEED_DEMO_HOMEWORK=true` 时，`STU12345`/`STU67890` 所在的七年级2班自带已发布作业《一次函数巩固练习（演示）》：2 道数学题、共 20 分，学生登录并完成首次改密后可逐题填写答案提交，教师批改前可撤回重交。图片/PDF 附件上传、独立练习题库与在线考试仍明确未接入。

## 6. 接口

完整请求/响应、错误码及调用示例见 [`docs/API.md`](docs/API.md)。

核心调用顺序：

1. `POST /v1/auth/login`：可提交前端字段 `{role:"admin", account, password}`（兼容 `loginName`）；响应体含 `accessToken/role/name/mustChangePassword`，并设置 HttpOnly `mpe_access`（Path=/）与 `mpe_refresh`（Path=/v1/auth）Cookie。浏览器前端只需 `credentials:include`，旧 API 客户端仍可用 `Authorization: Bearer`。
2. 写操作携带唯一的幂等键；现有客户端可用 `Idem-Key`，2026-12-22 前端使用 `Idempotency-Key`，后端两者等价。Cookie 认证的非安全方法在浏览器提供 `Origin` 时会校验来源（`MPE_CORS_ORIGINS` 或同源）；生产必须显式配置实际前端来源，不要设 `SameSite=None` 而不做来源限制。
3. 教师 `GET /v1/teacher/questions?subjectCode=MATH` 取题，`POST /v1/teacher/homework/create` 发布。
4. 学生 `GET /v1/student/homework` 查看，`POST /v1/homework/submit` 逐题提交；批改前 `POST /v1/homework/withdraw` 撤回。BFF 前端使用 `GET /v1/bff/student/homework`、`POST /v1/bff/student/homework/{submit,withdraw}`。
5. 教师 `GET /v1/teacher/homework/{homeworkId}/submissions` 查看，`POST /v1/homework/review` 复核。
6. 提交/撤回/复核事务分别提交 `SUBMISSION_CREATED` / `SUBMISSION_WITHDRAWN` / `SUBMISSION_REVIEWED` Outbox 事件；Worker 按当前事实异步重建 `mpe_report`。学生 `GET /v1/student/report`；家长 `GET /v1/parent/report?childId=<studentId>`。

## 7. 数据一致性与安全要点

- **令牌**：访问令牌为不可预测随机值，数据库只存 SHA-256；刷新令牌在 HttpOnly Cookie，轮换后旧令牌立即失效；刷新令牌查找和替换链遍历都使用 `SELECT ... FOR UPDATE` 当前读，旧令牌被重放（包括与合法刷新并发）时会可靠撤销后继会话链；服务端每次请求从数据库确认会话未撤销、账号有效和当前角色有效。
- **角色**：`activeRole` 是唯一生效角色；用户拥有多个角色时，需选择对应登录入口，不能拿 STUDENT 会话调用 TEACHER/ADMIN 接口。
- **数据范围**：教师发布、查看、复核作业必须存在该班该学科的有效任教学关系；学生提交必须属于当前班级；家长报告必须存在有效绑定；管理员只列本校用户；家长账号没有学校归属，不混入本校用户列表。
- **幂等**：`Idem-Key` 必填、区分大小写并绑定账号/用例/请求；在业务同一事务中插入记录与保存响应；相同 key 不同请求体返回 409。失败事务整体回滚。记录保留 24 小时，过期后同一 key 可开始新的业务动作；`IdempotencyCleanupJob` 定期分批清理从未复用的过期记录。
- **Outbox**：复核记录、成绩、错题、审计、Outbox 同事务（Outbox/Audit 写入强制要求已存在事务）；Worker 先 claim 再执行；处理失败事务回滚 claim，再由独立失败记账事务通过行锁重读后递增重试次数；默认首次失败后额外重试 3 次（1/5/15 分钟），第 4 次失败进入 `DEAD`。
- **报告**：`submittedCount` 统计当前全部提交，`reviewedCount/earned_total/possible_total/mastery_rate` 只基于已复核提交，`mastery_rate = earned_total / possible_total * 100`（保留 2 位）；提交、撤回、复核事件均触发投影，投影可重复执行（upsert + version），因此新提交即使尚未复核也会更新提交数，待批改提交撤回后会减少提交数。
- **密码**：BCrypt；连续失败计数在 `SELECT ... FOR UPDATE` 行锁保护下递增，5 次锁定 10 分钟。

## 8. Git 与审查

开发分支：`feat/backend-mvp`。每个小目标独立提交：

| 提交 | 内容 |
| --- | --- |
| `2005c6c` | 工程骨架、通用基础、Flyway 基线、Compose/Dockerfile |
| `ec5ee5b` | 真实认证、组织授权与数据范围、种子与测试 |
| `06cbce7` | 作业发布/提交/复核主链路、持久化幂等、Outbox/审计基础 |
| `ab0fe0c` | 报告读模型、Outbox Worker 重试/死信及测试 |
| `99f8e3c` | 首轮独立代码审查 3 个 P1 修复（activeRole、并发锁定、种子默认关闭） |
| `195c54a` | 复核正确性仅由分数派生，消除客户端 correct 与分数矛盾 |
| `35f3137` | Outbox 退避/并发记账修复及其他审查 P2 安全加固（当前班唯一、幂等过期/大小写、令牌重用撤销链、结构化 404/405/415 等） |
| `4070fbe` | 新提交事件同样刷新学情报告 `submittedCount`，不改变未复核统计口径 |
| `5dda1b7` | 修复并发刷新令牌重放的漏撤竞态，增加幂等记录定期清理与并发回归（测试总数 12） |
| `93df21b` | 新增课程、课时、课程审核发布、学生选课与学习进度模块（V4） |
| `bd3eb2a` | 课程审查 P1/P2 修复：状态机/进度/选课并发安全、版本刷新、MEDIUMTEXT、并发回归（测试总数 19） |
| `393df52` | 共享 TransactionTemplate 显式 READ_COMMITTED，真实 HTTP+幂等包装并发回归通过（课程并发 6 项，全套 20 项） |
| `e783fb8` | 通用内容先审后发、审核任务/发布流、管理概览与审计日志查询（V5，测试总数 22） |
| `e5177b7` | 治理审查 P2 修复：审核任务 limit 下推 SQL、空学校管理员 403、V6 本校审计复合索引（测试总数 22） |
| `32d51d2` | 站内通知接审核结果；社区帖子/先审后发评论/幂等点赞与查看者 liked 状态（V7，测试总数 23） |
| `a4a5c80` | 通信审查修复：两入口统一强制 COMMENT 父关系/2000字上限、V8 CHECK、V9 通知收件箱索引与负例回归（测试总数 23） |
| `e315c90` | AI 适配与评测：本地规则演示适配器明确非真实 LLM、问题仅存哈希、限流/审计、AI 草稿只经人工审核且最多提交一次、管理契约评测（V10，测试总数 24） |
| `80c875b` | AI 审查修复：V11 配额锚点使并发限流原子（10成功/2限流）、Provider 输出合同校验与 FAILED 记录、请求/AI 摘要改 keyed HMAC-SHA256（测试总数 26） |
| `9959f1d` | AI 复核加固：安全标记仅允许大写标识符、生产非 dev/test 使用默认 HMAC 密钥时 fail-closed、本地 run-dev 显式 dev profile（测试总数 27） |
| `f3c5cf5` | 合并 2026-12-22 远端 main 前端发布（含 aiConfig/aiMedia 契约、production http/auth） |
| `faeb5b0` | 管理员按校加密 AI 配置与真实 Provider：V12、Key AES-GCM、config/clear/test、status/usage/chat、Cookie/Bearer 会话、Idempotency-Key 兼容、Agnes 图片/视频与四端 AI bootstrap（测试总数 29） |
| `80d5159` | 前端管理员 AI 配置面板（脱敏/留空不覆盖/测试/清除确认）、image/video 模型字段、真实模式拍照经 aiChatWithMedia |
| `0b58f1c` | AI 安全复核修复：Base URL 变化必须重填 Key、生产主机允许列表、真实回复不落调用历史、视频轮询行锁、Cookie Origin 校验、错误码唯一（测试总数 30） |
| `cc4258f` | 聊天幂等缓存仅保存 AES-GCM 加密回复；Origin 拒绝响应格式清理 |
| `f1e89a0` | 第一批真实 BFF：`/v1/bff/admin/*` 28 个管理端接口、V13、账号初始凭据与首次改密、管理员页面路由切换/Mock 回退、设置/班级/课程/用户持久化（后端 31 项） |
| `9aa0626` | BFF 审查 P1 修复：首次改密服务端强制拦截/仅改密清标志/普通改密当前密码、课程只允许已发布↔OFFLINE、凭据下载与 CSV 公式中和、前端首登刷新恢复 |
| `1888abd` | 课程状态幂等审计修复；旧 `GET /v1/admin/courses?status=OFFLINE` 过滤白名单 |
| `9bcc6b0` | 教师核心 BFF：`/v1/bff/me/context`、教师 home/profile/classes/analytics 读接口与 tasks/profile/notice/export 写接口，V14，前端会话真实班级/孩子 hydrate、显式 classId；后端 32 项 |
| `b2f50e0` | 教师 BFF 复核修复：名册用真实 REVIEWED 状态、只聚合本人创建作业、成绩按满分百分制归一；待办审计、done 标签、导出仅 ack、context 校验学校，跨教师/20分制测试通过 |
| `7fab80d` | 教师备课/作业/题库 BFF：V15、lessons/homework/question-bank 读与 lessons/create、basket、paper 写接口，三页切 BFF（32项测试） |
| `474b070` | 教师扩展复核修复：因前端创建作业无题目，明确 422 拒绝无题 PUBLISHED；课程行锁编号、真实课程状态/年级响应、移除占位分类、题库提示不声称生成可下载试卷 |
| `1359b72` | 教师社区/消息/直播边界：已发布帖只读、点赞、发帖先审后发，班级广播写学生真实通知，私信/直播接口明确501；三页切 BFF |
| `f40be2b` | 教师社区审查修复：未建模分类仅保留教案分享并校验正文≤10000、点赞/取消赞分审计且仅变化留痕、广播支持 classId 消除同名班歧义 |
| `743ff69` | 教师收尾：社区已发布只读/审核发帖/点赞、消息广播真实通知与未接入501、直播离线壳/501；教师全部视图 BFF |
| `864e87c` | 学生核心 BFF：V16 学生偏好/笔记，profile/home/courses/course-detail/classroom/notes/unbind，五页切 BFF（33项测试） |
| `a94aa42` | 学生 BFF 复核修复：完课指标包含已完课 enrollment、未选课课时 locked、课堂返回 courseId/lessonId 并按 lessonId 存笔记、审计只记接受字段、解绑覆盖未来失效绑定 |
| `7496a8c` | 学生课表/请假/成长/工具/探索 BFF，V17 请假表，真实请假写入与诚实空态，四页切 BFF |
| `6440384` | 家长核心 BFF：按绑定孩子受限的 children/home/report/schedule 与真实请假，三页切 BFF，报告不冒充AI生成 |
| `356a854` | 家长审查修复：报告仅累计口径、移除周/月误导切换与“考试0条”改未接入；V18 单条PENDING唯一约束+捕获409；请假统计全量COUNT、停用学生账号不再可见。 |
| `984036c` | 家长资料/通知偏好/作品集 BFF，V19 家长提醒偏好；无数据作品集诚实空态，两页切 BFF |
| `409ee42` | 家长资料审查 P2 修复：弹窗明确本机编辑不同步账号/不代表手机绑定；joined 月份按 Asia/Shanghai 由 Java 计算，不再依赖 DB UTC DATE_FORMAT |
| `b577ffa` | 家长孩子设置 BFF：V20 权限偏好持久化、校验/审计/回读；绑定码与绑定明确501；ChildView切BFF |
| `e0b4909` | 孩子中心审查 P2 修复：共同监护人编辑/主要监护人/移除/邀请全部持续提示为本机演示，不通知其他家长、不改变真实授权 |
| `492dbd4` | 家长消息BFF：绑定孩子空会话+明确未接入提示，send/meeting 501，MessageView切BFF；独立审查通过，全量34/34 |
| `dc2cad5` | 家长安全偏好视图+教育内容边界，两页切BFF；安全遥测未接入，无假设备管控 |
| `e3949fe` | 家长安全/教育审查 P1 修复：教育空态尊重后端不再展示虚构演示文章；安全页常驻仅偏好警告并去掉生效断言；alertsTag渲染修正 |
| `dc3907c` | 家长健康/费用BFF：健康数据/预约未接入、账单/支付未接入501，两页切BFF；全部家长页面切BFF |
| `d1eb74c` | 健康/费用审查修复：FeesView noPaymentBackend 显示“暂无真实账单数据”而非绿色“已结清”，统计/筛选不显示假0且不合并本机演示办理记录；HealthView “未接入”用中性样式、无happy吉祥物、常驻不提供诊断提示 |
| `5258b48` | 学生社区/消息/直播/作品集边界：四GET空态、交互写接口501、LiveView明确未接入，四页切BFF |
| `8d723f9` | 学生社区/消息/直播/作品集审查修复：MessageView 先展示服务端未接入提示并隐藏可发送聊天壳；社区文案不宣称本机保存；作品集空记录禁用下载并显示未接入提示；community 写操作按动作拆分幂等scope |
| `1772444` | 学生作业/提交/练习未接入边界：GET unavailable空结构、提交撤回501、三页切BFF提示；AiTutor保留已有真实接口 |
| `6270da4` | 学生作业边界审查：submit/withdraw 分别使用独立幂等scope；独立审查通过，全量34/34 |
| `c403a67` | 学生真实作业读取：复用 AssessmentQueryService 映射真实作业/提交/批改到 BFF 契约；文件上传/网页提交仍明确未接入 |
| `c017748` | 真实作业读取审查修复：回执明确来自学校记录、撤回按钮禁用且标未接入、studentNote不再误称教师评语、映射真实attachmentKey、urgent统计使用真实值 |
| `0829638` | 学生真实社区读取与点赞：复用治理已发布POST同校映射，真实like/unlike+审计，CommunityView服务端更新；其它社区写仍501 |
| `58abd89` | 学生社区审查修复：真实已发布帖子统一改中性“校园动态”分类，不再全部误称学习笔记；mine/并发点赞等低优先限制已记录 |

代码审查按里程碑由独立子线程只读完成，审查发现会回到主线程修复并重跑测试；本文件后续提交的文档不改变业务行为。逐时间记录的功能、原因、bug、审查发现与验证证据见 [`docs/DEVELOPMENT_LOG.md`](docs/DEVELOPMENT_LOG.md)。

## 9. 下一步建议

1. 先按前端 2026-12-22 发布逐屏验证真实接口；学生作业后端已支持逐题文字提交/撤回，前端提交页仍需按逐题文字契约切换（见根目录 `前端问题清单.md`），其余未接入页面继续按缺失 BFF 补齐。
2. 真实文件/图片上传（预签名）、OCR 队列仍待接入；当前 `attachment_key` 已预留但在 BFF 文字提交流程中会明确拒绝非空文件/附件字段，不提供假上传端点。
3. 在管理员后台 `/admin/ai` 配置真实 API Key（Key 只密文保存）；上线前用沙箱/免费小额度实测 Agnes 模型名与视频参数；其他供应商请实现新 Provider 或加入允许列表并保留限流/隐私/审计/强制人工复核，不得自动发布模型输出。
4. 真实上线前补：密钥管理、HTTPS、CORS 限域、Cookie 安全、数据加密/脱敏、备份恢复、监控告警、等保和未成年人信息合规评审。
