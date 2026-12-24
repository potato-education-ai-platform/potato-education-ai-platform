package com.mpe.platform.curriculum.domain;

import java.time.Instant;

public final class CurriculumModels {
    private CurriculumModels() {
    }

    public record Course(
            long id,
            long schoolId,
            String title,
            String description,
            String subjectCode,
            String gradeCode,
            String coverKey,
            String status,
            long createdByAccountId,
            Instant submittedAt,
            Instant publishedAt,
            Instant createdAt,
            Instant updatedAt,
            int version
    ) {
    }

    public record Lesson(
            long id,
            long courseId,
            int lessonNo,
            String title,
            String contentText,
            String videoKey,
            int durationSeconds
    ) {
    }

    public record Enrollment(
            long id,
            long courseId,
            long studentId,
            String status,
            Instant enrolledAt,
            Instant completedAt
    ) {
    }

    public record LessonProgress(
            long id,
            long enrollmentId,
            long lessonId,
            int progressPercent,
            int lastPositionSeconds,
            String status,
            Instant completedAt,
            Instant updatedAt
    ) {
    }
}

