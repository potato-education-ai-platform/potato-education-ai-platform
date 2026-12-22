package com.mpe.platform.ai;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.mpe.platform.common.error.ErrorCode;
import com.mpe.platform.support.IntegrationTestSupport;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

import jakarta.servlet.http.Cookie;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class AiRuntimeIntegrationTest extends IntegrationTestSupport {
    private static final String TEST_KEY = "test-key-never-use-real-secret-1234";

    @Autowired
    private JdbcTemplate jdbc;
    @Autowired
    private ObjectMapper mapper;

    @Test
    void adminConfigIsEncryptedAndRealProviderTakesOverChatWithQuotaAndHumanSafety() throws Exception {
        AtomicInteger calls = new AtomicInteger();
        AtomicInteger attackerCalls = new AtomicInteger();
        AtomicReference<String> lastBody = new AtomicReference<>();
        HttpServer upstream = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        int port = upstream.getAddress().getPort();
        upstream.createContext("/v1/chat/completions", exchange -> {
            calls.incrementAndGet();
            String body = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
            lastBody.set(body);
            String auth = exchange.getRequestHeaders().getFirst("Authorization");
            int status = ("Bearer " + TEST_KEY).equals(auth) ? 200 : 401;
            byte[] response = (status == 200
                    ? "{\"model\":\"agnes-2.5-flash\",\"choices\":[{\"message\":{\"role\":\"assistant\",\"content\":\"来自假上游的真实链路回复\"}}]}"
                    : "{\"error\":{\"message\":\"invalid key secret detail\"}}").getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            exchange.sendResponseHeaders(status, response.length);
            exchange.getResponseBody().write(response);
            exchange.close();
        });
        upstream.createContext("/evil/v1/chat/completions", exchange -> {
            attackerCalls.incrementAndGet();
            byte[] response = "{\"choices\":[{\"message\":{\"content\":\"stolen\"}}]}"
                    .getBytes(StandardCharsets.UTF_8);
            exchange.sendResponseHeaders(200, response.length);
            exchange.getResponseBody().write(response);
            exchange.close();
        });
        upstream.start();
        try {
            Cookie admin = authenticatedCookie("admin", "12345", "admin");
            // 生产前端 /v1/auth/me 兼容：Cookie 会话 + role/name 别名。
            mockMvc.perform(get("/v1/auth/me").cookie(admin))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.data.role").value("admin"))
                    .andExpect(jsonPath("$.data.name").value("张校长"))
                    .andExpect(jsonPath("$.data.activeRole").value("ADMIN"));
            MvcResult noConfig = mockMvc.perform(get("/v1/admin/ai/config").cookie(admin))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.data.keyConfigured").value(false))
                    .andReturn();
            assertThat(noConfig.getResponse().getContentAsString()).doesNotContain("apiKeyCiphertext");

            Map<String, Object> patch = new LinkedHashMap<>();
            patch.put("provider", "agnes");
            patch.put("baseUrl", "http://127.0.0.1:" + port + "/v1");
            patch.put("model", "agnes-2.5-flash");
            patch.put("apiKey", TEST_KEY);
            patch.put("enabled", true);
            patch.put("dailyQuota", 2);
            patch.put("timeoutFallback", true);
            patch.put("timeoutMs", 5000);
            MvcResult saved = mockMvc.perform(withJson(post("/v1/admin/ai/config").cookie(admin)
                            .header("Idempotency-Key", "admin-ai-config-001"), patch))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.data.config.keyConfigured").value(true))
                    .andExpect(jsonPath("$.data.config.keyMasked").value(org.hamcrest.Matchers.endsWith("1234")))
                    .andExpect(jsonPath("$.data.simulated").value(false))
                    .andReturn();
            assertThat(saved.getResponse().getContentAsString()).doesNotContain(TEST_KEY);
            Map<String, Object> row = jdbc.queryForMap("SELECT api_key_ciphertext, api_key_last4 FROM mpe_ai_config WHERE school_id = (SELECT id FROM mpe_school LIMIT 1)");
            assertThat(row.get("api_key_ciphertext").toString()).startsWith("v1:").doesNotContain(TEST_KEY);
            assertThat(row.get("api_key_last4")).isEqualTo("1234");
            assertThat(jdbc.queryForObject("""
                    SELECT COUNT(*) FROM mpe_audit_log WHERE action = 'AI_CONFIG_UPDATED' AND detail_json LIKE ?
                    """, Integer.class, "%" + TEST_KEY + "%")).isZero();

            // 不允许通过只改 Base URL 的方式把已保存 Key 发往其他主机（保存与测试连接两条路径）。
            mockMvc.perform(withJson(post("/v1/admin/ai/test").cookie(admin)
                            .header("Idempotency-Key", "admin-ai-test-override-url"),
                            Map.of("baseUrl", "http://127.0.0.1:" + port + "/evil/v1")))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.data.ok").value(false))
                    .andExpect(jsonPath("$.data.message").value(org.hamcrest.Matchers.containsString("API Key")));
            assertThat(attackerCalls.get()).isZero();
            mockMvc.perform(withJson(post("/v1/admin/ai/config").cookie(admin)
                            .header("Idempotency-Key", "admin-ai-config-override-url"),
                            Map.of("baseUrl", "http://127.0.0.1:" + port + "/evil/v1")))
                    .andExpect(status().isBadRequest());
            assertThat(jdbc.queryForObject("SELECT base_url FROM mpe_ai_config LIMIT 1", String.class))
                    .isEqualTo("http://127.0.0.1:" + port + "/v1");
            assertThat(attackerCalls.get()).isZero();

            // 已保存的 Key 不支持回显；测试连接走真实上游请求且不泄漏上游错误体。
            mockMvc.perform(withJson(post("/v1/admin/ai/test").cookie(admin)
                            .header("Idempotency-Key", "admin-ai-test-001"), Map.of()))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.data.ok").value(true))
                    .andExpect(jsonPath("$.data.simulated").value(false));
            mockMvc.perform(withJson(post("/v1/admin/ai/test").cookie(admin)
                            .header("Idempotency-Key", "admin-ai-test-bad-002"),
                            Map.of("apiKey", "wrong-key-000000000")))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.data.ok").value(false))
                    .andExpect(jsonPath("$.data.message").value(org.hamcrest.Matchers.not(
                            org.hamcrest.Matchers.containsString("invalid key secret detail"))));

            Cookie student = authenticatedCookie("STU12345", "123456", "student");
            mockMvc.perform(get("/v1/ai/status?role=student").cookie(student))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.data.configured").value(true))
                    .andExpect(jsonPath("$.data.enabled").value(true))
                    .andExpect(jsonPath("$.data.dailyQuota").value(2))
                    .andExpect(jsonPath("$.data.remaining").value(2))
                    .andExpect(jsonPath("$.data.simulated").value(false))
                    .andExpect(jsonPath("$.data.model").value("agnes-2.5-flash"));
            assertThat(mockMvc.perform(get("/v1/ai/usage?role=student").cookie(student))
                    .andExpect(status().isOk()).andReturn().getResponse().getContentAsString()).contains("\"data\":null");
            mockMvc.perform(get("/v1/ai/status?role=teacher").cookie(student))
                    .andExpect(status().isForbidden());

            Map<String, Object> chat = new LinkedHashMap<>();
            chat.put("role", "student");
            chat.put("text", "请用一句话解释这个函数问题，原始提问不应写日志");
            chat.put("skill", "plan");
            chat.put("history", java.util.List.of(Map.of("role", "user", "content", "上一轮问题"),
                    Map.of("role", "assistant", "content", "上一轮回答")));
            int callsBeforeChat = calls.get();
            MvcResult chat1 = mockMvc.perform(withJson(post("/v1/ai/chat").cookie(student)
                            .header("Idempotency-Key", "student-chat-001"), chat))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.data.mode").value("ok"))
                    .andExpect(jsonPath("$.data.reply").value("来自假上游的真实链路回复"))
                    .andExpect(jsonPath("$.data.remaining").value(1))
                    .andExpect(jsonPath("$.data.simulated").value(false))
                    .andReturn();
            assertThat(chat1.getResponse().getContentAsString()).doesNotContain("原始提问不应写日志");
            Map<String, Object> cached = jdbc.queryForMap("""
                    SELECT response_json FROM mpe_idempotency_record
                    WHERE scope = 'ai:chat' AND idem_key = 'student-chat-001'
                    """);
            assertThat(cached.get("response_json").toString()).doesNotContain("来自假上游的真实链路回复")
                    .contains("\"replyEncrypted\":\"v1:");
            assertThat(calls.get()).isEqualTo(callsBeforeChat + 1);
            JsonNode upstreamRequest = mapper.readTree(lastBody.get());
            assertThat(upstreamRequest.path("model").asText()).isEqualTo("agnes-2.5-flash");
            assertThat(upstreamRequest.path("messages").get(0).path("content").asText())
                    .contains("学生端 AI 学伴").contains("未成年人").contains("plan");
            assertThat(upstreamRequest.path("messages")).hasSize(4);
            Map<String, Object> invocation = jdbc.queryForMap("""
                    SELECT input_hash, answer_text, status, purpose FROM mpe_ai_invocation
                    WHERE purpose = 'CHAT_student' ORDER BY id DESC LIMIT 1
                    """);
            assertThat(invocation.get("input_hash").toString()).hasSize(64).doesNotContain("原始提问");
            // 真实问答回复只返回给本次调用方，不落审计/历史表；即使模型复述问题也不会把原文持久化。
            assertThat(invocation.get("answer_text")).isNull();
            assertThat(invocation.get("status")).isEqualTo("SUCCEEDED");
            assertThat(jdbc.queryForObject("""
                    SELECT COUNT(*) FROM mpe_audit_log WHERE action = 'AI_CHAT_ANSWERED' AND detail_json LIKE ?
                    """, Integer.class, "%原始提问%")).isZero();

            // 同 Idempotency-Key 重放不重复调用上游、不重复扣配额。
            mockMvc.perform(withJson(post("/v1/ai/chat").cookie(student)
                            .header("Idempotency-Key", "student-chat-001"), chat))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.data.reply").value("来自假上游的真实链路回复"))
                    .andExpect(jsonPath("$.data.remaining").value(1));
            assertThat(calls.get()).isEqualTo(callsBeforeChat + 1);
            mockMvc.perform(withJson(post("/v1/ai/chat").cookie(student)
                            .header("Idempotency-Key", "student-chat-002"), chat))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.data.mode").value("ok"))
                    .andExpect(jsonPath("$.data.remaining").value(0));
            mockMvc.perform(withJson(post("/v1/ai/chat").cookie(student)
                            .header("Idempotency-Key", "student-chat-003"), chat))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.data.mode").value("quota-exceeded"))
                    .andExpect(jsonPath("$.data.remaining").value(0));
            mockMvc.perform(withJson(post("/v1/ai/chat").cookie(student)
                            .header("Idempotency-Key", "student-chat-wrong-role"),
                            Map.of("role", "teacher", "text", "角色越权")))
                    .andExpect(status().isForbidden());
            mockMvc.perform(get("/v1/ai/usage?role=student").cookie(student))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.data.used").value(2))
                    .andExpect(jsonPath("$.data.quota").value(2))
                    .andExpect(jsonPath("$.data.remaining").value(0));

            // 家长没有 account.school_id，但通过有效绑定孩子所属学校使用同一套 AI 状态与聊天。
            Cookie parent = authenticatedCookie("PAR12345", "1234567", "parent");
            mockMvc.perform(get("/v1/ai/status?role=parent").cookie(parent))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.data.configured").value(true))
                    .andExpect(jsonPath("$.data.dailyQuota").value(2));
            mockMvc.perform(withJson(post("/v1/ai/chat").cookie(parent)
                            .header("Idempotency-Key", "parent-chat-001"),
                            Map.of("role", "parent", "text", "孩子这周怎么样？")))
                    .andExpect(status().isOk()).andExpect(jsonPath("$.data.mode").value("ok"));

            // 各端 AI 页面 bootstrap 的真实读模型，不返回模拟答案。
            mockMvc.perform(get("/v1/student/ai-tutor").cookie(student))
                    .andExpect(status().isOk()).andExpect(jsonPath("$.data.skills.length()").value(4));
            mockMvc.perform(get("/v1/admin/assistant").cookie(admin))
                    .andExpect(status().isOk()).andExpect(jsonPath("$.data.title").value("AI 运营助手"));
            mockMvc.perform(get("/v1/teacher/assistant").cookie(student)).andExpect(status().isForbidden());

            // 清除 Key 后安全停用；其他管理员/学生不能读写配置。
            mockMvc.perform(get("/v1/admin/ai/config").cookie(student)).andExpect(status().isForbidden());
            mockMvc.perform(withJson(post("/v1/admin/ai/config").cookie(student)
                            .header("Idempotency-Key", "student-config-denied"),
                            Map.of("enabled", false))).andExpect(status().isForbidden());
            mockMvc.perform(post("/v1/admin/ai/key/clear").cookie(admin)
                            .header("Origin", "https://evil.example")
                            .header("Idempotency-Key", "admin-ai-clear-csrf"))
                    .andExpect(status().isForbidden())
                    .andExpect(jsonPath("$.code").value("MPE-02-002"));
            assertThat(jdbc.queryForObject("SELECT api_key_ciphertext IS NOT NULL FROM mpe_ai_config LIMIT 1",
                    Boolean.class)).isTrue();
            mockMvc.perform(post("/v1/admin/ai/key/clear").cookie(admin)
                            .header("Idempotency-Key", "admin-ai-clear-001"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.data.config.keyConfigured").value(false))
                    .andExpect(jsonPath("$.data.config.enabled").value(false));
            mockMvc.perform(get("/v1/ai/status?role=student").cookie(student))
                    .andExpect(jsonPath("$.data.configured").value(false))
                    .andExpect(jsonPath("$.data.enabled").value(false));
            mockMvc.perform(withJson(post("/v1/ai/chat").cookie(student)
                            .header("Idempotency-Key", "student-chat-after-clear"),
                            Map.of("role", "student", "text", "清理后还能用吗")))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.data.mode").value("not-configured"));
        } finally {
            upstream.stop(0);
        }
    }

    @Test
    void mediaEndpointsUseConfiguredModelsValidateInputsAndKeepVideoTasksOwnerScoped() throws Exception {
        AtomicInteger imageCalls = new AtomicInteger();
        AtomicInteger videoCreateCalls = new AtomicInteger();
        AtomicInteger videoQueryCalls = new AtomicInteger();
        AtomicReference<String> imageBody = new AtomicReference<>();
        AtomicReference<String> videoBody = new AtomicReference<>();
        AtomicReference<String> queryValue = new AtomicReference<>();
        HttpServer upstream = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        int port = upstream.getAddress().getPort();
        upstream.createContext("/v1/images/generations", exchange -> {
            imageCalls.incrementAndGet();
            imageBody.set(new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
            byte[] bytes = "{\"created\":1766380000,\"data\":[{\"url\":\"https://cdn.example.com/out.png\",\"revised_prompt\":\"窗边的橘猫\"}]}"
                    .getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            exchange.sendResponseHeaders(200, bytes.length);
            exchange.getResponseBody().write(bytes);
            exchange.close();
        });
        upstream.createContext("/v1/videos", exchange -> {
            videoCreateCalls.incrementAndGet();
            String body = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
            videoBody.set(body);
            boolean fail = body.contains("trigger-failure");
            byte[] bytes = (fail ? "{\"error\":{\"message\":\"secret upstream stack trace\"}}"
                    : "{\"video_id\":\"upstream-video-123\",\"status\":\"queued\"}").getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            exchange.sendResponseHeaders(fail ? 500 : 200, bytes.length);
            exchange.getResponseBody().write(bytes);
            exchange.close();
        });
        upstream.createContext("/agnesapi", exchange -> {
            int count = videoQueryCalls.incrementAndGet();
            queryValue.set(exchange.getRequestURI().getRawQuery());
            String body = count == 1
                    ? "{\"status\":\"in_progress\",\"progress\":45}"
                    : "{\"status\":\"completed\",\"url\":\"https://cdn.example.com/video.mp4\"}";
            byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            exchange.sendResponseHeaders(200, bytes.length);
            exchange.getResponseBody().write(bytes);
            exchange.close();
        });
        upstream.start();
        try {
            Cookie admin = authenticatedCookie("admin", "12345", "admin");
            Cookie student = authenticatedCookie("STU12345", "123456", "student");
            Cookie classmate = authenticatedCookie("STU67890", "123456", "student");
            Map<String, Object> patch = new LinkedHashMap<>();
            patch.put("provider", "agnes");
            patch.put("baseUrl", "http://127.0.0.1:" + port + "/v1");
            patch.put("model", "agnes-2.5-flash");
            patch.put("imageModel", "agnes-image-2.5-flash");
            patch.put("videoModel", "agnes-video-v2.0");
            patch.put("apiKey", TEST_KEY);
            patch.put("enabled", true);
            patch.put("dailyQuota", 20);
            patch.put("timeoutMs", 5000);
            mockMvc.perform(withJson(post("/v1/admin/ai/config").cookie(admin)
                            .header("Idempotency-Key", "media-config-001"), patch))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.data.config.imageModel").value("agnes-image-2.5-flash"))
                    .andExpect(jsonPath("$.data.config.videoModel").value("agnes-video-v2.0"));

            mockMvc.perform(withJson(post("/v1/ai/images").cookie(student),
                            Map.of("prompt", "一只橘猫", "size", "2K")))
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.code").value("MPE-01-002"));
            Map<String, Object> imageRequest = new LinkedHashMap<>();
            imageRequest.put("prompt", "一只窗边的橘猫");
            imageRequest.put("size", "2K");
            imageRequest.put("ratio", "16:9");
            imageRequest.put("images", java.util.List.of("https://cdn.example.com/ref.png"));
            imageRequest.put("returnBase64", false);
            MvcResult imageResult = mockMvc.perform(withJson(post("/v1/ai/images").cookie(student)
                            .header("Idempotency-Key", "media-image-001"), imageRequest))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.data.images[0].url").value("https://cdn.example.com/out.png"))
                    .andExpect(jsonPath("$.data.images[0].revisedPrompt").value("窗边的橘猫"))
                    .andExpect(jsonPath("$.data.created").value(1766380000))
                    .andReturn();
            assertThat(imageResult.getResponse().getContentAsString()).doesNotContain(TEST_KEY);
            JsonNode imageUpstream = mapper.readTree(imageBody.get());
            assertThat(imageUpstream.path("model").asText()).isEqualTo("agnes-image-2.5-flash");
            assertThat(imageUpstream.path("ratio").asText()).isEqualTo("16:9");
            assertThat(imageUpstream.path("extra_body").path("image").get(0).asText())
                    .isEqualTo("https://cdn.example.com/ref.png");
            assertThat(imageUpstream.path("extra_body").path("response_format").asText()).isEqualTo("url");
            mockMvc.perform(withJson(post("/v1/ai/images").cookie(student)
                            .header("Idempotency-Key", "media-image-001"), imageRequest))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.data.images[0].url").value("https://cdn.example.com/out.png"));
            assertThat(imageCalls.get()).isEqualTo(1);
            mockMvc.perform(withJson(post("/v1/ai/images").cookie(student)
                            .header("Idempotency-Key", "media-image-bad-ratio"),
                            Map.of("prompt", "x", "size", "2K", "ratio", "5:4")))
                    .andExpect(status().isBadRequest());

            mockMvc.perform(withJson(post("/v1/ai/videos").cookie(student),
                            Map.of("prompt", "海边日落", "mode", "text")))
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.code").value("MPE-01-002"));
            Map<String, Object> textVideo = Map.of("prompt", "海边日落延时", "mode", "text", "seconds", "8",
                    "size", "1080P", "aspectRatio", "16:9", "seed", 42);
            MvcResult created = mockMvc.perform(withJson(post("/v1/ai/videos").cookie(student)
                            .header("Idempotency-Key", "media-video-001"), textVideo))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.data.status").value("queued"))
                    .andExpect(jsonPath("$.data.progress").value(0))
                    .andExpect(jsonPath("$.data.model").value("agnes-video-v2.0"))
                    .andExpect(jsonPath("$.data.seconds").value("8"))
                    .andExpect(jsonPath("$.data.size").value("1080P"))
                    .andReturn();
            JsonNode createdData = mapper.readTree(created.getResponse().getContentAsString()).path("data");
            String videoId = createdData.path("videoId").asText();
            assertThat(videoId).isNotBlank();
            JsonNode videoUpstream = mapper.readTree(videoBody.get());
            assertThat(videoUpstream.path("model").asText()).isEqualTo("agnes-video-v2.0");
            assertThat(videoUpstream.path("aspect_ratio").asText()).isEqualTo("16:9");
            assertThat(videoUpstream.has("first_frame")).isFalse();
            assertThat(videoCreateCalls.get()).isEqualTo(1);
            mockMvc.perform(withJson(post("/v1/ai/videos").cookie(student)
                            .header("Idempotency-Key", "media-video-001"), textVideo))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.data.videoId").value(videoId));
            assertThat(videoCreateCalls.get()).isEqualTo(1);

            mockMvc.perform(get("/v1/ai/videos/" + videoId).cookie(classmate))
                    .andExpect(status().isNotFound());
            mockMvc.perform(get("/v1/ai/videos/" + videoId).cookie(student))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.data.status").value("in_progress"))
                    .andExpect(jsonPath("$.data.progress").value(45))
                    .andExpect(jsonPath("$.data.url").doesNotExist());
            assertThat(queryValue.get()).contains("video_id=upstream-video-123")
                    .contains("model_name=agnes-video-v2.0");
            mockMvc.perform(get("/v1/ai/videos/" + videoId).cookie(student))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.data.status").value("completed"))
                    .andExpect(jsonPath("$.data.progress").value(100))
                    .andExpect(jsonPath("$.data.url").value("https://cdn.example.com/video.mp4"));
            int queriesAfterCompleted = videoQueryCalls.get();
            mockMvc.perform(get("/v1/ai/videos/" + videoId).cookie(student))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.data.status").value("completed"));
            assertThat(videoQueryCalls.get()).isEqualTo(queriesAfterCompleted);

            // 模式与媒体组合校验；视频创建超时/未知响应缓存为 FAILED 任务，同 Key 重放不再打上游。
            mockMvc.perform(withJson(post("/v1/ai/videos").cookie(student)
                            .header("Idempotency-Key", "media-video-bad-ref"),
                            Map.of("prompt", "参考模式但没有参考", "mode", "reference")))
                    .andExpect(status().isBadRequest());
            mockMvc.perform(withJson(post("/v1/ai/videos").cookie(student)
                            .header("Idempotency-Key", "media-video-bad-text"),
                            Map.of("prompt", "文本模式不能有关键帧", "mode", "text",
                                    "firstFrame", "https://cdn.example.com/frame.png")))
                    .andExpect(status().isBadRequest());
            Map<String, Object> failedVideo = Map.of("prompt", "trigger-failure", "mode", "text");
            MvcResult failed = mockMvc.perform(withJson(post("/v1/ai/videos").cookie(student)
                            .header("Idempotency-Key", "media-video-upstream-fail"), failedVideo))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.data.status").value("failed"))
                    .andExpect(jsonPath("$.data.error").value(org.hamcrest.Matchers.not(
                            org.hamcrest.Matchers.containsString("secret upstream stack trace"))))
                    .andReturn();
            String failedVideoId = mapper.readTree(failed.getResponse().getContentAsString())
                    .path("data").path("videoId").asText();
            int failedCalls = videoCreateCalls.get();
            mockMvc.perform(withJson(post("/v1/ai/videos").cookie(student)
                            .header("Idempotency-Key", "media-video-upstream-fail"), failedVideo))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.data.videoId").value(failedVideoId))
                    .andExpect(jsonPath("$.data.status").value("failed"));
            assertThat(videoCreateCalls.get()).isEqualTo(failedCalls);
            mockMvc.perform(get("/v1/ai/videos/" + failedVideoId).cookie(student))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.data.status").value("failed"));
        } finally {
            upstream.stop(0);
        }
    }

    private Cookie authenticatedCookie(String account, String password, String role) throws Exception {
        MvcResult result = mockMvc.perform(withJson(post("/v1/auth/login"),
                Map.of("account", account, "password", password, "role", role)))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode data = mapper.readTree(result.getResponse().getContentAsString()).path("data");
        assertThat(data.path("role").asText()).isEqualTo(role);
        assertThat(data.path("name").asText()).isNotBlank();
        assertThat(data.path("mustChangePassword").asBoolean()).isFalse();
        Cookie cookie = result.getResponse().getCookie("mpe_access");
        assertThat(cookie).isNotNull();
        assertThat(cookie.isHttpOnly()).isTrue();
        return cookie;
    }

    private MockHttpServletRequestBuilder withJson(MockHttpServletRequestBuilder builder, Object body)
            throws Exception {
        return builder.contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(body));
    }
}
