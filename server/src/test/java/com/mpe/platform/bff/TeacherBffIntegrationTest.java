package com.mpe.platform.bff;

import com.fasterxml.jackson.databind.JsonNode;
import com.mpe.platform.support.IntegrationTestSupport;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class TeacherBffIntegrationTest extends IntegrationTestSupport {
    @Autowired
    private JdbcTemplate jdbc;

    @Test
    void teacherContextClassesProfileAnalyticsAndNoticePersistWithinAssignedClasses() throws Exception {
        LoginSession teacher = login("TEA12345", "12345678", "TEACHER");
        String bearer = teacher.bearer();
        MvcResult ctxResult = mockMvc.perform(get("/v1/bff/me/context").header("Authorization", bearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.role").value("teacher"))
                .andExpect(jsonPath("$.data.teacher.classes.length()").value(1))
                .andExpect(jsonPath("$.data.teacher.classes[0].name").value("七年级2班"))
                .andExpect(jsonPath("$.data.teacher.classes[0].label").value("七年级2班（班主任）"))
                .andReturn();
        JsonNode teacherCtx = objectMapper.readTree(ctxResult.getResponse().getContentAsString()).path("data").path("teacher");
        String classId = teacherCtx.path("classes").get(0).path("id").asText();
        assertThat(classId).isNotBlank();
        assertThat(teacherCtx.path("defaultClassId").asText()).isEqualTo(classId);

        // 真实班级/个人资料/学情/首页读模型。
        mockMvc.perform(get("/v1/bff/teacher/classes").param("classId", classId).header("Authorization", bearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.roster.length()").value(2))
                .andExpect(jsonPath("$.data.roster[?(@.name == '马小薯')].studentNo").value("20260702"))
                .andExpect(jsonPath("$.data.stats[0].value").value("2"))
                .andExpect(jsonPath("$.data.notices").isArray());
        mockMvc.perform(get("/v1/bff/teacher/profile").header("Authorization", bearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.realName").value("王老师"))
                .andExpect(jsonPath("$.data.subject").value("数学"))
                .andExpect(jsonPath("$.data.liveRemind").value(true));
        mockMvc.perform(jsonPost("/v1/bff/teacher/profile/save", bearer, "teacher-profile-1",
                        Map.of("name", "王老师改", "subject", "数学", "liveRemind", false, "signature", "handwritten")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.profile.realName").value("王老师改"))
                .andExpect(jsonPath("$.data.profile.liveRemind").value(false));
        assertThat(jdbc.queryForObject("SELECT signature_mode FROM mpe_teacher_pref WHERE account_id = ?",
                String.class, teacher.accountId())).isEqualTo("handwritten");
        mockMvc.perform(get("/v1/bff/teacher/analytics").param("classId", classId).header("Authorization", bearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.stats.length()").value(4))
                .andExpect(jsonPath("$.data.distribution.length()").value(4))
                .andExpect(jsonPath("$.data.warnings").isArray());

        // 首页未读通知是真实 DB 数据；待办完成态写入服务端并在回读生效。
        jdbc.update("""
                INSERT INTO mpe_notification (school_id, recipient_account_id, type, title, body)
                SELECT school_id, id, 'SYSTEM', '补测通知', '测试未读' FROM mpe_account WHERE id = ?
                """, teacher.accountId());
        mockMvc.perform(get("/v1/bff/teacher/home").header("Authorization", bearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.stats.length()").value(4))
                .andExpect(jsonPath("$.data.tasks[0].id").value("unread-notifications"))
                .andExpect(jsonPath("$.data.tasks[0].done").value(false));
        mockMvc.perform(jsonPost("/v1/bff/teacher/home/tasks", bearer, "teacher-task-1",
                        Map.of("id", "unread-notifications", "done", true)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.done").value(true));
        mockMvc.perform(get("/v1/bff/teacher/home").header("Authorization", bearer))
                .andExpect(jsonPath("$.data.tasks[0].done").value(true));

        // 班级公告真实持久化，其他班级参数越权拒绝。
        mockMvc.perform(jsonPost("/v1/bff/teacher/classes/notice", bearer, "teacher-notice-1",
                        Map.of("classId", classId, "klass", "七年级2班", "title", "补测公告", "body", "真实保存的班级公告")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.title").value("补测公告"))
                .andExpect(jsonPath("$.data.id").isNotEmpty());
        mockMvc.perform(get("/v1/bff/teacher/classes").param("classId", classId).header("Authorization", bearer))
                .andExpect(jsonPath("$.data.notices[0].title").value("补测公告"));
        Long otherClassId = jdbc.queryForObject("SELECT id FROM mpe_class WHERE class_code = 'G7C1'", Long.class);
        mockMvc.perform(get("/v1/bff/teacher/classes").param("classId", String.valueOf(otherClassId))
                        .header("Authorization", bearer))
                .andExpect(status().isForbidden());
        mockMvc.perform(jsonPost("/v1/bff/teacher/classes/notice", bearer, "teacher-notice-other",
                        Map.of("classId", String.valueOf(otherClassId), "title", "越权", "body", "不应写入")))
                .andExpect(status().isForbidden());
        mockMvc.perform(jsonPost("/v1/bff/teacher/analytics/export", bearer, "teacher-analytics-export-1",
                        Map.of("classId", classId)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.ok").value(true));

        // 其他角色不能调用教师 BFF；家长 context 返回自己的已确认孩子。
        LoginSession student = login("STU12345", "123456", "STUDENT");
        mockMvc.perform(get("/v1/bff/teacher/home").header("Authorization", student.bearer()))
                .andExpect(status().isForbidden());
        LoginSession parent = login("PAR12345", "1234567", "PARENT");
        mockMvc.perform(get("/v1/bff/me/context").header("Authorization", parent.bearer()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.parent.children.length()").value(1))
                .andExpect(jsonPath("$.data.parent.children[0].name").value("马小薯"))
                .andExpect(jsonPath("$.data.parent.children[0].klass").value("七年级2班"));
    }

    private MockHttpServletRequestBuilder jsonPost(String path, String bearer, String idemKey, Object body)
            throws Exception {
        return post(path).header("Authorization", bearer).header("Idempotency-Key", idemKey)
                .contentType(MediaType.APPLICATION_JSON).content(objectMapper.writeValueAsString(body));
    }
}
