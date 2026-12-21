package com.mpe.platform.common.outbox;

import com.mpe.platform.common.config.OutboxProperties;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;

/**
 * 失败记账与业务处理分离：在独立事务中以 SELECT ... FOR UPDATE 重读当前状态后递增，
 * 避免多个 Worker 并发失败时基于旧快照覆盖 retry_count。
 */
@Service
public class OutboxFailureRecorder {
    private static final Logger log = LoggerFactory.getLogger(OutboxFailureRecorder.class);

    private final OutboxEventRepository repository;
    private final TransactionTemplate transactions;
    private final OutboxProperties properties;
    private final Clock clock;

    public OutboxFailureRecorder(OutboxEventRepository repository, TransactionTemplate transactions,
                                 OutboxProperties properties, Clock clock) {
        this.repository = repository;
        this.transactions = transactions;
        this.properties = properties;
        this.clock = clock;
    }

    public FailureOutcome recordFailure(long eventId, RuntimeException error) {
        FailureOutcome outcome = transactions.execute(status -> {
            OutboxEvent current = repository.findByIdForUpdate(eventId).orElse(null);
            if (current == null || !"PENDING".equals(current.status())) {
                return null;
            }
            int failures = current.retryCount() + 1;
            // maxRetries 表示首次尝试失败后的额外重试次数：3 次重试对应 1/5/15 分钟三档退避。
            boolean dead = failures > properties.maxRetries();
            long delayMs = 0;
            if (!dead && !properties.retryDelaysMs().isEmpty()) {
                int index = Math.min(failures - 1, properties.retryDelaysMs().size() - 1);
                delayMs = properties.retryDelaysMs().get(index);
            }
            Instant nextAttemptAt = Instant.now(clock).plus(Duration.ofMillis(delayMs));
            String message = error.getClass().getSimpleName() + ": "
                    + (error.getMessage() == null ? "no message" : error.getMessage());
            if (message.length() > 1000) {
                message = message.substring(0, 1000);
            }
            int updated = repository.markFailure(current.id(), failures, dead, nextAttemptAt, message);
            if (updated != 1) {
                throw new IllegalStateException("Outbox failure bookkeeping lost the row");
            }
            return new FailureOutcome(current.id(), current.eventId(), current.eventType(),
                    failures, dead, nextAttemptAt);
        });
        if (outcome != null) {
            log.warn("Outbox event {} {} failed: {}; failureCount={}, dead={}", outcome.eventId(),
                    outcome.eventType(), error.getMessage(), outcome.failureCount(), outcome.dead());
            log.debug("Outbox failure detail", error);
        }
        return outcome;
    }

    public record FailureOutcome(long id, String eventId, String eventType, int failureCount,
                                 boolean dead, Instant nextAttemptAt) {
    }
}

