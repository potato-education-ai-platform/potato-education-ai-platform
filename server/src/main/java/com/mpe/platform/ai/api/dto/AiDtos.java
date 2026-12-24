package com.mpe.platform.ai.api.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Pattern;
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

    public record AiConfigPatchRequest(
            @Size(max = 32) String provider,
            @Size(max = 512) String baseUrl,
            @Size(max = 128) String model,
            @Size(max = 128) String imageModel,
            @Size(max = 128) String videoModel,
            @Size(max = 512) String apiKey,
            Boolean enabled,
            @Min(1) @Max(100000) Integer dailyQuota,
            Boolean timeoutFallback,
            @Min(1000) @Max(120000) Integer timeoutMs
    ) {
    }

    public record AiConfigMasked(
            String provider,
            String baseUrl,
            String model,
            String imageModel,
            String videoModel,
            boolean keyConfigured,
            String keyMasked,
            boolean enabled,
            int dailyQuota,
            boolean timeoutFallback,
            int timeoutMs,
            boolean simulated
    ) {
    }

    public record AiConfigSaveResult(AiConfigMasked config, boolean simulated) {
    }

    public record AiTestRequest(
            @Size(max = 32) String provider,
            @Size(max = 512) String baseUrl,
            @Size(max = 128) String model,
            @Size(max = 512) String apiKey
    ) {
    }

    public record AiTestResult(boolean ok, String message, long latencyMs, boolean simulated) {
    }

    public record AiStatusResponse(
            boolean configured,
            boolean enabled,
            Integer dailyQuota,
            Integer remaining,
            boolean simulated,
            String model
    ) {
    }

    public record AiUsageResponse(Integer used, Integer quota, Integer remaining, boolean simulated) {
    }

    public record ChatHistoryItem(
            @NotBlank @Pattern(regexp = "user|assistant") String role,
            @NotBlank @Size(max = 4000) String content
    ) {
    }

    public record AiChatRequest(
            @Size(max = 16) String role,
            @Size(max = 4000) String text,
            @Size(max = 64) String skill,
            @Size(max = 10) List<@jakarta.validation.Valid ChatHistoryItem> history,
            @Size(max = 8) List<@NotBlank String> images,
            @Size(max = 1) List<@NotBlank String> videos
    ) {
    }

    public record AiChatResult(
            String mode,
            String reply,
            Integer remaining,
            String message,
            boolean simulated
    ) {
    }

    public record AiImageRequest(
            @NotBlank @Size(max = 4000) String prompt,
            @NotBlank @Pattern(regexp = "1K|2K|3K|4K") String size,
            @Pattern(regexp = "1:1|3:4|4:3|16:9|9:16|2:3|3:2|21:9") String ratio,
            @Size(max = 8) List<@NotBlank String> images,
            Boolean returnBase64
    ) {
    }

    public record AiImageItem(String url, String b64_json, String revisedPrompt) {
    }

    public record AiImageResult(List<AiImageItem> images, Long created, boolean simulated) {
    }

    public record AiVideoReference(
            @NotBlank String url,
            @Min(0) Double startSeconds,
            Boolean requireAudio
    ) {
    }

    public record AiVideoRequest(
            @NotBlank @Size(max = 4000) String prompt,
            @NotBlank @Pattern(regexp = "text|keyframe|reference") String mode,
            @Pattern(regexp = "4|5|6|7|8|9|10|11|12") String seconds,
            @Pattern(regexp = "720P|1080P|1K|2K") String size,
            @Size(max = 16) String aspectRatio,
            @Min(0) Long seed,
            String firstFrame,
            String lastFrame,
            @Size(max = 8) List<@NotBlank String> images,
            @Size(max = 3) List<@NotBlank String> audios,
            @Size(max = 4) List<@jakarta.validation.Valid AiVideoReference> videos
    ) {
    }

    public record AiVideoTaskView(
            String taskId,
            String videoId,
            String status,
            int progress,
            String url,
            String error,
            String model,
            String seconds,
            String size
    ) {
    }
}
