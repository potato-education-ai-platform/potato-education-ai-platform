package com.mpe.platform.bff.application;

import com.mpe.platform.common.error.BusinessException;
import com.mpe.platform.common.error.ErrorCode;
import com.mpe.platform.assessment.api.dto.AssessmentDtos.StudentHomeworkView;
import com.mpe.platform.assessment.api.dto.AssessmentDtos.SubmissionAnswerRequest;
import com.mpe.platform.assessment.api.dto.AssessmentDtos.SubmissionView;
import com.mpe.platform.assessment.api.dto.AssessmentDtos.SubmitHomeworkRequest;
import com.mpe.platform.assessment.api.dto.AssessmentDtos.SubmitResult;
import com.mpe.platform.assessment.api.dto.AssessmentDtos.WithdrawHomeworkRequest;
import com.mpe.platform.assessment.api.dto.AssessmentDtos.WithdrawResult;
import com.mpe.platform.assessment.application.AssessmentCommandService;
import com.mpe.platform.assessment.application.AssessmentQueryService;
import com.mpe.platform.compliance.application.AuditService;
import com.mpe.platform.curriculum.api.dto.CurriculumDtos.CourseDetailView;
import com.mpe.platform.curriculum.application.CurriculumQueryService;
import com.mpe.platform.governance.infrastructure.GovernanceRepository;
import com.mpe.platform.identity.security.AuthPrincipal;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.sql.Timestamp;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/** 学生端 BFF 核心：个人资料/偏好/目标、课程列表详情、课堂与笔记。无来源内容保持空态。 */
@Service
public class StudentBffService {
    private static final ZoneId ZONE = ZoneId.of("Asia/Shanghai");
    private static final Map<String, String> SUBJECTS = Map.ofEntries(
            Map.entry("MATH", "数学"), Map.entry("CHINESE", "语文"), Map.entry("ENGLISH", "英语"),
            Map.entry("SCIENCE", "科学"), Map.entry("HISTORY", "历史"), Map.entry("CODING", "编程"),
            Map.entry("ART", "艺术"), Map.entry("GEOGRAPHY", "地理"), Map.entry("GEO", "地理"));

    private final NamedParameterJdbcTemplate jdbc;
    private final AuditService auditService;
    private final CurriculumQueryService curriculumQuery;
    private final AssessmentCommandService assessmentCommandService;
    private final AssessmentQueryService assessmentQueryService;
    private final GovernanceRepository governanceRepository;
    private final Clock clock;

    public StudentBffService(NamedParameterJdbcTemplate jdbc, AuditService auditService,
                             CurriculumQueryService curriculumQuery,
                             AssessmentCommandService assessmentCommandService,
                             AssessmentQueryService assessmentQueryService,
                             GovernanceRepository governanceRepository, Clock clock) {
        this.jdbc = jdbc;
        this.auditService = auditService;
        this.curriculumQuery = curriculumQuery;
        this.assessmentCommandService = assessmentCommandService;
        this.assessmentQueryService = assessmentQueryService;
        this.governanceRepository = governanceRepository;
        this.clock = clock;
    }

    // ------------------------------------------------------------------ profile
    public Map<String, Object> profile(AuthPrincipal principal) {
        StudentScope scope = studentScope(principal);
        List<Map<String, Object>> rows = jdbc.queryForList("""
                SELECT a.display_name, s.student_no, c.class_name,
                       (SELECT GROUP_CONCAT(DISTINCT ga.display_name ORDER BY ga.display_name SEPARATOR '、')
                        FROM mpe_guardian_student_binding b JOIN mpe_guardian g ON g.id = b.guardian_id
                        JOIN mpe_account ga ON ga.id = g.account_id
                        WHERE b.student_id = s.id AND b.status = 'ACTIVE'
                          AND (b.revoked_at IS NULL OR b.revoked_at > :now)) AS parents
                FROM mpe_student s JOIN mpe_account a ON a.id = s.account_id
                LEFT JOIN mpe_class_student cs ON cs.student_id = s.id AND cs.left_at IS NULL
                LEFT JOIN mpe_class c ON c.id = cs.class_id
                WHERE s.id = :studentId ORDER BY c.id LIMIT 1
                """, params().addValue("studentId", scope.studentId()).addValue("now", Timestamp.from(now())));
        Map<String, Object> row = rows.isEmpty() ? Map.of() : rows.get(0);
        String name = String.valueOf(row.getOrDefault("display_name", principal.displayName()));
        String klass = row.get("class_name") == null ? "未分班" : String.valueOf(row.get("class_name"));
        String parents = row.get("parents") == null ? "" : String.valueOf(row.get("parents"));
        Map<String, Object> prefs = loadPrefs(principal.accountId());
        boolean unbound = parents.isBlank();
        int minutes = ((Number) prefs.get("goalMinutes")).intValue();
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("tabs", List.of(option("basic", "基本信息"), option("fav", "我的收藏"),
                option("pref", "学习偏好"), option("security", "账号与安全")));
        Map<String, Object> basic = new LinkedHashMap<>();
        basic.put("name", name);
        basic.put("klass", klass);
        basic.put("parent", unbound ? "未绑定家长" : parents);
        basic.put("studentNo", String.valueOf(row.getOrDefault("student_no", "")));
        result.put("basic", basic);
        result.put("classes", List.of(klass));
        result.put("prefs", Map.of("eyeCare", prefs.get("eyeCare"), "notify", prefs.get("notify"),
                "remindTime", prefs.get("remindTime"), "difficulty", prefs.get("difficulty")));
        result.put("security", Map.of("phone", "未绑定手机号"));
        result.put("achievements", List.of());
        Map<String, Object> goal = new LinkedHashMap<>();
        goal.put("value", 0);
        goal.put("label", "本周目标完成度");
        goal.put("target", "每天 " + minutes + " 分钟");
        result.put("goal", goal);
        result.put("goalSettings", Map.of("minutes", minutes, "weekMinutes", minutes * 5));
        result.put("unbound", unbound);
        result.put("editable", Map.of("name", name, "klass", klass));
        return result;
    }

    @Transactional
    public Map<String, Object> updateProfile(AuthPrincipal principal, Map<String, Object> body) {
        StudentScope scope = studentScope(principal);
        List<String> changedFields = new ArrayList<>();
        if (body.containsKey("name")) {
            String name = body.get("name") == null ? "" : String.valueOf(body.get("name")).trim();
            if (name.isEmpty() || name.length() > 20) throw new BusinessException(ErrorCode.VALIDATION, "姓名需为1到20个字");
            jdbc.update("UPDATE mpe_account SET display_name = :name WHERE id = :accountId",
                    params().addValue("name", name).addValue("accountId", principal.accountId()));
            changedFields.add("name");
        }
        if (body.containsKey("klass") && body.get("klass") != null && !String.valueOf(body.get("klass")).isBlank()) {
            String currentClass = currentClassName(scope);
            String requested = String.valueOf(body.get("klass")).trim();
            if (currentClass != null && !requested.equals(currentClass)) {
                throw new BusinessException(ErrorCode.FORBIDDEN, "班级调整需由学校管理员操作，学生不能自行更改");
            }
        }
        if (body.containsKey("phone") && body.get("phone") != null && !String.valueOf(body.get("phone")).isBlank()) {
            throw new BusinessException(ErrorCode.BUSINESS_RULE, "手机号修改尚未接入短信/学校身份验证，未保存任何号码");
        }
        Map<String, Object> prefs = loadPrefs(principal.accountId());
        if (body.containsKey("eyeCare")) {
            prefs.put("eyeCare", requiredBoolean(body.get("eyeCare"), "eyeCare"));
            changedFields.add("eyeCare");
        }
        if (body.containsKey("notify")) {
            prefs.put("notify", requiredBoolean(body.get("notify"), "notify"));
            changedFields.add("notify");
        }
        if (body.containsKey("remindTime")) {
            String time = String.valueOf(body.get("remindTime") == null ? "" : body.get("remindTime")).trim();
            if (!time.matches("([01]\\d|2[0-3]):[0-5]\\d")) throw new BusinessException(ErrorCode.VALIDATION, "提醒时间格式应为 HH:mm");
            prefs.put("remindTime", time);
            changedFields.add("remindTime");
        }
        if (body.containsKey("difficulty")) {
            String difficulty = String.valueOf(body.get("difficulty") == null ? "" : body.get("difficulty")).trim();
            if (difficulty.isEmpty() || difficulty.length() > 16) throw new BusinessException(ErrorCode.VALIDATION, "难度设置不正确");
            prefs.put("difficulty", difficulty);
            changedFields.add("difficulty");
        }
        if (body.containsKey("goalMinutes")) {
            int minutes = toInt(body.get("goalMinutes"), -1);
            if (minutes < 10 || minutes > 120) throw new BusinessException(ErrorCode.VALIDATION, "每日学习目标需在10到120分钟之间");
            prefs.put("goalMinutes", minutes);
            changedFields.add("goalMinutes");
        }
        upsertPrefs(principal.accountId(), prefs);
        if (!changedFields.isEmpty()) {
            auditService.record(scope.schoolId(), principal.accountId(), "STUDENT_PROFILE_UPDATED", "STUDENT",
                    String.valueOf(scope.studentId()), Map.of("fields", String.join(",", changedFields)));
        }
        return Map.of("ok", true, "profile", profile(principal));
    }

    @Transactional
    public Map<String, Object> unbindGuardian(AuthPrincipal principal) {
        StudentScope scope = studentScope(principal);
        int count = jdbc.update("""
                UPDATE mpe_guardian_student_binding SET status = 'REVOKED', revoked_at = :now
                WHERE student_id = :studentId AND status = 'ACTIVE' AND (revoked_at IS NULL OR revoked_at > :now)
                """, params().addValue("now", Timestamp.from(now())).addValue("studentId", scope.studentId()));
        auditService.record(scope.schoolId(), principal.accountId(), "STUDENT_GUARDIAN_UNBOUND", "STUDENT",
                String.valueOf(scope.studentId()), Map.of("revokedBindings", count));
        return Map.of("ok", true, "profile", profile(principal));
    }

    // ------------------------------------------------------------------ home/courses
    public Map<String, Object> home(AuthPrincipal principal) {
        StudentScope scope = studentScope(principal);
        List<Map<String, Object>> courses = courseRows(scope);
        Map<String, Object> todayCourse = null;
        for (Map<String, Object> course : courses) {
            if (Boolean.TRUE.equals(course.get("enrolled")) && ((Number) course.get("progress")).intValue() < 100) {
                todayCourse = new LinkedHashMap<>();
                todayCourse.put("subject", course.get("subject"));
                todayCourse.put("title", course.get("title"));
                todayCourse.put("estimate", "约 15 分钟");
                todayCourse.put("last", "上次学习进度 " + course.get("progress") + "%");
                todayCourse.put("cover", course.get("cover"));
                todayCourse.put("progress", course.get("progress"));
                todayCourse.put("total", course.get("lessons"));
                todayCourse.put("actionLabel", "继续学习");
                todayCourse.put("actionRoute", "/student/courses");
                break;
            }
        }
        long enrolled = courses.stream().filter(c -> Boolean.TRUE.equals(c.get("enrolled"))).count();
        long completedLessons = 0;
        if (!courses.isEmpty()) {
            completedLessons = count("""
                    SELECT COUNT(*) FROM mpe_lesson_progress lp JOIN mpe_course_enrollment e ON e.id = lp.enrollment_id
                    WHERE e.student_id = :studentId AND lp.status = 'COMPLETED'
                    """, params().addValue("studentId", scope.studentId()));
        }
        List<Map<String, Object>> metrics = List.of(
                metric("已选课程", String.valueOf(enrolled), "门", "book-open"),
                metric("已完成课时", String.valueOf(completedLessons), "节", "check-circle"),
                metric("本周学习", "0", "分钟", "clock"),
                metric("连续学习", "0", "天", "flame"));
        Map<String, Object> insight = new LinkedHashMap<>();
        insight.put("value", 0);
        insight.put("label", "本周目标完成度");
        insight.put("trend", "—");
        insight.put("text", "完成课程学习与作业后，这里会显示真实学习趋势。");
        Map<String, Object> assistant = new LinkedHashMap<>();
        assistant.put("text", "有不会的题？AI 学伴支持答疑、思路引导与拍照解题。");
        assistant.put("actionLabel", "去问 AI 学伴");
        assistant.put("actionRoute", "/student/ai");
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("todayCourse", todayCourse);
        result.put("metrics", metrics);
        result.put("schedule", List.of());
        result.put("tasks", List.of());
        result.put("insight", insight);
        result.put("weekBars", List.of());
        result.put("weekAvg", "0%");
        result.put("classFeed", List.of());
        result.put("aiAssistant", assistant);
        return result;
    }

    public Map<String, Object> courses(AuthPrincipal principal) {
        StudentScope scope = studentScope(principal);
        List<Map<String, Object>> list = courseRows(scope);
        long enrolled = list.stream().filter(c -> Boolean.TRUE.equals(c.get("enrolled"))).count();
        long completed = list.stream().filter(c -> ((Number) c.get("progress")).intValue() == 100).count();
        long totalLessons = count("""
                SELECT COUNT(*) FROM mpe_lesson l JOIN mpe_course c ON c.id = l.course_id
                WHERE c.school_id = :schoolId AND c.status = 'PUBLISHED'
                """, params().addValue("schoolId", scope.schoolId()));
        java.util.LinkedHashSet<String> subjects = new java.util.LinkedHashSet<>();
        for (Map<String, Object> c : list) subjects.add(String.valueOf(c.get("subject")));
        List<Map<String, Object>> subjectOptions = new ArrayList<>();
        subjectOptions.add(option("all", "全部"));
        int index = 0;
        for (String subject : subjects) subjectOptions.add(option(String.valueOf((char) ('a' + index++)), subject));
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("heroMetrics", List.of(
                metric("已选课程", String.valueOf(enrolled), "门", "book-open"),
                metric("已完成课程", String.valueOf(completed), "门", "check-circle"),
                metric("全部课时", String.valueOf(totalLessons), "节", "list-checks")));
        result.put("subjects", subjectOptions);
        result.put("sorts", List.of(option("recommend", "推荐排序"), option("progress", "学习进度")));
        result.put("list", list);
        return result;
    }

    public Map<String, Object> courseDetail(AuthPrincipal principal, String rawId) {
        studentScope(principal);
        long id;
        try { id = Long.parseLong(rawId); }
        catch (Exception e) { return Map.of("empty", true, "reason", "missing-course"); }
        CourseDetailView detail;
        try {
            detail = curriculumQuery.studentCourse(principal, id);
        } catch (BusinessException e) {
            return Map.of("empty", true, "reason", "course-not-found");
        }
        var course = detail.course();
        Map<Long, String> progress = new LinkedHashMap<>();
        if (detail.lessonProgress() != null) {
            detail.lessonProgress().forEach(p -> progress.put(p.lessonId(), p.status()));
        }
        List<Map<String, Object>> lessonItems = new ArrayList<>();
        boolean enrolled = Boolean.TRUE.equals(detail.enrolled());
        boolean firstIncomplete = enrolled;
        for (var lesson : detail.lessons()) {
            String state;
            if (!enrolled) state = "locked";
            else if ("COMPLETED".equals(progress.get(lesson.id()))) state = "done";
            else if (firstIncomplete) { state = "playing"; firstIncomplete = false; }
            else state = "locked";
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("title", lesson.title());
            item.put("duration", lesson.durationSeconds() + " 秒");
            item.put("state", state);
            lessonItems.add(item);
        }
        Map<String, Object> chapter = new LinkedHashMap<>();
        chapter.put("title", "课程章节");
        chapter.put("meta", "共 " + lessonItems.size() + " 课时");
        chapter.put("tone", "ok");
        chapter.put("open", true);
        chapter.put("lessons", lessonItems);
        String teacher = course.teacherName() == null ? "授课教师" : course.teacherName();
        Map<String, Object> teacherMap = new LinkedHashMap<>();
        teacherMap.put("name", teacher);
        teacherMap.put("title", "授课教师");
        teacherMap.put("desc", "");
        teacherMap.put("avatar", teacher.isEmpty() ? "师" : teacher.substring(0, 1));
        int progressPercent = detail.progressPercent() == null ? 0 : detail.progressPercent();
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("id", String.valueOf(course.id()));
        result.put("status", enrolled ? "已选课" : "未选课");
        result.put("category", subjectLabel(course.subjectCode()));
        result.put("grade", course.gradeCode());
        result.put("title", course.title());
        result.put("desc", course.description() == null ? "" : course.description());
        result.put("metrics", List.of(
                metric("课时", String.valueOf(course.lessonCount()), "节", "list-checks"),
                metric("总时长", String.valueOf(course.totalDurationSeconds() / 60), "分钟", "clock"),
                metric("学习进度", String.valueOf(progressPercent), "%", "chart")));
        result.put("chapters", List.of(chapter));
        result.put("highlights", List.of());
        result.put("teacher", teacherMap);
        result.put("files", List.of());
        result.put("reviews", List.of());
        return result;
    }

    private List<Map<String, Object>> courseRows(StudentScope scope) {
        List<Map<String, Object>> rows = jdbc.queryForList("""
                SELECT c.id, c.title, c.description, c.subject_code, c.grade_code,
                       a.display_name AS teacher_name,
                       (SELECT COUNT(*) FROM mpe_lesson l WHERE l.course_id = c.id) AS lessons,
                       (SELECT COUNT(*) FROM mpe_course_enrollment e WHERE e.course_id = c.id) AS learners,
                       (SELECT COUNT(*) FROM mpe_course_enrollment e2 WHERE e2.course_id = c.id
                          AND e2.student_id = :studentId) AS enrolled,
                       (SELECT COUNT(*) FROM mpe_lesson_progress lp JOIN mpe_course_enrollment e3 ON e3.id = lp.enrollment_id
                          WHERE e3.course_id = c.id AND e3.student_id = :studentId AND lp.status = 'COMPLETED') AS completed
                FROM mpe_course c JOIN mpe_account a ON a.id = c.created_by_account_id
                WHERE c.school_id = :schoolId AND c.status = 'PUBLISHED' ORDER BY c.id
                """, params().addValue("schoolId", scope.schoolId()).addValue("studentId", scope.studentId()));
        List<Map<String, Object>> out = new ArrayList<>();
        for (Map<String, Object> row : rows) {
            long lessons = num(row.get("lessons"));
            long completed = num(row.get("completed"));
            int progress = lessons == 0 ? 0 : (int) Math.min(100, Math.round(completed * 100.0 / lessons));
            boolean enrolled = num(row.get("enrolled")) > 0;
            String subject = subjectLabel(String.valueOf(row.get("subject_code")));
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("id", String.valueOf(row.get("id")));
            item.put("title", String.valueOf(row.get("title")));
            item.put("subject", subject);
            item.put("subjectKey", String.valueOf(row.get("subject_code")).toLowerCase(Locale.ROOT));
            item.put("cover", subjectKey(String.valueOf(row.get("subject_code"))));
            item.put("lessons", lessons);
            item.put("progress", progress);
            item.put("learners", formatCount(num(row.get("learners"))) + "人");
            item.put("action", enrolled ? "继续学习" : "查看课程");
            item.put("enrolled", enrolled);
            out.add(item);
        }
        return out;
    }

    // ------------------------------------------------------------------ classroom
    public Map<String, Object> classroom(AuthPrincipal principal) {
        StudentScope scope = studentScope(principal);
        List<Map<String, Object>> lessons = jdbc.queryForList("""
                SELECT l.id, l.lesson_no, l.title, l.content_text, l.duration_seconds, c.id AS course_id, c.title AS course_title
                FROM mpe_course_enrollment e JOIN mpe_course c ON c.id = e.course_id
                JOIN mpe_lesson l ON l.course_id = c.id
                WHERE e.student_id = :studentId AND e.status = 'ACTIVE' AND c.status = 'PUBLISHED'
                ORDER BY e.enrolled_at DESC, e.id DESC, l.lesson_no LIMIT 1
                """, params().addValue("studentId", scope.studentId()));
        Map<String, Object> result = classroomShell();
        if (lessons.isEmpty()) return result;
        Map<String, Object> lesson = lessons.get(0);
        long lessonId = num(lesson.get("id"));
        String note = "";
        Instant noteUpdated = null;
        List<Map<String, Object>> notes = jdbc.queryForList("""
                SELECT note, updated_at FROM mpe_student_lesson_note WHERE student_id = :studentId AND lesson_id = :lessonId
                """, params().addValue("studentId", scope.studentId()).addValue("lessonId", lessonId));
        if (!notes.isEmpty()) {
            note = String.valueOf(notes.get(0).get("note"));
            noteUpdated = toInstant(notes.get(0).get("updated_at"));
        }
        result.put("courseTitle", String.valueOf(lesson.get("course_title")));
        result.put("courseId", String.valueOf(lesson.get("course_id")));
        result.put("lessonId", String.valueOf(lessonId));
        result.put("lessonNo", num(lesson.get("lesson_no")));
        result.put("lessonTitle", String.valueOf(lesson.get("title")));
        result.put("duration", durationText(num(lesson.get("duration_seconds"))));
        Map<String, Object> summary = new LinkedHashMap<>();
        summary.put("no", 1);
        summary.put("title", "课堂要点");
        summary.put("text", lesson.get("content_text") == null ? "" : String.valueOf(lesson.get("content_text")));
        summary.put("points", List.of());
        result.put("summary", List.of(summary));
        result.put("note", note);
        result.put("noteUpdatedAt", noteUpdated == null ? "" : noteUpdated.toString());
        return result;
    }

    @Transactional
    public Map<String, Object> saveNote(AuthPrincipal principal, Map<String, Object> body) {
        StudentScope scope = studentScope(principal);
        String courseTitle = body.get("courseTitle") == null ? "" : String.valueOf(body.get("courseTitle")).trim();
        int lessonNo = toInt(body.get("lessonNo"), -1);
        String text = body.get("text") == null ? "" : String.valueOf(body.get("text"));
        if (text.length() > 20000) throw new BusinessException(ErrorCode.VALIDATION, "笔记不能超过20000字");
        String rawLessonId = body.get("lessonId") == null ? "" : String.valueOf(body.get("lessonId"));
        List<Map<String, Object>> rows;
        if (!rawLessonId.isBlank() && !"null".equals(rawLessonId)) {
            long lessonId;
            try { lessonId = Long.parseLong(rawLessonId); }
            catch (Exception e) { throw new BusinessException(ErrorCode.VALIDATION, "课时编号不正确"); }
            rows = jdbc.queryForList("""
                    SELECT l.id FROM mpe_lesson l JOIN mpe_course c ON c.id = l.course_id
                    JOIN mpe_course_enrollment e ON e.course_id = c.id
                    WHERE e.student_id = :studentId AND e.status = 'ACTIVE' AND c.status = 'PUBLISHED' AND l.id = :lessonId
                    """, params().addValue("studentId", scope.studentId()).addValue("lessonId", lessonId));
        } else {
            rows = jdbc.queryForList("""
                    SELECT l.id FROM mpe_lesson l JOIN mpe_course c ON c.id = l.course_id
                    JOIN mpe_course_enrollment e ON e.course_id = c.id
                    WHERE e.student_id = :studentId AND e.status = 'ACTIVE' AND c.status = 'PUBLISHED'
                      AND c.title = :title AND l.lesson_no = :lessonNo
                    """, params().addValue("studentId", scope.studentId()).addValue("title", courseTitle)
                    .addValue("lessonNo", lessonNo));
        }
        if (rows.isEmpty()) throw new BusinessException(ErrorCode.NOT_FOUND, "该课程/课时不在本人已选课程中");
        long lessonId = num(rows.get(0).get("id"));
        Instant now = now().truncatedTo(ChronoUnit.MICROS);
        jdbc.update("""
                INSERT INTO mpe_student_lesson_note (student_id, lesson_id, note, updated_at)
                VALUES (:studentId, :lessonId, :note, :now)
                ON DUPLICATE KEY UPDATE note = VALUES(note), updated_at = VALUES(updated_at)
                """, params().addValue("studentId", scope.studentId()).addValue("lessonId", lessonId)
                .addValue("note", text).addValue("now", Timestamp.from(now)));
        auditService.record(scope.schoolId(), principal.accountId(), "STUDENT_LESSON_NOTE_SAVED", "LESSON",
                String.valueOf(lessonId), Map.of("length", text.length()));
        return Map.of("updatedAt", now.toString());
    }

    private Map<String, Object> classroomShell() {
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("courseTitle", "");
        result.put("lessonNo", 0);
        result.put("lessonTitle", "暂无已选课程");
        result.put("duration", "00:00");
        result.put("speed", 1);
        result.put("chapters", List.of());
        result.put("summary", List.of());
        result.put("files", List.of());
        result.put("danmaku", List.of());
        result.put("replies", List.of());
        result.put("note", "");
        result.put("noteUpdatedAt", "");
        return result;
    }

    // ------------------------------------------------------------------ schedule/growth/tools/explore
    public Map<String, Object> schedule(AuthPrincipal principal) {
        StudentScope scope = studentScope(principal);
        List<Map<String, Object>> leaveRows = jdbc.queryForList("""
                SELECT id, leave_type, DATE_FORMAT(leave_date, '%Y-%m-%d') AS leave_date, reason, status
                FROM mpe_student_leave WHERE student_id = :studentId ORDER BY id DESC LIMIT 100
                """, params().addValue("studentId", scope.studentId()));
        List<Map<String, Object>> leaves = new ArrayList<>();
        for (Map<String, Object> row : leaveRows) {
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("id", String.valueOf(row.get("id")));
            item.put("type", String.valueOf(row.get("leave_type")));
            item.put("date", String.valueOf(row.get("leave_date")));
            item.put("reason", String.valueOf(row.get("reason")));
            item.put("status", leaveStatus(String.valueOf(row.get("status"))));
            leaves.add(item);
        }
        long leaveCount = count("SELECT COUNT(*) FROM mpe_student_leave WHERE student_id = :studentId",
                params().addValue("studentId", scope.studentId()));
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("stats", List.of(
                metric("本月出勤", "未接入", "天", "check-circle"),
                metric("准时到校率", "未接入", null, "clock"),
                metric("在线直播出勤", "未接入", null, "video"),
                metric("请假记录", String.valueOf(leaveCount), "次", "file-text")));
        result.put("periods", List.of());
        result.put("grid", List.of());
        result.put("attendance", List.of());
        result.put("leaveTypes", List.of("病假", "事假", "其他"));
        result.put("leaves", leaves);
        return result;
    }

    @Transactional
    public Map<String, Object> submitLeave(AuthPrincipal principal, Map<String, Object> body) {
        StudentScope scope = studentScope(principal);
        String type = body.get("type") == null ? "" : String.valueOf(body.get("type")).trim();
        if (!List.of("病假", "事假", "其他").contains(type)) {
            throw new BusinessException(ErrorCode.VALIDATION, "请假类型不正确");
        }
        String date = body.get("date") == null ? "" : String.valueOf(body.get("date")).trim();
        java.time.LocalDate leaveDate;
        try { leaveDate = java.time.LocalDate.parse(date); }
        catch (Exception e) { throw new BusinessException(ErrorCode.VALIDATION, "请假日期格式应为 YYYY-MM-DD"); }
        java.time.LocalDate today = java.time.LocalDate.now(clock.withZone(ZONE));
        if (leaveDate.isBefore(today) || leaveDate.isAfter(today.plusDays(365))) {
            throw new BusinessException(ErrorCode.VALIDATION, "请假日期需为今天起365天内");
        }
        String reason = body.get("reason") == null ? "" : String.valueOf(body.get("reason")).trim();
        if (reason.isEmpty() || reason.length() > 200) throw new BusinessException(ErrorCode.VALIDATION, "请假事由需为1到200字");
        if (count("""
                SELECT COUNT(*) FROM mpe_student_leave
                WHERE student_id = :studentId AND leave_date = :leaveDate AND status = 'PENDING'
                """, params().addValue("studentId", scope.studentId())
                .addValue("leaveDate", java.sql.Date.valueOf(leaveDate))) > 0) {
            throw new BusinessException(ErrorCode.CONFLICT, "该日期已有待审批的请假申请，请勿重复提交");
        }
        long id;
        try {
            id = insertReturning("""
                    INSERT INTO mpe_student_leave (student_id, school_id, leave_type, leave_date, reason, status)
                    VALUES (:studentId, :schoolId, :type, :leaveDate, :reason, 'PENDING')
                    """, params().addValue("studentId", scope.studentId()).addValue("schoolId", scope.schoolId())
                    .addValue("type", type).addValue("leaveDate", java.sql.Date.valueOf(leaveDate)).addValue("reason", reason));
        } catch (org.springframework.dao.DuplicateKeyException e) {
            throw new BusinessException(ErrorCode.CONFLICT, "该日期已有待审批的请假申请，请勿重复提交");
        }
        auditService.record(scope.schoolId(), principal.accountId(), "STUDENT_LEAVE_SUBMITTED", "STUDENT_LEAVE",
                String.valueOf(id), Map.of("type", type));
        Map<String, Object> leave = new LinkedHashMap<>();
        leave.put("id", String.valueOf(id));
        leave.put("type", type);
        leave.put("date", date);
        leave.put("reason", reason);
        leave.put("status", "待审批");
        return Map.of("ok", true, "leave", leave);
    }

    public Map<String, Object> growth(AuthPrincipal principal) {
        StudentScope scope = studentScope(principal);
        long completed = count("""
                SELECT COUNT(*) FROM mpe_lesson_progress lp JOIN mpe_course_enrollment e ON e.id = lp.enrollment_id
                WHERE e.student_id = :studentId AND lp.status = 'COMPLETED'
                """, params().addValue("studentId", scope.studentId()));
        long enrolled = count("SELECT COUNT(*) FROM mpe_course_enrollment WHERE student_id = :studentId",
                params().addValue("studentId", scope.studentId()));
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("stats", List.of(
                metric("已完成课时", String.valueOf(completed), "节", "check-circle"),
                metric("已选课程", String.valueOf(enrolled), "门", "book-open"),
                metric("已获勋章", "0", "枚", "medal"),
                metric("本周排名", "未接入", null, "trophy")));
        result.put("radar", List.of());
        result.put("trend", List.of());
        result.put("comment", "当前暂无足够的真实学情数据生成综合评语；请完成课程与作业，或前往 AI 学伴获取个性化建议。");
        result.put("unlocked", 0);
        result.put("medals", List.of());
        result.put("milestones", List.of());
        return result;
    }

    public Map<String, Object> tools(AuthPrincipal principal) {
        studentScope(principal);
        List<Map<String, Object>> list = new ArrayList<>();
        for (String[] t : new String[][]{
                {"calc", "科学计算器", "计算表达式与常用科学函数", "calculator"},
                {"mind", "思维导图笔记", "整理知识框架（本机编辑）", "mindmap"},
                {"words", "英语单词本", "本地单词记忆练习", "book"},
                {"poem", "古诗词背诵助手", "本地背诵与自测", "book-open"},
                {"formula", "公式速查手册", "本地公式速查", "sigma"},
                {"plan", "学习计划清单", "本地任务清单", "list-checks"}}) {
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("key", t[0]); item.put("title", t[1]); item.put("desc", t[2]); item.put("icon", t[3]);
            list.add(item);
        }
        return Map.of("list", list);
    }

    public Map<String, Object> explore(AuthPrincipal principal) {
        studentScope(principal);
        Map<String, Object> banner = new LinkedHashMap<>();
        banner.put("title", "探索内容尚未接入");
        banner.put("desc", "当前没有可用的真实探索专题。");
        banner.put("detail", "探索内容需要编辑运营后台配合，当前后端没有专题数据源；未使用演示专题冒充真实内容。");
        banner.put("cover", "geo");
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("chips", List.of(option("all", "全部推荐")));
        result.put("banner", banner);
        result.put("topics", List.of());
        return result;
    }

    // ------------------------------------------------------------------ remaining student page boundaries
    public Map<String, Object> community(AuthPrincipal principal) {
        StudentScope scope = studentScope(principal);
        List<Map<String, Object>> posts = new ArrayList<>();
        java.time.format.DateTimeFormatter dtf = java.time.format.DateTimeFormatter.ofPattern("MM-dd HH:mm").withZone(ZONE);
        for (var row : governanceRepository.listPublished(scope.schoolId(), "POST", principal.accountId(), 100)) {
            String author = row.authorName() == null ? "同学" : row.authorName();
            Map<String, Object> p = new LinkedHashMap<>();
            p.put("id", String.valueOf(row.id()));
            p.put("author", author);
            p.put("avatar", author.isEmpty() ? "同" : author.substring(0, 1));
            p.put("time", row.publishedAt() == null ? "" : dtf.format(row.publishedAt()));
            p.put("cat", "campus");
            p.put("catLabel", "校园动态");
            p.put("title", row.title() == null ? "学习动态" : row.title());
            p.put("body", row.body());
            p.put("text", row.body());
            p.put("media", List.of());
            p.put("tags", List.of());
            p.put("likes", row.likeCount());
            p.put("comments", row.commentCount());
            p.put("liked", row.likedByMe());
            p.put("saved", false);
            p.put("reported", false);
            p.put("reportReason", "");
            p.put("mine", false);
            posts.add(p);
        }
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("chips", List.of(option("all", "全部动态"), option("campus", "校园动态")));
        result.put("posts", posts);
        result.put("groups", List.of());
        result.put("stars", List.of());
        result.put("reportReasons", List.of());
        result.put("saved", false);
        result.put("joined", false);
        return result;
    }

    @Transactional
    public Map<String, Object> likeCommunityPost(AuthPrincipal principal, Map<String, Object> body) {
        StudentScope scope = studentScope(principal);
        long postId;
        try { postId = Long.parseLong(String.valueOf(body.get("postId"))); }
        catch (Exception e) { throw new BusinessException(ErrorCode.VALIDATION, "帖子编号不正确"); }
        var post = governanceRepository.findContent(postId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "帖子不存在"));
        if (post.schoolId() != scope.schoolId() || !"PUBLISHED".equals(post.status()) || !"POST".equals(post.contentType())) {
            throw new BusinessException(ErrorCode.NOT_FOUND, "帖子不存在或尚未发布");
        }
        if (!(body.get("on") instanceof Boolean on)) throw new BusinessException(ErrorCode.VALIDATION, "on 需为布尔值");
        boolean before = governanceRepository.likedBy(postId, principal.accountId());
        boolean changed;
        if (on) changed = governanceRepository.insertLike(postId, principal.accountId(), now());
        else if (before) {
            governanceRepository.deleteLike(postId, principal.accountId());
            changed = true;
        } else changed = false;
        if (changed) {
            auditService.record(scope.schoolId(), principal.accountId(),
                    on ? "STUDENT_COMMUNITY_LIKED" : "STUDENT_COMMUNITY_UNLIKED", "CONTENT",
                    String.valueOf(postId), Map.of("liked", on));
        }
        return Map.of("ok", true, "liked", on, "likes", governanceRepository.countLikes(postId));
    }

    public Map<String, Object> messages(AuthPrincipal principal) {
        studentScope(principal);
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("contacts", List.of());
        result.put("notices", List.of());
        result.put("threads", Map.of());
        result.put("quickReplies", List.of());
        Map<String, Object> notice = new LinkedHashMap<>();
        notice.put("title", "消息服务尚未接入");
        notice.put("text", "当前没有真实师生会话或班级通知数据；消息发送尚未接入。");
        result.put("message", notice);
        return result;
    }

    public Map<String, Object> live(AuthPrincipal principal) {
        studentScope(principal);
        return Map.of("empty", true, "reason", "live-not-connected");
    }

    public Map<String, Object> portfolio(AuthPrincipal principal) {
        studentScope(principal);
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("chips", List.of(option("all", "全部记录"), option("honor", "荣誉获奖"),
                option("work", "优秀作品"), option("comment", "教师寄语"), option("practice", "实践活动")));
        result.put("metrics", List.of());
        result.put("records", List.of());
        result.put("term", "暂无成长档案数据");
        return result;
    }

    public Map<String, Object> unsupportedStudentAction(AuthPrincipal principal, Map<String, Object> body,
                                                        String message) {
        studentScope(principal);
        throw new BusinessException(ErrorCode.NOT_IMPLEMENTED, message);
    }

    public Map<String, Object> homework(AuthPrincipal principal) {
        studentScope(principal);
        List<Map<String, Object>> todo = new ArrayList<>();
        List<Map<String, Object>> submitted = new ArrayList<>();
        List<Map<String, Object>> graded = new ArrayList<>();
        Map<String, Object> receipts = new LinkedHashMap<>();
        Map<String, Object> results = new LinkedHashMap<>();
        Map<String, String> subjectOptions = new LinkedHashMap<>();
        subjectOptions.put("all", "全部科目");
        Instant now = now();
        DateTimeFormatter dateFormat = DateTimeFormatter.ofPattern("MM-dd HH:mm").withZone(ZONE);
        for (StudentHomeworkView hw : assessmentQueryService.studentHomeworks(principal)) {
            String id = String.valueOf(hw.id());
            String subject = subjectLabel(hw.subjectCode());
            String subjectKey = subjectKey(hw.subjectCode());
            subjectOptions.putIfAbsent(subjectKey, subject);
            String publish = hw.publishedAt() == null ? "" : dateFormat.format(hw.publishedAt());
            String deadline = hw.dueAt() == null ? "" : dateFormat.format(hw.dueAt());
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("id", id);
            item.put("title", hw.title());
            item.put("subject", subject);
            item.put("subjectKey", subjectKey);
            item.put("publish", publish);
            item.put("deadline", deadline);
            item.put("deadlineAt", hw.dueAt() == null ? "" : hw.dueAt().toString());
            long countdown = hw.dueAt() != null && hw.dueAt().isAfter(now)
                    ? java.time.Duration.between(now, hw.dueAt()).getSeconds() : 0L;
            item.put("countdown", countdown);
            item.put("urgent", countdown > 0 && countdown <= 24 * 3600L);
            List<Map<String, Object>> questionItems = new ArrayList<>();
            if (hw.questions() != null) {
                for (var question : hw.questions()) {
                    Map<String, Object> q = new LinkedHashMap<>();
                    q.put("id", String.valueOf(question.questionId()));
                    q.put("questionId", String.valueOf(question.questionId()));
                    q.put("no", question.order());
                    q.put("order", question.order());
                    q.put("type", question.questionType());
                    q.put("stem", question.stem());
                    q.put("score", question.score());
                    questionItems.add(q);
                }
            }
            item.put("questions", questionItems);
            if (hw.submissionId() == null) {
                todo.add(item);
                continue;
            }
            SubmissionView submission = assessmentQueryService.studentSubmission(principal, hw.submissionId());
            boolean isGraded = submission.finalScore() != null || "REVIEWED".equals(submission.reviewStatus());
            int answered = submission.answers() == null ? 0 : submission.answers().size();
            int totalQuestions = hw.questions() == null ? 0 : hw.questions().size();
            List<Map<String, Object>> answerItems = new ArrayList<>();
            if (submission.answers() != null) {
                for (var answer : submission.answers()) {
                    Map<String, Object> a = new LinkedHashMap<>();
                    a.put("questionId", String.valueOf(answer.questionId()));
                    a.put("order", answer.order());
                    a.put("type", answer.questionType());
                    a.put("stem", answer.stem());
                    a.put("maxScore", answer.maxScore());
                    a.put("answerText", answer.answerText() == null ? "" : answer.answerText());
                    a.put("score", answer.score());
                    a.put("correct", answer.correct());
                    a.put("teacherComment", answer.teacherComment() == null ? "" : answer.teacherComment());
                    answerItems.add(a);
                }
            }
            Map<String, Object> receipt = new LinkedHashMap<>();
            receipt.put("no", "SUB-" + submission.id());
            receipt.put("at", submission.submittedAt() == null ? "" : dateFormat.format(submission.submittedAt()));
            Map<String, Object> pages = new LinkedHashMap<>();
            pages.put("picked", answered);
            pages.put("total", totalQuestions);
            receipt.put("pages", pages);
            receipt.put("pageUnit", "题");
            receipt.put("mode", submission.attachmentKey() != null ? "附件提交" : "逐题在线作答");
            receipt.put("expect", isGraded ? "已完成批改" : "等待老师批改");
            List<Map<String, Object>> receiptFiles = new ArrayList<>();
            if (submission.attachmentKey() != null && !submission.attachmentKey().isBlank()) {
                Map<String, Object> f = new LinkedHashMap<>();
                f.put("name", submission.attachmentKey());
                f.put("size", 0);
                receiptFiles.add(f);
            }
            receipt.put("files", receiptFiles);
            receipt.put("studentNote", submission.contentText() == null ? "" : submission.contentText());
            receipt.put("answers", answerItems);
            receipt.put("graded", isGraded);
            receipt.put("withdrawable", !isGraded && hw.dueAt() != null && hw.dueAt().isAfter(now));
            receipts.put(id, receipt);
            if (!isGraded) {
                item.put("sub", "提交于 " + receipt.get("at") + " · 等待批改");
                item.put("tag", Map.of("text", "待批改", "tone", "info"));
                submitted.add(item);
                continue;
            }
            java.math.BigDecimal full = java.math.BigDecimal.ZERO;
            List<Map<String, Object>> wrong = new ArrayList<>();
            if (submission.answers() != null) {
                for (var answer : submission.answers()) {
                    full = full.add(answer.maxScore() == null ? java.math.BigDecimal.ZERO : answer.maxScore());
                    if (!Boolean.TRUE.equals(answer.correct())) {
                        Map<String, Object> w = new LinkedHashMap<>();
                        w.put("questionId", String.valueOf(answer.questionId()));
                        w.put("no", "第 " + answer.order() + " 题");
                        w.put("point", answer.questionType() == null ? "错题" : answer.questionType());
                        w.put("question", answer.stem() == null ? "" : answer.stem());
                        w.put("yourAnswer", answer.answerText() == null ? "" : answer.answerText());
                        w.put("advice", answer.teacherComment() == null || answer.teacherComment().isBlank()
                                ? "请重新订正并复习该知识点" : answer.teacherComment());
                        wrong.add(w);
                    }
                }
            }
            Map<String, Object> result = new LinkedHashMap<>();
            result.put("score", submission.finalScore());
            result.put("full", full);
            result.put("rank", "—");
            result.put("gradedAt", "—");
            result.put("answers", answerItems);
            result.put("wrong", wrong);
            results.put(id, result);
            item.put("sub", "得分 " + submission.finalScore() + " / " + full);
            item.put("tag", Map.of("text", "已批改"));
            graded.add(item);
        }
        List<Map<String, Object>> subjects = new ArrayList<>();
        for (var entry : subjectOptions.entrySet()) subjects.add(option(entry.getKey(), entry.getValue()));
        long urgentCount = todo.stream().filter(m -> Boolean.TRUE.equals(m.get("urgent"))).count();
        List<Map<String, Object>> stats = List.of(
                metric("待完成", String.valueOf(todo.size()), "份", "clipboard"),
                metric("已提交", String.valueOf(submitted.size()), "份", "send"),
                metric("已批改", String.valueOf(graded.size()), "份", "check-circle"),
                metric("即将截止", String.valueOf(urgentCount), "份", "clock"));
        Map<String, Object> flowScope = new LinkedHashMap<>();
        flowScope.put("maxAnswers", 200);
        flowScope.put("maxTextLength", 10000);
        flowScope.put("modes", List.of("逐题在线作答"));
        Map<String, Object> submitFlow = new LinkedHashMap<>();
        submitFlow.put("scope", flowScope);
        submitFlow.put("supported", true);
        submitFlow.put("result", null);
        Map<String, Object> exam = new LinkedHashMap<>();
        exam.put("tags", List.of());
        exam.put("title", "在线考试尚未接入");
        exam.put("start", "—");
        exam.put("duration", 0);
        exam.put("total", 0);
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("todo", todo);
        result.put("submitted", submitted);
        result.put("graded", graded);
        result.put("exam", exam);
        result.put("stats", stats);
        result.put("subjects", subjects);
        result.put("sorts", List.of(option("newest", "最近发布"), option("deadline", "截止时间")));
        result.put("submitFlow", submitFlow);
        result.put("receipts", receipts);
        result.put("results", results);
        result.put("submissionAvailable", true);
        result.put("message", "作业列表、回执与批改结果读取自已发布作业；请逐题填写答案，提交后在教师批改前可撤回重交。");
        return result;
    }

    /**
     * BFF 不接收仅文件名/页数元数据；只有真实逐题答案才进入 assessment 提交事务与回执。
     */
    @Transactional
    public Map<String, Object> submitHomework(AuthPrincipal principal, Map<String, Object> body) {
        studentScope(principal);
        Map<String, Object> input = body == null ? Map.of() : body;
        if (hasFileUploadPayload(input)) {
            throw new BusinessException(ErrorCode.BUSINESS_RULE,
                    "当前仅支持逐题文字作答，文件/图片上传尚未接入，未保存任何文件或提交记录");
        }
        long homeworkId = requiredPositiveLong(input.get("homeworkId"), "homeworkId");
        String contentText = optionalText(input.get("contentText"), "contentText", 10000);
        Object rawAnswers = input.get("answers");
        if (!(rawAnswers instanceof List<?> answerList) || answerList.isEmpty() || answerList.size() > 200) {
            throw new BusinessException(ErrorCode.VALIDATION, "请逐题填写答案，answers 需包含 1 到 200 道题的作答");
        }
        List<SubmissionAnswerRequest> answers = new ArrayList<>();
        for (Object raw : answerList) {
            if (!(raw instanceof Map<?, ?> answer)) {
                throw new BusinessException(ErrorCode.VALIDATION, "answers 每一题必须是包含 questionId 与 answerText 的对象");
            }
            long questionId = requiredPositiveLong(answer.get("questionId"), "questionId");
            String answerText = optionalText(answer.get("answerText"), "answerText", 10000);
            answers.add(new SubmissionAnswerRequest(questionId, answerText == null ? "" : answerText));
        }
        SubmitResult result = assessmentCommandService.submitHomework(principal,
                new SubmitHomeworkRequest(homeworkId, contentText, null, answers));
        Map<String, Object> refreshed = homework(principal);
        Map<?, ?> receipts = (Map<?, ?>) refreshed.get("receipts");
        Object receipt = receipts == null ? null : receipts.get(String.valueOf(result.homeworkId()));
        Map<String, Object> response = new LinkedHashMap<>();
        response.put("ok", true);
        response.put("homeworkId", String.valueOf(result.homeworkId()));
        response.put("submissionId", String.valueOf(result.submissionId()));
        response.put("status", result.status());
        response.put("reviewStatus", result.reviewStatus());
        response.put("submittedAt", result.submittedAt().toString());
        response.put("receipt", receipt);
        return response;
    }

    @Transactional
    public Map<String, Object> withdrawHomework(AuthPrincipal principal, Map<String, Object> body) {
        studentScope(principal);
        Map<String, Object> input = body == null ? Map.of() : body;
        long homeworkId = requiredPositiveLong(input.get("homeworkId"), "homeworkId");
        WithdrawResult result = assessmentCommandService.withdrawHomework(principal,
                new WithdrawHomeworkRequest(homeworkId));
        Map<String, Object> response = new LinkedHashMap<>();
        response.put("ok", true);
        response.put("homeworkId", String.valueOf(result.homeworkId()));
        response.put("submissionId", String.valueOf(result.submissionId()));
        response.put("status", result.status());
        response.put("withdrawnAt", result.withdrawnAt().toString());
        return response;
    }

    public Map<String, Object> practice(AuthPrincipal principal) {
        studentScope(principal);
        Map<String, Object> accuracy = new LinkedHashMap<>();
        accuracy.put("value", 0);
        accuracy.put("streak", 0);
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("unavailable", true);
        result.put("message", "练习题库与作答记录尚未接入 BFF；当前不能开始练习，也不会生成本地假答题结果。");
        result.put("entries", List.of());
        result.put("weak", List.of());
        result.put("weekBars", List.of());
        result.put("bank", List.of());
        result.put("accuracy", accuracy);
        return result;
    }

    private String leaveStatus(String status) {
        return switch (status) {
            case "APPROVED" -> "已批准";
            case "REJECTED" -> "已驳回";
            default -> "待审批";
        };
    }

    private boolean hasFileUploadPayload(Map<String, Object> input) {
        Object files = input.get("files");
        boolean filesPresent = files instanceof Collection<?> collection ? !collection.isEmpty() : files != null;
        Object attachment = input.get("attachmentKey");
        boolean attachmentPresent = attachment != null
                && !(attachment instanceof String text && text.isBlank());
        return filesPresent || attachmentPresent;
    }

    private long requiredPositiveLong(Object value, String field) {
        if (value == null || value instanceof Boolean) {
            throw new BusinessException(ErrorCode.VALIDATION, field + " 必须是正整数");
        }
        try {
            BigDecimal number;
            if (value instanceof Number) {
                number = new BigDecimal(value.toString());
            } else if (value instanceof String text && !text.isBlank()) {
                number = new BigDecimal(text.trim());
            } else {
                throw new BusinessException(ErrorCode.VALIDATION, field + " 必须是正整数");
            }
            long parsed = number.longValueExact();
            if (parsed <= 0) {
                throw new BusinessException(ErrorCode.VALIDATION, field + " 必须是正整数");
            }
            return parsed;
        } catch (ArithmeticException | NumberFormatException exception) {
            throw new BusinessException(ErrorCode.VALIDATION, field + " 必须是正整数");
        }
    }

    private String optionalText(Object value, String field, int maxLength) {
        if (value == null) return null;
        if (!(value instanceof String text)) {
            throw new BusinessException(ErrorCode.VALIDATION, field + " 必须是文本");
        }
        if (text.length() > maxLength) {
            throw new BusinessException(ErrorCode.VALIDATION, field + " 长度不能超过 " + maxLength);
        }
        String trimmed = text.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }

    private long insertReturning(String sql, MapSqlParameterSource params) {
        org.springframework.jdbc.support.KeyHolder keys = new org.springframework.jdbc.support.GeneratedKeyHolder();
        jdbc.update(sql, params, keys, new String[]{"id"});
        Number id = keys.getKey();
        if (id == null) throw new IllegalStateException("insert failed");
        return id.longValue();
    }

    // ------------------------------------------------------------------ scope/helpers
    private StudentScope studentScope(AuthPrincipal principal) {
        if (principal == null || !"STUDENT".equalsIgnoreCase(principal.activeRole())) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "仅学生可以使用学生端接口");
        }
        List<Map<String, Object>> rows = jdbc.queryForList("""
                SELECT id, school_id FROM mpe_student WHERE account_id = :accountId
                """, params().addValue("accountId", principal.accountId()));
        if (rows.isEmpty() || principal.schoolId() == null) throw new BusinessException(ErrorCode.FORBIDDEN, "当前账号没有学生档案");
        long studentId = num(rows.get(0).get("id"));
        long schoolId = num(rows.get(0).get("school_id"));
        if (schoolId != principal.schoolId()) throw new BusinessException(ErrorCode.FORBIDDEN, "学生档案与当前学校不一致");
        return new StudentScope(studentId, schoolId);
    }

    private String currentClassName(StudentScope scope) {
        List<String> names = jdbc.queryForList("""
                SELECT c.class_name FROM mpe_class_student cs JOIN mpe_class c ON c.id = cs.class_id
                WHERE cs.student_id = :studentId AND cs.left_at IS NULL ORDER BY cs.id DESC LIMIT 1
                """, params().addValue("studentId", scope.studentId()), String.class);
        return names.isEmpty() ? null : names.get(0);
    }

    private Map<String, Object> loadPrefs(long accountId) {
        List<Map<String, Object>> rows = jdbc.queryForList("""
                SELECT eye_care, notify, remind_time, difficulty, goal_minutes FROM mpe_student_pref
                WHERE account_id = :accountId
                """, params().addValue("accountId", accountId));
        Map<String, Object> prefs = new LinkedHashMap<>();
        prefs.put("eyeCare", true);
        prefs.put("notify", true);
        prefs.put("remindTime", "19:30");
        prefs.put("difficulty", "中等");
        prefs.put("goalMinutes", 30);
        if (!rows.isEmpty()) {
            Map<String, Object> r = rows.get(0);
            prefs.put("eyeCare", truthy(r.get("eye_care")));
            prefs.put("notify", truthy(r.get("notify")));
            prefs.put("remindTime", String.valueOf(r.get("remind_time")));
            prefs.put("difficulty", String.valueOf(r.get("difficulty")));
            prefs.put("goalMinutes", (int) num(r.get("goal_minutes")));
        }
        return prefs;
    }

    private void upsertPrefs(long accountId, Map<String, Object> prefs) {
        jdbc.update("""
                INSERT INTO mpe_student_pref (account_id, eye_care, notify, remind_time, difficulty, goal_minutes)
                VALUES (:accountId, :eyeCare, :notify, :remindTime, :difficulty, :goalMinutes)
                ON DUPLICATE KEY UPDATE eye_care = VALUES(eye_care), notify = VALUES(notify),
                    remind_time = VALUES(remind_time), difficulty = VALUES(difficulty), goal_minutes = VALUES(goal_minutes)
                """, params().addValue("accountId", accountId).addValue("eyeCare", Boolean.TRUE.equals(prefs.get("eyeCare")) ? 1 : 0)
                .addValue("notify", Boolean.TRUE.equals(prefs.get("notify")) ? 1 : 0)
                .addValue("remindTime", prefs.get("remindTime")).addValue("difficulty", prefs.get("difficulty"))
                .addValue("goalMinutes", prefs.get("goalMinutes")));
    }

    private boolean requiredBoolean(Object value, String field) {
        if (!(value instanceof Boolean b)) throw new BusinessException(ErrorCode.VALIDATION, field + " 需为布尔值");
        return b;
    }

    private boolean truthy(Object value) {
        if (value instanceof Boolean b) return b;
        return value instanceof Number n && n.intValue() != 0;
    }

    private String subjectLabel(String code) {
        if (code == null) return "综合";
        return SUBJECTS.getOrDefault(code.toUpperCase(Locale.ROOT), code);
    }

    private String subjectKey(String code) {
        if (code == null) return "default";
        return switch (code.toUpperCase(Locale.ROOT)) {
            case "MATH" -> "math"; case "CHINESE" -> "chinese"; case "ENGLISH" -> "english";
            case "SCIENCE" -> "science"; case "HISTORY" -> "history"; case "CODING" -> "coding";
            case "ART" -> "art"; case "GEOGRAPHY", "GEO" -> "geo"; default -> "default";
        };
    }

    private Map<String, Object> metric(String label, String value, String unit, String icon) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("label", label); m.put("value", value); m.put("unit", unit); m.put("icon", icon);
        return m;
    }

    private Map<String, Object> option(String key, String label) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("key", key); m.put("label", label);
        return m;
    }

    private String durationText(long seconds) {
        long s = Math.max(0, seconds);
        return String.format("%02d:%02d", s / 60, s % 60);
    }

    private String formatCount(long n) {
        return n >= 10000 ? String.format(Locale.ROOT, "%.1f万", n / 10000.0) : String.valueOf(n);
    }

    private Instant toInstant(Object value) {
        if (value instanceof Timestamp t) return t.toInstant();
        if (value instanceof Instant i) return i;
        if (value instanceof java.time.LocalDateTime d) return d.atZone(ZONE).toInstant();
        return null;
    }

    private MapSqlParameterSource params() { return new MapSqlParameterSource(); }

    private Instant now() { return Instant.now(clock); }

    private long count(String sql, MapSqlParameterSource params) {
        Long v = jdbc.queryForObject(sql, params, Long.class);
        return v == null ? 0 : v;
    }

    private int toInt(Object value, int fallback) {
        if (value instanceof Number n) return n.intValue();
        try { return value == null ? fallback : Integer.parseInt(String.valueOf(value)); }
        catch (Exception e) { return fallback; }
    }

    private static long num(Object value) { return value instanceof Number n ? n.longValue() : 0L; }

    private record StudentScope(long studentId, long schoolId) {
    }
}
