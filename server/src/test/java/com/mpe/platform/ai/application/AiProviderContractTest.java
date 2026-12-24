package com.mpe.platform.ai.application;

import com.mpe.platform.ai.domain.AiModels.ProviderAnswer;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

class AiProviderContractTest {
    @Test
    void providerAnswerContractRejectsNullBlankOversizedAndUnsafeShapes() {
        ProviderAnswer valid = new ProviderAnswer("演示回答", List.of("步骤一", "步骤二"), "LOW",
                List.of("LOCAL_RULE_DEMO", "NOT_A_REAL_LLM", "HUMAN_REVIEW_REQUIRED"));
        assertThat(AiService.invalidProviderAnswer(valid)).isNull();
        assertThat(AiService.invalidProviderAnswer(null)).isEqualTo("null_answer");
        assertThat(AiService.invalidProviderAnswer(new ProviderAnswer(" ", List.of("步骤"), "LOW",
                List.of("HUMAN_REVIEW_REQUIRED")))).isEqualTo("blank_answer");
        assertThat(AiService.invalidProviderAnswer(new ProviderAnswer("回答", List.of(), "LOW",
                List.of("HUMAN_REVIEW_REQUIRED")))).isEqualTo("invalid_steps");
        assertThat(AiService.invalidProviderAnswer(new ProviderAnswer("回答",
                List.of("步骤一", "步骤二", "步骤三", "步骤四", "步骤五", "步骤六", "步骤七", "步骤八", "步骤九"),
                "LOW", List.of("HUMAN_REVIEW_REQUIRED")))).isEqualTo("invalid_steps");
        assertThat(AiService.invalidProviderAnswer(new ProviderAnswer("回答", List.of("步骤"), "CERTAIN",
                List.of("HUMAN_REVIEW_REQUIRED")))).isEqualTo("invalid_confidence");
        assertThat(AiService.invalidProviderAnswer(new ProviderAnswer("回答", List.of("步骤"), "LOW",
                List.of("LOCAL_RULE_DEMO")))).isEqualTo("invalid_safety_flags");
        assertThat(AiService.invalidProviderAnswer(new ProviderAnswer("回答", List.of("步骤"), "LOW",
                List.of("HUMAN_REVIEW_REQUIRED", "BAD\\\"FLAG")))).isEqualTo("invalid_safety_flag_item");
        assertThat(AiService.invalidProviderAnswer(new ProviderAnswer("x".repeat(100001), List.of("步骤"), "LOW",
                List.of("HUMAN_REVIEW_REQUIRED")))).isEqualTo("answer_too_long");
    }
}
