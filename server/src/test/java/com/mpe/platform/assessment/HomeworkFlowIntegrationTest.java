package com.mpe.platform.assessment;

import com.fasterxml.jackson.databind.JsonNode;
import com.mpe.platform.common.outbox.OutboxProcessor;
import com.mpe.platform.support.IntegrationTestSupport;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MvcResult;

import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class HomeworkFlowIntegrationTest extends IntegrationTestSupport {
    @Autowired
    private OutboxProcessor outboxProcessor;

    @Test
    void teacherPublishStudentSubmitAndTeacherReviewFormARealClosedLoop() throws Exception {
        LoginSession teacher = login("TEA12345", "12345678", "TEACHER");
        LoginSession student = login("STU12345", "123456", "STUDENT");

        JsonNode classes = getData("/v1/teacher/classes", teacher);
        long classId = classes.get(0).path("id").asLong();
        assertThat(classes.get(0).path("classCode").asText()).isEqualTo("G7C2");

        JsonNode bank = getData("/v1/teacher/questions?subjectCode=MATH", teacher);
        assertThat(bank).hasSize(2);
        long q1 = bank.get(0).path("id").asLong();
        long q2 = bank.get(1).path("id").asLong();
        assertThat(bank.get(0).path("referenceAnswer").asText()).isEqualTo("5");

        Map<String, Object> createBody = homeworkBody(classId, "一次函数巩固练习", q1, q2);
        MvcResult createdResult = mockMvc.perform(post("/v1/teacher/homework/create")
                        .header(HttpHeaders.AUTHORIZATION, teacher.bearer())
                        .header("Idem-Key", "hw-create-001")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(createBody)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("PUBLISHED"))
                .andExpect(jsonPath("$.data.totalScore").value(20.00))
                .andExpect(jsonPath("$.data.questions").isArray())
                .andReturn();
        long homeworkId = data(createdResult).path("id").asLong();
        assertThat(homeworkId).isPositive();

        // 相同用户动作、相同 Idem-Key 和相同请求体只生效一次，返回首次结果。
        MvcResult repeated = mockMvc.perform(post("/v1/teacher/homework/create")
                        .header(HttpHeaders.AUTHORIZATION, teacher.bearer())
                        .header("Idem-Key", "hw-create-001")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(createBody)))
                .andExpect(status().isOk())
                .andReturn();
        assertThat(data(repeated).path("id").asLong()).isEqualTo(homeworkId);
        assertThat(getData("/v1/teacher/homework", teacher)).hasSize(1);

        // 相同 Idem-Key 携带不同内容必须拒绝，不能偷偷返回旧结果。
        Map<String, Object> changedBody = homeworkBody(classId, "被篡改的作业标题", q1, q2);
        mockMvc.perform(post("/v1/teacher/homework/create")
                        .header(HttpHeaders.AUTHORIZATION, teacher.bearer())
                        .header("Idem-Key", "hw-create-001")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(changedBody)))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("MPE-03-410"));
        mockMvc.perform(post("/v1/teacher/homework/create")
                        .header(HttpHeaders.AUTHORIZATION, teacher.bearer())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(homeworkBody(classId, "缺少幂等键", q1, q2))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("MPE-01-002"));
        Map<String, Object> nullQuestionBody = homeworkBody(classId, "空题目元素", q1, q2);
        nullQuestionBody.put("questions", java.util.Arrays.asList((Object) null));
        mockMvc.perform(post("/v1/teacher/homework/create")
                        .header(HttpHeaders.AUTHORIZATION, teacher.bearer())
                        .header("Idem-Key", "hw-null-element")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(nullQuestionBody)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("MPE-01-001"));

        JsonNode studentHomeworks = getData("/v1/student/homework", student);
        assertThat(studentHomeworks).hasSize(1);
        assertThat(studentHomeworks.get(0).path("submissionId").isNull()).isTrue();
        assertThat(studentHomeworks.get(0).path("questions")).hasSize(2);
        assertThat(studentHomeworks.get(0).path("questions").get(0).has("referenceAnswer")).isFalse();

        Map<String, Object> submitBody = submissionBody(homeworkId, q1, q2);
        MvcResult submittedResult = mockMvc.perform(post("/v1/homework/submit")
                        .header(HttpHeaders.AUTHORIZATION, student.bearer())
                        .header("Idem-Key", "submit-001")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(submitBody)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("SUBMITTED"))
                .andExpect(jsonPath("$.data.reviewStatus").value("PENDING"))
                .andReturn();
        long submissionId = data(submittedResult).path("submissionId").asLong();
        assertThat(submissionId).isPositive();

        MvcResult submitReplay = mockMvc.perform(post("/v1/homework/submit")
                        .header(HttpHeaders.AUTHORIZATION, student.bearer())
                        .header("Idem-Key", "submit-001")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(submitBody)))
                .andExpect(status().isOk())
                .andReturn();
        assertThat(data(submitReplay).path("submissionId").asLong()).isEqualTo(submissionId);
        mockMvc.perform(post("/v1/homework/submit")
                        .header(HttpHeaders.AUTHORIZATION, student.bearer())
                        .header("Idem-Key", "submit-002")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(submitBody)))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("MPE-03-409"));

        // 数据范围：同班同学不能读取他人提交；外班学生不能提交该作业；未任课教师不能复核。
        LoginSession classmate = login("STU67890", "123456", "STUDENT");
        mockMvc.perform(get("/v1/student/submissions/" + submissionId)
                        .header(HttpHeaders.AUTHORIZATION, classmate.bearer()))
                .andExpect(status().isForbidden());
        LoginSession otherClassStudent = login("STU99999", "123456", "STUDENT");
        assertThat(getData("/v1/student/homework", otherClassStudent)).isEmpty();
        mockMvc.perform(post("/v1/homework/submit")
                        .header(HttpHeaders.AUTHORIZATION, otherClassStudent.bearer())
                        .header("Idem-Key", "submit-cross-class")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(submitBody)))
                .andExpect(status().isForbidden());
        LoginSession otherTeacher = login("TEA67890", "12345678", "TEACHER");
        assertThat(getData("/v1/teacher/homework", otherTeacher)).isEmpty();
        Map<String, Object> reviewBody = reviewBody(submissionId, q1, q2, 4.0);
        mockMvc.perform(post("/v1/homework/review")
                        .header(HttpHeaders.AUTHORIZATION, otherTeacher.bearer())
                        .header("Idem-Key", "review-other-teacher")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(reviewBody)))
                .andExpect(status().isForbidden());

        JsonNode pendingList = getData("/v1/teacher/homework/" + homeworkId + "/submissions", teacher);
        assertThat(pendingList).hasSize(1);
        assertThat(pendingList.get(0).path("studentName").asText()).isEqualTo("马小薯");
        assertThat(pendingList.get(0).path("reviewStatus").asText()).isEqualTo("PENDING");

        // 非法分数必须被拒绝并回滚，提交状态保持待复核；失败尝试不占用幂等键。
        Map<String, Object> invalidReview = new LinkedHashMap<>(reviewBody);
        invalidReview.put("answers", List.of(
                Map.of("questionId", q1, "score", 11.0),
                Map.of("questionId", q2, "score", 4.0, "comment", "步骤不完整")));
        mockMvc.perform(post("/v1/homework/review")
                        .header(HttpHeaders.AUTHORIZATION, teacher.bearer())
                        .header("Idem-Key", "review-001")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(invalidReview)))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("MPE-03-001"));
        assertThat(getData("/v1/teacher/homework/" + homeworkId + "/submissions", teacher)
                .get(0).path("reviewStatus").asText()).isEqualTo("PENDING");

        MvcResult reviewResult = mockMvc.perform(post("/v1/homework/review")
                        .header(HttpHeaders.AUTHORIZATION, teacher.bearer())
                        .header("Idem-Key", "review-001")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(reviewBody)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.reviewStatus").value("REVIEWED"))
                .andExpect(jsonPath("$.data.finalScore").value(14.00))
                .andReturn();
        String eventId = data(reviewResult).path("outboxEventId").asText();
        assertThat(eventId).isNotBlank();

        MvcResult reviewReplay = mockMvc.perform(post("/v1/homework/review")
                        .header(HttpHeaders.AUTHORIZATION, teacher.bearer())
                        .header("Idem-Key", "review-001")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(reviewBody)))
                .andExpect(status().isOk())
                .andReturn();
        assertThat(data(reviewReplay).path("finalScore").decimalValue()).isEqualByComparingTo("14.00");
        mockMvc.perform(post("/v1/homework/review")
                        .header(HttpHeaders.AUTHORIZATION, teacher.bearer())
                        .header("Idem-Key", "review-002")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(reviewBody)))
                .andExpect(status().isConflict());

        JsonNode reviewedList = getData("/v1/teacher/homework/" + homeworkId + "/submissions", teacher);
        assertThat(reviewedList.get(0).path("reviewStatus").asText()).isEqualTo("REVIEWED");
        assertThat(reviewedList.get(0).path("finalScore").decimalValue()).isEqualByComparingTo("14.00");
        JsonNode reviewedAnswers = reviewedList.get(0).path("answers");
        assertThat(reviewedAnswers.get(0).path("correct").asBoolean()).isTrue();
        assertThat(reviewedAnswers.get(1).path("correct").asBoolean()).isFalse();
        assertThat(reviewedAnswers.get(1).path("teacherComment").asText()).isEqualTo("步骤不完整");

        JsonNode studentView = getData("/v1/student/submissions/" + submissionId, student);
        assertThat(studentView.path("finalScore").decimalValue()).isEqualByComparingTo("14.00");
        assertThat(studentView.path("answers").get(1).path("score").decimalValue()).isEqualByComparingTo("4.00");
        JsonNode afterReview = getData("/v1/student/homework", student);
        assertThat(afterReview.get(0).path("submissionId").asLong()).isEqualTo(submissionId);
        assertThat(afterReview.get(0).path("reviewStatus").asText()).isEqualTo("REVIEWED");

        Integer outboxCount = jdbc().queryForObject(
                "SELECT COUNT(*) FROM mpe_outbox_event WHERE event_type = 'SUBMISSION_REVIEWED' AND status = 'PENDING'",
                Integer.class);
        assertThat(outboxCount).isEqualTo(1);
        Integer mistakeCount = jdbc().queryForObject("SELECT COUNT(*) FROM mpe_mistake", Integer.class);
        assertThat(mistakeCount).isEqualTo(1);

        // 复核后的报告由 Outbox 异步投影生成；未处理前没有报告，处理后数据与正式成绩一致。
        mockMvc.perform(get("/v1/student/report").header(HttpHeaders.AUTHORIZATION, student.bearer()))
                .andExpect(status().isNotFound());
        // 先是提交事件（生成 submittedCount=1、reviewedCount=0 的初版投影），
        // 再是复核事件（更新为正式分与掌握度），重复处理不再拾取。
        assertThat(outboxProcessor.processPendingEvents()).isEqualTo(2);
        JsonNode report = getData("/v1/student/report", student);
        assertThat(report.path("studentId").asLong()).isEqualTo(1L);
        assertThat(report.path("submittedCount").asInt()).isEqualTo(1);
        assertThat(report.path("reviewedCount").asInt()).isEqualTo(1);
        assertThat(report.path("earnedTotal").decimalValue()).isEqualByComparingTo("14.00");
        assertThat(report.path("possibleTotal").decimalValue()).isEqualByComparingTo("20.00");
        assertThat(report.path("masteryRate").decimalValue()).isEqualByComparingTo("70.00");
        assertThat(report.path("version").asInt()).isEqualTo(1);
        assertThat(report.path("generatedAt").asText()).isNotBlank();
        assertThat(outboxProcessor.processPendingEvents()).isZero();

        LoginSession parent = login("PAR12345", "1234567", "PARENT");
        JsonNode children = getData("/v1/parent/children", parent);
        long boundChildId = children.get(0).path("studentId").asLong();
        JsonNode parentReport = getData("/v1/parent/report?childId=" + boundChildId, parent);
        assertThat(parentReport.path("masteryRate").decimalValue()).isEqualByComparingTo("70.00");
        long unboundChildId = jdbcTemplate.queryForObject(
                "SELECT id FROM mpe_student WHERE student_no = '20260703'", Long.class);
        mockMvc.perform(get("/v1/parent/report").param("childId", String.valueOf(unboundChildId))
                        .header(HttpHeaders.AUTHORIZATION, parent.bearer()))
                .andExpect(status().isForbidden());

        // 已有报告后再次提交新作业（尚未复核），submittedCount 也应及时更新，不能等下一次复核。
        MvcResult secondHomework = mockMvc.perform(post("/v1/teacher/homework/create")
                        .header(HttpHeaders.AUTHORIZATION, teacher.bearer())
                        .header("Idem-Key", "hw-second-001")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(homeworkBody(classId, "第二次作业", q1, q2))))
                .andExpect(status().isOk())
                .andReturn();
        long secondHomeworkIdForSubmit = data(secondHomework).path("id").asLong();
        mockMvc.perform(post("/v1/homework/submit")
                        .header(HttpHeaders.AUTHORIZATION, student.bearer())
                        .header("Idem-Key", "submit-second-001")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(submissionBody(secondHomeworkIdForSubmit, q1, q2))))
                .andExpect(status().isOk());
        assertThat(outboxProcessor.processPendingEvents()).isEqualTo(1);
        JsonNode updatedReport = getData("/v1/student/report", student);
        assertThat(updatedReport.path("submittedCount").asInt()).isEqualTo(2);
        assertThat(updatedReport.path("reviewedCount").asInt()).isEqualTo(1);
        assertThat(updatedReport.path("earnedTotal").decimalValue()).isEqualByComparingTo("14.00");
        assertThat(updatedReport.path("possibleTotal").decimalValue()).isEqualByComparingTo("20.00");
        assertThat(updatedReport.path("masteryRate").decimalValue()).isEqualByComparingTo("70.00");
        assertThat(updatedReport.path("version").asInt()).isEqualTo(2);

        // 幂等记录过期后允许同 key 开启新的业务动作；且 key 区分大小写。
        jdbcTemplate.update("""
                UPDATE mpe_idempotency_record SET expires_at = ?
                WHERE account_id = ? AND scope = 'teacher:homework:create' AND idem_key = 'hw-create-001'
                """, Timestamp.from(Instant.now().minusSeconds(1)), teacher.accountId());
        MvcResult afterExpiry = mockMvc.perform(post("/v1/teacher/homework/create")
                        .header(HttpHeaders.AUTHORIZATION, teacher.bearer())
                        .header("Idem-Key", "hw-create-001")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(changedBody)))
                .andExpect(status().isOk())
                .andReturn();
        long secondHomeworkId = data(afterExpiry).path("id").asLong();
        assertThat(secondHomeworkId).isNotEqualTo(homeworkId);
        Map<String, Object> upperCaseKeyBody = homeworkBody(classId, "幂等键大小写区分", q1, q2);
        MvcResult upperCaseKey = mockMvc.perform(post("/v1/teacher/homework/create")
                        .header(HttpHeaders.AUTHORIZATION, teacher.bearer())
                        .header("Idem-Key", "HW-CREATE-001")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(upperCaseKeyBody)))
                .andExpect(status().isOk())
                .andReturn();
        assertThat(data(upperCaseKey).path("id").asLong()).isNotIn(homeworkId, secondHomeworkId);
    }

    private org.springframework.jdbc.core.JdbcTemplate jdbc() {
        return jdbcTemplate;
    }

    @org.springframework.beans.factory.annotation.Autowired
    private org.springframework.jdbc.core.JdbcTemplate jdbcTemplate;

    private JsonNode getData(String path, LoginSession session) throws Exception {
        MvcResult result = mockMvc.perform(get(path).header(HttpHeaders.AUTHORIZATION, session.bearer()))
                .andExpect(status().isOk())
                .andReturn();
        return data(result);
    }

    private JsonNode data(MvcResult result) throws Exception {
        return objectMapper.readTree(result.getResponse().getContentAsString()).path("data");
    }

    private Map<String, Object> homeworkBody(long classId, String title, long q1, long q2) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("classId", classId);
        body.put("subjectCode", "MATH");
        body.put("title", title);
        body.put("description", "请写出必要步骤");
        body.put("dueAt", Instant.now().plus(2, ChronoUnit.DAYS).toString());
        body.put("questions", List.of(
                Map.of("questionId", q1, "score", 10.0),
                Map.of("questionId", q2, "score", 10.0)));
        return body;
    }

    private Map<String, Object> submissionBody(long homeworkId, long q1, long q2) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("homeworkId", homeworkId);
        body.put("contentText", "完成作业");
        body.put("answers", List.of(
                Map.of("questionId", q1, "answerText", "5"),
                Map.of("questionId", q2, "answerText", "与 y 轴交于 (3,0)")));
        return body;
    }

    private Map<String, Object> reviewBody(long submissionId, long q1, long q2, double secondScore) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("submissionId", submissionId);
        body.put("overallComment", "订正第二题的交点坐标");
        List<Map<String, Object>> answers = new ArrayList<>();
        // 故意提供与得分矛盾的 correct 值，验证服务端忽略它并按分数统一派生正确性。
        answers.add(Map.of("questionId", q1, "score", 10.0, "comment", "正确", "correct", false));
        answers.add(Map.of("questionId", q2, "score", BigDecimal.valueOf(secondScore),
                "comment", "步骤不完整", "correct", true));
        body.put("answers", answers);
        return body;
    }
}
