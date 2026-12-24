package com.mpe.platform.identity;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.mpe.platform.identity.infrastructure.DemoDataSeeder;
import com.mpe.platform.identity.security.LoginRateLimiter;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import java.net.URI;
import java.util.Map;

import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.matchesPattern;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest(properties = {
        "mpe.security.login-rate-limit.max-attempts-per-window=3",
        "mpe.security.login-rate-limit.window-seconds=60",
        "mpe.security.cors-allowed-origins[0]=http://localhost:5173"
})
@AutoConfigureMockMvc
@ActiveProfiles("test")
class LoginRateLimitIntegrationTest {
    @Autowired
    private MockMvc mockMvc;
    @Autowired
    private ObjectMapper objectMapper;
    @Autowired
    private Flyway flyway;
    @Autowired
    private DemoDataSeeder seeder;
    @Autowired
    private LoginRateLimiter limiter;

    @BeforeEach
    void reset() {
        limiter.clear();
        flyway.clean();
        flyway.migrate();
        seeder.seedDemoData();
    }

    @AfterEach
    void clearLimiter() {
        limiter.clear();
    }

    @Test
    void repeatedLoginAttemptsFromOneSourceReturn429WithRetryAfterAndOtherSourceIsAllowed() throws Exception {
        // 先证明编码路径确实由 MVC 映射到同一登录控制器。
        mockMvc.perform(loginAt("/v1/auth/%6cogin", "STU12345", "123456", "STUDENT")
                        .with(remoteAddress("127.0.0.3")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.mustChangePassword").value(true));

        for (int attempt = 0; attempt < 3; attempt++) {
            mockMvc.perform(login("RATE-LIMIT-PROBE", "wrong-password", "STUDENT"))
                    .andExpect(status().isUnauthorized());
        }

        mockMvc.perform(login("STU12345", "123456", "STUDENT"))
                .andExpect(status().isTooManyRequests())
                .andExpect(header().string("Retry-After", matchesPattern("\\d+")))
                .andExpect(header().string("Cache-Control", "no-store"))
                .andExpect(header().string("Content-Security-Policy",
                        containsString("default-src 'self'")))
                .andExpect(jsonPath("$.code").value("MPE-02-003"))
                .andExpect(jsonPath("$.message", containsString("秒后重试")))
                .andExpect(jsonPath("$.data").doesNotExist());

        // 编码后的等价登录路径仍必须落入同一个来源限速桶。
        for (String encodedPath : new String[]{"/v1/auth/%6cogin", "/v1/auth/l%6fgin"}) {
            mockMvc.perform(loginAt(encodedPath, "STU12345", "123456", "STUDENT"))
                    .andExpect(status().isTooManyRequests())
                    .andExpect(jsonPath("$.code").value("MPE-02-003"));
        }

        // 同源/白名单跨源请求的 429 也带 CORS 安全头。
        mockMvc.perform(login("STU12345", "123456", "STUDENT")
                        .header("Origin", "http://localhost:5173"))
                .andExpect(status().isTooManyRequests())
                .andExpect(header().string("Access-Control-Allow-Origin", "http://localhost:5173"))
                .andExpect(header().string("Content-Security-Policy",
                        containsString("default-src 'self'")));

        // 非登录认证路径不受该来源登录桶影响。
        mockMvc.perform(post("/v1/auth/refresh"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("MPE-02-001"));

        mockMvc.perform(login("STU12345", "123456", "STUDENT")
                        .with(remoteAddress("127.0.0.2")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.mustChangePassword").value(true));
    }

    private MockHttpServletRequestBuilder login(String account, String password, String role) throws Exception {
        return loginAt("/v1/auth/login", account, password, role);
    }

    private MockHttpServletRequestBuilder loginAt(String path, String account, String password, String role)
            throws Exception {
        return post(URI.create(path))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "account", account, "password", password, "role", role)));
    }

    private org.springframework.test.web.servlet.request.RequestPostProcessor remoteAddress(String address) {
        return request -> {
            request.setRemoteAddr(address);
            return request;
        };
    }
}
