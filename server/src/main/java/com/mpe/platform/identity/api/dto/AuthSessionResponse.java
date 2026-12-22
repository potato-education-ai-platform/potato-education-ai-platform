package com.mpe.platform.identity.api.dto;

import com.fasterxml.jackson.annotation.JsonProperty;

import java.time.Instant;
import java.util.Locale;

public record AuthSessionResponse(
        String tokenType,
        String accessToken,
        long expiresInSeconds,
        Instant accessExpiresAt,
        AccountView account
) {
    /** 生产前端登录响应兼容别名；原有 accessToken/account 字段保持不变。 */
    @JsonProperty("role")
    public String role() {
        return account.activeRole().toLowerCase(Locale.ROOT);
    }

    @JsonProperty("name")
    public String name() {
        return account.displayName();
    }

    @JsonProperty("mustChangePassword")
    public boolean mustChangePassword() {
        return false;
    }
}
