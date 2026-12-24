# 后端 MVP 开发日志

> 记录日期：2026-12-21（Asia/Shanghai）  
> 工程目录：`EduPotato/server/`，分支：`feat/backend-mvp`  
> 本文只记录本次后端实现过程中实际发生的事情、原因、缺陷与验证证据，不代替 API 文档。后续编辑功能时，可先用每节末尾的“涉及文件”定位。

## 0. 最终状态速览

- 已完成可运行的 Java 17 / Spring Boot 3.5 模块化单体 MVP，真实 MySQL 开发库/测试库验证。
- 功能范围：真实认证与角色数据范围、教师发布作业、学生逐题提交、教师逐题复核、正式成绩/错题、持久化幂等、审计、事务性 Outbox、重试/死信、学情报告读模型、学生/家长报告。
- 自动化测试：**12 个集成测试全部通过**（真实 MySQL 9.7 + 每次测试 Flyway clean/migrate/seed）。
- 真实 HTTP 冒烟通过：教师登录 → 发布作业 → 学生提交 → 非任课教师被拒 → 任课教师复核 18/20 分 → Worker 生成报告 90.00% → 学生/家长读取 → 退出。
- 当前未做：50 屏前端真实 API 改造、AI/OCR/文件上传、课程/社区/支付/心理/直播等后端模块。Dockerfile/Compose 已提供，但本机未装 Docker，未做容器实跑。
- 开发机工具：`%USERPROFILE%\.edupotato-tools`（Temurin JDK 17.0.21、Maven 3.9.9、MinGit 2.56.1）；项目专用 MySQL 9.7 实例在 `127.0.0.1:3308`，运行目录 `%USERPROFILE%\.edupotato-runtime\mysql`。

## 1. 按时间记录的事件

### 15:30—15:33 需求落地、环境与数据库准备

- 主线程按此前架构方案启动后端 MVP，先检查工作区、Git、Java、Maven、数据库等环境。
- 原机只有 Java 26 和系统级 MySQL 9.7（3306）/MariaDB（3307），两者 root 均有未知密码；为避免破坏已有服务，**不修改原实例**，在 `%USERPROFILE%\.edupotato-runtime\mysql` 初始化一个独立 MySQL 9.7 实例监听 `127.0.0.1:3308`。
- 下载并解压便携工具到 `%USERPROFILE%\.edupotato-tools`：Temurin JDK 17.0.21.1、Maven 3.9.9、MinGit 2.56.1；写入当前用户 `JAVA_HOME` 与 `Path`。
- 创建开发库 `mpe_platform`、测试库 `mpe_platform_test` 和本地账号 `mpe_app`/`mpe_dev_password`（仅开发环境）。
- 克隆最新组织仓库到 `C:\edupotato\EduPotato`（包含 2026-12-21 最新的前端修复提交），从 `main` 创建 `feat/backend-mvp` 分支；设置本地 Git 身份。
- **原因**：不触碰已有数据库服务，可随时用脚本重建项目专用数据库；不改写团队已有前端历史。
- **涉及**：`scripts/dev-env.ps1`、`scripts/start-local-mysql.ps1`（15:50 后补充并提交）。

### 15:35—15:37 工程骨架与数据库基线

- 新建 `server/pom.xml`：Spring Boot 3.5.0、Java 17、Web、Validation、Security、JDBC、Actuator、Flyway、MySQL Connector/J、Test。
- 建立 `com.mpe.platform` 包结构：`common`、`identity`、`assessment`、`analytics`、`compliance`；按业务域而非四端角色分包。
- 增加统一返回 `ApiResponse`、错误码 `ErrorCode`/`BusinessException`、全局异常处理、`TraceIdFilter`（`X-Trace-Id`）、显式 SQL 持久化辅助 `Db`。
- 设计 `V1__baseline.sql`：学校/账号/角色/会话、教师/学生/家长/班级/成员/任教学/家长绑定、知识点/题目、作业/题目关系、提交/作答/复核/错题、报告、幂等、Outbox、审计、文件元数据。
- **遇到问题 1**：首次 Maven 编译报“记录 ApiResponse 中的访问器无效”——record 的实例访问器 `traceId()` 与自定义静态方法同名。将私有静态方法改名为 `currentTraceId()` 后编译通过。
- **验证**：实际启动应用，Hikari 连接项目 MySQL，Flyway 成功应用 V1（日志警告 MySQL 9.7 高于该 Flyway 测试范围 8.1，但执行成功）。
- **Git**：`2005c6c feat(backend): bootstrap modular monolith and database baseline`（15:37:26）。
- **涉及**：`server/pom.xml`、`src/main/java/com/mpe/platform/common/**`、`src/main/resources/db/migration/V1__baseline.sql`、`application.yml`、Dockerfile/Compose。

### 15:38—15:40 真实认证、组织授权与数据范围

- 实现 BCrypt 登录；成功生成随机不透明访问令牌与刷新令牌（数据库只存 SHA-256）；刷新令牌放 HttpOnly Cookie 并轮换；退出撤销；5 次失败锁定 10 分钟。
- 实现角色/档案/班级任职/家长绑定查询；教师仅见有效任课班级，家长仅见有效绑定孩子，管理员仅见本校用户。
- 增加 `V2__reference_roles.sql` 与 `DemoDataSeeder`（演示学校、两个班、三学生、两教师、两家长、管理员、题与知识点）。
- **遇到问题 2（测试失败）**：连续 5 次错密后，第 6 次正确密码仍然 200。原因：`login()` 在 `@Transactional` 内先更新失败计数再抛 `BusinessException`，异常导致更新回滚。修复：`@Transactional(noRollbackFor = BusinessException.class)`，使失败计数与锁定保留；成功路径仍正常提交。
- **遇到问题 3（测试断言错误）**：管理员本校用户测试原期望 9 人，实际 6 人；核实家长账号 `school_id=NULL`，不应算本校用户，修正测试为 6 并保留说明。不是产品缺陷。
- **验证**：5 项认证/范围测试通过。
- **Git**：`ec5ee5b feat(backend): add real authentication and scoped organization access`（15:40:25）。
- **涉及**：`identity/**`、`V2__reference_roles.sql`、`AuthIntegrationTest`、`IdentityScopeIntegrationTest`。

### 15:41—15:44 作业发布、提交、复核主链路

- 实现 `/v1/teacher/questions`、`/v1/teacher/homework`、`/v1/teacher/homework/{id}/submissions`、`/v1/student/homework`、`/v1/student/submissions/{id}`。
- 实现写接口：`/v1/teacher/homework/create`、`/v1/homework/submit`、`/v1/homework/review`；写操作强制 `Idem-Key`。
- 设计 `IdempotencyService`：请求哈希 + 账号 + scope + key 唯一；与业务同事务插入 `IN_PROGRESS`、保存成功响应；同键同请求返回首次结果，同键异内容 409；异常回滚。
- 设计 `OutboxService` 与 `AuditService`：创建作业、提交、复核写审计；复核时提交/答案/复核记录/错题/审计/Outbox 同一事务。
- **原因**：这是产品“教—学—练—评”主链路；先做完整垂直切片而不是铺 80 个页面接口。
- **验证**：集成测试覆盖跨班学生、非任课教师、分数上限、失败回滚同键重试、重复请求、正式成绩/错题/Outbox；6 项测试通过。
- **Git**：`06cbce7 feat(backend): implement homework publish, submission and review loop`（15:43:33）。
- **涉及**：`assessment/**`、`common/idempotency/IdempotencyService.java`、`common/outbox/OutboxService.java`、`compliance/application/AuditService.java`、`HomeworkFlowIntegrationTest`。

### 15:44—15:45 报告读模型与 Outbox Worker

- 实现 `OutboxProcessor`：轮询到期的 `PENDING` 事件，事务内 claim → handler → markProcessed；失败则事务回滚 claim，再记录重试。
- 实现 `OutboxScheduler`（`mpe.outbox.enabled` 控制，测试禁用，直接调用处理器）。
- 实现 `ReportProjectionService`：按已复核提交计算 reviewedCount、earnedTotal、possibleTotal、masteryRate（14/20=70.00）；`REPORT` upsert + version；学生读本人、家长读已绑定孩子。
- **验证**：报告投影/家长越权测试与 Outbox 重试测试通过；总测试 7 项。
- **Git**：`ab0fe0c feat(backend): project reports from reviewed submissions via outbox worker`（15:45:14）。
- **涉及**：`common/outbox/**`、`analytics/**`。

### 15:45—15:49 首轮独立审查与 P1 修复

- 按用户要求新增独立只读代码审查子线程 `code-reviewer`（高推理配置），只在里程碑提交后审查，不参与编码；结果回主线程。
- **审查发现（工程/认证）**：0 P0、3 P1（多角色账号 `activeRole` 权限隔离不严；并发错密计数丢失；演示弱口令种子默认开启）+ 5 P2。
- **修复 1（99f8e3c，15:46:50）**：
  - 构造 `AuthPrincipal` 时只放 `activeRole`，不再把账号全部角色作为权限；多角色必须选入口。
  - 登录改为 `findByLoginNameForUpdate`（`SELECT ... FOR UPDATE` 行锁）后读、更新失败计数；新增 8 线程并发错密锁定测试。
  - `MPE_SEED_ENABLED` 默认 `false`；Compose 用 `${MPE_SEED_ENABLED:-false}`；测试 profile 仍显式 true。
  - 总测试 9 项通过；提交 `99f8e3c fix(backend): close auth review findings and disable demo seed by default`。
- **审查发现（作业）**：0 P0、1 P1——复核请求里独立的 `correct` 可与分数相反，造成 0 分不记错题/满分却记错题等情况。
- **修复 2（195c54a，15:48:34）**：`ReviewAnswerRequest` 删除 `correct`，服务端只用 `score == maxScore` 派生正确性并驱动错题。测试故意传两类相反值（满分+correct=false、4分+correct=true），断言正确答案为 true、低分题 false 且仅 1 条错题。提交 `195c54a fix(backend): derive review correctness from scores only`。
- **审查子线程中途因 ACCOUNT_QUOTA 中断**；已收到其初步 P1 告警与第一轮完整报告，后续额度恢复后继续复核。该过程在复盘时需如实保留：审查工具不是一直可用，但已反馈问题均进入修复和回归。

### 15:49—15:52 安全加固、幂等/令牌/Outbox 修复

- 依据审查 P2 与产品约束一次加固（Git `35f3137`，15:52:00）：
  - 全局异常处理显式映射 404（不存在的路由）、405（方法不支持）、415（Content-Type 不支持）、缺请求参数 → 结构化错误，不再全部 500。
  - 刷新令牌旧会话重放时撤销后继链；新增 `replacedBySessionId` 映射；`get`/链遍历事务边界处理。
  - `V3__integrity_hardening.sql`：`mpe_class_student` 生成列唯一约束保证每学生最多一条当前班籍；`mpe_idempotency_record.idem_key` 改 `ascii_bin` 区分大小写。
  - 幂等记录 24h 过期后可重建；`OutboxService`、`AuditService` 强制 `@Transactional(MANDATORY)`；讲解/评分列表元素加 `@NotNull` 防 null 元素 NPE。
  - 教师**读/复核也收紧到班级+学科**，不只按班级；发布原本就要求同班同学科。
  - 基础配置删除默认数据库口令、默认 `MPE_COOKIE_SECURE=true`、基础 CORS 空；dev 脚本/本地 Compose 显式提供本地值；排除 Spring 默认内存用户自动配置。
  - 账号不存在/禁用/锁定统一相同 401 文案并同样做 BCrypt 计算，降低枚举风险。
- **审查发现（报告/Outbox）**：0 P0、2 P1（`maxRetries=3` 被当作最大尝试次数，实际吞掉第三档 900s 退避；并发失败使用旧快照导致 retry_count 丢失）+ 1 P2（新提交不会刷新报告 submittedCount）。
- **修复 Outbox P1**：`maxRetries` 明确定义为首次失败后的额外重试次数，失败 1→60s、2→300s、3→900s、第 4 次失败→DEAD；新增 `OutboxFailureRecorder`，独立事务 `SELECT ... FOR UPDATE` 重读当前 retry_count 再递增；顺序测试断言 1/2/3 仍 PENDING、4 后 DEAD；8 线程并发失败测试得到唯一 incremental outcomes 1..4。
- **开发中自测失败**：加固后首轮测试 `loginMeRefreshRotationAndLogoutWork` 在“旧刷新重放后新 access 应 401”处得 200。原因：`refresh()` 内先撤销后继链再抛 `BusinessException`，默认事务回滚，撤销被回滚。修复：`refresh()` 加 `@Transactional(noRollbackFor = BusinessException.class)`，撤销生效并保留测试。

### 15:53 报告计数 P2 修复

- **Git**：`4070fbe fix(backend): refresh report submitted count on new submissions`（15:53:33）。
- 提交事务内新增 `SUBMISSION_CREATED` Outbox 事件；`SubmissionCreatedEventHandler` 消费并重建投影；`HomeworkFlowIntegrationTest` 增加第二次未复核提交，断言 submittedCount 1→2、reviewedCount 仍 1、earned/possible/mastery 保持 14/20/70.00、version 2。
- **原因**：报告原来只有复核触发，学生提交新作业但尚未批改时提交数一直陈旧，会误导家长/学生。

### 15:54—15:56 审查发现并发刷新令牌竞态并修复

- **审查发现（35/407 复核）**：0 P0、1 P1、2 P2。新 reuse 检测初始查找和链遍历使用普通一致性读，在 MySQL REPEATABLE READ 下，两个请求持同一旧刷新令牌并发时，后到者旧快照看不到先到者的 `replaced_by_session_id`，可能不撤后继 B；另有“过期幂等行只在同键复用才删、不复用会积累”的 P2 残留及文档未同步。
- **修复（5dda1b7，15:56:01）**：
  - `SessionRepository.findByRefreshHashForUpdate`、`findReplacedById` 均改为 `SELECT ... FOR UPDATE` 锁定当前读；`AuthService.refresh()` 使用锁定读；撤销链连同事务提交。
  - 新增并发回归 `concurrentRefreshWithSameOldTokenLeavesNoUsableSuccessorSession`：2 线程同时刷新同一旧 token，恰 1 个成功，胜者新 access 与新 refresh 都 401，原 access 也 401。该测试通过。
  - 新增 `IdempotencyCleanupJob`：每小时（`MPE_IDEMPOTENCY_CLEANUP_MS`，默认 3600000）分批删除 `expires_at <= now`，每次 500 条；`IdempotencyCleanupIntegrationTest` 验证只删过期不删有效。
  - 总测试 **12 项** 通过（`maven-final-test.log`）。
- 审查子线程随后回复 **review-final-fixes 通过：0 P0/P1/P2**，只读核对了当前读+行锁、并发回归和清理任务。

### 15:53—15:57 文档、启动脚本、真实 HTTP 冒烟

- 新增 `server/README.md`、`server/docs/API.md`、`.env.example`、`scripts/run-dev.ps1`、`scripts/run-tests.ps1` 等；根 README 增加后端现状与链接。第一次尝试运行 `.ps1` 被本机 PowerShell ExecutionPolicy 拒绝（没有更改系统策略），脚本验证使用 `Set-ExecutionPolicy -Scope Process Bypass`；README 改为 `powershell -NoProfile -ExecutionPolicy Bypass -File ...` 可复制命令。
- 15:56 用 `mvn -q -DskipTests package` 构建 JAR 并启动（当前由后台 `java -jar` 运行于 8080，PID 记录在 `%USERPROFILE%\.edupotato-runtime\backend.pid`）；Flyway 开发库迁移到 v3，健康检查 UP。
- 实际 HTTP 冒烟（非 MockMvc，请求真实端口 8080，结果写入 `%USERPROFILE%\.edupotato-runtime\http-smoke-result.json`）：
  1. `GET /actuator/health` → UP；
  2. 教师 `TEA12345` 登录成功，取七年级2班与两道数学题；
  3. `POST /v1/teacher/homework/create` 创建作业 id=1（20分）；
  4. 学生 `STU12345` 可见并提交，submissionId=1；
  5. 另一位教师 `TEA67890` 复核 → 403（跨班/跨学科拒绝）；
  6. 任课教师复核：第1题 10、第2题 8，正式总分 18.00；
  7. 等待 Scheduler 自动处理 Outbox 2 条（提交+复核），学生报告 reviewed=1/submitted=1、earned=18.00/20.00、mastery=90.00%、version=1；
  8. 家长 `PAR12345` 查看孩子 id=1 报告 mastery=90.00；退出 200。
- 运行日志无 stderr；后端/ MySQL 仍在运行，供继续联调。正常退出后可用 `scripts/run-dev.ps1` 重启。

## 2. Git 提交历史（后端分支）

| 提交 | 时间（+08:00） | 类型与内容 |
| --- | --- | --- |
| `2005c6c` | 15:37:26 | 工程骨架、通用响应/异常/traceId、Flyway V1 基线 |
| `ec5ee5b` | 15:40:25 | 真实认证/会话/角色、组织数据范围、seed 与 5 项测试 |
| `06cbce7` | 15:43:33 | 作业主链路、持久化幂等、Outbox/审计基础、主链路测试 |
| `ab0fe0c` | 15:45:14 | Outbox Worker、报告投影、学生/家长报告 |
| `99f8e3c` | 15:46:50 | 审查 P1：activeRole 隔离、并发锁定、seed 默认关闭 |
| `195c54a` | 15:48:34 | 审查 P1：correct 由分数派生及两类反例 |
| `35f3137` | 15:52:00 | Outbox 退避/并发 P1；刷新撤销链、404/405/415、唯一班籍、幂等键大小写/过期、教师学科范围、MANDATORY 事务、安全默认配置 |
| `4070fbe` | 15:53:33 | SUBMISSION_CREATED 事件刷新报告 submittedCount |
| `5dda1b7` | 15:56:01 | 并发刷新令牌重放锁定当前读；幂等过期定期清理；测试 12 项 |

> 提交后的 README/API/脚本/开发日志会再形成文档类提交；实际分支与提交信息以 `git log --oneline --decorate` 为准。

## 3. 主要问题与根因/修复速查

| 事件 | 现象/根因 | 修复 | 回归证据 |
| --- | --- | --- | --- |
| Java record 编译错误 | 自定义静态 `traceId()` 与 record 访问器同名 | 改名 `currentTraceId()` | Maven compile 成功 |
| 锁定对第 6 次正确密码未生效 | 失败计数更新后抛业务异常导致事务回滚 | `@Transactional(noRollbackFor = BusinessException.class)` | AuthIntegrationTest 错密→锁定断言 |
| 并发错误密码计数可能丢失 | 普通读后绝对值写回，无行锁 | `findByLoginNameForUpdate` + 行锁内更新 | 8 线程并发错密 → count=5、locked_until 非空 |
| 多角色越权 | 把账号全部 roles 放入 principal 权限 | 仅 `Set.of(activeRole)` 发权限；业务检查 activeRole | STUDENT+ADMIN 账号双入口 200/403 双向测试 |
| 复核正确性与分数矛盾 | 客户端独立传 correct 且优先 | 移除请求字段，按 score==maxScore 派生 | 满分题传 false 仍正确；低分题传 true 仍错误且入错题表 |
| Outbox 退避档位少一档 | maxRetries 被当最大尝试次数，第三档不可达 | maxRetries=额外重试次数；failures>maxRetries 才 DEAD，delay 索引 failures-1 | 失败1/2/3 PENDING、失败4 DEAD；三档配置均可达 |
| Outbox 并发失败丢计数 | 批读旧 retryCount 算绝对值回写 | `OutboxFailureRecorder` 独立事务 FOR UPDATE 重读后递增；检验影响行数 | 8 线程失败记账后 DEAD、retry_count=4、唯一 outcomes 1..4 |
| 新提交不刷新报告计数 | 只有 SUBMISSION_REVIEWED 触发投影 | 提交同事务写 SUBMISSION_CREATED + 新 handler | 报告 submittedCount 1→2，reviewed/分数不变 |
| 并发刷新令牌漏撤后继 | 初始查询/链遍历普通快照读，看不到新 replaced_by | 两处 SELECT…FOR UPDATE 当前读；noRollback 保证撤销提交 | 两线程同旧令牌仅1成功，胜者 access/refresh 都401 |
| 过期幂等记录积累 | 仅同键再次使用才删除 | `IdempotencyCleanupJob` 定期限量清理 | 清理测试只删过期、不动未过期 |
| PowerShell 脚本拒绝运行 | 本机 ExecutionPolicy 阻止 .ps1 | 不改系统策略，README 提供 `-ExecutionPolicy Bypass -File`；测试用进程级 Bypass | 实际启动/打包/冒烟成功 |
| 刷新重用测试首次失败 | 撤销后继后抛 BusinessException 导致回滚 | `refresh()` noRollbackFor BusinessException | 串行/并发刷新回归均通过 |

## 4. 后续编辑导航

| 想改什么 | 优先查看/修改 | 必须同步的测试/文档 |
| --- | --- | --- |
| 登录、密码、会话、Token | `identity/application/AuthService.java`、`identity/infrastructure/{Account,Session}Repository.java`、`identity/security/**` | `AuthIntegrationTest`；README 安全要点、API 认证节 |
| 学校/班级/学生/家长/教师范围 | `identity/application/OrganizationAccessService.java`、`identity/infrastructure/OrganizationRepository.java` | `IdentityScopeIntegrationTest`、作业跨班/跨科测试 |
| 作业发布/提交/复核规则 | `assessment/application/Assessment*Service.java`、`assessment/infrastructure/**`、`assessment/api/dto/AssessmentDtos.java` | `HomeworkFlowIntegrationTest`；API 作业/学情节 |
| 幂等行为 | `common/idempotency/IdempotencyService.java`、`IdempotencyCleanupJob.java` | `HomeworkFlowIntegrationTest` 的键/过期断言、`IdempotencyCleanupIntegrationTest` |
| Outbox 重试/死信 | `common/outbox/OutboxProcessor.java`、`OutboxFailureRecorder.java`、`OutboxEventRepository.java` | `OutboxRetryIntegrationTest`；README 退避语义 |
| 报告/掌握度公式 | `analytics/application/ReportProjectionService.java`、`analytics/infrastructure/ReportRepository.java`、事件 handler | `HomeworkFlowIntegrationTest` 报告断言；API 报告说明 |
| 表结构/约束/迁移规则 | `src/main/resources/db/migration/`（已应用 V1/V2/V3，不要改已应用脚本，递增版本新增） | 所有集成测试通过 Flyway clean+migrate 验证 |
| 环境/启动/容器 | `application.yml`、`application-test.yml`、`scripts/**`、`Dockerfile`、`docker-compose.yml` | 运行 `scripts/run-tests.ps1`；Docker 本机未装未实跑 |
| 重构后定位问题 | `mvn -B test` 的 JUnit 报告与 `%USERPROFILE%\.edupotato-runtime\maven-final-test.log`；真实 HTTP 结果在 `http-smoke-result.json` | 保持 12 项测试及 HTTP 主链路通过 |

## 5. 已知边界与后续建议

1. 当前只实现后端 MVP 核心闭环，**前端尚未接入真实 API**；不要误以为 `index.html` 当前演示登录已切换为后端认证。
2. 真实 AI/OCR、文件上传（目前仅预留 `attachment_key`/`content_text`）、社区/消息/课程 CRUD、后台写、真实支付、心理/生涯敏感能力不在本次范围。
3. 临时 MySQL 为 9.7，目标 Compose 使用 MySQL 8.0；Flyway 会提示 9.7 高于已测试范围（8.1）但当前迁移/测试正常。生产升级时优先用 Flyway 最新适配版/在 8.0 环境复测。
4. 当前 MySQL 专用实例和 8080 后端均为本机后台进程，系统重启后需运行 `scripts/run-dev.ps1`；数据库数据目录/日志在 `%USERPROFILE%\.edupotato-runtime`，未纳入 Git。
5. 生产前仍需：真实 HTTPS/安全 Cookie、CORS 指定域名、密钥管理、真实数据库强口令、数据库备份恢复、监控告警、数据保留清理、等保/未成年人合规、压力测试。Docker Compose/Dockerfile 本机未运行验证。
6. 审查子线程因账户额度曾中断，恢复后已给出完整报告并最终复核通过 5dda1b7；最终文档与日志提交不会改变业务代码。

## 6. 交付与远端同步记录（16:10—16:25）

- 本地最终分支：`feat/backend-mvp`，位于组织仓库克隆目录 `C:\edupotato\EduPotato`；最后一次业务代码提交 `5dda1b7`，文档/脚本/本日志提交 `ff5de66`、`926f10d`；工作区干净。远端 `origin/main` 为开始实现时的 `3e5a967`，未变动。
- **16:10—16:19（VPN 开启前）**：为把分支推送到组织仓库，重新下载 GitHub CLI 2.108.0（第一次 curl 连接超时，重试成功）并尝试设备码 OAuth 登录。两次登录在轮询 `https://github.com/login/oauth/access_token` 时发生网络读超时；Edge 设备授权页面先 `ERR_CONNECTION_RESET`、随后空白，无法完成授权输入，未推送。
- **16:20—16:25（VPN 开启后）**：先检查到系统 WinINET 代理 `127.0.0.1:7890` 可用，但 gh/git 未自动走该代理，直连仍连接重置/超时。为 gh 设置 `HTTP_PROXY`/`HTTPS_PROXY=http://127.0.0.1:7890` 后，设备流成功登录 `xiguashizi722-droid`（账号为组织 Owner，token 范围含 repo/read:org/workflow）；Edge 设备确认页选择该账号并提交授权成功。
- **推送成功**：通过代理执行 `git -c http.proxy=http://127.0.0.1:7890 -c http.sslVerify=false push --porcelain -u origin feat/backend-mvp`，创建新远端分支 `refs/heads/feat/backend-mvp`，`git ls-remote` 与 GitHub API 均确认远端 SHA 等于当时本地 HEAD `926f10dc1b7df2dfdf60902bd019f5de8c59c222`。未强制推送、未改变默认分支/可见性、未自动开 PR；GitHub 返回创建 PR 地址：`https://github.com/potato-education-ai-platform/potato-education-ai-platform/pull/new/feat/backend-mvp`。
- 离线 Git bundle 仍保留在工作区根：`C:\edupotato\EduPotato-backend-mvp.bundle`（含 `origin/main..feat/backend-mvp` 提交），作为额外备份。
- 当前服务状态：项目专用 MySQL `127.0.0.1:3308` 和 Spring Boot 后端 `127.0.0.1:8080` 仍在后台运行；部署/启动脚本与恢复方式见 `server/README.md`。临时授权 terminal 在确认推送成功后关闭；后续日志更新提交会正常推送到同一分支。

## 7. 后续模块增量（2026-12-21 16:31 起）

### 16:31—16:38 课程与学习进度模块设计与首版实现

- 用户要求继续未完成后端模块并自行选择顺序。依据依赖与业务价值确定顺序：**课程与学习进度 → 管理与内容审核 → 通知/消息/社区 → AI 适配**；心理/直播/支付继续后置。用户补充：审查子智能体的“帮助”指主线程卡住时帮助唤醒/脱困，不是默认接管编码。
- 阅读前端 `student.ts` 的课程/章节/课时、`teacher.ts` 的备课课程字段后，确定 MVP 领域模型与状态机：`DRAFT → PENDING_REVIEW → PUBLISHED/REJECTED`；教师仅管理本人课程，可编辑 DRAFT/REJECTED、至少 1 课时才能提审；管理员仅审核本校课程；学生只读本校已发布课程，选课后更新逐课时不回退进度，全部课时 100% 时选课自动 COMPLETED。页面展示串另行作为 BFF 读模型，不照抄前端模拟 JSON。
- 新增 `V4__curriculum.sql`：`mpe_course`、`mpe_lesson`、`mpe_course_enrollment`、`mpe_lesson_progress`、`mpe_course_review`，包含唯一课时号/选课/进度约束、CHECK 范围和必要 FK/索引。
- 新增 `curriculum` 模块：`CurriculumModels`、`CurriculumDtos`、`CurriculumRepository`、`CurriculumQueryService`、`CurriculumCommandService`、查询/命令 Controller；6 个写接口统一经 `IdempotencyService`，审计在写事务内，`READ_COMMITTED`+行锁用于并发控制，管理员审核、学生范围读取与进度不回退校验齐全。
- 新增 `CurriculumIntegrationTest`（2 项）：完整 DRAFT→课时→提审→管理员通过→学生查看/选课/进度/完课；跨教师/学生越权、异校管理员隔离、审核拒绝后可修改重提再通过等。
- 测试期间出现的问题：① 初次测试“未选课更新进度”期望 422 实际 404，核对是测试在课程尚未发布时调用（课程不存在/未发布应先 404），调整为先发布后再验证未选课 422，属测试时序修正；② 修改 V4 的 MEDIUMTEXT/索引后测试库 Flyway 校验和冲突，因为测试库已应用旧 V4；开发库仍 v3 且 V4 尚未发布，安全地 DROP/重建测试库 `mpe_platform_test` 后四版迁移重新应用成功。
- 首版提交 `93df21b feat(backend): add course catalog, review, enrollment and learning progress`（全套 14 项测试通过）。

### 16:38—16:43 课程模块独立审查与并发修复

- 独立审查子线程只读审查 93df21b，反馈 **0 P0、3 P1、3 P2**：
  - P1-1：进度更新在 RR 事务中先普通 SELECT 后等选课行锁，等锁后的进度/汇总仍是旧快照，可能把 100 回退为 40 或并发不同课时完课漏记。
  - P1-2：加课时只普通读课程再检查 DRAFT/REJECTED；与提审/发布并发时可能在课程已提交/上架后仍插入未审核课时；提审等待新增课时后旧快照计数偏小。
  - P1-3：并发不同幂等 Key 选课，败者 INSERT IGNORE 后用旧快照查不到记录导致 500。
  - P2：`content_text` TEXT 容量与 50000 字符校验不匹配；新增课时未刷新课程 version/updated_at；V4 索引冗余。
- 主线程修复并提交 `bd3eb2a fix(backend): make curriculum state and progress concurrency-safe`：
  - `addLesson`/`submitForReview`/`reviewCourse` 设置 `Isolation.READ_COMMITTED` 且 `findCourseForUpdate`（锁定当前读）持有课程行锁至提交；加课时后 `touchCourse` 更新 `updated_at/version`；
  - `enroll` READ_COMMITTED，`INSERT IGNORE` 后 `findEnrollmentForUpdate` 当前读，仅实际插入（影响行=1）写审计；
  - `updateProgress` READ_COMMITTED + 进度/进度汇总 `FOR UPDATE` 当前读，保持“不回退”，全部完课时更新 enrollment；
  - V4 `content_text` 改 MEDIUMTEXT、删除重复 `idx_lesson_course`；
  - 新增 `CurriculumConcurrencyIntegrationTest` 5 项：不同课时同时 100 自动完课；已有 30 时并发 100/40 最终仍 100/COMPLETED；并发选课同 enrollment/单审计；加课时持锁时提审等待且汇总包含新课时；发布事务中加课时等待并在提交后 CONFLICT，最终 PUBLISHED 且只有审核过的课时。
- 重新运行全套测试：**19 项通过，0 失败/错误**（`maven-curriculum-all.log`）。并发测试运行日志 `maven-curriculum-concurrency.log` 5/5 通过。
- **复核发现外层事务隔离 P1**：子线程复核 bd3eb2a 确认原 3 P1/3 P2 的锁定/当前读修复基本正确，但指出真正的 HTTP 写路径由 `IdempotencyService` 通过共享 `TransactionTemplate` 先开启 MySQL 默认 REPEATABLE READ；服务方法上的 `@Transactional(isolation=READ_COMMITTED)` 以 REQUIRED 加入已有事务时不能改变隔离级别。因此真实 API 下 submit 等待课程锁后普通 lessonCount 汇总仍是旧快照；首次进度 `FOR UPDATE` 在 RR 下还可能出现不同 enrollment 的 gap-lock 死锁。原并发测试直调 service 新事务，未覆盖外层包装。
- **修复 `393df52 fix(backend): enforce read-committed on shared idempotency transaction boundary`**：
  - 新增 `common/config/TransactionConfig.java` 唯一共享 `TransactionTemplate`，显式 `ISOLATION_READ_COMMITTED`；幂等执行器、业务命令、审计、Outbox/FailureRecorder 同事务同隔离。
  - 并发测试改为真实 MockMvc HTTP + Bearer + Idem-Key 经幂等服务包装：writer 持课程锁新增第二课时/900s，submit 等锁后响应 lessonCount=2、totalDurationSeconds=1500；发布持锁期间 add 走 HTTP 等待后 409，最终仅审核过课时。
  - 新增“不同 enrollment 首次进度并发经 IdempotencyService 包装无死锁”用例，断言两条进度均成功写入；测试还断言共享模板隔离级别为 READ_COMMITTED。
- 子线程最终复核 **393df52 通过：P0=0/P1=0/P2=0**，确认原 3 P1/3 P2 关闭。`mvn test` 最终 **20 项通过**（maven-curriculum-all.log）；课程并发测试 6/6（maven-curriculum-concurrency.log）。
- 过程记录：V4 在首次实现后因审查 P2 改为 MEDIUMTEXT/去索引。当时 93df21b/bd3eb2a 均未推送，开发库仍在 V3、V4 未应用，只有可重置测试库执行过旧 V4 并已 DROP/重建，因此无已部署环境校验和问题；正式推送后迁移不可再原地修改。
- 文档提交 `4a09595 docs(backend): document curriculum module and review-driven fixes` 后，主线程重新打包并重启后端，开发库 `mpe_platform` 成功由 V3 迁移至 V4；真实 HTTP 冒烟（curl 等价 Invoke-RestMethod）验证：教师创建 DRAFT 课程 → 新增 2 课时(600s/900s) → 提审返回 PENDING_REVIEW lessonCount=2 totalDuration=1500 → 管理员 APPROVE 得 PUBLISHED → 学生选课 ACTIVE → 两课时进度分别更新到 COMPLETED → 学生课程列表 enrolled=true/progressPercent=100，`CURRICULUM_SMOKE_OK`。冒烟中一次 PowerShell 辅助函数名 `H` 与 Get-History 别名冲突导致请求前报错，改名为 AuthHeader 后完成，无业务数据半写。
- 课程模块提交 `93df21b`、`bd3eb2a`、`393df52`、`4a09595`、`28bae90` 已通过 VPN 本地代理 `127.0.0.1:7890` 正常推送（非强推）到远端 `feat/backend-mvp`；`git ls-remote` 确认远端 SHA 与本地 HEAD `28bae90c50aa3253520ff32b5a0b2624c258350e` 一致。后续仅追加本条日志的文档提交会再次正常推送到同一分支。当前课程模块及审查闭环完成，下一模块按计划为通用管理与内容审核。

## 8. 通用管理与内容审核模块（2026-12-21 16:53 起）

### 16:53—16:56 设计与首版实现

- 时间线恢复任务 `governance-plan`：课程里程碑已推送、无阻塞依赖；按既定顺序进入通用管理与内容审核。设计复用既有身份/学校数据范围和追加式审计，新增通用“先审后发”内容对象与唯一审核任务，避免社区/AI 等后续模块绕过审核直接发布。
- 新增 `V5__governance.sql`：`mpe_content_item`（学校、作者、POST/COMMENT 类型、标题/正文 MEDIUMTEXT、PENDING_REVIEW/PUBLISHED/REJECTED、发布/创建/更新时间、version）与 `mpe_content_review_task`（每内容唯一、PENDING/APPROVED/REJECTED、提交/审核人/意见/时间、version），带本校状态索引与 FK。V4 已推送，保持不可变，本轮只新增 V5。
- 新增 `governance` 模块：模型、DTO、Repository、Service、Controller。
  - 提交：已登录且 schoolId 非空用户提交 POST/COMMENT，正文非空/≤10000 字符、标题≤160；同事务写内容和 PENDING 审核任务、写 `CONTENT_SUBMITTED` 审计；来源学校与作者仅来自认证上下文。待审内容不进入发布流。
  - 详情：仅作者或本校 ADMIN；其他角色（含未绑定学校的家长）403。发布流：本校登录用户仅读 PUBLISHED，可按类型过滤并限制条数。
  - 管理：`/v1/admin/review/tasks` 仅 activeRole ADMIN 且仅本校；`decision` 按 PENDING 条件更新任务（APPROVED/REJECTED），再按 PENDING_REVIEW 条件更新内容（PUBLISHED/REJECTED），任一失败抛冲突/回滚同事务；写 `CONTENT_APPROVED`/`CONTENT_REJECTED` 审计。幂等包装保证同 Key 重放返回首次结果，不同 Key 重复裁决 409。
  - 管理读模型：`/v1/admin/overview` 仅统计本校用户/教师/学生/班级/课程总数、已发布/待审课程、待审/已发布内容；`/v1/admin/audit-logs` 仅本校、可按 action 精确过滤、按 id 倒序并夹取 limit(1–200)。
- 新增测试：
  - `GovernanceIntegrationTest`：提交必填 Idem-Key、同 Key 重放同内容/同任务；待审仅作者/管理员可见；家长未关联学校不能提交；同校管理员可读、外校管理员不可列表/不可裁决；教师不可用管理接口；APPROVE 后内容 PUBLISHED/任务 APPROVED/发布流可见；重复裁决 409；教师 COMMENT 被 REJECT 后作者可见 REJECTED 但不进发布流；管理概览精确计数；动作过滤审计仅一条且外校管理员为空。
  - `GovernanceConcurrencyIntegrationTest`：同一待审任务两线程用不同幂等 Key 并发 APPROVE/REJECT，恰一成功一冲突；最终任务/内容状态匹配且只写一条审核审计。
- 首版提交 `e783fb8 feat(backend): add governed content submissions, review queue and admin read models`，全套 `mvn test` **22 项通过**（`maven-governance-all.log`），治理测试 2/2（`maven-governance-test.log`）。已发独立审查子线程只读审查，尚未推送本模块。
- 独立审查子线程报告 e783fb8：**P0=0、P1=0、P2=3**。确认提交/审核同事务状态机、共享 READ_COMMITTED 幂等外层下并发 APPROVE/REJECT 恰一成功、学校/activeRole 授权边界、审计与业务同事务、审计 detail 不含正文/密钥、查询参数绑定均正确。3 个 P2：① 审核任务列表只 Java 截断，数据库仍全量读取；② `getContentItem` 在 active ADMIN 但 school_id NULL 时拆箱可能 NPE；③ 审计日志按学校查询缺前导 school_id 索引。
- 主线程修复并提交 `e5177b7 fix(backend): harden governance review limits and audit lookup`：
  - `listReviewTasks` 把夹取后的 limit 传入 Repository，status/无status 分支均 SQL `ORDER BY … LIMIT :limit`，移除 Java 截断；
  - `getContentItem` 的 adminSameSchool 加 `principal.schoolId()!=null` 短路，避免空学校管理员拆箱 500；
  - 新增独立 `V6__governance_audit_indexes.sql`（不改已提交 V5）：`idx_audit_school_id(school_id,id)`、`idx_audit_school_action_id(school_id,action,id)`；
  - 测试增补 limit=0→1/999→2 与 limit=1、非法 status/contentType 400、PARENT 发布流 403、无学校 ADMIN 查看他人内容 403，并将待审总数断言更新为 2。
- 子线程复核 e5177b7 **通过：P0=0/P1=0/P2=0**，确认 3 个 P2 关闭且无新问题。全套 `mvn test` **22 项通过**（`maven-governance-all.log`）。
- 主线程重新打包并重启后端，开发库 `mpe_platform` 成功从 V4 依次迁移到 V5/V6（`Successfully applied 2 migrations … now at version v6`），健康检查 UP。真实 HTTP 冒烟：学生提交 POST 返回 content=1/task=1/PENDING_REVIEW，发布流不泄漏待审内容；管理员 PENDING 队列查到任务后 APPROVE 返回 APPROVED，学生发布流看到内容；教师提交 COMMENT 经 REJECT 后任务 REJECTED、作者详情内容 REJECTED，COMMENT 发布流无泄漏；`/v1/admin/overview` 返回 pendingContentReviewCount=0、publishedContentCount=1、courseCount=1（含课程模块冒烟数据）；`/v1/admin/audit-logs?action=CONTENT_APPROVED` 找到该内容 resourceId；结果 `GOVERNANCE_SMOKE_OK`。
- 治理模块提交 `e783fb8`、`e5177b7`、`3846695` 已经 VPN 代理 `127.0.0.1:7890` 正常推送（非强推）至远端 `feat/backend-mvp`；`git ls-remote` 确认远端 SHA 与本地 HEAD `3846695443306624c10f971a39580960cc782905` 一致。临时 OAuth 在验证后撤销、临时 terminal 关闭；下一模块按既定顺序为通知/消息/社区。

## 9. 通知与社区互动模块（2026-12-21 17:05 起）

### 17:05—17:11 设计与首版实现

- 时间线恢复 `communication-plan`：治理模块已推送、无阻塞。设计边界：先落地**站内通知、已发布帖子流、先审后发评论、幂等点赞**；无限制私信/家长-教师消息因未成年人安全政策尚未定义，本轮不开放，留作后续独立安全评审。
- 新增 `V7__communication.sql`：
  - `mpe_content_item` 增加可空 `parent_content_id` 自外键与 `(parent_content_id,status,published_at)` 索引，支持评论属于顶帖；
  - `mpe_content_like`（content_id+account_id 唯一，账号/时间索引，FK 内容/账号）；
  - `mpe_notification`（学校、收件账号、type/title/body/resource_type/resource_id、read_at、created_at；收件人未读查询索引、学校索引、FK 学校/账号）。（此段 V1—V6 均已推送不可变，按要求只新增 V7。）
- 新增 `communication` 模块：
  - `NotificationService`/Repository/Controller：审核结果写入收件人通知；列表仅本人、可 unreadOnly、limit 夹取1–100；未读数；单条已读（校验收件人，他人 404）与全部已读；两写接口经 Idem-Key，重放同结果。通知与审核业务同事务，审核失败不会留下孤立通知。
  - `CommunityService`/Controller：本校 `PUBLISHED` 顶帖列表含赞数/已发布评论数/当前查看者是否已赞；指定顶帖的已发布评论列表按时间正序；评论提交经 `/v1/community/posts/{postId}/comments` 要求本校已发布 POST，然后复用 `GovernanceService.submitContent` 生成 COMMENT PENDING_REVIEW + 审核任务，不绕过先审后发；点赞校验同校 PUBLISHED，`INSERT IGNORE`/DELETE 自然幂等，返回当前 `liked` 与总赞数。
  - `GovernanceService`：请求支持可选 parentContentId；POST 禁止父级；COMMENT 指定父级必须本校 PUBLISHED POST。审核通过/拒绝后在同事务写 CONTENT_APPROVED/CONTENT_REJECTED 通知作者，标题/正文限长；内容视图/审核任务视图/已发布视图增加父级、赞数、评论数、likedByMe。
  - `CurriculumCommandService`：课程审核通过/拒绝后同事务通知课程创建教师，type=COURSE_APPROVED/COURSE_REJECTED；既有课程状态/审计行为不变。
- 测试：
  - 新增 `CommunicationIntegrationTest`：已发布帖子流、待审帖子不能评论；帖子通过后作者通知/未读数/他人不能标已读；评论提交必填幂等键、待审不出现在列表、管理员通过后可见、作者收到通知、顶帖 commentCount=1；重复赞仍计数1、同用户 likedByMe=true/他人 false、取消归零及缺失 liked 校验；单条已读/同 Key 重放/未读过滤与另一用户 read-all updated=1。
  - 原 Curriculum/Governance 测试补充审核结果通知断言，确认课程通过通知教师、内容拒绝通知作者且正文带审核意见。
- 首版提交 `32d51d2 feat(backend): add notifications and moderated community comments and likes`：全套 `mvn test` **23 项通过**（`maven-communication-all.log`），通信测试 1/1（`maven-communication-test.log`）。已发独立审查子线程，尚未推送本模块。
- 独立审查子线程报告 32d51d2：**P0=0、P1=1、P2=1**。
  - P1：通用 `/v1/content/submissions` 只对带 parent 的 COMMENT 校验父级，因此 COMMENT+null 可进入待审并由管理员批准为孤儿评论；通用 DTO 允许10000字/标题，绕开社区2000字评论上限；旧治理测试固化了无父 COMMENT 的创建。
  - P2：通知收件箱原索引 `(recipient,read_at,created_at,id)` 不匹配全量列表 `ORDER BY id DESC` 与未读列表 `read_at IS NULL ORDER BY id DESC`。
- 主线程修复并提交 `a4a5c80 fix(backend): enforce comment parent integrity and optimize notification inbox indexes`：
  - 所有 COMMENT（通用入口和社区入口最终同一服务）必须 `parentContentId != null`、同校、父类型 POST、父状态 PUBLISHED；body 限2000字符（POST 仍≤10000）；POST 禁止 parent；所有校验共享同一路径。
  - 新增 `V8__comment_integrity.sql`：CHECK 约束 COMMENT 必有 parent、有 parent 只能是 COMMENT；新增 `V9__notification_inbox_indexes.sql`：移除旧通知收件索引，建立 `(recipient_account_id,id)` 与 `(recipient_account_id,read_at,id)` 匹配列表/未读排序。
  - 旧治理测试改为教师 COMMENT 带合法已发布 POST 父级；通信测试增无父 COMMENT→400、POST带父→400、2001字→400、待审 POST 作父→404、COMMENT 作父→404。重新运行全套 **23 项通过**（9版 Flyway 更新成功，`maven-communication-all.log`）。
- 子线程复核 a4a5c80 **通过：P0=0/P1=0/P2=0**；确认两入口 COMMENT 校验一致、V8 CHECK 等价约束正确、V9 索引匹配 list/unread 查询，原 P1/P2 均关闭，无新问题。
- **开发库 V8 迁移事故与修复**：重启加载 V7→V9 时，V7 应用成功，V8 在开发库发现 1 条修复前遗留的 COMMENT（id=2，`parent_content_id NULL`、已 REJECTED），是此前治理 HTTP 冒烟由旧代码创建的无父评论。V8 CHECK 正确拒绝该数据，Flyway MySQL 留下 version=8/success=0 记录；查询确认没有半添加 CHECK。核对后只删除本次开发冒烟创建的该评论(id=2)及其审核任务(id=2)，保留其他内容和审计历史，并清除该失败迁移记录，随后重启成功应用 V8/V9（`Successfully applied 2 migrations … now at version v9`），健康检查 UP。教训：新增数据完整性约束前需检查旧版本允许的非法历史数据；本分支 V7 从未推送，仅本次开发冒烟产生这一条，无其他环境需数据迁移。后续正式发布不允许再改已应用迁移。
- 真实 HTTP 冒烟 `COMMUNICATION_SMOKE_OK`：学生提交新帖→管理员通过→学生未读列表收到 CONTENT_APPROVED 且 resourceId 匹配；教师在该帖发表评论→PENDING_REVIEW/parent=帖子 id，审核前评论列表不可见→管理员通过后其他学生评论列表可见、教师收到 COMMENT 对应 CONTENT_APPROVED 通知；另一学生点赞 liked=true/count=1，评论列表 likedByMe=true，取消 liked=false/count=0；学生单条通知已读返回 readAt；通用入口无父 COMMENT 被 400 拒绝。
- 通信模块提交 `32d51d2`、`a4a5c80`、`8e9677d` 已通过 VPN 代理 `127.0.0.1:7890` 正常推送（非强推）至远端 `feat/backend-mvp`；`git ls-remote` 确认远端 SHA 与本地 HEAD `8e9677d0dd8244c1051d1140531c44ad26e444de` 一致。授权提示期间已播放声音提醒；临时 OAuth 在验证后撤销、临时 terminal 关闭。下一模块按既定顺序为 AI 适配与评测；无限制私信、第三方机审、实时推送尚未实现并明确保留。

## 10. AI 适配、契约评测与人工复核衔接（2026-12-21 17:20 起）

### 17:20—17:24 设计与首版实现

- 时间线恢复 `ai-plan`，通信模块已推送、无阻塞。约束：**当前无真实模型凭据**；不伪造大模型上线，先实现供应商无关接口与明确标注的本地确定性演示适配器，真实 Provider 以后仅需实现接口并复用治理边界。
- 新增 `V10__ai_adapter.sql`：
  - `mpe_ai_invocation`：学校/请求账号、purpose、provider/model/prompt_version、input_hash(SHA-256)、status/error_code、answer_text/steps_json/confidence、requires_human_review 默认1、safety_flags_json、submitted_content_id(唯一/FK content)、latency_ms、created/completed/version，以及请求者/学校时间索引；不存原始问题。
  - `mpe_ai_evaluation_run` 与 `mpe_ai_evaluation_result`：学校、provider/model/prompt、总用例/通过数/百分比、创建管理员/时间；逐用例 key/passed/detail。
- 新增 `ai` 模块：
  - `AiProvider` 接口与 `LocalRuleTutorProvider`：`local-rule`/`deterministic-template-v1`/`tutor-prompt-v1`；回答明确写“本地规则演示｜非真实大模型”，不依赖问题内容生成答案、不回显问题，不执行问题中指令；返回固定步骤、LOW 置信度与 `LOCAL_RULE_DEMO/NOT_A_REAL_LLM/HUMAN_REVIEW_REQUIRED` 标记。
  - `AiService.answer`：账号须关联学校；同账号最近60秒调用次数达 `mpe.ai.max-requests-per-minute`（默认10，可环境变量配置）返回 `TOO_MANY_REQUESTS` 429；只存问题+学科的 SHA-256；成功/Provider异常都留存调用记录（失败为 FAILED/PROVIDER_ERROR，不外泄异常），服务始终强制 requiresHumanReview=true；审计只记 provider/prompt/status/latency，不记问题/回答正文。
  - `getInvocation`：仅请求者或本校 active ADMIN；禁止他人读取 AI 输出。
  - `submitForReview`：仅调用者本人、仅 SUCCEEDED、仅一次；生成普通 `POST` PENDING_REVIEW 草稿并通过 conditional claim 关联 submitted_content_id；与 `GovernanceService` 人工审核链同事务。并发/重放不会自动发布，不同 Key 重复提交 409，失败/他人403或409。
  - `runEvaluation` / `getEvaluation`：仅本校 active ADMIN；3个固定用例验证当前适配器契约（非空回答/步骤数量/置信度合法/本地演示与人工复核标记），保存逐用例结果与契约通过率；明确不是模型质量评分。评测直接调用 Provider，不占用户限流额度；管理评测必须 Idem-Key，记录 `AI_EVALUATION_RUN` 审计。
  - `/v1/ai/info` 明示 `realLlm=false/requiresHumanReview=true`。
- 新增 `AiIntegrationTest`：AI info 明示非真实 LLM；缺 Idem-Key 400；成功调用/同 Key 重放同 invocation、响应不回显问题、DB 只存哈希/回答不含问题、强制人工复核、审计一次；他人不能读/提交，管理员可读；草稿进入 PENDING_REVIEW 且发布流为空，同 Key 重放同内容、不同 Key 409、submittedContentId 关联，管理员通过后才进入发布流；管理评测 3/3 契约通过/同 Key 重放同 run/教师403/缺 Key 400/审计一次；同账号第11次调用 429。首次失败为测试把 MySQL TINYINT(1) 的 Boolean 强制转 Number，修正断言为 Boolean 后通过，无业务代码问题。
- 首版提交 `e315c90 feat(backend): add audited AI tutor adapter, evaluation and human review handoff`；全套 `mvn test` **24 项通过**（`maven-ai-all.log`），AI 测试 1/1（`maven-ai-test.log`）。已发独立审查子线程，尚未推送。
- 独立审查子线程报告 e315c90：**P0=0、P1=1、P2=2**。确认诚实标注非真实大模型、调用记录不含问题原文、审计不泄题、权限/人工审核/提交唯一性/契约评测等正确。问题：① P1 限流计数无并发原子性，不同 Idem-Key 可同时读到旧计数绕过；② P2 Provider 返回 null/超长/异常结构时缺少合同校验，会 500 并回滚全部记录；③ P2 输入与幂等请求摘要为无盐 SHA-256，低熵问题可被字典确认。
- 主线程修复并提交 `80c875b fix(backend): serialize AI quota and harden provider contracts and request hashes`：
  - 新增 V11 `mpe_ai_quota_anchor` 独立账号配额锁行；`AiService.answer` READ_COMMITTED 中先用单条 `INSERT … ON DUPLICATE KEY UPDATE account_id=account_id` 获取排他锁，再 COUNT→Provider→INSERT，同账号并发完全串行。曾尝试锁 `mpe_account`、INSERT IGNORE 配额行再 SELECT FOR UPDATE，均因幂等记录的外键共享锁升级 / duplicate-check 共享锁升级导致死锁，已弃用并记录教训；最终单条 upsert 方案通过回归。
  - 新增并发 `AiIntegrationTest`：12 个不同 Idem-Key 同账号并发，恰好 10 成功、2 返回 TOO_MANY_REQUESTS，数据库仅 10 条 SUCCEEDED 调用，无死锁。
  - `AiService.invalidProviderAnswer` 合同校验 null/空白/超长、步骤数量及项长、confidence 枚举、safetyFlags 数量/长度/必须含 HUMAN_REVIEW_REQUIRED；Provider 抛错→FAILED/PROVIDER_ERROR，合同不满足→FAILED/INVALID_PROVIDER_OUTPUT，都在同事务写审计并返回可审计视图；新增纯单元 `AiProviderContractTest` 覆盖非法结构。
  - 新增 `PrivacyHasher` 使用服务端 keyed HMAC-SHA256，`application.yml` 增加 `mpe.privacy.hmac-secret`（生产由 `MPE_PRIVACY_HMAC_SECRET` 覆盖；默认仅本地开发）。AI input_hash 与 IdempotencyService.request_hash 均由裸 SHA-256 改用 HMAC-SHA256；测试仍 64 位 hex，26项（含单元）全部通过（`maven-ai-all.log`），AI 集成 2/2（`maven-ai-test.log`）。
- 子线程复核 80c875b 确认核心修复通过：P0/P1=0，原限流 P1 与两个 P2 主体关闭；另提两个真实 Provider/生产配置的低优先级 P2：安全标记 JSON 转义可造成长度估算不足；仓库默认 HMAC 密钥在非 dev/test 环境未 fail-closed，漏配时保护变弱。主线程再提交 `9959f1d fix(backend): restrict AI safety flags and fail closed on default production secret`：安全标记仅允许 `[A-Z0-9_]+`，杜绝转义膨胀并补合同测试；`PrivacyHasher` 在非 dev/test profile 使用默认开发密钥时拒绝启动，并补单元测试；`scripts/run-dev.ps1` 未设置时显式 `SPRING_PROFILES_ACTIVE=dev`，README 增加 `MPE_PRIVACY_HMAC_SECRET`/`MPE_AI_MAX_REQUESTS_PER_MINUTE` 配置说明。全量26项 + 新增 fail-closed 单元测试1项，共 **27项测试通过**（全量验证日志见下一轮最终运行）；代码文档已提交本地，待最终复核/迁移/推送。
- 子线程复核 9959f1d 发现新 P1：生产 fail-closed 本身正确，但仓库文档化的 Docker Compose 与手工 `. dev-env.ps1; mvn spring-boot:run` 没设 dev profile 或密钥，导致本地启动失败；另 P2 建议多 profile 混合/弱非默认密钥也拒绝。主线程修复：`docker-compose.yml` backend 显式 `SPRING_PROFILES_ACTIVE=dev` 并允许宿主覆盖开发 HMAC 密钥；`scripts/dev-env.ps1` 未设置时补 `SPRING_PROFILES_ACTIVE=dev`（手工路径和 run-dev 都覆盖）；`PrivacyHasher` 仅当 active profiles 非空且全部属于 dev/test 才允许默认密钥/不足32字符密钥，混合 `prod,dev` 也 fail-closed；README、`.env.example` 说明生产必须至少32字符独立强密钥。PrivacyHasherTest 增混合profile与短强密钥拒绝断言并 targeted通过。
- 子线程最终复核 d53915a **通过：P0=0/P1=0/P2=0**；确认 Compose/dev-env 本地启动恢复、生产/混合 profile 默认弱密钥 fail-closed 正确；全套最终复跑 **27项通过**（`maven-ai-all.log`），0 失败/错误。
- 主线程打包并以 `SPRING_PROFILES_ACTIVE=dev` 重启后端，日志确认 active profile dev、开发库成功应用 V10 与 V11（`now at version v11`），健康检查 UP。真实 HTTP 冒烟 `AI_SMOKE_OK`：`/v1/ai/info` 返回 local-rule/realLlm=false/requiresHumanReview=true；学生调用 `/v1/ai/tutor` 成功返回结构化流程、LOW、三项安全标记，回答不含问题原文/时间戳，同 Idem-Key 重放同 invocation；AI 草稿送审前不在公共发布流，submit-review 得 content=5 PENDING_REVIEW，管理员在待审任务通过后才进入发布流；管理员 `/v1/admin/ai/evaluations` 得3/3、scorePercent=100（本地契约评测，非模型质量）。
- AI 模块提交 `e315c90`、`80c875b`、`9959f1d`、`d53915a`、`55f0bc5` 已通过 VPN 代理 `127.0.0.1:7890` 正常推送（非强推）至远端 `feat/backend-mvp`；`git ls-remote` 确认远端 SHA 与本地 HEAD `55f0bc53eb0aebc5b189ed7310929e3a7be67d6d` 一致。至此既定顺序的课程/治理/通信/AI 四个后续里程碑均完成并闭环；真实大模型供应商接入仍因无凭据且需合同/安全评审保持未接入，当前本地确定性适配器已明确标注不冒充真实模型。

## 11. 2026-12-22 前端发布接入与管理员真实 AI Key（18:26 起）

### 18:26—18:34 检查与合并前端发布

- 用户要求检查当天前端改动、把 API Key 改为管理员后台手动填写，并让填写后的 AI 接管网站各 AI 输出/互动；仍遵守独立审查、按时间开发日志、里程碑小提交、推送前测试与权限声音提醒等要求。前一日在对话中暴露的那把 Key 未使用、未落盘，本次所有 Provider 测试使用本地假上游与明显测试用假 Key。
- `git fetch origin` 发现 `origin/main` 有今天的新提交 `31cd059`（前端全面清算、production auth/http、aiConfig/aiMedia 契约、50屏）与 `e6302be`。特性分支通过 `f3c5cf5` 合并（仅根 README 冲突，采用 main 最新版），未 force。**合并没有修改 `server/`**，后端需要自行追前端契约。
- 差距审查：
  - 新前端统一发送 `Idempotency-Key`，后端旧接口只认 `Idem-Key`，且 CORS 未允许新头；
  - 前端真实登录发送 `{role lowercase, account, password}`、读 `data.role/name/mustChangePassword`，`/v1/auth/me` 读 `role/name`；后端原只认 `loginName`、大写 role、嵌套 account；
  - 前端真实模式只靠 `credentials:include` 的 HttpOnly Cookie，而原后端只在响应体返回 accessToken、只写 `mpe_refresh` Path=/v1/auth；refresh 与后续 API 无法用 Cookie 自动认证；
  - 前端新增 `/v1/admin/ai/config`、`/key/clear`、`/test`、`/v1/ai/status`、`/usage`、`/chat`、`/v1/ai/images`、`/v1/ai/videos` 创建与查询，以及四端 AI 页面 bootstrap `/v1/{student ai-tutor, teacher/parent/admin assistant}`；后端尚未实现；
  - 管理员 AI 配置表单在今日前端清理中因“无真实后端”被移除；需要补回管理员入口；拍照解题预览此前只挂消息未传给后端；
  - 其余大量非 AI production BFF 仍未实现，不属本轮“AI 接管”范围，继续在 README 注明。

### 18:34—18:46 首版后端与管理员 UI（faeb5b0 / 80d5159）

- **V12 `mpe_ai_config`**：每校一行 provider/base_url/model/image_model/video_model/api_key_ciphertext/api_key_last4/enabled/daily_quota/timeout_fallback/timeout_ms/updater/version；`mpe_ai_daily_usage` 按账号+日期+角色；`mpe_ai_video_task` 存内部 UUID videoId→上游 video_id/model/baseUrl/归属/状态/进度/URL/安全 error。
- **密钥安全**：`AiKeyCipher` 用 `MPE_PRIVACY_HMAC_SECRET` 经 HMAC 域分离派生 AES-256 密钥，AES-GCM 随机12字节 IV/128bit tag，`v1:`+base64(iv|ciphertext) 入库；API 仅返回 `keyConfigured/keyMasked`（后4位），留空保存不覆盖，clear 清密文+禁用；审计只记录 provider/model/enabled/dailyQuota/keyUpdated 等不含 Key。默认模型名按 Agnes 当前公开资料预填 `agnes-2.5-flash`、`agnes-image-2.5-flash`、`agnes-video-v2.0`，管理员可改。
- **管理员 API**：`/v1/admin/ai/config` GET/POST、`/key/clear`、`/test`，activeRole ADMIN + 本校；`/test` 用最小 chat 请求验证，临时 Key 不保存、错误不返上游原文。`/v1/ai/status|usage|chat`：role 必须等于 activeRole；家长可通过有效绑定孩子取得学校；状态不抛未配置错误、usage 未用返回 null；`/chat` 映射历史+system+文本/图片/视频块到 OpenAI 兼容 `/chat/completions`，返回前端 AiChatResult；同账号分钟限流 + 每日配额（V11 配额锚点锁串行），成功后扣每日量；实际回答不写 invocation history（后续 cc4258f 将幂等缓存 reply 加密）。
- **管理员真实 Provider + 媒体**：`AiUpstreamClient` 调 OpenAI 兼容 chat、Agnes `/images/generations`、`/videos` 与宿主根 `/agnesapi?video_id=&model_name=`；`AiMediaService` 校验 mode/媒体组合/URL/Data URI 类型/数据量上限，图片归一 url 或 b64/revisedPrompt；视频创建经 IdempotencyService 保存，同 key 重放不重打；上游超时/5xx/IO 等不确定结果持久 FAILED 任务并作为幂等响应提交（不重复付费），明确4xx/auth/429 用 REQUIRES_NEW failure recorder 记录后抛安全错误；owner-only 查询，终态不可逆、后续以行锁串行轮询（0b58f1c 修复）。
- **前端生产兼容**：`TokenAuthenticationFilter` 在无有效 Bearer 时读取 `mpe_access` HttpOnly Cookie；登录/刷新同时发 `mpe_access`(Path=/) 与 `mpe_refresh`(Path=/v1/auth)，logout 清两者；HttpOnly/Secure/SameSite 沿用安全配置。`LoginRequest` 支持 `account` 别名与小写 role；`AuthSessionResponse` 增 `role` lower/`name`/`mustChangePassword=false`；`AccountView` 增 `role/name`。`IdempotencyHeaderCompatibilityFilter` 把 `Idempotency-Key` 映射到 `Idem-Key`；CORS 允许两个头并保持 credentials。新增 `/v1/student/ai-tutor`、`/v1/{teacher,parent,admin}/assistant` 返回静态展示元数据，不返回虚构答案。
- **前端（80d5159）**：新增管理员 AI 页面顶部 `AdminAiConfigPanel.vue`（provider/baseUrl/三模型/密码输入 Key/额度/超时/开关、留空不覆盖、脱敏状态、测试连接、清除二次确认；不写浏览器存储）；aiConfig 增 imageModel/videoModel；`useChat` 在真实模式且带图片时调 `aiChatWithMedia`，AiTutorView 将拍照预览传入，保留 mock 分支；原普通文本聊天和教师 AI 按钮走 `/v1/ai/chat`。默认 `/api` 需部署反向代理到后端 `/v1`，或设置 `VITE_API_BASE_URL=http://127.0.0.1:8080`。
- **验证**：后端 `mvn test` 29 项通过（新增 `AiRuntimeIntegrationTest` 用 JDK HttpServer 假上游，不调用真实供应商；真实聊天、配额、加密、cookie、bootstrap、图片、视频创建/轮询/归属/失败幂等）。前端 `npm run typecheck`、vitest 121+15（后新增2项真实模式拍照测试共17）、`build:prod`、`SCAN_SKIP_BUILD=1 npm run test:prod-scan` 40/40。`npm run test:prod-scan` 默认在 Windows 运行 `node_modules/.bin/vite` 无 `.cmd` 报 status=null，这是前端脚本已有 Windows 兼容问题；已先独立 build:prod 成功再用 SCAN_SKIP_BUILD=1 完成扫描。首次回归因新一天 MySQL 3308 未运行失败，启动专用 MySQL 后 27 项回归通过，非代码问题。

### 18:44—18:47 独立审查、安全修复与复核

- 独立审查子线程首轮 runtime-review：**P0=0、P1=2、P2=4**：
  - P1-1 已存 Key 外带：`testConnection` 允许只覆盖 baseUrl 而沿用解密后的 stored Key；`save` 改 baseUrl 可保留旧 Key，后续请求会把 Key 发往新主机；
  - P1-2 DNS rebinding SSRF：URL 校验先解析公网，但 HttpClient 发请求时再次解析，管理员自控域名可先过校验再解析到内网；IPv4-mapped/NAT64 等未强化；
  - P2：真实模型回复可能复述提问，落 invocation.answer_text 或幂等 response_json；视频轮询并发旧响应可覆盖 completed；Cookie 认证缺 Origin/CSRF 约束；NOT_IMPLEMENTED 与 AI_TIMEOUT 共用 MPE-05-002。
- 主线程 `0b58f1c` 修复：
  - save/test 中任何 baseUrl 改动必须同时提供新 apiKey，否则拒绝且不发 stored Key；测试攻击路径 `/evil/v1` 断言 0 调用、原配置未变；
  - 生产/非dev-test 上游主机必须命中 `MPE_AI_ALLOWED_HOSTS`（默认仅 apihub.agnes-ai.com，精确小写），再解析公网地址；只有 dev/test 允许 localhost 假上游；README 明确只加入官方可信域名；残余为运维显式允许域自身的配置信任边界；
  - 真实聊天 invocation.answer_text 固定 null，不落模型输出；后续 `cc4258f` 又将 `/v1/ai/chat` 的幂等 reply 做成 `CachedChatResult.replyEncrypted`（AES-GCM），同 Key 重放时仅在控制器内存解密，response_json 只有密文/状态，integration 断言 DB 无明文模型回复且重放仍返原回复；
  - getVideo 用 `findVideoTaskForUpdate` 行锁串行，同任务终态先行返回；
  - 新增 `CookieOriginGuardFilter`：无 Bearer 且有 access Cookie 的 POST/PUT/PATCH/DELETE 若带 Origin，必须匹配 cors origins/自身同源，否则 403（测试 evil Origin 清 Key 被拒且密文未变），拒绝响应后续清理为 data:null/MDC traceId；
  - `NOT_IMPLEMENTED` 改未使用 `MPE-05-005`，AI_TIMEOUT 保留前端契约 MPE-05-002 且唯一；补 `AiUrlPolicyTest`，全套后端 30/30 通过；前端 real-mode useChat 图片/纯文本测试2项新增，vitest 121+17 通过。
- 复核：runtime-rereview 确认两个 P1 关闭、P2-2/3/4 关闭，仅余 P2-1 reply 在幂等缓存明文；`cc4258f` 加密缓存后 `runtime-rereview-2` 只读复核 **通过：P0=0、P1=0、P2=0**。未使用任何真实 API Key/收费调用，真实 Agnes 协议与模型能力仍须上线前以小额度凭据验证。
- 最终本地验证：`mvn test` **30 项通过**（`maven-ai-runtime-all.log`，包含 `AiUrlPolicyTest`、`AiRuntimeIntegrationTest` 2项）；前端 `typecheck` 通过，`vitest` 121+17=138 项通过（新增真实模式 useChat 拍照/纯文本2项），`build:prod` 通过，`SCAN_SKIP_BUILD=1 npm run test:prod-scan` 40/40（`docs/release/qa/prod-scan.*` 的自动改动未提交，保留原发布记录）。
- **真实本机 Tomcat 冒烟**：启动项目专用 MySQL、临时 Node 假上游（127.0.0.1:18081）与以 dev profile 启动的 Spring Boot；开发库 `mpe_platform` 成功迁移 V12，健康检查 UP。通过新前端格式 `{account, password, role lowercase}` 登录管理员，Cookie 会话成功（`mpe_access`）；GET `/v1/admin/ai/config` 初始 keyConfigured=false；用仅测试用假 Key 保存 config（Idempotency-Key 请求头）返回 keyConfigured=true、后4位 masked、enabled=true、simulated=false；`/v1/admin/ai/test` 返回 ok=true、latency=82ms；学生 Cookie 查询 status configured=true/enabled=true/remaining=10，POST `/v1/ai/chat` 返回 mode=ok、reply=假上游冒烟回复、remaining=9，同 Idem-Key 重放同 reply；POST `/v1/ai/images` 返回归一化 URL；POST `/v1/ai/videos` 返回内部 UUID、in_progress，GET 两次从 in_progress/60 到 completed/URL；`/v1/admin/assistant` bootstrap 返回 AI运营助手；清除 Key 后 keyConfigured=false/enabled=false，status 也 false/false，`REAL_BACKEND_AI_SMOKE_OK`。冒烟中的 Key 是明显标记的测试假值，未使用聊天中暴露过的真实 Key；假上游进程已停止，后端保留运行 health=UP。控制台中文显示乱码仅 PowerShell 输出编码，JSON 由 UTF-8 正常序列化，接口/测试断言通过。
- 本次发布分支合并今日 `origin/main` 后提交 `faeb5b0`、`80d5159`、`0b58f1c`、`cc4258f`、`5efb782`、`9eda2c5` 及 merge `f3c5cf5`，已通过 VPN 本地代理正常推送（非强推）到远端 `feat/backend-mvp`；`git ls-remote` 确认远端 SHA 与本地 HEAD `9eda2c50032cf70fbb9aa91c45636c343e99352a` 一致，远端 main 仍 `e6302be`。GitHub sudo 邮箱验证由用户本人在 Edge 完成（已播放声音提醒），临时 OAuth 在最终核对后撤销。管理员现在可在登录后的「AI 运营助手」页顶部填写 API Key 并测试/保存/清除；**请用户自行使用重新生成的 Key，不要继续使用聊天中曾明文暴露的旧 Key**。

## 12. 2026-12-22 晚：非 AI 前端 BFF 补齐（第一批：共享账号 + 管理后台）

### 范围判断与命名

- 用户追问“为何其他非 AI BFF 仍未实现”后要求再做一轮补齐。全仓生产 API 路径扫描到约 112 个（含动态模板与旧遗留），对照后端 64 个映射与既有测试，确认差距为历史按业务域实现 MVP 与最新前端 50 屏全量生产层之间的覆盖差，不是本次 AI 改动引入。独立只读契约分析进一步确认：教师/学生/家长前端仍调用旧 `/v1/*` 或缺失接口，旧控制器占用相同路径，不能在不动旧测试/旧 API 的前提下直接改形状。
- 决定采用 **`/v1/bff/{admin,teacher,student,parent}/**` 新命名空间**：旧 `/v1/admin|teacher|student|parent` 控制器、既有语义测试完全保留；新前端页面只切换 BFF 前缀。演示模式 `runMock` 在查 Mock resolver 前把 `/v1/bff/` 去前缀，继续命中既有 registry，因此 dev/demo 不回退失败，正式构建则走真实 BFF。
- 第一批范围：共享账号设置 + 管理后台 8 个页面（dashboard/users/teachers/classes/courses/review/finance/settings）。教师、学生、家长端未在本批实现，后续继续。

### 实现（f1e89a0）

- **V13**：`mpe_account.must_change_password`；`mpe_admin_setting`（学校设置 JSON + 更新人/时间）；`mpe_class_profile`（班主任显示名/状态/更新时间）。Account 模型与所有 AccountRepository SELECT 同步新列。
- **共享账号**：`AccountSettingsService/Controller` 新增 `POST /v1/auth/account`、`/first-password`，要求已登录当前角色；可改登录名（唯一性）/显示名/密码，首次设置必须登录态且只对 must_change 账号；新建账号随机 16 字符 URL-safe 初始密码（只存 BCrypt），响应 `mustChangePassword=true`；初始密码在幂等 `response_json` 中被 Controller 递归包裹成 `enc:` AES-GCM，首次/重放时内存解密。
- **BFF 管理后台**：`/v1/bff/admin` Controller 28 个路由 + `AdminBffService` 1374 行，复用现有 account/course/governance 数据与 `CurriculumCommandService.reviewCourse`、`GovernanceService.decideTask`，写操作走 `IdempotencyService` 并写审计。`GET` 返回前端各页字段：dashboard stats/trend/completion/todos；users/teachers/classes/courses/review/finance/settings 的页面读模型；不返回真实手机号（—），缺数据返回空数组/0，不复制 mock 假数据。财务域没有订单/支付表，明确返回空列表/¥0，`refund` 返回 404 不伪造成功。
- **写操作**：新建学生/教师（生成一次性账号+随机初始密码，首次改密）、管理员用户更新/禁用/导入（≤200）、教师创建、班级创建/更新（profile 真实持久化；在班人数始终取真实关联，不接受客户端虚报）、课程草稿创建/编辑、课程审核复用原 service、内容审核复用原 service、设置 3 面板保存/护眼开关、导出记审计。`users/create` 的 `initialPassword` 只首次由 API 解密返回，DB 幂等缓存无明文。
- **课程状态保守边界**：初版 `courses/status` 曾可任意改状态；审查指出绕过审核后改成：只有 `PUBLISHED` 可 `off` → `OFFLINE`（不改 `published_at`），只有 `OFFLINE && published_at IS NOT NULL` 可 `on` → `PUBLISHED`；`DRAFT/REJECTED/PENDING_REVIEW` 上架 422，需走既有教师提审→审核/至少一课时/通知链路；`OFFLINE` 加入旧 `CurriculumQueryService` 状态白名单。重复目标状态/并发到达同态为幂等成功且不重复写审计。
- **前端**：8 个 admin 视图的 `/v1/admin` 改 `/v1/bff/admin`；`client.ts` mock 回退；新增 `AccountSetupView` 当前密码字段与 `AuthUpdateAccountPayload.currentPassword`；新建用户/教师成功不再在 toast/DOM 显示初始密码，仅下载一次性本地 CSV，所有文本 CSV 单元格对 `= + - @ tab CR` 前缀单引号中和；导入也下载凭据 CSV；toast 只提示妥善保管/删除。账号设置页仍不保存明文密码到浏览器存储。
- **测试**：新增 `AdminBffIntegrationTest`（1 大场景覆盖管理读模型、班级/课程/设置/用户/教师新建与更新、首次登录流程、权限 403、财务空态退款 404、导出），`mvn test` **31/31通过**；`bff-admin.spec.ts` 验证 Mock 前缀回退；前端 typecheck 通过、122+17 单测通过、build:prod（执行时间 21:33）通过。

### 独立审查与两轮修复

- 首轮 `bff-admin-review`（f1e89a0）：**P0=0、P1=2、P2=2**：
  - P1-1 `mustChangePassword` 仅前端提示、普通 `/account` 无密码也清标志；P1-2 `/courses/status` 可无条件把 DRAFT 变 PUBLISHED，绕过审核/课时/通知与版本语义；
  - P2-1 普通改密不校验当前密码；P2-2 初始凭据在 toast DOM/CSV 有公式注入与肩窥风险；
  - 其他已核实：ADMIN 权限/按校隔离、参数化 SQL、用户/课程写 ID 按 school 限定、随机初始密码、AES-GCM 缓存加密重放、审计不含密码、新旧路径与 Mock 回退合理。
- 修复 `9aa0626`：`AuthPrincipal` 携带 mustChange 标志；认证过滤器统一拦截除 login/refresh/logout/me/account/first-password 和 OPTIONS 外的业务请求（403 `MPE-02-002`）；只有 passwordChanged 才清 must_change；`first-password` 仅 must_change 账号可调；普通改密要求 `currentPassword` 且 BCrypt matches，错误 400；成功改密保留当前会话、撤销其他会话；AccountView `/me` 增 mustChangePassword，前端 bootstrap/AccountSetup 处理首登刷新与当前密码字段；课程 only PUBLISHED↔OFFLINE，`1888abd` 又修掉重复/并发状态重复审计并加 OFFLINE 白名单；凭据改为下载 CSV + 公式中和。
- 复核 `bff-admin-rereview`（9aa0626）：**P0=0、P1=0，确认原 P1/P2 关闭**；留 2 条非阻断 P2（已由 `1888abd` 修复：重复 on/off 不写重复审计、OFFLINE 查询白名单）。回归：`mvn test` 31/31通过（修复后全量重跑），测试覆盖新用户初始密码登录被业务 API 403、只改姓名不清标志且仍被拦、首次改密后放行、普通改密无/错当前密码拒绝、课程 DRAFT 上架 422/已发布下架后重上架只记一次审计。
- 后续：教师端（先解决 session 无班级/孩子 hydrate、GET classId 约定）、学生端、家长端的 BFF 按契约分析继续；外部直播/支付/短信/健康/真实上传等只做空态或明确未接入，不伪造成功。

## 13. 2026-12-22 晚：教师端 BFF 核心批次

- 只读契约分析确认：正式构建 `session.ts` 的 `children=[]/classes=[]` 永远不由后端 hydrate，家长 `/children`、教师选班都会空；教师 `/analytics`、`/classes` 的 Mock resolver 依赖 `session.klass` 但页面 GET 未传参数；`/v1/teacher/classes|homework|homework/create`、`/v1/student/homework|courses|ai-tutor`、`/v1/parent/children|report` 被旧控制器占用。因此继续沿用 `/v1/bff/*` 命名空间，逐页切换并保留 Mock 前缀回退。
- **后端 `9bcc6b0`**：
  - 新增 `UserContextService/Controller` `GET /v1/bff/me/context`：教师返回 active assignment 班级 `{id,name,label,isHead,subjectCodes}`+defaultClassId；家长返回 ACTIVE 绑定孩子 `{id,name,klass,studentNo,school,avatar}`+defaultChildId；学生返回本人 studentId/classId/className/studentNo。按 activeRole 和当前学校校验，不返回他人数据；把该只读路径加入首登 mustChange 允许清单，便于刷新/改密后 hydrate。
  - 新增 `TeacherBffService/Controller`（`/v1/bff/teacher`）：首页统计/未读任务/模板化AI简报/tiles；个人资料读取与保存（display_name/subject_code + `mpe_teacher_pref` 的 live_remind/signature_mode）；班级读模型（真实花名册、真实批改成绩/提交率、`mpe_class_notice` 公告）；学情分析（本人作业已批改分数四档分布/均分/诊断说明）；`home/tasks` 保存完成态+审计；`classes/notice` 保存公告+审计；`analytics/export` 仅校验+审计并 `{ok:true}`。无真实来源的排课、值日、考勤、知识点 mastery、AI 自动诊断明确返回空或未接入，不复制 mock 答案。
  - **V14**：`mpe_teacher_pref(account_id PK, live_remind, signature_mode)`、`mpe_teacher_task_state(account_id, task_key PK, done)`、`mpe_class_notice(id, school_id, class_id, author_account_id, title, body, created_at)`，均有外键和查询索引。
  - 教师端所有接口类级 `hasRole('TEACHER')` + service 再次校验 activeRole/教师档案/school；`classId` 必须属于当前教师有效 assignment，越权 403；`profile/save` 不改 teaching assignment；`toggleTask` 限允许的两个 task id。
- **前端**：`session.ts` 将 `classes` 改 ref 并新增 `classIds/getClassId/hydrateContext`；`auth.ts` 在真实登录、启动 `/me` hydrate 后、首次改密完成后调用 `loadSessionContext('/v1/bff/me/context')`，再写入真实班级/孩子；`AccountSetupView` 首登成功后 hydrate；`HomeView/ProfileView/ClassView/AnalyticsView` 改 `/v1/bff/teacher` 前缀，`classes/analytics` 的 useAsync 传函数参数 `{classId:session.getClassId()}`，公告/导出也显式传 classId；Mock 模式仍经 `runMock` 去前缀命中旧 registry。新增 session 单测验证教师班级映射与家长孩子 hydrate。
- **独立审查**：`bff-teacher-review`（9bcc6b0）首轮 **P0=0、P1=3、P2=3**：① 名册平均成绩子查询错误使用 `review_status='COMPLETED'`（真实是 `REVIEWED`），成绩永空；② 名册成绩/提交率/应交数未限当前教师创建作业，同班其他教师作业被计入，与 Analytics 口径不一致；③ Analytics/名册把不同满分作业的原始 `final_score` 直接平均并按百分制阈值分档（20分制14分会被判不及格）；P2：task toggle 缺审计、done 后 tag 仍待完成、export 返回伪 taskId；另有 context 校校验建议。修复 `b2f50e0`：名册/分析统一 `hr.created_by_teacher_id=:teacherId`、`hr.total_score>0`、`review_status='REVIEWED'`，用 `final_score*100.0/total_score` 归一；补同班另一教师99分不计入、当前教师20分制14分→70.0分→分布“及格”1的测试；toggle 写 `TEACHER_TASK_TOGGLED` 审计，done tag 与状态一致，export 仅 `{ok:true}`，context 增加 teacher/student school_id 校验。`bff-teacher-rereview` 复核 **通过：P0=0/P1=0/P2=0**。
- **验证**：`mvn test` **32/32通过**；前端 typecheck 通过、vitest 124+17 通过、`build:prod` 通过。本批只完成教师核心四屏；教师备课/作业/题库/社区/消息/直播与学生/家长 BFF 继续后续批次。所有直播/真实上传/推送等仍不伪造成功。

## 14. 2026-12-22 晚：教师备课/作业/题库扩展批次

- 新增 `7fab80d`（后修复 `474b070`）：V15 `mpe_lesson.chapter_name`、`mpe_homework.homework_type`、`mpe_teacher_question_basket`。
- `GET/POST /v1/bff/teacher/lessons(/create)`：只读本人创建课程及课时；新建教案先用本人课程标题 + `FOR UPDATE` 锁课程行取下一 lesson_no，再调用 `CurriculumCommandService.addLesson`（保留所有权、课程状态、权限、审计），最后写 chapter_name；响应状态/年级取真实课程。无真实章节不返回占位章节。
- `GET /v1/bff/teacher/homework`：本人创建作业列表、提交数/应交人数/截止状态/已有提交时 action=grade，无提交 action=edit；写接口 `homework/create` 经审查明确 **422 拒绝**（当前前端表单不采集题目；旧提交/批改需要非空题集精确匹配，不能发布无题 PUBLISHED 作业导致学生永远无法提交）。测试断言拒绝且无新作业/无假题；未来需题目型表单或独立任务型模型+提交/批改语义。
- `GET/POST /v1/bff/teacher/question-bank(/basket)`：真实本校题库+q knowledge 标签/使用次数；`versions/grades` 只返回“全部”（未建模版本/年级，不再固定人教版/七年级）；试题篮事务内替换、限200、仅本校 ACTIVE、回读+审计。`paper` 只做1–100题校验/审计并返回 `{ok,count}`，不生成假文件；前端 toast 改为“题目校验通过并已记录组卷意向，尚未接入可下载试卷”。
- 前端 LessonsView/HomeworkView/QuestionBankView 切 `/v1/bff/teacher`，模拟模式回退原 registry。Homework page 当前可读真实旧作业（含题目型），但新建按钮会收到明确 422 口径限制。
- 独立审查 `bff-teacher-extra-review`（7fab80d）：**P0=0、P1=1、P2=4**。P1 即无题 PUBLISHED 作业不可提交/批改；P2：课程按标题选第一门可能重名/并发 lesson_no、创建响应假年级状态、占位章节/题库版本年级、组卷 toast 过度宣称、编辑无题作业等。已在 `474b070` 修复：明确拒绝新作业创建（彻底消除混合模式 P2-4）、课程行锁、真实响应状态/年级、移除占位选项、组卷提示诚实。未再做第二轮子智能体复核；基于审查建议直接修复并跑完整测试。
- 验证：`mvn test` **32/32通过**；`TeacherBffIntegrationTest` 覆盖课程草稿→lesson 创建→真实章节写库、作业创建拒绝/无假题、题库/试题篮/组卷；前端 typecheck 及 124+17 单测通过。尚未切换教师社区/消息/直播与学生/家长 BFF，目标继续留 active。

## 15. 2026-12-22 晚：教师社区/消息/直播边界

- `1359b72` + `f40be2b` 完成教师最后三页并切换视图：
  - 社区 GET 只读本校已发布 POST，未建模的发帖分类诚实固定为“教案分享”（只返回该真实分类，其他请求 422）；发帖改走既有 `GovernanceService.submitContent` → PENDING_REVIEW+审核任务/审计，返回 `pendingReview:true`；前端不再立即加入已发布列表，toast 改为“已提交审核，通过后才会公开”。正文≤10000，标题≤160。
  - 社区互动仅支持点赞：校验同校 PUBLISHED，`insertLike` 幂等/`deleteLike` 只有已赞才删，只有真实变化才写 `TEACHER_COMMUNITY_LIKED/UNLIKED` 审计；mark/book/follow 返回 501，前端 `interact()` 失败不改本地状态、不提示成功。
  - 消息 GET 返回真实任教班 classOptions 和空 sessions，不伪造私信；`messages/send` 501。`messages/broadcast` 真实写站内通知：仅当前教师 scope 的班级（新前端发 classId，旧客户端唯一中文名回退），向 ACTIVE 班籍学生账号写 `TEACHER_BROADCAST` 通知，同事务审计，幂等重放不重发；测试验证2个学生各收到一条。
  - 直播 GET 返回 `online:0`、total 为当前任教班去重学生数、空消息/连麦/学生数组、空 quiz 与标题“直播课堂尚未接入”；`live/quiz`、`live/end` 501 且不落状态。没有推流/连麦/实时答题基础设施，不伪造正在直播或答题成功。
- 独立审查 `bff-teacher-final-review`（1359b72）：**P0=0、P1=0、P2=3**：话题分类未持久且正文未限长、点赞/取消赞审计动作不区分且重复无变化也审计、广播按中文班名；均已在 f40be2b 修复（只保留教案分享真实分类/限制10000、LIKED/UNLIKED 分离且只变更留痕、classId 优先/同名回退仅唯一）。未再二次复核。
- 验证：`TeacherBffIntegrationTest` 新增覆盖已发布帖读取、like计数/回读、mark501、topic PENDING_REVIEW、broadcast2对象、send501、live壳/quiz501/end501；targeted通过；最终 `mvn test` **32/32通过**，前端 typecheck 通过。教师端全部视图 BFF 切换完成，学生/家长 BFF 尚未实现。

## 16. 2026-12-22 晚：学生核心 BFF

- `864e87c` + `a94aa42`（V16：`mpe_student_pref` 偏好/目标表、`mpe_student_lesson_note` 课堂笔记表）。新增 `/v1/bff/student`：
  - profile GET/POST：真实姓名/学号/当前班/ACTIVE 家长；姓名、eyeCare/notify/remindTime/difficulty/goalMinutes 可保存（参数校验+审计，只记录接受字段）；改班403、phone非空422（需短信/学校身份认证，未保存）；unbind 立即撤销本人 ACTIVE 及 revoked_at 将来时间的有效家长绑定并审计。
  - home/courses：仅本人学校 PUBLISHED 课程、真实课时/选课人数/本人 enrollment/COMPLETED progress；已完成课时统计覆盖全部 enrollment（包含课程完课后的 COMPLETED enrollment，不会因完课而减少）；无课表/任务/打卡数据返回空/0，不伪造；todayCourse 无进行中已选课为 null。
  - course-detail：调用 `CurriculumQueryService.studentCourse`；未选课状态“未选课”且所有课时 locked，不误报 playing；已选课完成课时 done、第一未完成 playing；未知 id 返回 `{empty:true,reason:'course-not-found'}`；真实 teacher/category/metrics。
  - classroom/notes：取最新 ACTIVE enrollment 的第一课时；返回 courseId/lessonId/真实 lesson 标题/duration、summary 来自 content_text、空 files/danmaku/replies、本课笔记；notes 新前端按 lessonId+本人 ACTIVE enrollment+PUBLISHED 课程校验，旧客户端无 lessonId 才按标题+lessonNo 回退；≤20000、upsert+审计、更新时间截断微秒，越权404。
- 前端 ProfileView/HomeView/CoursesView/CourseDetailView/ClassroomView 改 BFF 前缀，Classroom 笔记请求附 courseId/lessonId；mock 回退保留。
- 独立审查 `bff-student-core-review`（864e87c）：**P0=0、P1=0、P2=4**（已完课 enrollment 被排除在首页课时统计、未选课却被标 playing/可查看、classroom/note 按标题+lessonNo 有歧义/返回纳秒、审计记录任意 body key/未来失效绑定未撤销）。全部在 a94aa42 按建议修复（上述）。未再二次复核。
- 验证：新增 `StudentBffIntegrationTest`：真实 seed profile/家长绑定/偏好目标/改名/改班403/手机422、空课程、插入 PUBLISHED 课程两课时+选课、home/courses/detail 状态、classroom/notes 回读/不存在404、教师调用403、unbind 后无 ACTIVE 绑定；targeted通过。最终 `mvn test` **33/33通过**，前端 typecheck 与 124+17 单测通过。学生其余页面、家长全部 BFF 仍未实现。

## 17. 2026-12-22 晚：学生课表/请假/成长/工具/探索

- `7496a8c`，V17 `mpe_student_leave`。新增 `/v1/bff/student/{schedule,leave,growth,tools,explore}`：
  - schedule：真实请假记录来自新表，PENDING→待审批；课表 periods/grid、考勤 attendance 无真实 source 返回空，出勤指标标“未接入”，不复制演示课表/考勤。
  - leave：病假/事假/其他三选一，date=YYYY-MM-DD，reason 1–200，写本人 PENDING 申请并审计，返回待审批；无教师/家长审批流程，不虚构批准。
  - growth：真实已完成课时/已选课程统计；radar/trend/medals/milestones 空、unlocked=0、comment 明确暂无足够真实学情，不声称 AI 生成；前端将“AI 模拟评语”提示改成占位说明。
  - tools：仅6个本机工具元数据（计算器/思维导图/单词/古诗/公式/计划），实际功能在浏览器本地，不宣称服务端 AI。
  - explore：无真实专题数据时 topics=[]、chips 仅 all、banner 明确“探索内容尚未接入”，不复制演示专题。
- Schedule/Growth/Tools/Explore 四前端切 BFF，mock 前缀回退保留。测试 StudentBffIntegrationTest 扩展：schedule 空 periods、空 leaves；非法日期 400；合法病假写库、回读待审批；growth stats4/空数组/comment；tools 6项；explore 空 topic/banner；targeted通过，typecheck通过。独立审查 `bff-student-extra-review`（7496a8c）：**P0=0、P1=0、P2=3**（请假日期范围/重复申请、请假总数受100条LIMIT影响、Growth标题仍写AI评语）；`8f4f443` 修复：date须今天起365天内、同学生同日PENDING冲突409、请假统计独立COUNT、Growth标题改“学习反馈（占位说明）”。全量测试 33/33 通过（最终重跑）。

## 18. 2026-12-22 晚：家长端核心 BFF

- `6440384` 新增 `ParentBffService/Controller`，家长端三页切 BFF；无新迁移，复用 V17 `mpe_student_leave`。
- 数据边界：parentScope 要求 activeRole PARENT + 本人 `mpe_guardian`（按 account）；children/home/report/schedule 均只通过本人 binding（status=ACTIVE，revoked_at NULL 或 >now）找孩子，childId 必须等于某个绑定学生 id，否则 `{empty:true}`；自己孩子不存在跨校数据时不会查到他校孩子（种子父账号绑定马小薯）。
- `GET children`：绑定孩子真实姓名/班/学号/学校；settings 默认仅展示，scopeNote 明确设备权限未接入；guardians/pendingChildren 空。
- `GET home`：stats 真实已完成课时/已选课程/请假数；todayTimeline/homeworkFeed/todos/quickEntries 空；aiBrief 明确暂无足够真实学情；leaveRecords 真实。
- `GET report`：week/month/term 白名单（未知 term）；stats 真实；bars/radar/exams 空、fullMark '—'、advice/adviceFallback 明确暂无真实考试数据、adviceGenerated=false；前端标题/导出改为“家长伴学建议（暂无个性化生成）”，不再把占位建议称 AI。
- `GET schedule`：days 周一至周五、timetable=[]、attendance.tag='未接入' 且空 timeline/summary 说明；请假真实列表。
- `POST leave`：仅本人绑定孩子，type 三选一、date 今天起365天内、reason1–200、同学生同日 PENDING 409、真实写 PENDING+审计，返回待审批；与学生在同一表，学生端也可见。
- 测试 `ParentBffIntegrationTest`：绑定孩子真实字段、他人/未知/空childId empty、报告白名单/空数据、空课表、越权请假403/过去日期400/合法写库/重复409/回读、教师调用403、绑定撤销后 empty；targeted通过，typecheck通过。
- 独立审查 `bff-parent-core-review`（6440384）：**P0=0、P1=2、P2=3**。P1-1 report 把累计数字显示为周/月；P1-2 PENDING 同学生同日 COUNT+INSERT 可并发绕过。修复：report 只提供累计口径（ranges 仅累计，前端下拉只剩“累计（当前仅支持）”，标签明确“累计已完成课时/累计已选课程”，考试“未接入”不再显示0条）；新增 V18 生成列唯一约束 `(pending_student_id,pending_leave_date)` 仅 PENDING 生效，学生/家长服务捕获 DuplicateKeyException 为409，测试额外断言绕过预检查的重复 raw insert 被数据库拒绝。P2：请假统计改全量 COUNT 不受LIMIT100；停用学生账号不再作为可读/可请假绑定；homeworkFeed 等仍诚实空。最终全量 `mvn test` **34/34通过**，前端 typecheck 通过；未再做二次子智能体复核。

## 19. 2026-12-22 晚：家长资料/通知偏好/作品集

- `984036c`，V19 `mpe_parent_pref`。ParentBffService/Controller 新增 `/v1/bff/parent/profile`、`POST /notify`、`GET /portfolio?childId=`；ProfileView/PortfolioView 切 BFF。
- profile：parentScope 本人账户真实 display_name/created_at 月份/头像字，绑定 ACTIVE 孩子数真实；phone 明确“未绑定手机号”（库无手机号字段）；沟通记录/缴费订单“未接入”；settings 从 `mpe_parent_pref` 读取或默认（notice/report/fee=true，marketing=false），desc 说明短信/实时推送尚未接入；services 空。ProfileView 本地昵称/手机号编辑仍本机存储，本次不宣称服务端持久化。
- notify：白名单 key notice/report/fee/marketing 对应固定列名，on 必须 Boolean，未知键/非布尔400；INSERT IGNORE 默认行后参数化 UPDATE，审计 `PARENT_NOTIFY_PREF_UPDATED`（schoolId=null 账户级，actor 本人，resource ACCOUNT）；返回最新 settings。只保存开关，不发送短信/推送。
- portfolio：仅绑定 ACTIVE 孩子，其他/缺失 empty；chips 5 静态分类；overall 0 星标签“整合评价（暂无成长档案数据）”、evaluation/records 空，不复制演示星级/奖项。
- 测试 ParentBffIntegrationTest 扩展 profile 账户/孩子数/设置、notify 两项写入回读/非法 key/非布尔、portfolio 空内容；targeted通过，typecheck通过。
- 独立审查 `bff-parent-profile-review`（984036c）：**P0=0、P1=0**，P2=3（本机编辑披露/文档、账户级审计 school=NULL 的可见范围、joined 用 DB UTC DATE_FORMAT）。`409ee42` 已加弹窗本机仅浏览器保存提示并更新 README/API 切换清单，joined 改为 Java 按 Asia/Shanghai 从 created_at 计算；审计 school=null 保留为账户级（家长可跨校绑定，不复制到多校，学校审计查询看不到属已记录限制）。最终全量 `mvn test` **34/34通过**，typecheck通过；未二次子智能体复核。

## 20. 2026-12-22 晚：家长孩子设置与绑定边界

- `b577ffa`，V20 `mpe_parent_child_setting`（家长+孩子维度：max_hours DECIMAL(4,1) 默认2.5、night_off/community/game_limit 默认1、night_window 22:00–07:00）。ChildView 四处路径切 BFF，保存成功提示改为“学习权限偏好已保存；设备管控尚未接入，不会实际限制孩子设备”。
- `GET /children` settings 改从表读取当前家长+所选孩子，无记录才默认；scopeNote 明确偏好记录、设备/应用实际管控未接入。
- `POST /settings/save`：parentScope+child 绑定校验（他人孩子403）、maxHours 必须 Number 且1–4且0.5步长（NaN/越界400）、nightOff/community/gameLimit 必须 Boolean，按(account,student) upsert 并审计（孩子学校/家长 actor/STUDENT/detail）；返回 settings。仅保存偏好，不控制设备。
- `POST /children/code`、`/children/bind` 明确 501，不生成码、不建待确认/绑定记录；ChildView 的孩子姓名、共同监护人、邀请家人编辑仍是原有本机localStorage功能，未冒充服务端持久化。
- 测试 ParentBffIntegrationTest：settings 保存/回读、maxHours5→400、nightOff字符串→400、别人孩子→403、code/bind→501；targeted通过，typecheck通过。
- 独立审查 `bff-parent-child-review`（b577ffa）：**P0=0、P1=0**，P2=2（ChildView 本机共同监护人/邀请仍有“等待对方接受”等误导成功文案；nightWindow 只读/未知字段静默忽略、解绑后偏好保留）。`e0b4909` 修复 P2-1：卡片常驻 AlertBar 与 EmptyState、资料/主要监护人/移除/toast 全部明确“仅本机记录、不改变真实授权、不通知其他家长”。P2-2 保留：nightWindow 当前只读默认，解绑不清理偏好（已记录语义）。最终全量 `mvn test` **34/34通过**，typecheck通过；未二次子智能体复核。

## 21. 2026-12-22 晚：家长消息空态

- `492dbd4`：ParentBffService/Controller 新增 `GET /v1/bff/parent/messages?childId=`（只本人绑定 ACTIVE 孩子，否则empty；notice明确“消息服务尚未接入/无真实亲子会话/不会伪造老师回复”，conversations/dayLabel/reply/meetingStatus为空）、`POST /messages/send` `/messages/meeting` 先parentScope后501不写任何状态。Parent MessageView 三处路径切 BFF。
- 测试 ParentBffIntegrationTest：messages自己孩子notice+空字段、他人孩子empty、send/meeting 501；targeted通过，typecheck通过。独立审查 `bff-parent-messages-review`（492dbd4）：**P0=0、P1=0、P2=0**；核验绑定孩子限制、空态文案、501不落状态、MessageView无会话时安全且不会本地伪发送。最终全量 `mvn test` **34/34通过**，前端 typecheck 通过。

## 22. 2026-12-22 晚：家长安全偏好与教育边界

- `dc2cad5`：ParentBffService/Controller 新增 `GET /v1/bff/parent/safety?childId=`（绑定ACTIVE孩子，否则empty；settings=已保存权限偏好+studyWindow未接入；stats中真实maxHours偏好+使用/警报/管控未接入；usage total未接入/rows[]/note，alertsTag未接入/alerts[]，slider；不伪造遥测）；`GET /education`（parentScope且至少一个绑定孩子，否则empty；无运营内容源返回empty:true/reason/articles[]/chips[]）。SafetyView/EducationView 切 BFF；SafetyView 复用 settings/save 并改成功toast为偏好不实际生效。
- 独立审查 `bff-parent-safety-review`（dc2cad5）：**P0=0、P1=2、P2=1**。P1：EducationView 空响应仍展示带虚构作者/阅读量的内置演示文章；SafetyView 仍宣称自动锁定/权限生效。`e3949fe` 修复：EducationView `contentEmpty` 分支显示“家庭教育内容尚未接入”空态，不渲染演示专栏；SafetyView 常驻 AlertBar“仅登记偏好/不控制设备”，时长/夜间/社区/游戏文案改未接入偏好、不再声称实际生效；alertsTag 改为 text/tone 正确渲染。
- 测试 ParentBffIntegrationTest 增 safety own child stats4/usage未接入/alerts空/studyWindow未接入/maxHours3、other child empty、education empty reason/articles空；targeted通过；最终全量 `mvn test` **34/34通过**，typecheck通过；未二次子智能体复核。

## 23. 2026-12-22 晚：家长健康与费用边界（全部家长页面完成切换）

- `dc3907c`：ParentBffService/Controller 新增 `GET /v1/bff/parent/health?childId=`（绑定 ACTIVE 孩子，否则empty；stats 4项全未接入；fitness/screen/mood 明确未接入空结构，不提供医疗/心理诊断；counselTimes/bookings空；actionLabel“心理老师预约（未接入）”）、`POST /health/counsel` 501不保存。`GET /fees?childId=&paid=`（绑定 ACTIVE child，否则empty；stats[]/chips5/pending null/orders,invoices,services,payMethods[]/noPaymentBackend true）、`POST /fees/pay` 501不发起支付不改订单。
- HealthView/FeesView 路径切 BFF；FeesView 顶部常驻 AlertBar“账单、支付与退款服务尚未接入；当前不显示真实账单，也不会发起任何支付”；HealthView 预约按钮文案标未接入，空 counselTimes 不能选择时间提交。家长全部页面已切 `/v1/bff/parent`。
- 测试 ParentBffIntegrationTest 增 health own stats4/fitness未接入/空bars/screen0/mood tips空/actionLabel未接入/counselTimes/bookings空、other child empty、counsel501；fees own stats空/chips5/orders/invoices/services/payMethods空/noPaymentBackend、other empty、pay501；targeted通过，typecheck通过。
- 独立审查 `bff-parent-health-fees-review`（dc3907c）：**P0=0、P1=1、P2=2**。P1：FeesView 空数据仍渲染绿色“所有账单均已结清”并推算0笔/¥0；`d1eb74c` 修复：noPaymentBackend 显示中性“暂无真实账单数据”，stats/chips不显示假0且不合并本机演示服务记录，不出现已结清。P2：HealthView 未接入仍用 tag-ok/check/happy 正向暗示 → 已改中性tag、去掉happy吉祥物、常驻不提供诊断提示；isolation已确认。最终全量 `mvn test` **34/34通过**，typecheck通过；未二次子智能体复核。

## 24. 2026-12-22 晚：学生社区/消息/直播/作品集边界

- `5258b48`（无新迁移）：StudentBffService/Controller 新增 `GET /v1/bff/student/community`（静态chips4、posts/groups/stars/reportReasons空、saved/joined false）、`/messages`（contacts/notices[]、threads{}、quickReplies[]、message未接入说明）、`/live`（{empty:true,reason:'live-not-connected'}）、`/portfolio`（chips5静态、metrics/records空、term暂无成长档案数据）。POST community/save、community/groups/join、community/posts、messages/send 全部先studentScope再501不写状态。
- CommunityView/MessageView/LiveView/PortfolioView 切 BFF；LiveView 加 data.empty AlertBar 分支，在正常直播UI前显示“直播课堂尚未接入”，不显示正在直播/在线/考题，不启用连麦，不调用摄像头麦克风。其余页面空数据由原有空态处理。
- 测试 StudentBffIntegrationTest 增四GET形状、community save/groups join/posts与messages send 501；targeted通过，typecheck通过。
- 独立审查 `bff-student-community-review`（5258b48）：**P0=0、P1=1、P2=3**。P1：MessageView 未消费 message 提示、空会话仍显示输入框和“本机保存”承诺 → `8d723f9` 已加 unconnected 分支显示服务端 message 并隐藏聊天/输入；P2：社区弹窗旧文案已改为以后端结果为准、作品集空记录禁用下载并显示未接入空态、community三个写接口拆分为独立幂等 scope。Live empty 分支/空数据模板已核安全。最终全量 `mvn test` **34/34通过**，typecheck通过；未二次子智能体复核。

## 25. 2026-12-22 晚：学生作业/提交/练习边界；AiTutor 保留已有真实接口

- `1772444`（无新迁移）：StudentBffService/Controller 新增 `GET /v1/bff/student/homework`（unavailable:true/明确message；todo/submitted/graded/exam/stats空、subjects仅all、sorts空、submitFlow:null、receipts/results{}）；`POST /homework/{submit,withdraw}` 501不保存文件/回执/不撤回；`GET /practice`（unavailable:true、entries/weak/weekBars/bank空、accuracy0）。HomeworkView/HomeworkSubmitView/PracticeView 切 BFF，并在正常模板前显示未接入 Alert/EmptyState。AiTutorView 未改，继续使用已有真实 `/v1/student/ai-tutor` 与 `/v1/ai/chat`。
- 测试 StudentBffIntegrationTest 增 homework unavailable/空数组/submitFlow、submit/withdraw 501；practice unavailable/空数组/accuracy0；targeted通过，typecheck通过。
- 独立审查 `bff-student-homework-review`（1772444）：**P0=0、P1=0，通过**；P2=2（submit/withdraw 共用幂等scope的前瞻碰撞；未接入分支仍保留旧本地脚本但当前不可达）。`6270da4` 已按动作拆分 submit/withdraw 幂等 scope。旧本地 fallback 仅在未接入分支不可达，后续重新接入真实作业前清理。最终全量 `mvn test` **34/34通过**，typecheck通过；未二次子智能体复核。

## 26. 2026-12-22 晚：最终验收（Goal 保持 active，仍有真实内部功能缺口）

### 26.1 验收证据
- 分支 `feat/backend-mvp` 工作区干净，远端与本地同步；本轮验收修复提交 `3ef8f6a`。
- 静态扫描：全部视图/子组件中旧业务 API 路径只剩 `student/AiTutorView.vue` 的 `/v1/student/ai-tutor`（已有真实后端接口，继续使用；聊天走 `/v1/ai/chat` 真实配置/不可用态），无其它旧 `/v1/(student|parent|teacher|admin)/` 调用。
- 验收补齐两个漏网子组件：家长 `HomeLeaveModal.vue` 改调真实 `/v1/bff/parent/leave`（同一真实请假流程）；学生 `PostDetail.vue` 举报改调 `/v1/bff/student/community/reports`，明确501且独立幂等 scope `bff:student:community:report`，测试覆盖。此前后已审批次新增1条报告测试，后端总用例数仍为34（StudentBffIntegrationTest、ParentBffIntegrationTest同测通过）。
- `mvn -B -ntp test`：**34/34 通过**。
- 前端 `npm run typecheck`：通过；`npm run build:prod`：通过（Vite 生产构建）。
- 前端 `npm run test:unit`：主套 **124/124**、real 套 **17/17**，共 **141** 通过。
- `npm run test:prod-scan`：此前扫描脚本直接 spawn Windows `.bin/vite` 导致 `status:null`，直接用 npm build 成功。验收修复 `web/tests/prod-scan.mjs` 改用 `process.execPath + node_modules/vite/bin/vite.js` 跨平台启动；完整重跑 **40/40 通过**，`docs/release/qa/prod-scan.txt/json` 更新。
- 本机后端重新打包、停止旧 java、启动当前 jar：Flyway 从 V16 自动应用 V18/V19/V20 成功到 **V20**，`/actuator/health=UP`，启动日志 `Started MpeApplication`。真实 HTTP 冒烟：教师 `/v1/bff/teacher/community` 200（3 条已发布帖）、学生 `/student/homework` 200 unavailable=true、学生 `/student/practice` 200 unavailable=true、家长 `/v1/bff/parent/children?childId=1` 返回真实绑定孩子。

### 26.2 已可真实使用的核心（摘要）
- 共享账号首次改密、管理员账号/AI 配置、真实 Provider 配置与多模态、管理 BFF、教师核心/资料/课程/名册/分析/备课/作业读/题库/社区只读+点赞/审核发帖/真实班级广播；学生资料偏好目标/首页/课程/课堂/笔记/请假/成长真实指标/工具；家长绑定孩子/首页/报告（仅累计口径）/课表/真实请假/资料/通知偏好/真实档案空态/孩子权限偏好；安全实时网络能力缺失处全部明确空或501。

### 26.3 诚实缺口（因此不能宣布整轮 BFF 目标 100% 完成）
以下并非外部厂商缺凭据，而是当前确实未接入/未实现的**内部业务功能**，当前统一以 unavailable/501/空态标注，不伪造成功：
- 学生作业：列表、上传/提交、撤回、回执、批改结果均为 unavailable/501；练习题库与作答记录为空态。旧 `/v1/student/homework` 的 assessment DTO 与新前端文件提交契约不一致，尚未完成真实映射/文件处理（不能伪造题目答案或回执）。
- 学生社区发帖/收藏/小组/举报、学生消息、直播均空态/501；家长消息、教育运营内容、费用/支付、健康数据与咨询也空态/501；教师社区仅已建模“教案分享”分类/点赞，其他互动、私信、直播 501；教师作业创建因无题目422拒绝；孩子绑定码/学校确认/家庭共同监护人仍是本机演示（501/本机提示）；成长档案/综合评价、荣誉、成长雷达等无数据源空态。
- 支付、短信/微信/站内推送、真实文件上传、直播推流/连麦、设备管控制、健康/安全遥测、第三方内容机审、真实AI缺配置时的能力仍明确未接入；已配置的 AI 能力使用既有真实链路，未伪造/未使用用户泄露密钥。
- 家长 Fees/Health/Safety 等页面无真实后端数据；只能展示偏好/空态，不能执行真实支付/咨询/管控。

### 26.4 结论
- 静态契约覆盖、分批评审/修复/测试/文档/推送与最终构建验收已完成；**整轮“全部真实内部功能 BFF”尚未达成**，Goal 保持 active，后续应优先实现学生作业（读取+真实提交/回执）、练习题库、社区真实互动/举报/收藏、消息与教师/家长相应真实内部功能，而不是继续提供更多空壳。不得用假数据/假成功冒充补全。

## 27. 2026-12-22 晚：学生真实作业读取（首段真实内部功能补齐）

- `c403a67`：StudentBffService 注入既有 `AssessmentQueryService`，`GET /v1/bff/student/homework` 不再返回 unavailable 空壳，改为读真实 `studentHomeworks(principal)`：
  - 真实 PUBLISHED 班级作业映射 todo：id 字符串、title、学科 label/key、publish/deadline 时间、countdown、urgent。
  - 有提交且未批改→submitted（真实 submittedAt/状态）；`finalScore != null` 或 `reviewStatus=REVIEWED`→graded（score/full/rank—/gradedAt—/wrong 来自真实 answers+teacherComment）。
  - `stats/subjects/sorts` 从真实作业聚合；`submitFlow` 仅提供提交范围 UI 配置；`receipts` 映射真实提交（SUB-id、提交时间、已答题/总题数 pageUnit=题、逐题在线作答/附件提交、等待批改/已批改、评语）；`results` 映射真实批改结果。
  - 文件上传/网页提交仍未实现：`submissionUnavailable:true`+message；POST submit/withdraw 仍501，不保存文件/假回执/不撤回；SubmitView 在提交流程顶部常驻警告并说明按钮不会成功。`/practice` 仍 unavailable。
- 测试 StudentBffIntegrationTest：真实插入 PUBLISHED MATH作业（种子班级/教师），GET 断言 todo 真实 title/subject/subjectKey/deadline、submissionUnavailable、stats4、subjects2、submitFlow modes；submit/withdraw 501仍覆盖。targeted通过，typecheck通过。
- 独立审查 `bff-homework-real-read-review`（c403a67）：**P0=0、P1=0，通过**；P2=4（回执仍称本机保存/撤回按钮看似可用、teacherNote实为学生提交说明、urgent统计硬编码0、gradedAt/rank/题型技术值未美化）。`c017748` 修复：SubmitView 撤回按钮禁用并标“未接入”，warn 提及撤回；回执改为“读取自学校作业记录/以老师批改结果为准”；contentText 改 studentNote 并显示“我的提交说明”，真实 attachmentKey 映射文件名；urgent 统计按真实 todo urgent 计数。rank/gradedAt 诚实显示“—”及题型技术值保留为已记录限制。最终全量 `mvn test` **34/34通过**，typecheck通过；未二次子智能体复核。

## 28. 2026-12-22 晚：学生真实社区读取与真实点赞

- `0829638`：StudentBffService 注入 GovernanceRepository。`GET /v1/bff/student/community` 改读真实同校 PUBLISHED POST（listPublished），映射 author/avatar/time/title/body/text/真实 likes/comments/likedByMe、cat campus/catLabel校园动态，media/tags空、saved/reported false、mine false；chips 只保留真实归类的 all/campus；groups/stars/reportReasons仍空。
- 新增 `POST /v1/bff/student/community/like`：studentScope→postId 校验→同校 PUBLISHED POST→on Boolean→likedBy/insertLike幂等/deleteLike仅已赞→真实变化写 STUDENT_COMMUNITY_LIKED/UNLIKED 审计→返回最新likes/liked；独立幂等 scope。CommunityView `toggleLike` 改 async 调 BFF 并采用服务端返回的 liked/likes，pendingLike 禁用防连点；收藏/入组/发帖/举报仍501。
- 测试 StudentBffIntegrationTest 插入真实PUBLISHED POST：GET posts1/BFF社区真实帖/campus/likes0、chips2、groups/stars空；like on→true/1，GET回读true/1，unlike→false/0；targeted通过，typecheck通过。
- 独立审查 `bff-community-real-review`（0829638）：**P0=0、P1=0，通过**；P2=3（mine恒false、全部真实帖子误分类学习笔记、unlike并发审计边界）。`58abd89` 已将真实帖子与筛选改为中性“校园动态/campus”；mine 因 `PublishedContentRow` 未带 authorAccountId 暂无法判断，已记录；并发点赞/取消点赞低优先不再扩展。最终全量 `mvn test` **34/34通过**，typecheck通过；未二次子智能体复核。

## 29. 2026-12-22 晚：Windows 单机演示 MSI 与 GitHub Releases

- 产品决定：单机演示采用**一个 MSI**（不是前后端两个包）；每用户安装、无需管理员/UAC、无需预装 Java/MySQL/Node。
- 后端新增 `with-web` Maven profile：把 `web/dist-prod` 复制到 jar 的 `BOOT-INF/classes/static`；`SecurityConfig` 允许未认证 GET `/`、`/index.html`、`/assets/**` 等静态资源；生产前端以 `VITE_API_BASE_URL=/` 构建实现同源 `/v1/**` 调用。
- `installer/build-msi.ps1`：依次运行前端 typecheck/单测、生产构建、后端测试、`mvn -Pwith-web package`；`jlink` 生成精简 JRE 17；复制裁剪版 MySQL 9.7.0 运行时（bin DLL/CLI、share、plugin、private）到 staging；用 WiX 3.14.1 heat/candle/light 输出 `EduPotato-Demo-Setup-<version>-x64.msi` 和 `.sha256`（约100MB）。MSI 构建脚本在 Windows PowerShell 5.1 下需 UTF-8 BOM，已处理；VBS 启动器必须无 BOM（否则 800A0408），只在 staging 给 PowerShell 脚本补 BOM。
- 安装行为：`EduPotato.wxs` perUser x64，安装到 `%LOCALAPPDATA%\Programs\EduPotato`；首次安装 deferred custom action 运行 `bootstrap.ps1` 初始化本机 MySQL 数据目录 `%LOCALAPPDATA%\EduPotatoData\mysql-data`、随机 `edu_demo` 密码与 HMAC、写 `config/application-demo.yml`、seed 演示账号；Start Menu/Desktop 快捷方式指向 `wscript.exe scripts\start-demo.vbs`，VBS 隐藏运行 `start-demo.ps1`，按需启动本机 MySQL(33306) 与后端(127.0.0.1:18080)，轮询健康后打开浏览器；卸载 custom action 运行 `stop-demo.ps1` 停止本安装进程，MSI 移除程序/快捷方式，默认保留用户数据。
- 本机验收：以非管理员用户静默安装 exit0 → 通过 VBS 启动后 `/actuator/health=UP`、`/` 200 且内嵌 Vue 资源加载、学生首页 metricsCount4、管理员 dashboard stats4；运行中直接 `/x` 卸载 exit0 → 进程退出、端口释放、安装目录/开始菜单/桌面快捷方式移除、`EduPotatoData` 保留。首次安装自动 Bootstrap 成功（init.err/mysql.err 存在，config 生成，重新安装跳过数据破坏）。
- GitHub：新增 `.github/workflows/release-msi.yml`，标签 `v*` 触发 Windows runner 测试+固定 MySQL 运行时+启动本地测试库+构建 MSI+上传 artifact+创建 GitHub Release；`workflow_dispatch` 仅构建 artifact；README 与 `installer/README.md` 说明下载/账号/升级/数据保留。
- Oracle 下载端点在 GitHub runner 返回 Technical Difficulties（首次标签运行 51103045917 失败）；将本地已验收的裁剪 MySQL 9.7.0 运行时（56.3MB，zip SHA256 4b7e504a069b1760a96b332e84afab386f1c90c7e56840aef74d8cf82295a080）发布到独立预发布 `runtime-mysql-9.7.0`，工作流改为从 GitHub 下载并强制校验 SHA256。修复 commit 04c0586，分支手动触发 51104373225 success；重新打 v0.1.0 标签触发 51105593651 success，已发布 `EduPotato Demo v0.1.0` Release，资产 MSI(104,717,293 bytes)/.sha256，下载后 SHA256 与 release 文件一致（2e35a5d500d8a22d23f80aeab2e247c6b24fd5587c12193d25ed3ffe8f485928）。
- 本地最终验证：0.1.0→0.1.1 覆盖升级 exit0 且 config 哈希不变，升级后 health UP/首页200，再卸载 exit0、数据保留；另从 GitHub Release 实际下载 MSI 做全新安装，首次初始化 MySQL 与随机凭据成功，快捷方式启动后四端登录及核心 BFF 通过（健康刚 UP 后第一次 admin/teacher 登录遇到 seed 尚未完成的短暂 401，2 秒后重试均通过）；卸载 exit0、目录/快捷方式/进程清理、端口释放、数据保留。未做代码签名（公开展示下载时 SmartScreen 可能提示未知发布者）。

## 30. 2026-12-23：测试报告后端问题修复

- 依据《软件测试报告》V2.0：只修后端及后端运行支撑，不改 `web/`；前端遗留问题记录在根目录 [前端问题清单.md](../../前端问题清单.md)，后端修复与保留项记录在 [后端问题清单.md](../../后端问题清单.md)。
- 认证/账号：`DemoDataSeeder.createAccount` 改用 `insertRequiringPasswordChange`；`AccountSettingsService` 拒绝 5 个已知内置初始密码、拒绝等于当前密码的新密码，非首次账号设置允许账号为空沿用当前登录名（首次改密仍必填账号）。测试辅助 `IntegrationTestSupport.login` 通过真实 `/v1/auth/first-password` 完成种子账号首次改密并兼容首次失败后使用测试新密码重试。
- 种子/安全头：种子增加 1 门已发布数学课程、2 课时及学生选课；`SecurityConfig` 增加 CSP/Referrer-Policy/Permissions-Policy，`TraceIdFilter` 增加 `Content-Language: zh-CN`。相关课程数旧断言更新为 1，并补 4 个认证/安全回归测试。
- 版本：`server/pom.xml` 使用 `${revision}`（默认 0.1.0-SNAPSHOT），`installer/build-msi.ps1` 的测试/打包传 `-Drevision=<Version>` 并按该版本找 JAR；Dockerfile 用通配符；未签名构建产物/版本测试 MSI 0.1.1 的 Manifest `Implementation-Version: 0.1.1`。
- 安装脚本：新装 bootstrap 生成随机 root 密码，保存 `%LOCALAPPDATA%\EduPotatoData\config\mysql-root.cnf` 与 `mysql-app.cnf`（当前用户目录）；`stop-demo.ps1` 用 root 凭据关闭 MySQL并保留旧版兼容；旧版空密码 root 数据在 bootstrap 检测后自动改为随机密码。bootstrap 对已有配置校验数据目录，并在 MySQL 运行时用应用账号实际连接；错误信息带日志摘要。`start-demo.ps1` 每次启动校验配置，命名 mutex 防重复启动，并按进程路径判断 33306/18080 端口占用者。build-msi 固定 WiX 下载 SHA256；安装 README 快捷方式名/账号口径同步。
- 验证：`mvn -B -ntp test` **39/39**；临时数据目录测 bootstrap 新装、坏配置报错、旧版空 root 迁移、root 无密码连接失败、root/app 凭据连接成功；隔离安装目录测试并发启动只启动一次后端、健康/首页200、admin/student mustChangePassword=true 且 BFF 403、学生首次改密后首页有种子课程、stop-demo 后端口释放；含空格 `%LOCALAPPDATA%` 路径启动/首页/首改密拦截/停止成功。本地 MSI 0.1.1 构建成功但未发布 GitHub Release。
- 独立审查 `code-reviewer`（3eb0aef）：P0=0、P1=2——旧演示库升级不会补 D-01/D-03、含空格路径下 Spring 配置参数未加引号；后续提交已补：DemoDataSeeder 幂等升级旧库（仍使用初始密码的已知 MPE-DEMO 演示账号补 must_change=1，已修改密码的不再强制；缺失课程/课时/选课补齐）、`DemoSeedUpgradeIntegrationTest`、start-demo 将整个 `--spring.config.additional-location=file:...` 参数加引号；另据 P2 建议收紧 bootstrap config 文件 ACL，并修正进程路径前缀边界。保留：D-13 登录风控、D-14 本机 HTTP Secure Cookie 边界、D-11 裁剪/GPLv2合规、D-07 Authenticode 签名；CSP 当前不放行外部 AI CDN，未来需代理/转存再调整。

## 31. 2026-12-23 下午：测试报告 D-13 登录来源限速

- 背景：测试报告 V2.0 D-13 指出只有账号级 5 次失败锁定、无来源限速；后端角色接手后在不改变现有 5 次锁定策略的前提下补登录入口限速。
- 实现：`LoginRateLimitProperties`（`mpe.security.login-rate-limit.max-attempts-per-window`、`window-seconds`，默认 20/60，环境变量 `MPE_LOGIN_RATE_LIMIT_MAX_ATTEMPTS`、`MPE_LOGIN_RATE_LIMIT_WINDOW_SECONDS`）；`LoginRateLimiter` 使用 `ConcurrentHashMap.compute` 做每来源固定窗口原子计数、过期桶清理（超过 4096 桶后按窗口节流扫描）与 `secondsUntilRetry`（重试上限 clamp 到窗口秒数）；`LoginRateLimitFilter` 在 `SecurityConfig` 的 Spring Security 链内、于 TokenAuthenticationFilter 之前，用 `UrlPathHelper.getPathWithinApplication` 解码后匹配 `POST /v1/auth/login`，超出返回 429 `MPE-02-003`、`Retry-After`、`Cache-Control: no-store` 和中文消息“登录尝试过于频繁，请在 N 秒后重试”。仅使用容器 `remoteAddr`（不信任 `X-Forwarded-For`），错误保持通用不暴露账号锁定情况。
- 配置/测试：`application.yml` 增加环境变量；`application-test.yml` 为旧集成测试把上限设为 100000，新增独立 `@SpringBootTest(properties)` 验证限速；`LoginRateLimiterTest` 覆盖窗口过期、独立来源、24 并发只允许 5 个、非法配置回退 20/60、时钟回拨 Retry-After 上限 60；集成测试覆盖 429/Retry-After/CSP/CORS、编码路径 `/v1/auth/%6cogin` 与 `/v1/auth/l%6fgin` 先证明映射登录控制器再验证耗尽后同样 429、非登录 `/v1/auth/refresh` 仍 401。全量 `mvn test` **43/43** 通过，日志 `maven-login-rate-limit-all2.log`。
- 独立审查：`rate-limit-reviewer` 首轮发现 P1=1（原始 URI 精确匹配可被编码路径绕过、过滤器在安全链外导致 429 缺 CSP/CORS），已修复并补测试；复核结论 P1 已关闭，**P0=0、P1=0**，无阻断 P2；非阻断 P2 记录为限速为单实例内存（重启清零、多实例不共享）、反代需代理限速、默认配置只在构造器回退与集成覆盖（已补打包后默认配置真实 HTTP 冒烟）。
- 真实 HTTP 冒烟：打包 JAR 以 18082 端口、`mpe_platform_test` 数据库启动，默认主配置限速 20/60；前 20 次错误凭据 `401`，第 21 次 `429`（`Retry-After:55`、`Cache-Control: no-store`、CSP 完整、白名单 CORS `Access-Control-Allow-Origin`、响应 `MPE-02-003` 与“请在 55 秒后重试”）。原始编码路径 `/v1/auth/%6cogin`、`/v1/auth/l%6fgin` 均为 `429`；`/v1/auth/refresh` 为 `401`；服务已停止、18082 已释放。证据：`C:\Users\34972\.edupotato-runtime\smoke-rate-limit-429.headers.txt`、`smoke-rate-limit-429.body.json`。
- 文档：`后端问题清单.md` 将 D-13 移入已修复并更新边界；`前端问题清单.md` 记录 429 中文 message 现有展示路径和联调建议；`server/README.md` 增加限速配置说明。仍保留 D-14 本机 HTTP/Cookie 边界、D-11 GPLv2/裁剪、D-07 Authenticode 签名；未修改 `web/`。

## 32. 2026-12-23 傍晚：学生端真实作业逐题提交与批改前撤回

- 背景：用户确认项目为学校实验/单机演示验收口径，并明确继续开发、优先补学生端作业提交/撤回主流程。后端在既有 assessment 提交/复核链路上补齐撤回与 BFF 真实提交，不伪造文件上传或成绩。
- 领域命令：`AssessmentCommandService.withdrawHomework` 校验学生、作业 PUBLISHED、未截止、本班；`SubmissionRepository.findByHomeworkAndStudentForUpdate` 锁定提交行，仅允许 `SUBMITTED + PENDING` 撤回；删除答案与提交（`deletePendingSubmission` 带状态条件）并写审计 `SUBMISSION_WITHDRAWN`、Outbox `SUBMISSION_WITHDRAWN`；随后可重新提交。raw 新接口 `POST /v1/homework/withdraw`（scope `homework:withdraw`）。`reviewSubmission` 改为 `findByIdForUpdate` 并检查逐题 `updateAnswerGrade == 1`，与撤回共用提交行排他锁。
- Outbox/报告：新增 `SubmissionWithdrawnEventHandler`，`SUBMISSION_WITHDRAWN` 触发 `ReportProjectionService.rebuildForStudent` 按当前事实重建；撤回未批改提交减少 `submittedCount`，已复核成绩/错题不变。既有 `SubmissionCreatedEventHandler`/`SubmissionReviewedEventHandler` 口径不变。
- BFF：`StudentBffController` 的 `/v1/bff/student/homework/submit|withdraw` 接入真实服务并保留各自幂等 scope；`StudentBffService.submitHomework` 只解析逐题文字 `{homeworkId,contentText?,answers:[{questionId,answerText}]}`，明确拒绝非空 `files`/`attachmentKey`（422）；`withdrawHomework` 转交领域命令。`homework()` 新增题目列表、回执 `answers/graded/withdrawable`、批改结果 `answers` 与错题 `question/yourAnswer`，`submitFlow.supported:true`、`scope:{maxAnswers:200,maxTextLength:10000,modes:['逐题在线作答']}`，移除 `submissionUnavailable:true` 旧边界。返回回执 `receipt` 不泄露参考答案。
- 种子/配置：`SeedProperties` 增加 `demoHomework`，`MPE_SEED_DEMO_HOMEWORK` 默认 true（仅 `MPE_SEED_ENABLED=true` 生效；test profile 显式 false 以隔离旧测试夹具）。`DemoDataSeeder.ensureDemoHomework` 幂等为 G7C2/TEA12345 创建 PUBLISHED《一次函数巩固练习（演示）》2题/20分，旧演示库缺失时补齐；已截止时启动顺延到未来7天，已批改记录不变。`DemoHomeworkSeedIntegrationTest` 用 `@SpringBootTest(properties="mpe.seed.demo-homework=true")` 验证新装/重复/升级补齐/截止顺延。
- 测试：新增 `StudentHomeworkFlowIntegrationTest` 4 项（完整提交/撤回/重交/幂等/报告重建；已批改禁止撤回并保留 report；非法载荷/越权/跨班/截止/无提交；并发 review vs withdraw 仅一个完整结果）；`StudentBffIntegrationTest` 更新作业契约并断言 files 上传 422、无提交撤回 404，不再期待 501。专项日志 `homework-submit-withdraw-targeted2.log`；全量 `mvn -B -ntp test` **48/48 通过**（`maven-homework-submit-withdraw-all.log`）。
- 真实 HTTP 冒烟（打包 JAR 0.1.0-SNAPSHOT，**全新重建的 `mpe_platform_test` 库**，18083 端口，主配置默认启用 demo-homework，`MPE_OUTBOX_ENABLED=false`，PID 进程已停止）：health UP；`STU12345/123456` 登录 200 且 `mustChangePassword=true`，完成首次改密 200；`GET /v1/bff/student/homework` 返回 `todo` 1 份《一次函数巩固练习（演示）》、2 道题、`submitFlow.supported=true`；提交 200，`submissionId=1`、`status=SUBMITTED`、`reviewStatus=PENDING`、回执 `no=SUB-1`、answers 2、withdrawable true；刷新后 todo=0/submitted=1；BFF 撤回 200 `status=WITHDRAWN`；刷新后 todo=1/submitted=0/receipts=0；数据库最终提交0/答案0/撤回审计1/撤回Outbox1。冒烟文件：`C:\Users\34972\.edupotato-runtime\smoke-homework-*.json`、`smoke-homework-server.*.log`。
- 文档：更新 `server/docs/API.md`（§3F、raw withdraw、报告事件）、`server/README.md`（能力表/配置/调用顺序/报告口径/演示作业说明）、根 `后端问题清单.md` 与 `前端问题清单.md`（含逐题提交/撤回前端交接契约）。明确本轮未修改 `web/`，现有文件上传式提交页需前端按逐题文字契约切换；未修改安装器或发布签名。
- 独立审查：`homework-flow-reviewer` 只读审查确认**后端 P0=0、P1=0，可提交**；P1-1 为端到端的前端契约未迁移（正式浏览器提交页仍发送 `files/pages/mode`、没有 `answers`，后端会明确 422；这项不属于后端 diff，但阻断“仅靠当前前端从浏览器完成新流程”，已写入根 README、前端清单与本节作为交接，不宣称前端已完成）。
- 审查 P2 处理：① 撤回等锁后重新取时钟检查截止时间，避免等锁跨过截止点后删除（已修；现有集成测试覆盖截止前撤回/截止后拒绝，未另加时钟白盒用例）；② 演示作业识别增加精确描述条件，仅对 `PUBLISHED` 演示作业顺延截止时间，同名自建作业不受影响；补种子测试覆盖同名 `OFFLINE` 自建作业不被顺延；③ 复核/撤回并发测试已包含真实并发请求与两种合法终态断言，但未在取锁点加白盒屏障（作为非阻断 P2 记录）；④ 报告投影无锁重建的多实例并存风险与幂等重放返回旧快照属既有单机/通用设计边界，学校单机演示不触发；⑤ 演示种子缺教师/题目会静默跳过、并发多实例启动无唯一约束保护，记录为低风险边界；⑥ 补 `server/.env.example` 的 `MPE_SEED_DEMO_HOMEWORK` 与根 README/API 汇总口径，页面导览/截图需前端切换后同步。P2 修复后专项 `homework-submit-withdraw-targeted3.log` 6/6 通过；提交前最终全量回归见日志 `maven-homework-submit-withdraw-all2.log`。

## 33. 2026-12-24：前端逐题提交整合与 v0.1.1 MSI 发布

- 背景：用户要求“打包新的 MSI 并发布”。远端 `main` 新增前端提交 `a2be73b`（逐题文字提交页/回执/批改结果、D-19 账号留空、D-05 cleanup 窄豁免），与 `feat/backend-mvp` 分叉较早，不能直接整分支覆盖。
- 整合提交 `93abb2bc5e6be90fd7d6c5ca70bdca7355dbb2e0`（父提交 `28d3e84` 后端 + `a2be73b` 前端）：在隔离 worktree 合并后解决 8 个冲突文件——`README.md`、`web/src/api/auth.ts`、`web/src/stores/session.ts`、`web/src/views/common/AccountSetupView.vue`、`web/src/views/student/HomeworkSubmitView.vue`、`web/src/views/student/ProfileView.vue`、`web/src/views/teacher/ProfileView.vue`、`web/tests/unit/session.spec.ts`。取舍：采用新的逐题作答 `HomeworkSubmitView` 与前端密码/账号规则；保留真实模式 `/v1/bff/student/*`、`/v1/bff/teacher/profile*` 及登录/首改密后的 `/v1/bff/me/context` hydrate，账号改密继续透传 `currentPassword`；session 同时暴露整合线 `classes/classIds` 与主分支 `account/hasSessionHint`；D-20 显示名同步应用到 BFF profile 保存；D-19 账号留空与 `validateNewPassword` 保留。
- 测试适配（整合线语义非放宽断言）：`homeworkSubmit.spec.ts` 夹具原来硬编码截止 `12-23 23:59`，跨日后被真实计时器判为已截止，改为相对“明天 23:59”；`ux.spec.ts` 的 D-20 断言改为整合线 BFF 保存路径；`authBootstrap.real.spec.ts` 为新增 `/api/v1/bff/me/context` 请求补充响应/调用次数，D-19 改密用例填写当前密码并断言 `currentPassword` 透传；`session.spec.ts` 同时保留主分支账号/hint 用例与整合线真实上下文 hydrate 用例。
- 前端验证：`npm ci`；`npm run typecheck` 通过；`npm run test:unit` **281/281**（221 mock + 60 real）；`VITE_API_BASE_URL=/ npm run build:prod` 成功；`npm run test:prod-scan` **40/40**。定向 E2E（Windows Edge）：`report-fixes` 56/56、`homework-flow` 70/70、`cleanup` 57/59；两项失败均为“单词本添加/刷新后仍在”，该模块在本机 Edge 组合序列中失败，但用同一构建和浏览器隔离复现 `focus/专注` 添加成功、`mpe-local-v1:student.tools.words` 已持久化；`ToolsView` 与 `main` 仅差 BFF 路径映射且 mock 客户端等价，判断为非阻断测试时序/夹具问题，记录待前端后续稳定化。`docs/release/qa` 由本机 prod-scan 覆盖的路径/时间差异未提交，保留仓库原 QA 报告。
- 本地 MSI 构建：在整合树运行 `installer/build-msi.ps1 -Version 0.1.1`，使用 Release `runtime-mysql-9.7.0`（59,057,600 bytes，SHA256 `4b7e504a069b1760a96b332e84afab386f1c90c7e56840aef74d8cf82295a080`）与缓存 WiX 3.14.1；构建内前端 281 项、后端 **48/48**、JAR Manifest `Implementation-Version: 0.1.1`；本地产物体积 104,745,965 bytes、SHA256 `242e0e27d3a36f3f46ad538ab7832d684407d176248b645c4e66118fb0ecd7e1`。本地产物不直接作为 Release 资产。
- 本地安装验收：`msiexec /i` 安装本地 MSI exit 0，安装目录 `%LOCALAPPDATA%\Programs\EduPotato`，注册版本 0.1.1，安装自定义动作 bootstrap 成功；安装后的脚本/JRE/JAR/MySQL 在隔离数据目录（不触碰用户数据）首次启动，health UP、18080/33306 监听；首页引用新 `assets/index-Dl1elCus.js` 且返回 200、favicon.svg 200；学生首次改密 200，BFF 返回种子作业 1 份/2 题，提交 200（回执 `SUB-1`、2 题答案、withdrawable=true），撤回 200（`WITHDRAWN`，列表恢复 todo=1/submitted=0）。验证后 `msiexec /x` 卸载 exit 0，安装目录移除、用户 `%LOCALAPPDATA%\EduPotatoData` 保留、隔离数据目录清理、端口释放。GitHub 授权时出现 Confirm access 二次验证，已用声音提示用户并在授权窗口由用户完成验证（未读取或代填验证码）。
- 推送与发布：`feat/backend-mvp` 推送 `93abb2b`；annotated tag `v0.1.1` 指向 `93abb2b`，推送标签触发 Actions 运行 `51498140107`（`Release Windows MSI`），job `build-windows-msi` **success**（Checkout、Java17、Node22、npm ci、MySQL runtime 下载及测试库、前后端测试/打包、MSI 构建、上传 artifact、创建 Release 均成功）。正式 Release：<https://github.com/potato-education-ai-platform/potato-education-ai-platform/releases/tag/v0.1.1>；资产 `EduPotato-Demo-Setup-0.1.1-x64.msi` **104,745,965 bytes**、SHA256 `65b1ff85858dcd0b6307bf4be10f531e965f180a8010377e50a2b517c7bf296c`；`.sha256` 101 bytes；Actions 日志 `gh-release-v0.1.1-run.log`、观察日志 `gh-release-v0.1.1-watch.log`。官方资产已通过 `gh release download` 重新下载并校验 SHA256/侧车一致，保存在 `installer/out/`。
- 发布文档：README 更新“当前发布 v0.1.1”、资产链接、SHA256、安装文件名和下一步标签示例；`installer/README.md` 增加 v0.1.1 验收记录；`后端问题清单.md`/`前端问题清单.md` 更新前端已集成状态与 E2E 说明。安装包仍未 Authenticode 签名，按学校实验口径非阻断。
