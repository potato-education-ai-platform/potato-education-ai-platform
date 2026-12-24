package com.mpe.platform.common.outbox;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.mpe.platform.common.persistence.Db;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.util.UUID;

@Service
public class OutboxService {
    private final Db db;
    private final ObjectMapper objectMapper;
    private final Clock clock;

    public OutboxService(Db db, ObjectMapper objectMapper, Clock clock) {
        this.db = db;
        this.objectMapper = objectMapper;
        this.clock = clock;
    }

    /**
     * 调用方必须处于业务事务中；事件与业务变更一起提交或一起回滚。
     */
    @Transactional(propagation = Propagation.MANDATORY)
    public String append(String aggregateType, String aggregateId, String eventType, Object payload) {
        Instant now = Instant.now(clock);
        String eventId = UUID.randomUUID().toString();
        String json;
        try {
            json = objectMapper.writeValueAsString(payload);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Cannot serialize outbox payload", e);
        }
        db.update("""
                INSERT INTO mpe_outbox_event
                    (event_id, aggregate_type, aggregate_id, event_type, payload_json,
                     status, retry_count, next_attempt_at, occurred_at)
                VALUES (:eventId, :aggregateType, :aggregateId, :eventType, :payload,
                        'PENDING', 0, :now, :now)
                """, new MapSqlParameterSource()
                .addValue("eventId", eventId)
                .addValue("aggregateType", aggregateType)
                .addValue("aggregateId", aggregateId)
                .addValue("eventType", eventType)
                .addValue("payload", json)
                .addValue("now", Timestamp.from(now)));
        return eventId;
    }
}
