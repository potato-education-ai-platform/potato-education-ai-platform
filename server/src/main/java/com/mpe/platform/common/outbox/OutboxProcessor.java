package com.mpe.platform.common.outbox;

import com.mpe.platform.common.config.OutboxProperties;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

@Service
public class OutboxProcessor {
    private static final Logger log = LoggerFactory.getLogger(OutboxProcessor.class);

    private final OutboxEventRepository repository;
    private final TransactionTemplate transactions;
    private final OutboxProperties properties;
    private final Clock clock;
    private final Map<String, OutboxEventHandler> handlers;

    public OutboxProcessor(OutboxEventRepository repository, TransactionTemplate transactions,
                           OutboxProperties properties, Clock clock, List<OutboxEventHandler> handlers) {
        this.repository = repository;
        this.transactions = transactions;
        this.properties = properties;
        this.clock = clock;
        this.handlers = new HashMap<>();
        for (OutboxEventHandler handler : handlers) {
            if (this.handlers.put(handler.eventType(), handler) != null) {
                throw new IllegalStateException("Duplicate outbox handler: " + handler.eventType());
            }
        }
    }

    /**
     * 同步处理当前到期事件。定时调度器在后台调用同一方法，测试中直接调用以避免等待。
     *
     * @return 成功处理的事件数量
     */
    public int processPendingEvents() {
        List<OutboxEvent> due = repository.findDue(Instant.now(clock), properties.batchSize());
        int processed = 0;
        for (OutboxEvent event : due) {
            try {
                Boolean done = transactions.execute(status -> {
                    Instant now = Instant.now(clock);
                    if (repository.claim(event.id(), now) != 1) {
                        return false;
                    }
                    OutboxEventHandler handler = handlers.get(event.eventType());
                    if (handler == null) {
                        throw new IllegalStateException("No handler for event type " + event.eventType());
                    }
                    handler.handle(event);
                    if (repository.markProcessed(event.id(), Instant.now(clock)) != 1) {
                        throw new IllegalStateException("Outbox event was not in PROCESSING state");
                    }
                    return true;
                });
                if (Boolean.TRUE.equals(done)) {
                    processed++;
                }
            } catch (RuntimeException ex) {
                markFailure(event, ex);
            }
        }
        return processed;
    }

    private void markFailure(OutboxEvent event, RuntimeException error) {
        int retries = event.retryCount() + 1;
        boolean dead = retries >= properties.maxRetries();
        long delayMs = 0;
        if (!dead && !properties.retryDelaysMs().isEmpty()) {
            int index = Math.min(retries - 1, properties.retryDelaysMs().size() - 1);
            delayMs = properties.retryDelaysMs().get(index);
        }
        Instant nextAttemptAt = Instant.now(clock).plus(Duration.ofMillis(delayMs));
        String message = error.getClass().getSimpleName() + ": "
                + (error.getMessage() == null ? "no message" : error.getMessage());
        if (message.length() > 1000) {
            message = message.substring(0, 1000);
        }
        final String errorMessage = message;
        transactions.executeWithoutResult(status ->
                repository.markFailure(event.id(), retries, dead, nextAttemptAt, errorMessage));
        log.warn("Outbox event {} {} failed, retryCount={}, dead={}", event.eventId(), event.eventType(),
                retries, dead, error);
    }
}

