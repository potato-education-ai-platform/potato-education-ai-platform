package com.mpe.platform.assessment.infrastructure;

import com.mpe.platform.assessment.domain.AssessmentModels.Homework;
import com.mpe.platform.assessment.domain.AssessmentModels.HomeworkQuestion;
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
public class HomeworkRepository {
    private final Db db;

    public HomeworkRepository(Db db) {
        this.db = db;
    }

    public long insert(long schoolId, long classId, String subjectCode, String title, String description,
                       Instant dueAt, String status, BigDecimal totalScore, long teacherId, Instant now) {
        return db.insert("""
                INSERT INTO mpe_homework
                    (school_id, class_id, subject_code, title, description, due_at, status, total_score,
                     created_by_teacher_id, created_at, updated_at, published_at)
                VALUES (:schoolId, :classId, :subjectCode, :title, :description, :dueAt, :status, :totalScore,
                        :teacherId, :now, :now, :publishedAt)
                """, new MapSqlParameterSource()
                .addValue("schoolId", schoolId)
                .addValue("classId", classId)
                .addValue("subjectCode", subjectCode)
                .addValue("title", title)
                .addValue("description", description)
                .addValue("dueAt", Timestamp.from(dueAt))
                .addValue("status", status)
                .addValue("totalScore", totalScore)
                .addValue("teacherId", teacherId)
                .addValue("now", Timestamp.from(now))
                .addValue("publishedAt", "PUBLISHED".equals(status) ? Timestamp.from(now) : null));
    }

    public void insertQuestion(long homeworkId, long questionId, int order, BigDecimal score) {
        db.update("""
                INSERT INTO mpe_homework_question (homework_id, question_id, question_order, score)
                VALUES (:homeworkId, :questionId, :questionOrder, :score)
                """, new MapSqlParameterSource().addValue("homeworkId", homeworkId)
                .addValue("questionId", questionId).addValue("questionOrder", order).addValue("score", score));
    }

    public Optional<Homework> findById(long id) {
        return db.queryOne("""
                SELECT id, school_id, class_id, subject_code, title, description, due_at, status,
                       total_score, created_by_teacher_id, created_at, published_at, version
                FROM mpe_homework WHERE id = :id
                """, new MapSqlParameterSource("id", id), HomeworkRepository::map);
    }

    public List<HomeworkQuestion> findQuestions(long homeworkId) {
        return db.query("""
                SELECT hq.question_id, hq.question_order, hq.score,
                       q.question_type, q.stem, q.reference_answer
                FROM mpe_homework_question hq
                JOIN mpe_question q ON q.id = hq.question_id
                WHERE hq.homework_id = :homeworkId
                ORDER BY hq.question_order
                """, new MapSqlParameterSource("homeworkId", homeworkId),
                (rs, rowNum) -> new HomeworkQuestion(rs.getLong("question_id"), rs.getInt("question_order"),
                        rs.getBigDecimal("score"), rs.getString("question_type"), rs.getString("stem"),
                        rs.getString("reference_answer")));
    }

    public List<Homework> listForTeacher(long teacherId, Long classId, Instant now) {
        String classFilter = classId == null ? "" : " AND h.class_id = :classId ";
        String sql = """
                SELECT DISTINCT h.id, h.school_id, h.class_id, h.subject_code, h.title, h.description,
                       h.due_at, h.status, h.total_score, h.created_by_teacher_id, h.created_at,
                       h.published_at, h.version
                FROM mpe_homework h
                JOIN mpe_teacher_assignment ta ON ta.class_id = h.class_id
                    AND ta.subject_code = h.subject_code
                    AND ta.teacher_id = :teacherId
                    AND ta.active_from <= :now AND (ta.active_to IS NULL OR ta.active_to > :now)
                WHERE 1 = 1
                """ + classFilter + " ORDER BY h.created_at DESC, h.id DESC";
        MapSqlParameterSource params = new MapSqlParameterSource()
                .addValue("teacherId", teacherId).addValue("now", Timestamp.from(now));
        if (classId != null) {
            params.addValue("classId", classId);
        }
        return db.query(sql, params, HomeworkRepository::map);
    }

    public List<Homework> listPublishedForClass(long classId) {
        return db.query("""
                SELECT id, school_id, class_id, subject_code, title, description, due_at, status,
                       total_score, created_by_teacher_id, created_at, published_at, version
                FROM mpe_homework
                WHERE class_id = :classId AND status = 'PUBLISHED'
                ORDER BY due_at DESC, id DESC
                """, new MapSqlParameterSource("classId", classId), HomeworkRepository::map);
    }

    public String findClassName(long classId) {
        return db.query("SELECT class_name FROM mpe_class WHERE id = :id",
                new MapSqlParameterSource("id", classId), (rs, rowNum) -> rs.getString("class_name"))
                .stream().findFirst().orElse("未知班级");
    }

    private static Homework map(ResultSet rs, int rowNum) throws SQLException {
        Timestamp publishedAt = rs.getTimestamp("published_at");
        return new Homework(rs.getLong("id"), rs.getLong("school_id"), rs.getLong("class_id"),
                rs.getString("subject_code"), rs.getString("title"), rs.getString("description"),
                rs.getTimestamp("due_at").toInstant(), rs.getString("status"), rs.getBigDecimal("total_score"),
                rs.getLong("created_by_teacher_id"), rs.getTimestamp("created_at").toInstant(),
                publishedAt == null ? null : publishedAt.toInstant(), rs.getInt("version"));
    }
}
