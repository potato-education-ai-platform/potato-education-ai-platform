package com.mpe.platform.bff;

import com.fasterxml.jackson.databind.JsonNode;
import com.mpe.platform.common.outbox.OutboxProcessor;
import com.mpe.platform.support.IntegrationTestSupport;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class StudentHomeworkFlowIntegrationTest extends IntegrationTestSupport {
    @Autowired
    private JdbcTemplate jdbc;
    @Autowired
    private OutboxProcessor outboxProcessor;

    @Test
    void studentCanSubmitWithdrawAndResubmitPendingHomeworkWithIdempotencyAndReportRebuild() throws Exception {
        HomeworkFixture hw = publishHomework("学生提交撤回闭环");
        LoginSession student = login("STU12345", "123456", "STUDENT");

        JsonNode before = getData("/v1/bff/student/homework", student);
        assertThat(before.path("submissionAvailable").asBoolean()).isTrue();
        assertThat(before.path("todo")).hasSize(1);
        JsonNode todo = before.path("todo").get(0);
        assertThat(todo.path("id").asText()).isEqualTo(String.valueOf(hw.id()));
        assertThat(todo.path("questions")).hasSize(2);
        assertThat(todo.path("questions").get(0).path("stem").asText()).contains("y = 2x + 1");
        assertThat(todo.path("questions").get(0).has("referenceAnswer")).isFalse();
        assertThat(before.path("submitFlow").path("supported").asBoolean()).isTrue();
        assertThat(before.path("submitFlow").path("scope").path("modes").get(0).asText()).isEqualTo("逐题在线作答");

        Map<String, Object> firstBody = submitBody(hw, "第一次提交", "5", "交点是 (0, 3)");
        MvcResult first = mockMvc.perform(jsonPost("/v1/bff/student/homework/submit", student.bearer(),
                        "bff-submit-1", firstBody))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.ok").value(true))
                .andExpect(jsonPath("$.data.homeworkId").value(String.valueOf(hw.id())))
                .andExpect(jsonPath("$.data.status").value("SUBMITTED"))
                .andExpect(jsonPath("$.data.reviewStatus").value("PENDING"))
                .andExpect(jsonPath("$.data.submittedAt").isNotEmpty())
                .andExpect(jsonPath("$.data.receipt.mode").value("逐题在线作答"))
                .andExpect(jsonPath("$.data.receipt.pages.picked").value(2))
                .andExpect(jsonPath("$.data.receipt.pages.total").value(2))
                .andExpect(jsonPath("$.data.receipt.pageUnit").value("题"))
                .andExpect(jsonPath("$.data.receipt.studentNote").value("第一次提交"))
                .andExpect(jsonPath("$.data.receipt.withdrawable").value(true))
                .andExpect(jsonPath("$.data.receipt.graded").value(false))
                .andExpect(jsonPath("$.data.receipt.answers.length()").value(2))
                .andExpect(jsonPath("$.data.receipt.answers[0].answerText").value("5"))
                .andExpect(jsonPath("$.data.receipt.answers[1].answerText").value("交点是 (0, 3)"))
                .andReturn();
        String submissionId = data(first).path("submissionId").asText();
        assertThat(submissionId).matches("\\d+");
        assertThat(data(first).path("receipt").path("no").asText()).isEqualTo("SUB-" + submissionId);
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM mpe_submission", Integer.class)).isEqualTo(1);
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM mpe_submission_answer", Integer.class)).isEqualTo(2);

        // 同 key 同请求重放返回首次回执；同 key 不同内容 409；换 key 重复提交 409。
        MvcResult replay = mockMvc.perform(jsonPost("/v1/bff/student/homework/submit", student.bearer(),
                        "bff-submit-1", firstBody))
                .andExpect(status().isOk())
                .andReturn();
        assertThat(data(replay).path("submissionId").asText()).isEqualTo(submissionId);
        mockMvc.perform(jsonPost("/v1/bff/student/homework/submit", student.bearer(), "bff-submit-1",
                        submitBody(hw, "被篡改的请求", "5", "交点是 (0, 3)")))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("MPE-03-410"));
        mockMvc.perform(jsonPost("/v1/bff/student/homework/submit", student.bearer(), "bff-submit-dup", firstBody))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("MPE-03-409"));
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM mpe_submission", Integer.class)).isEqualTo(1);
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM mpe_submission_answer", Integer.class)).isEqualTo(2);

        JsonNode afterSubmit = getData("/v1/bff/student/homework", student);
        assertThat(afterSubmit.path("todo")).isEmpty();
        assertThat(afterSubmit.path("submitted")).hasSize(1);
        assertThat(afterSubmit.path("submitted").get(0).path("tag").path("text").asText()).isEqualTo("待批改");
        JsonNode receipt = afterSubmit.path("receipts").path(String.valueOf(hw.id()));
        assertThat(receipt.path("no").asText()).isEqualTo("SUB-" + submissionId);
        assertThat(receipt.path("answers").get(1).path("stem").asText()).contains("y = -x + 3");
        assertThat(receipt.path("answers").get(0).path("score").isNull()).isTrue();

        // 报告投影由 Outbox 事件按当前数据库事实重建；提交后计数为 1。
        assertThat(outboxProcessor.processPendingEvents()).isEqualTo(1);
        JsonNode submittedReport = getData("/v1/student/report", student);
        assertThat(submittedReport.path("submittedCount").asInt()).isEqualTo(1);
        assertThat(submittedReport.path("reviewedCount").asInt()).isZero();

        MvcResult withdrawn = mockMvc.perform(jsonPost("/v1/bff/student/homework/withdraw", student.bearer(),
                        "bff-withdraw-1", Map.of("homeworkId", String.valueOf(hw.id()))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.ok").value(true))
                .andExpect(jsonPath("$.data.homeworkId").value(String.valueOf(hw.id())))
                .andExpect(jsonPath("$.data.submissionId").value(submissionId))
                .andExpect(jsonPath("$.data.status").value("WITHDRAWN"))
                .andExpect(jsonPath("$.data.withdrawnAt").isNotEmpty())
                .andReturn();
        assertThat(data(withdrawn).path("status").asText()).isEqualTo("WITHDRAWN");
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM mpe_submission", Integer.class)).isZero();
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM mpe_submission_answer", Integer.class)).isZero();
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM mpe_audit_log WHERE action = 'SUBMISSION_WITHDRAWN'",
                Integer.class)).isEqualTo(1);
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM mpe_outbox_event WHERE event_type = 'SUBMISSION_WITHDRAWN'",
                Integer.class)).isEqualTo(1);

        // 撤回成功的同 key 重放不会重复写入；换 key 再撤回明确 404。
        mockMvc.perform(jsonPost("/v1/bff/student/homework/withdraw", student.bearer(), "bff-withdraw-1",
                        Map.of("homeworkId", String.valueOf(hw.id()))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("WITHDRAWN"))
                .andExpect(jsonPath("$.data.submissionId").value(submissionId));
        mockMvc.perform(jsonPost("/v1/bff/student/homework/withdraw", student.bearer(), "bff-withdraw-again",
                        Map.of("homeworkId", String.valueOf(hw.id()))))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("MPE-03-404"));
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM mpe_audit_log WHERE action = 'SUBMISSION_WITHDRAWN'",
                Integer.class)).isEqualTo(1);

        JsonNode afterWithdraw = getData("/v1/bff/student/homework", student);
        assertThat(afterWithdraw.path("todo")).hasSize(1);
        assertThat(afterWithdraw.path("submitted")).isEmpty();
        assertThat(afterWithdraw.path("graded")).isEmpty();
        assertThat(afterWithdraw.path("receipts").isEmpty()).isTrue();
        LoginSession teacher = login("TEA12345", "12345678", "TEACHER");
        mockMvc.perform(jsonPost("/v1/homework/review", teacher.bearer(), "review-withdrawn-submission",
                        reviewBody(Long.parseLong(submissionId), hw.q1(), hw.q2())))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("MPE-03-404"));
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM mpe_submission_review", Integer.class)).isZero();
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM mpe_mistake", Integer.class)).isZero();
        assertThat(outboxProcessor.processPendingEvents()).isEqualTo(1);
        JsonNode withdrawnReport = getData("/v1/student/report", student);
        assertThat(withdrawnReport.path("submittedCount").asInt()).isZero();
        assertThat(withdrawnReport.path("reviewedCount").asInt()).isZero();

        // 撤回后可重新提交，获得新的真实提交编号与回执。
        MvcResult resubmitted = mockMvc.perform(jsonPost("/v1/bff/student/homework/submit", student.bearer(),
                        "bff-submit-2", submitBody(hw, "第二次提交", "当 x=2 时 y=5", "与 y 轴交于 (0, 3)")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("SUBMITTED"))
                .andReturn();
        String secondSubmissionId = data(resubmitted).path("submissionId").asText();
        assertThat(secondSubmissionId).isNotEqualTo(submissionId);
        assertThat(jdbc.queryForObject("SELECT content_text FROM mpe_submission WHERE id = ?", String.class,
                Long.parseLong(secondSubmissionId))).isEqualTo("第二次提交");
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM mpe_submission_answer", Integer.class)).isEqualTo(2);
        assertThat(outboxProcessor.processPendingEvents()).isEqualTo(1);
        assertThat(getData("/v1/student/report", student).path("submittedCount").asInt()).isEqualTo(1);

        // 旧 assessment 接口也可撤回，与学生 BFF 共用同一状态机。
        mockMvc.perform(post("/v1/homework/withdraw")
                        .header(HttpHeaders.AUTHORIZATION, student.bearer())
                        .header("Idem-Key", "raw-withdraw-1")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("homeworkId", hw.id()))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("WITHDRAWN"))
                .andExpect(jsonPath("$.data.submissionId").value(secondSubmissionId));
        assertThat(getData("/v1/bff/student/homework", student).path("todo")).hasSize(1);
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM mpe_submission", Integer.class)).isZero();
    }

    @Test
    void reviewedHomeworkCannotBeWithdrawnAndRemainsGradedInReport() throws Exception {
        HomeworkFixture hw = publishHomework("已批改后禁止撤回");
        LoginSession student = login("STU12345", "123456", "STUDENT");
        MvcResult submitted = mockMvc.perform(jsonPost("/v1/bff/student/homework/submit", student.bearer(),
                        "graded-submit-1", submitBody(hw, "等待批改", "5", "交点是 (0, 3)")))
                .andExpect(status().isOk())
                .andReturn();
        String submissionId = data(submitted).path("submissionId").asText();

        LoginSession teacher = login("TEA12345", "12345678", "TEACHER");
        mockMvc.perform(jsonPost("/v1/homework/review", teacher.bearer(), "graded-review-1",
                        reviewBody(Long.parseLong(submissionId), hw.q1(), hw.q2())))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.reviewStatus").value("REVIEWED"))
                .andExpect(jsonPath("$.data.finalScore").value(14.0));
        assertThat(outboxProcessor.processPendingEvents()).isEqualTo(2);
        JsonNode report = getData("/v1/student/report", student);
        assertThat(report.path("submittedCount").asInt()).isEqualTo(1);
        assertThat(report.path("reviewedCount").asInt()).isEqualTo(1);
        assertThat(report.path("earnedTotal").decimalValue()).isEqualByComparingTo("14.00");
        assertThat(report.path("possibleTotal").decimalValue()).isEqualByComparingTo("20.00");
        assertThat(report.path("masteryRate").decimalValue()).isEqualByComparingTo("70.00");

        JsonNode bff = getData("/v1/bff/student/homework", student);
        assertThat(bff.path("submitted")).isEmpty();
        assertThat(bff.path("graded")).hasSize(1);
        assertThat(bff.path("todo")).isEmpty();
        JsonNode result = bff.path("results").path(String.valueOf(hw.id()));
        assertThat(result.path("score").decimalValue()).isEqualByComparingTo("14.00");
        assertThat(result.path("full").decimalValue()).isEqualByComparingTo("20.00");
        assertThat(result.path("wrong")).hasSize(1);
        assertThat(result.path("wrong").get(0).path("yourAnswer").asText()).isEqualTo("交点是 (0, 3)");
        assertThat(result.path("wrong").get(0).path("advice").asText()).isEqualTo("订正交点坐标");
        assertThat(result.path("answers").get(0).path("teacherComment").asText()).isEqualTo("正确");
        JsonNode receipt = bff.path("receipts").path(String.valueOf(hw.id()));
        assertThat(receipt.path("withdrawable").asBoolean()).isFalse();
        assertThat(receipt.path("graded").asBoolean()).isTrue();
        assertThat(receipt.path("expect").asText()).isEqualTo("已完成批改");

        mockMvc.perform(jsonPost("/v1/bff/student/homework/withdraw", student.bearer(), "withdraw-after-review",
                        Map.of("homeworkId", String.valueOf(hw.id()))))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("MPE-03-409"))
                .andExpect(jsonPath("$.message").value(org.hamcrest.Matchers.containsString("已批改")));
        mockMvc.perform(post("/v1/homework/withdraw")
                        .header(HttpHeaders.AUTHORIZATION, student.bearer())
                        .header("Idem-Key", "raw-withdraw-after-review")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("homeworkId", hw.id()))))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("MPE-03-409"));

        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM mpe_submission", Integer.class)).isEqualTo(1);
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM mpe_submission_answer", Integer.class)).isEqualTo(2);
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM mpe_submission_review", Integer.class)).isEqualTo(1);
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM mpe_mistake", Integer.class)).isEqualTo(1);
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM mpe_outbox_event WHERE event_type = 'SUBMISSION_WITHDRAWN'",
                Integer.class)).isZero();
        assertThat(outboxProcessor.processPendingEvents()).isZero();
        JsonNode reportAfterRejectedWithdraw = getData("/v1/student/report", student);
        assertThat(reportAfterRejectedWithdraw.path("submittedCount").asInt()).isEqualTo(1);
        assertThat(reportAfterRejectedWithdraw.path("reviewedCount").asInt()).isEqualTo(1);
        assertThat(reportAfterRejectedWithdraw.path("earnedTotal").decimalValue()).isEqualByComparingTo("14.00");
    }

    @Test
    void invalidPayloadsRoleClassDeadlineAndMissingWithdrawAreRejectedWithoutSideEffects() throws Exception {
        HomeworkFixture hw = publishHomework("提交校验与截止边界");
        LoginSession student = login("STU12345", "123456", "STUDENT");
        String submitPath = "/v1/bff/student/homework/submit";
        Map<String, Object> valid = submitBody(hw, "第一次提交", "5", "交点是 (0, 3)");

        mockMvc.perform(post(submitPath).header(HttpHeaders.AUTHORIZATION, student.bearer())
                        .contentType(MediaType.APPLICATION_JSON).content(objectMapper.writeValueAsString(valid)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("MPE-01-002"));
        mockMvc.perform(jsonPost(submitPath, student.bearer(), "invalid-1", Map.of("homeworkId", String.valueOf(hw.id()))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("MPE-01-001"))
                .andExpect(jsonPath("$.message").value(org.hamcrest.Matchers.containsString("answers")));
        Map<String, Object> fileBody = new LinkedHashMap<>(valid);
        fileBody.put("files", List.of(Map.of("name", "paper.pdf", "size", 100, "type", "application/pdf")));
        mockMvc.perform(jsonPost(submitPath, student.bearer(), "invalid-file", fileBody))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("MPE-03-001"))
                .andExpect(jsonPath("$.message").value(org.hamcrest.Matchers.containsString("文件/图片上传尚未接入")));
        Map<String, Object> attachmentBody = new LinkedHashMap<>(valid);
        attachmentBody.put("attachmentKey", "external/paper.pdf");
        mockMvc.perform(jsonPost(submitPath, student.bearer(), "invalid-attachment", attachmentBody))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.message").value(org.hamcrest.Matchers.containsString("文件/图片上传尚未接入")));

        Map<String, Object> duplicateAnswer = new LinkedHashMap<>(valid);
        duplicateAnswer.put("answers", new ArrayList<>(List.of(
                Map.of("questionId", String.valueOf(hw.q1()), "answerText", "5"),
                Map.of("questionId", String.valueOf(hw.q1()), "answerText", "另一个答案"))));
        mockMvc.perform(jsonPost(submitPath, student.bearer(), "invalid-duplicate-q", duplicateAnswer))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.message").value(org.hamcrest.Matchers.containsString("同一道题不能重复作答")));
        Map<String, Object> missingAnswer = new LinkedHashMap<>(valid);
        missingAnswer.put("answers", List.of(Map.of("questionId", String.valueOf(hw.q1()), "answerText", "5")));
        mockMvc.perform(jsonPost(submitPath, student.bearer(), "invalid-missing-q", missingAnswer))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.message").value(org.hamcrest.Matchers.containsString("全部题目逐题作答")));
        mockMvc.perform(jsonPost(submitPath, student.bearer(), "invalid-blank", submitBody(hw, "", "", "")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("MPE-01-001"))
                .andExpect(jsonPath("$.message").value(org.hamcrest.Matchers.containsString("请填写作答内容")));
        String tooLong = "答".repeat(10001);
        mockMvc.perform(jsonPost(submitPath, student.bearer(), "invalid-long", submitBody(hw, "说明", tooLong, "交点")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value(org.hamcrest.Matchers.containsString("answerText")));
        mockMvc.perform(jsonPost(submitPath, student.bearer(), "invalid-bad-id",
                        Map.of("homeworkId", "not-a-number", "answers", List.of())))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("MPE-01-001"));
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM mpe_submission", Integer.class)).isZero();
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM mpe_submission_answer", Integer.class)).isZero();
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM mpe_outbox_event WHERE event_type = 'SUBMISSION_CREATED'",
                Integer.class)).isZero();

        mockMvc.perform(jsonPost("/v1/bff/student/homework/withdraw", student.bearer(), "withdraw-missing",
                        Map.of("homeworkId", String.valueOf(hw.id()))))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("MPE-03-404"));

        // 外班学生不能提交该班作业；同班同学各自提交并只能看到自己的提交。
        LoginSession otherClass = login("STU99999", "123456", "STUDENT");
        mockMvc.perform(jsonPost(submitPath, otherClass.bearer(), "cross-class-submit", valid))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("MPE-02-002"));
        mockMvc.perform(jsonPost("/v1/bff/student/homework/withdraw", otherClass.bearer(), "cross-class-withdraw",
                        Map.of("homeworkId", String.valueOf(hw.id()))))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("MPE-02-002"));
        LoginSession classmate = login("STU67890", "123456", "STUDENT");
        MvcResult classmateSubmit = mockMvc.perform(jsonPost(submitPath, classmate.bearer(), "classmate-submit-1",
                        submitBody(hw, "同班同学提交", "5", "交点是 (0, 3)")))
                .andExpect(status().isOk())
                .andReturn();
        String classmateSubmission = data(classmateSubmit).path("submissionId").asText();
        MvcResult ownSubmit = mockMvc.perform(jsonPost(submitPath, student.bearer(), "own-submit-1", valid))
                .andExpect(status().isOk())
                .andReturn();
        String ownSubmission = data(ownSubmit).path("submissionId").asText();
        assertThat(ownSubmission).isNotEqualTo(classmateSubmission);
        JsonNode classmateHomework = getData("/v1/bff/student/homework", classmate);
        assertThat(classmateHomework.path("submitted")).hasSize(1);
        assertThat(classmateHomework.path("submitted").get(0).path("id").asText()).isEqualTo(String.valueOf(hw.id()));
        mockMvc.perform(get("/v1/student/submissions/" + ownSubmission)
                        .header(HttpHeaders.AUTHORIZATION, classmate.bearer()))
                .andExpect(status().isForbidden());
        LoginSession teacher = login("TEA12345", "12345678", "TEACHER");
        mockMvc.perform(jsonPost(submitPath, teacher.bearer(), "teacher-submit", valid))
                .andExpect(status().isForbidden());
        mockMvc.perform(get("/v1/student/submissions/" + ownSubmission)) // no bearer
                .andExpect(status().isUnauthorized());
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM mpe_submission", Integer.class)).isEqualTo(2);
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM mpe_submission_answer", Integer.class)).isEqualTo(4);

        // 截止后不能再提交或撤回，已有提交不会被误删。
        jdbc.update("UPDATE mpe_homework SET due_at = DATE_SUB(NOW(6), INTERVAL 1 MINUTE) WHERE id = ?", hw.id());
        mockMvc.perform(jsonPost("/v1/bff/student/homework/withdraw", student.bearer(), "withdraw-after-due",
                        Map.of("homeworkId", String.valueOf(hw.id()))))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("MPE-03-001"))
                .andExpect(jsonPath("$.message").value(org.hamcrest.Matchers.containsString("已截止")));
        LoginSession thirdStudent = login("STU67890", "123456", "STUDENT");
        assertThat(getData("/v1/bff/student/homework", thirdStudent).path("receipts").path(String.valueOf(hw.id()))
                .path("withdrawable").asBoolean()).isFalse();
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM mpe_submission", Integer.class)).isEqualTo(2);
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM mpe_submission_answer", Integer.class)).isEqualTo(4);
    }

    @Test
    void concurrentReviewAndWithdrawLeaveExactlyOneCompleteOutcome() throws Exception {
        HomeworkFixture hw = publishHomework("复核与撤回并发");
        LoginSession student = login("STU12345", "123456", "STUDENT");
        MvcResult submitted = mockMvc.perform(jsonPost("/v1/bff/student/homework/submit", student.bearer(),
                        "race-submit-1", submitBody(hw, "等待并发处理", "5", "交点是 (0, 3)")))
                .andExpect(status().isOk())
                .andReturn();
        long submissionId = Long.parseLong(data(submitted).path("submissionId").asText());
        LoginSession teacher = login("TEA12345", "12345678", "TEACHER");
        Map<String, Object> reviewBody = reviewBody(submissionId, hw.q1(), hw.q2());

        ExecutorService pool = Executors.newFixedThreadPool(2);
        CountDownLatch ready = new CountDownLatch(2);
        CountDownLatch start = new CountDownLatch(1);
        try {
            Future<MvcResult> reviewFuture = pool.submit(() -> {
                ready.countDown();
                start.await(10, TimeUnit.SECONDS);
                return mockMvc.perform(jsonPost("/v1/homework/review", teacher.bearer(), "race-review", reviewBody))
                        .andReturn();
            });
            Future<MvcResult> withdrawFuture = pool.submit(() -> {
                ready.countDown();
                start.await(10, TimeUnit.SECONDS);
                return mockMvc.perform(jsonPost("/v1/bff/student/homework/withdraw", student.bearer(),
                                "race-withdraw", Map.of("homeworkId", String.valueOf(hw.id()))))
                        .andReturn();
            });
            assertThat(ready.await(10, TimeUnit.SECONDS)).isTrue();
            start.countDown();
            int reviewStatus = reviewFuture.get(30, TimeUnit.SECONDS).getResponse().getStatus();
            int withdrawStatus = withdrawFuture.get(30, TimeUnit.SECONDS).getResponse().getStatus();

            if (reviewStatus == 200) {
                // 教师复核先取得提交行锁：撤回被拒绝，已批改、错题和报告保持完整。
                assertThat(withdrawStatus).isEqualTo(409);
                assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM mpe_submission", Integer.class)).isEqualTo(1);
                assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM mpe_submission_answer", Integer.class)).isEqualTo(2);
                assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM mpe_submission_review", Integer.class)).isEqualTo(1);
                assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM mpe_mistake", Integer.class)).isEqualTo(1);
                assertThat(jdbc.queryForObject("""
                        SELECT COUNT(*) FROM mpe_outbox_event WHERE event_type = 'SUBMISSION_REVIEWED'
                        """, Integer.class)).isEqualTo(1);
                assertThat(jdbc.queryForObject("""
                        SELECT COUNT(*) FROM mpe_outbox_event WHERE event_type = 'SUBMISSION_WITHDRAWN'
                        """, Integer.class)).isZero();
                assertThat(outboxProcessor.processPendingEvents()).isEqualTo(2);
                JsonNode report = getData("/v1/student/report", student);
                assertThat(report.path("submittedCount").asInt()).isEqualTo(1);
                assertThat(report.path("reviewedCount").asInt()).isEqualTo(1);
                assertThat(report.path("earnedTotal").decimalValue()).isEqualByComparingTo("14.00");
            } else {
                // 学生撤回先取得提交行锁：提交、答案被完整删除，教师得到明确的提交不存在。
                assertThat(withdrawStatus).isEqualTo(200);
                assertThat(reviewStatus).isEqualTo(404);
                assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM mpe_submission", Integer.class)).isZero();
                assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM mpe_submission_answer", Integer.class)).isZero();
                assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM mpe_submission_review", Integer.class)).isZero();
                assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM mpe_mistake", Integer.class)).isZero();
                assertThat(jdbc.queryForObject("""
                        SELECT COUNT(*) FROM mpe_outbox_event WHERE event_type = 'SUBMISSION_WITHDRAWN'
                        """, Integer.class)).isEqualTo(1);
                assertThat(jdbc.queryForObject("""
                        SELECT COUNT(*) FROM mpe_outbox_event WHERE event_type = 'SUBMISSION_REVIEWED'
                        """, Integer.class)).isZero();
                assertThat(outboxProcessor.processPendingEvents()).isEqualTo(2);
                JsonNode report = getData("/v1/student/report", student);
                assertThat(report.path("submittedCount").asInt()).isZero();
                assertThat(report.path("reviewedCount").asInt()).isZero();
            }
        } finally {
            pool.shutdownNow();
        }
    }

    private HomeworkFixture publishHomework(String title) throws Exception {
        LoginSession teacher = login("TEA12345", "12345678", "TEACHER");
        JsonNode classes = getData("/v1/teacher/classes", teacher);
        long classId = classes.get(0).path("id").asLong();
        JsonNode bank = getData("/v1/teacher/questions?subjectCode=MATH", teacher);
        long q1 = bank.get(0).path("id").asLong();
        long q2 = bank.get(1).path("id").asLong();
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("classId", classId);
        body.put("subjectCode", "MATH");
        body.put("title", title);
        body.put("description", "请写出必要步骤");
        body.put("dueAt", Instant.now().plus(2, ChronoUnit.DAYS).toString());
        body.put("questions", List.of(
                Map.of("questionId", q1, "score", 10.0),
                Map.of("questionId", q2, "score", 10.0)));
        MvcResult created = mockMvc.perform(post("/v1/teacher/homework/create")
                        .header(HttpHeaders.AUTHORIZATION, teacher.bearer())
                        .header("Idem-Key", "fixture-" + UUID.randomUUID())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(body)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("PUBLISHED"))
                .andExpect(jsonPath("$.data.questions.length()").value(2))
                .andReturn();
        return new HomeworkFixture(data(created).path("id").asLong(), q1, q2);
    }

    private Map<String, Object> submitBody(HomeworkFixture hw, String content, String a1, String a2) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("homeworkId", String.valueOf(hw.id()));
        body.put("contentText", content);
        body.put("answers", List.of(
                Map.of("questionId", String.valueOf(hw.q1()), "answerText", a1),
                Map.of("questionId", String.valueOf(hw.q2()), "answerText", a2)));
        return body;
    }

    private Map<String, Object> reviewBody(long submissionId, long q1, long q2) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("submissionId", submissionId);
        body.put("overallComment", "第二题需要订正");
        body.put("answers", List.of(
                Map.of("questionId", q1, "score", 10.0, "comment", "正确"),
                Map.of("questionId", q2, "score", 4.0, "comment", "订正交点坐标")));
        return body;
    }

    private MvcResult getDataResult(String path, LoginSession session) throws Exception {
        return mockMvc.perform(get(path).header(HttpHeaders.AUTHORIZATION, session.bearer()))
                .andExpect(status().isOk())
                .andReturn();
    }

    private JsonNode getData(String path, LoginSession session) throws Exception {
        return data(getDataResult(path, session));
    }

    private JsonNode data(MvcResult result) throws Exception {
        return objectMapper.readTree(result.getResponse().getContentAsString()).path("data");
    }

    private MockHttpServletRequestBuilder jsonPost(String path, String bearer, String idemKey, Object body)
            throws Exception {
        return post(path).header(HttpHeaders.AUTHORIZATION, bearer).header("Idem-Key", idemKey)
                .contentType(MediaType.APPLICATION_JSON).content(objectMapper.writeValueAsString(body));
    }

    private record HomeworkFixture(long id, long q1, long q2) {
    }
}
