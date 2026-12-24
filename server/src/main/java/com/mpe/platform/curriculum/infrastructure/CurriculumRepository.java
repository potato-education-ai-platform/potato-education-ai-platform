package com.mpe.platform.curriculum.infrastructure;

import com.mpe.platform.common.persistence.Db;
import com.mpe.platform.curriculum.domain.CurriculumModels.Course;
import com.mpe.platform.curriculum.domain.CurriculumModels.Enrollment;
import com.mpe.platform.curriculum.domain.CurriculumModels.Lesson;
import com.mpe.platform.curriculum.domain.CurriculumModels.LessonProgress;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.stereotype.Repository;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Optional;

@Repository
public class CurriculumRepository {
    private final Db db;

    public CurriculumRepository(Db db) {
        this.db = db;
    }

    public long insertCourse(long schoolId, String title, String description, String subjectCode,
                             String gradeCode, String coverKey, String status, long creatorAccountId, Instant now) {
        return db.insert("""
                INSERT INTO mpe_course
                    (school_id, title, description, subject_code, grade_code, cover_key, status,
                     created_by_account_id, created_at, updated_at)
                VALUES (:schoolId, :title, :description, :subjectCode, :gradeCode, :coverKey, :status,
                        :creatorAccountId, :now, :now)
                """, new MapSqlParameterSource()
                .addValue("schoolId", schoolId).addValue("title", title).addValue("description", description)
                .addValue("subjectCode", subjectCode).addValue("gradeCode", gradeCode).addValue("coverKey", coverKey)
                .addValue("status", status).addValue("creatorAccountId", creatorAccountId)
                .addValue("now", Timestamp.from(now)));
    }

    public Optional<Course> findCourse(long id) {
        return db.queryOne(courseSelect() + " WHERE id = :id", new MapSqlParameterSource("id", id), this::mapCourse);
    }

    public Optional<Course> findCourseForUpdate(long id) {
        return db.queryOne(courseSelect() + " WHERE id = :id FOR UPDATE",
                new MapSqlParameterSource("id", id), this::mapCourse);
    }

    public List<Course> listTeacherCourses(long creatorAccountId) {
        return db.query(courseSelect() + " WHERE created_by_account_id = :creatorAccountId ORDER BY updated_at DESC, id DESC",
                new MapSqlParameterSource("creatorAccountId", creatorAccountId), this::mapCourse);
    }

    public List<Course> listPublished(long schoolId, String subjectCode) {
        if (subjectCode == null || subjectCode.isBlank()) {
            return db.query(courseSelect() + """
                     WHERE school_id = :schoolId AND status = 'PUBLISHED'
                     ORDER BY published_at DESC, id DESC
                    """, new MapSqlParameterSource("schoolId", schoolId), this::mapCourse);
        }
        return db.query(courseSelect() + """
                 WHERE school_id = :schoolId AND status = 'PUBLISHED' AND subject_code = :subjectCode
                 ORDER BY published_at DESC, id DESC
                """, new MapSqlParameterSource().addValue("schoolId", schoolId).addValue("subjectCode", subjectCode),
                this::mapCourse);
    }

    public List<Course> listForAdmin(long schoolId, String status) {
        if (status == null || status.isBlank()) {
            return db.query(courseSelect() + " WHERE school_id = :schoolId ORDER BY updated_at DESC, id DESC",
                    new MapSqlParameterSource("schoolId", schoolId), this::mapCourse);
        }
        return db.query(courseSelect() + """
                 WHERE school_id = :schoolId AND status = :status
                 ORDER BY updated_at DESC, id DESC
                """, new MapSqlParameterSource().addValue("schoolId", schoolId).addValue("status", status),
                this::mapCourse);
    }

    public int submitForReview(long courseId, long creatorAccountId, Instant now) {
        return db.update("""
                UPDATE mpe_course
                SET status = 'PENDING_REVIEW', submitted_at = :now, updated_at = :now, version = version + 1
                WHERE id = :courseId AND created_by_account_id = :creatorAccountId
                  AND status IN ('DRAFT', 'REJECTED')
                """, new MapSqlParameterSource().addValue("courseId", courseId)
                .addValue("creatorAccountId", creatorAccountId).addValue("now", Timestamp.from(now)));
    }

    public int review(long courseId, long schoolId, String status, Instant now) {
        return db.update("""
                UPDATE mpe_course
                SET status = :status,
                    published_at = CASE WHEN :status = 'PUBLISHED' THEN :now ELSE published_at END,
                    updated_at = :now, version = version + 1
                WHERE id = :courseId AND school_id = :schoolId AND status = 'PENDING_REVIEW'
                """, new MapSqlParameterSource().addValue("status", status).addValue("now", Timestamp.from(now))
                .addValue("courseId", courseId).addValue("schoolId", schoolId));
    }

    public void insertCourseReview(long courseId, long reviewerAccountId, String decision,
                                   String comment, Instant reviewedAt) {
        db.update("""
                INSERT INTO mpe_course_review (course_id, reviewer_account_id, decision, comment, reviewed_at)
                VALUES (:courseId, :reviewerAccountId, :decision, :comment, :reviewedAt)
                """, new MapSqlParameterSource().addValue("courseId", courseId)
                .addValue("reviewerAccountId", reviewerAccountId).addValue("decision", decision)
                .addValue("comment", comment).addValue("reviewedAt", Timestamp.from(reviewedAt)));
    }

    public String findDisplayName(long accountId) {
        return db.query("SELECT display_name FROM mpe_account WHERE id = :id",
                new MapSqlParameterSource("id", accountId), (rs, rowNum) -> rs.getString("display_name"))
                .stream().findFirst().orElse("未知教师");
    }

    public int lessonCount(long courseId) {
        return (int) db.queryLong("SELECT COUNT(*) FROM mpe_lesson WHERE course_id = :courseId",
                new MapSqlParameterSource("courseId", courseId));
    }

    public int totalDurationSeconds(long courseId) {
        return (int) db.queryLong("SELECT COALESCE(SUM(duration_seconds), 0) FROM mpe_lesson WHERE course_id = :courseId",
                new MapSqlParameterSource("courseId", courseId));
    }

    public List<Lesson> findLessons(long courseId) {
        return db.query("""
                SELECT id, course_id, lesson_no, title, content_text, video_key, duration_seconds
                FROM mpe_lesson WHERE course_id = :courseId ORDER BY lesson_no, id
                """, new MapSqlParameterSource("courseId", courseId), this::mapLesson);
    }

    public Optional<Lesson> findLesson(long lessonId) {
        return db.queryOne("""
                SELECT id, course_id, lesson_no, title, content_text, video_key, duration_seconds
                FROM mpe_lesson WHERE id = :lessonId
                """, new MapSqlParameterSource("lessonId", lessonId), this::mapLesson);
    }

    public long insertLesson(long courseId, int lessonNo, String title, String contentText,
                             String videoKey, int durationSeconds) {
        return db.insert("""
                INSERT INTO mpe_lesson (course_id, lesson_no, title, content_text, video_key, duration_seconds)
                VALUES (:courseId, :lessonNo, :title, :contentText, :videoKey, :durationSeconds)
                """, new MapSqlParameterSource().addValue("courseId", courseId)
                .addValue("lessonNo", lessonNo).addValue("title", title)
                .addValue("contentText", contentText).addValue("videoKey", videoKey)
                .addValue("durationSeconds", durationSeconds));
    }

    public int touchCourse(long courseId, Instant now) {
        return db.update("""
                UPDATE mpe_course SET updated_at = :now, version = version + 1 WHERE id = :courseId
                """, new MapSqlParameterSource().addValue("courseId", courseId).addValue("now", Timestamp.from(now)));
    }

    public Optional<Enrollment> findEnrollment(long courseId, long studentId) {
        return db.queryOne("""
                SELECT id, course_id, student_id, status, enrolled_at, completed_at
                FROM mpe_course_enrollment WHERE course_id = :courseId AND student_id = :studentId
                """, new MapSqlParameterSource().addValue("courseId", courseId).addValue("studentId", studentId),
                this::mapEnrollment);
    }

    public Optional<Enrollment> findEnrollmentForUpdate(long courseId, long studentId) {
        return db.queryOne("""
                SELECT id, course_id, student_id, status, enrolled_at, completed_at
                FROM mpe_course_enrollment WHERE course_id = :courseId AND student_id = :studentId FOR UPDATE
                """, new MapSqlParameterSource().addValue("courseId", courseId).addValue("studentId", studentId),
                this::mapEnrollment);
    }

    public Optional<Enrollment> findEnrollmentById(long enrollmentId) {
        return db.queryOne("""
                SELECT id, course_id, student_id, status, enrolled_at, completed_at
                FROM mpe_course_enrollment WHERE id = :id
                """, new MapSqlParameterSource("id", enrollmentId), this::mapEnrollment);
    }

    public EnrollmentInsertOutcome insertEnrollmentIfAbsent(long courseId, long studentId, Instant now) {
        int inserted = db.update("""
                INSERT IGNORE INTO mpe_course_enrollment (course_id, student_id, status, enrolled_at)
                VALUES (:courseId, :studentId, 'ACTIVE', :now)
                """, new MapSqlParameterSource().addValue("courseId", courseId)
                .addValue("studentId", studentId).addValue("now", Timestamp.from(now)));
        // 锁等待后的当前读：并发事务先插入时仍能读到唯一记录，不会因 RR 旧快照误报不存在。
        Enrollment enrollment = findEnrollmentForUpdate(courseId, studentId).orElseThrow();
        return new EnrollmentInsertOutcome(enrollment, inserted == 1);
    }

    public void markEnrollmentCompleted(long enrollmentId, Instant now) {
        db.update("""
                UPDATE mpe_course_enrollment
                SET status = 'COMPLETED', completed_at = COALESCE(completed_at, :now)
                WHERE id = :id
                """, new MapSqlParameterSource().addValue("id", enrollmentId).addValue("now", Timestamp.from(now)));
    }

    public Optional<LessonProgress> findProgress(long enrollmentId, long lessonId) {
        return db.queryOne(progressSelect() + " WHERE enrollment_id = :enrollmentId AND lesson_id = :lessonId",
                new MapSqlParameterSource().addValue("enrollmentId", enrollmentId).addValue("lessonId", lessonId),
                this::mapProgress);
    }

    public Optional<LessonProgress> findProgressForUpdate(long enrollmentId, long lessonId) {
        return db.queryOne(progressSelect() + " WHERE enrollment_id = :enrollmentId AND lesson_id = :lessonId FOR UPDATE",
                new MapSqlParameterSource().addValue("enrollmentId", enrollmentId).addValue("lessonId", lessonId),
                this::mapProgress);
    }

    public Optional<LessonProgress> findProgressById(long id) {
        return db.queryOne(progressSelect() + " WHERE id = :id", new MapSqlParameterSource("id", id), this::mapProgress);
    }

    public List<LessonProgress> listProgress(long enrollmentId) {
        return db.query(progressSelect() + " WHERE enrollment_id = :enrollmentId ORDER BY lesson_id",
                new MapSqlParameterSource("enrollmentId", enrollmentId), this::mapProgress);
    }

    public List<LessonProgress> listProgressForUpdate(long enrollmentId) {
        return db.query(progressSelect() + " WHERE enrollment_id = :enrollmentId ORDER BY lesson_id FOR UPDATE",
                new MapSqlParameterSource("enrollmentId", enrollmentId), this::mapProgress);
    }

    public long insertProgress(long enrollmentId, long lessonId, int progressPercent, int lastPositionSeconds,
                               String status, Instant completedAt, Instant now) {
        return db.insert("""
                INSERT INTO mpe_lesson_progress
                    (enrollment_id, lesson_id, progress_percent, last_position_seconds, status, completed_at, updated_at)
                VALUES (:enrollmentId, :lessonId, :progressPercent, :lastPositionSeconds, :status, :completedAt, :now)
                """, new MapSqlParameterSource().addValue("enrollmentId", enrollmentId).addValue("lessonId", lessonId)
                .addValue("progressPercent", progressPercent).addValue("lastPositionSeconds", lastPositionSeconds)
                .addValue("status", status).addValue("completedAt", completedAt == null ? null : Timestamp.from(completedAt))
                .addValue("now", Timestamp.from(now)));
    }

    public int updateProgress(long id, int progressPercent, int lastPositionSeconds, String status,
                              Instant completedAt, Instant now) {
        return db.update("""
                UPDATE mpe_lesson_progress
                SET progress_percent = :progressPercent, last_position_seconds = :lastPositionSeconds,
                    status = :status, completed_at = :completedAt, updated_at = :now
                WHERE id = :id
                """, new MapSqlParameterSource().addValue("id", id).addValue("progressPercent", progressPercent)
                .addValue("lastPositionSeconds", lastPositionSeconds).addValue("status", status)
                .addValue("completedAt", completedAt == null ? null : Timestamp.from(completedAt))
                .addValue("now", Timestamp.from(now)));
    }

    private String courseSelect() {
        return """
                SELECT id, school_id, title, description, subject_code, grade_code, cover_key, status,
                       created_by_account_id, submitted_at, published_at, created_at, updated_at, version
                FROM mpe_course
                """;
    }

    private String progressSelect() {
        return """
                SELECT id, enrollment_id, lesson_id, progress_percent, last_position_seconds,
                       status, completed_at, updated_at
                FROM mpe_lesson_progress
                """;
    }

    private Course mapCourse(ResultSet rs, int rowNum) throws SQLException {
        return new Course(rs.getLong("id"), rs.getLong("school_id"), rs.getString("title"),
                rs.getString("description"), rs.getString("subject_code"), rs.getString("grade_code"),
                rs.getString("cover_key"), rs.getString("status"), rs.getLong("created_by_account_id"),
                instant(rs.getTimestamp("submitted_at")), instant(rs.getTimestamp("published_at")),
                rs.getTimestamp("created_at").toInstant(), rs.getTimestamp("updated_at").toInstant(),
                rs.getInt("version"));
    }

    private Lesson mapLesson(ResultSet rs, int rowNum) throws SQLException {
        return new Lesson(rs.getLong("id"), rs.getLong("course_id"), rs.getInt("lesson_no"),
                rs.getString("title"), rs.getString("content_text"), rs.getString("video_key"),
                rs.getInt("duration_seconds"));
    }

    private Enrollment mapEnrollment(ResultSet rs, int rowNum) throws SQLException {
        return new Enrollment(rs.getLong("id"), rs.getLong("course_id"), rs.getLong("student_id"),
                rs.getString("status"), rs.getTimestamp("enrolled_at").toInstant(),
                instant(rs.getTimestamp("completed_at")));
    }

    private LessonProgress mapProgress(ResultSet rs, int rowNum) throws SQLException {
        return new LessonProgress(rs.getLong("id"), rs.getLong("enrollment_id"), rs.getLong("lesson_id"),
                rs.getInt("progress_percent"), rs.getInt("last_position_seconds"), rs.getString("status"),
                instant(rs.getTimestamp("completed_at")), rs.getTimestamp("updated_at").toInstant());
    }

    private Instant instant(Timestamp timestamp) {
        return timestamp == null ? null : timestamp.toInstant();
    }

    public record EnrollmentInsertOutcome(Enrollment enrollment, boolean created) {
    }
}
