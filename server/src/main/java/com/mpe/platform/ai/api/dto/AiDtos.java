package com.mpe.platform.ai.api.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import java.time.Instant;
import java.util.List;

public final class AiDtos {
    private AiDtos() {
    }

    public record TutorRequest(
            @NotBlank @Size(max = 1000) String question,
            @Size(max = 32) String subjectCode
    ) {
    }

    public record TutorAnswerView(
            long invocationId,
            String status,
            String provider,
            String model,
            String promptVersion,
            String answerText,
            List<String> steps,
            String confidence,
            boolean requiresHumanReview,
            List<String> safetyFlags,
            String errorCode,
            int latencyMs,
            Long submittedContentId,
            Instant createdAt,
            Instant completedAt
    ) {
    }

    public record EvaluationResultView(String caseKey, boolean passed, String detail) {
    }

    public record EvaluationRunView(
            long id,
            String provider,
            String model,
            String promptVersion,
            int totalCases,
            int passedCases,
            int scorePercent,
            Instant createdAt,
            List<EvaluationResultView> results
    ) {
    }
}

