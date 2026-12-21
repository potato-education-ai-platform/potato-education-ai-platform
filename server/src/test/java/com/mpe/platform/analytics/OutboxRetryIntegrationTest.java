package com.mpe.platform.analytics;

import com.mpe.platform.common.outbox.OutboxProcessor;
import com.mpe.platform.support.IntegrationTestSupport;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;

import java.sql.Timestamp;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

class OutboxRetryIntegrationTest extends IntegrationTestSupport {
    @Autowired
    private OutboxProcessor outboxProcessor;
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

        // 模拟退避时间到期后再次失败，三次后进入 DEAD，不再被普通轮询拾取。
        jdbc.update("UPDATE mpe_outbox_event SET next_attempt_at = ? WHERE aggregate_id = '999'",
                Timestamp.from(past));
        assertThat(outboxProcessor.processPendingEvents()).isZero();
        jdbc.update("UPDATE mpe_outbox_event SET next_attempt_at = ? WHERE aggregate_id = '999'",
                Timestamp.from(past));
        assertThat(outboxProcessor.processPendingEvents()).isZero();

        Map<String, Object> dead = jdbc.queryForMap(
                "SELECT status, retry_count FROM mpe_outbox_event WHERE aggregate_id = '999'");
        assertThat(dead.get("status")).isEqualTo("DEAD");
        assertThat(((Number) dead.get("retry_count")).intValue()).isEqualTo(3);
        jdbc.update("UPDATE mpe_outbox_event SET next_attempt_at = ? WHERE aggregate_id = '999'",
                Timestamp.from(past));
        assertThat(outboxProcessor.processPendingEvents()).isZero();
    }
}
