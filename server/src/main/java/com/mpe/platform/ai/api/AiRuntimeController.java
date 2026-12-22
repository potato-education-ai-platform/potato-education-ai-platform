package com.mpe.platform.ai.api;

import com.mpe.platform.ai.api.dto.AiDtos.AiChatRequest;
import com.mpe.platform.ai.api.dto.AiDtos.AiChatResult;
import com.mpe.platform.ai.api.dto.AiDtos.AiStatusResponse;
import com.mpe.platform.ai.api.dto.AiDtos.AiUsageResponse;
import com.mpe.platform.ai.application.AiRuntimeService;
import com.mpe.platform.ai.config.AiKeyCipher;
import com.mpe.platform.common.api.ApiResponse;
import com.mpe.platform.common.idempotency.IdempotencyService;
import com.mpe.platform.identity.security.AuthPrincipal;
import jakarta.validation.Valid;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/v1/ai")
public class AiRuntimeController {
    private final AiRuntimeService service;
    private final IdempotencyService idempotencyService;
    private final AiKeyCipher keyCipher;

    public AiRuntimeController(AiRuntimeService service, IdempotencyService idempotencyService,
                               AiKeyCipher keyCipher) {
        this.service = service;
        this.idempotencyService = idempotencyService;
        this.keyCipher = keyCipher;
    }

    @GetMapping("/status")
    public ApiResponse<AiStatusResponse> status(@AuthenticationPrincipal AuthPrincipal principal,
                                                @RequestParam(required = false) String role) {
        return ApiResponse.ok(service.status(principal, role));
    }

    @GetMapping("/usage")
    public ApiResponse<AiUsageResponse> usage(@AuthenticationPrincipal AuthPrincipal principal,
                                              @RequestParam(required = false) String role) {
        return ApiResponse.ok(service.usage(principal, role));
    }

    @PostMapping("/chat")
    public ApiResponse<AiChatResult> chat(
            @AuthenticationPrincipal AuthPrincipal principal,
            @RequestHeader(name = "Idem-Key", required = false) String idemKey,
            @RequestHeader(name = "Idempotency-Key", required = false) String idempotencyKey,
            @Valid @RequestBody AiChatRequest request) {
        String key = idemKey != null && !idemKey.isBlank() ? idemKey : idempotencyKey;
        CachedChatResult cached = idempotencyService.execute(principal.accountId(), "ai:chat",
                key, request, CachedChatResult.class, () -> {
                    AiChatResult result = service.chat(principal, request);
                    return new CachedChatResult(result.mode(),
                            result.reply() == null ? null : keyCipher.encrypt(result.reply()),
                            result.remaining(), result.message(), result.simulated());
                });
        AiChatResult result = new AiChatResult(cached.mode(),
                cached.replyEncrypted() == null ? null : keyCipher.decrypt(cached.replyEncrypted()),
                cached.remaining(), cached.message(), cached.simulated());
        return ApiResponse.ok(result);
    }

    /**
     * 幂等响应缓存不落明文模型回复：replyEncrypted 为 AES-GCM 密文，重放时仅在内存解密。
     */
    private record CachedChatResult(String mode, String replyEncrypted, Integer remaining,
                                    String message, boolean simulated) {
    }
}
