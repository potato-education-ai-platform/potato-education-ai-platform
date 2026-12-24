package com.mpe.platform.ai.config;

import java.time.Instant;
import java.time.LocalDate;

public final class AiConfigModels {
    private AiConfigModels() {
    }

    public record AiConfig(
            long schoolId,
            String provider,
            String baseUrl,
            String model,
            String imageModel,
            String videoModel,
            String apiKeyCiphertext,
            String apiKeyLast4,
            boolean enabled,
            int dailyQuota,
            boolean timeoutFallback,
            int timeoutMs,
            Long updatedByAccountId,
            Instant updatedAt,
            int version
    ) {
        public boolean keyConfigured() {
            return apiKeyCiphertext != null && !apiKeyCiphertext.isBlank();
        }

        public boolean configured() {
            return keyConfigured() && baseUrl != null && !baseUrl.isBlank()
                    && model != null && !model.isBlank();
        }
    }

    public record AiUsage(long schoolId, long accountId, LocalDate usageDate, String role, int usedCount) {
    }

    public record AiVideoTask(
            long id,
            long schoolId,
            long requesterAccountId,
            String requesterRole,
            String videoId,
            String upstreamVideoId,
            String provider,
            String upstreamBaseUrl,
            String modelName,
            String status,
            int progress,
            String url,
            String errorMessage,
            String seconds,
            String size,
            Instant createdAt,
            Instant updatedAt
    ) {
    }
}

