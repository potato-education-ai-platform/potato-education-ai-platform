package com.mpe.platform.ai.infrastructure;

import com.mpe.platform.ai.config.AiConfigModels.AiConfig;
import com.mpe.platform.ai.config.AiConfigModels.AiVideoTask;
import com.mpe.platform.common.persistence.Db;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.stereotype.Repository;

import java.sql.Date;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Optional;

@Repository
public class AiConfigRepository {
    private final Db db;

    public AiConfigRepository(Db db) {
        this.db = db;
    }

    public Optional<AiConfig> findConfig(long schoolId) {
        return db.queryOne(configSelect() + " WHERE school_id = :schoolId",
                new MapSqlParameterSource("schoolId", schoolId), AiConfigRepository::mapConfig);
    }

    public Optional<AiConfig> findConfigForUpdate(long schoolId) {
        return db.queryOne(configSelect() + " WHERE school_id = :schoolId FOR UPDATE",
                new MapSqlParameterSource("schoolId", schoolId), AiConfigRepository::mapConfig);
    }

    public void insertConfig(long schoolId, String provider, String baseUrl, String model,
                             String imageModel, String videoModel, String keyCiphertext, String keyLast4,
                             boolean enabled, int dailyQuota, boolean timeoutFallback, int timeoutMs,
                             long updatedByAccountId, Instant now) {
        db.update("""
                INSERT INTO mpe_ai_config
                    (school_id, provider, base_url, model, image_model, video_model,
                     api_key_ciphertext, api_key_last4, enabled, daily_quota, timeout_fallback,
                     timeout_ms, updated_by_account_id, created_at, updated_at, version)
                VALUES (:schoolId, :provider, :baseUrl, :model, :imageModel, :videoModel,
                        :keyCiphertext, :keyLast4, :enabled, :dailyQuota, :timeoutFallback,
                        :timeoutMs, :updatedByAccountId, :now, :now, 0)
                """, configParams(null, schoolId, provider, baseUrl, model, imageModel, videoModel,
                keyCiphertext, keyLast4, enabled, dailyQuota, timeoutFallback, timeoutMs,
                updatedByAccountId, now));
    }

    public int updateConfig(long expectedVersion, long schoolId, String provider, String baseUrl, String model,
                            String imageModel, String videoModel, String keyCiphertext, String keyLast4,
                            boolean enabled, int dailyQuota, boolean timeoutFallback, int timeoutMs,
                            long updatedByAccountId, Instant now) {
        MapSqlParameterSource params = configParams(expectedVersion, schoolId, provider, baseUrl, model,
                imageModel, videoModel, keyCiphertext, keyLast4, enabled, dailyQuota, timeoutFallback,
                timeoutMs, updatedByAccountId, now).addValue("expectedVersion", expectedVersion);
        return db.update("""
                UPDATE mpe_ai_config
                SET provider = :provider, base_url = :baseUrl, model = :model,
                    image_model = :imageModel, video_model = :videoModel,
                    api_key_ciphertext = :keyCiphertext, api_key_last4 = :keyLast4,
                    enabled = :enabled, daily_quota = :dailyQuota,
                    timeout_fallback = :timeoutFallback, timeout_ms = :timeoutMs,
                    updated_by_account_id = :updatedByAccountId, updated_at = :now, version = version + 1
                WHERE school_id = :schoolId AND version = :expectedVersion
                """, params);
    }

    public int usedOn(long accountId, LocalDate usageDate, String role) {
        return (int) db.queryLong("""
                SELECT COALESCE((
                    SELECT used_count FROM mpe_ai_daily_usage
                    WHERE account_id = :accountId AND usage_date = :usageDate AND role = :role
                ), 0)
                """, new MapSqlParameterSource().addValue("accountId", accountId)
                .addValue("usageDate", Date.valueOf(usageDate)).addValue("role", role));
    }

    public Long findParentSchoolId(long accountId) {
        return db.query("""
                SELECT st.school_id
                FROM mpe_guardian g
                JOIN mpe_guardian_student_binding b ON b.guardian_id = g.id
                JOIN mpe_student st ON st.id = b.student_id
                WHERE g.account_id = :accountId AND b.status = 'ACTIVE' AND b.revoked_at IS NULL
                ORDER BY b.id LIMIT 1
                """, new MapSqlParameterSource("accountId", accountId), (rs, rowNum) -> rs.getLong("school_id"))
                .stream().findFirst().orElse(null);
    }

    public void incrementUsage(long schoolId, long accountId, LocalDate usageDate, String role) {
        db.update("""
                INSERT INTO mpe_ai_daily_usage (school_id, account_id, usage_date, role, used_count)
                VALUES (:schoolId, :accountId, :usageDate, :role, 1)
                ON DUPLICATE KEY UPDATE used_count = used_count + 1
                """, new MapSqlParameterSource().addValue("schoolId", schoolId)
                .addValue("accountId", accountId).addValue("usageDate", Date.valueOf(usageDate))
                .addValue("role", role));
    }

    public void insertVideoTask(long schoolId, long requesterAccountId, String requesterRole, String videoId,
                                String upstreamVideoId, String provider, String upstreamBaseUrl,
                                String modelName, String status, int progress, String seconds, String size) {
        db.update("""
                INSERT INTO mpe_ai_video_task
                    (school_id, requester_account_id, requester_role, video_id, upstream_video_id,
                     provider, upstream_base_url, model_name, status, progress, seconds, size)
                VALUES (:schoolId, :requesterAccountId, :requesterRole, :videoId, :upstreamVideoId,
                        :provider, :upstreamBaseUrl, :modelName, :status, :progress, :seconds, :size)
                """, new MapSqlParameterSource().addValue("schoolId", schoolId)
                .addValue("requesterAccountId", requesterAccountId).addValue("requesterRole", requesterRole)
                .addValue("videoId", videoId).addValue("upstreamVideoId", upstreamVideoId)
                .addValue("provider", provider).addValue("upstreamBaseUrl", upstreamBaseUrl)
                .addValue("modelName", modelName).addValue("status", status).addValue("progress", progress)
                .addValue("seconds", seconds).addValue("size", size));
    }

    public Optional<AiVideoTask> findVideoTask(String videoId, long requesterAccountId) {
        return db.queryOne(videoSelect() + " WHERE video_id = :videoId AND requester_account_id = :accountId",
                new MapSqlParameterSource().addValue("videoId", videoId).addValue("accountId", requesterAccountId),
                AiConfigRepository::mapVideoTask);
    }

    public Optional<AiVideoTask> findVideoTaskForUpdate(String videoId, long requesterAccountId) {
        return db.queryOne(videoSelect() + " WHERE video_id = :videoId AND requester_account_id = :accountId FOR UPDATE",
                new MapSqlParameterSource().addValue("videoId", videoId).addValue("accountId", requesterAccountId),
                AiConfigRepository::mapVideoTask);
    }

    public int updateVideoTask(String videoId, String status, int progress, String url, String error) {
        return db.update("""
                UPDATE mpe_ai_video_task
                SET status = :status, progress = :progress, url = :url, error_message = :error
                WHERE video_id = :videoId
                """, new MapSqlParameterSource().addValue("videoId", videoId).addValue("status", status)
                .addValue("progress", progress).addValue("url", url).addValue("error", error));
    }

    private String configSelect() {
        return """
                SELECT school_id, provider, base_url, model, image_model, video_model,
                       api_key_ciphertext, api_key_last4, enabled, daily_quota, timeout_fallback,
                       timeout_ms, updated_by_account_id, updated_at, version
                FROM mpe_ai_config
                """;
    }

    private String videoSelect() {
        return """
                SELECT id, school_id, requester_account_id, requester_role, video_id, upstream_video_id,
                       provider, upstream_base_url, model_name, status, progress, url, error_message,
                       seconds, size, created_at, updated_at
                FROM mpe_ai_video_task
                """;
    }

    private MapSqlParameterSource configParams(Long expectedVersion, long schoolId, String provider,
                                               String baseUrl, String model, String imageModel, String videoModel,
                                               String keyCiphertext, String keyLast4, boolean enabled,
                                               int dailyQuota, boolean timeoutFallback, int timeoutMs,
                                               long updatedByAccountId, Instant now) {
        return new MapSqlParameterSource().addValue("schoolId", schoolId).addValue("provider", provider)
                .addValue("baseUrl", baseUrl).addValue("model", model).addValue("imageModel", imageModel)
                .addValue("videoModel", videoModel).addValue("keyCiphertext", keyCiphertext)
                .addValue("keyLast4", keyLast4).addValue("enabled", enabled ? 1 : 0)
                .addValue("dailyQuota", dailyQuota).addValue("timeoutFallback", timeoutFallback ? 1 : 0)
                .addValue("timeoutMs", timeoutMs).addValue("updatedByAccountId", updatedByAccountId)
                .addValue("now", Timestamp.from(now));
    }

    private static AiConfig mapConfig(ResultSet rs, int rowNum) throws SQLException {
        return new AiConfig(rs.getLong("school_id"), rs.getString("provider"), rs.getString("base_url"),
                rs.getString("model"), rs.getString("image_model"), rs.getString("video_model"),
                rs.getString("api_key_ciphertext"), rs.getString("api_key_last4"),
                rs.getBoolean("enabled"), rs.getInt("daily_quota"), rs.getBoolean("timeout_fallback"),
                rs.getInt("timeout_ms"),
                rs.getObject("updated_by_account_id") == null ? null : rs.getLong("updated_by_account_id"),
                rs.getTimestamp("updated_at").toInstant(), rs.getInt("version"));
    }

    private static AiVideoTask mapVideoTask(ResultSet rs, int rowNum) throws SQLException {
        return new AiVideoTask(rs.getLong("id"), rs.getLong("school_id"),
                rs.getLong("requester_account_id"), rs.getString("requester_role"), rs.getString("video_id"),
                rs.getString("upstream_video_id"), rs.getString("provider"), rs.getString("upstream_base_url"),
                rs.getString("model_name"), rs.getString("status"), rs.getInt("progress"),
                rs.getString("url"), rs.getString("error_message"), rs.getString("seconds"),
                rs.getString("size"), rs.getTimestamp("created_at").toInstant(),
                rs.getTimestamp("updated_at").toInstant());
    }
}
