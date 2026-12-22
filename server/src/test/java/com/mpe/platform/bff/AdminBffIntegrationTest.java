package com.mpe.platform.bff;

import com.fasterxml.jackson.databind.JsonNode;
import com.mpe.platform.support.IntegrationTestSupport;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import java.util.LinkedHashMap;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class AdminBffIntegrationTest extends IntegrationTestSupport {
    @Autowired
    private JdbcTemplate jdbc;

    @Test
    void adminBffReadsRealShapesAndPersistsClassCourseSettingsAndUserLifecycle() throws Exception {
        LoginSession admin = login("admin", "12345", "ADMIN");
        String bearer = admin.bearer();
        String schoolName = jdbc.queryForObject("SELECT school_name FROM mpe_school LIMIT 1", String.class);

        mockMvc.perform(get("/v1/bff/admin/users").header("Authorization", bearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.roleOptions.length()").value(4))
                .andExpect(jsonPath("$.data.list[?(@.loginName == 'TEA12345')].name").value("王老师"))
                .andExpect(jsonPath("$.data.stats[0].label").value("全部用户"));
        mockMvc.perform(get("/v1/bff/admin/classes").header("Authorization", bearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.grades[0]").value("全部年级"))
                .andExpect(jsonPath("$.data.classes[?(@.name == '七年级2班')].students").value(2))
                .andExpect(jsonPath("$.data.teachers").isArray());
        mockMvc.perform(get("/v1/bff/admin/teachers").header("Authorization", bearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.list[?(@.name == '王老师')].subject").value("数学"))
                .andExpect(jsonPath("$.data.subjectOptions.length()").value(5));
        mockMvc.perform(get("/v1/bff/admin/courses").header("Authorization", bearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.list").isArray())
                .andExpect(jsonPath("$.data.stats[0].label").value("课程总数"));
        mockMvc.perform(get("/v1/bff/admin/dashboard").param("range", "7d").header("Authorization", bearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.stats.length()").value(4))
                .andExpect(jsonPath("$.data.trend.length()").value(7))
                .andExpect(jsonPath("$.data.todos.length()").value(3));
        mockMvc.perform(get("/v1/bff/admin/review").header("Authorization", bearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.chips[0].key").value("all"));
        mockMvc.perform(get("/v1/bff/admin/finance").header("Authorization", bearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.list").isEmpty())
                .andExpect(jsonPath("$.data.months.length()").value(2));
        mockMvc.perform(get("/v1/bff/admin/settings").header("Authorization", bearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.tabs[0].key").value("school"))
                .andExpect(jsonPath("$.data.school.name").value(schoolName))
                .andExpect(jsonPath("$.data.roles.length()").value(4));

        // 新建/更新班级；写接口可重放且返回整页 classes 结构。
        Map<String, Object> classBody = Map.of("name", "七年级3班", "grade", "七年级", "head", "王老师", "students", 0);
        mockMvc.perform(jsonPost("/v1/bff/admin/classes/create", bearer, "bff-class-create-1", classBody))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.ok").value(true))
                .andExpect(jsonPath("$.data.classes.classes[?(@.name == '七年级3班')].head").value("王老师"))
                .andExpect(jsonPath("$.data.classes.classes[?(@.name == '七年级3班')].students").value(0));
        mockMvc.perform(jsonPost("/v1/bff/admin/classes/create", bearer, "bff-class-create-1", classBody))
                .andExpect(status().isOk());
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM mpe_class WHERE class_name = '七年级3班'", Integer.class))
                .isEqualTo(1);
        String newClassId = jdbc.queryForObject("SELECT CAST(id AS CHAR) FROM mpe_class WHERE class_name = '七年级3班'",
                String.class);
        mockMvc.perform(jsonPost("/v1/bff/admin/classes/update", bearer, "bff-class-update-1",
                        Map.of("id", newClassId, "head", "李老师", "statusText", "正常", "students", 0)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.classes.classes[?(@.name == '七年级3班')].head").value("李老师"));

        // 新建课程、编辑、上下架由管理员真实持久化；保留原有业务审核接口不动。
        MvcResult courseCreated = mockMvc.perform(jsonPost("/v1/bff/admin/courses/create", bearer,
                        "bff-course-create-1",
                        Map.of("name", "BFF 管理课程", "category", "数学 · 初中", "teacher", "王老师", "desc", "测试课程")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.course.title").value("BFF 管理课程"))
                .andExpect(jsonPath("$.data.status").value("off"))
                .andReturn();
        JsonNode courseNode = objectMapper.readTree(courseCreated.getResponse().getContentAsString())
                .path("data").path("course");
        String courseId = courseNode.path("id").asText();
        mockMvc.perform(jsonPost("/v1/bff/admin/courses/update", bearer, "bff-course-update-1",
                        Map.of("id", courseId, "title", "BFF 管理课程（修订）", "category", "科学",
                                "stage", "小学", "teacher", "李老师")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.course.title").value("BFF 管理课程（修订）"))
                .andExpect(jsonPath("$.data.course.teacher").value("李老师"));
        mockMvc.perform(jsonPost("/v1/bff/admin/courses/status", bearer, "bff-course-on-1",
                        Map.of("id", courseId, "status", "on")))
                .andExpect(status().isUnprocessableEntity());
        // 模拟一个曾经通过审核发布的课程，再验证只允许 PUBLISHED→OFFLINE→PUBLISHED。
        jdbc.update("UPDATE mpe_course SET status = 'PUBLISHED', published_at = NOW(6) WHERE id = ?",
                Long.parseLong(courseId));
        mockMvc.perform(jsonPost("/v1/bff/admin/courses/status", bearer, "bff-course-off-1",
                        Map.of("id", courseId, "status", "off")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("off"));
        assertThat(jdbc.queryForObject("SELECT status FROM mpe_course WHERE id = ?", String.class,
                Long.parseLong(courseId))).isEqualTo("OFFLINE");
        mockMvc.perform(get("/v1/admin/courses").param("status", "OFFLINE").header("Authorization", bearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data").isArray());
        mockMvc.perform(jsonPost("/v1/bff/admin/courses/status", bearer, "bff-course-on-2",
                        Map.of("id", courseId, "status", "on")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("on"));
        assertThat(jdbc.queryForObject("SELECT status FROM mpe_course WHERE id = ?", String.class,
                Long.parseLong(courseId))).isEqualTo("PUBLISHED");
        mockMvc.perform(jsonPost("/v1/bff/admin/courses/status", bearer, "bff-course-on-3",
                        Map.of("id", courseId, "status", "on")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("on"));
        assertThat(jdbc.queryForObject("""
                SELECT COUNT(*) FROM mpe_audit_log WHERE action = 'COURSE_REPUBLISHED' AND resource_id = ?
                """, Integer.class, courseId)).isEqualTo(1);
        mockMvc.perform(get("/v1/bff/admin/course-detail").param("id", courseId).header("Authorization", bearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.title").value("BFF 管理课程（修订）"))
                .andExpect(jsonPath("$.data.stage").value("小学"));
        mockMvc.perform(get("/v1/bff/admin/courses").header("Authorization", bearer))
                .andExpect(jsonPath("$.data.list[?(@.id == '" + courseId + "')].status").value("on"));

        // 设置面板真实保存、开关即时生效、日志来自真实审计。
        mockMvc.perform(jsonPost("/v1/bff/admin/settings/toggle", bearer, "bff-settings-toggle-1",
                        Map.of("key", "eyeCare", "value", false)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.settings.school.eyeCare").value(false));
        String term = "2026-2027 第一学期";
        mockMvc.perform(jsonPost("/v1/bff/admin/settings/save", bearer, "bff-settings-school-1",
                        Map.of("panel", "school", "schoolName", schoolName, "term", term, "logoName", "")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.settings.school.term").value(term));
        mockMvc.perform(jsonPost("/v1/bff/admin/settings/save", bearer, "bff-settings-role-1",
                        Map.of("panel", "role", "role", "学生", "menus", "学习 / 作业 / 社区 / 成长",
                                "scope", "本人数据")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.settings.roles[0].menus").value("学习 / 作业 / 社区 / 成长"));
        mockMvc.perform(jsonPost("/v1/bff/admin/settings/save", bearer, "bff-settings-msg-1",
                        Map.of("panel", "msg", "index", 0, "title", "站内信（已编辑）", "sub", "仅配置模板，不发送真实消息")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.settings.templates[0].title").value("站内信（已编辑）"))
                .andExpect(jsonPath("$.data.settings.logs").isArray());
        mockMvc.perform(get("/v1/bff/admin/settings").header("Authorization", bearer))
                .andExpect(jsonPath("$.data.school.term").value(term))
                .andExpect(jsonPath("$.data.school.eyeCare").value(false));

        // 新建学生账号带一次性初始密码；首次登录 mustChangePassword=true，必须先改密。
        MvcResult created = mockMvc.perform(jsonPost("/v1/bff/admin/users/create", bearer, "bff-user-create-1",
                        Map.of("role", "学生", "name", "补测学生", "grade", "七年级2班", "phone", "13800138000")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.user.role").value("student"))
                .andExpect(jsonPath("$.data.user.loginName").isNotEmpty())
                .andExpect(jsonPath("$.data.user.initialPassword").isNotEmpty())
                .andReturn();
        JsonNode user = objectMapper.readTree(created.getResponse().getContentAsString()).path("data").path("user");
        String newId = user.path("id").asText();
        String loginName = user.path("loginName").asText();
        String initialPassword = user.path("initialPassword").asText();
        String cachedCredential = jdbc.queryForObject("""
                SELECT response_json FROM mpe_idempotency_record
                WHERE scope = 'bff:admin:users:create' AND idem_key = 'bff-user-create-1'
                """, String.class);
        assertThat(cachedCredential).doesNotContain(initialPassword).contains("\"initialPassword\":\"enc:");
        mockMvc.perform(jsonPost("/v1/bff/admin/users/create", bearer, "bff-user-create-1",
                        Map.of("role", "学生", "name", "补测学生", "grade", "七年级2班", "phone", "13800138000")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.user.loginName").value(loginName))
                .andExpect(jsonPath("$.data.user.initialPassword").value(initialPassword));
        assertThat(jdbc.queryForObject("SELECT must_change_password FROM mpe_account WHERE login_name = ?",
                Boolean.class, loginName)).isTrue();
        MvcResult firstLogin = mockMvc.perform(jsonPost("/v1/auth/login", null, null,
                        Map.of("account", loginName, "password", initialPassword, "role", "student")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.mustChangePassword").value(true))
                .andReturn();
        Cookie access = firstLogin.getResponse().getCookie("mpe_access");
        assertThat(access).isNotNull();
        // 首次改密是服务端边界：必须修改前只能访问 auth 设置/me/logout 等允许路径。
        mockMvc.perform(get("/v1/auth/me").cookie(access)).andExpect(status().isOk());
        mockMvc.perform(get("/v1/ai/status").param("role", "student").cookie(access))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.message").value("首次登录必须先修改初始密码"));
        mockMvc.perform(jsonPost("/v1/auth/account", null, null,
                        Map.of("role", "student", "account", loginName, "name", "仅改姓名", "password", ""))
                        .cookie(access))
                .andExpect(status().isOk());
        assertThat(jdbc.queryForObject("SELECT must_change_password FROM mpe_account WHERE login_name = ?",
                Boolean.class, loginName)).isTrue();
        mockMvc.perform(get("/v1/ai/status").param("role", "student").cookie(access))
                .andExpect(status().isForbidden());
        String newPassword = "new-pass-2026";
        mockMvc.perform(jsonPost("/v1/auth/first-password", null, null,
                        Map.of("role", "student", "account", loginName, "name", "补测学生改", "password", newPassword))
                        .cookie(access))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.ok").value(true))
                .andExpect(jsonPath("$.data.passwordChanged").value(true));
        mockMvc.perform(jsonPost("/v1/auth/login", null, null,
                        Map.of("account", loginName, "password", initialPassword, "role", "student")))
                .andExpect(status().isUnauthorized());
        MvcResult normalLogin = mockMvc.perform(jsonPost("/v1/auth/login", null, null,
                        Map.of("account", loginName, "password", newPassword, "role", "student")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.mustChangePassword").value(false))
                .andExpect(jsonPath("$.data.name").value("补测学生改"))
                .andReturn();
        Cookie normalAccess = normalLogin.getResponse().getCookie("mpe_access");
        String rotatedPassword = "rotated-pass-2026";
        mockMvc.perform(jsonPost("/v1/auth/account", null, null,
                        Map.of("role", "student", "account", loginName, "name", "补测学生改",
                                "password", rotatedPassword))
                        .cookie(normalAccess))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("当前登录密码不正确"));
        mockMvc.perform(jsonPost("/v1/auth/account", null, null,
                        Map.of("role", "student", "account", loginName, "name", "补测学生改",
                                "password", rotatedPassword, "currentPassword", "wrong-password"))
                        .cookie(normalAccess))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("当前登录密码不正确"));
        mockMvc.perform(jsonPost("/v1/auth/account", null, null,
                        Map.of("role", "student", "account", loginName, "name", "补测学生改",
                                "password", rotatedPassword, "currentPassword", newPassword))
                        .cookie(normalAccess))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.passwordChanged").value(true));
        mockMvc.perform(jsonPost("/v1/auth/login", null, null,
                        Map.of("account", loginName, "password", newPassword, "role", "student")))
                .andExpect(status().isUnauthorized());
        mockMvc.perform(jsonPost("/v1/auth/login", null, null,
                        Map.of("account", loginName, "password", rotatedPassword, "role", "student")))
                .andExpect(status().isOk());

        mockMvc.perform(jsonPost("/v1/bff/admin/users/update", bearer, "bff-user-update-1",
                        Map.of("id", newId, "name", "补测学生二改", "grade", "七年级1班")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.user.name").value("补测学生二改"))
                .andExpect(jsonPath("$.data.user.grade").value("七年级1班"));
        mockMvc.perform(jsonPost("/v1/bff/admin/users/status", bearer, "bff-user-status-1",
                        Map.of("id", newId, "status", "disabled")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("disabled"));
        mockMvc.perform(jsonPost("/v1/auth/login", null, null,
                        Map.of("account", loginName, "password", rotatedPassword, "role", "student")))
                .andExpect(status().isUnauthorized());

        // 新建教师同样返回初始账号密码并强制首次改密。
        mockMvc.perform(jsonPost("/v1/bff/admin/teachers/create", bearer, "bff-teacher-create-1",
                        Map.of("name", "补测教师", "subject", "数学", "title", "二级教师", "phone", "13900139000")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.teacher.name").value("补测教师"))
                .andExpect(jsonPath("$.data.teacher.loginName").isNotEmpty())
                .andExpect(jsonPath("$.data.teacher.initialPassword").isNotEmpty());
        mockMvc.perform(get("/v1/bff/admin/teachers").header("Authorization", bearer))
                .andExpect(jsonPath("$.data.list[?(@.name == '补测教师')].subject").value("数学"));

        // 非管理员不能访问 BFF；退款在没有订单域时不得返回成功。
        LoginSession student = login("STU12345", "123456", "STUDENT");
        mockMvc.perform(get("/v1/bff/admin/users").header("Authorization", student.bearer()))
                .andExpect(status().isForbidden());
        mockMvc.perform(jsonPost("/v1/bff/admin/finance/refund", bearer, "bff-refund-1", Map.of("id", "999999")))
                .andExpect(status().isNotFound());
        mockMvc.perform(jsonPost("/v1/bff/admin/dashboard/export", bearer, "bff-dash-export-1",
                        Map.of("range", "7d")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.ok").value(true));
    }

    private MockHttpServletRequestBuilder jsonPost(String path, String bearer, String idemKey,
                                                    Object body) throws Exception {
        MockHttpServletRequestBuilder builder = post(path).contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(body));
        if (bearer != null) builder.header("Authorization", bearer);
        if (idemKey != null) builder.header("Idempotency-Key", idemKey);
        return builder;
    }
}
