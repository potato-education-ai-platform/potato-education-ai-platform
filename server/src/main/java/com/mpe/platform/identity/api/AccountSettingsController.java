package com.mpe.platform.identity.api;

import com.mpe.platform.common.api.ApiResponse;
import com.mpe.platform.identity.application.AccountSettingsService;
import com.mpe.platform.identity.application.AccountSettingsService.AccountUpdate;
import com.mpe.platform.identity.security.AuthPrincipal;
import jakarta.validation.Valid;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

@RestController
@RequestMapping("/v1/auth")
public class AccountSettingsController {
    private final AccountSettingsService service;

    public AccountSettingsController(AccountSettingsService service) {
        this.service = service;
    }

    @PostMapping("/account")
    public ApiResponse<Map<String, Object>> updateAccount(@AuthenticationPrincipal AuthPrincipal principal,
                                                         @Valid @RequestBody AccountUpdate request) {
        return ApiResponse.ok(service.updateAccount(principal, request, false));
    }

    /**
     * 兼容前端首次登录修改密码调用；仍需携带刚登录拿到的会话，不能仅凭登录名重置密码。
     */
    @PostMapping("/first-password")
    public ApiResponse<Map<String, Object>> firstPassword(@AuthenticationPrincipal AuthPrincipal principal,
                                                         @Valid @RequestBody AccountUpdate request) {
        return ApiResponse.ok(service.updateAccount(principal, request, true));
    }
}
