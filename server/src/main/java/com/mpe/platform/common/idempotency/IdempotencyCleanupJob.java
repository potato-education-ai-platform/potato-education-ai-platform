package com.mpe.platform.common.idempotency;

import com.mpe.platform.common.persistence.Db;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;

@Component
public class IdempotencyCleanupJob {
    private static final int DEFAULT_BATCH_SIZE = 500;

    private final Db db;
    private final Clock clock;

    public IdempotencyCleanupJob(Db db, Clock clock) {
        this.db = db;
        this.clock = clock;
    }

    /**
     * 分期限额清理从未被再次使用的过期幂等记录，避免表无限增长。
     */
    @Scheduled(fixedDelayString = "${mpe.idempotency.cleanup-interval-ms:3600000}")
    public int purgeExpired() {
        return db.update("""
                DELETE FROM mpe_idempotency_record
                WHERE expires_at <= :now
                ORDER BY id
                LIMIT :batchSize
                """, new MapSqlParameterSource()
                .addValue("now", Timestamp.from(Instant.now(clock)))
                .addValue("batchSize", DEFAULT_BATCH_SIZE));
    }
}
