package com.mpe.platform.ai.application;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.mpe.platform.ai.api.dto.AiDtos.AiConfigMasked;
import com.mpe.platform.ai.api.dto.AiDtos.AiConfigPatchRequest;
import com.mpe.platform.ai.api.dto.AiDtos.AiConfigSaveResult;
import com.mpe.platform.ai.api.dto.AiDtos.AiTestRequest;
import com.mpe.platform.ai.api.dto.AiDtos.AiTestResult;
import com.mpe.platform.ai.config.AiConfigModels.AiConfig;
import com.mpe.platform.ai.config.AiKeyCipher;
import com.mpe.platform.ai.config.AiUpstreamException;
import com.mpe.platform.ai.config.AiUrlPolicy;
import com.mpe.platform.ai.gateway.AiUpstreamClient;
import com.mpe.platform.ai.infrastructure.AiConfigRepository;
import com.mpe.platform.common.error.BusinessException;
import com.mpe.platform.common.error.ErrorCode;
import com.mpe.platform.compliance.application.AuditService;
import com.mpe.platform.identity.application.OrganizationAccessService;
import com.mpe.platform.identity.security.AuthPrincipal;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

@Service
public class AiConfigService {
    public static final String DEFAULT_PROVIDER = "agnes";
    public static final String DEFAULT_BASE_URL = "https://apihub.agnes-ai.com/v1";
    public static final String DEFAULT_MODEL = "agnes-2.5-flash";
    public static final String DEFAULT_IMAGE_MODEL = "agnes-image-2.5-flash";
    public static final String DEFAULT_VIDEO_MODEL = "agnes-video-v2.0";
    private static final Set<String> PROVIDERS = Set.of("agnes", "openai-compatible");

    private final AiConfigRepository repository;
    private final OrganizationAccessService access;
    private final AiKeyCipher cipher;
    private final AiUrlPolicy urlPolicy;
    private final AiUpstreamClient upstreamClient;
    private final AuditService auditService;
    private final ObjectMapper objectMapper;
    private final Clock clock;

    public AiConfigService(AiConfigRepository repository, OrganizationAccessService access, AiKeyCipher cipher,
                           AiUrlPolicy urlPolicy, AiUpstreamClient upstreamClient, AuditService auditService,
                           ObjectMapper objectMapper, Clock clock) {
        this.repository = repository;
        this.access = access;
        this.cipher = cipher;
        this.urlPolicy = urlPolicy;
        this.upstreamClient = upstreamClient;
        this.auditService = auditService;
        this.objectMapper = objectMapper;
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    public AiConfigMasked getMasked(AuthPrincipal principal) {
        access.requireAdmin(principal);
        return toMasked(repository.findConfig(principal.schoolId()).orElseGet(() -> defaults(principal.schoolId())));
    }

    @Transactional
    public AiConfigSaveResult save(AuthPrincipal principal, AiConfigPatchRequest patch) {
        access.requireAdmin(principal);
        AiConfig current = repository.findConfigForUpdate(principal.schoolId())
                .orElseGet(() -> defaults(principal.schoolId()));
        String provider = patch.provider() == null ? current.provider() : normalizeProvider(patch.provider());
        String baseUrl = patch.baseUrl() == null ? current.baseUrl() : normalizeUrl(patch.baseUrl());
        String model = patch.model() == null ? current.model() : normalizeRequired(patch.model(), "模型名称");
        String imageModel = patch.imageModel() == null ? current.imageModel()
                : normalizeOptional(patch.imageModel());
        String videoModel = patch.videoModel() == null ? current.videoModel()
                : normalizeOptional(patch.videoModel());
        String ciphertext = current.apiKeyCiphertext();
        String last4 = current.apiKeyLast4();
        boolean keyChanged = false;
        boolean baseUrlChanged = !baseUrl.equals(current.baseUrl());
        if (patch.apiKey() != null && !patch.apiKey().isBlank()) {
            String key = validateKey(patch.apiKey());
            ciphertext = cipher.encrypt(key);
            last4 = key.substring(Math.max(0, key.length() - 4));
            keyChanged = true;
        }
        if (baseUrlChanged && !keyChanged && current.keyConfigured()) {
            throw new BusinessException(ErrorCode.VALIDATION,
                    "修改接口地址时必须同时重新填写 API Key，不能把已保存的密钥发往新主机");
        }
        boolean enabled = patch.enabled() == null ? current.enabled() : patch.enabled();
        int dailyQuota = patch.dailyQuota() == null ? current.dailyQuota() : patch.dailyQuota();
        boolean timeoutFallback = patch.timeoutFallback() == null
                ? current.timeoutFallback() : patch.timeoutFallback();
        int timeoutMs = patch.timeoutMs() == null ? current.timeoutMs() : patch.timeoutMs();
        boolean keyConfigured = ciphertext != null && !ciphertext.isBlank();
        if (enabled && (!keyConfigured || model.isBlank() || baseUrl.isBlank())) {
            throw new BusinessException(ErrorCode.BUSINESS_RULE,
                    "启用 AI 前请先保存有效的 API Key、接口地址和模型名称");
        }
        Instant now = Instant.now(clock);
        if (repository.findConfig(principal.schoolId()).isEmpty()) {
            repository.insertConfig(principal.schoolId(), provider, baseUrl, model, imageModel, videoModel,
                    ciphertext, last4, enabled, dailyQuota, timeoutFallback, timeoutMs,
                    principal.accountId(), now);
        } else if (repository.updateConfig(current.version(), principal.schoolId(), provider, baseUrl, model,
                imageModel, videoModel, ciphertext, last4, enabled, dailyQuota, timeoutFallback, timeoutMs,
                principal.accountId(), now) != 1) {
            throw new BusinessException(ErrorCode.CONFLICT, "AI 配置已被更新，请刷新后重试");
        }
        Map<String, Object> detail = new LinkedHashMap<>();
        detail.put("provider", provider);
        detail.put("model", model);
        detail.put("enabled", enabled);
        detail.put("dailyQuota", dailyQuota);
        detail.put("keyUpdated", keyChanged);
        auditService.record(principal.schoolId(), principal.accountId(), "AI_CONFIG_UPDATED",
                "AI_CONFIG", String.valueOf(principal.schoolId()), detail);
        AiConfig saved = repository.findConfig(principal.schoolId()).orElseThrow();
        return new AiConfigSaveResult(toMasked(saved), false);
    }

    @Transactional
    public AiConfigSaveResult clearKey(AuthPrincipal principal) {
        access.requireAdmin(principal);
        AiConfig current = repository.findConfigForUpdate(principal.schoolId())
                .orElseGet(() -> defaults(principal.schoolId()));
        if (repository.findConfig(principal.schoolId()).isPresent()) {
            int updated = repository.updateConfig(current.version(), principal.schoolId(), current.provider(),
                    current.baseUrl(), current.model(), current.imageModel(), current.videoModel(),
                    null, null, false, current.dailyQuota(), current.timeoutFallback(), current.timeoutMs(),
                    principal.accountId(), Instant.now(clock));
            if (updated != 1) {
                throw new BusinessException(ErrorCode.CONFLICT, "AI 配置已被更新，请刷新后重试");
            }
        }
        auditService.record(principal.schoolId(), principal.accountId(), "AI_KEY_CLEARED",
                "AI_CONFIG", String.valueOf(principal.schoolId()), Map.of("enabled", false));
        AiConfig saved = repository.findConfig(principal.schoolId()).orElseGet(() -> defaults(principal.schoolId()));
        return new AiConfigSaveResult(toMasked(saved), false);
    }

    @Transactional
    public AiTestResult testConnection(AuthPrincipal principal, AiTestRequest request) {
        access.requireAdmin(principal);
        Instant started = Instant.now(clock);
        try {
            AiConfig current = repository.findConfig(principal.schoolId())
                    .orElseGet(() -> defaults(principal.schoolId()));
            String provider = request.provider() == null || request.provider().isBlank()
                    ? current.provider() : normalizeProvider(request.provider());
            String baseUrl = request.baseUrl() == null || request.baseUrl().isBlank()
                    ? current.baseUrl() : normalizeUrl(request.baseUrl());
            String model = request.model() == null || request.model().isBlank()
                    ? current.model() : normalizeRequired(request.model(), "模型名称");
            String apiKey;
            if (request.apiKey() != null && !request.apiKey().isBlank()) {
                apiKey = validateKey(request.apiKey());
            } else if (current.keyConfigured()) {
                if (!baseUrl.equals(current.baseUrl())) {
                    return testFailed(started, "修改接口地址时必须同时填写 API Key，已保存的密钥不会发往其他主机");
                }
                apiKey = cipher.decrypt(current.apiKeyCiphertext());
            } else {
                return testFailed(started, "请先填写 API Key 后再测试连接");
            }
            if (!"agnes".equals(provider) && !"openai-compatible".equals(provider)) {
                return testFailed(started, "不支持的 AI 服务类型");
            }
            ArrayNode messages = objectMapper.createArrayNode();
            ObjectNode user = objectMapper.createObjectNode();
            user.put("role", "user");
            user.put("content", "请只回复 OK 两个字母，用于验证 API 连接，不要输出其他内容。");
            messages.add(user);
            upstreamClient.chat(baseUrl, apiKey, model, messages,
                    Math.max(1000, Math.min(current.timeoutMs(), 30000)));
            long latency = Math.max(0, Duration.between(started, Instant.now(clock)).toMillis());
            auditService.record(principal.schoolId(), principal.accountId(), "AI_CONFIG_TESTED",
                    "AI_CONFIG", String.valueOf(principal.schoolId()),
                    Map.of("provider", provider, "model", model, "ok", true, "latencyMs", latency));
            return new AiTestResult(true, "连接成功，模型已返回有效响应", latency, false);
        } catch (AiUpstreamException exception) {
            return testFailed(started, exception.safeMessage());
        } catch (IllegalArgumentException exception) {
            return testFailed(started, exception.getMessage());
        } catch (Exception exception) {
            return testFailed(started, "测试连接失败，请检查接口地址、模型名称和 API Key");
        }
    }

    public Optional<AiConfig> find(long schoolId) {
        return repository.findConfig(schoolId);
    }

    public String decrypt(AiConfig config) {
        if (!config.keyConfigured()) {
            throw new IllegalStateException("AI key not configured");
        }
        return cipher.decrypt(config.apiKeyCiphertext());
    }

    private AiTestResult testFailed(Instant started, String message) {
        long latency = Math.max(0, Duration.between(started, Instant.now(clock)).toMillis());
        return new AiTestResult(false, message, latency, false);
    }

    private AiConfig defaults(long schoolId) {
        return new AiConfig(schoolId, DEFAULT_PROVIDER, DEFAULT_BASE_URL, DEFAULT_MODEL,
                DEFAULT_IMAGE_MODEL, DEFAULT_VIDEO_MODEL, null, null, false, 50, true, 15000,
                null, null, 0);
    }

    private AiConfigMasked toMasked(AiConfig config) {
        boolean configured = config.keyConfigured();
        return new AiConfigMasked(config.provider(), config.baseUrl(), config.model(), config.imageModel(),
                config.videoModel(), configured, configured ? "••••••••" + (config.apiKeyLast4() == null ? "" : config.apiKeyLast4()) : "",
                config.enabled(), config.dailyQuota(), config.timeoutFallback(), config.timeoutMs(), false);
    }

    private String normalizeProvider(String raw) {
        String value = raw.trim().toLowerCase(Locale.ROOT);
        if (value.equals("agnes ai") || value.equals("agnes-ai")) {
            value = "agnes";
        } else if (value.equals("openai 兼容") || value.equals("openai")) {
            value = "openai-compatible";
        }
        if (!PROVIDERS.contains(value)) {
            throw new BusinessException(ErrorCode.VALIDATION, "AI 服务类型不合法");
        }
        return value;
    }

    private String normalizeUrl(String raw) {
        try {
            return urlPolicy.normalizeBaseUrl(raw);
        } catch (IllegalArgumentException exception) {
            throw new BusinessException(ErrorCode.VALIDATION, exception.getMessage());
        }
    }

    private String normalizeRequired(String raw, String label) {
        String value = raw == null ? "" : raw.trim();
        if (value.isBlank()) {
            throw new BusinessException(ErrorCode.VALIDATION, label + "不能为空");
        }
        if (value.length() > 128) {
            throw new BusinessException(ErrorCode.VALIDATION, label + "过长");
        }
        return value;
    }

    private String normalizeOptional(String raw) {
        if (raw == null) {
            return null;
        }
        String value = raw.trim();
        if (value.isBlank()) {
            return null;
        }
        if (value.length() > 128) {
            throw new BusinessException(ErrorCode.VALIDATION, "模型名称过长");
        }
        return value;
    }

    private String validateKey(String raw) {
        String value = raw.trim();
        if (!value.matches("[\\x21-\\x7E]{8,512}")) {
            throw new BusinessException(ErrorCode.VALIDATION,
                    "API Key 须为 8–512 位可见 ASCII 字符，不能包含空白");
        }
        return value;
    }
}
