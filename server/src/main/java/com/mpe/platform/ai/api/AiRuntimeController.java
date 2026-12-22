package com.mpe.platform.ai.api;

import com.mpe.platform.ai.api.dto.AiDtos.AiChatRequest;
import com.mpe.platform.ai.api.dto.AiDtos.AiChatResult;
import com.mpe.platform.ai.api.dto.AiDtos.AiStatusResponse;
import com.mpe.platform.ai.api.dto.AiDtos.AiUsageResponse;
import com.mpe.platform.ai.application.AiRuntimeService;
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

    public AiRuntimeController(AiRuntimeService service, IdempotencyService idempotencyService) {
        this.service = service;
        this.idempotencyService = idempotencyService;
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
        AiChatResult result = idempotencyService.execute(principal.accountId(), "ai:chat",
                key, request, AiChatResult.class, () -> service.chat(principal, request));
        return ApiResponse.ok(result);
    }
}

