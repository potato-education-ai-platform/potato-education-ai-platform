package com.mpe.platform.compliance.application;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.mpe.platform.common.persistence.Db;
import org.slf4j.MDC;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;

@Service
public class AuditService {
    private final Db db;
    private final ObjectMapper objectMapper;
    private final Clock clock;

    public AuditService(Db db, ObjectMapper objectMapper, Clock clock) {
        this.db = db;
        this.objectMapper = objectMapper;
        this.clock = clock;
    }

    @Transactional(propagation = Propagation.MANDATORY)
    public void record(Long schoolId, Long actorAccountId, String action, String resourceType,
                       String resourceId, Object detail) {
        String json = null;
        if (detail != null) {
            try {
                json = objectMapper.writeValueAsString(detail);
            } catch (JsonProcessingException e) {
                throw new IllegalStateException("Cannot serialize audit detail", e);
            }
        }
        db.update("""
                INSERT INTO mpe_audit_log
                    (school_id, actor_account_id, action, resource_type, resource_id, trace_id, detail_json, occurred_at)
                VALUES (:schoolId, :actorAccountId, :action, :resourceType, :resourceId, :traceId, :detailJson, :occurredAt)
                """, new MapSqlParameterSource()
                .addValue("schoolId", schoolId)
                .addValue("actorAccountId", actorAccountId)
                .addValue("action", action)
                .addValue("resourceType", resourceType)
                .addValue("resourceId", resourceId)
                .addValue("traceId", MDC.get("traceId"))
                .addValue("detailJson", json)
                .addValue("occurredAt", Timestamp.from(Instant.now(clock))));
    }
}
