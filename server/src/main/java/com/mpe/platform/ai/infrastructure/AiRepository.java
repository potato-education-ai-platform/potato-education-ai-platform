package com.mpe.platform.ai.infrastructure;

import com.mpe.platform.ai.domain.AiModels.EvaluationResult;
import com.mpe.platform.ai.domain.AiModels.EvaluationRun;
import com.mpe.platform.ai.domain.AiModels.Invocation;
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
public class AiRepository {
    private final Db db;

    public AiRepository(Db db) {
        this.db = db;
    }

    public long insertInvocation(long schoolId, long requesterAccountId, String purpose, String provider,
                                 String model, String promptVersion, String inputHash, String status,
                                 String errorCode, String answerText, String stepsJson, String confidence,
                                 boolean requiresHumanReview, String safetyFlagsJson, int latencyMs,
                                 Instant createdAt, Instant completedAt) {
        return db.insert("""
                INSERT INTO mpe_ai_invocation
                    (school_id, requester_account_id, purpose, provider, model, prompt_version, input_hash,
                     status, error_code, answer_text, steps_json, confidence, requires_human_review,
                     safety_flags_json, latency_ms, created_at, completed_at)
                VALUES (:schoolId, :requesterAccountId, :purpose, :provider, :model, :promptVersion, :inputHash,
                        :status, :errorCode, :answerText, :stepsJson, :confidence, :requiresHumanReview,
                        :safetyFlagsJson, :latencyMs, :createdAt, :completedAt)
                """, new MapSqlParameterSource().addValue("schoolId", schoolId)
                .addValue("requesterAccountId", requesterAccountId).addValue("purpose", purpose)
                .addValue("provider", provider).addValue("model", model).addValue("promptVersion", promptVersion)
                .addValue("inputHash", inputHash).addValue("status", status).addValue("errorCode", errorCode)
                .addValue("answerText", answerText).addValue("stepsJson", stepsJson)
                .addValue("confidence", confidence).addValue("requiresHumanReview", requiresHumanReview ? 1 : 0)
                .addValue("safetyFlagsJson", safetyFlagsJson).addValue("latencyMs", latencyMs)
                .addValue("createdAt", Timestamp.from(createdAt))
                .addValue("completedAt", completedAt == null ? null : Timestamp.from(completedAt)));
    }

    public Optional<Invocation> findInvocation(long id) {
        return db.queryOne("""
                SELECT id, school_id, requester_account_id, purpose, provider, model, prompt_version,
                       input_hash, status, error_code, answer_text, steps_json, confidence,
                       requires_human_review, safety_flags_json, submitted_content_id, latency_ms,
                       created_at, completed_at, version
                FROM mpe_ai_invocation WHERE id = :id
                """, new MapSqlParameterSource("id", id), this::mapInvocation);
    }

    public long countRecentByRequester(long requesterAccountId, Instant since) {
        return db.queryLong("""
                SELECT COUNT(*) FROM mpe_ai_invocation
                WHERE requester_account_id = :requesterAccountId AND created_at >= :since
                """, new MapSqlParameterSource().addValue("requesterAccountId", requesterAccountId)
                .addValue("since", Timestamp.from(since)));
    }

    public void lockRequester(long requesterAccountId) {
        MapSqlParameterSource params = new MapSqlParameterSource("requesterAccountId", requesterAccountId);
        // 单条 upsert 直接取得配额锚点行的排他锁；不要先用 INSERT IGNORE 再升级锁，
        // 否则并发事务各持共享锁升级时仍可能死锁。
        db.update("""
                INSERT INTO mpe_ai_quota_anchor (account_id) VALUES (:requesterAccountId)
                ON DUPLICATE KEY UPDATE account_id = account_id
                """, params);
    }

    public int claimSubmission(long invocationId, long requesterAccountId, long contentId, Instant now) {
        return db.update("""
                UPDATE mpe_ai_invocation
                SET submitted_content_id = :contentId, version = version + 1
                WHERE id = :invocationId AND requester_account_id = :requesterAccountId
                  AND status = 'SUCCEEDED' AND submitted_content_id IS NULL
                """, new MapSqlParameterSource().addValue("contentId", contentId)
                .addValue("invocationId", invocationId).addValue("requesterAccountId", requesterAccountId));
    }

    public long insertEvaluationRun(long schoolId, String provider, String model, String promptVersion,
                                    int totalCases, int passedCases, int scorePercent,
                                    long createdByAccountId, Instant now) {
        return db.insert("""
                INSERT INTO mpe_ai_evaluation_run
                    (school_id, provider, model, prompt_version, total_cases, passed_cases,
                     score_percent, created_by_account_id, created_at)
                VALUES (:schoolId, :provider, :model, :promptVersion, :totalCases, :passedCases,
                        :scorePercent, :createdByAccountId, :now)
                """, new MapSqlParameterSource().addValue("schoolId", schoolId).addValue("provider", provider)
                .addValue("model", model).addValue("promptVersion", promptVersion).addValue("totalCases", totalCases)
                .addValue("passedCases", passedCases).addValue("scorePercent", scorePercent)
                .addValue("createdByAccountId", createdByAccountId).addValue("now", Timestamp.from(now)));
    }

    public void insertEvaluationResult(long runId, String caseKey, boolean passed, String detail) {
        db.update("""
                INSERT INTO mpe_ai_evaluation_result (run_id, case_key, passed, detail)
                VALUES (:runId, :caseKey, :passed, :detail)
                """, new MapSqlParameterSource().addValue("runId", runId).addValue("caseKey", caseKey)
                .addValue("passed", passed ? 1 : 0).addValue("detail", detail));
    }

    public Optional<EvaluationRun> findEvaluationRun(long id) {
        return db.queryOne("""
                SELECT id, school_id, provider, model, prompt_version, total_cases, passed_cases,
                       score_percent, created_by_account_id, created_at
                FROM mpe_ai_evaluation_run WHERE id = :id
                """, new MapSqlParameterSource("id", id), this::mapEvaluationRun);
    }

    public List<EvaluationResult> listEvaluationResults(long runId) {
        return db.query("""
                SELECT id, run_id, case_key, passed, detail
                FROM mpe_ai_evaluation_result WHERE run_id = :runId ORDER BY id
                """, new MapSqlParameterSource("runId", runId), (rs, rowNum) ->
                new EvaluationResult(rs.getLong("id"), rs.getLong("run_id"), rs.getString("case_key"),
                        rs.getBoolean("passed"), rs.getString("detail")));
    }

    private Invocation mapInvocation(ResultSet rs, int rowNum) throws SQLException {
        return new Invocation(rs.getLong("id"), rs.getLong("school_id"), rs.getLong("requester_account_id"),
                rs.getString("purpose"), rs.getString("provider"), rs.getString("model"),
                rs.getString("prompt_version"), rs.getString("input_hash"), rs.getString("status"),
                rs.getString("error_code"), rs.getString("answer_text"), rs.getString("steps_json"),
                rs.getString("confidence"), rs.getBoolean("requires_human_review"),
                rs.getString("safety_flags_json"),
                rs.getObject("submitted_content_id") == null ? null : rs.getLong("submitted_content_id"),
                rs.getInt("latency_ms"), rs.getTimestamp("created_at").toInstant(),
                instant(rs.getTimestamp("completed_at")), rs.getInt("version"));
    }

    private EvaluationRun mapEvaluationRun(ResultSet rs, int rowNum) throws SQLException {
        return new EvaluationRun(rs.getLong("id"), rs.getLong("school_id"), rs.getString("provider"),
                rs.getString("model"), rs.getString("prompt_version"), rs.getInt("total_cases"),
                rs.getInt("passed_cases"), rs.getInt("score_percent"), rs.getLong("created_by_account_id"),
                rs.getTimestamp("created_at").toInstant());
    }

    private Instant instant(Timestamp timestamp) {
        return timestamp == null ? null : timestamp.toInstant();
    }
}
