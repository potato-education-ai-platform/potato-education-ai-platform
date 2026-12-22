package com.mpe.platform.bff.application;

import com.mpe.platform.common.error.BusinessException;
import com.mpe.platform.common.error.ErrorCode;
import com.mpe.platform.compliance.application.AuditService;
import com.mpe.platform.identity.security.AuthPrincipal;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.sql.Timestamp;
import java.text.DecimalFormat;
import java.time.Clock;
import java.time.Instant;
import java.time.format.DateTimeFormatter;
import java.time.ZoneId;
import java.util.ArrayList;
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
    private final Clock clock;

    public TeacherBffService(NamedParameterJdbcTemplate jdbc, AuditService auditService, Clock clock) {
        this.jdbc = jdbc;
        this.auditService = auditService;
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
