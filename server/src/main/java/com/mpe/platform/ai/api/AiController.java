package com.mpe.platform.ai.api;

import com.mpe.platform.ai.api.dto.AiDtos.EvaluationRunView;
import com.mpe.platform.ai.api.dto.AiDtos.TutorAnswerView;
import com.mpe.platform.ai.api.dto.AiDtos.TutorRequest;
import com.mpe.platform.ai.application.AiService;
import com.mpe.platform.common.api.ApiResponse;
import com.mpe.platform.common.idempotency.IdempotencyService;
import com.mpe.platform.governance.api.dto.GovernanceDtos.ContentItemView;
import com.mpe.platform.identity.security.AuthPrincipal;
import jakarta.validation.Valid;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.LinkedHashMap;
import java.util.Map;

@RestController
@RequestMapping("/v1")
public class AiController {
    private final AiService service;
    private final IdempotencyService idempotencyService;

    public AiController(AiService service, IdempotencyService idempotencyService) {
        this.service = service;
        this.idempotencyService = idempotencyService;
    }

    @GetMapping("/ai/info")
    public ApiResponse<Map<String, Object>> info() {
        Map<String, Object> info = new LinkedHashMap<>();
        info.put("provider", service.provider().provider());
        info.put("model", service.provider().model());
        info.put("promptVersion", service.provider().promptVersion());
        info.put("realLlm", false);
        info.put("requiresHumanReview", true);
        return ApiResponse.ok(info);
    }

    @PostMapping("/ai/tutor")
    public ApiResponse<TutorAnswerView> tutor(
            @AuthenticationPrincipal AuthPrincipal principal,
            @RequestHeader(name = "Idem-Key", required = false) String idemKey,
            @Valid @RequestBody TutorRequest request) {
        TutorAnswerView result = idempotencyService.execute(principal.accountId(), "ai:tutor",
                idemKey, request, TutorAnswerView.class, () -> service.answer(principal, request));
        return ApiResponse.ok(result);
    }

    @GetMapping("/ai/invocations/{invocationId}")
    public ApiResponse<TutorAnswerView> getInvocation(
            @AuthenticationPrincipal AuthPrincipal principal,
            @PathVariable long invocationId) {
        return ApiResponse.ok(service.getInvocation(principal, invocationId));
    }

    @PostMapping("/ai/invocations/{invocationId}/submit-review")
    public ApiResponse<ContentItemView> submitForReview(
            @AuthenticationPrincipal AuthPrincipal principal,
            @PathVariable long invocationId,
            @RequestHeader(name = "Idem-Key", required = false) String idemKey) {
        ContentItemView result = idempotencyService.execute(principal.accountId(),
                "ai:submit-review:" + invocationId, idemKey, Map.of("invocationId", invocationId),
                ContentItemView.class, () -> service.submitForReview(principal, invocationId));
        return ApiResponse.ok(result);
    }

    @PostMapping("/admin/ai/evaluations")
    @PreAuthorize("hasRole('ADMIN')")
    public ApiResponse<EvaluationRunView> runEvaluation(
            @AuthenticationPrincipal AuthPrincipal principal,
            @RequestHeader(name = "Idem-Key", required = false) String idemKey) {
        EvaluationRunView result = idempotencyService.execute(principal.accountId(), "admin:ai:evaluation",
                idemKey, Map.of("action", "RUN_EVALUATION"), EvaluationRunView.class,
                () -> service.runEvaluation(principal));
        return ApiResponse.ok(result);
    }

    @GetMapping("/admin/ai/evaluations/{runId}")
    @PreAuthorize("hasRole('ADMIN')")
    public ApiResponse<EvaluationRunView> getEvaluation(
            @AuthenticationPrincipal AuthPrincipal principal,
            @PathVariable long runId) {
        return ApiResponse.ok(service.getEvaluation(principal, runId));
    }
}
