package com.mpe.platform.common.outbox;

import com.mpe.platform.common.persistence.Db;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.stereotype.Repository;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Optional;

@Repository
public class OutboxEventRepository {
    private final Db db;

    public OutboxEventRepository(Db db) {
        this.db = db;
    }

    public List<OutboxEvent> findDue(Instant now, int limit) {
        return db.query("""
                SELECT id, event_id, aggregate_type, aggregate_id, event_type, payload_json,
                       status, retry_count, next_attempt_at, occurred_at, processed_at, last_error
                FROM mpe_outbox_event
                WHERE status = 'PENDING' AND next_attempt_at <= :now
                ORDER BY id
                LIMIT :limit
                """, new MapSqlParameterSource().addValue("now", Timestamp.from(now)).addValue("limit", limit),
                OutboxEventRepository::map);
    }

    public Optional<OutboxEvent> findByIdForUpdate(long id) {
        return db.queryOne("""
                SELECT id, event_id, aggregate_type, aggregate_id, event_type, payload_json,
                       status, retry_count, next_attempt_at, occurred_at, processed_at, last_error
                FROM mpe_outbox_event WHERE id = :id FOR UPDATE
                """, new MapSqlParameterSource("id", id), OutboxEventRepository::map);
    }

    public int claim(long id, Instant now) {
        return db.update("""
                UPDATE mpe_outbox_event SET status = 'PROCESSING'
                WHERE id = :id AND status = 'PENDING' AND next_attempt_at <= :now
                """, new MapSqlParameterSource().addValue("id", id).addValue("now", Timestamp.from(now)));
    }

    public int markProcessed(long id, Instant now) {
        return db.update("""
                UPDATE mpe_outbox_event
                SET status = 'PROCESSED', processed_at = :now, last_error = NULL
                WHERE id = :id AND status = 'PROCESSING'
                """, new MapSqlParameterSource().addValue("id", id).addValue("now", Timestamp.from(now)));
    }

    public int markFailure(long id, int retryCount, boolean dead, Instant nextAttemptAt, String error) {
        return db.update("""
                UPDATE mpe_outbox_event
                SET status = :status, retry_count = :retryCount, next_attempt_at = :nextAttemptAt,
                    last_error = :lastError
                WHERE id = :id AND status = 'PENDING'
                """, new MapSqlParameterSource()
                .addValue("status", dead ? "DEAD" : "PENDING")
                .addValue("retryCount", retryCount)
                .addValue("nextAttemptAt", Timestamp.from(nextAttemptAt))
                .addValue("lastError", error)
                .addValue("id", id));
    }

    private static OutboxEvent map(ResultSet rs, int rowNum) throws SQLException {
        Timestamp processedAt = rs.getTimestamp("processed_at");
        return new OutboxEvent(rs.getLong("id"), rs.getString("event_id"), rs.getString("aggregate_type"),
                rs.getString("aggregate_id"), rs.getString("event_type"), rs.getString("payload_json"),
                rs.getString("status"), rs.getInt("retry_count"), rs.getTimestamp("next_attempt_at").toInstant(),
                rs.getTimestamp("occurred_at").toInstant(), processedAt == null ? null : processedAt.toInstant(),
                rs.getString("last_error"));
    }
}
