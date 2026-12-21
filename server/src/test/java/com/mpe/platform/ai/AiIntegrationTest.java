package com.mpe.platform.ai;

import com.fasterxml.jackson.databind.JsonNode;
import com.mpe.platform.ai.api.dto.AiDtos.TutorRequest;
import com.mpe.platform.ai.application.AiService;
import com.mpe.platform.common.error.BusinessException;
import com.mpe.platform.common.error.ErrorCode;
import com.mpe.platform.identity.application.AuthService;
import com.mpe.platform.identity.security.AuthPrincipal;
import com.mpe.platform.support.IntegrationTestSupport;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MvcResult;

import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class AiIntegrationTest extends IntegrationTestSupport {
    @Autowired
    private AiService aiService;
    @Autowired
    private AuthService authService;
    @Autowired
    private JdbcTemplate jdbc;

    @Test
    void localAdapterIsHonestAuditedRateLimitedAndAiDraftNeedsHumanReview() throws Exception {
        LoginSession student = login("STU12345", "123456", "STUDENT");
        LoginSession classmate = login("STU67890", "123456", "STUDENT");
        LoginSession teacher = login("TEA12345", "12345678", "TEACHER");
        LoginSession admin = login("admin", "12345", "ADMIN");

        JsonNode info = getData("/v1/ai/info", student);
        assertThat(info.path("provider").asText()).isEqualTo("local-rule");
        assertThat(info.path("realLlm").asBoolean()).isFalse();
        assertThat(info.path("requiresHumanReview").asBoolean()).isTrue();

        Map<String, Object> tutorBody = Map.of("question", "什么是一次函数？", "subjectCode", "math");
        mockMvc.perform(post("/v1/ai/tutor")
                        .header(HttpHeaders.AUTHORIZATION, student.bearer())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(tutorBody)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("MPE-01-002"));
        MvcResult answered = perform(student, "/v1/ai/tutor", "ai-tutor-001", tutorBody)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("SUCCEEDED"))
                .andExpect(jsonPath("$.data.provider").value("local-rule"))
                .andExpect(jsonPath("$.data.promptVersion").value("tutor-prompt-v1"))
                .andExpect(jsonPath("$.data.requiresHumanReview").value(true))
                .andExpect(jsonPath("$.data.confidence").value("LOW"))
                .andExpect(jsonPath("$.data.answerText").value(org.hamcrest.Matchers.containsString("非真实大模型")))
                .andExpect(jsonPath("$.data.answerText").value(org.hamcrest.Matchers.not(
                        org.hamcrest.Matchers.containsString("什么是一次函数"))))
                .andExpect(jsonPath("$.data.steps").isArray())
                .andExpect(jsonPath("$.data.steps[0]").isNotEmpty())
                .andExpect(jsonPath("$.data.safetyFlags").value(org.hamcrest.Matchers.hasItems(
                        "LOCAL_RULE_DEMO", "NOT_A_REAL_LLM", "HUMAN_REVIEW_REQUIRED")))
                .andReturn();
        long invocationId = data(answered).path("invocationId").asLong();
        MvcResult replay = perform(student, "/v1/ai/tutor", "ai-tutor-001", tutorBody)
                .andExpect(status().isOk()).andReturn();
        assertThat(data(replay).path("invocationId").asLong()).isEqualTo(invocationId);

        // 原始提问不在调用表中；仅保存 SHA-256 哈希、结构化输出与元数据。
        Map<String, Object> stored = jdbc.queryForMap("SELECT input_hash, requires_human_review, answer_text FROM mpe_ai_invocation WHERE id = ?", invocationId);
        assertThat(stored.get("input_hash").toString()).hasSize(64);
        assertThat(stored.get("requires_human_review")).isEqualTo(true);
        assertThat(stored.get("answer_text").toString()).doesNotContain("什么是一次函数");
        assertThat(jdbc.queryForObject("""
                SELECT COUNT(*) FROM mpe_audit_log WHERE action = 'AI_TUTOR_ANSWERED' AND resource_id = ?
                """, Integer.class, String.valueOf(invocationId))).isEqualTo(1);

        // 他人不能读/提交我的 AI 草稿；管理员可以读本校调用记录。
        mockMvc.perform(get("/v1/ai/invocations/" + invocationId).header(HttpHeaders.AUTHORIZATION, classmate.bearer()))
                .andExpect(status().isForbidden());
        assertThat(getData("/v1/ai/invocations/" + invocationId, admin).path("invocationId").asLong())
                .isEqualTo(invocationId);
        mockMvc.perform(post("/v1/ai/invocations/" + invocationId + "/submit-review")
                        .header(HttpHeaders.AUTHORIZATION, teacher.bearer())
                        .header("Idem-Key", "ai-draft-not-owner"))
                .andExpect(status().isForbidden());

        // 提交审核只生成 PENDING_REVIEW 草稿，未通过前不进入通用发布流或社区帖子流。
        MvcResult submitted = mockMvc.perform(post("/v1/ai/invocations/" + invocationId + "/submit-review")
                        .header(HttpHeaders.AUTHORIZATION, student.bearer())
                        .header("Idem-Key", "ai-draft-submit-001"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("PENDING_REVIEW"))
                .andExpect(jsonPath("$.data.title").value("AI 学习助手草稿（待人工复核）"))
                .andReturn();
        long contentId = data(submitted).path("id").asLong();
        mockMvc.perform(post("/v1/ai/invocations/" + invocationId + "/submit-review")
                        .header(HttpHeaders.AUTHORIZATION, student.bearer())
                        .header("Idem-Key", "ai-draft-submit-001"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.id").value(contentId));
        mockMvc.perform(post("/v1/ai/invocations/" + invocationId + "/submit-review")
                        .header(HttpHeaders.AUTHORIZATION, student.bearer())
                        .header("Idem-Key", "ai-draft-submit-002"))
                .andExpect(status().isConflict());
        assertThat(getData("/v1/ai/invocations/" + invocationId, student)
                .path("submittedContentId").asLong()).isEqualTo(contentId);
        assertThat(getData("/v1/content/published?contentType=POST&limit=100", classmate)).isEmpty();
        JsonNode pending = getData("/v1/admin/review/tasks?status=PENDING&limit=100", admin);
        assertThat(pending.toString()).contains("AI 学习助手草稿（待人工复核）");
        long taskId = pending.get(0).path("id").asLong();
        mockMvc.perform(post("/v1/admin/review/tasks/" + taskId + "/decision")
                        .header(HttpHeaders.AUTHORIZATION, admin.bearer())
                        .header("Idem-Key", "ai-draft-review-001")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "decision", "APPROVE", "comment", "人工审核通过"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("APPROVED"));
        assertThat(getData("/v1/content/published?contentType=POST&limit=100", classmate).toString())
                .contains("AI 学习助手草稿（待人工复核）");

        // 管理员评测是本地适配器契约回归，不伪称模型质量分数；同幂等键不重复评测。
        MvcResult evaluation = mockMvc.perform(post("/v1/admin/ai/evaluations")
                        .header(HttpHeaders.AUTHORIZATION, admin.bearer())
                        .header("Idem-Key", "ai-eval-001"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.provider").value("local-rule"))
                .andExpect(jsonPath("$.data.totalCases").value(3))
                .andExpect(jsonPath("$.data.passedCases").value(3))
                .andExpect(jsonPath("$.data.scorePercent").value(100))
                .andExpect(jsonPath("$.data.results[0].passed").value(true))
                .andReturn();
        long runId = data(evaluation).path("id").asLong();
        mockMvc.perform(post("/v1/admin/ai/evaluations")
                        .header(HttpHeaders.AUTHORIZATION, admin.bearer())
                        .header("Idem-Key", "ai-eval-001"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.id").value(runId));
        assertThat(getData("/v1/admin/ai/evaluations/" + runId, admin).path("results")).hasSize(3);
        mockMvc.perform(get("/v1/admin/ai/evaluations/" + runId)
                        .header(HttpHeaders.AUTHORIZATION, teacher.bearer()))
                .andExpect(status().isForbidden());
        mockMvc.perform(post("/v1/admin/ai/evaluations")
                        .header(HttpHeaders.AUTHORIZATION, admin.bearer()))
                .andExpect(status().isBadRequest());
        assertThat(jdbc.queryForObject("""
                SELECT COUNT(*) FROM mpe_audit_log WHERE action = 'AI_EVALUATION_RUN' AND resource_id = ?
                """, Integer.class, String.valueOf(runId))).isEqualTo(1);

        // 同账号最近 60 秒调用计数达到上限后返回 429（首次 HTTP 调用占 1 次，上限 10）。
        AuthPrincipal studentPrincipal = authService.authenticateAccessToken(student.accessToken()).orElseThrow();
        for (int i = 0; i < 9; i++) {
            JsonNode result = objectMapper.valueToTree(aiService.answer(studentPrincipal,
                    new TutorRequest("限流测试问题 " + i, "MATH")));
            assertThat(result.path("status").asText()).isEqualTo("SUCCEEDED");
        }
        assertThatThrownBy(() -> aiService.answer(studentPrincipal, new TutorRequest("第 11 次调用", "MATH")))
                .isInstanceOfSatisfying(BusinessException.class,
                        exception -> assertThat(exception.errorCode()).isEqualTo(ErrorCode.TOO_MANY_REQUESTS));
    }

    private org.springframework.test.web.servlet.ResultActions perform(LoginSession session, String path,
                                                                        String key, Object body) throws Exception {
        return mockMvc.perform(post(path)
                .header(HttpHeaders.AUTHORIZATION, session.bearer())
                .header("Idem-Key", key)
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(body)));
    }

    private JsonNode getData(String path, LoginSession session) throws Exception {
        MvcResult result = mockMvc.perform(get(path).header(HttpHeaders.AUTHORIZATION, session.bearer()))
                .andExpect(status().isOk()).andReturn();
        return data(result);
    }

    private JsonNode data(MvcResult result) throws Exception {
        return objectMapper.readTree(result.getResponse().getContentAsString()).path("data");
    }
}
