package com.mpe.platform.analytics;

import com.mpe.platform.common.outbox.OutboxFailureRecorder;
import com.mpe.platform.common.outbox.OutboxProcessor;
import com.mpe.platform.support.IntegrationTestSupport;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;

import java.sql.Timestamp;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;

class OutboxRetryIntegrationTest extends IntegrationTestSupport {
    @Autowired
    private OutboxProcessor outboxProcessor;
    @Autowired
    private OutboxFailureRecorder failureRecorder;
    @Autowired
    private JdbcTemplate jdbc;

    @Test
    void failingHandlerRetriesAndEventuallyMovesToDeadStatus() {
        Instant past = Instant.now().minus(1, ChronoUnit.SECONDS);
        jdbc.update("""
                INSERT INTO mpe_outbox_event
                    (event_id, aggregate_type, aggregate_id, event_type, payload_json, status,
                     retry_count, next_attempt_at, occurred_at)
                VALUES ('11111111-1111-1111-1111-111111111111', 'SUBMISSION', '999', 'SUBMISSION_REVIEWED',
                        '{"studentId":999999}', 'PENDING', 0, ?, ?)
                """, Timestamp.from(past), Timestamp.from(past));

        assertThat(outboxProcessor.processPendingEvents()).isZero();
        Map<String, Object> first = jdbc.queryForMap(
                "SELECT status, retry_count, last_error FROM mpe_outbox_event WHERE aggregate_id = '999'");
        assertThat(first.get("status")).isEqualTo("PENDING");
        assertThat(((Number) first.get("retry_count")).intValue()).isEqualTo(1);
        assertThat((String) first.get("last_error")).contains("Student not found");

        // maxRetries=3 表示首次失败后还有 3 次重试（分别使用 50/100/200ms 三档退避）；
        // 第 4 次失败才进入 DEAD，最后一次退避不会被吞掉。
        for (int failures = 2; failures <= 3; failures++) {
            jdbc.update("UPDATE mpe_outbox_event SET next_attempt_at = ? WHERE aggregate_id = '999'",
                    Timestamp.from(past));
            assertThat(outboxProcessor.processPendingEvents()).isZero();
            Map<String, Object> row = jdbc.queryForMap(
                    "SELECT status, retry_count FROM mpe_outbox_event WHERE aggregate_id = '999'");
            assertThat(row.get("status")).isEqualTo("PENDING");
            assertThat(((Number) row.get("retry_count")).intValue()).isEqualTo(failures);
        }
        jdbc.update("UPDATE mpe_outbox_event SET next_attempt_at = ? WHERE aggregate_id = '999'",
                Timestamp.from(past));
        assertThat(outboxProcessor.processPendingEvents()).isZero();

        Map<String, Object> dead = jdbc.queryForMap(
                "SELECT status, retry_count FROM mpe_outbox_event WHERE aggregate_id = '999'");
        assertThat(dead.get("status")).isEqualTo("DEAD");
        assertThat(((Number) dead.get("retry_count")).intValue()).isEqualTo(4);
        jdbc.update("UPDATE mpe_outbox_event SET next_attempt_at = ? WHERE aggregate_id = '999'",
                Timestamp.from(past));
        assertThat(outboxProcessor.processPendingEvents()).isZero();
    }

    @Test
    void concurrentFailureBookkeepingDoesNotLoseRetryIncrements() throws Exception {
        Instant past = Instant.now().minus(1, ChronoUnit.SECONDS);
        jdbc.update("""
                INSERT INTO mpe_outbox_event
                    (event_id, aggregate_type, aggregate_id, event_type, payload_json, status,
                     retry_count, next_attempt_at, occurred_at)
                VALUES ('22222222-2222-2222-2222-222222222222', 'SUBMISSION', '998', 'SUBMISSION_REVIEWED',
                        '{"studentId":999999}', 'PENDING', 0, ?, ?)
                """, Timestamp.from(past), Timestamp.from(past));
        long eventId = jdbc.queryForObject(
                "SELECT id FROM mpe_outbox_event WHERE aggregate_id = '998'", Long.class);

        int workers = 8;
        ExecutorService pool = Executors.newFixedThreadPool(workers);
        CountDownLatch ready = new CountDownLatch(workers);
        CountDownLatch start = new CountDownLatch(1);
        List<OutboxFailureRecorder.FailureOutcome> outcomes = Collections.synchronizedList(new ArrayList<>());
        List<Future<?>> futures = new ArrayList<>();
        try {
            for (int i = 0; i < workers; i++) {
                final int worker = i;
                futures.add(pool.submit(() -> {
                    ready.countDown();
                    start.await(5, TimeUnit.SECONDS);
                    OutboxFailureRecorder.FailureOutcome outcome =
                            failureRecorder.recordFailure(eventId, new RuntimeException("concurrent-" + worker));
                    if (outcome != null) {
                        outcomes.add(outcome);
                    }
                    return null;
                }));
            }
            assertThat(ready.await(5, TimeUnit.SECONDS)).isTrue();
            start.countDown();
            for (Future<?> future : futures) {
                future.get(15, TimeUnit.SECONDS);
            }
        } finally {
            pool.shutdownNow();
        }
        Map<String, Object> row = jdbc.queryForMap(
                "SELECT status, retry_count FROM mpe_outbox_event WHERE aggregate_id = '998'");
        assertThat(row.get("status")).isEqualTo("DEAD");
        assertThat(((Number) row.get("retry_count")).intValue()).isEqualTo(4);
        assertThat(outcomes).hasSize(4);
        assertThat(outcomes.stream().map(OutboxFailureRecorder.FailureOutcome::failureCount).sorted().toList())
                .containsExactly(1, 2, 3, 4);
    }
}
