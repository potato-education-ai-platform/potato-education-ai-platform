package com.mpe.platform.governance.domain;

import java.time.Instant;

public final class GovernanceModels {
    private GovernanceModels() {
    }

    public record ContentItem(
            long id,
            long schoolId,
            long authorAccountId,
            String contentType,
            String title,
            String body,
            Long parentContentId,
            String status,
            Instant createdAt,
            Instant updatedAt,
            Instant publishedAt,
            int version
    ) {
    }

    public record ReviewTask(
            long id,
            long contentItemId,
            long schoolId,
            String status,
            Instant submittedAt,
            Long reviewerAccountId,
            String decisionComment,
            Instant reviewedAt,
            int version
    ) {
    }

    public record PublishedContentRow(
            long id,
            Long parentContentId,
            String contentType,
            String title,
            String body,
            String authorName,
            Instant publishedAt,
            int likeCount,
            int commentCount,
            boolean likedByMe
    ) {
    }

    public record AuditLogRow(
            long id,
            Long actorAccountId,
            String action,
            String resourceType,
            String resourceId,
            String traceId,
            String detailJson,
            Instant occurredAt
    ) {
    }
}
