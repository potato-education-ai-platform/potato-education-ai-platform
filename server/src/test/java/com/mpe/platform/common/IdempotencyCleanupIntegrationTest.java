package com.mpe.platform.common;

import com.mpe.platform.common.idempotency.IdempotencyCleanupJob;
import com.mpe.platform.support.IntegrationTestSupport;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;

import java.sql.Timestamp;
import java.time.Instant;
import java.time.temporal.ChronoUnit;

import static org.assertj.core.api.Assertions.assertThat;

class IdempotencyCleanupIntegrationTest extends IntegrationTestSupport {
    @Autowired
    private IdempotencyCleanupJob cleanupJob;
    @Autowired
    private JdbcTemplate jdbc;

    @Test
    void purgeRemovesOnlyExpiredIdempotencyRecords() {
        long accountId = jdbc.queryForObject(
                "SELECT id FROM mpe_account WHERE login_name = 'STU12345'", Long.class);
        Instant now = Instant.now();
        String hash = "a".repeat(64);
        jdbc.update("""
                INSERT INTO mpe_idempotency_record
                    (account_id, scope, idem_key, request_hash, status, response_json, created_at, updated_at, expires_at)
                VALUES (?, 'cleanup-test', 'expired-key', ?, 'COMPLETED', '{}', ?, ?, ?)
                """, accountId, hash, Timestamp.from(now.minus(2, ChronoUnit.HOURS)),
                Timestamp.from(now.minus(2, ChronoUnit.HOURS)), Timestamp.from(now.minus(1, ChronoUnit.HOURS)));
        jdbc.update("""
                INSERT INTO mpe_idempotency_record
                    (account_id, scope, idem_key, request_hash, status, response_json, created_at, updated_at, expires_at)
                VALUES (?, 'cleanup-test', 'fresh-key', ?, 'COMPLETED', '{}', ?, ?, ?)
                """, accountId, hash, Timestamp.from(now), Timestamp.from(now),
                Timestamp.from(now.plus(1, ChronoUnit.HOURS)));

        assertThat(cleanupJob.purgeExpired()).isEqualTo(1);
        Integer expired = jdbc.queryForObject(
                "SELECT COUNT(*) FROM mpe_idempotency_record WHERE idem_key = 'expired-key'", Integer.class);
        Integer fresh = jdbc.queryForObject(
                "SELECT COUNT(*) FROM mpe_idempotency_record WHERE idem_key = 'fresh-key'", Integer.class);
        assertThat(expired).isZero();
        assertThat(fresh).isEqualTo(1);
    }
}
