package com.mpe.platform.common.security;

import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class PrivacyHasherTest {
    @Test
    void defaultDevelopmentSecretIsRejectedOutsideDevAndTestProfiles() {
        MockEnvironment production = new MockEnvironment();
        production.setActiveProfiles("prod");
        assertThatThrownBy(() -> new PrivacyHasher("edupotato-local-dev-only-change-me", production))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("MPE_PRIVACY_HMAC_SECRET");
        MockEnvironment mixed = new MockEnvironment();
        mixed.setActiveProfiles("prod", "dev");
        assertThatThrownBy(() -> new PrivacyHasher("edupotato-local-dev-only-change-me", mixed))
                .isInstanceOf(IllegalStateException.class);
        assertThatThrownBy(() -> new PrivacyHasher("short-secret", production))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("at least 32");

        MockEnvironment development = new MockEnvironment();
        development.setActiveProfiles("dev");
        assertThat(new PrivacyHasher("edupotato-local-dev-only-change-me", development)
                .hmacSha256("sample")).hasSize(64);
        assertThat(new PrivacyHasher("a-production-strong-secret-with-sufficient-length", production)
                .hmacSha256("sample")).hasSize(64);
    }
}
