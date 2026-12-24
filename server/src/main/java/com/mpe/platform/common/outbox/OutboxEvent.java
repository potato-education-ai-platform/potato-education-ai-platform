package com.mpe.platform.common.outbox;

import java.time.Instant;

public record OutboxEvent(
        long id,
        String eventId,
        String aggregateType,
        String aggregateId,
        String eventType,
        String payloadJson,
        String status,
        int retryCount,
        Instant nextAttemptAt,
        Instant occurredAt,
        Instant processedAt,
        String lastError
) {
}

