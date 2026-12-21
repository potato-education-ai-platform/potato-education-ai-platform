package com.mpe.platform.analytics.api;

import com.mpe.platform.analytics.api.dto.ReportView;
import com.mpe.platform.analytics.application.ReportProjectionService;
import com.mpe.platform.common.api.ApiResponse;
import com.mpe.platform.identity.security.AuthPrincipal;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/v1")
public class ReportController {
    private final ReportProjectionService reportService;

    public ReportController(ReportProjectionService reportService) {
        this.reportService = reportService;
    }

    @GetMapping("/student/report")
    @PreAuthorize("hasRole('STUDENT')")
    public ApiResponse<ReportView> studentReport(@AuthenticationPrincipal AuthPrincipal principal) {
        return ApiResponse.ok(reportService.studentReport(principal));
    }

    @GetMapping("/parent/report")
    @PreAuthorize("hasRole('PARENT')")
    public ApiResponse<ReportView> parentReport(@AuthenticationPrincipal AuthPrincipal principal,
                                                 @RequestParam long childId) {
        return ApiResponse.ok(reportService.parentReport(principal, childId));
    }
}
