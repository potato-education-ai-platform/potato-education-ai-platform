package com.mpe.platform.common.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "mpe.seed")
public record SeedProperties(boolean enabled, boolean demoHomework) {
}
