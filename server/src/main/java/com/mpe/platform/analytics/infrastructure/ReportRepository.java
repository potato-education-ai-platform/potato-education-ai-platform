package com.mpe.platform.analytics.infrastructure;

import com.mpe.platform.analytics.api.dto.ReportView;
import com.mpe.platform.common.persistence.Db;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.stereotype.Repository;

import java.math.BigDecimal;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.Optional;

@Repository
public class ReportRepository {
    private final Db db;

    public ReportRepository(Db db) {
        this.db = db;
    }

    public Optional<ReportView> findByStudentId(long studentId) {
        return db.queryOne("""
                SELECT r.student_id, a.display_name AS student_name, s.student_no,
                       r.submitted_count, r.reviewed_count, r.earned_total, r.possible_total,
                       r.mastery_rate, r.generated_at, r.version
                FROM mpe_report r
                JOIN mpe_student s ON s.id = r.student_id
                JOIN mpe_account a ON a.id = s.account_id
                WHERE r.student_id = :studentId
                """, new MapSqlParameterSource("studentId", studentId), ReportRepository::map);
    }

    public int countSubmitted(long studentId) {
        return (int) db.queryLong("SELECT COUNT(*) FROM mpe_submission WHERE student_id = :studentId",
                new MapSqlParameterSource("studentId", studentId));
    }

    public ReviewedFacts reviewedFacts(long studentId) {
        return db.queryOneRequired("""
                SELECT COUNT(*) AS reviewed_count,
                       COALESCE(SUM(s.final_score), 0) AS earned_total,
                       COALESCE(SUM((
                           SELECT COALESCE(SUM(hq.score), 0)
                           FROM mpe_homework_question hq
                           WHERE hq.homework_id = s.homework_id
                       )), 0) AS possible_total
                FROM mpe_submission s
                WHERE s.student_id = :studentId AND s.review_status = 'REVIEWED'
                """, new MapSqlParameterSource("studentId", studentId),
                (rs, rowNum) -> new ReviewedFacts(rs.getInt("reviewed_count"),
                        rs.getBigDecimal("earned_total"), rs.getBigDecimal("possible_total")));
    }

    public void upsert(long schoolId, long studentId, int submittedCount, int reviewedCount,
                       BigDecimal earnedTotal, BigDecimal possibleTotal, BigDecimal masteryRate, Instant generatedAt) {
        db.update("""
                INSERT INTO mpe_report
                    (school_id, student_id, submitted_count, reviewed_count, earned_total,
                     possible_total, mastery_rate, generated_at, version)
                VALUES (:schoolId, :studentId, :submittedCount, :reviewedCount, :earnedTotal,
                        :possibleTotal, :masteryRate, :generatedAt, 0)
                ON DUPLICATE KEY UPDATE
                    submitted_count = VALUES(submitted_count),
                    reviewed_count = VALUES(reviewed_count),
                    earned_total = VALUES(earned_total),
                    possible_total = VALUES(possible_total),
                    mastery_rate = VALUES(mastery_rate),
                    generated_at = VALUES(generated_at),
                    version = version + 1
                """, new MapSqlParameterSource()
                .addValue("schoolId", schoolId)
                .addValue("studentId", studentId)
                .addValue("submittedCount", submittedCount)
                .addValue("reviewedCount", reviewedCount)
                .addValue("earnedTotal", earnedTotal)
                .addValue("possibleTotal", possibleTotal)
                .addValue("masteryRate", masteryRate)
                .addValue("generatedAt", Timestamp.from(generatedAt)));
    }

    public Optional<Long> findSchoolIdByStudentId(long studentId) {
        return db.query("SELECT school_id FROM mpe_student WHERE id = :id",
                new MapSqlParameterSource("id", studentId), (rs, rowNum) -> rs.getLong("school_id"))
                .stream().findFirst();
    }

    public record ReviewedFacts(int reviewedCount, BigDecimal earnedTotal, BigDecimal possibleTotal) {
    }

    private static ReportView map(ResultSet rs, int rowNum) throws SQLException {
        return new ReportView(rs.getLong("student_id"), rs.getString("student_name"),
                rs.getString("student_no"), rs.getInt("submitted_count"), rs.getInt("reviewed_count"),
                rs.getBigDecimal("earned_total"), rs.getBigDecimal("possible_total"),
                rs.getBigDecimal("mastery_rate"), rs.getTimestamp("generated_at").toInstant(), rs.getInt("version"));
    }
}

