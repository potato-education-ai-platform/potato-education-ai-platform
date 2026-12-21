# 马铃薯教育 AI 学习平台 · 后端 MVP

这是 `potato-education-ai-platform` 仓库中的后端工程（`server/`），依据项目前期概要设计、详细设计以及[后端搭建方案分析](../../后端搭建方案分析.md)实现。当前是 **可运行、可测试的 MVP**，不是 50 个页面的完整业务后端，也没有把当前静态前端切换到真实 API。

## 1. 当前已实现

| 能力 | 已落地内容 |
| --- | --- |
| 工程基础 | Java 17、Spring Boot 3.5、Maven、Spring MVC、Spring Security、Spring JDBC、Flyway、Actuator、JUnit 5 集成测试 |
| API 基础 | 统一 `code / message / traceId / data` 返回；统一异常处理；`X-Trace-Id`；`MPE-*` 错误码；`/v1` 路径；正确使用 HTTP 状态码 |
| 真实认证 | BCrypt 密码哈希；不透明随机访问令牌（数据库只存 SHA-256 摘要，30 分钟）；HttpOnly 刷新 Cookie（7 天）；刷新令牌轮换，检测到旧令牌重放时撤销后续整条会话链；退出撤销；5 次失败锁定 10 分钟；并发请求下用行锁保证计数不丢失 |
| 权限隔离 | 登录时必须选择账号具备的角色，**仅当前 `activeRole` 生效**；教师只能访问自己在该班任教学科的作业及提交，班主任身份的数据范围也按其学科任教学关系；学生只能读写本人数据；家长只能查看有效绑定的孩子；管理员只列本校用户 |
| 组织种子数据 | 演示学校、两个班级、三名学生、两名教师、两名家长、管理员、任教学关系、家长绑定、两个知识点、两道数学题 |
| 作业主链路 | 教师查看题库 → 发布班级作业 → 学生查看作业并逐题提交 → 教师查看待复核列表并逐题评分 → 正式成绩回写、错题记录、审计记录、Outbox 事件 |
| 持久化幂等 | `Idem-Key` 必填；按“账号 + 用例 + key”持久化；请求哈希不一致返回 409 `MPE-03-410`；失败事务回滚后同 key 可重试；重放返回首次业务结果 |
| 异步与报告 | 事务性 Outbox；后台 Worker 轮询；默认首次失败后额外重试 3 次，分别使用 1/5/15 分钟三档退避，第 4 次失败进入 `DEAD`；失败记账用行锁重读当前重试次数；`SUBMISSION_CREATED` 与 `SUBMISSION_REVIEWED` 事件都幂等 upsert 学生报告，提交后 `submittedCount` 即更新，复核后更新 reviewed/成绩指标；学生、已绑定家长可读报告 |
| 课程与学习 | V4 课程表/课时/选课/课时进度/课程审核；教师创建自己课程与课时、提交审核；管理员仅审核本校课程（通过发布/拒绝，教师可修改重提）；学生仅浏览本校 PUBLISHED 课程、选课、更新逐课时不回退进度（播放位置不超时长）、查看逐课时/整体进度并在全部完成时完课 |
| 内容治理与管理读模型 | V5 通用内容先审后发：学校成员提交 POST/COMMENT 进入 `PENDING_REVIEW`；仅本校管理员可查询审核任务并 APPROVE→PUBLISHED 或 REJECT→REJECTED（条件更新防重复裁决）；作者/本校管理员看详情，学校成员读已发布流；管理员可读本校概览统计与按动作筛选的审计日志 |
| 通知与社区 | V7—V9 站内通知及未读/已读接口；课程/内容审核结果同事务通知作者。本校已发布帖子流、已发布评论列表、评论（两入口统一）必须关联本校已发布 POST 并限2000字，先审后发且由 V8 CHECK 兜底；点赞按用户唯一、重复赞/取消自然幂等，查看者得到 `likedByMe`、帖子含点赞数/已发布评论数；通知收件箱/未读专用索引 |
| AI 适配与评测 | V10—V11 供应商无关 `AiProvider` + 明确标注 `LOCAL_RULE_DEMO/NOT_A_REAL_LLM` 的本地确定性适配器（不联网、不伪造大模型答案）；学习助手调用保存问题 HMAC-SHA256 摘要（可配置服务端密钥）/结构化步骤/低置信度/安全标记与耗时，不保存问题原文；同账号每分钟默认10次限流用独立配额锚点行锁保证并发原子、Idem-Key、审计；Provider 返回 null/空白/超长/缺人工复核标记时合同校验失败并记录 FAILED；任何 AI 回答强制人工复核，所有者可把成功的 AI 草稿提交 governance 审核且最多一次，不会自动发布；管理员可运行本地适配器契约评测并留存逐用例结果（不代表模型质量） |
| 安全与审计 | 审计日志覆盖作业创建/提交/复核、课程创建/课时创建/提交审核/审核通过/拒绝、选课、进度更新、内容提交/审核通过/拒绝；管理员可查询本校审计日志；通知只能收件人本人读/已读，社区内容仅同校已发布可见；密码/令牌不写日志；刷新令牌只在 HttpOnly Cookie；演示种子默认关闭；空密码/空答案校验；不暴露学生参考答题内容 |
| 数据库 | Flyway V1—V11：身份、组织、课程与学习进度、作业、提交、复核、错题、报告、通用内容审核、通知/点赞/评论父关系与完整性约束、AI 调用/评测/配额锚点、幂等、Outbox、审计（含本校查询复合索引）、文件元数据；MySQL 8.0+、InnoDB、utf8mb4 |

### 尚未实现（后续迭代）

- 当前 50 屏前端的真实 HTTP 接入与页面状态切换；目前前端仍是本地演示状态。
- 课程资料/视频仅存对象 key、尚未接入上传与播放服务；管理后台其余写操作（用户禁用/角色授予、班级写操作）；社区关注/通知触发更多事件；无限制私信/家长-教师消息因未成年人安全边界尚未开放；真实大模型供应商接入/凭据管理和第三方机审尚未接入（当前 AI 为本地规则演示适配器，不是真实模型）。
- 真实对象存储上传、OCR、语音、大模型问答、内容审核供应商适配。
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
├── ai/            # 供应商无关 AI 入口、本地演示适配、调用治理、人工复核衔接与契约评测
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

最近一次验证：`mvn test` **27 个测试全部通过**（认证/锁定/多角色/并发刷新竞态、数据范围、作业主链路、幂等过期与清理、报告投影、Outbox 重试与并发死信、课程审核发布/选课/进度及并发回归、内容审核发布/拒绝与并发裁决、通知与社区评论/点赞、AI 本地适配/并发限流原子性/合同校验/评测/人工审核）。测试使用独立库 `mpe_platform_test`，每个用例前 Flyway clean + migrate，不会清空开发库。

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
| `MPE_OUTBOX_ENABLED` | 默认 `true`，定时 Worker 开关；测试 profile 关闭定时器、由测试直接调用处理器 |
| `MPE_OUTBOX_POLL_MS` | 默认 `2000` |
| `MPE_IDEMPOTENCY_CLEANUP_MS` | 默认 `3600000`（1 小时），定时分批清理超过 24 小时的幂等记录 |
| `MPE_BCRYPT_STRENGTH` | 默认 `12`；测试 profile 为 `4` 加速 |
| `MPE_ACCESS_TOKEN_TTL_MINUTES` / `MPE_REFRESH_TOKEN_TTL_DAYS` | 默认 `30` / `7` |
| `MPE_COOKIE_SECURE` / `MPE_COOKIE_SAME_SITE` | 基础默认 `true` / `Lax`；本地开发脚本与本地 Compose 显式设 `false`。HTTPS 部署禁止设为 `false` |
| `MPE_CORS_ORIGINS` | 基础默认空；本地开发脚本提供 `http://localhost:5173,http://127.0.0.1:5173` |
| `MPE_PRIVACY_HMAC_SECRET` | 请求幂等哈希与 AI 问题摘要的 keyed HMAC-SHA256 密钥。**dev/test profile 之外不配置会 fail-closed 拒绝启动**；生产必须设置独立强密钥。轮换会使 24 小时内的旧幂等键重放摘要不匹配，需按运维窗口安排 |
| `MPE_AI_MAX_REQUESTS_PER_MINUTE` | 单个账号 AI 学习助手最近 60 秒调用上限，默认 `10`；并发用 V11 配额锚点行锁原子计数 |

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

## 6. 接口

完整请求/响应、错误码及调用示例见 [`docs/API.md`](docs/API.md)。

核心调用顺序：

1. `POST /v1/auth/login` 获取 `accessToken`（响应体）与 `mpe_refresh`（HttpOnly Cookie）。
2. 后续请求带 `Authorization: Bearer <accessToken>`；写操作额外带唯一的 `Idem-Key` 请求头。
3. 教师 `GET /v1/teacher/questions?subjectCode=MATH` 取题，`POST /v1/teacher/homework/create` 发布。
4. 学生 `GET /v1/student/homework` 查看，`POST /v1/homework/submit` 提交。
5. 教师 `GET /v1/teacher/homework/{homeworkId}/submissions` 查看，`POST /v1/homework/review` 复核。
6. 提交/复核事务分别提交 `SUBMISSION_CREATED` / `SUBMISSION_REVIEWED` Outbox 事件；Worker 异步写 `mpe_report`。学生 `GET /v1/student/report`；家长 `GET /v1/parent/report?childId=<studentId>`。

## 7. 数据一致性与安全要点

- **令牌**：访问令牌为不可预测随机值，数据库只存 SHA-256；刷新令牌在 HttpOnly Cookie，轮换后旧令牌立即失效；刷新令牌查找和替换链遍历都使用 `SELECT ... FOR UPDATE` 当前读，旧令牌被重放（包括与合法刷新并发）时会可靠撤销后继会话链；服务端每次请求从数据库确认会话未撤销、账号有效和当前角色有效。
- **角色**：`activeRole` 是唯一生效角色；用户拥有多个角色时，需选择对应登录入口，不能拿 STUDENT 会话调用 TEACHER/ADMIN 接口。
- **数据范围**：教师发布、查看、复核作业必须存在该班该学科的有效任教学关系；学生提交必须属于当前班级；家长报告必须存在有效绑定；管理员只列本校用户；家长账号没有学校归属，不混入本校用户列表。
- **幂等**：`Idem-Key` 必填、区分大小写并绑定账号/用例/请求；在业务同一事务中插入记录与保存响应；相同 key 不同请求体返回 409。失败事务整体回滚。记录保留 24 小时，过期后同一 key 可开始新的业务动作；`IdempotencyCleanupJob` 定期分批清理从未复用的过期记录。
- **Outbox**：复核记录、成绩、错题、审计、Outbox 同事务（Outbox/Audit 写入强制要求已存在事务）；Worker 先 claim 再执行；处理失败事务回滚 claim，再由独立失败记账事务通过行锁重读后递增重试次数；默认首次失败后额外重试 3 次（1/5/15 分钟），第 4 次失败进入 `DEAD`。
- **报告**：`submittedCount` 统计全部提交，`reviewedCount/earned_total/possible_total/mastery_rate` 只基于已复核提交，`mastery_rate = earned_total / possible_total * 100`（保留 2 位）；提交事件和复核事件均触发投影，投影可重复执行（upsert + version），因此新提交即使尚未复核也会更新提交数。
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

代码审查按里程碑由独立子线程只读完成，审查发现会回到主线程修复并重跑测试；本文件后续提交的文档不改变业务行为。逐时间记录的功能、原因、bug、审查发现与验证证据见 [`docs/DEVELOPMENT_LOG.md`](docs/DEVELOPMENT_LOG.md)。

## 9. 下一步建议

1. 先让前端以真实认证 + 作业主链路替换演示层，验证跨端联调；再按页面逐屏补 BFF 查询接口。
2. 增加文件上传（预签名）、真实 OCR 队列和 AI 适配器；当前 `attachment_key`/`content_text` 已预留提交扩展点，但未提供上传端点。
3. 继续扩充管理后台写操作、社区关注/实时通知；接入真实大模型/第三方机审时实现新的 `AiProvider` Bean，必须保留限流/输入隐私/调用审计/强制人工复核，不得直接自动发布模型输出。
4. 真实上线前补：密钥管理、HTTPS、CORS 限域、Cookie 安全、数据加密/脱敏、备份恢复、监控告警、等保和未成年人信息合规评审。
