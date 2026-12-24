package com.mpe.platform.ai.api;

import com.mpe.platform.ai.api.dto.AiDtos.AiConfigMasked;
import com.mpe.platform.ai.api.dto.AiDtos.AiConfigPatchRequest;
import com.mpe.platform.ai.api.dto.AiDtos.AiConfigSaveResult;
import com.mpe.platform.ai.api.dto.AiDtos.AiTestRequest;
import com.mpe.platform.ai.api.dto.AiDtos.AiTestResult;
import com.mpe.platform.ai.application.AiConfigService;
import com.mpe.platform.common.api.ApiResponse;
import com.mpe.platform.common.idempotency.IdempotencyService;
import com.mpe.platform.identity.security.AuthPrincipal;
import jakarta.validation.Valid;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

@RestController
@RequestMapping("/v1/admin/ai")
public class AiConfigController {
    private final AiConfigService service;
    private final IdempotencyService idempotencyService;

    public AiConfigController(AiConfigService service, IdempotencyService idempotencyService) {
        this.service = service;
        this.idempotencyService = idempotencyService;
    }

    @GetMapping("/config")
    @PreAuthorize("hasRole('ADMIN')")
    public ApiResponse<AiConfigMasked> getConfig(@AuthenticationPrincipal AuthPrincipal principal) {
        return ApiResponse.ok(service.getMasked(principal));
    }

    @PostMapping("/config")
    @PreAuthorize("hasRole('ADMIN')")
    public ApiResponse<AiConfigSaveResult> saveConfig(
            @AuthenticationPrincipal AuthPrincipal principal,
            @RequestHeader(name = "Idem-Key", required = false) String idemKey,
            @RequestHeader(name = "Idempotency-Key", required = false) String idempotencyKey,
            @Valid @RequestBody AiConfigPatchRequest request) {
        AiConfigSaveResult result = idempotencyService.execute(principal.accountId(), "admin:ai:config",
                firstKey(idemKey, idempotencyKey), request, AiConfigSaveResult.class,
                () -> service.save(principal, request));
        return ApiResponse.ok(result);
    }

    @PostMapping("/key/clear")
    @PreAuthorize("hasRole('ADMIN')")
    public ApiResponse<AiConfigSaveResult> clearKey(
            @AuthenticationPrincipal AuthPrincipal principal,
            @RequestHeader(name = "Idem-Key", required = false) String idemKey,
            @RequestHeader(name = "Idempotency-Key", required = false) String idempotencyKey) {
        AiConfigSaveResult result = idempotencyService.execute(principal.accountId(), "admin:ai:key-clear",
                firstKey(idemKey, idempotencyKey), Map.of("action", "CLEAR_AI_KEY"),
                AiConfigSaveResult.class, () -> service.clearKey(principal));
        return ApiResponse.ok(result);
    }

    @PostMapping("/test")
    @PreAuthorize("hasRole('ADMIN')")
    public ApiResponse<AiTestResult> testConnection(
            @AuthenticationPrincipal AuthPrincipal principal,
            @RequestHeader(name = "Idem-Key", required = false) String idemKey,
            @RequestHeader(name = "Idempotency-Key", required = false) String idempotencyKey,
            @Valid @RequestBody AiTestRequest request) {
        AiTestResult result = idempotencyService.execute(principal.accountId(), "admin:ai:test",
                firstKey(idemKey, idempotencyKey), request, AiTestResult.class,
                () -> service.testConnection(principal, request));
        return ApiResponse.ok(result);
    }

    private String firstKey(String idemKey, String idempotencyKey) {
        return idemKey != null && !idemKey.isBlank() ? idemKey : idempotencyKey;
    }
}

