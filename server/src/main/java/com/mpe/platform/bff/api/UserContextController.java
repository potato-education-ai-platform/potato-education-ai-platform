package com.mpe.platform.bff.api;

import com.mpe.platform.bff.application.UserContextService;
import com.mpe.platform.common.api.ApiResponse;
import com.mpe.platform.identity.security.AuthPrincipal;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

@RestController
@RequestMapping("/v1/bff/me")
public class UserContextController {
    private final UserContextService service;

    public UserContextController(UserContextService service) {
        this.service = service;
    }

    @GetMapping("/context")
    public ApiResponse<Map<String, Object>> context(@AuthenticationPrincipal AuthPrincipal principal) {
        return ApiResponse.ok(service.context(principal));
    }
}
