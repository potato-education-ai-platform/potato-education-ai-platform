package com.mpe.platform.identity;

import com.fasterxml.jackson.databind.JsonNode;
import com.mpe.platform.identity.api.AuthController;
import com.mpe.platform.support.IntegrationTestSupport;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MvcResult;

import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class AuthIntegrationTest extends IntegrationTestSupport {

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

        mockMvc.perform(get("/v1/auth/me").header(HttpHeaders.AUTHORIZATION, "Bearer " + newAccess))
                .andExpect(status().isOk());

        mockMvc.perform(post("/v1/auth/logout")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + newAccess)
                        .cookie(new Cookie(AuthController.REFRESH_COOKIE, newCookie.getValue())))
                .andExpect(status().isOk());

        mockMvc.perform(get("/v1/auth/me").header(HttpHeaders.AUTHORIZATION, "Bearer " + newAccess))
                .andExpect(status().isUnauthorized());
        mockMvc.perform(post("/v1/auth/refresh")
                        .cookie(new Cookie(AuthController.REFRESH_COOKIE, newCookie.getValue())))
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
                .andExpect(jsonPath("$.message").value("账号暂时被锁定，请稍后再试"));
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
    }
}

