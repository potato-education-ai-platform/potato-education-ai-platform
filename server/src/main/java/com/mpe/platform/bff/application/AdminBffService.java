package com.mpe.platform.bff.application;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.mpe.platform.common.error.BusinessException;
import com.mpe.platform.common.error.ErrorCode;
import com.mpe.platform.compliance.application.AuditService;
import com.mpe.platform.curriculum.api.dto.CurriculumDtos.ReviewCourseRequest;
import com.mpe.platform.curriculum.application.CurriculumCommandService;
import com.mpe.platform.curriculum.domain.CurriculumModels.Course;
import com.mpe.platform.curriculum.infrastructure.CurriculumRepository;
import com.mpe.platform.governance.api.dto.GovernanceDtos.ReviewDecisionRequest;
import com.mpe.platform.governance.application.GovernanceService;
import com.mpe.platform.identity.security.AuthPrincipal;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.security.SecureRandom;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * 2026-12-22 前端生产版管理后台的 BFF 适配层。
 * 原有 /v1/... 业务 API 保持兼容；本层只组织页面读模型并复用已有业务写入/审计能力。
 */
@Service
public class AdminBffService {
    private static final ZoneId ZONE = ZoneId.of("Asia/Shanghai");
    private static final SecureRandom RANDOM = new SecureRandom();
    private static final List<Map<String, Object>> TABS = List.of(
            Map.of("key", "school", "label", "学校基础信息"),
            Map.of("key", "role", "label", "角色与权限矩阵"),
            Map.of("key", "msg", "label", "通知与消息模板"),
            Map.of("key", "log", "label", "安全与操作日志"));
    private static final Map<String, String> SUBJECT_LABELS = Map.ofEntries(
            Map.entry("MATH", "数学"), Map.entry("CHINESE", "语文"), Map.entry("ENGLISH", "英语"),
            Map.entry("SCIENCE", "科学"), Map.entry("HISTORY", "历史"), Map.entry("CODING", "编程"),
            Map.entry("ART", "艺术"), Map.entry("GEOGRAPHY", "地理"), Map.entry("GEO", "地理"));
    private static final Map<String, String> SUBJECT_CODES = Map.ofEntries(
            Map.entry("数学", "MATH"), Map.entry("语文", "CHINESE"), Map.entry("英语", "ENGLISH"),
            Map.entry("科学", "SCIENCE"), Map.entry("历史", "HISTORY"), Map.entry("编程", "CODING"),
            Map.entry("艺术", "ART"), Map.entry("地理", "GEOGRAPHY"));
    private static final Map<String, String> SUBJECT_KEYS = Map.ofEntries(
            Map.entry("MATH", "math"), Map.entry("CHINESE", "chinese"), Map.entry("ENGLISH", "english"),
            Map.entry("SCIENCE", "science"), Map.entry("HISTORY", "history"), Map.entry("CODING", "coding"),
            Map.entry("ART", "art"), Map.entry("GEOGRAPHY", "geo"), Map.entry("GEO", "geo"));
    private static final List<String> ROLE_OPTIONS = List.of("学生", "家长", "教师", "管理员");
    private static final List<String> SUBJECT_OPTIONS = List.of("数学", "语文", "英语", "科学", "艺术");
    private static final List<String> TITLE_OPTIONS = List.of("二级教师", "一级教师", "骨干教师", "高级教师", "特级教师");
    private static final List<String> COURSE_CATEGORIES = List.of("数学", "语文", "英语", "科学", "历史", "编程", "艺术", "地理");
    private static final List<String> COURSE_STAGES = List.of("小学", "初中");

    private final NamedParameterJdbcTemplate jdbc;
    private final ObjectMapper objectMapper;
    private final PasswordEncoder passwordEncoder;
    private final AuditService auditService;
    private final CurriculumRepository curriculumRepository;
    private final CurriculumCommandService curriculumCommands;
    private final GovernanceService governanceService;
    private final Clock clock;

    public AdminBffService(NamedParameterJdbcTemplate jdbc, ObjectMapper objectMapper,
                           PasswordEncoder passwordEncoder, AuditService auditService,
                           CurriculumRepository curriculumRepository, CurriculumCommandService curriculumCommands,
                           GovernanceService governanceService, Clock clock) {
        this.jdbc = jdbc;
        this.objectMapper = objectMapper;
        this.passwordEncoder = passwordEncoder;
        this.auditService = auditService;
        this.curriculumRepository = curriculumRepository;
        this.curriculumCommands = curriculumCommands;
        this.governanceService = governanceService;
        this.clock = clock;
    }

    // ------------------------------------------------------------------ dashboard
    public Map<String, Object> dashboard(AuthPrincipal principal, String range) {
        long schoolId = requireAdmin(principal);
        Instant now = Instant.now(clock);
        LocalDate today = LocalDate.now(clock.withZone(ZONE));
        long students = count("""
                SELECT COUNT(*) FROM mpe_student s JOIN mpe_account a ON a.id = s.account_id
                WHERE s.school_id = :schoolId AND a.status = 'ACTIVE'
                """, Map.of("schoolId", schoolId));
        long teachers = count("""
                SELECT COUNT(*) FROM mpe_teacher t JOIN mpe_account a ON a.id = t.account_id
                WHERE t.school_id = :schoolId AND a.status = 'ACTIVE'
                """, Map.of("schoolId", schoolId));
        long activeToday = count("""
                SELECT COUNT(DISTINCT actor_account_id) FROM mpe_audit_log
                WHERE school_id = :schoolId AND occurred_at >= :start
                """, Map.of("schoolId", schoolId, "start", Timestamp.from(today.atStartOfDay(ZONE).toInstant())));
        long pendingCourses = count("""
                SELECT COUNT(*) FROM mpe_course WHERE school_id = :schoolId AND status = 'PENDING_REVIEW'
                """, Map.of("schoolId", schoolId));
        long pendingReview = count("""
                SELECT COUNT(*) FROM mpe_content_review_task WHERE school_id = :schoolId AND status = 'PENDING'
                """, Map.of("schoolId", schoolId));
        long pendingRefunds = 0; // 订单/支付域尚无持久化表；不编造财务数字。

        List<Map<String, Object>> stats = new ArrayList<>();
        stats.add(stat("在校学生总数", String.valueOf(students), "人", "graduation", null, null));
        stats.add(stat("在职教师", String.valueOf(teachers), "人", "user", null, null));
        stats.add(stat("今日活跃用户", String.valueOf(activeToday), "人", "activity", null, null));
        stats.add(stat("本月营收", "¥0", null, "wallet", null, null));
        List<Map<String, Object>> todos = List.of(
                todo("待审核课程", pendingCourses + " 门", "warn", "book-open", "/admin/courses"),
                todo("待处理反馈", pendingReview + " 条", "info", "message", "/admin/review"),
                todo("提现审批", pendingRefunds + " 笔", "bad", "wallet", "/admin/finance"));
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("stats", stats);
        result.put("trend", trend(schoolId, range, now, today));
        result.put("completion", completion(schoolId));
        result.put("todos", todos);
        return result;
    }

    @Transactional
    public Map<String, Object> exportDashboard(AuthPrincipal principal, Map<String, Object> body) {
        long schoolId = requireAdmin(principal);
        String range = text(body, "range", "7d");
        if (!Set.of("today", "7d", "month").contains(range)) {
            throw new BusinessException(ErrorCode.VALIDATION, "range 仅支持 today/7d/month");
        }
        auditService.record(schoolId, principal.accountId(), "ADMIN_DASHBOARD_EXPORTED", "ADMIN_REPORT",
                range, Map.of("range", range));
        return Map.of("ok", true, "taskId", "export-dashboard-" + now().toEpochMilli());
    }

    private List<Map<String, Object>> trend(long schoolId, String rawRange, Instant now, LocalDate today) {
        String range = rawRange == null ? "7d" : rawRange;
        List<Map<String, Object>> out = new ArrayList<>();
        if ("today".equals(range)) {
            int[] hours = {0, 6, 12, 18};
            for (int i = 0; i < hours.length; i++) {
                Instant from = today.atTime(hours[i], 0).atZone(ZONE).toInstant();
                Instant to = i + 1 < hours.length
                        ? today.atTime(hours[i + 1], 0).atZone(ZONE).toInstant()
                        : today.plusDays(1).atStartOfDay(ZONE).toInstant();
                out.add(point(String.format("%02d:00", hours[i]), auditCount(schoolId, from, to)));
            }
            return out;
        }
        int days = "month".equals(range) ? 30 : 7;
        for (int i = days - 1; i >= 0; i--) {
            LocalDate date = today.minusDays(i);
            out.add(point(date.getMonthValue() + "-" + date.getDayOfMonth(),
                    auditCount(schoolId, date.atStartOfDay(ZONE).toInstant(),
                            date.plusDays(1).atStartOfDay(ZONE).toInstant())));
        }
        return out;
    }

    private long auditCount(long schoolId, Instant from, Instant to) {
        return count("""
                SELECT COUNT(*) FROM mpe_audit_log
                WHERE school_id = :schoolId AND occurred_at >= :from AND occurred_at < :to
                """, Map.of("schoolId", schoolId, "from", Timestamp.from(from), "to", Timestamp.from(to)));
    }

    private List<Map<String, Object>> completion(long schoolId) {
        List<Map<String, Object>> rows = jdbc.queryForList("""
                SELECT c.grade_code, COUNT(e.id) AS total, SUM(CASE WHEN e.completed_at IS NOT NULL THEN 1 ELSE 0 END) AS done
                FROM mpe_course c LEFT JOIN mpe_course_enrollment e ON e.course_id = c.id
                WHERE c.school_id = :schoolId GROUP BY c.grade_code ORDER BY c.grade_code
                """, Map.of("schoolId", schoolId));
        List<Map<String, Object>> out = new ArrayList<>();
        for (Map<String, Object> row : rows) {
            long total = num(row.get("total"));
            if (total <= 0) continue;
            int percent = (int) Math.round(num(row.get("done")) * 100.0 / total);
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("label", gradeLabel(String.valueOf(row.get("grade_code"))));
            item.put("value", percent);
            item.put("text", percent + "%");
            out.add(item);
        }
        return out;
    }

    // ------------------------------------------------------------------ users
    public Map<String, Object> users(AuthPrincipal principal) {
        long schoolId = requireAdmin(principal);
        List<Map<String, Object>> rows = accountRows(schoolId);
        long all = rows.size();
        long students = rows.stream().filter(r -> "student".equals(r.get("role"))).count();
        long parents = rows.stream().filter(r -> "parent".equals(r.get("role"))).count();
        long createdToday = count("""
                SELECT COUNT(*) FROM mpe_account
                WHERE school_id = :schoolId AND created_at >= :start
                """, Map.of("schoolId", schoolId, "start", Timestamp.from(LocalDate.now(clock.withZone(ZONE))
                .atStartOfDay(ZONE).toInstant())));
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("stats", List.of(
                stat("全部用户", String.valueOf(all), "人", "users", null, null),
                stat("学生账号", String.valueOf(students), "人", "graduation", null, null),
                stat("家长账号", String.valueOf(parents), "人", "heart", null, null),
                stat("今日新增", String.valueOf(createdToday), "人", "arrow-up", null, null)));
        result.put("grades", distinctStrings("""
                SELECT DISTINCT class_name FROM mpe_class WHERE school_id = :schoolId ORDER BY class_name
                """, schoolId));
        result.put("roleOptions", ROLE_OPTIONS);
        result.put("list", rows);
        return result;
    }

    @Transactional
    public Map<String, Object> createUser(AuthPrincipal principal, Map<String, Object> body) {
        long schoolId = requireAdmin(principal);
        String roleLabel = required(body, "role", "请选择角色");
        String name = required(body, "name", "请输入真实姓名");
        String grade = required(body, "grade", "请选择年级班级");
        String phone = optionalText(body, "phone");
        if (name.length() > 64) throw new BusinessException(ErrorCode.VALIDATION, "姓名过长");
        if (phone != null && !phone.matches("\\d{11}")) throw new BusinessException(ErrorCode.VALIDATION, "手机号格式不正确");
        String roleCode = switch (roleLabel.trim()) {
            case "学生" -> "STUDENT";
            case "教师" -> "TEACHER";
            case "管理员" -> "ADMIN";
            case "家长" -> throw new BusinessException(ErrorCode.BUSINESS_RULE,
                    "家长账号需通过家长绑定流程关联孩子后使用，不能直接新建");
            default -> throw new BusinessException(ErrorCode.VALIDATION, "不支持的角色");
        };
        Long classId = "STUDENT".equals(roleCode) ? findClassByName(schoolId, grade) : null;
        if ("STUDENT".equals(roleCode) && classId == null) {
            throw new BusinessException(ErrorCode.VALIDATION, "所选年级班级不存在");
        }
        CreatedAccount created = createLoginAccount(schoolId, roleCode, name);
        if ("STUDENT".equals(roleCode)) {
            long studentId = insertReturning("""
                    INSERT INTO mpe_student (account_id, school_id, student_no) VALUES (:accountId, :schoolId, :no)
                    """, params().addValue("accountId", created.accountId()).addValue("schoolId", schoolId)
                    .addValue("no", studentNo(schoolId, created.accountId())));
            jdbc.update("""
                    INSERT INTO mpe_class_student (class_id, student_id, joined_at) VALUES (:classId, :studentId, :now)
                    ON DUPLICATE KEY UPDATE left_at = NULL, joined_at = VALUES(joined_at)
                    """, params().addValue("classId", classId).addValue("studentId", studentId)
                    .addValue("now", Timestamp.from(now())));
        } else if ("TEACHER".equals(roleCode)) {
            jdbc.update("""
                    INSERT INTO mpe_teacher (account_id, school_id, staff_no, title)
                    VALUES (:accountId, :schoolId, :no, '一级教师')
                    """, params().addValue("accountId", created.accountId()).addValue("schoolId", schoolId)
                    .addValue("no", "BFF-T" + created.accountId()));
        }
        auditService.record(schoolId, principal.accountId(), "ADMIN_USER_CREATED", "ACCOUNT",
                String.valueOf(created.accountId()), Map.of("role", roleCode));
        Map<String, Object> row = accountRow(created.accountId(), schoolId);
        if (row != null) {
            row.put("loginName", created.loginName());
            row.put("initialPassword", created.initialPassword());
        }
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("ok", true);
        result.put("user", row);
        return result;
    }

    @Transactional
    public Map<String, Object> updateUser(AuthPrincipal principal, Map<String, Object> body) {
        long schoolId = requireAdmin(principal);
        long id = requiredLong(body, "id", "缺少用户编号");
        String name = required(body, "name", "请输入真实姓名");
        String grade = required(body, "grade", "请选择年级班级");
        Map<String, Object> target = accountRow(id, schoolId);
        if (target == null) throw new BusinessException(ErrorCode.NOT_FOUND, "用户不存在");
        if (name.length() > 64) throw new BusinessException(ErrorCode.VALIDATION, "姓名过长");
        jdbc.update("UPDATE mpe_account SET display_name = :name WHERE id = :id",
                params().addValue("name", name).addValue("id", id));
        if ("student".equals(target.get("role"))) {
            Long classId = findClassByName(schoolId, grade);
            if (classId == null) throw new BusinessException(ErrorCode.VALIDATION, "所选年级班级不存在");
            Long studentId = childLong("SELECT id FROM mpe_student WHERE account_id = :id", "id", id);
            if (studentId == null) throw new BusinessException(ErrorCode.NOT_FOUND, "学生档案不存在");
            jdbc.update("""
                    UPDATE mpe_class_student SET left_at = :now
                    WHERE student_id = :studentId AND left_at IS NULL
                    """, params().addValue("now", Timestamp.from(now())).addValue("studentId", studentId));
            jdbc.update("""
                    INSERT INTO mpe_class_student (class_id, student_id, joined_at) VALUES (:classId, :studentId, :now)
                    ON DUPLICATE KEY UPDATE left_at = NULL, joined_at = VALUES(joined_at)
                    """, params().addValue("classId", classId).addValue("studentId", studentId)
                    .addValue("now", Timestamp.from(now())));
        }
        auditService.record(schoolId, principal.accountId(), "ADMIN_USER_UPDATED", "ACCOUNT",
                String.valueOf(id), Map.of("changedName", !name.equals(target.get("name"))));
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("ok", true);
        result.put("user", accountRow(id, schoolId));
        return result;
    }

    @Transactional
    public Map<String, Object> setUserStatus(AuthPrincipal principal, Map<String, Object> body) {
        long schoolId = requireAdmin(principal);
        long id = requiredLong(body, "id", "缺少用户编号");
        String status = required(body, "status", "缺少状态");
        if (!Set.of("ok", "disabled").contains(status)) {
            throw new BusinessException(ErrorCode.VALIDATION, "state 仅支持 ok/disabled");
        }
        if (id == principal.accountId() && "disabled".equals(status)) {
            throw new BusinessException(ErrorCode.BUSINESS_RULE, "不能禁用当前登录的管理员账号");
        }
        Map<String, Object> target = accountRow(id, schoolId);
        if (target == null) throw new BusinessException(ErrorCode.NOT_FOUND, "用户不存在");
        jdbc.update("UPDATE mpe_account SET status = :status WHERE id = :id",
                params().addValue("status", "disabled".equals(status) ? "DISABLED" : "ACTIVE").addValue("id", id));
        auditService.record(schoolId, principal.accountId(), "ADMIN_USER_STATUS_CHANGED", "ACCOUNT",
                String.valueOf(id), Map.of("status", status));
        return Map.of("ok", true, "status", status);
    }

    @Transactional
    public Map<String, Object> importUsers(AuthPrincipal principal, Map<String, Object> body) {
        long schoolId = requireAdmin(principal);
        Object rawRows = body.get("rows");
        if (!(rawRows instanceof List<?> rows) || rows.isEmpty()) {
            throw new BusinessException(ErrorCode.VALIDATION, "没有可导入的数据行");
        }
        if (rows.size() > 200) {
            throw new BusinessException(ErrorCode.BUSINESS_RULE, "单次最多导入 200 位用户，请分批导入");
        }
        List<Map<String, Object>> imported = new ArrayList<>();
        for (Object raw : rows) {
            if (!(raw instanceof Map<?, ?> rawMap)) {
                throw new BusinessException(ErrorCode.VALIDATION, "导入数据格式不正确");
            }
            @SuppressWarnings("unchecked") Map<String, Object> row = (Map<String, Object>) rawMap;
            Map<String, Object> one = createUser(principal, row);
            @SuppressWarnings("unchecked") Map<String, Object> user = (Map<String, Object>) one.get("user");
            imported.add(user);
        }
        return Map.of("ok", true, "users", imported);
    }

    @Transactional
    public Map<String, Object> exportTeachers(AuthPrincipal principal, Map<String, Object> body) {
        long schoolId = requireAdmin(principal);
        auditService.record(schoolId, principal.accountId(), "ADMIN_TEACHERS_EXPORTED", "ADMIN_REPORT",
                "teachers", Map.of("subject", text(body, "subject", "all")));
        return Map.of("ok", true, "taskId", "export-teachers-" + now().toEpochMilli());
    }

    private List<Map<String, Object>> accountRows(long schoolId) {
        List<Map<String, Object>> rows = jdbc.queryForList("""
                SELECT a.id, a.login_name, a.display_name, a.status,
                       GROUP_CONCAT(DISTINCT r.code ORDER BY r.id) AS role_codes,
                       GROUP_CONCAT(DISTINCT CASE WHEN a.school_id = :schoolId THEN c.class_name
                                                    ELSE c2.class_name END ORDER BY c.id, c2.id) AS class_names
                FROM mpe_account a
                LEFT JOIN mpe_account_role ar ON ar.account_id = a.id
                LEFT JOIN mpe_role r ON r.id = ar.role_id
                LEFT JOIN mpe_student s ON s.account_id = a.id
                LEFT JOIN mpe_class_student cs ON cs.student_id = s.id AND cs.left_at IS NULL
                LEFT JOIN mpe_class c ON c.id = cs.class_id AND c.school_id = :schoolId
                LEFT JOIN mpe_guardian g ON g.account_id = a.id
                LEFT JOIN mpe_guardian_student_binding gb ON gb.guardian_id = g.id
                    AND gb.status = 'ACTIVE' AND (gb.revoked_at IS NULL OR gb.revoked_at > :now)
                LEFT JOIN mpe_student s2 ON s2.id = gb.student_id AND s2.school_id = :schoolId
                LEFT JOIN mpe_class_student cs2 ON cs2.student_id = s2.id AND cs2.left_at IS NULL
                LEFT JOIN mpe_class c2 ON c2.id = cs2.class_id AND c2.school_id = :schoolId
                WHERE a.school_id = :schoolId OR c2.id IS NOT NULL
                GROUP BY a.id, a.login_name, a.display_name, a.status
                ORDER BY a.id
                """, params().addValue("schoolId", schoolId).addValue("now", Timestamp.from(now())));
        List<Map<String, Object>> out = new ArrayList<>();
        for (Map<String, Object> row : rows) {
            out.add(toUserRow(row));
        }
        return out;
    }

    private Map<String, Object> accountRow(long id, long schoolId) {
        return accountRows(schoolId).stream().filter(r -> String.valueOf(id).equals(r.get("id"))).findFirst().orElse(null);
    }

    private Map<String, Object> toUserRow(Map<String, Object> row) {
        long id = num(row.get("id"));
        String name = String.valueOf(row.get("display_name"));
        String role = primaryRole(String.valueOf(row.getOrDefault("role_codes", "")));
        String classNames = row.get("class_names") == null ? "" : String.valueOf(row.get("class_names"));
        String grade = classNames.isBlank() ? "—" : classNames.split(",")[0];
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("id", String.valueOf(id));
        out.put("name", name);
        out.put("avatar", name.isEmpty() ? "?" : name.substring(0, 1));
        out.put("role", role.toLowerCase(Locale.ROOT));
        out.put("roleLabel", roleLabel(role));
        out.put("roleTone", roleTone(role));
        out.put("grade", grade);
        out.put("className", classNames.isBlank() ? "—" : classNames.replace(",", "、"));
        out.put("phone", "—");
        out.put("status", "ACTIVE".equalsIgnoreCase(String.valueOf(row.get("status"))) ? "ok" : "disabled");
        out.put("lastLogin", "—");
        out.put("loginName", String.valueOf(row.get("login_name")));
        return out;
    }

    private String primaryRole(String codes) {
        Set<String> set = Set.of(codes.split(","));
        for (String role : List.of("ADMIN", "TEACHER", "PARENT", "STUDENT")) {
            if (set.contains(role)) return role;
        }
        return "STUDENT";
    }

    private CreatedAccount createLoginAccount(long schoolId, String roleCode, String name) {
        String prefix = switch (roleCode) {
            case "STUDENT" -> "STU";
            case "TEACHER" -> "TEA";
            case "ADMIN" -> "ADM";
            default -> throw new BusinessException(ErrorCode.VALIDATION, "不支持的角色");
        };
        String loginName = null;
        for (int i = 0; i < 12 && loginName == null; i++) {
            String candidate = prefix + String.format("%06d", RANDOM.nextInt(1_000_000));
            if (count("SELECT COUNT(*) FROM mpe_account WHERE login_name = :loginName",
                    Map.of("loginName", candidate)) == 0) {
                loginName = candidate;
            }
        }
        if (loginName == null) throw new BusinessException(ErrorCode.CONFLICT, "无法生成唯一登录账号，请重试");
        byte[] raw = new byte[12];
        RANDOM.nextBytes(raw);
        String initialPassword = Base64.getUrlEncoder().withoutPadding().encodeToString(raw);
        long accountId = insertReturning("""
                INSERT INTO mpe_account
                    (school_id, login_name, password_hash, display_name, status, must_change_password)
                VALUES (:schoolId, :loginName, :passwordHash, :name, 'ACTIVE', 1)
                """, params().addValue("schoolId", schoolId).addValue("loginName", loginName)
                .addValue("passwordHash", passwordEncoder.encode(initialPassword)).addValue("name", name));
        Long roleId = childLong("SELECT id FROM mpe_role WHERE code = :code", "code", roleCode);
        if (roleId == null) throw new IllegalStateException("missing role " + roleCode);
        jdbc.update("INSERT IGNORE INTO mpe_account_role (account_id, role_id) VALUES (:a, :r)",
                params().addValue("a", accountId).addValue("r", roleId));
        return new CreatedAccount(accountId, loginName, initialPassword);
    }

    private long insertReturning(String sql, MapSqlParameterSource params) {
        org.springframework.jdbc.support.KeyHolder keys = new org.springframework.jdbc.support.GeneratedKeyHolder();
        jdbc.update(sql, params, keys, new String[]{"id"});
        Number id = keys.getKey();
        if (id == null) throw new IllegalStateException("insert failed");
        return id.longValue();
    }

    private String studentNo(long schoolId, long accountId) {
        return "BFF" + schoolId + "-" + accountId;
    }

    // ------------------------------------------------------------------ teachers
    public Map<String, Object> teachers(AuthPrincipal principal) {
        long schoolId = requireAdmin(principal);
        List<Map<String, Object>> rows = teacherRows(schoolId);
        Map<String, Object> result = new LinkedHashMap<>();
        long active = rows.size();
        result.put("stats", List.of(
                stat("教师总数", String.valueOf(rows.size()), "人", "users", null, null),
                stat("在职", String.valueOf(active), "人", "check-circle", null, null),
                stat("本月新增", String.valueOf(count("""
                        SELECT COUNT(*) FROM mpe_teacher WHERE school_id = :schoolId AND created_at >= :start
                        """, Map.of("schoolId", schoolId, "start", Timestamp.from(LocalDate.now(clock.withZone(ZONE))
                        .withDayOfMonth(1).atStartOfDay(ZONE).toInstant())))), "人", "arrow-up", null, null),
                stat("平均评分", "—", "分", "star", null, null)));
        result.put("subjects", List.of(
                Map.of("key", "all", "label", "全部学科"),
                Map.of("key", "math", "label", "数学组"), Map.of("key", "chinese", "label", "语文组"),
                Map.of("key", "english", "label", "英语组"), Map.of("key", "science", "label", "科学组"),
                Map.of("key", "art", "label", "艺术组")));
        result.put("subjectOptions", SUBJECT_OPTIONS);
        result.put("titleOptions", TITLE_OPTIONS);
        result.put("list", rows);
        return result;
    }

    private List<Map<String, Object>> teacherRows(long schoolId) {
        List<Map<String, Object>> rows = jdbc.queryForList("""
                SELECT t.id, t.account_id, t.subject_code, t.title, a.display_name,
                       GROUP_CONCAT(DISTINCT c.class_name ORDER BY c.id SEPARATOR '、') AS class_names
                FROM mpe_teacher t JOIN mpe_account a ON a.id = t.account_id
                LEFT JOIN mpe_teacher_assignment ta ON ta.teacher_id = t.id
                    AND (ta.active_to IS NULL OR ta.active_to > :now) AND ta.active_from <= :now
                LEFT JOIN mpe_class c ON c.id = ta.class_id AND c.school_id = :schoolId
                WHERE t.school_id = :schoolId
                GROUP BY t.id, t.account_id, t.subject_code, t.title, a.display_name ORDER BY t.id
                """, params().addValue("schoolId", schoolId).addValue("now", Timestamp.from(now())));
        List<Map<String, Object>> out = new ArrayList<>();
        for (Map<String, Object> row : rows) {
            out.add(toTeacherRow(row));
        }
        return out;
    }

    private Map<String, Object> toTeacherRow(Map<String, Object> row) {
        String name = String.valueOf(row.get("display_name"));
        String subjectCode = row.get("subject_code") == null ? "" : String.valueOf(row.get("subject_code"));
        String subjectLabel = SUBJECT_LABELS.getOrDefault(subjectCode, subjectCode.isBlank() ? "未配置学科" : subjectCode);
        String classNames = row.get("class_names") == null ? "" : String.valueOf(row.get("class_names"));
        String title = row.get("title") == null ? "" : String.valueOf(row.get("title"));
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("id", String.valueOf(row.get("id")));
        out.put("name", name);
        out.put("avatar", name.isEmpty() ? "?" : name.substring(0, 1));
        out.put("titles", title.isBlank() ? List.of() : List.of(Map.of("text", title)));
        out.put("subject", subjectLabel);
        out.put("classes", classNames.isBlank() ? "（待排课）" : "（" + classNames + "）");
        out.put("subjectKey", SUBJECT_KEYS.getOrDefault(subjectCode, ""));
        out.put("hours", 0);
        out.put("score", "—");
        out.put("status", "在职");
        return out;
    }

    @Transactional
    public Map<String, Object> createTeacher(AuthPrincipal principal, Map<String, Object> body) {
        long schoolId = requireAdmin(principal);
        String name = required(body, "name", "请输入教师姓名");
        String subject = required(body, "subject", "请选择任教学科");
        String title = required(body, "title", "请选择职称");
        String phone = optionalText(body, "phone");
        if (name.length() > 64) throw new BusinessException(ErrorCode.VALIDATION, "姓名过长");
        if (phone != null && !phone.matches("\\d{11}")) throw new BusinessException(ErrorCode.VALIDATION, "手机号格式不正确");
        String subjectCode = SUBJECT_CODES.get(subject);
        if (subjectCode == null) throw new BusinessException(ErrorCode.VALIDATION, "不支持的学科");
        if (!TITLE_OPTIONS.contains(title)) throw new BusinessException(ErrorCode.VALIDATION, "不支持的职称");
        CreatedAccount created = createLoginAccount(schoolId, "TEACHER", name);
        jdbc.update("""
                INSERT INTO mpe_teacher (account_id, school_id, staff_no, subject_code, title)
                VALUES (:accountId, :schoolId, :staffNo, :subjectCode, :title)
                """, params().addValue("accountId", created.accountId()).addValue("schoolId", schoolId)
                .addValue("staffNo", "BFF-T" + created.accountId()).addValue("subjectCode", subjectCode)
                .addValue("title", title));
        auditService.record(schoolId, principal.accountId(), "ADMIN_TEACHER_CREATED", "TEACHER",
                String.valueOf(created.accountId()), Map.of("subjectCode", subjectCode));
        Map<String, Object> row = teacherRows(schoolId).stream()
                .filter(r -> name.equals(r.get("name"))).reduce((a, b) -> b).orElse(null);
        if (row != null) {
            row.put("loginName", created.loginName());
            row.put("initialPassword", created.initialPassword());
        }
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("ok", true);
        result.put("teacher", row);
        return result;
    }

    // ------------------------------------------------------------------ classes
    public Map<String, Object> classes(AuthPrincipal principal) {
        long schoolId = requireAdmin(principal);
        return classesPayload(schoolId);
    }

    private Map<String, Object> classesPayload(long schoolId) {
        List<Map<String, Object>> rows = jdbc.queryForList("""
                SELECT c.id, c.class_name, c.grade_code,
                       COALESCE(p.head_teacher_name,
                           (SELECT a.display_name FROM mpe_teacher_assignment ta
                            JOIN mpe_teacher t ON t.id = ta.teacher_id
                            JOIN mpe_account a ON a.id = t.account_id
                            WHERE ta.class_id = c.id AND ta.assignment_type = 'HEAD_TEACHER'
                              AND ta.active_from <= :now AND (ta.active_to IS NULL OR ta.active_to > :now)
                            ORDER BY ta.id DESC LIMIT 1), '—') AS head_name,
                       COALESCE(p.status_text, '正常') AS status_text,
                       (SELECT COUNT(*) FROM mpe_class_student cs
                        WHERE cs.class_id = c.id AND cs.left_at IS NULL) AS student_count
                FROM mpe_class c LEFT JOIN mpe_class_profile p ON p.class_id = c.id
                WHERE c.school_id = :schoolId ORDER BY c.id
                """, params().addValue("schoolId", schoolId).addValue("now", Timestamp.from(now())));
        List<Map<String, Object>> classes = new ArrayList<>();
        List<String> grades = new ArrayList<>();
        grades.add("全部年级");
        long totalStudents = 0;
        long unassigned = 0;
        for (Map<String, Object> row : rows) {
            String grade = gradeLabel(String.valueOf(row.get("grade_code")));
            if (!grades.contains(grade)) grades.add(grade);
            String head = String.valueOf(row.get("head_name"));
            if ("—".equals(head)) unassigned++;
            long studentCount = num(row.get("student_count"));
            totalStudents += studentCount;
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("id", String.valueOf(row.get("id")));
            item.put("name", String.valueOf(row.get("class_name")));
            item.put("grade", grade);
            item.put("head", head);
            item.put("students", studentCount);
            item.put("attendance", null);
            item.put("avg", null);
            item.put("status", classStatus(String.valueOf(row.get("status_text"))));
            classes.add(item);
        }
        List<String> teachers = distinctStrings("""
                SELECT DISTINCT a.display_name FROM mpe_teacher t JOIN mpe_account a ON a.id = t.account_id
                WHERE t.school_id = :schoolId AND a.status = 'ACTIVE' ORDER BY a.display_name
                """, schoolId);
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("stats", List.of(
                stat("班级总数", String.valueOf(classes.size()), "个", "grid", null, null),
                stat("在读学生", String.valueOf(totalStudents), "人", "users", null, null),
                stat("平均班额", classes.isEmpty() ? "0" : String.valueOf(Math.round(totalStudents * 1.0 / classes.size())),
                        "人", "chart", null, null),
                stat("未配班主任", String.valueOf(unassigned), "个", "user", null, null)));
        result.put("grades", grades);
        result.put("classes", classes);
        result.put("teachers", teachers);
        return result;
    }

    @Transactional
    public Map<String, Object> createClass(AuthPrincipal principal, Map<String, Object> body) {
        long schoolId = requireAdmin(principal);
        String name = required(body, "name", "请输入班级名称");
        String grade = required(body, "grade", "请选择年级");
        String head = text(body, "head", "—");
        if (name.length() > 64 || grade.length() > 20) throw new BusinessException(ErrorCode.VALIDATION, "班级信息过长");
        if (count("SELECT COUNT(*) FROM mpe_class WHERE school_id = :schoolId AND class_name = :name",
                Map.of("schoolId", schoolId, "name", name)) > 0) {
            throw new BusinessException(ErrorCode.CONFLICT, "已存在同名班级");
        }
        String gradeCode = gradeCode(grade);
        long classId = insertReturning("""
                INSERT INTO mpe_class (school_id, class_code, class_name, grade_code)
                VALUES (:schoolId, :code, :name, :gradeCode)
                """, params().addValue("schoolId", schoolId)
                .addValue("code", "BFF-" + UUID.randomUUID().toString().substring(0, 8).toUpperCase(Locale.ROOT))
                .addValue("name", name).addValue("gradeCode", gradeCode));
        String statusText = "—".equals(head) || head.isBlank() ? "待配班主任" : "正常";
        jdbc.update("""
                INSERT INTO mpe_class_profile (class_id, head_teacher_name, status_text, updated_by_account_id)
                VALUES (:classId, :head, :statusText, :accountId)
                """, params().addValue("classId", classId).addValue("head", head.isBlank() ? "—" : head)
                .addValue("statusText", statusText).addValue("accountId", principal.accountId()));
        auditService.record(schoolId, principal.accountId(), "ADMIN_CLASS_CREATED", "CLASS",
                String.valueOf(classId), Map.of("gradeCode", gradeCode));
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("ok", true);
        result.put("classes", classesPayload(schoolId));
        return result;
    }

    @Transactional
    public Map<String, Object> updateClass(AuthPrincipal principal, Map<String, Object> body) {
        long schoolId = requireAdmin(principal);
        long id = requiredLong(body, "id", "缺少班级编号");
        String head = text(body, "head", "—");
        String statusText = text(body, "statusText", "正常");
        if (!Set.of("正常", "考勤偏低", "待配班主任").contains(statusText)) {
            throw new BusinessException(ErrorCode.VALIDATION, "不支持的班级状态");
        }
        if (count("SELECT COUNT(*) FROM mpe_class WHERE id = :id AND school_id = :schoolId",
                Map.of("id", id, "schoolId", schoolId)) == 0) {
            throw new BusinessException(ErrorCode.NOT_FOUND, "班级不存在");
        }
        jdbc.update("""
                INSERT INTO mpe_class_profile (class_id, head_teacher_name, status_text, updated_by_account_id)
                VALUES (:classId, :head, :statusText, :accountId)
                ON DUPLICATE KEY UPDATE head_teacher_name = VALUES(head_teacher_name),
                    status_text = VALUES(status_text), updated_by_account_id = VALUES(updated_by_account_id)
                """, params().addValue("classId", id).addValue("head", head.isBlank() ? "—" : head)
                .addValue("statusText", statusText).addValue("accountId", principal.accountId()));
        auditService.record(schoolId, principal.accountId(), "ADMIN_CLASS_UPDATED", "CLASS",
                String.valueOf(id), Map.of("statusText", statusText));
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("ok", true);
        result.put("classes", classesPayload(schoolId));
        return result;
    }

    // ------------------------------------------------------------------ courses
    public Map<String, Object> courses(AuthPrincipal principal) {
        long schoolId = requireAdmin(principal);
        List<Map<String, Object>> rows = courseRows(schoolId);
        Map<String, Object> result = new LinkedHashMap<>();
        long on = rows.stream().filter(r -> "on".equals(r.get("status"))).count();
        long review = rows.stream().filter(r -> "review".equals(r.get("status"))).count();
        long learners = rows.stream().mapToLong(r -> num(r.get("learnerCount"))).sum();
        result.put("stats", List.of(
                stat("课程总数", String.valueOf(rows.size()), "门", "book-open", null, null),
                stat("已上架", String.valueOf(on), "门", "check-circle", null, null),
                stat("待审核", String.valueOf(review), "门", "file-text", null, null),
                stat("学习人次", formatCount(learners), "人", "users", null, null)));
        result.put("tabs", List.of(
                Map.of("key", "all", "label", "全部课程"), Map.of("key", "on", "label", "已上架"),
                Map.of("key", "review", "label", "待审核"), Map.of("key", "off", "label", "已下架")));
        result.put("categories", COURSE_CATEGORIES);
        result.put("stages", COURSE_STAGES);
        result.put("teachers", distinctStrings("""
                SELECT DISTINCT a.display_name FROM mpe_teacher t JOIN mpe_account a ON a.id = t.account_id
                WHERE t.school_id = :schoolId AND a.status = 'ACTIVE' ORDER BY a.display_name
                """, schoolId));
        Set<String> combos = new LinkedHashSet<>();
        for (Map<String, Object> row : rows) combos.add(row.get("category") + " · " + row.get("stage"));
        if (combos.isEmpty()) combos.addAll(List.of("数学 · 初中", "语文 · 小学", "科学 · 初中", "历史 · 初中"));
        result.put("categoryOptions", new ArrayList<>(combos));
        result.put("list", rows);
        return result;
    }

    private List<Map<String, Object>> courseRows(long schoolId) {
        List<Map<String, Object>> rows = jdbc.queryForList("""
                SELECT c.id, c.title, c.description, c.subject_code, c.grade_code, c.status,
                       c.created_at, c.created_by_account_id, a.display_name AS teacher_name,
                       (SELECT COUNT(*) FROM mpe_course_enrollment e WHERE e.course_id = c.id) AS learner_count
                FROM mpe_course c JOIN mpe_account a ON a.id = c.created_by_account_id
                WHERE c.school_id = :schoolId ORDER BY c.id DESC
                """, Map.of("schoolId", schoolId));
        List<Map<String, Object>> out = new ArrayList<>();
        for (Map<String, Object> row : rows) out.add(toCourseRow(row));
        return out;
    }

    private Map<String, Object> toCourseRow(Map<String, Object> row) {
        long id = num(row.get("id"));
        String subjectCode = String.valueOf(row.get("subject_code"));
        String category = SUBJECT_LABELS.getOrDefault(subjectCode, subjectCode);
        String stage = stageLabel(String.valueOf(row.get("grade_code")));
        String status = courseStatus(String.valueOf(row.get("status")));
        long learners = num(row.get("learner_count"));
        Instant created = toInstant(row.get("created_at"));
        long ageDays = created == null ? 999 : ChronoUnit.DAYS.between(created, now());
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("id", String.valueOf(id));
        out.put("code", String.format("CS%04d", id));
        out.put("title", String.valueOf(row.get("title")));
        out.put("desc", row.get("description") == null ? "" : String.valueOf(row.get("description")));
        out.put("category", category);
        out.put("stage", stage);
        out.put("teacher", String.valueOf(row.get("teacher_name")));
        out.put("learners", formatPeople(learners));
        out.put("status", status);
        out.put("createdRange", ageDays <= 7 ? "7d" : ageDays <= 30 ? "30d" : "older");
        out.put("cover", SUBJECT_KEYS.getOrDefault(subjectCode, "default"));
        out.put("learnerCount", learners);
        return out;
    }

    public Map<String, Object> courseDetail(AuthPrincipal principal, String idText) {
        long schoolId = requireAdmin(principal);
        long id = requireLongText(idText, "缺少课程编号");
        return courseRows(schoolId).stream().filter(r -> String.valueOf(id).equals(r.get("id")))
                .findFirst().orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "课程不存在"));
    }

    @Transactional
    public Map<String, Object> createCourse(AuthPrincipal principal, Map<String, Object> body) {
        long schoolId = requireAdmin(principal);
        String name = required(body, "name", "请输入课程名称");
        String category = required(body, "category", "请选择分类与学段");
        String teacherName = required(body, "teacher", "请选择主讲教师");
        String desc = optionalText(body, "desc");
        if (name.length() > 160) throw new BusinessException(ErrorCode.VALIDATION, "课程名称过长");
        String[] parts = category.split("\\s*·\\s*");
        if (parts.length != 2) throw new BusinessException(ErrorCode.VALIDATION, "课程分类格式应为 学科 · 学段");
        String subjectCode = SUBJECT_CODES.get(parts[0]);
        if (subjectCode == null || !COURSE_STAGES.contains(parts[1])) {
            throw new BusinessException(ErrorCode.VALIDATION, "不支持的学科或学段");
        }
        Long teacherAccount = teacherAccount(schoolId, teacherName);
        if (teacherAccount == null) throw new BusinessException(ErrorCode.VALIDATION, "主讲教师不存在");
        long id = insertReturning("""
                INSERT INTO mpe_course
                    (school_id, title, description, subject_code, grade_code, cover_key, status,
                     created_by_account_id, created_at, updated_at, version)
                VALUES (:schoolId, :title, :description, :subjectCode, :gradeCode, :coverKey, 'DRAFT',
                        :creator, :now, :now, 0)
                """, params().addValue("schoolId", schoolId).addValue("title", name)
                .addValue("description", desc).addValue("subjectCode", subjectCode)
                .addValue("gradeCode", "初中".equals(parts[1]) ? "JUNIOR" : "PRIMARY")
                .addValue("coverKey", "subject:" + SUBJECT_KEYS.getOrDefault(subjectCode, "default"))
                .addValue("creator", teacherAccount).addValue("now", Timestamp.from(now())));
        auditService.record(schoolId, principal.accountId(), "ADMIN_COURSE_CREATED", "COURSE",
                String.valueOf(id), Map.of("subjectCode", subjectCode));
        return courseMutation(schoolId, id, "created");
    }

    @Transactional
    public Map<String, Object> updateCourse(AuthPrincipal principal, Map<String, Object> body) {
        long schoolId = requireAdmin(principal);
        long id = requiredLong(body, "id", "缺少课程编号");
        String title = required(body, "title", "请输入课程名称");
        String category = required(body, "category", "请选择学科");
        String stage = required(body, "stage", "请选择学段");
        String teacherName = required(body, "teacher", "请选择主讲教师");
        if (!COURSE_STAGES.contains(stage)) throw new BusinessException(ErrorCode.VALIDATION, "不支持的学段");
        String subjectCode = SUBJECT_CODES.get(category);
        if (subjectCode == null) throw new BusinessException(ErrorCode.VALIDATION, "不支持的学科");
        Long teacherAccount = teacherAccount(schoolId, teacherName);
        if (teacherAccount == null) throw new BusinessException(ErrorCode.VALIDATION, "主讲教师不存在");
        int updated = jdbc.update("""
                UPDATE mpe_course SET title = :title, subject_code = :subjectCode, grade_code = :gradeCode,
                    created_by_account_id = :creator, updated_at = :now, version = version + 1
                WHERE id = :id AND school_id = :schoolId
                """, params().addValue("title", title).addValue("subjectCode", subjectCode)
                .addValue("gradeCode", "初中".equals(stage) ? "JUNIOR" : "PRIMARY")
                .addValue("creator", teacherAccount).addValue("now", Timestamp.from(now()))
                .addValue("id", id).addValue("schoolId", schoolId));
        if (updated != 1) throw new BusinessException(ErrorCode.NOT_FOUND, "课程不存在");
        auditService.record(schoolId, principal.accountId(), "ADMIN_COURSE_UPDATED", "COURSE",
                String.valueOf(id), Map.of("subjectCode", subjectCode));
        return courseMutation(schoolId, id, "updated");
    }

    @Transactional
    public Map<String, Object> setCourseStatus(AuthPrincipal principal, Map<String, Object> body) {
        long schoolId = requireAdmin(principal);
        long id = requiredLong(body, "id", "缺少课程编号");
        String next = required(body, "status", "缺少状态");
        if (!Set.of("on", "off").contains(next)) throw new BusinessException(ErrorCode.VALIDATION, "status 仅支持 on/off");
        String currentStatus = jdbc.queryForList("""
                SELECT status FROM mpe_course WHERE id = :id AND school_id = :schoolId
                """, params().addValue("id", id).addValue("schoolId", schoolId), String.class)
                .stream().findFirst().orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "课程不存在"));
        boolean up = "on".equals(next);
        int updated;
        if (up) {
            // 重新上架只允许曾经审核发布、随后由管理员下架（OFFLINE）的课程。
            updated = jdbc.update("""
                    UPDATE mpe_course SET status = 'PUBLISHED', updated_at = :now, version = version + 1
                    WHERE id = :id AND school_id = :schoolId AND status = 'OFFLINE' AND published_at IS NOT NULL
                    """, params().addValue("now", Timestamp.from(now())).addValue("id", id).addValue("schoolId", schoolId));
            if (updated != 1 && !"PUBLISHED".equals(latestCourseStatus(id, schoolId))) {
                throw new BusinessException(ErrorCode.BUSINESS_RULE,
                        "只有审核通过并曾发布的课程可以重新上架；草稿需先由教师提交审核");
            }
        } else {
            // 上/下架不改变审核状态机：仅 PUBLISHED 可下架为 OFFLINE，DRAFT/REJECTED/PENDING_REVIEW 不动。
            updated = jdbc.update("""
                    UPDATE mpe_course SET status = 'OFFLINE', updated_at = :now, version = version + 1
                    WHERE id = :id AND school_id = :schoolId AND status = 'PUBLISHED'
                    """, params().addValue("now", Timestamp.from(now())).addValue("id", id).addValue("schoolId", schoolId));
            if (updated != 1 && !"OFFLINE".equals(latestCourseStatus(id, schoolId))) {
                throw new BusinessException(ErrorCode.BUSINESS_RULE, "只有已发布课程可以下架");
            }
        }
        if (updated == 1) {
            auditService.record(schoolId, principal.accountId(), up ? "COURSE_REPUBLISHED" : "COURSE_OFFLINED",
                    "COURSE", String.valueOf(id), Map.of("status", next));
        }
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("ok", true);
        result.put("status", next);
        return result;
    }

    private String latestCourseStatus(long id, long schoolId) {
        return jdbc.queryForList("""
                SELECT status FROM mpe_course WHERE id = :id AND school_id = :schoolId
                """, params().addValue("id", id).addValue("schoolId", schoolId), String.class)
                .stream().findFirst().orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "课程不存在"));
    }

    @Transactional
    public Map<String, Object> reviewCourse(AuthPrincipal principal, Map<String, Object> body) {
        long schoolId = requireAdmin(principal);
        long id = requiredLong(body, "id", "缺少课程编号");
        String decision = required(body, "decision", "缺少审核结论").toLowerCase(Locale.ROOT);
        if (!Set.of("approve", "reject").contains(decision)) {
            throw new BusinessException(ErrorCode.VALIDATION, "decision 仅支持 approve/reject");
        }
        curriculumCommands.reviewCourse(principal, id, new ReviewCourseRequest(decision.toUpperCase(Locale.ROOT), null));
        Map<String, Object> row = courseRows(schoolId).stream()
                .filter(r -> String.valueOf(id).equals(r.get("id"))).findFirst()
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "课程不存在"));
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("ok", true);
        result.put("status", row.get("status"));
        result.put("course", row);
        return result;
    }

    private Map<String, Object> courseMutation(long schoolId, long id, String action) {
        Map<String, Object> row = courseRows(schoolId).stream()
                .filter(r -> String.valueOf(id).equals(r.get("id"))).findFirst()
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "课程不存在"));
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("ok", true);
        result.put("status", row.get("status"));
        result.put("course", row);
        return result;
    }

    private Long teacherAccount(long schoolId, String teacherName) {
        List<Long> ids = jdbc.queryForList("""
                SELECT t.account_id FROM mpe_teacher t JOIN mpe_account a ON a.id = t.account_id
                WHERE t.school_id = :schoolId AND a.display_name = :name AND a.status = 'ACTIVE'
                ORDER BY t.id LIMIT 1
                """, Map.of("schoolId", schoolId, "name", teacherName), Long.class);
        return ids.isEmpty() ? null : ids.get(0);
    }

    // ------------------------------------------------------------------ review
    public Map<String, Object> review(AuthPrincipal principal) {
        long schoolId = requireAdmin(principal);
        List<Map<String, Object>> rows = jdbc.queryForList("""
                SELECT rt.id, rt.content_item_id, rt.submitted_at, ci.content_type, ci.title, ci.body,
                       a.display_name AS author_name
                FROM mpe_content_review_task rt JOIN mpe_content_item ci ON ci.id = rt.content_item_id
                JOIN mpe_account a ON a.id = ci.author_account_id
                WHERE rt.school_id = :schoolId AND rt.status = 'PENDING'
                ORDER BY rt.id LIMIT 100
                """, Map.of("schoolId", schoolId));
        List<Map<String, Object>> list = new ArrayList<>();
        for (Map<String, Object> row : rows) {
            String contentType = String.valueOf(row.get("content_type"));
            boolean comment = "COMMENT".equalsIgnoreCase(contentType);
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("id", String.valueOf(row.get("id")));
            item.put("type", comment ? "comment" : "community");
            item.put("typeLabel", comment ? "评论与弹幕" : "社区动态");
            item.put("categories", comment ? List.of("comment") : List.of("community"));
            item.put("author", String.valueOf(row.get("author_name")));
            item.put("time", formatTime(toInstant(row.get("submitted_at"))));
            item.put("risk", Map.of("text", "人工复核（未接入自动机审）", "tone", "info"));
            item.put("tags", List.of());
            item.put("content", String.valueOf(row.get("body") == null ? "" : row.get("body")));
            item.put("media", List.of());
            list.add(item);
        }
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("stats", List.of(
                stat("待审总数", String.valueOf(list.size()), "条", "inbox", null, null),
                stat("机审拦截", "—", "%", "shield-check", null, null),
                stat("今日已审", String.valueOf(count("""
                        SELECT COUNT(*) FROM mpe_content_review_task
                        WHERE school_id = :schoolId AND status <> 'PENDING' AND reviewed_at >= :start
                        """, Map.of("schoolId", schoolId, "start", Timestamp.from(LocalDate.now(clock.withZone(ZONE))
                        .atStartOfDay(ZONE).toInstant())))), "条", "check-circle", null, null),
                stat("平均处理时长", "—", "分钟", "clock", null, null)));
        result.put("chips", List.of(
                Map.of("key", "all", "label", "全部待审"),
                Map.of("key", "course", "label", "课程资源"),
                Map.of("key", "community", "label", "社区动态"),
                Map.of("key", "comment", "label", "评论与弹幕"),
                Map.of("key", "report", "label", "举报处理")));
        result.put("notice", "当前仅接入人工审核队列；课程审核在课程管理处理，自动机审暂未接入。");
        result.put("list", list);
        return result;
    }

    @Transactional
    public Map<String, Object> decideReview(AuthPrincipal principal, Map<String, Object> body) {
        long schoolId = requireAdmin(principal);
        long id = requiredLong(body, "id", "缺少审核任务编号");
        String decision = required(body, "decision", "缺少审核结论").toLowerCase(Locale.ROOT);
        if (!Set.of("approve", "reject").contains(decision)) {
            throw new BusinessException(ErrorCode.VALIDATION, "decision 仅支持 approve/reject");
        }
        String reason = optionalText(body, "reason");
        if ("reject".equals(decision) && (reason == null || reason.isBlank())) {
            throw new BusinessException(ErrorCode.VALIDATION, "驳回必须填写理由");
        }
        governanceService.decideTask(principal, id,
                new ReviewDecisionRequest(decision.toUpperCase(Locale.ROOT), reason));
        auditService.record(schoolId, principal.accountId(), "ADMIN_BFF_REVIEW_DECIDED", "REVIEW_TASK",
                String.valueOf(id), Map.of("decision", decision));
        return Map.of("ok", true);
    }

    // ------------------------------------------------------------------ finance
    public Map<String, Object> finance(AuthPrincipal principal) {
        long schoolId = requireAdmin(principal);
        Map<String, Object> trendByMonth = new LinkedHashMap<>();
        List<Map<String, Object>> list = new ArrayList<>();
        for (int offset = -1; offset >= -2; offset--) {
            LocalDate start = LocalDate.now(clock.withZone(ZONE)).withDayOfMonth(1).plusMonths(offset);
            // 支付域未实现时不编造订单/营收，只返回真实空集。
            trendByMonth.put(start.toString(), List.of());
        }
        List<Map<String, Object>> monthOptions = new ArrayList<>();
        for (int offset = -1; offset >= -2; offset--) {
            LocalDate start = LocalDate.now(clock.withZone(ZONE)).withDayOfMonth(1).plusMonths(offset);
            LocalDate end = start.plusMonths(1);
            monthOptions.add(Map.of("key", start.toString(),
                    "label", start.getYear() + "年" + start.getMonthValue() + "月 – " + end.getYear() + "年"
                            + end.getMonthValue() + "月"));
        }
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("stats", List.of(
                stat("今日营收", "¥0", null, "credit-card", null, null),
                stat("本月营收", "¥0", null, "wallet", null, null),
                stat("待退款", "0", "笔", "rotate", null, null),
                stat("订单数", "0", "笔", "receipt", null, null)));
        result.put("months", monthOptions);
        result.put("trendByMonth", trendByMonth);
        result.put("tabs", List.of(
                Map.of("key", "all", "label", "全部订单"), Map.of("key", "paid", "label", "已支付"),
                Map.of("key", "pending", "label", "待支付"), Map.of("key", "refund", "label", "退款中")));
        result.put("list", list);
        return result;
    }

    @Transactional
    public Map<String, Object> exportFinance(AuthPrincipal principal, Map<String, Object> body) {
        long schoolId = requireAdmin(principal);
        auditService.record(schoolId, principal.accountId(), "ADMIN_FINANCE_EXPORTED", "ADMIN_REPORT",
                text(body, "month", "all"), Map.of("month", text(body, "month", "all")));
        return Map.of("ok", true, "taskId", "export-finance-" + now().toEpochMilli());
    }

    @Transactional
    public Map<String, Object> refundFinance(AuthPrincipal principal, Map<String, Object> body) {
        requireAdmin(principal);
        requiredLong(body, "id", "缺少订单编号");
        // 当前没有支付/订单持久化域，不能编造退款成功状态。
        throw new BusinessException(ErrorCode.NOT_FOUND, "订单不存在；支付/订单域尚未接入，未执行任何退款");
    }

    // ------------------------------------------------------------------ settings
    public Map<String, Object> settings(AuthPrincipal principal) {
        long schoolId = requireAdmin(principal);
        return readSettings(schoolId);
    }

    @Transactional
    public Map<String, Object> saveSettings(AuthPrincipal principal, Map<String, Object> body) {
        long schoolId = requireAdmin(principal);
        ObjectNode settings = loadSettings(schoolId);
        String panel = required(body, "panel", "缺少设置面板");
        switch (panel) {
            case "school" -> {
                String name = required(body, "schoolName", "请输入学校名称").trim();
                String term = required(body, "term", "请选择当前学期").trim();
                if (name.length() > 120 || term.length() > 120) throw new BusinessException(ErrorCode.VALIDATION, "学校信息过长");
                ObjectNode schoolNode = (ObjectNode) settings.get("school");
                schoolNode.put("name", name);
                schoolNode.put("term", term);
                if (body.containsKey("logoName")) schoolNode.put("logoName", optionalText(body, "logoName"));
                jdbc.update("UPDATE mpe_school SET school_name = :name WHERE id = :schoolId",
                        params().addValue("name", name).addValue("schoolId", schoolId));
            }
            case "role" -> {
                String role = required(body, "role", "缺少角色");
                String menus = required(body, "menus", "请输入菜单权限").trim();
                String scope = required(body, "scope", "请输入数据范围").trim();
                ArrayNode roles = (ArrayNode) settings.get("roles");
                boolean found = false;
                for (JsonNode node : roles) {
                    if (role.equals(node.path("role").asText())) {
                        ((ObjectNode) node).put("menus", menus);
                        ((ObjectNode) node).put("scope", scope);
                        found = true;
                    }
                }
                if (!found) throw new BusinessException(ErrorCode.VALIDATION, "角色不存在");
            }
            case "msg" -> {
                int index = toInt(body.get("index"), -1);
                ArrayNode templates = (ArrayNode) settings.get("templates");
                if (index < 0 || index >= templates.size()) throw new BusinessException(ErrorCode.VALIDATION, "模板不存在");
                String title = required(body, "title", "请输入模板名称").trim();
                String sub = required(body, "sub", "请输入模板说明").trim();
                ((ObjectNode) templates.get(index)).put("title", title);
                ((ObjectNode) templates.get(index)).put("sub", sub);
            }
            default -> throw new BusinessException(ErrorCode.VALIDATION, "不支持的设置面板");
        }
        persistSettings(schoolId, principal.accountId(), settings);
        auditService.record(schoolId, principal.accountId(), "ADMIN_SETTINGS_UPDATED", "SETTING",
                panel, Map.of("panel", panel));
        return settingsResult(schoolId);
    }

    @Transactional
    public Map<String, Object> toggleSetting(AuthPrincipal principal, Map<String, Object> body) {
        long schoolId = requireAdmin(principal);
        String key = required(body, "key", "缺少设置项");
        if (!"eyeCare".equals(key)) throw new BusinessException(ErrorCode.VALIDATION, "该设置项不支持即时开关");
        if (!(body.get("value") instanceof Boolean value)) {
            throw new BusinessException(ErrorCode.VALIDATION, "value 需为布尔值");
        }
        ObjectNode settings = loadSettings(schoolId);
        ((ObjectNode) settings.get("school")).put(key, value);
        persistSettings(schoolId, principal.accountId(), settings);
        auditService.record(schoolId, principal.accountId(), "ADMIN_SETTINGS_UPDATED", "SETTING", key,
                Map.of("eyeCare", value));
        return settingsResult(schoolId);
    }

    private ObjectNode loadSettings(long schoolId) {
        List<String> stored = jdbc.queryForList("SELECT settings_json FROM mpe_admin_setting WHERE school_id = :schoolId",
                Map.of("schoolId", schoolId), String.class);
        if (!stored.isEmpty()) {
            try {
                JsonNode node = objectMapper.readTree(stored.get(0));
                if (node instanceof ObjectNode object) return object;
            } catch (Exception ignored) {
                // 损坏的设置回退到安全默认值，下一次保存覆盖。
            }
        }
        return defaultSettings(schoolId);
    }

    private ObjectNode defaultSettings(long schoolId) {
        List<String> names = jdbc.queryForList("SELECT school_name FROM mpe_school WHERE id = :id",
                Map.of("id", schoolId), String.class);
        String schoolName = names.isEmpty() ? "学校" : names.get(0);
        LocalDate today = LocalDate.now(clock.withZone(ZONE));
        int startYear = today.getMonthValue() >= 8 ? today.getYear() : today.getYear() - 1;
        String first = startYear + "-" + (startYear + 1) + " 第一学期";
        String second = startYear + "-" + (startYear + 1) + " 第二学期";
        ObjectNode root = objectMapper.createObjectNode();
        root.set("tabs", objectMapper.valueToTree(TABS));
        ObjectNode school = root.putObject("school");
        school.put("name", schoolName);
        school.put("term", first);
        school.put("eyeCare", true);
        school.put("logoHint", "支持 PNG、JPG、WebP，不超过 2MB");
        school.putArray("terms").add(first).add(second);
        ArrayNode roles = root.putArray("roles");
        roles.addObject().put("role", "学生").put("menus", "学习 / 作业 / 社区").put("scope", "本人数据");
        roles.addObject().put("role", "家长").put("menus", "报告 / 沟通 / 缴费").put("scope", "绑定子女（≤3 名）");
        roles.addObject().put("role", "教师").put("menus", "备课 / 批改 / 学情").put("scope", "任教班级");
        roles.addObject().put("role", "管理员").put("menus", "配置 / 审核 / 财务").put("scope", "全校");
        root.put("roleHint", "权限分菜单、按钮、数据三级；越权即拒，变更全量留痕。");
        ArrayNode templates = root.putArray("templates");
        templates.addObject().put("title", "站内信").put("sub", "作业提醒、学情周报、审核通知 · 频次上限 8 条/日");
        templates.addObject().put("title", "短信").put("sub", "配置模板；短信通道尚未接入，不会真实发送");
        templates.addObject().put("title", "微信模板消息").put("sub", "配置模板；微信通道尚未接入，不会真实发送");
        root.put("logHint", "审计日志只追加不可改，保留 6 个月；导出与权限变更全量留痕。");
        return root;
    }

    private void persistSettings(long schoolId, long actorId, ObjectNode settings) {
        try {
            String json = objectMapper.writeValueAsString(settings);
            jdbc.update("""
                    INSERT INTO mpe_admin_setting (school_id, settings_json, updated_by_account_id)
                    VALUES (:schoolId, :json, :actorId)
                    ON DUPLICATE KEY UPDATE settings_json = VALUES(settings_json),
                        updated_by_account_id = VALUES(updated_by_account_id), updated_at = CURRENT_TIMESTAMP(6)
                    """, params().addValue("schoolId", schoolId).addValue("json", json).addValue("actorId", actorId));
        } catch (Exception e) {
            throw new IllegalStateException("settings serialize failed", e);
        }
    }

    private Map<String, Object> settingsResult(long schoolId) {
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("ok", true);
        result.put("settings", readSettings(schoolId));
        return result;
    }

    private Map<String, Object> readSettings(long schoolId) {
        ObjectNode root = loadSettings(schoolId);
        @SuppressWarnings("unchecked")
        Map<String, Object> view = objectMapper.convertValue(root, LinkedHashMap.class);
        List<Map<String, Object>> logs = new ArrayList<>();
        List<Map<String, Object>> audit = jdbc.queryForList("""
                SELECT al.occurred_at, COALESCE(a.display_name, '系统') AS actor, al.action
                FROM mpe_audit_log al LEFT JOIN mpe_account a ON a.id = al.actor_account_id
                WHERE al.school_id = :schoolId ORDER BY al.id DESC LIMIT 20
                """, Map.of("schoolId", schoolId));
        for (Map<String, Object> row : audit) {
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("time", formatTime(toInstant(row.get("occurred_at"))));
            item.put("actor", String.valueOf(row.get("actor")));
            item.put("action", String.valueOf(row.get("action")));
            logs.add(item);
        }
        view.put("logs", logs);
        return view;
    }

    // ------------------------------------------------------------------ helpers
    private long requireAdmin(AuthPrincipal principal) {
        if (principal == null || principal.schoolId() == null
                || !"ADMIN".equalsIgnoreCase(principal.activeRole())) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "仅本校管理员可以使用该管理接口");
        }
        return principal.schoolId();
    }

    private Instant now() {
        return Instant.now(clock);
    }

    private MapSqlParameterSource params() {
        return new MapSqlParameterSource();
    }

    private long count(String sql, Map<String, Object> values) {
        Long value = jdbc.queryForObject(sql, new MapSqlParameterSource(values), Long.class);
        return value == null ? 0 : value;
    }

    private List<String> distinctStrings(String sql, long schoolId) {
        return jdbc.queryForList(sql, Map.of("schoolId", schoolId), String.class);
    }

    private Long childLong(String sql, String alias, Object value) {
        List<Map<String, Object>> rows = jdbc.queryForList(sql, Map.of(alias, value));
        if (rows.isEmpty()) return null;
        Object raw = rows.get(0).values().iterator().next();
        return raw == null ? null : ((Number) raw).longValue();
    }

    private Long findClassByName(long schoolId, String name) {
        List<Long> ids = jdbc.queryForList("""
                SELECT id FROM mpe_class WHERE school_id = :schoolId AND class_name = :name ORDER BY id LIMIT 1
                """, Map.of("schoolId", schoolId, "name", name), Long.class);
        return ids.isEmpty() ? null : ids.get(0);
    }

    private Map<String, Object> stat(String label, String value, String unit, String icon,
                                     String trend, String trendText) {
        Map<String, Object> item = new LinkedHashMap<>();
        item.put("label", label);
        item.put("value", value);
        if (unit != null) item.put("unit", unit);
        item.put("icon", icon);
        if (trend != null) item.put("trend", trend);
        if (trendText != null) item.put("trendText", trendText);
        return item;
    }

    private Map<String, Object> todo(String title, String count, String tone, String icon, String route) {
        Map<String, Object> item = new LinkedHashMap<>();
        item.put("title", title);
        item.put("count", count);
        item.put("tone", tone);
        item.put("icon", icon);
        item.put("action", "去处理");
        item.put("route", route);
        return item;
    }

    private Map<String, Object> point(String label, long value) {
        return Map.of("label", label, "value", value);
    }

    private String roleLabel(String role) {
        return switch (role) {
            case "ADMIN" -> "管理员";
            case "TEACHER" -> "教师";
            case "PARENT" -> "家长";
            default -> "学生";
        };
    }

    private String roleTone(String role) {
        return switch (role) {
            case "ADMIN" -> "outline";
            case "TEACHER" -> "info";
            case "PARENT" -> "warn";
            default -> "ok";
        };
    }

    private Map<String, Object> classStatus(String text) {
        String tone = switch (text) {
            case "考勤偏低" -> "warn";
            case "待配班主任" -> "bad";
            default -> "ok";
        };
        return Map.of("text", text, "tone", tone);
    }

    private String courseStatus(String status) {
        return switch (status) {
            case "PUBLISHED" -> "on";
            case "PENDING_REVIEW" -> "review";
            default -> "off";
        };
    }

    private String gradeLabel(String code) {
        if (code == null) return "未分年级";
        return switch (code.toUpperCase(Locale.ROOT)) {
            case "G1", "P1" -> "一年级";
            case "G2", "P2" -> "二年级";
            case "G3", "P3" -> "三年级";
            case "G4", "P4" -> "四年级";
            case "G5", "P5" -> "五年级";
            case "G6", "P6" -> "六年级";
            case "G7" -> "七年级";
            case "G8" -> "八年级";
            case "G9" -> "九年级";
            case "JUNIOR" -> "初中";
            case "PRIMARY" -> "小学";
            default -> code;
        };
    }

    private String gradeCode(String label) {
        return switch (label) {
            case "一年级", "小学一年级" -> "G1";
            case "二年级", "小学二年级" -> "G2";
            case "三年级", "小学三年级" -> "G3";
            case "四年级", "小学四年级" -> "G4";
            case "五年级", "小学五年级" -> "G5";
            case "六年级", "小学六年级" -> "G6";
            case "七年级", "初一" -> "G7";
            case "八年级", "初二" -> "G8";
            case "九年级", "初三" -> "G9";
            case "小学" -> "PRIMARY";
            case "初中" -> "JUNIOR";
            default -> throw new BusinessException(ErrorCode.VALIDATION, "不支持的年级");
        };
    }

    private String stageLabel(String gradeCode) {
        String code = gradeCode == null ? "" : gradeCode.toUpperCase(Locale.ROOT);
        return code.startsWith("P") || code.equals("PRIMARY") || code.equals("G1") || code.equals("G2")
                || code.equals("G3") || code.equals("G4") || code.equals("G5") || code.equals("G6")
                ? "小学" : "初中";
    }

    private String formatCount(long value) {
        return value >= 10000 ? String.format(Locale.ROOT, "%.1f万", value / 10000.0) : String.valueOf(value);
    }

    private String formatPeople(long value) {
        return value == 0 ? "0人" : formatCount(value) + "人";
    }

    private String formatTime(Instant instant) {
        if (instant == null) return "—";
        return DateTimeFormatter.ofPattern("MM-dd HH:mm").withZone(ZONE).format(instant);
    }

    private Instant toInstant(Object value) {
        if (value == null) return null;
        if (value instanceof Instant i) return i;
        if (value instanceof Timestamp t) return t.toInstant();
        if (value instanceof LocalDateTime dt) return dt.atZone(ZONE).toInstant();
        if (value instanceof java.util.Date d) return d.toInstant();
        return null;
    }

    private static long num(Object value) {
        if (value instanceof Number n) return n.longValue();
        return 0L;
    }

    private static int toInt(Object value, int fallback) {
        if (value instanceof Number n) return n.intValue();
        try {
            return value == null ? fallback : Integer.parseInt(String.valueOf(value));
        } catch (NumberFormatException e) {
            return fallback;
        }
    }

    private static String text(Map<String, Object> body, String key, String fallback) {
        Object v = body.get(key);
        return v == null || String.valueOf(v).isBlank() ? fallback : String.valueOf(v).trim();
    }

    private static String optionalText(Map<String, Object> body, String key) {
        Object v = body.get(key);
        return v == null || String.valueOf(v).isBlank() ? null : String.valueOf(v).trim();
    }

    private static String required(Map<String, Object> body, String key, String message) {
        String v = optionalText(body, key);
        if (v == null) throw new BusinessException(ErrorCode.VALIDATION, message);
        return v;
    }

    private static long requiredLong(Map<String, Object> body, String key, String message) {
        Object v = body.get(key);
        try {
            if (v instanceof Number n) return n.longValue();
            return Long.parseLong(String.valueOf(v));
        } catch (Exception e) {
            throw new BusinessException(ErrorCode.VALIDATION, message);
        }
    }

    private static long requireLongText(String value, String message) {
        try {
            return Long.parseLong(value);
        } catch (Exception e) {
            throw new BusinessException(ErrorCode.VALIDATION, message);
        }
    }

    private record CreatedAccount(long accountId, String loginName, String initialPassword) {
    }
}
