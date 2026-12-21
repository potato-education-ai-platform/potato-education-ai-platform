package com.mpe.platform.identity.api.dto;

import java.time.Instant;

public record AuthSessionResponse(
        String tokenType,
        String accessToken,
        long expiresInSeconds,
        Instant accessExpiresAt,
        AccountView account
) {
}

