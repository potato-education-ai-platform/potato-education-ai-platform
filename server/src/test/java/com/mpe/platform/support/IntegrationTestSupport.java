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

import java.util.Map;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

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
        MvcResult result = mockMvc.perform(post("/v1/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "loginName", loginName, "password", password, "role", role))))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode root = objectMapper.readTree(result.getResponse().getContentAsString());
        JsonNode data = root.path("data");
        String accessToken = data.path("accessToken").asText();
        Cookie refreshCookie = result.getResponse().getCookie("mpe_refresh");
        if (refreshCookie == null) {
            throw new AssertionError("login did not return mpe_refresh cookie");
        }
        return new LoginSession(accessToken, refreshCookie, data.path("account").path("id").asLong(),
                data.path("account").path("loginName").asText());
    }

    public record LoginSession(String accessToken, Cookie refreshCookie, long accountId, String loginName) {
        public String bearer() {
            return "Bearer " + accessToken;
        }
    }
}

