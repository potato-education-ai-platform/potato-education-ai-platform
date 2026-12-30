package com.mpe.platform.identity;

import com.fasterxml.jackson.databind.JsonNode;
import com.mpe.platform.common.error.BusinessException;
import com.mpe.platform.identity.api.dto.LoginRequest;
import com.mpe.platform.identity.api.AuthController;
import com.mpe.platform.identity.application.AuthService;
import com.mpe.platform.support.IntegrationTestSupport;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MvcResult;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class AuthIntegrationTest extends IntegrationTestSupport {
    @Autowired
    private AuthService authService;
    @Autowired
    private JdbcTemplate jdbc;

    @Test
    void loginMeRefreshRotationAndLogoutWork() throws Exception {
        LoginSession session = login("STU12345", "123456", "STUDENT");
        assertThat(session.accessToken()).isNotBlank();
        assertThat(session.refreshCookie().isHttpOnly()).isTrue();

        mockMvc.perform(get("/v1/auth/me").header(HttpHeaders.AUTHORIZATION, session.bearer()))
                .andExpect(status().isOk())
                .andExpect(header().exists("X-Trace-Id"))
                .andExpect(jsonPath("$.code").value("MPE-00-000"))
                .andExpect(jsonPath("$.data.loginName").value("STU12345"))
                .andExpect(jsonPath("$.data.activeRole").value("STUDENT"));

        MvcResult refreshed = mockMvc.perform(post("/v1/auth/refresh")
                        .cookie(new Cookie(AuthController.REFRESH_COOKIE, session.refreshCookie().getValue())))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode refreshRoot = objectMapper.readTree(refreshed.getResponse().getContentAsString());
        String newAccess = refreshRoot.path("data").path("accessToken").asText();
        Cookie newCookie = refreshed.getResponse().getCookie(AuthController.REFRESH_COOKIE);
        assertThat(newAccess).isNotBlank().isNotEqualTo(session.accessToken());
        assertThat(newCookie).isNotNull();
        assertThat(newCookie.getValue()).isNotEqualTo(session.refreshCookie().getValue());

        // 旧的刷新令牌在轮换后不可重放。
        mockMvc.perform(post("/v1/auth/refresh")
                        .cookie(new Cookie(AuthController.REFRESH_COOKIE, session.refreshCookie().getValue())))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("MPE-02-001"));

        // 检测到旧刷新令牌重放后，后继会话也立即被撤销。
        mockMvc.perform(get("/v1/auth/me").header(HttpHeaders.AUTHORIZATION, "Bearer " + newAccess))
                .andExpect(status().isUnauthorized());
        mockMvc.perform(post("/v1/auth/refresh")
                        .cookie(new Cookie(AuthController.REFRESH_COOKIE, newCookie.getValue())))
                .andExpect(status().isUnauthorized());

        // 单独验证正常退出会撤销当前访问令牌和刷新令牌。
        LoginSession second = login("STU12345", "123456", "STUDENT");
        mockMvc.perform(post("/v1/auth/logout")
                        .header(HttpHeaders.AUTHORIZATION, second.bearer())
                        .cookie(second.refreshCookie()))
                .andExpect(status().isOk());

        mockMvc.perform(get("/v1/auth/me").header(HttpHeaders.AUTHORIZATION, second.bearer()))
                .andExpect(status().isUnauthorized());
        mockMvc.perform(post("/v1/auth/refresh")
                        .cookie(second.refreshCookie()))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void wrongRoleAndFiveBadPasswordsAreRejected() throws Exception {
        mockMvc.perform(post("/v1/auth/login").contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "loginName", "STU12345", "password", "123456", "role", "ADMIN"))))
                .andExpect(status().isUnauthorized());

        for (int i = 1; i <= 5; i++) {
            mockMvc.perform(post("/v1/auth/login").contentType(MediaType.APPLICATION_JSON)
                            .content(objectMapper.writeValueAsString(Map.of(
                                    "loginName", "STU67890", "password", "wrong-password", "role", "STUDENT"))))
                    .andExpect(status().isUnauthorized());
        }
        mockMvc.perform(post("/v1/auth/login").contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "loginName", "STU67890", "password", "123456", "role", "STUDENT"))))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.message").value("账号或密码错误"));
    }

    @Test
    void authenticationAndRoleChecksReturnStructuredErrors() throws Exception {
        mockMvc.perform(get("/v1/teacher/classes"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("MPE-02-001"))
                .andExpect(jsonPath("$.traceId").isNotEmpty());

        LoginSession student = login("STU12345", "123456", "STUDENT");
        mockMvc.perform(get("/v1/teacher/classes").header(HttpHeaders.AUTHORIZATION, student.bearer()))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("MPE-02-002"));

        mockMvc.perform(get("/v1/no-such-endpoint").header(HttpHeaders.AUTHORIZATION, student.bearer()))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("MPE-03-404"));
        mockMvc.perform(post("/v1/auth/me").header(HttpHeaders.AUTHORIZATION, student.bearer()))
                .andExpect(status().isMethodNotAllowed())
                .andExpect(jsonPath("$.code").value("MPE-01-405"));
        mockMvc.perform(post("/v1/auth/login").contentType(MediaType.TEXT_PLAIN).content("not-json"))
                .andExpect(status().isUnsupportedMediaType())
                .andExpect(jsonPath("$.code").value("MPE-01-415"));
    }

    @Test
    void concurrentBadPasswordsCannotBypassTheFiveAttemptLock() throws Exception {
        int workers = 8;
        ExecutorService pool = Executors.newFixedThreadPool(workers);
        CountDownLatch ready = new CountDownLatch(workers);
        CountDownLatch start = new CountDownLatch(1);
        List<Future<?>> futures = new ArrayList<>();
        try {
            for (int i = 0; i < workers; i++) {
                futures.add(pool.submit(() -> {
                    ready.countDown();
                    start.await(5, TimeUnit.SECONDS);
                    try {
                        authService.login(new LoginRequest("STU67890", "concurrent-wrong", "STUDENT"));
                    } catch (BusinessException expected) {
                        // 竞争失败尝试均应被拒绝。
                    }
                    return null;
                }));
            }
            assertThat(ready.await(5, TimeUnit.SECONDS)).isTrue();
            start.countDown();
            for (Future<?> future : futures) {
                future.get(15, TimeUnit.SECONDS);
            }
        } finally {
            pool.shutdownNow();
        }
        Map<String, Object> state = jdbc.queryForMap(
                "SELECT failed_login_count, locked_until FROM mpe_account WHERE login_name = 'STU67890'");
        assertThat(((Number) state.get("failed_login_count")).intValue()).isEqualTo(5);
        assertThat(state.get("locked_until")).isNotNull();
        mockMvc.perform(post("/v1/auth/login").contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "loginName", "STU67890", "password", "123456", "role", "STUDENT"))))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.message").value("账号或密码错误"));
    }

    @Test
    void concurrentRefreshWithSameOldTokenLeavesNoUsableSuccessorSession() throws Exception {
        LoginSession original = login("STU12345", "123456", "STUDENT");
        int workers = 2;
        ExecutorService pool = Executors.newFixedThreadPool(workers);
        CountDownLatch ready = new CountDownLatch(workers);
        CountDownLatch start = new CountDownLatch(1);
        List<Future<AuthService.IssuedAuth>> futures = new ArrayList<>();
        try {
            for (int i = 0; i < workers; i++) {
                futures.add(pool.submit(() -> {
                    ready.countDown();
                    start.await(5, TimeUnit.SECONDS);
                    try {
                        return authService.refresh(original.refreshCookie().getValue());
                    } catch (BusinessException expected) {
                        return null;
                    }
                }));
            }
            assertThat(ready.await(5, TimeUnit.SECONDS)).isTrue();
            start.countDown();
            List<AuthService.IssuedAuth> winners = new ArrayList<>();
            for (Future<AuthService.IssuedAuth> future : futures) {
                AuthService.IssuedAuth issued = future.get(15, TimeUnit.SECONDS);
                if (issued != null) {
                    winners.add(issued);
                }
            }
            assertThat(winners).hasSize(1);
            AuthService.IssuedAuth winner = winners.get(0);

            // 后到的重放请求必须看到当前读中的 A→B 替换链，并撤销 B。
            mockMvc.perform(get("/v1/auth/me")
                            .header(HttpHeaders.AUTHORIZATION, "Bearer " + winner.response().accessToken()))
                    .andExpect(status().isUnauthorized());
            mockMvc.perform(post("/v1/auth/refresh")
                            .cookie(new Cookie(AuthController.REFRESH_COOKIE, winner.refreshToken())))
                    .andExpect(status().isUnauthorized());
            mockMvc.perform(get("/v1/auth/me").header(HttpHeaders.AUTHORIZATION, original.bearer()))
                    .andExpect(status().isUnauthorized());
        } finally {
            pool.shutdownNow();
        }
    }

    @Test
    void seededAccountsMustChangePasswordBeforeUsingBff() throws Exception {
        assertThat(jdbc.queryForList("""
                SELECT must_change_password FROM mpe_account
                WHERE login_name IN ('STU12345', 'TEA12345', 'PAR12345', 'admin')
                """, Boolean.class)).containsOnly(true);

        MvcResult firstLogin = mockMvc.perform(post("/v1/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "account", "STU12345", "password", "123456", "role", "student"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.mustChangePassword").value(true))
                .andReturn();
        Cookie access = firstLogin.getResponse().getCookie("mpe_access");
        assertThat(access).isNotNull();
        mockMvc.perform(get("/v1/bff/student/home").cookie(access))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.message").value("首次登录必须先修改初始密码"));
        // 首次改密页面依赖懒加载 JS/CSS；登录 Cookie 不能导致这些静态资源被 403 拦截。
        mockMvc.perform(get("/assets/AccountSetupView-probe.js").cookie(access))
                .andExpect(status().isNotFound());
        mockMvc.perform(get("/assets/AccountSetupView-probe.css").cookie(access))
                .andExpect(status().isNotFound());

        mockMvc.perform(post("/v1/auth/first-password").cookie(access)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "role", "student", "account", "STU12345", "name", "马小薯",
                                "password", "SecurePass#2026"))))
                .andExpect(status().isOk());
        mockMvc.perform(get("/v1/bff/student/home").cookie(access))
                .andExpect(status().isOk());
        mockMvc.perform(post("/v1/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "account", "STU12345", "password", "123456", "role", "student"))))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void passwordChangeRejectsBuiltInInitialPasswordAndCurrentPassword() throws Exception {
        LoginSession session = login("STU12345", "123456", "STUDENT");
        String current = changedPassword("STU12345");
        mockMvc.perform(post("/v1/auth/account").header(HttpHeaders.AUTHORIZATION, session.bearer())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "role", "student", "account", "STU12345", "name", "马小薯",
                                "password", "12345678", "currentPassword", current))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("新密码不能与内置初始密码相同"));
        mockMvc.perform(post("/v1/auth/account").header(HttpHeaders.AUTHORIZATION, session.bearer())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "role", "student", "account", "STU12345", "name", "马小薯",
                                "password", current, "currentPassword", current))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("新密码不能与当前密码相同"));

        MvcResult firstLogin = mockMvc.perform(post("/v1/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "account", "STU67890", "password", "123456", "role", "student"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.mustChangePassword").value(true))
                .andReturn();
        Cookie access = firstLogin.getResponse().getCookie("mpe_access");
        mockMvc.perform(post("/v1/auth/first-password").cookie(access)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "role", "student", "account", "STU67890", "name", "李同学",
                                "password", "12345678"))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("新密码不能与内置初始密码相同"));
        mockMvc.perform(post("/v1/auth/first-password").cookie(access)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "role", "student", "account", "STU67890", "name", "李同学",
                                "password", "123456"))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("新密码不能与内置初始密码相同"));
        mockMvc.perform(post("/v1/auth/first-password").cookie(access)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "role", "student", "account", "STU67890", "name", "李同学",
                                "password", "NewPassword#2026"))))
                .andExpect(status().isOk());
    }

    @Test
    void accountSettingsAllowUpdatingWithoutReenteringLoginName() throws Exception {
        LoginSession session = login("STU12345", "123456", "STUDENT");
        mockMvc.perform(post("/v1/auth/account").header(HttpHeaders.AUTHORIZATION, session.bearer())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "role", "student", "account", "", "name", "马小薯新名",
                                "password", "SecondPassword#2026",
                                "currentPassword", changedPassword("STU12345")))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.name").value("马小薯新名"))
                .andExpect(jsonPath("$.data.passwordChanged").value(true));
        Map<String, Object> row = jdbc.queryForMap("""
                SELECT login_name, display_name, must_change_password FROM mpe_account WHERE id = ?
                """, session.accountId());
        assertThat(row.get("login_name")).isEqualTo("STU12345");
        assertThat(row.get("display_name")).isEqualTo("马小薯新名");
    }

    @Test
    void browserSecurityHeadersAndChineseContentLanguageArePresent() throws Exception {
        mockMvc.perform(get("/actuator/health"))
                .andExpect(status().isOk())
                .andExpect(header().string("Content-Security-Policy",
                        org.hamcrest.Matchers.containsString("default-src 'self'")))
                .andExpect(header().string("Referrer-Policy", "no-referrer"))
                .andExpect(header().string("Permissions-Policy",
                        org.hamcrest.Matchers.containsString("camera=(self)")))
                .andExpect(header().string("Content-Language", "zh-CN"));
    }
}
