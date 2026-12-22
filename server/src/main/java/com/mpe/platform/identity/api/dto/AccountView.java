package com.mpe.platform.identity.api.dto;

import com.fasterxml.jackson.annotation.JsonProperty;

import java.util.List;
import java.util.Locale;

public record AccountView(
        long id,
        String loginName,
        String displayName,
        Long schoolId,
        String activeRole,
        List<String> roles,
        boolean mustChangePassword
) {
    /** 生产前端 /v1/auth/me 兼容别名：小写角色 + 显示名称。 */
    @JsonProperty("role")
    public String roleAlias() {
        return activeRole == null ? null : activeRole.toLowerCase(Locale.ROOT);
    }

    @JsonProperty("name")
    public String nameAlias() {
        return displayName;
    }
}
