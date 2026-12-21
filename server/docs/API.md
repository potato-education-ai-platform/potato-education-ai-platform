# MPE Backend MVP API

Base URL（本地）：`http://127.0.0.1:8080`。

## 1. 通用约定

- JSON 使用 camelCase；时间使用 ISO-8601 UTC（例如 `2026-12-23T10:00:00Z`）。
- 除 `/v1/auth/login`、`/v1/auth/refresh`、`/v1/auth/logout` 和健康检查外，均需 `Authorization: Bearer <accessToken>`。
- 所有写操作（作业创建、提交、复核）必须带 `Idem-Key` 请求头；每个独立业务动作生成一个新 key，重试同一动作使用原 key。幂等键区分大小写，记录保留 24 小时；过期后相同 key 可以开始新的动作。
- 成功响应统一：

```json
{"code":"MPE-00-000","message":"ok","traceId":"request-trace","data":{}}
```

- 错误响应 `data` 为 `null`；HTTP 状态码与业务码同时表达错误，例如：

```json
{"code":"MPE-03-410","message":"相同幂等键对应不同的请求内容","traceId":"...","data":null}
```

- 可通过 `X-Trace-Id` 传入安全字符（字母数字 `_.:-`，最多 64 位）的追踪号，响应始终返回 `X-Trace-Id`；日志也使用它做关联。

## 2. 认证接口

### POST `/v1/auth/login`

公开接口。请求体：

```json
{"loginName":"TEA12345","password":"12345678","role":"TEACHER"}
```

`role` 可省略仅当账号只有一个角色；多角色账号必须指定。成功时：

- 响应体 `data`：`tokenType`、`accessToken`、`expiresInSeconds`、`accessExpiresAt`、`account`（含 `id/loginName/displayName/schoolId/activeRole/roles`）。
- 响应头 `Set-Cookie: mpe_refresh=<随机刷新令牌>; Path=/v1/auth; HttpOnly; SameSite=Lax; ...`。刷新令牌不在 JSON 中返回。
- 角色/密码错误、账号禁用或锁定统一返回相同的 401 `MPE-02-001`“账号或密码错误”，避免账号状态枚举；连续 5 次错误密码锁定 10 分钟（期间即使密码正确也返回同一通用 401）。

### POST `/v1/auth/refresh`

公开接口，仅使用 `mpe_refresh` Cookie。成功返回新的 `accessToken` 与轮换后的刷新 Cookie；旧刷新令牌立即不可再用。若检测到已轮换的旧刷新令牌被重放，服务端会撤销该令牌之后的整条轮换会话链，并要求重新登录。未登录/过期/重放/账号无效返回 401。

### POST `/v1/auth/logout`

公开接口；尽可能撤销 Bearer 对应会话，并用 Cookie 撤销对应会话；同时返回已过期的 `mpe_refresh` Cookie。

### GET `/v1/auth/me`

需要登录。返回当前账号的 `account` 信息（含有效 `activeRole` 与账号拥有的全部 roles；**只有 activeRole 生效**）。

## 3. 身份/组织读接口

| 方法 | 路径 | 角色 | 说明 |
| --- | --- | --- | --- |
| GET | `/v1/teacher/classes` | TEACHER | 当前任课/班主任的有效班级列表（按班级聚合学科和任职类型） |
| GET | `/v1/parent/children` | PARENT | 当前有效绑定的孩子列表（返回 `studentId`，不是登录账号 ID） |
| GET | `/v1/admin/users` | ADMIN | 只返回账号 `schoolId` 所属学校的用户摘要，不返回密码/令牌 |

## 4. 作业与学情

### 教师：GET `/v1/teacher/questions?subjectCode=MATH`

返回本校 ACTIVE 题库（含参考答案与默认分值，属于教师可见内容）。`subjectCode` 可省略。

### 教师：POST `/v1/teacher/homework/create`

必带 `Idem-Key`。教师必须在目标班级有该学科的有效任教学关系；创建即发布（MVP 暂不提供草稿）。

```json
{
  "classId": 1,
  "subjectCode": "MATH",
  "title": "一次函数巩固练习",
  "description": "请写出必要步骤",
  "dueAt": "2026-12-23T10:00:00Z",
  "questions": [
    {"questionId": 1, "score": 10.0},
    {"questionId": 2, "score": 10.0}
  ]
}
```

`dueAt` 必须晚于当前 UTC 时间；同一题不能重复；每题分数必须 >0；题目必须属于本校且学科一致。成功返回 `id`、班级、状态 `PUBLISHED`、总分、题列表等 `HomeworkView`。相同 key + 相同请求体返回首次结果；同 key 不同请求体返回 409 `MPE-03-410`。

### 教师：GET `/v1/teacher/homework?classId=1`

返回当前教师有效任职班级中**自己任教学科**的作业（含题面、总分、截止时间），可按 `classId` 过滤；只能查询自己有有效任职的班级与学科。`classId` 可省略。

### 教师：GET `/v1/teacher/homework/{homeworkId}/submissions`

只允许该作业所属班级、且在该班任教该作业学科的教师读取；返回每份提交的学生姓名/学号、状态、复核状态、正式分及逐题答案、评分、是否正确、教师评语。未复核时 score/评语为空。

### 学生：GET `/v1/student/homework`

返回当前学生所在班级的已发布作业及题面（**不返回参考答案**），附带本人的 `submissionId/submissionStatus/reviewStatus/finalScore`（未提交时为空）。

### 学生：POST `/v1/homework/submit`

必带 `Idem-Key`。请求体：

```json
{
  "homeworkId": 1,
  "contentText": "完成作业",
  "attachmentKey": null,
  "answers": [
    {"questionId": 1, "answerText": "5"},
    {"questionId": 2, "answerText": "与 y 轴交于 (3,0)"}
  ]
}
```

必须属于作业所在班级、作业已发布且未过截止时间；必须逐题提供且不能重复；至少有一项文字/附件/答案内容。每个学生对同一作业只允许一份提交，重复提交（不同幂等 key）返回 409 `MPE-03-409`。成功返回 `submissionId/homeworkId/status=SUBMITTED/reviewStatus=PENDING/submittedAt`。

### 教师：POST `/v1/homework/review`

必带 `Idem-Key`。教师必须是在该作业所在班级有效任教该学科的教师。请求体：

```json
{
  "submissionId": 1,
  "overallComment": "订正第二题的交点坐标",
  "answers": [
    {"questionId": 1, "score": 10.0, "comment": "正确"},
    {"questionId": 2, "score": 4.0, "comment": "步骤不完整"}
  ]
}
```

必须对该作业全部题目逐题评分且不重复，`0 <= score <= 题目满分`。**正确性由服务端按“得分是否等于题目满分”统一派生**，请求不接收也不信任独立的 `correct` 字段，从而保证正式分、逐题 `is_correct`、错题记录与报告口径一致。成功时在**同一事务**中更新提交/作答、写复核记录、错误题进入错题表、写审计、插入 Outbox 事件。返回 `submissionId/reviewStatus=REVIEWED/finalScore/reviewedAt/outboxEventId`。已复核提交再次用新 key 复核返回 409，不覆盖首次正式成绩。

### 学生：GET `/v1/student/submissions/{submissionId}`

只能读自己的提交；包含逐题答案、评分、是否正确、教师评语；他人提交返回 403。

### 学生：GET `/v1/student/report`

读取自己的学情报告。报告由 Outbox Worker 异步投影：提交事件会更新 `submittedCount`（即使尚未复核），复核事件再更新 `reviewedCount` 与成绩/掌握度指标；尚未生成返回 404 `MPE-03-404`。字段：`studentId/studentName/studentNo/submittedCount/reviewedCount/earnedTotal/possibleTotal/masteryRate/generatedAt/version`。其中 `earnedTotal/possibleTotal/masteryRate` 只基于已复核提交。

### 家长：GET `/v1/parent/report?childId=<studentId>`

必须对 `childId` 有有效绑定授权；只返回该孩子报告，不能凭请求参数查看其他学生。未绑定返回 403。

## 5. 课程与学习（curriculum）

课程状态机：`DRAFT` → `PENDING_REVIEW` → `PUBLISHED` 或 `REJECTED`；`REJECTED` 可补充课时后重新提审，`PUBLISHED` 后 MVP 不允许直接改课时。所有写接口必须带 `Idem-Key`。

| 方法 | 路径 | 角色 | 说明 |
| --- | --- | --- | --- |
| GET | `/v1/teacher/courses` | TEACHER | 仅返回本人创建的课程摘要（含状态、课时数、总时长） |
| GET | `/v1/teacher/courses/{courseId}` | TEACHER | 本人课程详情与课时；非创建人 403 |
| POST | `/v1/teacher/courses/create` | TEACHER | 创建草稿：`title/description?/subjectCode/gradeCode/coverKey?` |
| POST | `/v1/teacher/courses/{courseId}/lessons` | TEACHER | 为本人 DRAFT/REJECTED 课程新增课时：`lessonNo`（正整数、课程内唯一）、`title`、`contentText?`、`videoKey?`、`durationSeconds?` |
| POST | `/v1/teacher/courses/{courseId}/submit-review` | TEACHER | 本人 DRAFT/REJECTED 且至少 1 课时，进入 `PENDING_REVIEW`；否则 409/422 |
| GET | `/v1/admin/courses?status=` | ADMIN | 仅本校课程，可按状态过滤 |
| GET | `/v1/admin/courses/{courseId}` | ADMIN | 本校课程详情与课时 |
| POST | `/v1/admin/courses/{courseId}/review` | ADMIN | 仅本校 `PENDING_REVIEW` 课程；`decision=APPROVE|REJECT`、`comment?`；通过→PUBLISHED，拒绝→REJECTED，并写审核表/审计 |
| GET | `/v1/student/courses?subjectCode=` | STUDENT | 仅本校 PUBLISHED 课程；含课时数/总时长与本人的 `enrolled/enrollmentId/progressPercent` |
| GET | `/v1/student/courses/{courseId}` | STUDENT | 已发布且本校课程详情；未发布/外校 404；含课时列表、本人逐课时进度和整体进度 |
| POST | `/v1/student/courses/{courseId}/enroll` | STUDENT | 仅已发布本校课程；重复选课自然返回同一 `enrollmentId` |
| POST | `/v1/student/lessons/{lessonId}/progress` | STUDENT | 必须已选课、课程已发布；请求 `progressPercent`(0–100) 与 `lastPositionSeconds`(0–课时时长)。进度不能回退；100 自动 COMPLETED 并写完成时间；全部课时完成则选课状态 COMPLETED |

整体 `progressPercent` = 所有课时进度百分比之和 / 课时的总数量（向下取整，未开始的课时按 0 计）。新增/重复课时号由数据库唯一约束拒绝（409）。课程与进度变更写审计；删除/内容审核供应商/视频上传与播放尚未实现，`contentText`/`videoKey` 仅保存文本/对象键。

## 6. 通用内容审核与管理读模型（governance）

内容先审后发：提交后内容为 `PENDING_REVIEW` 且生成唯一审核任务 `PENDING`；管理员通过→内容 `PUBLISHED`、任务 `APPROVED`；拒绝→两者 `REJECTED`。裁决使用条件更新，只能成功一次。提交/裁决写接口必须带 `Idem-Key`。

| 方法 | 路径 | 角色 | 说明 |
| --- | --- | --- | --- |
| POST | `/v1/content/submissions` | 已登录且账号关联学校 | 提交内容：`contentType=POST|COMMENT`、`title?`(≤160)、`body`(非空≤10000 字符)。返回内容详情和 `reviewTaskId`；未审核不出现在发布流 |
| GET | `/v1/content/items/{contentId}` | 作者 / 本校 ADMIN | 查看内容与审核状态；其他用户 403，不存在 404 |
| GET | `/v1/content/published?contentType=&limit=` | 已登录且账号关联学校 | 仅返回本校 `PUBLISHED` 内容，按发布时间倒序；`limit` 默认20、夹取1–200 |
| GET | `/v1/admin/review/tasks?status=&limit=` | ADMIN | 仅本校审核任务，可按 `PENDING|APPROVED|REJECTED` 过滤；`limit` 默认100、夹取1–200 上限 |
| POST | `/v1/admin/review/tasks/{taskId}/decision` | ADMIN | 仅本校 `PENDING` 任务；`decision=APPROVE|REJECT`、`comment?`(≤1000)。同事务更新任务与内容、写审计；重复裁决 409 |
| GET | `/v1/admin/overview` | ADMIN | 本校用户/教师/学生/班级/课程总数、已发布/待审课程数、待审/已发布内容数 |
| GET | `/v1/admin/audit-logs?action=&limit=` | ADMIN | 仅本校审计日志，按 id 倒序；可按动作精确过滤（如 `CONTENT_APPROVED`）；`limit` 默认50、夹取1–200 |

审核任务视图包含内容正文、作者显示名、状态、审核人显示名/意见/时间，供管理员审核；普通成员不能读审核队列。`/v1/admin/overview` 与审计查询均为本校范围，依赖当前 `activeRole=ADMIN`，不会返回外校数据。当前内容流为只读发布流，评论互动、通知、第三方机审尚未实现。

## 7. 通知与社区互动（communication）

站内通知只返回/修改当前登录用户本人的记录；课程审核与内容审核（含评论）在同一数据库事务中向作者写入通知。社区读取仅限账号关联学校且内容已 `PUBLISHED`。

| 方法 | 路径 | 角色 | 说明 |
| --- | --- | --- | --- |
| GET | `/v1/notifications?unreadOnly=false&limit=50` | 已登录用户 | 仅本人通知，按 id 倒序；`limit` 夹取1–100；可只看未读 |
| GET | `/v1/notifications/unread-count` | 已登录用户 | 本人未读通知数 |
| POST | `/v1/notifications/{notificationId}/read` | 通知收件人 | 必填 `Idem-Key`；本人通知幂等标记已读并返回 `readAt`；他人通知 404 |
| POST | `/v1/notifications/read-all` | 已登录用户 | 必填 `Idem-Key`；本人全部未读标已读，返回 `updated` 数量；同 Key 重放同结果 |
| GET | `/v1/community/posts?limit=20` | 已登录且关联学校 | 本校 PUBLISHED 顶帖，含 `likeCount/commentCount/likedByMe`；`limit` 夹取1–100 |
| GET | `/v1/community/posts/{postId}/comments?limit=50` | 已登录且关联学校 | 仅指定本校 PUBLISHED 顶帖的 PUBLISHED 子评论，按发布时间正序；`limit` 夹取1–100 |
| POST | `/v1/community/posts/{postId}/comments` | 已登录且关联学校 | 必填 `Idem-Key`，正文非空≤2000；父级必须是本校 PUBLISHED POST；生成 COMMENT `PENDING_REVIEW` 和审核任务，**不会直接公开** |
| POST | `/v1/community/contents/{contentId}/likes` | 已登录且关联学校 | 必填 `Idem-Key`，请求 `{"liked": true|false}`；只能操作本校 PUBLISHED 内容；重复赞/取消自然幂等，返回 `liked` 与总 `likeCount` |

通用内容提交 `/v1/content/submissions` 的请求含可选 `parentContentId`：POST 禁止指定父级；**COMMENT 必须指定**同校 PUBLISHED POST 的 `parentContentId`，且评论正文统一限制2000字符（另 POST 正文≤10000）；V8 数据库 CHECK 同时保证 COMMENT 必有父级、有父级的只能是 COMMENT。评论通过 `/v1/admin/review/tasks/{id}/decision` 审核通过后才进入列表；拒绝的评论不会公开。审核结果通知 `type` 为 `COURSE_APPROVED/COURSE_REJECTED/CONTENT_APPROVED/CONTENT_REJECTED`。当前未实现无限私信、关注和实时推送。

## 8. AI 学习助手、人工复核与评测（ai）

当前仅提供**本地确定性规则演示适配器**：`provider=local-rule`、`model=deterministic-template-v1`、`promptVersion=tutor-prompt-v1`，不联网、不调用真实大模型，不给出可靠学科答案，并在输出/安全标记中明确 `LOCAL_RULE_DEMO`、`NOT_A_REAL_LLM`。真实模型尚未配置；后续新 Provider 仍必须保持以下治理边界。

| 方法 | 路径 | 角色 | 说明 |
| --- | --- | --- | --- |
| GET | `/v1/ai/info` | 已登录用户 | 返回当前 provider/model/promptVersion、`realLlm=false`、`requiresHumanReview=true` |
| POST | `/v1/ai/tutor` | 已登录且关联学校 | 必填 `Idem-Key`；`question` 非空≤1000、`subjectCode?`≤32。同账号最近60秒默认最多10次（`MPE_AI_MAX_REQUESTS_PER_MINUTE`，超限429 `MPE-02-003`）；同账号并发由 V11 配额锚点行锁串行计数，无法用不同 `Idem-Key` 绕过。仅保存问题+学科的服务端 keyed HMAC-SHA256 摘要（`MPE_PRIVACY_HMAC_SECRET`，生产必须改独立强密钥），不保存原文；成功返回 `invocationId/status/provider/model/promptVersion/answerText/steps/confidence/requiresHumanReview/safetyFlags/latencyMs`。provider异常记 `FAILED`/`PROVIDER_ERROR`；返回 null/空白/超长/步骤/置信度/安全标记不合约记 `FAILED`/`INVALID_PROVIDER_OUTPUT`，不泄漏异常细节 |
| GET | `/v1/ai/invocations/{invocationId}` | 调用者本人 / 本校 ADMIN | 仅本人或本校管理员可读结构化结果、耗时与 `submittedContentId`；其他账号403 |
| POST | `/v1/ai/invocations/{invocationId}/submit-review` | 调用者本人 | 必填 `Idem-Key`；仅成功且尚未提交的本人 AI 草稿；生成普通 `POST` 内容（标题“AI 学习助手草稿（待人工复核）”）进入 `PENDING_REVIEW`，同事务关联 `submittedContentId`；同 Key 重放返回首次内容，不同 Key 再次提交409。**AI 输出绝不会自动发布**，仍需本校管理员按内容审核接口人工通过 |
| POST | `/v1/admin/ai/evaluations` | ADMIN | 必填 `Idem-Key`；用内置3个固定用例验证当前适配器契约（非空回答、步骤、置信度、非真实模型/人工复核标记）。返回并保存运行与逐用例结果；`scorePercent` 只是本地契约通过率，不代表模型质量，不调用真实模型 |
| GET | `/v1/admin/ai/evaluations/{runId}` | ADMIN | 仅本校评测记录及逐用例结果；不存在/外校404 |

AI 调用强制 `requiresHumanReview=true`、`confidence` 为 LOW/MEDIUM/HIGH；当前本地适配器固定 LOW。审计 `AI_TUTOR_ANSWERED/AI_TUTOR_FAILED/AI_DRAFT_SUBMITTED_FOR_REVIEW/AI_EVALUATION_RUN` 仅记技术 ID/耗时/状态/内部错误码，不记问题原文或回答正文。幂等记录 `request_hash` 也使用 keyed HMAC-SHA256；密钥轮换会影响未过期幂等键重放匹配，上线后需按运维窗口谨慎轮换。评测直接调用当前 Provider，不占用户限流额度；目前未实现流式输出、会话上下文、真实模型 HTTP 客户端或自动评分。

## 9. 错误码

| 业务码 | HTTP | 含义 |
| --- | ---: | --- |
| `MPE-00-000` | 200 | 成功 |
| `MPE-01-001` | 400 | 参数校验失败 |
| `MPE-01-002` | 400 | 写操作缺少 `Idem-Key` |
| `MPE-01-405` | 405 | 请求方法不支持 |
| `MPE-01-415` | 415 | 请求 Content-Type/媒体类型不支持 |
| `MPE-02-001` | 401 | 未登录、令牌/刷新令牌无效、账号或密码错误/锁定 |
| `MPE-02-002` | 403 | 已登录但无角色或数据范围权限 |
| `MPE-03-001` | 422 | 业务规则不满足（如截止、题目/分数规则） |
| `MPE-03-404` | 404 | 资源不存在（或报告未生成） |
| `MPE-03-409` | 409 | 状态冲突（重复提交/复核、请求处理中） |
| `MPE-03-410` | 409 | 幂等 key 重用于不同请求体 |
| `MPE-04-001` | 502 | 外部依赖错误（预留） |
| `MPE-05-001` | 500 | 未预期系统错误（响应不暴露堆栈） |

## 10. 健康检查

`GET /actuator/health` 公开返回 UP/DOWN；`GET /actuator/info` 公开。其余 Actuator 端点未暴露。
