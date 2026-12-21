package com.mpe.platform.common.outbox;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.util.concurrent.atomic.AtomicBoolean;

@Component
@ConditionalOnProperty(prefix = "mpe.outbox", name = "enabled", havingValue = "true", matchIfMissing = true)
public class OutboxScheduler {
    private static final Logger log = LoggerFactory.getLogger(OutboxScheduler.class);
    private final OutboxProcessor processor;
    private final AtomicBoolean running = new AtomicBoolean(false);

    public OutboxScheduler(OutboxProcessor processor) {
        this.processor = processor;
    }

    @Scheduled(fixedDelayString = "${mpe.outbox.poll-interval-ms:2000}")
    public void poll() {
        if (!running.compareAndSet(false, true)) {
            return;
        }
        try {
            int count = processor.processPendingEvents();
            if (count > 0) {
                log.info("Processed {} outbox event(s)", count);
            }
        } catch (RuntimeException ex) {
            log.error("Outbox polling failed", ex);
        } finally {
            running.set(false);
        }
    }
}

