package com.mpe.platform.common.outbox;

import com.mpe.platform.common.config.OutboxProperties;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Clock;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

@Service
public class OutboxProcessor {
    private final OutboxEventRepository repository;
    private final TransactionTemplate transactions;
    private final OutboxProperties properties;
    private final Clock clock;
    private final OutboxFailureRecorder failureRecorder;
    private final Map<String, OutboxEventHandler> handlers;

    public OutboxProcessor(OutboxEventRepository repository, TransactionTemplate transactions,
                           OutboxProperties properties, Clock clock, OutboxFailureRecorder failureRecorder,
                           List<OutboxEventHandler> handlers) {
        this.repository = repository;
        this.transactions = transactions;
        this.properties = properties;
        this.clock = clock;
        this.failureRecorder = failureRecorder;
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
                failureRecorder.recordFailure(event.id(), ex);
            }
        }
        return processed;
    }
}
