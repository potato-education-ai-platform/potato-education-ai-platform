package com.mpe.platform.communication.domain;

import java.time.Instant;

public final class CommunicationModels {
    private CommunicationModels() {
    }

    public record Notification(
            long id,
            long schoolId,
            long recipientAccountId,
            String type,
            String title,
            String body,
            String resourceType,
            String resourceId,
            Instant readAt,
            Instant createdAt
    ) {
    }
}

