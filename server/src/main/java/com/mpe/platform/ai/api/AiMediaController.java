package com.mpe.platform.ai.api;

import com.mpe.platform.ai.api.dto.AiDtos.AiImageRequest;
import com.mpe.platform.ai.api.dto.AiDtos.AiImageResult;
import com.mpe.platform.ai.api.dto.AiDtos.AiVideoRequest;
import com.mpe.platform.ai.api.dto.AiDtos.AiVideoTaskView;
import com.mpe.platform.ai.application.AiMediaService;
import com.mpe.platform.common.api.ApiResponse;
import com.mpe.platform.common.idempotency.IdempotencyService;
import com.mpe.platform.identity.security.AuthPrincipal;
import jakarta.validation.Valid;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/v1/ai")
public class AiMediaController {
    private final AiMediaService service;
    private final IdempotencyService idempotencyService;

    public AiMediaController(AiMediaService service, IdempotencyService idempotencyService) {
        this.service = service;
        this.idempotencyService = idempotencyService;
    }

    @PostMapping("/images")
    public ApiResponse<AiImageResult> generateImages(
            @AuthenticationPrincipal AuthPrincipal principal,
            @RequestHeader(name = "Idem-Key", required = false) String idemKey,
            @RequestHeader(name = "Idempotency-Key", required = false) String idempotencyKey,
            @Valid @RequestBody AiImageRequest request) {
        AiImageResult result = idempotencyService.execute(principal.accountId(), "ai:images",
                firstKey(idemKey, idempotencyKey), request, AiImageResult.class,
                () -> service.generateImages(principal, request));
        return ApiResponse.ok(result);
    }

    @PostMapping("/videos")
    public ApiResponse<AiVideoTaskView> createVideo(
            @AuthenticationPrincipal AuthPrincipal principal,
            @RequestHeader(name = "Idem-Key", required = false) String idemKey,
            @RequestHeader(name = "Idempotency-Key", required = false) String idempotencyKey,
            @Valid @RequestBody AiVideoRequest request) {
        AiVideoTaskView result = idempotencyService.execute(principal.accountId(), "ai:video:create",
                firstKey(idemKey, idempotencyKey), request, AiVideoTaskView.class,
                () -> service.createVideo(principal, request));
        return ApiResponse.ok(result);
    }

    @GetMapping("/videos/{videoId}")
    public ApiResponse<AiVideoTaskView> getVideo(
            @AuthenticationPrincipal AuthPrincipal principal,
            @PathVariable String videoId) {
        return ApiResponse.ok(service.getVideo(principal, videoId));
    }

    private String firstKey(String idemKey, String idempotencyKey) {
        return idemKey != null && !idemKey.isBlank() ? idemKey : idempotencyKey;
    }
}
