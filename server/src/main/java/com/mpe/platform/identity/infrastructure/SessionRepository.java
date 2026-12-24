package com.mpe.platform.identity.infrastructure;

import com.mpe.platform.common.persistence.Db;
import com.mpe.platform.identity.domain.IdentityModels.Session;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.stereotype.Repository;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.Optional;

@Repository
public class SessionRepository {
    private final Db db;

    public SessionRepository(Db db) {
        this.db = db;
    }

    public long insert(long accountId, String activeRole, String accessHash, String refreshHash,
                       Instant accessExpiresAt, Instant refreshExpiresAt) {
        return db.insert("""
                INSERT INTO mpe_auth_session
                    (account_id, active_role, access_token_hash, refresh_token_hash,
                     access_expires_at, refresh_expires_at)
                VALUES (:accountId, :activeRole, :accessHash, :refreshHash, :accessExpiresAt, :refreshExpiresAt)
                """, new MapSqlParameterSource()
                .addValue("accountId", accountId)
                .addValue("activeRole", activeRole)
                .addValue("accessHash", accessHash)
                .addValue("refreshHash", refreshHash)
                .addValue("accessExpiresAt", Timestamp.from(accessExpiresAt))
                .addValue("refreshExpiresAt", Timestamp.from(refreshExpiresAt)));
    }

    public Optional<Session> findByAccessHash(String hash) {
        return find("access_token_hash", hash);
    }

    public Optional<Session> findByRefreshHash(String hash) {
        return find("refresh_token_hash", hash);
    }

    /**
     * 刷新令牌必须用锁定当前读，确保并发轮换/重放能看到最新已提交的撤销状态与替换链。
     */
    public Optional<Session> findByRefreshHashForUpdate(String hash) {
        return db.queryOne("""
                SELECT id, account_id, active_role, access_token_hash, refresh_token_hash,
                       access_expires_at, refresh_expires_at, revoked_at, replaced_by_session_id
                FROM mpe_auth_session WHERE refresh_token_hash = :hash LIMIT 1 FOR UPDATE
                """, new MapSqlParameterSource("hash", hash), SessionRepository::map);
    }

    private Optional<Session> find(String column, String hash) {
        return db.queryOne("""
                SELECT id, account_id, active_role, access_token_hash, refresh_token_hash,
                       access_expires_at, refresh_expires_at, revoked_at, replaced_by_session_id
                FROM mpe_auth_session WHERE %s = :hash LIMIT 1
                """.formatted(column), new MapSqlParameterSource("hash", hash), SessionRepository::map);
    }

    public int revoke(long sessionId, Instant now) {
        return db.update("""
                UPDATE mpe_auth_session SET revoked_at = :now
                WHERE id = :id AND revoked_at IS NULL
                """, new MapSqlParameterSource().addValue("now", Timestamp.from(now)).addValue("id", sessionId));
    }

    public void markReplaced(long oldSessionId, long newSessionId) {
        db.update("""
                UPDATE mpe_auth_session SET replaced_by_session_id = :newId WHERE id = :oldId
                """, new MapSqlParameterSource().addValue("oldId", oldSessionId).addValue("newId", newSessionId));
    }

    public long findReplacedById(long sessionId) {
        return db.query("SELECT replaced_by_session_id FROM mpe_auth_session WHERE id = :id FOR UPDATE",
                new MapSqlParameterSource("id", sessionId),
                (rs, rowNum) -> rs.getLong("replaced_by_session_id")).stream().findFirst().orElse(0L);
    }

    private static Session map(ResultSet rs, int rowNum) throws SQLException {
        return new Session(
                rs.getLong("id"),
                rs.getLong("account_id"),
                rs.getString("active_role"),
                rs.getString("access_token_hash"),
                rs.getString("refresh_token_hash"),
                rs.getTimestamp("access_expires_at").toInstant(),
                rs.getTimestamp("refresh_expires_at").toInstant(),
                rs.getTimestamp("revoked_at") == null ? null : rs.getTimestamp("revoked_at").toInstant(),
                rs.getObject("replaced_by_session_id") == null ? null : rs.getLong("replaced_by_session_id")
        );
    }
}
