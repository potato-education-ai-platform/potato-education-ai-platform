package com.mpe.platform.common.idempotency;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.mpe.platform.common.error.BusinessException;
import com.mpe.platform.common.error.ErrorCode;
import com.mpe.platform.common.persistence.Db;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.HexFormat;
import java.util.function.Supplier;

/**
 * 持久化幂等执行器。记录与业务写入共用同一数据库事务：
 * 业务失败时记录随事务回滚；成功时保存响应，同键同请求返回首次结果。
 */
@Service
public class IdempotencyService {
    private static final Duration RETENTION = Duration.ofHours(24);

    private final Db db;
    private final ObjectMapper objectMapper;
    private final TransactionTemplate transactions;
    private final Clock clock;

    public IdempotencyService(Db db, ObjectMapper objectMapper, TransactionTemplate transactions, Clock clock) {
        this.db = db;
        this.objectMapper = objectMapper;
        this.transactions = transactions;
        this.clock = clock;
    }

    public <T> T execute(long accountId, String scope, String idemKey, Object request,
                         Class<T> resultType, Supplier<T> action) {
        if (idemKey == null || idemKey.isBlank()) {
            throw new BusinessException(ErrorCode.IDEMPOTENCY_KEY_REQUIRED);
        }
        String key = idemKey.trim();
        if (key.length() > 64) {
            throw new BusinessException(ErrorCode.VALIDATION, "Idem-Key 长度不能超过 64");
        }
        String requestHash = hashJson(request);
        return transactions.execute(status -> executeInTransaction(accountId, scope, key, requestHash,
                request, resultType, action));
    }

    private <T> T executeInTransaction(long accountId, String scope, String key, String requestHash,
                                       Object request, Class<T> resultType, Supplier<T> action) {
        Instant now = Instant.now(clock);
        MapSqlParameterSource params = new MapSqlParameterSource()
                .addValue("accountId", accountId)
                .addValue("scope", scope)
                .addValue("idemKey", key)
                .addValue("requestHash", requestHash)
                .addValue("now", Timestamp.from(now))
                .addValue("expiresAt", Timestamp.from(now.plus(RETENTION)));
        boolean inserted = false;
        for (int attempt = 0; attempt < 2 && !inserted; attempt++) {
            try {
                db.update("""
                        INSERT INTO mpe_idempotency_record
                            (account_id, scope, idem_key, request_hash, status, created_at, updated_at, expires_at)
                        VALUES (:accountId, :scope, :idemKey, :requestHash, 'IN_PROGRESS', :now, :now, :expiresAt)
                        """, params);
                inserted = true;
            } catch (DuplicateKeyException duplicate) {
                Existing result = db.queryOne("""
                        SELECT id, request_hash, status, response_json, expires_at
                        FROM mpe_idempotency_record
                        WHERE account_id = :accountId AND scope = :scope AND idem_key = :idemKey
                        """, params, (rs, rowNum) -> new Existing(rs.getLong("id"),
                        rs.getString("request_hash"), rs.getString("status"),
                        rs.getString("response_json"), rs.getTimestamp("expires_at").toInstant())).orElseThrow();
                if (!result.expiresAt().isAfter(now)) {
                    db.update("DELETE FROM mpe_idempotency_record WHERE id = :recordId AND expires_at <= :now",
                            new MapSqlParameterSource().addValue("recordId", result.id())
                                    .addValue("now", Timestamp.from(now)));
                    continue;
                }
                if (!result.requestHash().equals(requestHash)) {
                    throw new BusinessException(ErrorCode.IDEMPOTENCY_CONFLICT);
                }
                if (!"COMPLETED".equals(result.status())) {
                    throw new BusinessException(ErrorCode.CONFLICT, "相同幂等请求正在处理中，请稍后重试");
                }
                return readJson(result.responseJson(), resultType);
            }
        }
        if (!inserted) {
            throw new BusinessException(ErrorCode.CONFLICT, "幂等请求竞争失败，请稍后重试");
        }

        T result = action.get();
        String responseJson = writeJson(result);
        int updated = db.update("""
                UPDATE mpe_idempotency_record
                SET status = 'COMPLETED', response_json = :responseJson, updated_at = :now
                WHERE account_id = :accountId AND scope = :scope AND idem_key = :idemKey
                  AND status = 'IN_PROGRESS'
                """, params.addValue("responseJson", responseJson));
        if (updated != 1) {
            throw new IllegalStateException("Idempotency record was modified concurrently");
        }
        return result;
    }

    private String hashJson(Object request) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256")
                    .digest(writeJson(request).getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (NoSuchAlgorithmException impossible) {
            throw new IllegalStateException(impossible);
        }
    }

    private String writeJson(Object value) {
        try {
            return objectMapper.writeValueAsString(value);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Cannot serialize idempotent payload", e);
        }
    }

    private <T> T readJson(String value, Class<T> type) {
        try {
            return objectMapper.readValue(value, type);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Cannot deserialize stored idempotent response", e);
        }
    }

    private record Existing(long id, String requestHash, String status, String responseJson,
                            Instant expiresAt) {
    }
}
