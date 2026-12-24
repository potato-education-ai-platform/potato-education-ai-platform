package com.mpe.platform.assessment.domain;

import java.math.BigDecimal;
import java.time.Instant;

public final class AssessmentModels {
    private AssessmentModels() {
    }

    public record Question(
            long id,
            long schoolId,
            String subjectCode,
            String questionType,
            int difficulty,
            String stem,
            String referenceAnswer,
            BigDecimal defaultScore,
            String status
    ) {
    }

    public record Homework(
            long id,
            long schoolId,
            long classId,
            String subjectCode,
            String title,
            String description,
            Instant dueAt,
            String status,
            BigDecimal totalScore,
            long createdByTeacherId,
            Instant createdAt,
            Instant publishedAt,
            int version
    ) {
    }

    public record HomeworkQuestion(
            long questionId,
            int questionOrder,
            BigDecimal score,
            String questionType,
            String stem,
            String referenceAnswer
    ) {
    }

    public record Submission(
            long id,
            long homeworkId,
            long studentId,
            String status,
            String contentText,
            String attachmentKey,
            Instant submittedAt,
            BigDecimal finalScore,
            String reviewStatus,
            int version
    ) {
    }

    public record SubmissionAnswerDetail(
            long id,
            long questionId,
            int questionOrder,
            String questionType,
            String stem,
            BigDecimal maxScore,
            String answerText,
            BigDecimal score,
            Boolean correct,
            String teacherComment
    ) {
    }

    public record SubmissionWithStudent(
            Submission submission,
            String studentName,
            String studentNo
    ) {
    }
}

