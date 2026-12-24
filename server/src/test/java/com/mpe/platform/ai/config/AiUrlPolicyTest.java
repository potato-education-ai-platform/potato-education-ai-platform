package com.mpe.platform.ai.config;

import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class AiUrlPolicyTest {
    @Test
    void productionRequiresAllowlistedHostAndLocalTestProfilesMayUseLoopback() {
        MockEnvironment production = new MockEnvironment();
        production.setActiveProfiles("prod");
        AiUrlPolicy productionPolicy = new AiUrlPolicy(production, "apihub.agnes-ai.com");
        assertThatThrownBy(() -> productionPolicy.normalizeBaseUrl("https://example.com/v1"))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("允许列表");
        assertThatThrownBy(() -> productionPolicy.normalizeBaseUrl("http://127.0.0.1:9000/v1"))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("https");

        MockEnvironment test = new MockEnvironment();
        test.setActiveProfiles("test");
        AiUrlPolicy testPolicy = new AiUrlPolicy(test, "apihub.agnes-ai.com");
        assertThat(testPolicy.normalizeBaseUrl("http://127.0.0.1:9000/v1/"))
                .isEqualTo("http://127.0.0.1:9000/v1");
    }
}
