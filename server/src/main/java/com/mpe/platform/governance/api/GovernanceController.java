package com.mpe.platform.governance.api;

import com.mpe.platform.common.api.ApiResponse;
import com.mpe.platform.common.idempotency.IdempotencyService;
import com.mpe.platform.governance.api.dto.GovernanceDtos.AdminOverviewView;
import com.mpe.platform.governance.api.dto.GovernanceDtos.AuditLogView;
import com.mpe.platform.governance.api.dto.GovernanceDtos.ContentItemView;
import com.mpe.platform.governance.api.dto.GovernanceDtos.PublishedContentView;
import com.mpe.platform.governance.api.dto.GovernanceDtos.ReviewDecisionRequest;
import com.mpe.platform.governance.api.dto.GovernanceDtos.ReviewTaskView;
import com.mpe.platform.governance.api.dto.GovernanceDtos.SubmitContentRequest;
import com.mpe.platform.governance.application.GovernanceService;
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
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/v1")
public class GovernanceController {
    private final GovernanceService service;
    private final IdempotencyService idempotencyService;

    public GovernanceController(GovernanceService service, IdempotencyService idempotencyService) {
        this.service = service;
        this.idempotencyService = idempotencyService;
    }

    @PostMapping("/content/submissions")
    public ApiResponse<ContentItemView> submitContent(
            @AuthenticationPrincipal AuthPrincipal principal,
            @RequestHeader(name = "Idem-Key", required = false) String idemKey,
            @Valid @RequestBody SubmitContentRequest request) {
        ContentItemView result = idempotencyService.execute(principal.accountId(), "content:submit",
                idemKey, request, ContentItemView.class, () -> service.submitContent(principal, request));
        return ApiResponse.ok(result);
    }

    @GetMapping("/content/items/{contentId}")
    public ApiResponse<ContentItemView> getContentItem(@AuthenticationPrincipal AuthPrincipal principal,
                                                        @PathVariable long contentId) {
        return ApiResponse.ok(service.getContentItem(principal, contentId));
    }

    @GetMapping("/content/published")
    public ApiResponse<List<PublishedContentView>> listPublished(
            @AuthenticationPrincipal AuthPrincipal principal,
            @RequestParam(required = false) String contentType,
            @RequestParam(required = false) Integer limit) {
        return ApiResponse.ok(service.listPublished(principal, contentType, limit));
    }

    @GetMapping("/admin/review/tasks")
    @PreAuthorize("hasRole('ADMIN')")
    public ApiResponse<List<ReviewTaskView>> listReviewTasks(
            @AuthenticationPrincipal AuthPrincipal principal,
            @RequestParam(required = false) String status,
            @RequestParam(required = false) Integer limit) {
        return ApiResponse.ok(service.listReviewTasks(principal, status, limit));
    }

    @PostMapping("/admin/review/tasks/{taskId}/decision")
    @PreAuthorize("hasRole('ADMIN')")
    public ApiResponse<ReviewTaskView> decideTask(
            @AuthenticationPrincipal AuthPrincipal principal,
            @PathVariable long taskId,
            @RequestHeader(name = "Idem-Key", required = false) String idemKey,
            @Valid @RequestBody ReviewDecisionRequest request) {
        ReviewTaskView result = idempotencyService.execute(principal.accountId(),
                "admin:content:review:" + taskId, idemKey, request, ReviewTaskView.class,
                () -> service.decideTask(principal, taskId, request));
        return ApiResponse.ok(result);
    }

    @GetMapping("/admin/overview")
    @PreAuthorize("hasRole('ADMIN')")
    public ApiResponse<AdminOverviewView> adminOverview(@AuthenticationPrincipal AuthPrincipal principal) {
        return ApiResponse.ok(service.adminOverview(principal));
    }

    @GetMapping("/admin/audit-logs")
    @PreAuthorize("hasRole('ADMIN')")
    public ApiResponse<List<AuditLogView>> auditLogs(
            @AuthenticationPrincipal AuthPrincipal principal,
            @RequestParam(required = false) String action,
            @RequestParam(required = false) Integer limit) {
        return ApiResponse.ok(service.auditLogs(principal, action, limit));
    }
}
