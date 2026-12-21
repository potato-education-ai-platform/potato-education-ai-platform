package com.mpe.platform.identity.api.dto;

import java.util.List;

public record AccountView(
        long id,
        String loginName,
        String displayName,
        Long schoolId,
        String activeRole,
        List<String> roles
) {
}

