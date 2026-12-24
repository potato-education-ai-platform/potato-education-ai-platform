package com.mpe.platform.governance;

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

class GovernanceIntegrationTest extends IntegrationTestSupport {
    @Autowired
    private JdbcTemplate jdbc;
    @Autowired
    private AccountRepository accountRepository;
    @Autowired
    private PasswordEncoder passwordEncoder;

    @Test
    void contentIsReviewFirstPublishedAndAuditableEndToEnd() throws Exception {
        LoginSession student = login("STU12345", "123456", "STUDENT");
        LoginSession classmate = login("STU67890", "123456", "STUDENT");
        LoginSession teacher = login("TEA12345", "12345678", "TEACHER");
        LoginSession admin = login("admin", "12345", "ADMIN");
        LoginSession parent = login("PAR12345", "1234567", "PARENT");

        Map<String, Object> postBody = Map.of("contentType", "POST", "title", "我的函数学习心得",
                "body", "今天学会了看一次函数图像。");
        mockMvc.perform(post("/v1/content/submissions")
                        .header(HttpHeaders.AUTHORIZATION, student.bearer())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(postBody)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("MPE-01-002"));

        MvcResult submitted = perform(student, "/v1/content/submissions", "content-submit-001", postBody)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("PENDING_REVIEW"))
                .andExpect(jsonPath("$.data.authorName").value("马小薯"))
                .andExpect(jsonPath("$.data.reviewTaskId").isNumber())
                .andReturn();
        long contentId = data(submitted).path("id").asLong();
        long taskId = data(submitted).path("reviewTaskId").asLong();
        MvcResult replay = perform(student, "/v1/content/submissions", "content-submit-001", postBody)
                .andExpect(status().isOk()).andReturn();
        assertThat(data(replay).path("id").asLong()).isEqualTo(contentId);
        assertThat(data(replay).path("reviewTaskId").asLong()).isEqualTo(taskId);

        // 待审内容仅作者和本校管理员可读；其他学生/未绑定家长不可见，已发布流为空。
        mockMvc.perform(get("/v1/content/items/" + contentId).header(HttpHeaders.AUTHORIZATION, classmate.bearer()))
                .andExpect(status().isForbidden());
        mockMvc.perform(get("/v1/content/items/" + contentId).header(HttpHeaders.AUTHORIZATION, parent.bearer()))
                .andExpect(status().isForbidden());
        mockMvc.perform(get("/v1/content/published").header(HttpHeaders.AUTHORIZATION, parent.bearer()))
                .andExpect(status().isForbidden());
        long nullSchoolAdminId = accountRepository.insert("NULL_ADMIN", passwordEncoder.encode("null-pass"),
                "空学校管理员", null);
        accountRepository.assignRole(nullSchoolAdminId, accountRepository.roleId("ADMIN"));
        LoginSession nullSchoolAdmin = login("NULL_ADMIN", "null-pass", "ADMIN");
        mockMvc.perform(get("/v1/content/items/" + contentId)
                        .header(HttpHeaders.AUTHORIZATION, nullSchoolAdmin.bearer()))
                .andExpect(status().isForbidden());
        assertThat(getData("/v1/content/published", classmate)).isEmpty();
        mockMvc.perform(post("/v1/content/submissions")
                        .header(HttpHeaders.AUTHORIZATION, parent.bearer())
                        .header("Idem-Key", "parent-content-denied")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(postBody)))
                .andExpect(status().isForbidden());

        // 管理员仅见本校待审任务；普通教师不能使用管理审核接口。
        JsonNode pendingTasks = getData("/v1/admin/review/tasks?status=PENDING", admin);
        assertThat(pendingTasks).hasSize(1);
        assertThat(pendingTasks.get(0).path("id").asLong()).isEqualTo(taskId);
        assertThat(pendingTasks.get(0).path("body").asText()).contains("一次函数图像");
        mockMvc.perform(get("/v1/admin/review/tasks").header(HttpHeaders.AUTHORIZATION, teacher.bearer()))
                .andExpect(status().isForbidden());

        // 第二所学校管理员不能查看或审核第一所学校的内容。
        jdbc.update("INSERT INTO mpe_school (school_code, school_name) VALUES ('OTHER', '外校')");
        long otherSchool = jdbc.queryForObject("SELECT id FROM mpe_school WHERE school_code = 'OTHER'", Long.class);
        long otherAdminId = accountRepository.insert("OTHER_ADMIN", passwordEncoder.encode("other-pass"),
                "外校管理员", otherSchool);
        accountRepository.assignRole(otherAdminId, accountRepository.roleId("ADMIN"));
        LoginSession otherAdmin = login("OTHER_ADMIN", "other-pass", "ADMIN");
        assertThat(getData("/v1/admin/review/tasks", otherAdmin)).isEmpty();
        perform(otherAdmin, "/v1/admin/review/tasks/" + taskId + "/decision", "other-admin-content-review",
                Map.of("decision", "APPROVE")).andExpect(status().isForbidden());

        mockMvc.perform(post("/v1/admin/review/tasks/" + taskId + "/decision")
                        .header(HttpHeaders.AUTHORIZATION, admin.bearer())
                        .header("Idem-Key", "content-approve-001")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "decision", "APPROVE", "comment", "内容积极，同意发布"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("APPROVED"))
                .andExpect(jsonPath("$.data.reviewerName").value("张校长"))
                .andExpect(jsonPath("$.data.decisionComment").value("内容积极，同意发布"));
        mockMvc.perform(post("/v1/admin/review/tasks/" + taskId + "/decision")
                        .header(HttpHeaders.AUTHORIZATION, admin.bearer())
                        .header("Idem-Key", "content-approve-002")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("decision", "REJECT"))))
                .andExpect(status().isConflict());
        mockMvc.perform(post("/v1/admin/review/tasks/" + taskId + "/decision")
                        .header(HttpHeaders.AUTHORIZATION, admin.bearer())
                        .header("Idem-Key", "other-admin-task-same-id")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("decision", "REJECT"))))
                .andExpect(status().isConflict());

        JsonNode approvedItem = getData("/v1/content/items/" + contentId, student);
        assertThat(approvedItem.path("status").asText()).isEqualTo("PUBLISHED");
        assertThat(approvedItem.path("publishedAt").asText()).isNotBlank();
        JsonNode feed = getData("/v1/content/published?contentType=POST", classmate);
        assertThat(feed).hasSize(1);
        assertThat(feed.get(0).path("body").asText()).contains("一次函数图像");
        assertThat(feed.get(0).path("authorName").asText()).isEqualTo("马小薯");
        assertThat(getData("/v1/content/published?contentType=COMMENT", student)).isEmpty();

        // 教师提交 COMMENT，管理员拒绝后不进入已发布流；作者详情可见 REJECTED。
        Map<String, Object> commentBody = Map.of("contentType", "COMMENT", "body", "需要复核的评论内容",
                "parentContentId", contentId);
        MvcResult comment = perform(teacher, "/v1/content/submissions", "content-comment-001", commentBody)
                .andExpect(status().isOk()).andReturn();
        long commentId = data(comment).path("id").asLong();
        long commentTaskId = data(comment).path("reviewTaskId").asLong();
        mockMvc.perform(post("/v1/admin/review/tasks/" + commentTaskId + "/decision")
                        .header(HttpHeaders.AUTHORIZATION, admin.bearer())
                        .header("Idem-Key", "content-reject-001")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "decision", "REJECT", "comment", "与课堂无关"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("REJECTED"));
        assertThat(getData("/v1/content/items/" + commentId, teacher).path("status").asText()).isEqualTo("REJECTED");
        JsonNode teacherNotices = getData("/v1/notifications", teacher);
        assertThat(teacherNotices).hasSize(1);
        assertThat(teacherNotices.get(0).path("type").asText()).isEqualTo("CONTENT_REJECTED");
        assertThat(teacherNotices.get(0).path("body").asText()).contains("与课堂无关");
        assertThat(getData("/v1/content/published", student)).hasSize(1);

        // 第三个内容保持待审，用于核对管理概览与审计筛选；同校管理读模型只统计本校。
        perform(student, "/v1/content/submissions", "content-third-001",
                Map.of("contentType", "POST", "title", "待审草稿", "body", "尚未审核的内容"))
                .andExpect(status().isOk());
        perform(student, "/v1/content/submissions", "content-fourth-001",
                Map.of("contentType", "POST", "title", "第二条待审草稿", "body", "用于验证审核队列限额"))
                .andExpect(status().isOk());
        assertThat(getData("/v1/admin/review/tasks?status=PENDING&limit=1", admin)).hasSize(1);
        assertThat(getData("/v1/admin/review/tasks?status=PENDING&limit=0", admin)).hasSize(1);
        assertThat(getData("/v1/admin/review/tasks?status=PENDING&limit=999", admin)).hasSize(2);
        mockMvc.perform(get("/v1/admin/review/tasks?status=UNKNOWN")
                        .header(HttpHeaders.AUTHORIZATION, admin.bearer()))
                .andExpect(status().isBadRequest());
        mockMvc.perform(get("/v1/content/published?contentType=VIDEO")
                        .header(HttpHeaders.AUTHORIZATION, student.bearer()))
                .andExpect(status().isBadRequest());
        JsonNode overview = getData("/v1/admin/overview", admin);
        assertThat(overview.path("userCount").asInt()).isEqualTo(6);
        assertThat(overview.path("teacherCount").asInt()).isEqualTo(2);
        assertThat(overview.path("studentCount").asInt()).isEqualTo(3);
        assertThat(overview.path("classCount").asInt()).isEqualTo(2);
        // 演示种子现在包含一门已发布课程，管理概览应统计真实课程数。
        assertThat(overview.path("courseCount").asInt()).isEqualTo(1);
        assertThat(overview.path("pendingContentReviewCount").asInt()).isEqualTo(2);
        assertThat(overview.path("publishedContentCount").asInt()).isEqualTo(1);

        JsonNode approvedAudits = getData("/v1/admin/audit-logs?action=CONTENT_APPROVED&limit=10", admin);
        assertThat(approvedAudits).hasSize(1);
        assertThat(approvedAudits.get(0).path("resourceId").asText()).isEqualTo(String.valueOf(contentId));
        assertThat(approvedAudits.get(0).path("detailJson").asText()).contains("APPROVE");
        JsonNode latestAudit = getData("/v1/admin/audit-logs?limit=1", admin);
        assertThat(latestAudit).hasSize(1);
        assertThat(getData("/v1/admin/audit-logs", otherAdmin)).isEmpty();
        mockMvc.perform(get("/v1/admin/audit-logs").header(HttpHeaders.AUTHORIZATION, teacher.bearer()))
                .andExpect(status().isForbidden());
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
