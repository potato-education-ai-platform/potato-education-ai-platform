package com.mpe.platform.support;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.mpe.platform.identity.infrastructure.DemoDataSeeder;
import jakarta.servlet.http.Cookie;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.BeforeEach;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import java.util.Locale;
import java.util.Map;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
public abstract class IntegrationTestSupport {
    @Autowired
    protected MockMvc mockMvc;
    @Autowired
    protected ObjectMapper objectMapper;
    @Autowired
    protected Flyway flyway;
    @Autowired
    protected DemoDataSeeder seeder;

    @BeforeEach
    void resetDatabase() {
        flyway.clean();
        flyway.migrate();
        seeder.seedDemoData();
    }

    protected LoginSession login(String loginName, String password, String role) throws Exception {
        MvcResult result = performLogin(loginName, password, role);
        if (result.getResponse().getStatus() == 401) {
            String replacement = changedPassword(loginName);
            if (!replacement.equals(password)) {
                result = performLogin(loginName, replacement, role);
            }
        }
        if (result.getResponse().getStatus() != 200) {
            throw new AssertionError("login failed: " + result.getResponse().getContentAsString());
        }
        JsonNode root = objectMapper.readTree(result.getResponse().getContentAsString());
        JsonNode data = root.path("data");
        String accessToken = data.path("accessToken").asText();
        if (data.path("mustChangePassword").asBoolean()) {
            // 种子账号现在强制首次改密；普通业务测试先通过真实接口完成这一步，再返回可用的登录会话。
            MvcResult changed = mockMvc.perform(post("/v1/auth/first-password")
                            .header("Authorization", "Bearer " + accessToken)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(objectMapper.writeValueAsString(Map.of(
                                    "role", data.path("role").asText().toLowerCase(Locale.ROOT),
                                    "account", loginName,
                                    "name", data.path("name").asText(),
                                    "password", changedPassword(loginName)))))
                    .andReturn();
            if (changed.getResponse().getStatus() != 200) {
                throw new AssertionError("first-password failed: " + changed.getResponse().getContentAsString());
            }
        }
        Cookie refreshCookie = result.getResponse().getCookie("mpe_refresh");
        if (refreshCookie == null) {
            throw new AssertionError("login did not return mpe_refresh cookie");
        }
        return new LoginSession(accessToken, refreshCookie, data.path("account").path("id").asLong(),
                data.path("account").path("loginName").asText());
    }

    private MvcResult performLogin(String loginName, String password, String role) throws Exception {
        return mockMvc.perform(post("/v1/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "loginName", loginName, "password", password, "role", role))))
                .andReturn();
    }

    protected static String changedPassword(String loginName) {
        return "MpeTest!" + loginName + "#2026";
    }

    public record LoginSession(String accessToken, Cookie refreshCookie, long accountId, String loginName) {
        public String bearer() {
            return "Bearer " + accessToken;
        }
    }
}
