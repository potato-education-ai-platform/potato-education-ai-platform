package com.mpe.platform.bff.application;

import com.mpe.platform.identity.security.AuthPrincipal;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * 真实模式下前端会话缺少教师班级/家长孩子的 hydrate 来源。
 * 返回仅属于当前登录主体本人的最小上下文，不返回其他账号信息。
 */
@Service
public class UserContextService {
    private final NamedParameterJdbcTemplate jdbc;
    private final Clock clock;

    public UserContextService(NamedParameterJdbcTemplate jdbc, Clock clock) {
        this.jdbc = jdbc;
        this.clock = clock;
    }

    public Map<String, Object> context(AuthPrincipal principal) {
        String role = principal.activeRole().toLowerCase(Locale.ROOT);
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("role", role);
        result.put("name", principal.displayName());
        if ("teacher".equals(role)) {
            result.put("teacher", teacherContext(principal.accountId(), principal.schoolId()));
        } else if ("parent".equals(role)) {
            result.put("parent", parentContext(principal.accountId()));
        } else if ("student".equals(role)) {
            result.put("student", studentContext(principal.accountId(), principal.schoolId()));
        }
        return result;
    }

    private Map<String, Object> teacherContext(long accountId, Long schoolId) {
        Instant now = Instant.now(clock);
        List<Map<String, Object>> rows = jdbc.queryForList("""
                SELECT c.id, c.class_name, c.grade_code,
                       MAX(CASE WHEN ta.assignment_type = 'HEAD_TEACHER' THEN 1 ELSE 0 END) AS is_head,
                       GROUP_CONCAT(DISTINCT ta.subject_code ORDER BY ta.subject_code) AS subject_codes
                FROM mpe_teacher t
                JOIN mpe_teacher_assignment ta ON ta.teacher_id = t.id
                    AND ta.active_from <= :now AND (ta.active_to IS NULL OR ta.active_to > :now)
                JOIN mpe_class c ON c.id = ta.class_id
                WHERE t.account_id = :accountId AND c.school_id = t.school_id
                  AND t.school_id = :schoolId
                GROUP BY c.id, c.class_name, c.grade_code ORDER BY c.id
                """, Map.of("accountId", accountId, "now", Timestamp.from(now), "schoolId", schoolId == null ? -1 : schoolId));
        List<Map<String, Object>> classes = new ArrayList<>();
        String defaultId = "";
        for (Map<String, Object> row : rows) {
            boolean head = ((Number) row.get("is_head")).intValue() == 1;
            String label = String.valueOf(row.get("class_name")) + (head ? "（班主任）" : "");
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("id", String.valueOf(row.get("id")));
            item.put("name", String.valueOf(row.get("class_name")));
            item.put("label", label);
            item.put("gradeCode", String.valueOf(row.get("grade_code")));
            item.put("isHead", head);
            item.put("subjectCodes", row.get("subject_codes") == null ? "" : String.valueOf(row.get("subject_codes")));
            classes.add(item);
            if (defaultId.isEmpty()) defaultId = String.valueOf(row.get("id"));
        }
        Map<String, Object> teacher = new LinkedHashMap<>();
        teacher.put("classes", classes);
        teacher.put("defaultClassId", defaultId);
        return teacher;
    }

    private Map<String, Object> parentContext(long accountId) {
        Instant now = Instant.now(clock);
        List<Map<String, Object>> rows = jdbc.queryForList("""
                SELECT s.id AS student_id, a.display_name AS name, a.id AS student_account_id,
                       s.student_no, sch.school_name, c.class_name
                FROM mpe_guardian g
                JOIN mpe_guardian_student_binding b ON b.guardian_id = g.id
                    AND b.status = 'ACTIVE' AND (b.revoked_at IS NULL OR b.revoked_at > :now)
                JOIN mpe_student s ON s.id = b.student_id
                JOIN mpe_account a ON a.id = s.account_id AND a.status = 'ACTIVE'
                JOIN mpe_school sch ON sch.id = s.school_id
                LEFT JOIN mpe_class_student cs ON cs.student_id = s.id AND cs.left_at IS NULL
                LEFT JOIN mpe_class c ON c.id = cs.class_id
                WHERE g.account_id = :accountId ORDER BY s.id
                """, Map.of("accountId", accountId, "now", Timestamp.from(now)));
        List<Map<String, Object>> children = new ArrayList<>();
        String defaultId = "";
        for (Map<String, Object> row : rows) {
            String id = String.valueOf(row.get("student_id"));
            String name = String.valueOf(row.get("name"));
            Map<String, Object> child = new LinkedHashMap<>();
            child.put("id", id);
            child.put("name", name);
            child.put("klass", row.get("class_name") == null ? "" : String.valueOf(row.get("class_name")));
            child.put("studentNo", String.valueOf(row.get("student_no")));
            child.put("school", String.valueOf(row.get("school_name")));
            child.put("avatar", name.isEmpty() ? "学" : name.substring(0, 1));
            children.add(child);
            if (defaultId.isEmpty()) defaultId = id;
        }
        Map<String, Object> parent = new LinkedHashMap<>();
        parent.put("children", children);
        parent.put("defaultChildId", defaultId);
        return parent;
    }

    private Map<String, Object> studentContext(long accountId, Long schoolId) {
        List<Map<String, Object>> rows = jdbc.queryForList("""
                SELECT s.id AS student_id, s.student_no, c.id AS class_id, c.class_name
                FROM mpe_student s
                LEFT JOIN mpe_class_student cs ON cs.student_id = s.id AND cs.left_at IS NULL
                LEFT JOIN mpe_class c ON c.id = cs.class_id
                WHERE s.account_id = :accountId AND s.school_id = :schoolId ORDER BY c.id LIMIT 1
                """, Map.of("accountId", accountId, "schoolId", schoolId == null ? -1 : schoolId));
        Map<String, Object> student = new LinkedHashMap<>();
        student.put("studentId", "");
        student.put("classId", "");
        student.put("className", "");
        student.put("studentNo", "");
        if (!rows.isEmpty()) {
            Map<String, Object> row = rows.get(0);
            student.put("studentId", String.valueOf(row.get("student_id")));
            student.put("classId", row.get("class_id") == null ? "" : String.valueOf(row.get("class_id")));
            student.put("className", row.get("class_name") == null ? "" : String.valueOf(row.get("class_name")));
            student.put("studentNo", String.valueOf(row.get("student_no")));
        }
        return student;
    }
}
