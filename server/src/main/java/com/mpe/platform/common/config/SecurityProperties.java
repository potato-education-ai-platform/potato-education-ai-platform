package com.mpe.platform.common.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

import java.util.List;

@ConfigurationProperties(prefix = "mpe.security")
public record SecurityProperties(
        int bcryptStrength,
        long accessTokenTtlMinutes,
        long refreshTokenTtlDays,
        boolean cookieSecure,
        String cookieSameSite,
        List<String> corsAllowedOrigins
) {
}

