package com.mpe.platform.bff.application;

import com.mpe.platform.common.error.BusinessException;
import com.mpe.platform.common.error.ErrorCode;
import com.mpe.platform.compliance.application.AuditService;
import com.mpe.platform.curriculum.api.dto.CurriculumDtos.CreateLessonRequest;
import com.mpe.platform.curriculum.api.dto.CurriculumDtos.LessonView;
import com.mpe.platform.curriculum.application.CurriculumCommandService;
import com.mpe.platform.governance.api.dto.GovernanceDtos.SubmitContentRequest;
import com.mpe.platform.governance.application.GovernanceService;
import com.mpe.platform.governance.infrastructure.GovernanceRepository;
import com.mpe.platform.identity.security.AuthPrincipal;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.sql.Timestamp;
import java.text.DecimalFormat;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/**
 * 教师端 BFF：只读数据来自真实账号/任教学/作业/提交/审计聚合；
 * 没有真实数据来源的签到、AI 诊断、教案文件内容等返回空或诚实降级，不复制演示答案。
 */
@Service
public class TeacherBffService {
    private static final ZoneId ZONE = ZoneId.of("Asia/Shanghai");
    private static final Map<String, String> SUBJECTS = Map.ofEntries(
            Map.entry("MATH", "数学"), Map.entry("CHINESE", "语文"), Map.entry("ENGLISH", "英语"),
            Map.entry("SCIENCE", "科学"), Map.entry("HISTORY", "历史"), Map.entry("CODING", "编程"),
            Map.entry("ART", "艺术"), Map.entry("GEOGRAPHY", "地理"), Map.entry("GEO", "地理"));
    private static final Map<String, String> SUBJECT_CODES = Map.ofEntries(
            Map.entry("数学", "MATH"), Map.entry("语文", "CHINESE"), Map.entry("英语", "ENGLISH"),
            Map.entry("科学", "SCIENCE"), Map.entry("历史", "HISTORY"), Map.entry("编程", "CODING"),
            Map.entry("艺术", "ART"), Map.entry("地理", "GEOGRAPHY"));
    private static final Set<String> TASK_IDS = Set.of("pending-review", "unread-notifications");

    private final NamedParameterJdbcTemplate jdbc;
    private final AuditService auditService;
    private final CurriculumCommandService curriculumCommands;
    private final GovernanceService governanceService;
    private final GovernanceRepository governanceRepository;
    private final Clock clock;

    public TeacherBffService(NamedParameterJdbcTemplate jdbc, AuditService auditService,
                             CurriculumCommandService curriculumCommands, GovernanceService governanceService,
                             GovernanceRepository governanceRepository, Clock clock) {
        this.jdbc = jdbc;
        this.auditService = auditService;
        this.curriculumCommands = curriculumCommands;
        this.governanceService = governanceService;
        this.governanceRepository = governanceRepository;
        this.clock = clock;
    }

    // ------------------------------------------------------------------ home/profile
    public Map<String, Object> home(AuthPrincipal principal) {
        TeacherScope scope = teacherScope(principal);
        long students = count("""
                SELECT COUNT(DISTINCT cs.student_id)
                FROM mpe_teacher_assignment ta JOIN mpe_class_student cs ON cs.class_id = ta.class_id AND cs.left_at IS NULL
                WHERE ta.teacher_id = :teacherId AND ta.active_from <= :now
                  AND (ta.active_to IS NULL OR ta.active_to > :now)
                """, params().addValue("teacherId", scope.teacherId()).addValue("now", Timestamp.from(now())));
        long pendingReviews = count("""
                SELECT COUNT(*) FROM mpe_submission s JOIN mpe_homework h ON h.id = s.homework_id
                WHERE h.created_by_teacher_id = :teacherId AND s.status = 'SUBMITTED' AND s.review_status = 'PENDING'
                """, params().addValue("teacherId", scope.teacherId()));
        long unread = count("""
                SELECT COUNT(*) FROM mpe_notification
                WHERE recipient_account_id = :accountId AND read_at IS NULL
                """, params().addValue("accountId", principal.accountId()));
        List<Map<String, Object>> stats = List.of(
                stat("我的班级", String.valueOf(scope.classes().size()), "个", "grid"),
                stat("待批改作业", String.valueOf(pendingReviews), "份", "file-text"),
                stat("我的学生", String.valueOf(students), "人", "users"),
                stat("未读通知", String.valueOf(unread), "条", "message"));

        List<Map<String, Object>> tasks = new ArrayList<>();
        if (pendingReviews > 0) {
            tasks.add(task(principal.accountId(), "pending-review", "有 " + pendingReviews + " 份作业待批改",
                    "warn", "file-text"));
        }
        if (unread > 0) {
            tasks.add(task(principal.accountId(), "unread-notifications", "有 " + unread + " 条未读通知",
                    "info", "message"));
        }
        Map<String, Object> brief = new LinkedHashMap<>();
        brief.put("value", 0);
        brief.put("title", "本周 AI 教学简报尚未生成");
        brief.put("text", "可在 AI 教学助手中基于真实作业数据生成教学建议。");
        brief.put("linkText", "去 AI 教学助手");
        brief.put("route", "/teacher/ai");
        brief.put("degradedText", "智能简报暂不可用；作业批改、成绩统计与讲评安排仍可正常使用。");

        List<Map<String, Object>> tiles = List.of(
                tile("备课中心", "课程与课件", "book-open", "/teacher/lessons"),
                tile("布置作业", "作业与批改", "file-text", "/teacher/homework"),
                tile("题库组卷", "选题与组卷", "list-checks", "/teacher/question-bank"));
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("stats", stats);
        result.put("schedule", List.of());
        result.put("tasks", tasks);
        result.put("aiBrief", brief);
        result.put("tiles", tiles);
        return result;
    }

    @Transactional
    public Map<String, Object> toggleTask(AuthPrincipal principal, Map<String, Object> body) {
        TeacherScope scope = teacherScope(principal);
        String id = required(body, "id", "缺少待办编号");
        if (!TASK_IDS.contains(id)) throw new BusinessException(ErrorCode.VALIDATION, "未知的待办编号");
        if (!(body.get("done") instanceof Boolean done)) {
            throw new BusinessException(ErrorCode.VALIDATION, "done 需为布尔值");
        }
        jdbc.update("""
                INSERT INTO mpe_teacher_task_state (account_id, task_key, done) VALUES (:accountId, :key, :done)
                ON DUPLICATE KEY UPDATE done = VALUES(done)
                """, params().addValue("accountId", principal.accountId()).addValue("key", id).addValue("done", done ? 1 : 0));
        auditService.record(scope.schoolId(), principal.accountId(), "TEACHER_TASK_TOGGLED",
                "TEACHER_TASK", id, Map.of("done", done));
        return Map.of("ok", true, "id", id, "done", done);
    }

    public Map<String, Object> profile(AuthPrincipal principal) {
        TeacherScope scope = teacherScope(principal);
        List<Map<String, Object>> rows = jdbc.queryForList("""
                SELECT a.display_name, a.login_name, t.title, t.subject_code, sch.school_name
                FROM mpe_teacher t JOIN mpe_account a ON a.id = t.account_id
                JOIN mpe_school sch ON sch.id = t.school_id WHERE t.id = :teacherId
                """, params().addValue("teacherId", scope.teacherId()));
        if (rows.isEmpty()) throw new BusinessException(ErrorCode.NOT_FOUND, "教师档案不存在");
        Map<String, Object> row = rows.get(0);
        Map<String, Object> stored = jdbc.queryForList("""
                SELECT live_remind, signature_mode FROM mpe_teacher_pref WHERE account_id = :accountId
                """, params().addValue("accountId", principal.accountId()))
                .stream().findFirst().orElse(Map.of());
        String name = String.valueOf(row.get("display_name"));
        String subjectCode = row.get("subject_code") == null ? "" : String.valueOf(row.get("subject_code"));
        String subject = SUBJECTS.getOrDefault(subjectCode.toUpperCase(Locale.ROOT), subjectCode);
        List<Map<String, Object>> classes = new ArrayList<>();
        for (Map<String, Object> c : scope.classes()) {
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("label", c.get("name") + " · " + c.get("roleLabel"));
            item.put("value", c.get("students") + " 人");
            classes.add(item);
        }
        long studentCount = count("""
                SELECT COUNT(DISTINCT cs.student_id)
                FROM mpe_teacher_assignment ta JOIN mpe_class_student cs ON cs.class_id = ta.class_id AND cs.left_at IS NULL
                WHERE ta.teacher_id = :teacherId AND ta.active_from <= :now
                  AND (ta.active_to IS NULL OR ta.active_to > :now)
                """, params().addValue("teacherId", scope.teacherId()).addValue("now", Timestamp.from(now())));
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("name", name);
        result.put("realName", name);
        result.put("avatar", name.isEmpty() ? "师" : name.substring(0, 1));
        result.put("tags", List.of("教师"));
        result.put("subject", subject);
        result.put("phone", "—");
        result.put("email", "—");
        Object liveRaw = stored.get("live_remind");
        boolean liveRemind = liveRaw == null || (liveRaw instanceof Boolean b ? b : num(liveRaw) == 1);
        result.put("liveRemind", liveRemind);
        result.put("liveRemindDesc", "直播提醒开关会保存在服务器；直播推流/提醒通道尚未接入。");
        result.put("classes", classes);
        result.put("honors", row.get("title") == null ? List.of() : List.of(Map.of("label", "职称", "value", String.valueOf(row.get("title")))));
        List<Map<String, Object>> account = new ArrayList<>();
        account.add(Map.of("label", "登录账号", "value", String.valueOf(row.get("login_name"))));
        account.add(Map.of("label", "所属学校", "value", String.valueOf(row.get("school_name"))));
        result.put("account", account);
        result.put("metrics", List.of(
                Map.of("label", "任课班级", "value", String.valueOf(classes.size()), "unit", "个", "icon", "users"),
                Map.of("label", "学生人数", "value", String.valueOf(studentCount), "unit", "人", "icon", "graduation")));
        result.put("assistant", "AI 教学助手已接入统一 AI 服务；可在教学页面发起对话，本页不保存 AI 原文。");
        return result;
    }

    @Transactional
    public Map<String, Object> saveProfile(AuthPrincipal principal, Map<String, Object> body) {
        TeacherScope scope = teacherScope(principal);
        String name = required(body, "name", "请输入姓名").trim();
        String subject = required(body, "subject", "请输入任教学科").trim();
        if (name.length() > 64) throw new BusinessException(ErrorCode.VALIDATION, "姓名过长");
        if (subject.length() > 32) throw new BusinessException(ErrorCode.VALIDATION, "任教学科过长");
        boolean liveRemind = !Boolean.FALSE.equals(body.get("liveRemind"));
        String signature = "handwritten".equals(String.valueOf(body.getOrDefault("signature", ""))) ? "handwritten" : "";
        String subjectCode = SUBJECT_CODES.getOrDefault(subject, subject.toUpperCase(Locale.ROOT));
        jdbc.update("UPDATE mpe_account SET display_name = :name WHERE id = :accountId",
                params().addValue("name", name).addValue("accountId", principal.accountId()));
        jdbc.update("UPDATE mpe_teacher SET subject_code = :subjectCode WHERE id = :teacherId",
                params().addValue("subjectCode", subjectCode).addValue("teacherId", scope.teacherId()));
        jdbc.update("""
                INSERT INTO mpe_teacher_pref (account_id, live_remind, signature_mode)
                VALUES (:accountId, :liveRemind, :signature)
                ON DUPLICATE KEY UPDATE live_remind = VALUES(live_remind), signature_mode = VALUES(signature_mode)
                """, params().addValue("accountId", principal.accountId()).addValue("liveRemind", liveRemind ? 1 : 0)
                .addValue("signature", signature));
        auditService.record(scope.schoolId(), principal.accountId(), "TEACHER_PROFILE_UPDATED", "TEACHER",
                String.valueOf(scope.teacherId()), Map.of("hasSignature", !signature.isEmpty()));
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("ok", true);
        result.put("profile", profile(principal));
        return result;
    }

    // ------------------------------------------------------------------ classes
    public Map<String, Object> classes(AuthPrincipal principal, String rawClassId) {
        TeacherScope scope = teacherScope(principal);
        ClassAccess klass = resolveClass(scope, rawClassId, false);
        if (klass == null) {
            Map<String, Object> empty = new LinkedHashMap<>();
            empty.put("stats", List.of());
            empty.put("roster", List.of());
            empty.put("duty", Map.of("today", "", "groups", List.of(), "note", ""));
            empty.put("notices", List.of());
            return empty;
        }
        List<Map<String, Object>> rosterRows = jdbc.queryForList("""
                SELECT s.id, s.student_no, a.display_name, s.account_id,
                       (SELECT ROUND(AVG(sr.final_score * 100.0 / hr.total_score),1) FROM mpe_submission sr
                        JOIN mpe_homework hr ON hr.id = sr.homework_id
                        WHERE sr.student_id = s.id AND hr.class_id = :classId
                          AND hr.created_by_teacher_id = :teacherId
                          AND hr.total_score > 0
                          AND sr.review_status = 'REVIEWED' AND sr.final_score IS NOT NULL) AS avg_score,
                       (SELECT COUNT(*) FROM mpe_submission ss JOIN mpe_homework hh ON hh.id = ss.homework_id
                        WHERE ss.student_id = s.id AND hh.class_id = :classId
                          AND hh.created_by_teacher_id = :teacherId) AS submitted_count,
                       (SELECT COUNT(*) FROM mpe_homework hh WHERE hh.class_id = :classId
                          AND hh.created_by_teacher_id = :teacherId AND hh.status = 'PUBLISHED') AS homework_count
                FROM mpe_class_student cs JOIN mpe_student s ON s.id = cs.student_id
                JOIN mpe_account a ON a.id = s.account_id
                WHERE cs.class_id = :classId AND cs.left_at IS NULL ORDER BY s.id
                """, params().addValue("classId", klass.id()).addValue("teacherId", scope.teacherId()));
        List<Map<String, Object>> roster = new ArrayList<>();
        for (Map<String, Object> row : rosterRows) {
            Object avg = row.get("avg_score");
            String name = String.valueOf(row.get("display_name"));
            long submitted = num(row.get("submitted_count"));
            long total = num(row.get("homework_count"));
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("id", String.valueOf(row.get("id")));
            item.put("name", name);
            item.put("avatar", name.isEmpty() ? "学" : name.substring(0, 1));
            item.put("studentNo", String.valueOf(row.get("student_no")));
            item.put("scoreText", avg == null ? "暂无已批改成绩" : "近期平均");
            item.put("score", avg == null ? "—" : String.valueOf(avg));
            item.put("attendance", "unknown");
            item.put("attendanceText", "未接入考勤");
            item.put("attendanceTone", "outline");
            item.put("submitRate", total == 0 ? 0 : Math.round(submitted * 100.0 / total));
            roster.add(item);
        }
        long pending = count("""
                SELECT COUNT(*) FROM mpe_submission s JOIN mpe_homework h ON h.id = s.homework_id
                WHERE h.class_id = :classId AND h.created_by_teacher_id = :teacherId
                  AND s.status = 'SUBMITTED' AND s.review_status = 'PENDING'
                """, params().addValue("classId", klass.id()).addValue("teacherId", scope.teacherId()));
        Map<String, Object> stat = classStat(klass, roster.size(), pending);
        List<Map<String, Object>> notices = new ArrayList<>();
        List<Map<String, Object>> noticeRows = jdbc.queryForList("""
                SELECT id, title, created_at FROM mpe_class_notice WHERE class_id = :classId ORDER BY id DESC LIMIT 10
                """, params().addValue("classId", klass.id()));
        for (Map<String, Object> row : noticeRows) {
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("id", String.valueOf(row.get("id")));
            item.put("title", String.valueOf(row.get("title")));
            item.put("time", formatTime(toInstant(row.get("created_at"))));
            notices.add(item);
        }
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("stats", List.of(stat));
        result.put("roster", roster);
        result.put("duty", Map.of("today", "", "groups", List.of(), "note", "值日/分组数据尚未接入。"));
        result.put("notices", notices);
        return result;
    }

    @Transactional
    public Map<String, Object> notice(AuthPrincipal principal, Map<String, Object> body) {
        TeacherScope scope = teacherScope(principal);
        String rawClassId = body.get("classId") == null ? null : String.valueOf(body.get("classId"));
        ClassAccess klass = resolveClass(scope, rawClassId, true);
        String title = required(body, "title", "请输入公告标题").trim();
        String text = required(body, "body", "请输入公告正文").trim();
        if (title.length() > 160 || text.length() > 2000) {
            throw new BusinessException(ErrorCode.VALIDATION, "公告标题或正文过长");
        }
        long id = insertReturning("""
                INSERT INTO mpe_class_notice (school_id, class_id, author_account_id, title, body)
                VALUES (:schoolId, :classId, :accountId, :title, :body)
                """, params().addValue("schoolId", scope.schoolId()).addValue("classId", klass.id())
                .addValue("accountId", principal.accountId()).addValue("title", title).addValue("body", text));
        auditService.record(scope.schoolId(), principal.accountId(), "TEACHER_CLASS_NOTICE_PUBLISHED", "CLASS_NOTICE",
                String.valueOf(id), Map.of("classId", klass.id()));
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("id", String.valueOf(id));
        result.put("title", title);
        result.put("time", formatTime(now()));
        return result;
    }

    // ------------------------------------------------------------------ analytics
    public Map<String, Object> analytics(AuthPrincipal principal, String rawClassId) {
        TeacherScope scope = teacherScope(principal);
        ClassAccess klass = resolveClass(scope, rawClassId, false);
        if (klass == null) {
            Map<String, Object> empty = new LinkedHashMap<>();
            empty.put("stats", List.of());
            empty.put("mastery", List.of());
            empty.put("distribution", List.of());
            empty.put("diagnosis", "尚未分配班级。");
            empty.put("degradedText", "AI 学情诊断暂不可用。");
            empty.put("warnings", List.of());
            return empty;
        }
        List<Map<String, Object>> rows = jdbc.queryForList("""
                SELECT ROUND(AVG(CASE WHEN h.total_score > 0 THEN s.final_score * 100.0 / h.total_score END),1) AS avg_score,
                       COUNT(CASE WHEN h.total_score > 0 AND s.final_score IS NOT NULL THEN 1 END) AS graded,
                       COUNT(DISTINCT s.student_id) AS submitted_students
                FROM mpe_submission s JOIN mpe_homework h ON h.id = s.homework_id
                WHERE h.class_id = :classId AND h.created_by_teacher_id = :teacherId
                  AND s.final_score IS NOT NULL
                """, params().addValue("classId", klass.id()).addValue("teacherId", scope.teacherId()));
        Map<String, Object> aggregate = rows.isEmpty() ? Map.of() : rows.get(0);
        long graded = num(aggregate.get("graded"));
        String avg = aggregate.get("avg_score") == null ? "—" : String.valueOf(aggregate.get("avg_score"));
        long students = count("SELECT COUNT(*) FROM mpe_class_student WHERE class_id = :id AND left_at IS NULL",
                params().addValue("id", klass.id()));
        List<Map<String, Object>> distribution = new ArrayList<>();
        String[] labels = {"不及格", "及格", "良好", "优秀"};
        String pct = "(s.final_score * 100.0 / h.total_score)";
        String[] ranges = {pct + " < 60", pct + " >= 60 AND " + pct + " < 75",
                pct + " >= 75 AND " + pct + " < 90", pct + " >= 90"};
        for (int i = 0; i < labels.length; i++) {
            long count = count("SELECT COUNT(*) FROM mpe_submission s JOIN mpe_homework h ON h.id = s.homework_id "
                    + "WHERE h.class_id = :classId AND h.created_by_teacher_id = :teacherId AND s.final_score IS NOT NULL "
                    + "AND h.total_score > 0 AND " + ranges[i],
                    params().addValue("classId", klass.id()).addValue("teacherId", scope.teacherId()));
            Map<String, Object> bar = new LinkedHashMap<>();
            bar.put("label", labels[i]);
            bar.put("value", count);
            distribution.add(bar);
        }
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("stats", List.of(
                stat("班级人数", String.valueOf(students), "人", "users"),
                stat("已批改", String.valueOf(graded), "份", "file-text"),
                stat("班级均分", avg, "分", "chart"),
                stat("提交学生", String.valueOf(num(aggregate.get("submitted_students"))), "人", "user")));
        result.put("mastery", List.of());
        result.put("distribution", distribution);
        result.put("diagnosis", graded == 0
                ? "暂无已批改数据，完成作业批改后可查看成绩分布。"
                : "当前统计仅基于已批改作业，知识点掌握与薄弱项需更多数据。");
        result.put("degradedText", "AI 个性化诊断未自动生成；请在 AI 教学助手页面发起分析。");
        result.put("warnings", List.of());
        return result;
    }

    @Transactional
    public Map<String, Object> exportAnalytics(AuthPrincipal principal, Map<String, Object> body) {
        TeacherScope scope = teacherScope(principal);
        ClassAccess klass = resolveClass(scope, body.get("classId") == null ? null : String.valueOf(body.get("classId")), true);
        auditService.record(scope.schoolId(), principal.accountId(), "TEACHER_ANALYTICS_EXPORTED", "ANALYTICS",
                String.valueOf(klass.id()), Map.of("classId", klass.id()));
        return Map.of("ok", true);
    }

    // ------------------------------------------------------------------ lessons
    public Map<String, Object> lessons(AuthPrincipal principal) {
        TeacherScope scope = teacherScope(principal);
        List<Map<String, Object>> courses = jdbc.queryForList("""
                SELECT id, title, subject_code, grade_code, status, created_at, updated_at
                FROM mpe_course WHERE school_id = :schoolId AND created_by_account_id = :accountId
                ORDER BY id DESC
                """, params().addValue("schoolId", scope.schoolId()).addValue("accountId", principal.accountId()));
        List<Map<String, Object>> lessons = new ArrayList<>();
        Set<String> grades = new java.util.LinkedHashSet<>();
        grades.add("全部年级科目");
        for (Map<String, Object> course : courses) {
            String grade = stageLabel(String.valueOf(course.get("grade_code")));
            grades.add(grade);
            List<Map<String, Object>> rows = jdbc.queryForList("""
                    SELECT id, lesson_no, chapter_name, title, duration_seconds, video_key
                    FROM mpe_lesson WHERE course_id = :courseId ORDER BY lesson_no, id
                    """, params().addValue("courseId", course.get("id")));
            for (Map<String, Object> row : rows) {
                Map<String, Object> item = new LinkedHashMap<>();
                item.put("id", String.valueOf(row.get("id")));
                item.put("title", String.valueOf(row.get("title")));
                item.put("subject", subjectLabel(String.valueOf(course.get("subject_code"))));
                item.put("coverLabel", subjectLabel(String.valueOf(course.get("subject_code"))));
                item.put("kind", row.get("video_key") == null ? "教案" : "课件");
                item.put("status", courseStatusBadge(String.valueOf(course.get("status"))));
                item.put("collab", false);
                item.put("shared", 0);
                item.put("chapters", row.get("chapter_name") == null ? "" : String.valueOf(row.get("chapter_name")));
                item.put("duration", durationText(num(row.get("duration_seconds"))));
                item.put("updated", formatTime(toInstant(course.get("updated_at"))));
                item.put("created", formatTime(toInstant(course.get("created_at"))));
                item.put("grade", grade);
                item.put("subjectName", subjectLabel(String.valueOf(course.get("subject_code"))));
                item.put("previewLabel", "查看教案");
                lessons.add(item);
            }
        }
        List<Map<String, Object>> mine = new ArrayList<>();
        for (Map<String, Object> course : courses) {
            mine.add(row(String.valueOf(course.get("id")), String.valueOf(course.get("title")),
                    "课程 · " + formatTime(toInstant(course.get("updated_at"))),
                    Map.of("text", "我创建", "tone", "info")));
        }
        Iterator<Map<String, Object>> iterator = courses.iterator();
        iterator = courses.stream().filter(c -> "DRAFT".equals(String.valueOf(c.get("status")))).iterator();
        List<Map<String, Object>> draft = new ArrayList<>();
        while (iterator.hasNext()) {
            Map<String, Object> course = iterator.next();
            draft.add(row(String.valueOf(course.get("id")), String.valueOf(course.get("title")),
                    "草稿", Map.of("text", "草稿", "tone", "outline")));
        }
        List<String> courseOptions = new ArrayList<>();
        List<String> chapterOptions = new ArrayList<>();
        for (Map<String, Object> course : courses) {
            String title = String.valueOf(course.get("title"));
            if (!courseOptions.contains(title)) courseOptions.add(title);
        }
        List<String> chapters = jdbc.queryForList("""
                SELECT DISTINCT chapter_name FROM mpe_lesson l JOIN mpe_course c ON c.id = l.course_id
                WHERE c.created_by_account_id = :accountId AND c.school_id = :schoolId AND chapter_name IS NOT NULL
                """, params().addValue("accountId", principal.accountId()).addValue("schoolId", scope.schoolId()),
                String.class);
        chapterOptions.addAll(chapters);
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("tabs", List.of(
                tabOption("all", "全部教案", lessons.size()), tabOption("mine", "我创建的", mine.size()),
                tabOption("school", "校本资源", 0), tabOption("draft", "草稿", draft.size())));
        result.put("gradeOptions", new ArrayList<>(grades));
        result.put("sortOptions", List.of(option("updated", "最近更新"), option("created", "最近创建")));
        result.put("courseOptions", courseOptions);
        result.put("chapterOptions", chapterOptions);
        result.put("lessons", lessons);
        result.put("mine", mine);
        result.put("school", List.of());
        result.put("draft", draft);
        return result;
    }

    @Transactional
    public Map<String, Object> createLesson(AuthPrincipal principal, Map<String, Object> body) {
        TeacherScope scope = teacherScope(principal);
        String courseTitle = required(body, "course", "请选择课程").trim();
        String chapter = required(body, "chapter", "请选择章节").trim();
        String name = required(body, "name", "请输入教案名称").trim();
        if (chapter.length() > 120 || name.length() > 160) throw new BusinessException(ErrorCode.VALIDATION, "教案信息过长");
        List<Long> courseIds = jdbc.queryForList("""
                SELECT id FROM mpe_course WHERE school_id = :schoolId AND created_by_account_id = :accountId
                  AND title = :title ORDER BY id LIMIT 1 FOR UPDATE
                """, params().addValue("schoolId", scope.schoolId()).addValue("accountId", principal.accountId())
                .addValue("title", courseTitle), Long.class);
        if (courseIds.isEmpty()) throw new BusinessException(ErrorCode.VALIDATION, "只能在自己创建的课程中新建教案");
        long courseId = courseIds.get(0);
        Integer maxNo = jdbc.queryForObject("SELECT COALESCE(MAX(lesson_no),0) FROM mpe_lesson WHERE course_id = :courseId",
                params().addValue("courseId", courseId), Integer.class);
        int nextNo = (maxNo == null ? 0 : maxNo) + 1;
        LessonView created = curriculumCommands.addLesson(principal, courseId,
                new CreateLessonRequest(nextNo, name, null, null, 0));
        jdbc.update("UPDATE mpe_lesson SET chapter_name = :chapter WHERE id = :id",
                params().addValue("chapter", chapter).addValue("id", created.id()));
        Map<String, Object> courseMeta = jdbc.queryForList("""
                SELECT grade_code, status FROM mpe_course WHERE id = :id
                """, params().addValue("id", courseId)).stream().findFirst().orElse(Map.of());
        String createdGrade = stageLabel(String.valueOf(courseMeta.getOrDefault("grade_code", "")));
        Map<String, Object> createdStatus = courseStatusBadge(String.valueOf(courseMeta.getOrDefault("status", "DRAFT")));
        Map<String, Object> lesson = new LinkedHashMap<>();
        lesson.put("id", String.valueOf(created.id()));
        lesson.put("title", name);
        lesson.put("subject", profileSubject(principal));
        lesson.put("coverLabel", profileSubject(principal));
        lesson.put("kind", "教案");
        lesson.put("status", createdStatus);
        lesson.put("collab", false);
        lesson.put("shared", 0);
        lesson.put("chapters", chapter);
        lesson.put("duration", "0 分钟");
        lesson.put("updated", formatTime(now()));
        lesson.put("created", formatTime(now()));
        lesson.put("grade", createdGrade);
        lesson.put("subjectName", profileSubject(principal));
        lesson.put("previewLabel", "查看教案");
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("ok", true);
        result.put("lesson", lesson);
        result.put("mine", row(String.valueOf(courseId), courseTitle, "课程", Map.of("text", "我创建", "tone", "info")));
        return result;
    }

    private String profileSubject(AuthPrincipal principal) {
        List<String> subs = jdbc.queryForList("""
                SELECT subject_code FROM mpe_teacher WHERE account_id = :accountId
                """, params().addValue("accountId", principal.accountId()), String.class);
        return subs.isEmpty() ? "未配置学科" : subjectLabel(subs.get(0));
    }

    // ------------------------------------------------------------------ homework
    public Map<String, Object> homework(AuthPrincipal principal) {
        TeacherScope scope = teacherScope(principal);
        List<Map<String, Object>> rows = jdbc.queryForList("""
                SELECT h.id, h.class_id, c.class_name, h.title, h.homework_type, h.description, h.due_at,
                       h.status, h.created_at, h.published_at,
                       (SELECT COUNT(*) FROM mpe_submission s WHERE s.homework_id = h.id) AS submitted,
                       (SELECT COUNT(*) FROM mpe_class_student cs WHERE cs.class_id = h.class_id AND cs.left_at IS NULL) AS total
                FROM mpe_homework h JOIN mpe_class c ON c.id = h.class_id
                WHERE h.created_by_teacher_id = :teacherId AND h.school_id = :schoolId
                ORDER BY h.id DESC
                """, params().addValue("teacherId", scope.teacherId()).addValue("schoolId", scope.schoolId()));
        List<Map<String, Object>> items = new ArrayList<>();
        long submittedTotal = 0;
        long closed = 0;
        Instant now = now();
        for (Map<String, Object> row : rows) {
            Map<String, Object> item = homeworkRow(row, now);
            if ("closed".equals(item.get("category"))) closed++;
            submittedTotal += num(row.get("submitted"));
            items.add(item);
        }
        List<String> classOptions = new ArrayList<>();
        for (Map<String, Object> klass : scope.classes()) classOptions.add(String.valueOf(klass.get("name")));
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("stats", List.of(
                stat("作业总数", String.valueOf(items.size()), "份", "file-text"),
                stat("已提交", String.valueOf(submittedTotal), "人次", "check-circle"),
                stat("待批改", String.valueOf(count("""
                        SELECT COUNT(*) FROM mpe_submission s JOIN mpe_homework h ON h.id = s.homework_id
                        WHERE h.created_by_teacher_id = :teacherId AND s.status = 'SUBMITTED' AND s.review_status = 'PENDING'
                        """, params().addValue("teacherId", scope.teacherId()))), "份", "clock"),
                stat("已截止", String.valueOf(closed), "份", "calendar")));
        result.put("chips", List.of(option("all", "全部"), option("open", "进行中"), option("closed", "已截止")));
        result.put("sortOptions", List.of(option("published", "最近发布"), option("deadline", "截止时间"), option("rate", "提交率")));
        result.put("classOptions", classOptions);
        result.put("typeOptions", List.of("课后作业", "预习任务", "课堂练习"));
        result.put("items", items);
        return result;
    }

    @Transactional
    public Map<String, Object> saveHomework(AuthPrincipal principal, Map<String, Object> body) {
        teacherScope(principal);
        // 当前前端表单只采集标题/班级/截止时间，不采集题目。没有题目的 PUBLISHED 作业会被旧提交链拒绝
        // （answers 非空但与空题目集合不匹配），因此在此明确拒绝，不能制造永远无法提交/批改的作业行。
        throw new BusinessException(ErrorCode.BUSINESS_RULE,
                "当前新建作业表单未包含题目，无法生成可提交、可批改的作业；请先通过题库组卷并布置作业");
    }
    private Map<String, Object> homeworkRow(Map<String, Object> row, Instant now) {
        long id = num(row.get("id"));
        long submitted = num(row.get("submitted"));
        long total = num(row.get("total"));
        Instant due = toInstant(row.get("due_at"));
        boolean closed = due != null && !due.isAfter(now);
        String type = row.get("homework_type") == null ? "课后作业" : String.valueOf(row.get("homework_type"));
        Map<String, Object> item = new LinkedHashMap<>();
        item.put("id", String.valueOf(id));
        item.put("title", String.valueOf(row.get("title")));
        item.put("typeTag", Map.of("text", type, "tone", "info"));
        item.put("klass", String.valueOf(row.get("class_name")));
        item.put("deadline", due == null ? "—" : DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm").withZone(ZONE).format(due));
        item.put("submitted", submitted);
        item.put("total", total);
        item.put("statusTag", Map.of("text", closed ? "已截止" : "进行中", "tone", closed ? "outline" : "ok"));
        item.put("category", closed ? "closed" : "open");
        item.put("action", submitted > 0 ? "grade" : "edit");
        item.put("actionLabel", submitted > 0 ? "去批改" : "编辑");
        item.put("publishedAt", toStringOr(row.get("published_at"), row.get("created_at")));
        return item;
    }

    // ------------------------------------------------------------------ question bank
    public Map<String, Object> questionBank(AuthPrincipal principal) {
        TeacherScope scope = teacherScope(principal);
        List<Map<String, Object>> rows = jdbc.queryForList("""
                SELECT q.id, q.question_type, q.difficulty, q.stem,
                       (SELECT COUNT(*) FROM mpe_homework_question hq WHERE hq.question_id = q.id) AS used,
                       (SELECT GROUP_CONCAT(k.name ORDER BY k.id SEPARATOR '、') FROM mpe_question_knowledge qk
                        JOIN mpe_knowledge_point k ON k.id = qk.knowledge_point_id WHERE qk.question_id = q.id) AS tags
                FROM mpe_question q WHERE q.school_id = :schoolId AND q.status = 'ACTIVE'
                ORDER BY q.id DESC LIMIT 200
                """, params().addValue("schoolId", scope.schoolId()));
        List<Map<String, Object>> questions = new ArrayList<>();
        int no = 1;
        for (Map<String, Object> row : rows) {
            String type = questionType(String.valueOf(row.get("question_type")));
            int level = (int) num(row.get("difficulty"));
            Map<String, Object> q = new LinkedHashMap<>();
            q.put("id", String.valueOf(row.get("id")));
            q.put("no", no++);
            q.put("type", type);
            q.put("difficulty", level <= 1 ? "简单" : level >= 3 ? "困难" : "中等");
            q.put("difficultyValue", level <= 1 ? 2 : level >= 3 ? 5 : 3);
            q.put("used", num(row.get("used")));
            q.put("stem", String.valueOf(row.get("stem")));
            q.put("formulas", List.of());
            q.put("tags", row.get("tags") == null ? List.of() : List.of(String.valueOf(row.get("tags")).split("、" )));
            q.put("figure", null);
            q.put("version", "全部");
            q.put("grade", "全部");
            questions.add(q);
        }
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("versions", List.of("全部"));
        result.put("grades", List.of("全部"));
        result.put("types", List.of("全部", "选择", "填空", "解答"));
        result.put("difficulties", List.of("全部", "简单", "中等", "困难"));
        result.put("sortOptions", List.of(option("used", "使用次数"), option("difficulty", "难度")));
        result.put("questions", questions);
        result.put("basket", readBasket(principal));
        return result;
    }

    @Transactional
    public Map<String, Object> saveBasket(AuthPrincipal principal, Map<String, Object> body) {
        TeacherScope scope = teacherScope(principal);
        Object raw = body.get("basket");
        if (!(raw instanceof List<?> list) || list.size() > 200) {
            throw new BusinessException(ErrorCode.VALIDATION, "basket 需为不超过200项的数组");
        }
        jdbc.update("DELETE FROM mpe_teacher_question_basket WHERE account_id = :accountId",
                params().addValue("accountId", principal.accountId()));
        int order = 0;
        for (Object value : list) {
            if (!(value instanceof Map<?, ?> item)) throw new BusinessException(ErrorCode.VALIDATION, "试题篮数据不正确");
            long questionId;
            try { questionId = Long.parseLong(String.valueOf(item.get("id"))); }
            catch (Exception e) { throw new BusinessException(ErrorCode.VALIDATION, "试题编号不正确"); }
            if (count("SELECT COUNT(*) FROM mpe_question WHERE id = :id AND school_id = :schoolId AND status = 'ACTIVE'",
                    params().addValue("id", questionId).addValue("schoolId", scope.schoolId())) == 0) {
                throw new BusinessException(ErrorCode.NOT_FOUND, "题目不存在或不属于本校");
            }
            String type = item.get("type") == null ? "解答" : String.valueOf(item.get("type"));
            if (!Set.of("单选", "填空", "解答").contains(type)) type = "解答";
            double difficulty;
            try { difficulty = Double.parseDouble(String.valueOf(item.get("difficultyValue"))); }
            catch (Exception e) { difficulty = 0; }
            difficulty = Math.max(0, Math.min(100, difficulty));
            jdbc.update("""
                    INSERT INTO mpe_teacher_question_basket
                        (account_id, question_id, sort_order, display_type, difficulty_value)
                    VALUES (:accountId, :questionId, :sortOrder, :type, :difficulty)
                    ON DUPLICATE KEY UPDATE sort_order = VALUES(sort_order), display_type = VALUES(display_type),
                        difficulty_value = VALUES(difficulty_value)
                    """, params().addValue("accountId", principal.accountId()).addValue("questionId", questionId)
                    .addValue("sortOrder", order++).addValue("type", type).addValue("difficulty", difficulty));
        }
        auditService.record(scope.schoolId(), principal.accountId(), "TEACHER_QUESTION_BASKET_SAVED",
                "QUESTION_BASKET", String.valueOf(principal.accountId()), Map.of("count", order));
        return Map.of("basket", readBasket(principal));
    }

    @Transactional
    public Map<String, Object> generatePaper(AuthPrincipal principal, Map<String, Object> body) {
        TeacherScope scope = teacherScope(principal);
        Object raw = body.get("ids");
        if (!(raw instanceof List<?> list) || list.isEmpty() || list.size() > 100) {
            throw new BusinessException(ErrorCode.VALIDATION, "组卷题目需为1到100道");
        }
        for (Object value : list) {
            long id;
            try { id = Long.parseLong(String.valueOf(value)); }
            catch (Exception e) { throw new BusinessException(ErrorCode.VALIDATION, "题目编号不正确"); }
            if (count("SELECT COUNT(*) FROM mpe_question WHERE id = :id AND school_id = :schoolId AND status = 'ACTIVE'",
                    params().addValue("id", id).addValue("schoolId", scope.schoolId())) == 0) {
                throw new BusinessException(ErrorCode.NOT_FOUND, "题目不存在或不属于本校");
            }
        }
        auditService.record(scope.schoolId(), principal.accountId(), "TEACHER_PAPER_GENERATED", "QUESTION_PAPER",
                String.valueOf(principal.accountId()), Map.of("count", list.size(),
                        "difficulty", textOr(body.get("difficulty"), "未指定")));
        // 只确认校验/记录意图，不在这里伪造可下载试卷文件。
        return Map.of("ok", true, "count", list.size());
    }

    // ------------------------------------------------------------------ community
    public Map<String, Object> community(AuthPrincipal principal) {
        TeacherScope scope = teacherScope(principal);
        List<Map<String, Object>> posts = new ArrayList<>();
        for (var item : governanceRepository.listPublished(scope.schoolId(), "POST", principal.accountId(), 100)) {
            Map<String, Object> post = new LinkedHashMap<>();
            String author = item.authorName() == null ? "教师" : item.authorName();
            post.put("id", String.valueOf(item.id()));
            post.put("category", "lesson");
            post.put("title", item.title() == null ? "教研话题" : item.title());
            post.put("author", author);
            post.put("avatar", author.isEmpty() ? "师" : author.substring(0, 1));
            post.put("meta", formatTime(item.publishedAt()));
            post.put("tag", null);
            post.put("body", item.body());
            post.put("bodyNum", null);
            post.put("tags", List.of());
            post.put("figure", null);
            post.put("attach", null);
            post.put("comments", item.commentCount());
            post.put("likes", item.likeCount());
            post.put("marks", 0);
            post.put("liked", item.likedByMe());
            post.put("marked", false);
            posts.add(post);
        }
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("chips", List.of(
                option("all", "全部"), option("lesson", "教案分享")));
        // 数据库当前没有话题分类字段，不能把审核通过的帖子都伪装成用户原先选择的研讨/观摩分类。
        result.put("categories", List.of("教案分享"));
        result.put("posts", posts);
        result.put("previews", List.of());
        result.put("mentors", List.of());
        return result;
    }

    @Transactional
    public Map<String, Object> submitTopic(AuthPrincipal principal, Map<String, Object> body) {
        teacherScope(principal);
        String title = required(body, "title", "请填写话题标题").trim();
        String text = required(body, "body", "请填写正文").trim();
        if (title.length() > 160) throw new BusinessException(ErrorCode.VALIDATION, "标题不能超过160字");
        if (text.length() > 10000) throw new BusinessException(ErrorCode.VALIDATION, "正文不能超过10000字");
        String chosen = textOr(body.get("category"), "教案分享");
        if (!"教案分享".equals(chosen)) {
            throw new BusinessException(ErrorCode.VALIDATION, "当前仅支持教案分享分类，其他分类尚未建模");
        }
        String category = "lesson";
        var created = governanceService.submitContent(principal, new SubmitContentRequest("POST", title, text, null));
        Map<String, Object> post = new LinkedHashMap<>();
        post.put("id", String.valueOf(created.id()));
        post.put("category", category);
        post.put("title", title);
        post.put("author", principal.displayName());
        post.put("avatar", principal.displayName().isEmpty() ? "师" : principal.displayName().substring(0, 1));
        post.put("meta", "刚刚");
        post.put("tag", null);
        post.put("body", text);
        post.put("tags", List.of());
        post.put("figure", null);
        post.put("attach", null);
        post.put("comments", 0);
        post.put("likes", 0);
        post.put("marks", 0);
        post.put("liked", false);
        post.put("marked", false);
        post.put("pendingReview", true);
        return Map.of("ok", true, "pendingReview", true, "post", post);
    }

    @Transactional
    public Map<String, Object> interactCommunity(AuthPrincipal principal, Map<String, Object> body) {
        TeacherScope scope = teacherScope(principal);
        String type = textOr(body.get("type"), "");
        if (!"like".equals(type)) {
            throw new BusinessException(ErrorCode.NOT_IMPLEMENTED, "当前仅接入点赞，收藏/预约/关注尚未接入");
        }
        long id;
        try { id = Long.parseLong(String.valueOf(body.get("id"))); }
        catch (Exception e) { throw new BusinessException(ErrorCode.VALIDATION, "内容编号不正确"); }
        var content = governanceRepository.findContent(id)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "内容不存在"));
        if (content.schoolId() != scope.schoolId() || !"PUBLISHED".equals(content.status())) {
            throw new BusinessException(ErrorCode.NOT_FOUND, "内容不存在或尚未发布");
        }
        if (!(body.get("on") instanceof Boolean on)) {
            throw new BusinessException(ErrorCode.VALIDATION, "on 需为布尔值");
        }
        boolean before = governanceRepository.likedBy(id, principal.accountId());
        boolean changed = false;
        if (on) changed = governanceRepository.insertLike(id, principal.accountId(), now());
        else if (before) {
            governanceRepository.deleteLike(id, principal.accountId());
            changed = true;
        }
        if (changed) {
            auditService.record(scope.schoolId(), principal.accountId(),
                    on ? "TEACHER_COMMUNITY_LIKED" : "TEACHER_COMMUNITY_UNLIKED",
                    "CONTENT", String.valueOf(id), Map.of("liked", on));
        }
        return Map.of("ok", true, "liked", on, "likes", governanceRepository.countLikes(id));
    }

    // ------------------------------------------------------------------ messages/live
    public Map<String, Object> messages(AuthPrincipal principal) {
        TeacherScope scope = teacherScope(principal);
        List<String> classOptions = new ArrayList<>();
        for (Map<String, Object> klass : scope.classes()) classOptions.add(String.valueOf(klass.get("name")));
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("chips", List.of(option("all", "全部"), option("unread", "未读"), option("group", "班级群")));
        result.put("quickReplies", List.of(
                Map.of("label", "作业提醒", "text", "请及时完成并提交作业。"),
                Map.of("label", "家长沟通", "text", "您好，想和您沟通孩子近期的学习情况。")));
        result.put("classOptions", classOptions);
        result.put("sessions", List.of());
        return result;
    }

    public Map<String, Object> sendMessage(AuthPrincipal principal, Map<String, Object> body) {
        teacherScope(principal);
        throw new BusinessException(ErrorCode.NOT_IMPLEMENTED, "私信会话与实时消息推送尚未接入");
    }

    @Transactional
    public Map<String, Object> broadcast(AuthPrincipal principal, Map<String, Object> body) {
        TeacherScope scope = teacherScope(principal);
        String klassName = required(body, "klass", "请选择班级").trim();
        String content = required(body, "content", "请填写通知内容").trim();
        if (content.length() > 1000) throw new BusinessException(ErrorCode.VALIDATION, "通知内容不能超过1000字");
        String requestedClassId = textOr(body.get("classId"), "");
        Map<String, Object> klass = requestedClassId.isBlank() ? null
                : scope.classes().stream().filter(c -> requestedClassId.equals(String.valueOf(c.get("id"))))
                .findFirst().orElse(null);
        if (klass == null && requestedClassId.isBlank()) {
            // 旧客户端未传 classId 时按中文班名回退；新前端应传 classId 以避免同名班歧义。
            List<Map<String, Object>> matched = scope.classes().stream()
                    .filter(c -> klassName.equals(c.get("name"))).toList();
            if (matched.size() == 1) klass = matched.get(0);
        }
        if (klass == null) throw new BusinessException(ErrorCode.FORBIDDEN, "只能向本人任教班级发送通知");
        String title = "班级通知";
        long classId = Long.parseLong(String.valueOf(klass.get("id")));
        int sent = jdbc.update("""
                INSERT INTO mpe_notification (school_id, recipient_account_id, type, title, body, resource_type, resource_id)
                SELECT :schoolId, a.id, 'TEACHER_BROADCAST', :title, :body, 'CLASS', :classId
                FROM mpe_class_student cs JOIN mpe_student s ON s.id = cs.student_id
                JOIN mpe_account a ON a.id = s.account_id
                WHERE cs.class_id = :classId AND cs.left_at IS NULL AND a.status = 'ACTIVE'
                """, params().addValue("schoolId", scope.schoolId()).addValue("title", title)
                .addValue("body", content).addValue("classId", String.valueOf(classId)));
        auditService.record(scope.schoolId(), principal.accountId(), "TEACHER_BROADCAST_SENT", "CLASS",
                String.valueOf(classId), Map.of("recipientCount", sent));
        Map<String, Object> message = new LinkedHashMap<>();
        message.put("id", "bc-" + now().toEpochMilli());
        message.put("from", "me");
        message.put("text", "【班级通知】" + content);
        return Map.of("ok", true, "message", message, "recipientCount", sent);
    }

    public Map<String, Object> live(AuthPrincipal principal) {
        TeacherScope scope = teacherScope(principal);
        long total = count("""
                SELECT COUNT(DISTINCT cs.student_id) FROM mpe_teacher_assignment ta
                JOIN mpe_class_student cs ON cs.class_id = ta.class_id AND cs.left_at IS NULL
                WHERE ta.teacher_id = :teacherId AND ta.active_from <= :now
                  AND (ta.active_to IS NULL OR ta.active_to > :now)
                """, params().addValue("teacherId", scope.teacherId()).addValue("now", Timestamp.from(now())));
        Map<String, Object> quiz = new LinkedHashMap<>();
        quiz.put("title", "");
        quiz.put("stem", "");
        quiz.put("options", List.of());
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("title", "直播课堂尚未接入");
        result.put("online", 0);
        result.put("total", total);
        result.put("startSeconds", 0);
        result.put("boardTools", List.of());
        result.put("controls", List.of());
        result.put("chat", List.of());
        result.put("hands", List.of());
        result.put("students", List.of());
        result.put("quiz", quiz);
        return result;
    }

    public Map<String, Object> unsupportedLiveAction(AuthPrincipal principal, Map<String, Object> body) {
        teacherScope(principal);
        throw new BusinessException(ErrorCode.NOT_IMPLEMENTED, "直播推流/连麦/实时答题服务尚未接入，未保存任何直播状态");
    }

    private List<Map<String, Object>> readBasket(AuthPrincipal principal) {
        List<Map<String, Object>> rows = jdbc.queryForList("""
                SELECT b.question_id, b.display_type, b.difficulty_value FROM mpe_teacher_question_basket b
                JOIN mpe_question q ON q.id = b.question_id AND q.status = 'ACTIVE'
                WHERE b.account_id = :accountId ORDER BY b.sort_order
                """, params().addValue("accountId", principal.accountId()));
        List<Map<String, Object>> out = new ArrayList<>();
        for (Map<String, Object> row : rows) {
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("id", String.valueOf(row.get("question_id")));
            item.put("type", String.valueOf(row.get("display_type")));
            item.put("difficultyValue", row.get("difficulty_value"));
            out.add(item);
        }
        return out;
    }

    private String questionType(String value) {
        return switch (value) {
            case "SINGLE_CHOICE", "MULTIPLE_CHOICE" -> "单选";
            case "FILL_BLANK" -> "填空";
            default -> "解答";
        };
    }

    private String subjectLabel(String code) {
        if (code == null) return "未配置学科";
        return SUBJECTS.getOrDefault(code.toUpperCase(Locale.ROOT), code);
    }

    private String stageLabel(String code) {
        if (code == null) return "其他";
        String upper = code.toUpperCase(Locale.ROOT);
        if (upper.equals("PRIMARY") || upper.matches("P[1-6]") || upper.matches("G[1-6]")) return "小学";
        if (upper.equals("JUNIOR") || upper.matches("G[7-9]")) return "初中";
        return code;
    }

    private Map<String, Object> courseStatusBadge(String status) {
        return switch (status) {
            case "PUBLISHED" -> Map.of("text", "已发布", "tone", "ok");
            case "PENDING_REVIEW" -> Map.of("text", "待审核", "tone", "warn");
            case "REJECTED" -> Map.of("text", "已退回", "tone", "bad");
            default -> Map.of("text", "草稿", "tone", "outline");
        };
    }

    private String durationText(long seconds) {
        long minutes = Math.max(0, seconds) / 60;
        return minutes + " 分钟";
    }

    private Map<String, Object> tabOption(String key, String label, long count) {
        Map<String, Object> item = new LinkedHashMap<>();
        item.put("key", key); item.put("label", label); item.put("count", count);
        return item;
    }

    private Map<String, Object> option(String key, String label) {
        Map<String, Object> item = new LinkedHashMap<>();
        item.put("key", key); item.put("label", label);
        return item;
    }

    private Map<String, Object> row(String id, String title, String sub, Map<String, Object> tag) {
        Map<String, Object> item = new LinkedHashMap<>();
        item.put("id", id); item.put("title", title); item.put("sub", sub); item.put("tag", tag);
        return item;
    }

    private String textOr(Object value, String fallback) {
        return value == null || String.valueOf(value).isBlank() ? fallback : String.valueOf(value);
    }

    private String toStringOr(Object a, Object b) {
        Object value = a == null ? b : a;
        return value == null ? "" : String.valueOf(value);
    }

    // ------------------------------------------------------------------ scope/helpers
    private TeacherScope teacherScope(AuthPrincipal principal) {
        if (principal == null || !"TEACHER".equalsIgnoreCase(principal.activeRole())) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "仅教师可以使用教师端接口");
        }
        List<Map<String, Object>> rows = jdbc.queryForList("""
                SELECT id, school_id FROM mpe_teacher WHERE account_id = :accountId
                """, params().addValue("accountId", principal.accountId()));
        if (rows.isEmpty()) throw new BusinessException(ErrorCode.FORBIDDEN, "当前账号没有教师档案");
        long teacherId = num(rows.get(0).get("id"));
        long schoolId = num(rows.get(0).get("school_id"));
        if (principal.schoolId() == null || principal.schoolId() != schoolId) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "教师档案与当前学校不一致");
        }
        Instant now = now();
        List<Map<String, Object>> classRows = jdbc.queryForList("""
                SELECT c.id, c.class_name,
                       MAX(CASE WHEN ta.assignment_type = 'HEAD_TEACHER' THEN 1 ELSE 0 END) AS is_head,
                       (SELECT COUNT(*) FROM mpe_class_student cs WHERE cs.class_id = c.id AND cs.left_at IS NULL) AS students
                FROM mpe_teacher_assignment ta JOIN mpe_class c ON c.id = ta.class_id
                WHERE ta.teacher_id = :teacherId AND ta.active_from <= :now
                  AND (ta.active_to IS NULL OR ta.active_to > :now) AND c.school_id = :schoolId
                GROUP BY c.id, c.class_name ORDER BY c.id
                """, params().addValue("teacherId", teacherId).addValue("now", Timestamp.from(now))
                .addValue("schoolId", schoolId));
        List<Map<String, Object>> classes = new ArrayList<>();
        for (Map<String, Object> row : classRows) {
            boolean head = num(row.get("is_head")) == 1;
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("id", String.valueOf(row.get("id")));
            item.put("name", String.valueOf(row.get("class_name")));
            item.put("roleLabel", head ? "班主任" : "任课教师");
            item.put("students", num(row.get("students")));
            classes.add(item);
        }
        return new TeacherScope(teacherId, schoolId, classes);
    }

    private ClassAccess resolveClass(TeacherScope scope, String rawClassId, boolean required) {
        if (scope.classes().isEmpty()) {
            if (required) throw new BusinessException(ErrorCode.FORBIDDEN, "当前教师没有有效班级");
            return null;
        }
        String id = rawClassId;
        if (id == null || id.isBlank()) {
            id = String.valueOf(scope.classes().get(0).get("id"));
        }
        final String wanted = id;
        Map<String, Object> hit = scope.classes().stream()
                .filter(c -> wanted.equals(String.valueOf(c.get("id")))).findFirst().orElse(null);
        if (hit == null) throw new BusinessException(ErrorCode.FORBIDDEN, "只能访问本人任教的班级");
        return new ClassAccess(Long.parseLong(String.valueOf(hit.get("id"))), String.valueOf(hit.get("name")));
    }

    private Map<String, Object> classStat(ClassAccess klass, int studentCount, long pending) {
        Map<String, Object> item = new LinkedHashMap<>();
        item.put("label", klass.name() + " · 学生");
        item.put("value", String.valueOf(studentCount));
        item.put("unit", "人");
        item.put("icon", "users");
        return item;
    }

    private Map<String, Object> task(long accountId, String key, String label, String tone, String icon) {
        boolean done = count("""
                SELECT COUNT(*) FROM mpe_teacher_task_state WHERE account_id = :accountId AND task_key = :key AND done = 1
                """, params().addValue("accountId", accountId).addValue("key", key)) > 0;
        Map<String, Object> item = new LinkedHashMap<>();
        item.put("id", key);
        item.put("label", label);
        item.put("done", done);
        item.put("tag", done ? Map.of("text", "已完成", "tone", "ok") : Map.of("text", "待完成", "tone", tone));
        return item;
    }

    private Map<String, Object> stat(String label, String value, String unit, String icon) {
        Map<String, Object> item = new LinkedHashMap<>();
        item.put("label", label);
        item.put("value", value);
        item.put("unit", unit);
        item.put("icon", icon);
        return item;
    }

    private Map<String, Object> tile(String label, String sub, String icon, String route) {
        Map<String, Object> item = new LinkedHashMap<>();
        item.put("label", label);
        item.put("sub", sub);
        item.put("icon", icon);
        item.put("route", route);
        return item;
    }

    private String required(Map<String, Object> body, String key, String message) {
        Object value = body.get(key);
        if (value == null || String.valueOf(value).isBlank()) {
            throw new BusinessException(ErrorCode.VALIDATION, message);
        }
        return String.valueOf(value);
    }

    private MapSqlParameterSource params() {
        return new MapSqlParameterSource();
    }

    private long count(String sql, MapSqlParameterSource params) {
        Long value = jdbc.queryForObject(sql, params, Long.class);
        return value == null ? 0 : value;
    }

    private long insertReturning(String sql, MapSqlParameterSource params) {
        org.springframework.jdbc.support.KeyHolder keys = new org.springframework.jdbc.support.GeneratedKeyHolder();
        jdbc.update(sql, params, keys, new String[]{"id"});
        Number id = keys.getKey();
        if (id == null) throw new IllegalStateException("insert failed");
        return id.longValue();
    }

    private Instant now() {
        return Instant.now(clock);
    }

    private Instant toInstant(Object value) {
        if (value instanceof Timestamp t) return t.toInstant();
        if (value instanceof Instant i) return i;
        if (value instanceof LocalDateTime dt) return dt.atZone(ZONE).toInstant();
        return null;
    }

    private String formatTime(Instant instant) {
        if (instant == null) return "—";
        return DateTimeFormatter.ofPattern("MM-dd HH:mm").withZone(ZONE).format(instant);
    }

    private static long num(Object value) {
        return value instanceof Number n ? n.longValue() : 0L;
    }

    private record TeacherScope(long teacherId, long schoolId, List<Map<String, Object>> classes) {
    }

    private record ClassAccess(long id, String name) {
    }
}
