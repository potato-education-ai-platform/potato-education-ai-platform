package com.mpe.platform.governance.api.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

import java.time.Instant;

public final class GovernanceDtos {
    private GovernanceDtos() {
    }

    public record SubmitContentRequest(
            @NotBlank @Pattern(regexp = "POST|COMMENT") String contentType,
            @Size(max = 160) String title,
            @NotBlank @Size(max = 10000) String body,
            Long parentContentId
    ) {
    }

    public record ReviewDecisionRequest(
            @NotBlank @Pattern(regexp = "APPROVE|REJECT") String decision,
            @Size(max = 1000) String comment
    ) {
    }

    public record ContentItemView(
            long id,
            long schoolId,
            long authorAccountId,
            String authorName,
            String contentType,
            String title,
            String body,
            Long parentContentId,
            String status,
            Long reviewTaskId,
            Instant createdAt,
            Instant updatedAt,
            Instant publishedAt,
            int version
    ) {
    }

    public record ReviewTaskView(
            long id,
            long contentItemId,
            String contentType,
            String title,
            String body,
            Long parentContentId,
            long authorAccountId,
            String authorName,
            String status,
            Instant submittedAt,
            Long reviewerAccountId,
            String reviewerName,
            String decisionComment,
            Instant reviewedAt,
            int version
    ) {
    }

    public record PublishedContentView(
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

    public record AdminOverviewView(
            int userCount,
            int teacherCount,
            int studentCount,
            int classCount,
            int courseCount,
            int publishedCourseCount,
            int pendingCourseReviewCount,
            int pendingContentReviewCount,
            int publishedContentCount
    ) {
    }

    public record AuditLogView(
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
