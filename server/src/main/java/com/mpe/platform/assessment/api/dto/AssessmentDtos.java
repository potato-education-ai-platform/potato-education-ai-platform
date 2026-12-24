package com.mpe.platform.assessment.api.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.Future;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;

public final class AssessmentDtos {
    private AssessmentDtos() {
    }

    public record HomeworkQuestionRequest(
            @NotNull Long questionId,
            @NotNull @DecimalMin("0.01") @Digits(integer = 4, fraction = 2) BigDecimal score
    ) {
    }

    public record CreateHomeworkRequest(
            @NotNull Long classId,
            @NotBlank @Size(max = 32) String subjectCode,
            @NotBlank @Size(max = 160) String title,
            @Size(max = 1000) String description,
            @NotNull @Future Instant dueAt,
            @NotEmpty @Size(max = 100) List<@NotNull @Valid HomeworkQuestionRequest> questions
    ) {
    }

    public record QuestionView(
            long id,
            String subjectCode,
            String questionType,
            int difficulty,
            String stem,
            String referenceAnswer,
            BigDecimal defaultScore
    ) {
    }

    public record HomeworkQuestionView(
            long questionId,
            int order,
            BigDecimal score,
            String questionType,
            String stem
    ) {
    }

    public record HomeworkView(
            long id,
            long classId,
            String className,
            String subjectCode,
            String title,
            String description,
            Instant dueAt,
            String status,
            BigDecimal totalScore,
            Instant publishedAt,
            List<HomeworkQuestionView> questions
    ) {
    }

    public record StudentHomeworkView(
            long id,
            long classId,
            String className,
            String subjectCode,
            String title,
            String description,
            Instant dueAt,
            String status,
            BigDecimal totalScore,
            Instant publishedAt,
            List<HomeworkQuestionView> questions,
            Long submissionId,
            String submissionStatus,
            String reviewStatus,
            BigDecimal finalScore
    ) {
    }

    public record SubmissionAnswerRequest(
            @NotNull Long questionId,
            @Size(max = 10000) String answerText
    ) {
    }

    public record SubmitHomeworkRequest(
            @NotNull Long homeworkId,
            @Size(max = 10000) String contentText,
            @Size(max = 512) String attachmentKey,
            @NotEmpty @Size(max = 200) List<@NotNull @Valid SubmissionAnswerRequest> answers
    ) {
    }

    public record SubmitResult(
            long submissionId,
            long homeworkId,
            String status,
            String reviewStatus,
            Instant submittedAt
    ) {
    }

    public record WithdrawHomeworkRequest(
            @NotNull Long homeworkId
    ) {
    }

    public record WithdrawResult(
            long submissionId,
            long homeworkId,
            String status,
            Instant withdrawnAt
    ) {
    }

    public record ReviewAnswerRequest(
            @NotNull Long questionId,
            @NotNull @DecimalMin("0.00") @Digits(integer = 4, fraction = 2) BigDecimal score,
            @Size(max = 500) String comment
    ) {
    }

    public record ReviewSubmissionRequest(
            @NotNull Long submissionId,
            @NotEmpty @Size(max = 200) List<@NotNull @Valid ReviewAnswerRequest> answers,
            @Size(max = 1000) String overallComment
    ) {
    }

    public record ReviewResult(
            long submissionId,
            String reviewStatus,
            BigDecimal finalScore,
            Instant reviewedAt,
            String outboxEventId
    ) {
    }

    public record SubmissionAnswerView(
            long answerId,
            long questionId,
            int order,
            String questionType,
            String stem,
            BigDecimal maxScore,
            String answerText,
            BigDecimal score,
            Boolean correct,
            String teacherComment
    ) {
    }

    public record SubmissionView(
            long id,
            long homeworkId,
            long studentId,
            String studentName,
            String studentNo,
            String status,
            String reviewStatus,
            BigDecimal finalScore,
            String contentText,
            String attachmentKey,
            Instant submittedAt,
            List<SubmissionAnswerView> answers
    ) {
    }
}
