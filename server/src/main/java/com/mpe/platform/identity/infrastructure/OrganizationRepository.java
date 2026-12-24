package com.mpe.platform.identity.infrastructure;

import com.mpe.platform.common.persistence.Db;
import com.mpe.platform.identity.domain.IdentityModels.BoundChild;
import com.mpe.platform.identity.domain.IdentityModels.Guardian;
import com.mpe.platform.identity.domain.IdentityModels.Student;
import com.mpe.platform.identity.domain.IdentityModels.Teacher;
import com.mpe.platform.identity.domain.IdentityModels.TeacherClass;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.stereotype.Repository;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Optional;

@Repository
public class OrganizationRepository {
    private final Db db;

    public OrganizationRepository(Db db) {
        this.db = db;
    }

    public Optional<Teacher> findTeacherByAccountId(long accountId) {
        return db.queryOne("""
                SELECT id, account_id, school_id, staff_no, subject_code, title
                FROM mpe_teacher WHERE account_id = :accountId
                """, new MapSqlParameterSource("accountId", accountId),
                (rs, rowNum) -> new Teacher(rs.getLong("id"), rs.getLong("account_id"), rs.getLong("school_id"),
                        rs.getString("staff_no"), rs.getString("subject_code"), rs.getString("title")));
    }

    public Optional<Student> findStudentByAccountId(long accountId) {
        return db.queryOne("""
                SELECT id, account_id, school_id, student_no
                FROM mpe_student WHERE account_id = :accountId
                """, new MapSqlParameterSource("accountId", accountId),
                (rs, rowNum) -> new Student(rs.getLong("id"), rs.getLong("account_id"), rs.getLong("school_id"),
                        rs.getString("student_no")));
    }

    public Optional<Guardian> findGuardianByAccountId(long accountId) {
        return db.queryOne("""
                SELECT id, account_id FROM mpe_guardian WHERE account_id = :accountId
                """, new MapSqlParameterSource("accountId", accountId),
                (rs, rowNum) -> new Guardian(rs.getLong("id"), rs.getLong("account_id")));
    }

    public boolean isTeacherAssignedToClass(long teacherId, long classId, Instant now) {
        return db.queryLong("""
                SELECT COUNT(*) FROM mpe_teacher_assignment
                WHERE teacher_id = :teacherId AND class_id = :classId
                  AND active_from <= :now AND (active_to IS NULL OR active_to > :now)
                """, new MapSqlParameterSource()
                .addValue("teacherId", teacherId)
                .addValue("classId", classId)
                .addValue("now", Timestamp.from(now))) > 0;
    }

    public boolean isTeacherAssignedToClassSubject(long teacherId, long classId, String subjectCode, Instant now) {
        return db.queryLong("""
                SELECT COUNT(*) FROM mpe_teacher_assignment
                WHERE teacher_id = :teacherId AND class_id = :classId AND subject_code = :subjectCode
                  AND active_from <= :now AND (active_to IS NULL OR active_to > :now)
                """, new MapSqlParameterSource()
                .addValue("teacherId", teacherId)
                .addValue("classId", classId)
                .addValue("subjectCode", subjectCode)
                .addValue("now", Timestamp.from(now))) > 0;
    }

    public Optional<Long> findCurrentClassId(long studentId) {
        return db.query("""
                SELECT cs.class_id
                FROM mpe_class_student cs
                WHERE cs.student_id = :studentId AND cs.left_at IS NULL
                ORDER BY cs.joined_at DESC LIMIT 1
                """, new MapSqlParameterSource("studentId", studentId),
                (rs, rowNum) -> rs.getLong("class_id")).stream().findFirst();
    }

    public boolean isStudentInClass(long studentId, long classId) {
        return db.queryLong("""
                SELECT COUNT(*) FROM mpe_class_student
                WHERE student_id = :studentId AND class_id = :classId AND left_at IS NULL
                """, new MapSqlParameterSource().addValue("studentId", studentId).addValue("classId", classId)) > 0;
    }

    public List<TeacherClass> listAssignedClasses(long teacherId, Instant now) {
        return db.query("""
                SELECT c.id, c.class_code, c.class_name, c.grade_code,
                       GROUP_CONCAT(DISTINCT ta.subject_code ORDER BY ta.subject_code) AS subject_codes,
                       GROUP_CONCAT(DISTINCT ta.assignment_type ORDER BY ta.assignment_type) AS assignment_types
                FROM mpe_teacher_assignment ta
                JOIN mpe_class c ON c.id = ta.class_id
                WHERE ta.teacher_id = :teacherId
                  AND ta.active_from <= :now AND (ta.active_to IS NULL OR ta.active_to > :now)
                GROUP BY c.id, c.class_code, c.class_name, c.grade_code
                ORDER BY c.id
                """, new MapSqlParameterSource().addValue("teacherId", teacherId).addValue("now", Timestamp.from(now)),
                (rs, rowNum) -> new TeacherClass(rs.getLong("id"), rs.getString("class_code"),
                        rs.getString("class_name"), rs.getString("grade_code"),
                        rs.getString("subject_codes"), rs.getString("assignment_types")));
    }

    public List<BoundChild> listBoundChildren(long guardianId, Instant now) {
        return db.query("""
                SELECT s.id AS student_id, a.display_name AS name, s.student_no,
                       c.id AS class_id, c.class_name, sch.school_name
                FROM mpe_guardian_student_binding b
                JOIN mpe_guardian g ON g.id = b.guardian_id
                JOIN mpe_student s ON s.id = b.student_id
                JOIN mpe_account a ON a.id = s.account_id
                JOIN mpe_school sch ON sch.id = s.school_id
                LEFT JOIN mpe_class_student cs ON cs.student_id = s.id AND cs.left_at IS NULL
                LEFT JOIN mpe_class c ON c.id = cs.class_id
                WHERE b.guardian_id = :guardianId
                  AND b.status = 'ACTIVE'
                  AND (b.revoked_at IS NULL OR b.revoked_at > :now)
                ORDER BY s.id
                """, new MapSqlParameterSource().addValue("guardianId", guardianId).addValue("now", Timestamp.from(now)),
                (rs, rowNum) -> new BoundChild(rs.getLong("student_id"), rs.getString("name"),
                        rs.getString("student_no"),
                        rs.getObject("class_id") == null ? null : rs.getLong("class_id"),
                        rs.getString("class_name"), rs.getString("school_name")));
    }

    public boolean isGuardianBound(long guardianId, long studentId, Instant now) {
        return db.queryLong("""
                SELECT COUNT(*) FROM mpe_guardian_student_binding
                WHERE guardian_id = :guardianId AND student_id = :studentId
                  AND status = 'ACTIVE' AND (revoked_at IS NULL OR revoked_at > :now)
                """, new MapSqlParameterSource()
                .addValue("guardianId", guardianId).addValue("studentId", studentId).addValue("now", Timestamp.from(now))) > 0;
    }

    public Optional<Long> findClassId(long classId) {
        return db.query("SELECT id FROM mpe_class WHERE id = :id", new MapSqlParameterSource("id", classId),
                (rs, rowNum) -> rs.getLong("id")).stream().findFirst();
    }
}
