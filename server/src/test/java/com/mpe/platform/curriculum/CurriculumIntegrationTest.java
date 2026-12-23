package com.mpe.platform.curriculum;

import com.fasterxml.jackson.databind.JsonNode;
import com.mpe.platform.identity.infrastructure.AccountRepository;
import com.mpe.platform.support.IntegrationTestSupport;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.web.servlet.MvcResult;

import java.util.LinkedHashMap;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class CurriculumIntegrationTest extends IntegrationTestSupport {
    @Autowired
    private JdbcTemplate jdbc;
    @Autowired
    private AccountRepository accountRepository;
    @Autowired
    private PasswordEncoder passwordEncoder;

    @Test
    void courseDraftReviewPublishEnrollAndProgressWorkEndToEnd() throws Exception {
        LoginSession teacher = login("TEA12345", "12345678", "TEACHER");
        LoginSession student = login("STU12345", "123456", "STUDENT");
        LoginSession admin = login("admin", "12345", "ADMIN");

        Map<String, Object> courseBody = courseBody("初中数学 · 一次函数入门", "MATH", "G7");
        mockMvc.perform(post("/v1/teacher/courses/create")
                        .header(HttpHeaders.AUTHORIZATION, teacher.bearer())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(courseBody)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("MPE-01-002"));

        MvcResult created = perform(teacher, "/v1/teacher/courses/create", "course-create-001", courseBody)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("DRAFT"))
                .andExpect(jsonPath("$.data.teacherName").value("王老师"))
                .andReturn();
        long courseId = data(created).path("id").asLong();
        MvcResult createReplay = perform(teacher, "/v1/teacher/courses/create", "course-create-001", courseBody)
                .andExpect(status().isOk()).andReturn();
        assertThat(data(createReplay).path("id").asLong()).isEqualTo(courseId);

        MvcResult lesson1 = perform(teacher, "/v1/teacher/courses/" + courseId + "/lessons",
                "lesson-create-001", lessonBody(1, "函数的概念", 600))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.lessonNo").value(1))
                .andReturn();
        long lesson1Id = data(lesson1).path("id").asLong();
        mockMvc.perform(post("/v1/teacher/courses/" + courseId + "/lessons")
                        .header(HttpHeaders.AUTHORIZATION, teacher.bearer())
                        .header("Idem-Key", "lesson-create-duplicate")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(lessonBody(1, "重复课时号", 300))))
                .andExpect(status().isConflict());
        MvcResult lesson2 = perform(teacher, "/v1/teacher/courses/" + courseId + "/lessons",
                "lesson-create-002", lessonBody(2, "一次函数的图象", 1200))
                .andExpect(status().isOk()).andReturn();
        long lesson2Id = data(lesson2).path("id").asLong();

        mockMvc.perform(post("/v1/teacher/courses/" + courseId + "/submit-review")
                        .header(HttpHeaders.AUTHORIZATION, teacher.bearer())
                        .header("Idem-Key", "course-submit-001"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("PENDING_REVIEW"))
                .andExpect(jsonPath("$.data.lessonCount").value(2))
                .andExpect(jsonPath("$.data.totalDurationSeconds").value(1800));
        mockMvc.perform(post("/v1/teacher/courses/" + courseId + "/submit-review")
                        .header(HttpHeaders.AUTHORIZATION, teacher.bearer())
                        .header("Idem-Key", "course-submit-002"))
                .andExpect(status().isConflict());

        // 审核前学生不可见，管理员可在本校本校待审列表看到并审批。
        assertThat(getData("/v1/student/courses", student).findValuesAsText("id"))
                .doesNotContain(String.valueOf(courseId));
        mockMvc.perform(get("/v1/student/courses/" + courseId).header(HttpHeaders.AUTHORIZATION, student.bearer()))
                .andExpect(status().isNotFound());
        JsonNode pending = getData("/v1/admin/courses?status=PENDING_REVIEW", admin);
        assertThat(pending).hasSize(1);
        assertThat(pending.get(0).path("id").asLong()).isEqualTo(courseId);
        mockMvc.perform(post("/v1/admin/courses/" + courseId + "/review")
                        .header(HttpHeaders.AUTHORIZATION, admin.bearer())
                        .header("Idem-Key", "course-approve-001")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "decision", "APPROVE", "comment", "内容完整，同意上架"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("PUBLISHED"))
                .andExpect(jsonPath("$.data.publishedAt").isNotEmpty());
        mockMvc.perform(post("/v1/admin/courses/" + courseId + "/review")
                        .header(HttpHeaders.AUTHORIZATION, admin.bearer())
                        .header("Idem-Key", "course-approve-002")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("decision", "APPROVE"))))
                .andExpect(status().isConflict());
        Integer approvedAudits = jdbc.queryForObject(
                "SELECT COUNT(*) FROM mpe_audit_log WHERE action = 'COURSE_APPROVED' AND resource_id = ?",
                Integer.class, String.valueOf(courseId));
        assertThat(approvedAudits).isEqualTo(1);
        JsonNode teacherNotifications = getData("/v1/notifications", teacher);
        assertThat(teacherNotifications).hasSize(1);
        assertThat(teacherNotifications.get(0).path("type").asText()).isEqualTo("COURSE_APPROVED");
        assertThat(teacherNotifications.get(0).path("resourceId").asText()).isEqualTo(String.valueOf(courseId));

        // 学生列表仅见已发布课程，可选课并记进度。
        JsonNode list = getData("/v1/student/courses?subjectCode=MATH", student);
        assertThat(list).hasSize(2);
        JsonNode createdCourse = courseById(list, courseId);
        assertThat(createdCourse.path("lessonCount").asInt()).isEqualTo(2);
        assertThat(createdCourse.path("totalDurationSeconds").asInt()).isEqualTo(1800);
        assertThat(createdCourse.path("enrolled").asBoolean()).isFalse();
        JsonNode detailBefore = getData("/v1/student/courses/" + courseId, student);
        assertThat(detailBefore.path("lessons")).hasSize(2);
        assertThat(detailBefore.path("enrolled").asBoolean()).isFalse();

        MvcResult enroll = mockMvc.perform(post("/v1/student/courses/" + courseId + "/enroll")
                        .header(HttpHeaders.AUTHORIZATION, student.bearer())
                        .header("Idem-Key", "course-enroll-001"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("ACTIVE"))
                .andReturn();
        long enrollmentId = data(enroll).path("enrollmentId").asLong();
        MvcResult enrollReplay = mockMvc.perform(post("/v1/student/courses/" + courseId + "/enroll")
                        .header(HttpHeaders.AUTHORIZATION, student.bearer())
                        .header("Idem-Key", "course-enroll-001"))
                .andExpect(status().isOk()).andReturn();
        assertThat(data(enrollReplay).path("enrollmentId").asLong()).isEqualTo(enrollmentId);

        MvcResult progress1 = perform(student, "/v1/student/lessons/" + lesson1Id + "/progress",
                "progress-lesson1-001", progressBody(50, 300))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("IN_PROGRESS"))
                .andReturn();
        assertThat(data(progress1).path("progressPercent").asInt()).isEqualTo(50);
        perform(student, "/v1/student/lessons/" + lesson1Id + "/progress",
                "progress-lesson1-001", progressBody(49, 299))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("MPE-03-410"));
        perform(student, "/v1/student/lessons/" + lesson1Id + "/progress",
                "progress-lesson1-regress", progressBody(40, 200))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("MPE-03-001"));
        perform(student, "/v1/student/lessons/" + lesson1Id + "/progress",
                "progress-lesson1-invalid", progressBody(101, 200))
                .andExpect(status().isBadRequest());
        perform(student, "/v1/student/lessons/" + lesson1Id + "/progress",
                "progress-lesson1-too-far", progressBody(80, 9999))
                .andExpect(status().isUnprocessableEntity());
        perform(student, "/v1/student/lessons/" + lesson1Id + "/progress",
                "progress-lesson1-002", progressBody(100, 600))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("COMPLETED"))
                .andExpect(jsonPath("$.data.completedAt").isNotEmpty());

        JsonNode midDetail = getData("/v1/student/courses/" + courseId, student);
        assertThat(midDetail.path("enrolled").asBoolean()).isTrue();
        assertThat(midDetail.path("progressPercent").asInt()).isEqualTo(50);
        assertThat(midDetail.path("lessonProgress")).hasSize(1);
        assertThat(courseById(getData("/v1/student/courses", student), courseId)
                .path("progressPercent").asInt()).isEqualTo(50);

        perform(student, "/v1/student/lessons/" + lesson2Id + "/progress",
                "progress-lesson2-001", progressBody(100, 1200))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("COMPLETED"));
        JsonNode finalList = getData("/v1/student/courses", student);
        assertThat(courseById(finalList, courseId).path("progressPercent").asInt()).isEqualTo(100);
        Map<String, Object> enrollmentRow = jdbc.queryForMap(
                "SELECT status, completed_at FROM mpe_course_enrollment WHERE id = ?", enrollmentId);
        assertThat(enrollmentRow.get("status")).isEqualTo("COMPLETED");
        assertThat(enrollmentRow.get("completed_at")).isNotNull();

        // 已发布课程不能再被教师直接改写。
        perform(teacher, "/v1/teacher/courses/" + courseId + "/lessons",
                "lesson-create-after-publish", lessonBody(3, "不允许直接加课", 100))
                .andExpect(status().isConflict());
    }

    @Test
    void courseManagementEnforcesRolesSchoolAndReviewState() throws Exception {
        LoginSession teacher1 = login("TEA12345", "12345678", "TEACHER");
        LoginSession teacher2 = login("TEA67890", "12345678", "TEACHER");
        LoginSession student = login("STU12345", "123456", "STUDENT");
        LoginSession admin = login("admin", "12345", "ADMIN");

        MvcResult created = perform(teacher1, "/v1/teacher/courses/create", "scope-course-001",
                courseBody("跨角色范围测试课程", "MATH", "G7")).andExpect(status().isOk()).andReturn();
        long courseId = data(created).path("id").asLong();
        perform(teacher1, "/v1/teacher/courses/" + courseId + "/submit-review", "scope-submit-empty", Map.of())
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("MPE-03-001"));
        MvcResult lesson = perform(teacher1, "/v1/teacher/courses/" + courseId + "/lessons",
                "scope-lesson-001", lessonBody(1, "第一课时", 300)).andExpect(status().isOk()).andReturn();
        long lessonId = data(lesson).path("id").asLong();
        perform(teacher1, "/v1/teacher/courses/" + courseId + "/submit-review", "scope-submit-001", Map.of())
                .andExpect(status().isOk());

        perform(teacher2, "/v1/teacher/courses/" + courseId + "/lessons",
                "cross-teacher-lesson", lessonBody(2, "越权修改", 100))
                .andExpect(status().isForbidden());
        perform(teacher2, "/v1/teacher/courses/" + courseId + "/submit-review", "cross-teacher-submit", Map.of())
                .andExpect(status().isForbidden());
        assertThat(getData("/v1/teacher/courses", teacher2)).isEmpty();
        perform(student, "/v1/teacher/courses/create", "student-create", courseBody("学生越权课程", "MATH", "G7"))
                .andExpect(status().isForbidden());
        // 第二所学校的管理员不能看到或审核第一所学校的课程。
        jdbc.update("INSERT INTO mpe_school (school_code, school_name) VALUES ('OTHER', '外校')");
        long otherSchool = jdbc.queryForObject("SELECT id FROM mpe_school WHERE school_code = 'OTHER'", Long.class);
        long otherAdminId = accountRepository.insert("OTHER_ADMIN", passwordEncoder.encode("other-pass"),
                "外校管理员", otherSchool);
        accountRepository.assignRole(otherAdminId, accountRepository.roleId("ADMIN"));
        LoginSession otherAdmin = login("OTHER_ADMIN", "other-pass", "ADMIN");
        assertThat(getData("/v1/admin/courses", otherAdmin)).isEmpty();
        perform(otherAdmin, "/v1/admin/courses/" + courseId + "/review", "other-admin-review",
                Map.of("decision", "APPROVE")).andExpect(status().isForbidden());

        // 审核拒绝 → 教师可继续修改并重新提交 → 通过后上架。
        mockMvc.perform(post("/v1/admin/courses/" + courseId + "/review")
                        .header(HttpHeaders.AUTHORIZATION, admin.bearer())
                        .header("Idem-Key", "scope-reject-001")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "decision", "REJECT", "comment", "请补充课时后重提"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("REJECTED"));
        perform(teacher1, "/v1/teacher/courses/" + courseId + "/lessons",
                "scope-lesson-002", lessonBody(2, "按审核意见补充", 400)).andExpect(status().isOk());
        perform(teacher1, "/v1/teacher/courses/" + courseId + "/submit-review", "scope-submit-002", Map.of())
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("PENDING_REVIEW"));
        perform(admin, "/v1/admin/courses/" + courseId + "/review", "scope-approve-002",
                Map.of("decision", "APPROVE")).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("PUBLISHED"));
        assertThat(getData("/v1/student/courses", student).findValuesAsText("id"))
                .contains(String.valueOf(courseId));
        perform(student, "/v1/student/lessons/" + lessonId + "/progress", "progress-not-enrolled",
                progressBody(10, 10)).andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("MPE-03-001"));
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM mpe_course_review WHERE course_id = ?",
                Integer.class, courseId)).isEqualTo(2);
    }

    private org.springframework.test.web.servlet.ResultActions perform(LoginSession session, String path,
                                                                        String key, Object body) throws Exception {
        return mockMvc.perform(post(path)
                .header(HttpHeaders.AUTHORIZATION, session.bearer())
                .header("Idem-Key", key)
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(body)));
    }

    private JsonNode courseById(JsonNode courses, long courseId) {
        for (JsonNode course : courses) {
            if (course.path("id").asLong() == courseId) return course;
        }
        throw new AssertionError("course not found: " + courseId);
    }

    private JsonNode getData(String path, LoginSession session) throws Exception {
        MvcResult result = mockMvc.perform(get(path).header(HttpHeaders.AUTHORIZATION, session.bearer()))
                .andExpect(status().isOk()).andReturn();
        return data(result);
    }

    private JsonNode data(MvcResult result) throws Exception {
        return objectMapper.readTree(result.getResponse().getContentAsString()).path("data");
    }

    private Map<String, Object> courseBody(String title, String subject, String grade) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("title", title);
        body.put("description", "测试课程简介");
        body.put("subjectCode", subject);
        body.put("gradeCode", grade);
        return body;
    }

    private Map<String, Object> lessonBody(int number, String title, int durationSeconds) {
        return Map.of("lessonNo", number, "title", title, "contentText", "课时学习内容",
                "durationSeconds", durationSeconds);
    }

    private Map<String, Object> progressBody(int percent, int position) {
        return Map.of("progressPercent", percent, "lastPositionSeconds", position);
    }
}
