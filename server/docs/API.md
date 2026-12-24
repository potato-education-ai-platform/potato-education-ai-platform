# MPE Backend MVP API

Base URL（本地）：`http://127.0.0.1:8080`。

## 1. 通用约定

- JSON 使用 camelCase；时间使用 ISO-8601 UTC（例如 `2026-12-23T10:00:00Z`）。
- 除 `/v1/auth/login`、`/v1/auth/refresh`、`/v1/auth/logout` 和健康检查外，均需登录。API 客户端可带 `Authorization: Bearer <accessToken>`；浏览器前端使用登录/刷新设置的 HttpOnly `mpe_access` Cookie（`credentials:include`），两个方式等价，Bearer 优先。
- 所有写操作必须带幂等键；兼容 `Idem-Key` 与 2026-12-22 前端发送的 `Idempotency-Key`（二者等价，旧名优先）。每个独立业务动作生成一个新 key，重试同一动作使用原 key。幂等键区分大小写，记录保留 24 小时；过期后相同 key 可以开始新的动作。Cookie 认证的非安全请求若含浏览器 `Origin`，必须匹配 `MPE_CORS_ORIGINS` 或同源，否则 403 `MPE-02-002`。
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
{"account":"TEA12345","password":"12345678","role":"teacher"}
```

兼容旧字段 `loginName` 与大写 `role`；`role` 可省略仅当账号只有一个角色，多角色账号必须指定。成功时：

- 响应体 `data`：`tokenType`、`accessToken`、`expiresInSeconds`、`accessExpiresAt`、`account`（含 `id/loginName/displayName/schoolId/activeRole/roles`），并附前端兼容别名 `role`（小写）、`name`、`mustChangePassword=false`（当前真实账号无需强制改密）。
- 响应头设置 `mpe_access=<accessToken>; Path=/; HttpOnly; SameSite=...` 与 `mpe_refresh=<随机刷新令牌>; Path=/v1/auth; HttpOnly`。刷新令牌不在 JSON 中返回；退出同时清空两条 Cookie。
- 角色/密码错误、账号禁用或锁定统一返回相同的 401 `MPE-02-001`“账号或密码错误”，避免账号状态枚举；连续 5 次错误密码锁定 10 分钟（期间即使密码正确也返回同一通用 401）。

### POST `/v1/auth/refresh`

公开接口，仅使用 `mpe_refresh` Cookie。成功返回新的 `accessToken`、设置新的 `mpe_access` 与轮换后的刷新 Cookie；旧刷新令牌立即不可再用。若检测到已轮换的旧刷新令牌被重放，服务端会撤销该令牌之后的整条轮换会话链，并要求重新登录。未登录/过期/重放/账号无效返回 401。

### POST `/v1/auth/logout`

公开接口；尽可能撤销 Bearer 或 Cookie 对应会话，并用 Cookie 撤销对应会话；同时清除已过期的 `mpe_access` 与 `mpe_refresh` Cookie。

### GET `/v1/auth/me`

需要登录。返回当前账号的 `id/loginName/displayName/schoolId/activeRole/roles/mustChangePassword`，另含前端兼容别名 `role`（小写 activeRole）与 `name`（displayName）；**只有 activeRole 生效**。

### POST `/v1/auth/account` 与 `/v1/auth/first-password`

两者都要求已登录（Bearer 或 Cookie），且只能操作当前 activeRole 的账号。请求 `{role, account, name, password?, currentPassword?}`：`role` 必须等于当前 activeRole（不区分大小写），`account` 为新的登录名（3–40、无空白、唯一），`name` 为显示名。`/v1/auth/first-password` 仅当账号 `must_change_password=1` 时可调用、`password` 必填；普通 `/v1/auth/account` 修改密码必须提供 `currentPassword` 且校验通过。密码 6–64 位；成功改密会保留当前会话并撤销该账号其他会话。**`mustChangePassword=true` 的主体通过认证过滤器限制只能调用 `/v1/auth/me`、`/account`、`/first-password`、`/logout`、`/refresh` 与登录；其他业务接口返回 403 `MPE-02-002`“首次登录必须先修改初始密码”，直到真正设置新密码。只改显示名/账号不会清除标记。**

## 3. 身份/组织读接口

| 方法 | 路径 | 角色 | 说明 |
| --- | --- | --- | --- |
| GET | `/v1/teacher/classes` | TEACHER | 当前任课/班主任的有效班级列表（按班级聚合学科和任职类型） |
| GET | `/v1/parent/children` | PARENT | 当前有效绑定的孩子列表（返回 `studentId`，不是登录账号 ID） |
| GET | `/v1/admin/users` | ADMIN | 只返回账号 `schoolId` 所属学校的用户摘要，不返回密码/令牌 |

## 3A. 管理后台 BFF（`/v1/bff/admin/*`）

2026-12-22 新前端生产版管理后台使用以下 BFF。所有接口要求 activeRole ADMIN，并按会话学校（`principal.schoolId`）隔离；旧 `/v1/admin/*` 等接口保持不变。所有写接口支持 `Idem-Key`/`Idempotency-Key`，记录审计，业务失败随幂等事务回滚。`users/create`、`teachers/create` 返回一次性 `loginName` 与 `initialPassword`（首次登录必须改密）；响应在幂等缓存中仅保存 `enc:` AES-GCM 密文，重放时内存解密；前端不再把密码放 toast，而是下载本地初始凭据 CSV 并中和公式注入。

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/v1/bff/admin/dashboard?range=today\|7d\|month` | 真实数据库统计与审计活动趋势、待审课程/内容待办；未接入支付时本月营收 `¥0`；`POST /dashboard/export` 记审计并返回任务 ID（CSV 由前端本地生成） |
| GET | `/v1/bff/admin/users` | 返回 `stats/grades/roleOptions/list`；列表含本校职工学生及有 ACTIVE 绑定孩子的家长；不返回手机号（`—`） |
| POST | `/v1/bff/admin/users/{create,update,status,import}` | 新建学生/教师/管理员（家长须走绑定流程）；更新姓名/学生班级；启禁用（不能禁用当前管理员）；导入最多 200 行且整事务回滚；仅 role/status 对应字段按契约校验 |
| GET | `/v1/bff/admin/teachers`；POST `.../create`、`.../export` | 真实教师/任教学科/班级聚合；新建教师生成账号与初始密码并写入教师档案；导出记审计 |
| GET | `/v1/bff/admin/classes`；POST `.../create`、`.../update` | `stats/grades/classes/teachers`；班主任/状态存 `mpe_class_profile`；在班人数始终按真实 `mpe_class_student` 统计，忽略客户端传入人数 |
| GET | `/v1/bff/admin/courses`、`/course-detail?id=`；POST `.../create`、`.../update`、`.../status`、`.../review` | 课程列表/详情/创建草稿/编辑；`status` 仅允许 **PUBLISHED→OFFLINE→PUBLISHED**（重新上架要求 `published_at` 非空），DRAFT/REJECTED/PENDING_REVIEW 不能直接上架；`review` 复用 `CurriculumCommandService.reviewCourse` 的提审后审核/通知/课时约束。重复目标状态幂等不改审计 |
| GET | `/v1/bff/admin/review`；POST `.../decision` | 仅列出 `mpe_content_review_task` PENDING；审核复用 `GovernanceService.decideTask`（通过/驳回通知作者，驳回必填理由）；课程审核在课程 BFF 处理，当前未聚合到该队列 |
| GET | `/v1/bff/admin/finance`；POST `.../export`、`.../refund` | 财务页返回 `stats:¥0`、月份选项、趋势空集、订单空列表（不编造订单）；导出只记审计；退款因订单/支付域未实现返回 404，不写成功状态 |
| GET | `/v1/bff/admin/settings`；POST `.../save`、`.../toggle` | `mpe_admin_setting` 持久化学校名/学期/角色说明/通知模板/护眼开关（学校名同时更新 `mpe_school.school_name`）；`logs` 来自最近 20 条真实审计；通知模板仅为配置，短信/微信通道未接入 |

课程状态 `OFFLINE` 已加入旧 `GET /v1/admin/courses?status=` 白名单；`/v1/teacher|student|parent` 的 BFF 批次尚未在本文档列出（下一批）。

## 3B. 教师端 BFF（`/v1/bff/teacher/*`，核心批次）

所有教师 BFF 要求 activeRole TEACHER，并由教师档案与当前学校校验；`classId` 必须是当前教师 **ACTIVE 任教学关系**内的班级，否则 403。未传 `classId` 时默认第一个任教班（列表空时返回空结构）。前端切换班级后显式带 `classId`，不依赖中文班名。以下写接口均需 `Idem-Key`/`Idempotency-Key`、写审计。

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/v1/bff/me/context` | 已登录用户读取自己：教师返回 `teacher.classes[{id,name,label,isHead,subjectCodes}]` 和 `defaultClassId`；家长返回 ACTIVE 绑定 `parent.children[{id,name,klass,studentNo,school,avatar}]` 和 `defaultChildId`；学生返回本人 `studentId/classId/className/studentNo`。该只读路径也在 `mustChangePassword` 的允许清单内，用于首次改密页刷新 |
| GET | `/v1/bff/teacher/home` | 四指标（班级数、待批改作业、学生数、未读通知）、`schedule:[]`（未接排课）、由真实待批改/未读通知生成 `tasks[]`、模板化 `aiBrief`（不伪造 AI 分数）、静态快捷入口 tiles |
| POST | `/v1/bff/teacher/home/tasks` | `{id: pending-review\|unread-notifications, done:boolean}`；保存到 `mpe_teacher_task_state` 并写 `TEACHER_TASK_TOGGLED` 审计，回读 `done` 与标签一致 |
| GET | `/v1/bff/teacher/profile` | 当前教师的账号/学校/职称/学科、真实任教班和学生数；`phone/email` 无来源时返回 `—`；AI 说明为模板不返回假生成内容 |
| POST | `/v1/bff/teacher/profile/save` | `{name,subject,liveRemind,signature}`：更新本人 display_name、教师 subject_code，保存 live_remind/signature_mode 到 `mpe_teacher_pref`；不改变任教学关系授权 |
| GET | `/v1/bff/teacher/classes?classId=` | 班级花名册（仅真实班级学生）、`attendance` 明确为 unknown/未接入考勤、近期成绩仅当前教师创建且 `review_status='REVIEWED'` 的作业按 `final_score*100/total_score` 百分制平均、提交率同样仅本人作业；最近班级公告由 `mpe_class_notice` 实时读出；值日/分组空态 |
| POST | `/v1/bff/teacher/classes/notice` | `{classId,title,body}`（兼容旧中文 `klass` 仅展示不用于授权）；校验本人任教班，写 `mpe_class_notice` 与审计 |
| GET | `/v1/bff/teacher/analytics?classId=` | 仅本人创建作业的已批改成绩：均分/四档分布按满分归一，`mastery:[]`（无知识点权重数据）、`warnings:[]`、diagnosis 基于已批改数量说明；AI 个性化诊断只返回诚实降级文案 |
| POST | `/v1/bff/teacher/analytics/export` | 校验 classId 并写导出审计，仅返回 `{ok:true}`（CSV 由前端浏览器本地生成，不伪造服务端导出任务号） |

正式模式：`loadSessionContext` 在登录、启动 `/auth/me`、首次改密完成后调用 `/v1/bff/me/context`，前端 `session.hydrateContext` 写入 `classes/classIds/children`。教师备课、作业、题库、社区、消息、直播接口以及学生/家长全部 BFF 为后续批次。

### 3B.1 教师备课/作业/题库（第二批，V15）

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/v1/bff/teacher/lessons` | 当前教师自己创建的课程/课时：真实 `courseOptions/chapterOptions/lessons/mine/draft`；教案显示课程状态徽标；没有真实章节时不再提供占位章节选项 |
| POST | `/v1/bff/teacher/lessons/create` | `{course,chapter,name}`；按本人课程标题匹配（课程行 `FOR UPDATE` 后取下一个 lesson_no，避免并发重号）并复用 `CurriculumCommandService.addLesson`（仅本人 DRAFT/REJECTED 课程、原课时号约束/审计）；将 chapter 存 `chapter_name`，响应使用课程真实 status/grade |
| GET | `/v1/bff/teacher/homework` | 当前教师自己创建的作业：`stats/chips/sortOptions/classOptions/typeOptions/items`；真实已提交数、应交人数、截止状态、是否已有提交（有提交 action=grade，无提交 action=edit） |
| POST | `/v1/bff/teacher/homework/create` | **当前前端表单无题目，接口明确返回 422 BUSINESS_RULE，不创建 PUBLISHED 无题作业**：由于旧提交/批改要求 answers 题集与作业题集一致且非空，无题 PUBLISHED 作业会永远无法提交/批改；不生成假题目，待后续题目型作业表单/任务型模型接入。 |
| GET | `/v1/bff/teacher/question-bank` | 本校 ACTIVE 题库：真实题目 id/no/类型/难度/使用次数/题干/知识点标签；`versions/grades=[全部]`（未建模版本/年级，不提供误导筛选），`baskets` 从教师试题篮持久表回读 |
| POST | `/v1/bff/teacher/question-bank/basket` | `{basket:[{id,type,difficultyValue}]}` 最多 200，仅本校 ACTIVE 题目；事务内替换本人 `mpe_teacher_question_basket` 并审计、返回回读结果 |
| POST | `/v1/bff/teacher/question-bank/paper` | `{ids:[...],difficulty}` 1–100 道本校 ACTIVE 题目；校验并写 `TEACHER_PAPER_GENERATED` 审计，只返回 `{ok:true,count}` 不伪造可下载试卷文件；前端提示已明确仅记录组卷意向/校验通过 |

教师社区、消息、直播页面和学生/家长全部 BFF 仍为后续批次。旧 `/v1/teacher/homework` 等旧接口及旧提交/批改规则保持不变。

### 3B.2 教师社区/消息/直播（边界实现）

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/v1/bff/teacher/community` | 只读本校 `PUBLISHED` POST（`governanceRepository.listPublished`）；无分类字段时统一诚实归为“教案分享”，`chips/categories` 也只声明该真实分类；previews/mentors 空，未接入直播预约/导师关注 |
| POST | `/v1/bff/teacher/community/topics` | `{title,category:'教案分享',body}`，标题≤160、正文≤10000；只支持已建模的教案分享分类，其他分类明确 422；委托既有治理 `submitContent(POST)` 写 PENDING_REVIEW+审核任务/审计并返回 `pendingReview:true`，不直接发布；前端收到后提示“已提交审核”且不插入已发布列表 |
| POST | `/v1/bff/teacher/community/interact` | 仅支持 `{type:'like',id,on}`：校验同校已发布内容，点赞 `insertLike` 幂等/取消赞仅当已点赞才删除；仅真实变化写 `TEACHER_COMMUNITY_LIKED/UNLIKED` 审计，返回最新计数；`mark/book/follow` 返回 501“尚未接入”，前端不会假成功 |
| GET | `/v1/bff/teacher/messages` | 返回 chips/quickReplies/真实任教班 classOptions，`sessions:[]`（私信会话/实时基础设施未建，不伪造消息） |
| POST | `/v1/bff/teacher/messages/send` | 明确 501：私信会话与实时消息推送尚未接入，不保存假消息 |
| POST | `/v1/bff/teacher/messages/broadcast` | `{classId?,klass,content}` 新前端传 classId，旧客户端可按唯一中文班名回退；仅当前教师有效任教班，content≤1000，向该班 ACTIVE 学生账号写 `mpe_notification(type=TEACHER_BROADCAST, resource=CLASS)`，同事务审计+外层幂等重放不重发 |
| GET | `/v1/bff/teacher/live` | 诚实离在线空壳：`online:0,total=当前任教班去重学生数,startSeconds:0,quiz空结构`，`title='直播课堂尚未接入'`，所有消息/连麦/学生数组为空，不声称直播或生成假答题 |
| POST | `/v1/bff/teacher/live/{quiz,end}` | 明确 501：直播推流/连麦/实时答题未接入，不写直播/答题状态；前端本地仅保存自己的结束/答题 UI 标记，不代表服务端直播状态 |

至此教师端全部视图已切 BFF。未接入的实时/私信/直播等能力为显式 501 或空壳；学生、家长 BFF 仍为后续批次。

## 3C. 学生端 BFF（核心批次，V16）

所有 `/v1/bff/student/*` 要求 activeRole STUDENT，并通过本人学生档案与当前学校校验。

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/v1/bff/student/profile` | 返回本人姓名/学号/当前班（仅1个真实班级选项）、ACTIVE 家长姓名、偏好 `{eyeCare,notify,remindTime,difficulty}`、`goalSettings.minutes`、`unbound`、真实空 achievements/favorites（未建模） |
| POST | `/v1/bff/student/profile` | 可改姓名(1–20)、eyeCare/notify 布尔、remindTime HH:mm、difficulty≤16、goalMinutes10–120；写 `mpe_student_pref` 并审计，审计只记接受字段。`klass` 与当前班不同→403（学生不能自行调班）；`phone` 非空→422（短信/学校身份验证未接入，不保存号码）；返回 `{ok,profile}` |
| POST | `/v1/bff/student/unbind` | 立即将本人 ACTIVE 家长绑定（含 revoked_at 为将来时间的有效绑定）置 REVOKED/revoked_at=now，写审计，返回最新 profile；家长后续无法读取该生数据 |
| GET | `/v1/bff/student/home` | 仅本人已选 PUBLISHED 课程的当前进度/已完成课时（统计全部已完成进度，不因课程完课而减少）、真实指标与 AI 学伴入口；无课表/任务/连续打卡数据时数组为空、0/说明，不复制演示数字；todayCourse 无进行中课程时为 null |
| GET | `/v1/bff/student/courses` | 本校 PUBLISHED 课程真实列表、课时数、选课人数、本人是否已选与完成进度；空库返回空数组 |
| GET | `/v1/bff/student/course-detail?id=` | 委托 `CurriculumQueryService.studentCourse` 读取本人可见 PUBLISHED 课程详情；缺失/不存在返回 `{empty:true,reason}`；未选课时状态为“未选课”且所有课时 locked，不声称可播放；已选课第一未完成课时为 playing、完成课时 done |
| GET | `/v1/bff/student/classroom` | 当前学生最新 ACTIVE 选课的 PUBLISHED 课程第一课时，返回 courseId/lessonId/courseTitle/lessonNo/lessonTitle/duration、summary 来自真实 content_text、空 files/danmaku/replies（未接入）；返回本课时本人笔记与 noteUpdatedAt；无选课返回空壳 |
| POST | `/v1/bff/student/classroom/notes` | `{courseId?,lessonId?,courseTitle,lessonNo,text}`：新前端传 lessonId，按 lessonId 且本人 ACTIVE enrollment+PUBLISHED 课程校验；旧客户端无 lessonId 才按标题+lessonNo 回退；text≤20000，upsert `mpe_student_lesson_note` 并审计，时间截断到微秒，返回 `{updatedAt}`；非本人课程/课时 404 |

学生作业、练习、社区、消息、直播、成长、课表等页面与家长端全部 BFF 仍为后续批次；无来源内容不伪造。前端 Profile/Home/Courses/CourseDetail/Classroom 已切 `/v1/bff/student`，mock 前缀回退保留。

### 3C.1 学生课表/请假/成长/工具/探索（第二批，V17）

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/v1/bff/student/schedule` | `stats`（未接入课表/考勤明确显示未接入，真实请假记录数）、`leaveTypes`、`leaves` 来自 `mpe_student_leave`（status PENDING→待审批）；`periods/grid/attendance` 无真实来源为空，不生成假课表/考勤 |
| POST | `/v1/bff/student/leave` | `{type∈病假\|事假\|其他,date:YYYY-MM-DD,reason≤200}`；校验日期格式必填，写入本人 PENDING 请假申请并审计，返回 `{ok,leave:{id,type,date,reason,status:'待审批'}}`；不伪造已批准状态、不写家长/教师审批（审批流程未接入） |
| GET | `/v1/bff/student/growth` | 真实已完成课时/已选课程计数；`radar/trend/medals/milestones` 无数据源为空，`unlocked=0`，`comment` 明确无足够真实学情，不冒充 AI 生成；前端去掉“AI模拟评语”提示，改占位说明 |
| GET | `/v1/bff/student/tools` | 返回产品提供的6个学生本机工具元数据（计算器/思维导图/单词/古诗/公式/计划）；工具实际计算/内容保存在浏览器本地，不是服务端AI |
| GET | `/v1/bff/student/explore` | 无真实专题数据源时 `topics:[]`、chips 仅全部、banner 明确“探索内容尚未接入”，不复制演示专题；后续需运营/内容表才能提供真实内容 |

V17 `mpe_student_leave(id, student_id, school_id, leave_type, leave_date, reason, status, timestamps)`，外键到学生/学校。前端 Schedule/Growth/Tools/Explore 已切 BFF。

## 3D. 家长端 BFF（核心批次）

所有 `/v1/bff/parent/*` 要求 activeRole PARENT，并且只能访问 `mpe_guardian` 本人 `mpe_guardian_student_binding` 中 `status=ACTIVE` 且 `(revoked_at IS NULL OR revoked_at > now)` 的学生（种子父账号绑定马小薯）。其他人孩子、未知 childId、缺失 childId 都返回 `{empty:true}`，不回退到其他孩子。

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/v1/bff/parent/children?childId=` | `childId/childName/children`（绑定孩子真实姓名、班、学号、学校、头像字）；仅绑定 ACTIVE 学生账号可见；`settings` 仅返回默认展示值（maxHours/nightOff/community/gameLimit/nightWindow），`scopeNote` 明确设备/权限控制未接入、保存不会生效；`slider` 1–4/0.5，`pendingChildren/guardians` 空 |
| GET | `/v1/bff/parent/home?childId=` | `stats` 真实已完成课时、已选课程、请假申请数；`todayTimeline/homeworkFeed/todos/quickEntries` 无真实数据源为空；`aiBrief` 明确暂无足够真实学情、非生成式摘要；`leaveRecords` 真实记录 |
| GET | `/v1/bff/parent/report?childId=&range=` | **仅累计口径**（range 固定返回 term，ranges 仅 `{key:'term',label:'累计'}`；前端范围切换只保留“累计（当前仅支持）”）：真实累计已完成课时/累计已选课程/请假申请数；考试记录标“未接入”而不显示0场；`bars/radar/exams` 空、`fullMark '—'`；`advice/adviceFallback` 明确暂无真实考试数据、非周期结论、`adviceGenerated:false`；前端标题/导出标题改“家长伴学建议（暂无个性化生成）”，不宣称AI |
| GET | `/v1/bff/parent/schedule?childId=` | 课表 days周一至周五、`timetable:[]`，`attendance:{tag:'未接入',timeline:[],summary}`，stats 未接入/请假记录真实数，leaveTypes/leaveRecords；不造考勤结论 |
| POST | `/v1/bff/parent/leave` | `{childId,type∈病假\|事假\|其他,date:YYYY-MM-DD,reason≤200}`；child 必须当前有效绑定 ACTIVE 学生（否则403）；date 今天起365天内；同学生同日 PENDING 冲突409；写 `mpe_student_leave` PENDING+审计，返回 `{ok,leave.status:'待审批'}`；与学生在同一表，学生端可见；无审批通过流程。V18 生成列唯一约束 `(pending_student_id,pending_leave_date)` 仅对 PENDING 生效，并发/跨家长/学生互抢时数据库兜底且服务捕获为409 |

已切 BFF：Parent HomeView/ReportView/ScheduleView。未切/未实现：ChildView（孩子中心、settings/save、绑定码、邀请家人）、成长档案 Portfolio、Message、Fees（支付）、Health（健康/咨询）、Safety（设备管控）、Education、Profile（通知设置）。这些领域外部能力未接入，不伪造。V18 新增 PENDING 请假唯一约束（复用 V17 mpe_student_leave）。

### 3D.1 家长资料/通知偏好/作品集（V19）

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/v1/bff/parent/profile` | 本人账号 display_name/加入月份（真实）、头像字、relation 固定“家长”、phone 明确“未绑定手机号”（库无手机号字段）；stats：已绑定孩子真实数、沟通记录/缴费订单标“未接入”；children 仅绑定 ACTIVE 孩子；settings 4 项通知偏好从 `mpe_parent_pref` 读或默认；services 空。ProfileView 里的本地昵称/手机号编辑仍是本机存储，未接服务端持久化 |
| POST | `/v1/bff/parent/notify` | `{key∈notice\|report\|fee\|marketing,on:boolean}`；未知 key/非布尔→400；INSERT IGNORE 默认行后按白名单动态列 UPDATE，审计 `PARENT_NOTIFY_PREF_UPDATED`（schoolId=null，actor=本人账户），返回 `{ok,key,on,settings}`。只保存提醒偏好；短信/站内推送渠道尚未接入，settings.desc 明确，绝不宣称已发送 |
| GET | `/v1/bff/parent/portfolio?childId=` | 必须当前家长有效绑定孩子，否则 `{empty:true}`；无成长档案数据源，chips 仅静态分类、overall `stars:0,label:'整合评价（暂无成长档案数据）'`、evaluation/records 空；不伪造星级/奖项，不泄露他人孩子 |

V19 `mpe_parent_pref(account_id PK, notify_notice/notify_report/notify_fee tinyint default 1, notify_marketing tinyint default 0, updated_at)`。新切 BFF：Parent ProfileView、PortfolioView。其余家长页面仍未切。

### 3D.2 家长孩子中心（V20）

- `GET /v1/bff/parent/children?childId=` 沿用绑定孩子/childId 校验；`settings` 从 `mpe_parent_child_setting` 读取当前家长+所选孩子的记录，无记录返回默认 `maxHours:2.5,nightOff:true,community:true,gameLimit:true,nightWindow:'22:00 – 07:00'`；`scopeNote` 明确只保存权限偏好，设备/应用实际管控尚未接入，保存不会限制孩子设备。
- `POST /v1/bff/parent/settings/save`：`{childId,maxHours,nightOff,community,gameLimit}`；仅当前家长有效绑定孩子（否则403）；maxHours 必须数字且 1–4、0.5 步长（非法400）；三项布尔严格 boolean；按(account_id,student_id) upsert 并审计 `PARENT_CHILD_SETTING_SAVED`（schoolId=孩子学校），返回 `{ok,settings}`。只保存偏好，无实际设备管控。
- `POST /v1/bff/parent/children/code`、`POST /children/bind`：**明确 501**“孩子绑定码、学校确认与关系管理流程尚未接入”，不生成验证码、不创建待确认关系。ChildView 仍保留本机孩子资料/共同监护人/邀请家人编辑（localStorage），本批未接服务端，文档已披露。

V20 `mpe_parent_child_setting(account_id,student_id,max_hours DECIMAL(4,1),night_off,community,game_limit,night_window,updated_at, PK(account_id,student_id))`。新切 BFF：Parent ChildView。

### 3D.3 家长消息（诚实边界）

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/v1/bff/parent/messages?childId=` | parentScope+本人绑定 ACTIVE 孩子校验，否则 `{empty:true}`；返回 `notice:{title:'消息服务尚未接入',text:...}`、`conversations:[]`、`dayLabel:''`、`reply:''`、`meetingStatus:{}`；不复制演示聊天、不伪造老师消息或家长会安排 |
| POST | `/v1/bff/parent/messages/send`、`/messages/meeting` | 明确 501“家校消息发送与家长会回复尚未接入，未发送或保存任何内容”，不写会话/回复/本地假成功。Parent MessageView 三处路径已切 BFF |

当前仍未接：家长 Fees（支付）、Health（健康/咨询）、Safety（设备管控）、Education，以及学生社区写操作/消息等。学生作业逐题文字提交与批改前撤回已在 §3F 接入；外部能力保持明确未接入，不伪造。

### 3D.4 家长安全与教育边界

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/v1/bff/parent/safety?childId=` | 仅本人绑定 ACTIVE 孩子，否则 empty；`settings` 为 V20 已保存权限偏好 + `studyWindow:'未接入'`；stats：时长偏好真实 maxHours，其余使用记录/异常提醒/管控状态均“未接入”；`usage:{total:'未接入',rows:[],note}`、`alertsTag:{text:'未接入',tone:'outline'}`、`alerts:[]`、slider 1–4/0.5。不提供设备遥测/异常提醒，不宣称已实际管控 |
| POST | `/v1/bff/parent/settings/save` | SafetyView 复用已有偏好保存（同3D.2），成功 toast 改为“设置偏好已保存；设备/应用实际管控与使用遥测尚未接入，不会实际生效” |
| GET | `/v1/bff/parent/education` | parentScope 且至少一个绑定孩子；无运营内容源返回 `{empty:true,reason:'education-content-not-connected',articles:[],chips:[]}`。EducationView 已切 BFF，并对该 reason 显示“家庭教育内容尚未接入”空态，**不展示**内置演示文章/虚构专家/阅读量；后续需运营后台/内容表才能返回真实文章 |

当前仍未接：家长 Fees（支付）、Health（健康/咨询/预警）、学生若干页面。外部能力保持明确未接入，不伪造。

### 3D.5 家长健康与费用边界（最后两页）

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/v1/bff/parent/health?childId=` | 仅本人绑定 ACTIVE 孩子，否则 empty；stats 4 项全标“未接入”；fitness/screen/mood 均为明确未接入的空结构（bars/raw/tips/weekBars 空、donut value0/label 未接入），不提供医疗/心理诊断；counselTimes/counselBookings 空；counselHint 说明未接入；mood.actionLabel “心理老师预约（未接入）” |
| POST | `/v1/bff/parent/health/counsel` | 明确 501：健康档案与心理老师预约未接入，未保存任何预约或健康信息 |
| GET | `/v1/bff/parent/fees?childId=&paid=` | 仅本人绑定 ACTIVE 孩子，否则 empty；stats 空、chips 五个静态分类、pending null、orders/invoices/services/payMethods 空、`noPaymentBackend:true`；不生成任何假账单/支付方式/缴费状态。FeesView 主内容顶部常驻警告并识别 noPaymentBackend：显示中性“暂无真实账单数据”，不显示绿色“所有账单均已结清”、不推算0笔/¥0，不合并本机演示办理记录 |
| POST | `/v1/bff/parent/fees/pay` | 明确 501：真实支付渠道、账单与退款未接入，未发起支付或更改订单状态 |

家长端全部页面（Home/Report/Schedule/Profile/Portfolio/Child/Message/Education/Safety/Health/Fees）已切 `/v1/bff/parent`。支付、医疗/健康诊断、设备管控、真实家庭邀请/绑定码、短信推送仍明确未接入，不伪造成功。学生端练习、社区写操作、消息、直播、作品集等待补；学生作业逐题提交/撤回已接入（§3F）。

HealthView 对“未接入”用中性 tag、不显示 check/happy 正向暗示，页面常驻“未接入不代表健康正常、不提供医疗或心理诊断建议”警告。

## 3E. 学生剩余页面边界批次（无新迁移）

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/v1/bff/student/community` | studentScope；chips 四个静态分类；posts/groups/stars/reportReasons 均空，saved/joined=false；不复制演示帖子、不伪造同学互动。CommunityView 切 BFF；卡片无内容，发布/收藏/加入小组入口调用501不会本地成功 |
| POST | `/v1/bff/student/community/save`、`/community/groups/join`、`/community/posts` | 均明确 501（社区收藏、小组加入、发帖尚未接入），不保存收藏、不加入/退出小组、不发布动态 |
| GET | `/v1/bff/student/messages` | contacts/notices/quickReplies 空、threads {}；message 明确“消息服务尚未接入/无真实师生会话/发送未接入”；MessageView 切 BFF，空联系人安全 |
| POST | `/v1/bff/student/messages/send` | 明确 501，不发送/不保存任何消息 |
| GET | `/v1/bff/student/live` | 返回 `{empty:true,reason:'live-not-connected'}`；LiveView 在直播UI前显示 AlertBar“直播课堂尚未接入”，不显示正在直播/在线/考题，不启用在线课堂控制；无推流/连麦/实时聊天/答题 |
| GET | `/v1/bff/student/portfolio` | studentScope；chips 五个静态分类，metrics/records 空，term“暂无成长档案数据”；不复制荣誉/评价/作品，PortfolioView 切 BFF 并显示空态 |

学生仍余 Homework/HomeworkSubmit、Practice、AiTutor 四页待后续；这些外部/模型能力不伪造。

## 3F. 学生作业、逐题提交与撤回（无新迁移）

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/v1/bff/student/homework` | studentScope 后复用 `AssessmentQueryService.studentHomeworks`，读取本人当前班级真实 PUBLISHED 作业；`todo[].questions` 逐题返回题面/题型/分值（**不返回参考答案**）；`submitted/graded/receipts/results` 来自真实 submission/answer；`submitFlow.supported:true`、`scope:{maxAnswers:200,maxTextLength:10000,modes:['逐题在线作答']}`；回执含 `answers`、`studentNote`、`graded`、`withdrawable`（仅未批改且截止前为 true）；仍不返回未接入的在线考试/练习结果 |
| POST | `/v1/bff/student/homework/submit` | 必带 `Idem-Key`（兼容 `Idempotency-Key`）。`{homeworkId, contentText?, answers:[{questionId,answerText}]}`；调用真实 `AssessmentCommandService.submitHomework`，要求本班 PUBLISHED、未截止、逐题覆盖且无重复、至少一项非空内容。成功返回 `{ok,homeworkId,submissionId,status:'SUBMITTED',reviewStatus:'PENDING',submittedAt,receipt}`；同 key 同请求重放首次回执，同 key 不同请求 409 `MPE-03-410`，不同 key 重复提交 409 `MPE-03-409`。**文件/图片上传未接入**：携带非空 `files`/`attachmentKey` 明确 422 `MPE-03-001`，不保存文件或不真实回执 |
| POST | `/v1/bff/student/homework/withdraw` | 必带 `Idem-Key`。`{homeworkId}`；仅本人本班、作业 PUBLISHED 且未截止、提交状态 `SUBMITTED` 且 `review_status=PENDING` 时可撤回。事务内锁提交行并删除答案/提交行，写审计 `SUBMISSION_WITHDRAWN` 与 `SUBMISSION_WITHDRAWN` Outbox；返回 `{ok,homeworkId,submissionId,status:'WITHDRAWN',withdrawnAt}`，撤回后可重新提交。教师已批改/状态变化 409 `MPE-03-409`；截止/未发布 422 `MPE-03-001`；无提交 404 `MPE-03-404`；同 key 重放首次结果，不重复删除/审计 |
| GET | `/v1/bff/student/practice` | studentScope；`unavailable:true,message`；entries/weak/weekBars/bank空、accuracy `{value:0,streak:0}`；PracticeView 在正常UI前显示“练习题库尚未接入”，不会开始/提交假练习 |

学生端 AiTutorView 仍使用已有真实 `/v1/student/ai-tutor` 与 `/v1/ai/chat`（真实/已配置模型或明确不可用状态）。当前 BFF 已覆盖管理/教师/家长全部页面与学生除 AiTutor 外页面；文件上传、练习题库等未接入能力保持诚实边界。

### 3F.1 学生真实作业读取与批改回执（自 `c403a67` 起）

- `GET /v1/bff/student/homework` 读本人班级 PUBLISHED 作业；todo 映射 id/标题/学科/发布与截止时间/countdown/urgent/questions；submitted（有提交未批改，`sub` 提交时间与待批改 tag）；graded（`final_score` 非空或 REVIEWED，`results` 给出 score/full/answers/wrong+teacherComment/yourAnswer）；`stats/subjects/sorts` 来自真实数据；`receipts` 含 SUB-id、提交时间、已答题/题数（pageUnit=题）、提交方式、studentNote、逐题答案、graded/withdrawable。
- 教师 `POST /v1/homework/review` 与撤回共用提交行 `SELECT ... FOR UPDATE` 锁；逐题评分 `updateAnswerGrade` 必须影响 1 行，否则事务回滚。复核先完成时撤回 409，撤回先完成时复核 404，不会出现部分答案/部分成绩。
- Outbox：`SUBMISSION_CREATED`、`SUBMISSION_REVIEWED`、`SUBMISSION_WITHDRAWN` 均由 `ReportProjectionService.rebuildForStudent` 按当前提交/答案/复核事实幂等重建（撤回待批改提交会减少 `submittedCount`，已复核成绩不变）；审计动作 `SUBMISSION_CREATED`/`SUBMISSION_REVIEWED`/`SUBMISSION_WITHDRAWN`。
- 边界：BFF 仅支持逐题文字作答，`files`/`attachmentKey` 非空明确拒绝，不声称完成文件上传；练习 `/practice` 仍 unavailable；教师端 BFF 当前无题目创建表单（保持 422）。

### 3E.1 学生真实社区读取与真实点赞（`0829638`）

- `GET /v1/bff/student/community`：studentScope 后调用 `GovernanceRepository.listPublished(schoolId,"POST",accountId,100)`，只返回同校 PUBLISHED POST；映射真实 author/avatar首字/time/title/body/text、真实 likeCount、commentCount、likedByMe；media/tags 空、saved/reported false、mine false；chips 只声明真实归类 all/campus（“全部动态/校园动态”）；groups/stars/reportReasons 仍空，不伪造小组/榜单。
- `POST /v1/bff/student/community/like`：`{postId,on:boolean}`；studentScope→同校 PUBLISHED POST 校验否则404；on 布尔校验；likedBy 后 insertLike 幂等/已赞才 deleteLike；只有真实变化写 STUDENT_COMMUNITY_LIKED/UNLIKED 审计；返回 `{ok,liked:on,likes:最新计数}`；独立 scope `bff:student:community:like`。CommunityView 点赞改为调用该接口并以服务端 liked/likes 更新，pendingLike 禁用防连点。
- 其它社区保存/加入小组/发帖/举报仍明确501；不能本地假成功。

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

### 学生：POST `/v1/homework/withdraw`

必带 `Idem-Key`，请求体 `{"homeworkId":1}`。仅提交本人、本班、PUBLISHED 且未过截止时间的 `status=SUBMITTED`、`review_status=PENDING` 提交可撤回；撤回在提交行排他锁保护下删除答案与提交行，写审计 `SUBMISSION_WITHDRAWN` 及同名 Outbox 事件，返回 `submissionId/homeworkId/status=WITHDRAWN/withdrawnAt`；随后可再次提交。已批改/状态变化返回 409 `MPE-03-409`，已截止或作业非 PUBLISHED 返回 422 `MPE-03-001`，无本人待批改提交返回 404 `MPE-03-404`。同幂等 key 重放首次结果；教师复核使用同一提交行锁，撤回与复核并发时只能一个先完成。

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

读取自己的学情报告。报告由 Outbox Worker 异步投影：`SUBMISSION_CREATED` 更新 `submittedCount`（即使尚未复核）；`SUBMISSION_REVIEWED` 更新 `reviewedCount`、成绩与掌握度指标；`SUBMISSION_WITHDRAWN` 会重建并减少未批改的 `submittedCount`，已复核成绩不变；尚未生成返回 404 `MPE-03-404`。字段：`studentId/studentName/studentNo/submittedCount/reviewedCount/earnedTotal/possibleTotal/masteryRate/generatedAt/version`。其中 `earnedTotal/possibleTotal/masteryRate` 只基于已复核提交。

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

AI 有两层：**管理员配置的真实供应商运行时**（前端各角色 AI 入口使用）和**旧本地确定性展示/评测适配器**（供兼容与契约测试，不能代表真实模型）。二者都保留限流、隐私、审计和人工复核边界。

### 8.1 管理员配置真实 Provider（ADMIN，按学校）

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/v1/admin/ai/config` | 返回本学校的脱敏配置：`provider/baseUrl/model/imageModel/videoModel/keyConfigured/keyMasked/enabled/dailyQuota/timeoutFallback/timeoutMs`，绝不返回 Key 明文或密文 |
| POST | `/v1/admin/ai/config` | 必填幂等键；可部分更新上述字段及 `apiKey`。`apiKey` 留空表示不覆盖已存 Key；**修改 Base URL 时必须同时重新填写新 Key**，否则 400，防止已存 Key 被转发到其他主机。保存即写审计 `AI_CONFIG_UPDATED`（不含 Key）并返回 `{config: masked, simulated:false}` |
| POST | `/v1/admin/ai/key/clear` | 必填幂等键；清除密文与尾4位并关闭总开关；返回脱敏配置 |
| POST | `/v1/admin/ai/test` | 必填幂等键；用已保存或本次临时字段向当前配置发一条最小对话测试。若覆盖 Base URL 与已保存不同且未提供本次临时 `apiKey`，返回 `ok:false` 且不调用上游；临时 Key 不落盘。返回 `{ok,message,latencyMs,simulated:false}`，不返回上游原始错误体 |

- Key 存储：服务端以安装级 HMAC 密钥派生出的 AES-256-GCM 密钥加密（随机 12 字节 IV、128-bit tag），数据库只存 `v1:` 前缀密文与末4位；`MPE_PRIVACY_HMAC_SECRET` 轮换会使已存 AI Key 无法解密，必须由管理员在后台重填。API 响应、审计、调用记录和日志均不写明文 Key。
- Base URL：生产/非 dev-test 仅允许在 `MPE_AI_ALLOWED_HOSTS`（默认 `apihub.agnes-ai.com`）中的 HTTPS 公网主机，拒绝本机/内网/保留 IP、重定向及 URL 内凭据；只有 dev/test profile 允许 localhost 用于假上游联调。不要把任意域名加入 allowlist。
- `provider` 支持 `agnes`（Agnes 多模态/图片/视频网关）和 `openai-compatible`（自定义 OpenAI 兼容网关，需运维把官方可信主机加入允许列表）；`imageModel/videoModel` 为空时对应媒体接口返回未配置。默认预填 `agnes-2.5-flash` / `agnes-image-2.5-flash` / `agnes-video-v2.0`，可在管理员后台修改。

### 8.2 真实 AI 运行时（登录用户）

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/v1/ai/status?role=` | 前端状态检查：仅允许当前 activeRole（不区分大小写）；返回 `configured/enabled/dailyQuota/remaining/simulated:false/model`。未配置或停用是正常 200 状态，不抛异常。家长可经有效绑定孩子所属学校使用 |
| GET | `/v1/ai/usage?role=` | 当前账号当日该角色已用/配额/剩余；未使用过返回 `data:null` |
| POST | `/v1/ai/chat` | 必填幂等键（`Idem-Key/Idempotency-Key`）；`role` 必须与当前 activeRole 一致（不可信客户端角色会被 403）；`text?/skill?/history?[(user|assistant,≤10,内容≤4000)]/images?[≤8]/videos?[≤1]`，text 与媒体至少一项，媒体 Data URI 仅支持 png/jpeg/webp/gif 或 mp4/webm 且总量≤25MB。返回 `{mode,reply?,remaining?,message?,simulated:false}`：未配置、停用、每日/每分钟配额、超时、上游错误均映射为对应 mode 或错误。成功实际调用配置的上游 `/chat/completions`；系统提示按角色/技能限定适龄、安全并拒绝提示注入 |

- 每日配额按账号+角色+自然日（`MPE_AI_USAGE_ZONE`，默认 Asia/Shanghai）计数，仅成功调用扣减；每分钟上限 `MPE_AI_MAX_REQUESTS_PER_MINUTE`（默认10）由 V11 配额锚点行锁串行。上游调用持有该锚点锁，失败也会留下 `FAILED` 调用与审计并计入分钟频率但不扣每日额。
- 真实聊天响应仅返回当次调用方；`mpe_ai_invocation` 不存问题/回答原文（只存 HMAC 摘要、provider/model/状态/耗时），但为同幂等键重放所需，聊天 `reply` 以 AES-GCM 密文保存在 `mpe_idempotency_record.response_json`（24 小时后清理）。聊天使用 `requiresHumanReview=true` 的审计记录但不自动把对话内容发布到社区；若用户将 AI 草稿分享，仍必须走 `submit-review` + governance 人工审核。
- 浏览器认证用 HttpOnly Cookie；旧 `Idempotency-Key` 由过滤器映射到 `Idem-Key`，CORS 允许两个头。跨源前端必须配置 `MPE_CORS_ORIGINS`；Cookie 携带 `Origin` 的写请求非法来源返回 403。

### 8.3 多模态、图片与视频（按 README/前端 aiMedia 契约）

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| POST | `/v1/ai/images` | 必填幂等键；`prompt` 非空≤4000、`size∈1K/2K/3K/4K`、`ratio?`、`images?`（URL 或 Data URI）、`returnBase64?`。需配置 `imageModel`；调用上游 `/images/generations`，归一化为 `{images:[{url?,b64_json?,revisedPrompt?}],created,simulated:false}`；失败映射统一错误码，不泄上游原始错误 |
| POST | `/v1/ai/videos` | 必填幂等键；Agnes 视频创建：`prompt`、`mode∈text|keyframe|reference`、`seconds?`（4–12 字符串）、`size?∈720P/1080P/1K/2K`、`aspectRatio?`、`seed?`、`firstFrame?/lastFrame?`（仅 keyframe）、`images?/audios?/videos?[{url,startSeconds?,requireAudio?}]`（仅 reference）。返回统一任务 `{taskId,videoId,status:queued|in_progress|completed|failed,progress,url,error,model,seconds,size}`。同一幂等 Key 重放不重打上游；上游超时/5xx 等不确定结果会持久化 FAILED 任务并随幂等结果返回（不重复提交付费任务），明确 4xx/认证/限流则抛安全错误且不保留成功任务 |
| GET | `/v1/ai/videos/{videoId}` | 仅任务所属账号可查；未结束返回 200+当前状态（不表示失败），服务端按保存的 `videoId→upstream_video_id/model/baseUrl` 查询 Agnes 宿主根 `/agnesapi?video_id=&model_name=`；终态 completed 返回 url，failed 返回脱敏 error；同任务轮询以行锁串行，已完成/失败状态不可被旧响应覆盖。查询超时/网络失败不把已创建任务判为失败 |

### 8.4 各端 AI 页面 bootstrap

前端真实模式加载 AI 页面所需读模型：`GET /v1/student/ai-tutor`（STUDENT，返回空历史初始项、技能与欢迎语）、`GET /v1/teacher/assistant`、`GET /v1/parent/assistant`、`GET /v1/admin/assistant`（对应角色）。只返回展示元数据，不返回虚构答案；实际问答全部走 `/v1/ai/chat`。管理员 AI 运营助手页（`/admin/ai`）展示真实配置面板，页面刷新仍显示脱敏状态。

### 8.5 本地确定性演示与契约评测（兼容/测试用）

以下为**本地确定性规则演示适配器**：`provider=local-rule`、`model=deterministic-template-v1`、`promptVersion=tutor-prompt-v1`，不联网、不调用真实大模型，不给出可靠学科答案，并在输出/安全标记中明确 `LOCAL_RULE_DEMO`、`NOT_A_REAL_LLM`。它不是点击管理员 Key 后各端 AI 使用的运行时；各端问答由上面 8.2 的真实 Provider 接管。

| 方法 | 路径 | 角色 | 说明 |
| --- | --- | --- | --- |
| GET | `/v1/ai/info` | 已登录用户 | 返回当前 provider/model/promptVersion、`realLlm=false`、`requiresHumanReview=true` |
| POST | `/v1/ai/tutor` | 已登录且关联学校 | 必填 `Idem-Key`；`question` 非空≤1000、`subjectCode?`≤32。同账号最近60秒默认最多10次（`MPE_AI_MAX_REQUESTS_PER_MINUTE`，超限429 `MPE-02-003`）；同账号并发由 V11 配额锚点行锁串行计数，无法用不同 `Idem-Key` 绕过。仅保存问题+学科的服务端 keyed HMAC-SHA256 摘要（`MPE_PRIVACY_HMAC_SECRET`，生产必须改独立强密钥），不保存原文；成功返回 `invocationId/status/provider/model/promptVersion/answerText/steps/confidence/requiresHumanReview/safetyFlags/latencyMs`。provider异常记 `FAILED`/`PROVIDER_ERROR`；返回 null/空白/超长/步骤/置信度/安全标记不合约记 `FAILED`/`INVALID_PROVIDER_OUTPUT`，不泄漏异常细节 |
| GET | `/v1/ai/invocations/{invocationId}` | 调用者本人 / 本校 ADMIN | 仅本人或本校管理员可读结构化结果、耗时与 `submittedContentId`；其他账号403 |
| POST | `/v1/ai/invocations/{invocationId}/submit-review` | 调用者本人 | 必填 `Idem-Key`；仅成功且尚未提交的本人 AI 草稿；生成普通 `POST` 内容（标题“AI 学习助手草稿（待人工复核）”）进入 `PENDING_REVIEW`，同事务关联 `submittedContentId`；同 Key 重放返回首次内容，不同 Key 再次提交409。**AI 输出绝不会自动发布**，仍需本校管理员按内容审核接口人工通过 |
| POST | `/v1/admin/ai/evaluations` | ADMIN | 必填 `Idem-Key`；用内置3个固定用例验证当前适配器契约（非空回答、步骤、置信度、非真实模型/人工复核标记）。返回并保存运行与逐用例结果；`scorePercent` 只是本地契约通过率，不代表模型质量，不调用真实模型 |
| GET | `/v1/admin/ai/evaluations/{runId}` | ADMIN | 仅本校评测记录及逐用例结果；不存在/外校404 |

本地接口调用强制 `requiresHumanReview=true`、`confidence` 为 LOW/MEDIUM/HIGH；当前本地适配器固定 LOW。审计 `AI_TUTOR_ANSWERED/AI_TUTOR_FAILED/AI_DRAFT_SUBMITTED_FOR_REVIEW/AI_EVALUATION_RUN` 仅记技术 ID/耗时/状态/内部错误码，不记问题原文或回答正文。幂等记录 `request_hash` 与 AI 输入摘要使用 keyed HMAC-SHA256；密钥轮换会影响未过期幂等键及加密缓存，上线后需按运维窗口谨慎轮换。评测直接调用本地适配器，不占用户限流额度；真实 `/v1/ai/chat` 已实现对话上下文（最多10条）但不持久化会话、不实现流式、自动评分或媒体生成 UI。当前未使用真实 API Key 对其供应商做验收，上线前须在沙箱/免费小额度验证上游协议与计费。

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
| `MPE-04-001` | 502 | 外部依赖（含 AI 上游）暂时不可用 |
| `MPE-03-002` | 429 | 今日 AI 配额或请求频率达到上限（前端 quota-exceeded 映射） |
| `MPE-04-002` | 503 | AI 服务停用/降级或上游受限（前端错误） |
| `MPE-05-002` | 504 | AI 上游响应超时（前端 timeout 映射） |
| `MPE-05-003` | 408 | 请求取消 |
| `MPE-05-004` | 503 | AI 尚未配置（前端 not-configured 映射） |
| `MPE-05-005` | 501 | 功能尚未实现（保留，不再与 AI 超时冲突） |
| `MPE-05-001` | 500 | 未预期系统错误（响应不暴露堆栈） |

## 10. 健康检查

`GET /actuator/health` 公开返回 UP/DOWN；`GET /actuator/info` 公开。其余 Actuator 端点未暴露。
