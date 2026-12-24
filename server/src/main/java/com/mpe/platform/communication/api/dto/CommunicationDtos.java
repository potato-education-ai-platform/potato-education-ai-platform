package com.mpe.platform.communication.api.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.time.Instant;

public final class CommunicationDtos {
    private CommunicationDtos() {
    }

    public record NotificationView(
            long id,
            String type,
            String title,
            String body,
            String resourceType,
            String resourceId,
            Instant readAt,
            Instant createdAt
    ) {
    }

    public record UnreadCountView(long count) {
    }

    public record ReadAllResult(int updated) {
    }

    public record CreateCommentRequest(@NotBlank @Size(max = 2000) String body) {
    }

    public record LikeRequest(@NotNull Boolean liked) {
    }

    public record LikeStateView(long contentId, boolean liked, int likeCount) {
    }
}

