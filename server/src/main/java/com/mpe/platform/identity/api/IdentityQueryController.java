package com.mpe.platform.identity.api;

import com.mpe.platform.common.api.ApiResponse;
import com.mpe.platform.identity.application.IdentityQueryService;
import com.mpe.platform.identity.domain.IdentityModels.BoundChild;
import com.mpe.platform.identity.domain.IdentityModels.TeacherClass;
import com.mpe.platform.identity.domain.IdentityModels.UserSummary;
import com.mpe.platform.identity.security.AuthPrincipal;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/v1")
public class IdentityQueryController {
    private final IdentityQueryService queryService;

    public IdentityQueryController(IdentityQueryService queryService) {
        this.queryService = queryService;
    }

    @GetMapping("/teacher/classes")
    @PreAuthorize("hasRole('TEACHER')")
    public ApiResponse<List<TeacherClass>> teacherClasses(@AuthenticationPrincipal AuthPrincipal principal) {
        return ApiResponse.ok(queryService.teacherClasses(principal));
    }

    @GetMapping("/parent/children")
    @PreAuthorize("hasRole('PARENT')")
    public ApiResponse<List<BoundChild>> parentChildren(@AuthenticationPrincipal AuthPrincipal principal) {
        return ApiResponse.ok(queryService.parentChildren(principal));
    }

    @GetMapping("/admin/users")
    @PreAuthorize("hasRole('ADMIN')")
    public ApiResponse<List<UserSummary>> schoolUsers(@AuthenticationPrincipal AuthPrincipal principal) {
        return ApiResponse.ok(queryService.schoolUsers(principal));
    }
}

