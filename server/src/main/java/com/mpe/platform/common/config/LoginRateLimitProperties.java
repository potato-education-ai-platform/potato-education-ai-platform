package com.mpe.platform.common.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "mpe.security.login-rate-limit")
public record LoginRateLimitProperties(
        int maxAttemptsPerWindow,
        int windowSeconds
) {
    public LoginRateLimitProperties {
        if (maxAttemptsPerWindow <= 0) maxAttemptsPerWindow = 20;
        if (windowSeconds <= 0) windowSeconds = 60;
    }
}
