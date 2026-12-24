package com.mpe.platform.common.outbox;

public interface OutboxEventHandler {
    String eventType();

    void handle(OutboxEvent event);
}

