package com.mpe.platform.identity.infrastructure;

import com.mpe.platform.common.persistence.Db;
import com.mpe.platform.identity.domain.IdentityModels.Account;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.stereotype.Repository;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Optional;

@Repository
public class AccountRepository {
    private final Db db;

    public AccountRepository(Db db) {
        this.db = db;
    }

    public Optional<Account> findByLoginName(String loginName) {
        return db.queryOne("""
                SELECT id, school_id, login_name, password_hash, display_name, status,
                       failed_login_count, locked_until, must_change_password
                FROM mpe_account WHERE login_name = :login LIMIT 1
                """, new MapSqlParameterSource("login", loginName), AccountRepository::map);
    }

    /**
     * 登录时先锁定账号行，保证失败计数与锁定状态在并发请求下不会丢失更新。
     */
    public Optional<Account> findByLoginNameForUpdate(String loginName) {
        return db.queryOne("""
                SELECT id, school_id, login_name, password_hash, display_name, status,
                       failed_login_count, locked_until, must_change_password
                FROM mpe_account WHERE login_name = :login LIMIT 1 FOR UPDATE
                """, new MapSqlParameterSource("login", loginName), AccountRepository::map);
    }

    public Optional<Account> findById(long id) {
        return db.queryOne("""
                SELECT id, school_id, login_name, password_hash, display_name, status,
                       failed_login_count, locked_until, must_change_password
                FROM mpe_account WHERE id = :id
                """, new MapSqlParameterSource("id", id), AccountRepository::map);
    }

    public List<String> findRoleCodes(long accountId) {
        return db.query("""
                SELECT r.code
                FROM mpe_account_role ar JOIN mpe_role r ON r.id = ar.role_id
                WHERE ar.account_id = :accountId
                ORDER BY r.id
                """, new MapSqlParameterSource("accountId", accountId), (rs, rowNum) -> rs.getString("code"));
    }

    public void recordLoginFailure(long accountId, int failedCount, Instant lockedUntil) {
        db.update("""
                UPDATE mpe_account
                SET failed_login_count = :failedCount, locked_until = :lockedUntil
                WHERE id = :id
                """, new MapSqlParameterSource()
                .addValue("failedCount", failedCount)
                .addValue("lockedUntil", lockedUntil == null ? null : Timestamp.from(lockedUntil))
                .addValue("id", accountId));
    }

    public void resetLoginFailure(long accountId) {
        db.update("""
                UPDATE mpe_account
                SET failed_login_count = 0, locked_until = NULL
                WHERE id = :id
                """, new MapSqlParameterSource("id", accountId));
    }

    public List<Account> findBySchoolId(long schoolId) {
        return db.query("""
                SELECT id, school_id, login_name, password_hash, display_name, status,
                       failed_login_count, locked_until, must_change_password
                FROM mpe_account WHERE school_id = :schoolId ORDER BY id
                """, new MapSqlParameterSource("schoolId", schoolId), AccountRepository::map);
    }

    public long insert(String loginName, String passwordHash, String displayName, Long schoolId) {
        return db.insert("""
                INSERT INTO mpe_account (school_id, login_name, password_hash, display_name, status)
                VALUES (:schoolId, :loginName, :passwordHash, :displayName, 'ACTIVE')
                """, new MapSqlParameterSource()
                .addValue("schoolId", schoolId)
                .addValue("loginName", loginName)
                .addValue("passwordHash", passwordHash)
                .addValue("displayName", displayName));
    }

    public long insertRequiringPasswordChange(String loginName, String passwordHash, String displayName,
                                              Long schoolId) {
        return db.insert("""
                INSERT INTO mpe_account
                    (school_id, login_name, password_hash, display_name, status, must_change_password)
                VALUES (:schoolId, :loginName, :passwordHash, :displayName, 'ACTIVE', 1)
                """, new MapSqlParameterSource()
                .addValue("schoolId", schoolId)
                .addValue("loginName", loginName)
                .addValue("passwordHash", passwordHash)
                .addValue("displayName", displayName));
    }

    public void requirePasswordChange(long accountId) {
        db.update("UPDATE mpe_account SET must_change_password = 1 WHERE id = :id",
                new MapSqlParameterSource("id", accountId));
    }

    public long roleId(String code) {
        return db.queryLong("SELECT id FROM mpe_role WHERE code = :code", new MapSqlParameterSource("code", code));
    }

    public void assignRole(long accountId, long roleId) {
        db.update("""
                INSERT IGNORE INTO mpe_account_role (account_id, role_id) VALUES (:accountId, :roleId)
                """, new MapSqlParameterSource().addValue("accountId", accountId).addValue("roleId", roleId));
    }

    private static Account map(ResultSet rs, int rowNum) throws SQLException {
        return new Account(
                rs.getLong("id"),
                rs.getObject("school_id") == null ? null : rs.getLong("school_id"),
                rs.getString("login_name"),
                rs.getString("password_hash"),
                rs.getString("display_name"),
                rs.getString("status"),
                rs.getInt("failed_login_count"),
                toInstant(rs.getTimestamp("locked_until")),
                rs.getBoolean("must_change_password")
        );
    }

    private static Instant toInstant(Timestamp ts) {
        return ts == null ? null : ts.toInstant();
    }
}
