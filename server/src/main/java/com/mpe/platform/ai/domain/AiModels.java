package com.mpe.platform.ai.domain;

import java.time.Instant;
import java.util.List;

public final class AiModels {
    private AiModels() {
    }

    public record ProviderAnswer(
            String answerText,
            List<String> steps,
            String confidence,
            List<String> safetyFlags
    ) {
    }

    public record Invocation(
            long id,
            long schoolId,
            long requesterAccountId,
            String purpose,
            String provider,
            String model,
            String promptVersion,
            String inputHash,
            String status,
            String errorCode,
            String answerText,
            String stepsJson,
            String confidence,
            boolean requiresHumanReview,
            String safetyFlagsJson,
            Long submittedContentId,
            int latencyMs,
            Instant createdAt,
            Instant completedAt,
            int version
    ) {
    }

    public record EvaluationCase(String key, String question, String subjectCode) {
    }

    public record EvaluationRun(
            long id,
            long schoolId,
            String provider,
            String model,
            String promptVersion,
            int totalCases,
            int passedCases,
            int scorePercent,
            long createdByAccountId,
            Instant createdAt
    ) {
    }

    public record EvaluationResult(long id, long runId, String caseKey, boolean passed, String detail) {
    }
}

