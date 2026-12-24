package com.mpe.platform.assessment.infrastructure;

import com.mpe.platform.assessment.domain.AssessmentModels.Question;
import com.mpe.platform.common.persistence.Db;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.stereotype.Repository;

import java.util.Collection;
import java.util.List;

@Repository
public class QuestionRepository {
    private final Db db;

    public QuestionRepository(Db db) {
        this.db = db;
    }

    public List<Question> listBySchool(long schoolId, String subjectCode) {
        if (subjectCode == null || subjectCode.isBlank()) {
            return db.query(baseSelect() + " WHERE school_id = :schoolId AND status = 'ACTIVE' ORDER BY id",
                    new MapSqlParameterSource("schoolId", schoolId), QuestionRepository::map);
        }
        return db.query(baseSelect() + """
                 WHERE school_id = :schoolId AND status = 'ACTIVE' AND subject_code = :subjectCode ORDER BY id
                """, new MapSqlParameterSource().addValue("schoolId", schoolId).addValue("subjectCode", subjectCode),
                QuestionRepository::map);
    }

    public List<Question> findByIdsForSchool(long schoolId, Collection<Long> ids) {
        if (ids.isEmpty()) {
            return List.of();
        }
        return db.query(baseSelect() + """
                 WHERE school_id = :schoolId AND status = 'ACTIVE' AND id IN (:ids) ORDER BY id
                """, new MapSqlParameterSource().addValue("schoolId", schoolId).addValue("ids", ids),
                QuestionRepository::map);
    }

    private String baseSelect() {
        return """
                SELECT id, school_id, subject_code, question_type, difficulty, stem,
                       reference_answer, default_score, status
                FROM mpe_question
                """;
    }

    private static Question map(java.sql.ResultSet rs, int rowNum) throws java.sql.SQLException {
        return new Question(rs.getLong("id"), rs.getLong("school_id"), rs.getString("subject_code"),
                rs.getString("question_type"), rs.getInt("difficulty"), rs.getString("stem"),
                rs.getString("reference_answer"), rs.getBigDecimal("default_score"), rs.getString("status"));
    }
}

