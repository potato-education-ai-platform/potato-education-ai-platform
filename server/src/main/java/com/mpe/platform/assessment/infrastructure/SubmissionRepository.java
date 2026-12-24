package com.mpe.platform.assessment.infrastructure;

import com.mpe.platform.assessment.domain.AssessmentModels.Submission;
import com.mpe.platform.assessment.domain.AssessmentModels.SubmissionAnswerDetail;
import com.mpe.platform.assessment.domain.AssessmentModels.SubmissionWithStudent;
import com.mpe.platform.common.persistence.Db;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.stereotype.Repository;

import java.math.BigDecimal;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Optional;

@Repository
public class SubmissionRepository {
    private final Db db;

    public SubmissionRepository(Db db) {
        this.db = db;
    }

    public Optional<Submission> findById(long id) {
        return db.queryOne(baseSelect() + " WHERE id = :id", new MapSqlParameterSource("id", id),
                SubmissionRepository::map);
    }

    public Optional<Submission> findByIdForUpdate(long id) {
        return db.queryOne(baseSelect() + " WHERE id = :id FOR UPDATE", new MapSqlParameterSource("id", id),
                SubmissionRepository::map);
    }

    public Optional<Submission> findByHomeworkAndStudent(long homeworkId, long studentId) {
        return db.queryOne(baseSelect() + " WHERE homework_id = :homeworkId AND student_id = :studentId",
                new MapSqlParameterSource().addValue("homeworkId", homeworkId).addValue("studentId", studentId),
                SubmissionRepository::map);
    }

    public Optional<Submission> findByHomeworkAndStudentForUpdate(long homeworkId, long studentId) {
        return db.queryOne(baseSelect() + " WHERE homework_id = :homeworkId AND student_id = :studentId FOR UPDATE",
                new MapSqlParameterSource().addValue("homeworkId", homeworkId).addValue("studentId", studentId),
                SubmissionRepository::map);
    }

    public long insertSubmission(long homeworkId, long studentId, String contentText, String attachmentKey,
                                 Instant submittedAt) {
        return db.insert("""
                INSERT INTO mpe_submission
                    (homework_id, student_id, status, content_text, attachment_key, submitted_at, review_status)
                VALUES (:homeworkId, :studentId, 'SUBMITTED', :contentText, :attachmentKey, :submittedAt, 'PENDING')
                """, new MapSqlParameterSource()
                .addValue("homeworkId", homeworkId)
                .addValue("studentId", studentId)
                .addValue("contentText", contentText)
                .addValue("attachmentKey", attachmentKey)
                .addValue("submittedAt", Timestamp.from(submittedAt)));
    }

    public long insertAnswer(long submissionId, long questionId, String answerText) {
        return db.insert("""
                INSERT INTO mpe_submission_answer (submission_id, question_id, answer_text)
                VALUES (:submissionId, :questionId, :answerText)
                """, new MapSqlParameterSource().addValue("submissionId", submissionId)
                .addValue("questionId", questionId).addValue("answerText", answerText));
    }

    public List<SubmissionAnswerDetail> findAnswerDetails(long submissionId) {
        return db.query("""
                SELECT a.id, a.question_id, hq.question_order, q.question_type, q.stem,
                       hq.score AS max_score, a.answer_text, a.score, a.is_correct, a.teacher_comment
                FROM mpe_submission_answer a
                JOIN mpe_submission s ON s.id = a.submission_id
                JOIN mpe_homework_question hq ON hq.homework_id = s.homework_id AND hq.question_id = a.question_id
                JOIN mpe_question q ON q.id = a.question_id
                WHERE a.submission_id = :submissionId
                ORDER BY hq.question_order
                """, new MapSqlParameterSource("submissionId", submissionId),
                (rs, rowNum) -> new SubmissionAnswerDetail(rs.getLong("id"), rs.getLong("question_id"),
                        rs.getInt("question_order"), rs.getString("question_type"), rs.getString("stem"),
                        rs.getBigDecimal("max_score"), rs.getString("answer_text"), rs.getBigDecimal("score"),
                        rs.getObject("is_correct") == null ? null : rs.getBoolean("is_correct"),
                        rs.getString("teacher_comment")));
    }

    public List<SubmissionWithStudent> findByHomeworkWithStudent(long homeworkId) {
        return db.query("""
                SELECT s.id, s.homework_id, s.student_id, s.status, s.content_text, s.attachment_key,
                       s.submitted_at, s.final_score, s.review_status, s.version,
                       a.display_name AS student_name, st.student_no
                FROM mpe_submission s
                JOIN mpe_student st ON st.id = s.student_id
                JOIN mpe_account a ON a.id = st.account_id
                WHERE s.homework_id = :homeworkId
                ORDER BY s.submitted_at, s.id
                """, new MapSqlParameterSource("homeworkId", homeworkId), (rs, rowNum) ->
                        new SubmissionWithStudent(map(rs, rowNum), rs.getString("student_name"), rs.getString("student_no")));
    }

    public int updateAnswerGrade(long answerId, BigDecimal score, boolean correct, String comment) {
        return db.update("""
                UPDATE mpe_submission_answer
                SET score = :score, is_correct = :correct, teacher_comment = :comment
                WHERE id = :id
                """, new MapSqlParameterSource().addValue("score", score).addValue("correct", correct)
                .addValue("comment", comment).addValue("id", answerId));
    }

    public int markReviewed(long submissionId, BigDecimal finalScore, Instant reviewedAt) {
        return db.update("""
                UPDATE mpe_submission
                SET status = 'REVIEWED', review_status = 'REVIEWED', final_score = :finalScore,
                    version = version + 1, updated_at = :reviewedAt
                WHERE id = :submissionId AND review_status = 'PENDING'
                """, new MapSqlParameterSource().addValue("finalScore", finalScore)
                .addValue("reviewedAt", Timestamp.from(reviewedAt)).addValue("submissionId", submissionId));
    }

    public int deleteAnswers(long submissionId) {
        return db.update("DELETE FROM mpe_submission_answer WHERE submission_id = :submissionId",
                new MapSqlParameterSource("submissionId", submissionId));
    }

    public int deletePendingSubmission(long submissionId, long studentId) {
        return db.update("""
                DELETE FROM mpe_submission
                WHERE id = :submissionId AND student_id = :studentId
                  AND status = 'SUBMITTED' AND review_status = 'PENDING'
                """, new MapSqlParameterSource().addValue("submissionId", submissionId)
                .addValue("studentId", studentId));
    }

    public long insertReview(long submissionId, long reviewerAccountId, BigDecimal totalScore,
                             String comment, Instant reviewedAt) {
        return db.insert("""
                INSERT INTO mpe_submission_review
                    (submission_id, reviewer_account_id, total_score, comment, reviewed_at)
                VALUES (:submissionId, :reviewerAccountId, :totalScore, :comment, :reviewedAt)
                """, new MapSqlParameterSource().addValue("submissionId", submissionId)
                .addValue("reviewerAccountId", reviewerAccountId).addValue("totalScore", totalScore)
                .addValue("comment", comment).addValue("reviewedAt", Timestamp.from(reviewedAt)));
    }

    public void insertMistake(long studentId, long questionId, long sourceAnswerId) {
        db.update("""
                INSERT INTO mpe_mistake (student_id, question_id, source_answer_id, error_type)
                VALUES (:studentId, :questionId, :sourceAnswerId, 'WRONG_ANSWER')
                """, new MapSqlParameterSource().addValue("studentId", studentId)
                .addValue("questionId", questionId).addValue("sourceAnswerId", sourceAnswerId));
    }

    private String baseSelect() {
        return """
                SELECT id, homework_id, student_id, status, content_text, attachment_key,
                       submitted_at, final_score, review_status, version
                FROM mpe_submission
                """;
    }

    private static Submission map(ResultSet rs, int rowNum) throws SQLException {
        return new Submission(rs.getLong("id"), rs.getLong("homework_id"), rs.getLong("student_id"),
                rs.getString("status"), rs.getString("content_text"), rs.getString("attachment_key"),
                rs.getTimestamp("submitted_at").toInstant(), rs.getBigDecimal("final_score"),
                rs.getString("review_status"), rs.getInt("version"));
    }
}
