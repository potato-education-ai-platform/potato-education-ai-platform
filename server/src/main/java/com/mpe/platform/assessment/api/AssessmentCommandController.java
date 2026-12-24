package com.mpe.platform.assessment.api;

import com.mpe.platform.assessment.api.dto.AssessmentDtos.CreateHomeworkRequest;
import com.mpe.platform.assessment.api.dto.AssessmentDtos.HomeworkView;
import com.mpe.platform.assessment.api.dto.AssessmentDtos.ReviewResult;
import com.mpe.platform.assessment.api.dto.AssessmentDtos.ReviewSubmissionRequest;
import com.mpe.platform.assessment.api.dto.AssessmentDtos.SubmitHomeworkRequest;
import com.mpe.platform.assessment.api.dto.AssessmentDtos.SubmitResult;
import com.mpe.platform.assessment.api.dto.AssessmentDtos.WithdrawHomeworkRequest;
import com.mpe.platform.assessment.api.dto.AssessmentDtos.WithdrawResult;
import com.mpe.platform.assessment.application.AssessmentCommandService;
import com.mpe.platform.common.api.ApiResponse;
import com.mpe.platform.common.idempotency.IdempotencyService;
import com.mpe.platform.identity.security.AuthPrincipal;
import jakarta.validation.Valid;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/v1")
public class AssessmentCommandController {
    private final AssessmentCommandService commandService;
    private final IdempotencyService idempotencyService;

    public AssessmentCommandController(AssessmentCommandService commandService,
                                       IdempotencyService idempotencyService) {
        this.commandService = commandService;
        this.idempotencyService = idempotencyService;
    }

    @PostMapping("/teacher/homework/create")
    @PreAuthorize("hasRole('TEACHER')")
    public ApiResponse<HomeworkView> createHomework(
            @AuthenticationPrincipal AuthPrincipal principal,
            @RequestHeader(name = "Idem-Key", required = false) String idemKey,
            @Valid @RequestBody CreateHomeworkRequest request) {
        HomeworkView result = idempotencyService.execute(principal.accountId(), "teacher:homework:create",
                idemKey, request, HomeworkView.class, () -> commandService.createHomework(principal, request));
        return ApiResponse.ok(result);
    }

    @PostMapping("/homework/submit")
    @PreAuthorize("hasRole('STUDENT')")
    public ApiResponse<SubmitResult> submitHomework(
            @AuthenticationPrincipal AuthPrincipal principal,
            @RequestHeader(name = "Idem-Key", required = false) String idemKey,
            @Valid @RequestBody SubmitHomeworkRequest request) {
        SubmitResult result = idempotencyService.execute(principal.accountId(), "homework:submit",
                idemKey, request, SubmitResult.class, () -> commandService.submitHomework(principal, request));
        return ApiResponse.ok(result);
    }

    @PostMapping("/homework/review")
    @PreAuthorize("hasRole('TEACHER')")
    public ApiResponse<ReviewResult> reviewSubmission(
            @AuthenticationPrincipal AuthPrincipal principal,
            @RequestHeader(name = "Idem-Key", required = false) String idemKey,
            @Valid @RequestBody ReviewSubmissionRequest request) {
        ReviewResult result = idempotencyService.execute(principal.accountId(), "homework:review",
                idemKey, request, ReviewResult.class, () -> commandService.reviewSubmission(principal, request));
        return ApiResponse.ok(result);
    }

    @PostMapping("/homework/withdraw")
    @PreAuthorize("hasRole('STUDENT')")
    public ApiResponse<WithdrawResult> withdrawHomework(
            @AuthenticationPrincipal AuthPrincipal principal,
            @RequestHeader(name = "Idem-Key", required = false) String idemKey,
            @Valid @RequestBody WithdrawHomeworkRequest request) {
        WithdrawResult result = idempotencyService.execute(principal.accountId(), "homework:withdraw",
                idemKey, request, WithdrawResult.class, () -> commandService.withdrawHomework(principal, request));
        return ApiResponse.ok(result);
    }
}
