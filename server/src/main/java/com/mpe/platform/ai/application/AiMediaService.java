package com.mpe.platform.ai.application;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.mpe.platform.ai.api.dto.AiDtos.AiImageItem;
import com.mpe.platform.ai.api.dto.AiDtos.AiImageRequest;
import com.mpe.platform.ai.api.dto.AiDtos.AiImageResult;
import com.mpe.platform.ai.api.dto.AiDtos.AiVideoReference;
import com.mpe.platform.ai.api.dto.AiDtos.AiVideoRequest;
import com.mpe.platform.ai.api.dto.AiDtos.AiVideoTaskView;
import com.mpe.platform.ai.config.AiConfigModels.AiConfig;
import com.mpe.platform.ai.config.AiConfigModels.AiVideoTask;
import com.mpe.platform.ai.config.AiUpstreamException;
import com.mpe.platform.ai.gateway.AiUpstreamClient;
import com.mpe.platform.ai.infrastructure.AiConfigRepository;
import com.mpe.platform.ai.infrastructure.AiRepository;
import com.mpe.platform.common.error.BusinessException;
import com.mpe.platform.common.error.ErrorCode;
import com.mpe.platform.common.security.PrivacyHasher;
import com.mpe.platform.compliance.application.AuditService;
import com.mpe.platform.identity.security.AuthPrincipal;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

@Service
public class AiMediaService {
    private final AiConfigService configService;
    private final AiConfigRepository configRepository;
    private final AiRepository aiRepository;
    private final AiUpstreamClient upstreamClient;
    private final AiFailureRecorder failureRecorder;
    private final AuditService auditService;
    private final PrivacyHasher privacyHasher;
    private final ObjectMapper objectMapper;
    private final Clock clock;
    private final int maxRequestsPerMinute;
    private final ZoneId usageZone;

    public AiMediaService(AiConfigService configService, AiConfigRepository configRepository,
                          AiRepository aiRepository, AiUpstreamClient upstreamClient,
                          AiFailureRecorder failureRecorder, AuditService auditService,
                          PrivacyHasher privacyHasher, ObjectMapper objectMapper, Clock clock,
                          @Value("${mpe.ai.max-requests-per-minute:10}") int maxRequestsPerMinute,
                          @Value("${mpe.ai.usage-zone:Asia/Shanghai}") String usageZone) {
        this.configService = configService;
        this.configRepository = configRepository;
        this.aiRepository = aiRepository;
        this.upstreamClient = upstreamClient;
        this.failureRecorder = failureRecorder;
        this.auditService = auditService;
        this.privacyHasher = privacyHasher;
        this.objectMapper = objectMapper;
        this.clock = clock;
        this.maxRequestsPerMinute = Math.max(1, maxRequestsPerMinute);
        this.usageZone = ZoneId.of(usageZone);
    }

    @Transactional(isolation = Isolation.READ_COMMITTED)
    public AiImageResult generateImages(AuthPrincipal principal, AiImageRequest request) {
        String role = roleOf(principal);
        long schoolId = requireSchool(principal);
        AiConfig initial = configService.find(schoolId).orElse(null);
        requireEnabled(initial);
        String imageModel = trimToNull(initial.imageModel());
        if (imageModel == null) {
            throw new BusinessException(ErrorCode.AI_NOT_CONFIGURED,
                    "管理员尚未配置图片生成模型，请联系管理员。");
        }
        List<String> images = request.images() == null ? List.of() : request.images();
        validateMediaList(images, "image", true);
        String prompt = request.prompt().trim();
        boolean returnBase64 = Boolean.TRUE.equals(request.returnBase64());
        String inputHash = hash(request);
        Instant started = Instant.now(clock);
        aiRepository.lockRequester(principal.accountId());
        AiConfig config = configService.find(schoolId).orElse(null);
        requireEnabled(config);
        enforceQuotaAndRate(principal, schoolId, config, role, started);
        ObjectNode payload = objectMapper.createObjectNode();
        payload.put("prompt", prompt);
        payload.put("size", request.size());
        if (request.ratio() != null && !request.ratio().isBlank()) {
            payload.put("ratio", request.ratio());
        }
        ObjectNode extra = payload.putObject("extra_body");
        extra.put("response_format", returnBase64 ? "b64_json" : "url");
        if (!images.isEmpty()) {
            ArrayNode refs = extra.putArray("image");
            images.forEach(refs::add);
        }
        if (returnBase64) {
            payload.put("return_base64", true);
        }
        String apiKey = configService.decrypt(config);
        try {
            JsonNode response = upstreamClient.generateImages(config.baseUrl(), apiKey, imageModel, payload,
                    Math.max(config.timeoutMs(), 60000));
            List<AiImageItem> resultImages = parseImageResponse(response);
            Instant completed = Instant.now(clock);
            int latency = (int) Math.max(0, Duration.between(started, completed).toMillis());
            aiRepository.insertInvocation(schoolId, principal.accountId(), "IMAGE", config.provider(),
                    imageModel, "site-image-v1", inputHash, "SUCCEEDED", null, null, null, null,
                    true, null, latency, started, completed);
            configRepository.incrementUsage(schoolId, principal.accountId(), today(), role);
            auditService.record(schoolId, principal.accountId(), "AI_IMAGE_GENERATED", "AI_IMAGE",
                    inputHash.substring(0, 20), Map.of("role", role, "provider", config.provider(),
                            "model", imageModel, "imageCount", resultImages.size(), "latencyMs", latency));
            long created = response.path("created").isNumber() ? response.path("created").asLong()
                    : completed.getEpochSecond();
            return new AiImageResult(resultImages, created, false);
        } catch (AiUpstreamException exception) {
            Instant completed = Instant.now(clock);
            long latency = Math.max(0, Duration.between(started, completed).toMillis());
            failureRecorder.record(schoolId, principal.accountId(), "IMAGE", config, inputHash,
                    exception.failureCode(), started, completed, latency, role, imageModel, "site-image-v1");
            throw new BusinessException(exception.publicCode(), exception.safeMessage());
        } catch (BusinessException exception) {
            throw exception;
        } catch (RuntimeException exception) {
            AiUpstreamException safe = new AiUpstreamException(ErrorCode.AI_DEGRADED, "IMAGE_PROCESSING_ERROR",
                    "AI 图片生成失败，请稍后重试");
            Instant completed = Instant.now(clock);
            long latency = Math.max(0, Duration.between(started, completed).toMillis());
            failureRecorder.record(schoolId, principal.accountId(), "IMAGE", config, inputHash,
                    safe.failureCode(), started, completed, latency, role, imageModel, "site-image-v1");
            throw new BusinessException(safe.publicCode(), safe.safeMessage());
        }
    }

    @Transactional(isolation = Isolation.READ_COMMITTED)
    public AiVideoTaskView createVideo(AuthPrincipal principal, AiVideoRequest request) {
        String role = roleOf(principal);
        long schoolId = requireSchool(principal);
        AiConfig initial = configService.find(schoolId).orElse(null);
        requireEnabled(initial);
        requireAgnes(initial);
        String videoModel = trimToNull(initial.videoModel());
        if (videoModel == null) {
            throw new BusinessException(ErrorCode.AI_NOT_CONFIGURED,
                    "管理员尚未配置视频生成模型，请联系管理员。");
        }
        validateVideoRequest(request);
        String inputHash = hash(request);
        Instant started = Instant.now(clock);
        aiRepository.lockRequester(principal.accountId());
        AiConfig config = configService.find(schoolId).orElse(null);
        requireEnabled(config);
        enforceQuotaAndRate(principal, schoolId, config, role, started);
        ObjectNode payload = buildVideoPayload(request);
        String apiKey = configService.decrypt(config);
        try {
            JsonNode response = upstreamClient.createVideo(config.baseUrl(), apiKey, videoModel, payload,
                    Math.max(config.timeoutMs(), 60000));
            String upstreamVideoId = firstText(response, "video_id", "id");
            if (upstreamVideoId == null) {
                throw new AiUpstreamException(ErrorCode.AI_DEGRADED, "INVALID_RESPONSE",
                        "AI 视频服务未返回任务编号，请稍后重试");
            }
            String status = normalizeVideoStatus(response.path("status").asText(null),
                    extractUrl(response), extractError(response));
            int progress = normalizedProgress(response.path("progress"), status);
            String url = "completed".equals(status) ? extractUrl(response) : null;
            String error = "failed".equals(status) ? safeVideoError() : null;
            String videoId = UUID.randomUUID().toString();
            configRepository.insertVideoTask(schoolId, principal.accountId(), role, videoId, upstreamVideoId,
                    config.provider(), config.baseUrl(), videoModel, status, progress,
                    request.seconds(), request.size());
            if (url != null || error != null) {
                configRepository.updateVideoTask(videoId, status, progress, url, error);
            }
            Instant completed = Instant.now(clock);
            int latency = (int) Math.max(0, Duration.between(started, completed).toMillis());
            aiRepository.insertInvocation(schoolId, principal.accountId(), "VIDEO_CREATE", config.provider(),
                    videoModel, "site-video-v1", inputHash, "SUCCEEDED", null, null, null, null,
                    true, null, latency, started, completed);
            configRepository.incrementUsage(schoolId, principal.accountId(), today(), role);
            auditService.record(schoolId, principal.accountId(), "AI_VIDEO_CREATED", "AI_VIDEO",
                    inputHash.substring(0, 20), Map.of("role", role, "provider", config.provider(),
                            "model", videoModel, "latencyMs", latency, "videoId", videoId));
            return toVideoView(configRepository.findVideoTask(videoId, principal.accountId()).orElseThrow());
        } catch (AiUpstreamException exception) {
            if (definiteUpstreamRejection(exception.failureCode())) {
                Instant completed = Instant.now(clock);
                long latency = Math.max(0, Duration.between(started, completed).toMillis());
                failureRecorder.record(schoolId, principal.accountId(), "VIDEO_CREATE", config, inputHash,
                        exception.failureCode(), started, completed, latency, role, videoModel, "site-video-v1");
                throw new BusinessException(exception.publicCode(), exception.safeMessage());
            }
            // 外部调用结果可能未知（例如已在厂商侧创建但响应超时）：持久化一个 FAILED 任务并正常
            // 返回，让外层幂等记录以 COMPLETED 保存；同 Idem-Key 重试只重放该失败，不会重复提交付费任务。
            String videoId = UUID.randomUUID().toString();
            configRepository.insertVideoTask(schoolId, principal.accountId(), role, videoId, "",
                    config.provider(), config.baseUrl(), videoModel, "failed", 0,
                    request.seconds(), request.size());
            configRepository.updateVideoTask(videoId, "failed", 0, null, exception.safeMessage());
            Instant completed = Instant.now(clock);
            int latency = (int) Math.max(0, Duration.between(started, completed).toMillis());
            aiRepository.insertInvocation(schoolId, principal.accountId(), "VIDEO_CREATE", config.provider(),
                    videoModel, "site-video-v1", inputHash, "FAILED", exception.failureCode(), null, null,
                    null, true, null, latency, started, completed);
            auditService.record(schoolId, principal.accountId(), "AI_VIDEO_CREATE_FAILED", "AI_VIDEO_CREATE",
                    inputHash.substring(0, 20), Map.of("role", role, "provider", config.provider(),
                            "model", videoModel, "errorCode", exception.failureCode(), "latencyMs", latency));
            return toVideoView(configRepository.findVideoTask(videoId, principal.accountId()).orElseThrow());
        }
    }

    @Transactional(isolation = Isolation.READ_COMMITTED)
    public AiVideoTaskView getVideo(AuthPrincipal principal, String videoId) {
        AiVideoTask task = configRepository.findVideoTaskForUpdate(videoId, principal.accountId())
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "AI 视频任务不存在"));
        if ("completed".equals(task.status()) || "failed".equals(task.status())) {
            return toVideoView(task);
        }
        AiConfig config = configService.find(task.schoolId()).orElse(null);
        requireEnabled(config);
        requireAgnes(config);
        String apiKey = configService.decrypt(config);
        try {
            JsonNode response = upstreamClient.queryVideo(task.upstreamBaseUrl(), apiKey,
                    task.upstreamVideoId(), task.modelName(), Math.max(config.timeoutMs(), 30000));
            String url = extractUrl(response);
            String error = extractError(response);
            String status = normalizeVideoStatus(response.path("status").asText(null), url, error);
            int progress = normalizedProgress(response.path("progress"), status);
            if ("completed".equals(status) && url == null) {
                status = "failed";
                error = "AI 视频任务已完成，但未返回可访问的视频地址，请稍后重试";
            }
            if ("failed".equals(status) && error == null) {
                error = safeVideoError();
            }
            if ("completed".equals(status) || "failed".equals(status)) {
                url = "completed".equals(status) ? url : null;
            } else {
                url = null;
                error = null;
            }
            configRepository.updateVideoTask(videoId, status, progress, url, limit(error, 500));
            return toVideoView(configRepository.findVideoTask(videoId, principal.accountId()).orElseThrow());
        } catch (AiUpstreamException exception) {
            throw new BusinessException(exception.publicCode(), exception.safeMessage());
        }
    }

    private void enforceQuotaAndRate(AuthPrincipal principal, long schoolId, AiConfig config, String role,
                                    Instant started) {
        int used = configRepository.usedOn(principal.accountId(), today(), role);
        if (used >= config.dailyQuota()) {
            throw new BusinessException(ErrorCode.AI_QUOTA_EXCEEDED,
                    "今日 AI 使用次数已用完，明天再来试试吧。");
        }
        if (aiRepository.countRecentByRequester(principal.accountId(), started.minusSeconds(60))
                >= maxRequestsPerMinute) {
            throw new BusinessException(ErrorCode.AI_QUOTA_EXCEEDED,
                    "AI 请求过于频繁，请稍后再试。");
        }
    }

    private void requireEnabled(AiConfig config) {
        if (config == null || !config.configured()) {
            throw new BusinessException(ErrorCode.AI_NOT_CONFIGURED,
                    "AI 助手尚未配置，请联系管理员完成设置。");
        }
        if (!config.enabled()) {
            throw new BusinessException(ErrorCode.AI_DEGRADED, "AI 服务已停用，请联系管理员。");
        }
    }

    private void requireAgnes(AiConfig config) {
        if (!"agnes".equals(config.provider())) {
            throw new BusinessException(ErrorCode.AI_NOT_CONFIGURED,
                    "视频生成目前仅支持 Agnes AI 服务配置。");
        }
    }

    private boolean definiteUpstreamRejection(String failureCode) {
        if (failureCode == null) {
            return false;
        }
        return failureCode.equals("INVALID_URL")
                || failureCode.equals("UPSTREAM_AUTH")
                || failureCode.equals("UPSTREAM_RATE_LIMIT")
                || failureCode.matches("UPSTREAM_HTTP_4\\d\\d");
    }

    private long requireSchool(AuthPrincipal principal) {
        Long schoolId = schoolFor(principal);
        if (schoolId == null) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "当前账号尚未关联学校或孩子");
        }
        return schoolId;
    }

    private Long schoolFor(AuthPrincipal principal) {
        if (principal.schoolId() != null) {
            return principal.schoolId();
        }
        if ("PARENT".equalsIgnoreCase(principal.activeRole())) {
            return configRepository.findParentSchoolId(principal.accountId());
        }
        return null;
    }

    private String roleOf(AuthPrincipal principal) {
        return principal.activeRole().toLowerCase(Locale.ROOT);
    }

    private List<AiImageItem> parseImageResponse(JsonNode response) {
        JsonNode items = response.path("images");
        if (!items.isArray()) {
            items = response.path("data");
        }
        if (!items.isArray() || items.isEmpty()) {
            throw new AiUpstreamException(ErrorCode.AI_DEGRADED, "INVALID_RESPONSE",
                    "AI 图片服务未返回有效图片，请稍后重试");
        }
        List<AiImageItem> result = new ArrayList<>();
        for (JsonNode item : items) {
            if (item == null || !item.isObject()) {
                continue;
            }
            String url = item.path("url").isTextual() && !item.path("url").asText().isBlank()
                    ? item.path("url").asText().trim() : null;
            String b64 = item.path("b64_json").isTextual() && !item.path("b64_json").asText().isBlank()
                    ? item.path("b64_json").asText() : null;
            String revised = item.path("revisedPrompt").isTextual()
                    ? item.path("revisedPrompt").asText()
                    : item.path("revised_prompt").isTextual() ? item.path("revised_prompt").asText() : null;
            if (url != null || b64 != null) {
                result.add(new AiImageItem(url, b64, revised));
            }
        }
        if (result.isEmpty()) {
            throw new AiUpstreamException(ErrorCode.AI_DEGRADED, "INVALID_RESPONSE",
                    "AI 图片服务未返回可访问的图片，请稍后重试");
        }
        return result;
    }

    private void validateVideoRequest(AiVideoRequest request) {
        String mode = request.mode();
        List<String> images = request.images() == null ? List.of() : request.images();
        List<String> audios = request.audios() == null ? List.of() : request.audios();
        List<AiVideoReference> videos = request.videos() == null ? List.of() : request.videos();
        String first = trimToNull(request.firstFrame());
        String last = trimToNull(request.lastFrame());
        boolean hasRefs = !images.isEmpty() || !audios.isEmpty() || !videos.isEmpty();
        if ("text".equals(mode)) {
            if (first != null || last != null || hasRefs) {
                throw new BusinessException(ErrorCode.VALIDATION, "text 模式不接受参考图片、音频、视频或关键帧");
            }
        } else if ("keyframe".equals(mode)) {
            if (hasRefs) {
                throw new BusinessException(ErrorCode.VALIDATION, "keyframe 模式只接受 firstFrame/lastFrame");
            }
            if (first == null && last == null) {
                throw new BusinessException(ErrorCode.VALIDATION, "keyframe 模式至少提供 firstFrame 或 lastFrame");
            }
        } else if ("reference".equals(mode)) {
            if (first != null || last != null) {
                throw new BusinessException(ErrorCode.VALIDATION, "reference 模式不接受 firstFrame/lastFrame");
            }
            if (!hasRefs) {
                throw new BusinessException(ErrorCode.VALIDATION, "reference 模式至少提供 images/audios/videos 之一");
            }
        }
        long total = 0;
        if (first != null) {
            validateMediaRef(first, "image", true);
            total += first.length();
        }
        if (last != null) {
            validateMediaRef(last, "image", true);
            total += last.length();
        }
        total += validateMediaList(images, "image", true);
        total += validateMediaList(audios, "audio", true);
        for (AiVideoReference ref : videos) {
            validateMediaRef(ref.url(), "video", false);
            total += ref.url().length();
        }
        if (total > 25_000_000L) {
            throw new BusinessException(ErrorCode.VALIDATION, "媒体输入超过 25MB 请求上限");
        }
    }

    private long validateMediaList(List<String> values, String kind, boolean allowData) {
        long total = 0;
        for (String value : values) {
            validateMediaRef(value, kind, allowData);
            total += value.length();
        }
        return total;
    }

    private void validateMediaRef(String value, String kind, boolean allowData) {
        if (value == null || value.isBlank()) {
            throw new BusinessException(ErrorCode.VALIDATION, "媒体引用不能为空");
        }
        String trimmed = value.trim();
        if (trimmed.startsWith("data:")) {
            if (!allowData) {
                throw new BusinessException(ErrorCode.VALIDATION, "该字段只支持公网 https URL");
            }
            String prefix = trimmed.toLowerCase(Locale.ROOT);
            boolean allowed = switch (kind) {
                case "image" -> prefix.startsWith("data:image/png;base64,")
                        || prefix.startsWith("data:image/jpeg;base64,")
                        || prefix.startsWith("data:image/webp;base64,")
                        || prefix.startsWith("data:image/gif;base64,");
                case "video" -> prefix.startsWith("data:video/mp4;base64,")
                        || prefix.startsWith("data:video/webm;base64,");
                case "audio" -> prefix.startsWith("data:audio/mpeg;base64,")
                        || prefix.startsWith("data:audio/wav;base64,")
                        || prefix.startsWith("data:audio/ogg;base64,");
                default -> false;
            };
            if (!allowed) {
                throw new BusinessException(ErrorCode.VALIDATION, "媒体 Data URI 类型不支持");
            }
            return;
        }
        try {
            java.net.URI uri = java.net.URI.create(trimmed);
            String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(Locale.ROOT);
            String host = uri.getHost();
            if (!scheme.equals("https") || host == null || host.isBlank() || uri.getRawUserInfo() != null) {
                throw new BusinessException(ErrorCode.VALIDATION, "媒体引用必须为 https 公网地址或受支持的 Data URI");
            }
            String lowerHost = host.toLowerCase(Locale.ROOT);
            if (lowerHost.equals("localhost") || lowerHost.endsWith(".localhost")
                    || lowerHost.equals("127.0.0.1") || lowerHost.equals("::1")) {
                throw new BusinessException(ErrorCode.VALIDATION, "媒体引用不能指向本机或内网");
            }
        } catch (IllegalArgumentException exception) {
            throw new BusinessException(ErrorCode.VALIDATION, "媒体引用地址格式不正确");
        }
    }

    private ObjectNode buildVideoPayload(AiVideoRequest request) {
        ObjectNode body = objectMapper.createObjectNode();
        body.put("prompt", request.prompt().trim());
        body.put("mode", request.mode());
        if (request.seconds() != null) {
            body.put("seconds", request.seconds());
        }
        if (request.size() != null) {
            body.put("size", request.size());
        }
        if (request.aspectRatio() != null && !request.aspectRatio().isBlank()) {
            body.put("aspect_ratio", request.aspectRatio().trim());
        }
        if (request.seed() != null) {
            body.put("seed", request.seed());
        }
        if (trimToNull(request.firstFrame()) != null) {
            body.put("first_frame", request.firstFrame().trim());
        }
        if (trimToNull(request.lastFrame()) != null) {
            body.put("last_frame", request.lastFrame().trim());
        }
        if (request.images() != null && !request.images().isEmpty()) {
            ArrayNode refs = body.putArray("images");
            request.images().forEach(refs::add);
        }
        if (request.audios() != null && !request.audios().isEmpty()) {
            ArrayNode refs = body.putArray("audios");
            request.audios().forEach(refs::add);
        }
        if (request.videos() != null && !request.videos().isEmpty()) {
            ArrayNode refs = body.putArray("videos");
            for (AiVideoReference video : request.videos()) {
                ObjectNode item = refs.addObject();
                item.put("url", video.url());
                if (video.startSeconds() != null) {
                    item.put("start_seconds", video.startSeconds());
                }
                if (video.requireAudio() != null) {
                    item.put("require_audio", video.requireAudio());
                }
            }
        }
        return body;
    }

    private String extractUrl(JsonNode response) {
        String url = textOrNull(response.path("url"));
        if (url == null) {
            url = textOrNull(response.path("video_url"));
        }
        return url;
    }

    private String extractError(JsonNode response) {
        JsonNode error = response.path("error");
        if (error.isTextual()) {
            return error.asText();
        }
        if (error.isObject()) {
            String message = textOrNull(error.path("message"));
            if (message != null) {
                return message;
            }
        }
        String failReason = textOrNull(response.path("failReason"));
        return failReason != null ? failReason : null;
    }

    private String normalizeVideoStatus(String raw, String url, String error) {
        String status = raw == null ? "" : raw.trim().toLowerCase(Locale.ROOT);
        if (List.of("queued", "pending", "submitted", "waiting").contains(status)) {
            return "queued";
        }
        if (List.of("in_progress", "in-progress", "processing", "running").contains(status)) {
            return "in_progress";
        }
        if (List.of("completed", "complete", "succeeded", "success", "done").contains(status)) {
            return "completed";
        }
        if (List.of("failed", "failure", "error", "canceled", "cancelled").contains(status)) {
            return "failed";
        }
        if (url != null) {
            return "completed";
        }
        if (error != null) {
            return "failed";
        }
        return "queued";
    }

    private int normalizedProgress(JsonNode progressNode, String status) {
        if (progressNode.isNumber()) {
            int value = (int) Math.round(progressNode.asDouble());
            return Math.max(0, Math.min(100, value));
        }
        return "completed".equals(status) ? 100 : 0;
    }

    private String firstText(JsonNode node, String... fields) {
        for (String field : fields) {
            String value = textOrNull(node.path(field));
            if (value != null) {
                return value;
            }
        }
        return null;
    }

    private String textOrNull(JsonNode node) {
        return node != null && node.isTextual() && !node.asText().isBlank() ? node.asText().trim() : null;
    }

    private String safeVideoError() {
        return "视频生成失败，请稍后重试";
    }

    private String limit(String value, int max) {
        if (value == null) return null;
        return value.length() <= max ? value : value.substring(0, max);
    }

    private AiVideoTaskView toVideoView(AiVideoTask task) {
        return new AiVideoTaskView(String.valueOf(task.id()), task.videoId(), task.status(),
                task.progress(), "completed".equals(task.status()) ? task.url() : null,
                "failed".equals(task.status()) ? limit(task.errorMessage(), 500) : null,
                task.modelName(), task.seconds(), task.size());
    }

    private String hash(Object request) {
        try {
            return privacyHasher.hmacSha256(objectMapper.writeValueAsString(request));
        } catch (Exception exception) {
            throw new IllegalStateException("Unable to hash AI request", exception);
        }
    }

    private LocalDate today() {
        return LocalDate.now(clock.withZone(usageZone));
    }

    private String trimToNull(String value) {
        if (value == null) {
            return null;
        }
        String trimmed = value.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }
}
