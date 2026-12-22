package com.mpe.platform.identity.security;

import java.util.Set;

public record AuthPrincipal(
        long sessionId,
        long accountId,
        String loginName,
        String displayName,
        Long schoolId,
        String activeRole,
        Set<String> roles,
        boolean mustChangePassword
) {
    public boolean hasRole(String role) {
        return roles.contains(role);
    }
}
