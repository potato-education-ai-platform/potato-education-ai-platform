package com.mpe.platform.ai.gateway;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.mpe.platform.ai.config.AiUpstreamException;
import com.mpe.platform.ai.config.AiUrlPolicy;
import com.mpe.platform.common.error.ErrorCode;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.net.http.HttpTimeoutException;
import java.nio.charset.StandardCharsets;
import java.time.Duration;

@Component
public class AiUpstreamClient {
    private final ObjectMapper objectMapper;
    private final AiUrlPolicy urlPolicy;
    private final HttpClient httpClient;

    public AiUpstreamClient(ObjectMapper objectMapper, AiUrlPolicy urlPolicy) {
        this.objectMapper = objectMapper;
        this.urlPolicy = urlPolicy;
        this.httpClient = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(5))
                .followRedirects(HttpClient.Redirect.NEVER)
                .build();
    }

    public ChatCompletion chat(String baseUrl, String apiKey, String model, ArrayNode messages, int timeoutMs) {
        String normalizedBase = urlPolicy.normalizeBaseUrl(baseUrl);
        ObjectNode body = objectMapper.createObjectNode();
        body.put("model", model);
        body.set("messages", messages);
        body.put("stream", false);
        JsonNode response = postJson(normalizedBase + "/chat/completions", apiKey, body, timeoutMs);
        JsonNode choices = response.path("choices");
        if (!choices.isArray() || choices.isEmpty()) {
            throw new AiUpstreamException(ErrorCode.AI_DEGRADED, "INVALID_RESPONSE",
                    "AI 服务返回格式异常，请稍后重试");
        }
        JsonNode contentNode = choices.get(0).path("message").path("content");
        String content = contentNode.isTextual() ? contentNode.asText() : extractTextBlocks(contentNode);
        if (content == null || content.isBlank()) {
            throw new AiUpstreamException(ErrorCode.AI_DEGRADED, "EMPTY_RESPONSE",
                    "AI 没有返回有效内容，请稍后重试");
        }
        String actualModel = response.path("model").isTextual() && !response.path("model").asText().isBlank()
                ? response.path("model").asText() : model;
        return new ChatCompletion(content.trim(), actualModel);
    }

    public JsonNode generateImages(String baseUrl, String apiKey, String model, JsonNode payload, int timeoutMs) {
        String normalizedBase = urlPolicy.normalizeBaseUrl(baseUrl);
        ObjectNode body = payload.deepCopy();
        body.put("model", model);
        return postJson(normalizedBase + "/images/generations", apiKey, body, timeoutMs);
    }

    public JsonNode createVideo(String baseUrl, String apiKey, String model, JsonNode payload, int timeoutMs) {
        String normalizedBase = urlPolicy.normalizeBaseUrl(baseUrl);
        ObjectNode body = payload.deepCopy();
        body.put("model", model);
        return postJson(normalizedBase + "/videos", apiKey, body, timeoutMs);
    }

    public JsonNode queryVideo(String baseUrl, String apiKey, String upstreamVideoId, String modelName,
                               int timeoutMs) {
        String normalizedBase = urlPolicy.normalizeBaseUrl(baseUrl);
        try {
            URI base = URI.create(normalizedBase);
            String encodedVideoId = URLEncoder.encode(upstreamVideoId, StandardCharsets.UTF_8);
            String encodedModel = URLEncoder.encode(modelName, StandardCharsets.UTF_8);
            URI uri = URI.create(base.getScheme() + "://" + base.getRawAuthority()
                    + "/agnesapi?video_id=" + encodedVideoId + "&model_name=" + encodedModel);
            HttpRequest request = HttpRequest.newBuilder(uri)
                    .timeout(Duration.ofMillis(timeoutMs))
                    .header("Authorization", "Bearer " + apiKey)
                    .header("Accept", "application/json")
                    .GET()
                    .build();
            HttpResponse<String> response;
            try {
                response = httpClient.send(request, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
            } catch (HttpTimeoutException exception) {
                throw new AiUpstreamException(ErrorCode.AI_TIMEOUT, "TIMEOUT",
                        "AI 视频任务查询超时，请稍后继续查询");
            } catch (InterruptedException exception) {
                Thread.currentThread().interrupt();
                throw new AiUpstreamException(ErrorCode.AI_CANCELED, "CANCELED", "AI 视频任务查询已取消");
            } catch (IOException exception) {
                throw new AiUpstreamException(ErrorCode.DEPENDENCY, "UPSTREAM_IO",
                        "AI 视频服务暂时不可用，请稍后重试");
            }
            return parseSuccess(response);
        } catch (AiUpstreamException exception) {
            throw exception;
        } catch (IllegalArgumentException exception) {
            throw new AiUpstreamException(ErrorCode.AI_DEGRADED, "INVALID_URL",
                    "AI 视频服务地址配置无效，请联系管理员");
        }
    }

    private String extractTextBlocks(JsonNode contentNode) {
        if (contentNode == null || !contentNode.isArray()) {
            return null;
        }
        StringBuilder builder = new StringBuilder();
        for (JsonNode block : contentNode) {
            if (block != null && block.path("type").asText("").equals("text")
                    && block.path("text").isTextual()) {
                builder.append(block.path("text").asText());
            }
        }
        return builder.toString();
    }

    private JsonNode postJson(String url, String apiKey, JsonNode payload, int timeoutMs) {
        HttpRequest request;
        try {
            request = HttpRequest.newBuilder(URI.create(url))
                    .timeout(Duration.ofMillis(timeoutMs))
                    .header("Authorization", "Bearer " + apiKey)
                    .header("Content-Type", "application/json")
                    .header("Accept", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(objectMapper.writeValueAsString(payload),
                            StandardCharsets.UTF_8))
                    .build();
        } catch (IllegalArgumentException exception) {
            throw new AiUpstreamException(ErrorCode.AI_DEGRADED, "INVALID_URL",
                    "AI 服务地址配置无效，请联系管理员");
        } catch (Exception exception) {
            throw new AiUpstreamException(ErrorCode.AI_DEGRADED, "SERIALIZATION_ERROR",
                    "AI 请求构造失败，请稍后重试");
        }
        HttpResponse<String> response;
        try {
            response = httpClient.send(request, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
        } catch (HttpTimeoutException exception) {
            throw new AiUpstreamException(ErrorCode.AI_TIMEOUT, "TIMEOUT", "AI 响应超时，请稍后重试");
        } catch (InterruptedException exception) {
            Thread.currentThread().interrupt();
            throw new AiUpstreamException(ErrorCode.AI_CANCELED, "CANCELED", "AI 请求已取消");
        } catch (IOException exception) {
            throw new AiUpstreamException(ErrorCode.DEPENDENCY, "UPSTREAM_IO",
                    "AI 服务暂时不可用，请稍后重试");
        }
        return parseSuccess(response);
    }

    private JsonNode parseSuccess(HttpResponse<String> response) {
        if (response.statusCode() < 200 || response.statusCode() >= 300) {
            if (response.statusCode() == 401 || response.statusCode() == 403) {
                throw new AiUpstreamException(ErrorCode.AI_DEGRADED, "UPSTREAM_AUTH",
                        "AI 服务认证失败，请管理员检查 Key 配置");
            }
            if (response.statusCode() == 429) {
                throw new AiUpstreamException(ErrorCode.AI_DEGRADED, "UPSTREAM_RATE_LIMIT",
                        "AI 服务当前繁忙或额度受限，请稍后重试");
            }
            throw new AiUpstreamException(ErrorCode.DEPENDENCY, "UPSTREAM_HTTP_" + response.statusCode(),
                    "AI 上游服务暂时不可用，请稍后重试");
        }
        try {
            JsonNode root = objectMapper.readTree(response.body());
            if (root == null || !root.isObject()) {
                throw new AiUpstreamException(ErrorCode.AI_DEGRADED, "INVALID_RESPONSE",
                        "AI 服务返回格式异常，请稍后重试");
            }
            return root;
        } catch (AiUpstreamException exception) {
            throw exception;
        } catch (Exception exception) {
            throw new AiUpstreamException(ErrorCode.AI_DEGRADED, "INVALID_RESPONSE",
                    "AI 服务返回格式异常，请稍后重试");
        }
    }

    public record ChatCompletion(String content, String model) {
    }
}
