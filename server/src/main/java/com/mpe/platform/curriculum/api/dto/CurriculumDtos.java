package com.mpe.platform.curriculum.api.dto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

import java.time.Instant;
import java.util.List;

public final class CurriculumDtos {
    private CurriculumDtos() {
    }

    public record CreateCourseRequest(
            @NotBlank @Size(max = 160) String title,
            @Size(max = 2000) String description,
            @NotBlank @Size(max = 32) String subjectCode,
            @NotBlank @Size(max = 20) String gradeCode,
            @Size(max = 512) String coverKey
    ) {
    }

    public record CreateLessonRequest(
            @NotNull @Min(1) @Max(9999) Integer lessonNo,
            @NotBlank @Size(max = 160) String title,
            @Size(max = 50000) String contentText,
            @Size(max = 512) String videoKey,
            @Min(0) @Max(86400) Integer durationSeconds
    ) {
    }

    public record ReviewCourseRequest(
            @NotBlank @Pattern(regexp = "APPROVE|REJECT") String decision,
            @Size(max = 1000) String comment
    ) {
    }

    public record UpdateProgressRequest(
            @NotNull @Min(0) @Max(100) Integer progressPercent,
            @Min(0) @Max(86400) Integer lastPositionSeconds
    ) {
    }

    public record CourseView(
            long id,
            String title,
            String description,
            String subjectCode,
            String gradeCode,
            String coverKey,
            String status,
            long createdByAccountId,
            String teacherName,
            int lessonCount,
            int totalDurationSeconds,
            Instant submittedAt,
            Instant publishedAt,
            Instant createdAt,
            Instant updatedAt,
            int version
    ) {
    }

    public record LessonView(
            long id,
            long courseId,
            int lessonNo,
            String title,
            String contentText,
            String videoKey,
            int durationSeconds
    ) {
    }

    public record LessonProgressView(
            long enrollmentId,
            long courseId,
            long lessonId,
            int progressPercent,
            int lastPositionSeconds,
            String status,
            Instant completedAt,
            Instant updatedAt
    ) {
    }

    public record StudentCourseView(
            long id,
            String title,
            String description,
            String subjectCode,
            String gradeCode,
            String coverKey,
            String teacherName,
            int lessonCount,
            int totalDurationSeconds,
            boolean enrolled,
            Long enrollmentId,
            Integer progressPercent
    ) {
    }

    public record CourseDetailView(
            CourseView course,
            List<LessonView> lessons,
            Boolean enrolled,
            Long enrollmentId,
            Integer progressPercent,
            List<LessonProgressView> lessonProgress
    ) {
    }

    public record EnrollmentResult(
            long enrollmentId,
            long courseId,
            long studentId,
            String status,
            Instant enrolledAt,
            Instant completedAt
    ) {
    }
}
