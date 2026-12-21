package com.mpe.platform.assessment.application;

import com.mpe.platform.assessment.api.dto.AssessmentDtos.HomeworkQuestionView;
import com.mpe.platform.assessment.api.dto.AssessmentDtos.HomeworkView;
import com.mpe.platform.assessment.api.dto.AssessmentDtos.QuestionView;
import com.mpe.platform.assessment.api.dto.AssessmentDtos.StudentHomeworkView;
import com.mpe.platform.assessment.api.dto.AssessmentDtos.SubmissionAnswerView;
import com.mpe.platform.assessment.api.dto.AssessmentDtos.SubmissionView;
import com.mpe.platform.assessment.domain.AssessmentModels.Homework;
import com.mpe.platform.assessment.domain.AssessmentModels.HomeworkQuestion;
import com.mpe.platform.assessment.domain.AssessmentModels.Question;
import com.mpe.platform.assessment.domain.AssessmentModels.Submission;
import com.mpe.platform.assessment.domain.AssessmentModels.SubmissionAnswerDetail;
import com.mpe.platform.assessment.infrastructure.HomeworkRepository;
import com.mpe.platform.assessment.infrastructure.QuestionRepository;
import com.mpe.platform.assessment.infrastructure.SubmissionRepository;
import com.mpe.platform.common.error.BusinessException;
import com.mpe.platform.common.error.ErrorCode;
import com.mpe.platform.identity.application.OrganizationAccessService;
import com.mpe.platform.identity.domain.IdentityModels.Student;
import com.mpe.platform.identity.domain.IdentityModels.Teacher;
import com.mpe.platform.identity.infrastructure.OrganizationRepository;
import com.mpe.platform.identity.security.AuthPrincipal;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Locale;

@Service
public class AssessmentQueryService {
    private final OrganizationAccessService access;
    private final OrganizationRepository organizationRepository;
    private final QuestionRepository questionRepository;
    private final HomeworkRepository homeworkRepository;
    private final SubmissionRepository submissionRepository;

    public AssessmentQueryService(OrganizationAccessService access, OrganizationRepository organizationRepository,
                                  QuestionRepository questionRepository, HomeworkRepository homeworkRepository,
                                  SubmissionRepository submissionRepository) {
        this.access = access;
        this.organizationRepository = organizationRepository;
        this.questionRepository = questionRepository;
        this.homeworkRepository = homeworkRepository;
        this.submissionRepository = submissionRepository;
    }

    @Transactional(readOnly = true)
    public List<QuestionView> teacherQuestions(AuthPrincipal principal, String subjectCode) {
        Teacher teacher = access.requireTeacher(principal);
        String normalizedSubject = subjectCode == null || subjectCode.isBlank()
                ? null : subjectCode.trim().toUpperCase(Locale.ROOT);
        return questionRepository.listBySchool(teacher.schoolId(), normalizedSubject).stream()
                .map(this::toQuestionView)
                .toList();
    }

    @Transactional(readOnly = true)
    public List<HomeworkView> teacherHomeworks(AuthPrincipal principal, Long classId) {
        Teacher teacher = access.requireTeacher(principal);
        if (classId != null) {
            access.requireTeacherAssignedToClass(principal, classId);
        }
        return homeworkRepository.listForTeacher(teacher.id(), classId, java.time.Instant.now()).stream()
                .map(this::toHomeworkView)
                .toList();
    }

    @Transactional(readOnly = true)
    public List<StudentHomeworkView> studentHomeworks(AuthPrincipal principal) {
        Student student = access.requireStudent(principal);
        long classId = organizationRepository.findCurrentClassId(student.id())
                .orElseThrow(() -> new BusinessException(ErrorCode.BUSINESS_RULE, "当前学生尚未分班"));
        String className = homeworkRepository.findClassName(classId);
        return homeworkRepository.listPublishedForClass(classId).stream().map(homework -> {
            Submission submission = submissionRepository.findByHomeworkAndStudent(homework.id(), student.id())
                    .orElse(null);
            return new StudentHomeworkView(homework.id(), homework.classId(), className,
                    homework.subjectCode(), homework.title(), homework.description(), homework.dueAt(),
                    homework.status(), homework.totalScore(), homework.publishedAt(),
                    toQuestionViews(homeworkRepository.findQuestions(homework.id())),
                    submission == null ? null : submission.id(),
                    submission == null ? null : submission.status(),
                    submission == null ? null : submission.reviewStatus(),
                    submission == null ? null : submission.finalScore());
        }).toList();
    }

    @Transactional(readOnly = true)
    public List<SubmissionView> teacherSubmissions(AuthPrincipal principal, long homeworkId) {
        Homework homework = homeworkRepository.findById(homeworkId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "作业不存在"));
        access.requireTeacherAssignedToClassSubject(principal, homework.classId(), homework.subjectCode());
        return submissionRepository.findByHomeworkWithStudent(homeworkId).stream()
                .map(row -> toSubmissionView(row.submission(), row.studentName(), row.studentNo()))
                .toList();
    }

    @Transactional(readOnly = true)
    public SubmissionView studentSubmission(AuthPrincipal principal, long submissionId) {
        Student student = access.requireStudent(principal);
        Submission submission = submissionRepository.findById(submissionId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "提交记录不存在"));
        if (submission.studentId() != student.id()) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "只能查看自己的提交记录");
        }
        return toSubmissionView(submission, principal.displayName(), student.studentNo());
    }

    private QuestionView toQuestionView(Question question) {
        return new QuestionView(question.id(), question.subjectCode(), question.questionType(),
                question.difficulty(), question.stem(), question.referenceAnswer(), question.defaultScore());
    }

    private HomeworkView toHomeworkView(Homework homework) {
        return new HomeworkView(homework.id(), homework.classId(), homeworkRepository.findClassName(homework.classId()),
                homework.subjectCode(), homework.title(), homework.description(), homework.dueAt(),
                homework.status(), homework.totalScore(), homework.publishedAt(),
                toQuestionViews(homeworkRepository.findQuestions(homework.id())));
    }

    private List<HomeworkQuestionView> toQuestionViews(List<HomeworkQuestion> questions) {
        return questions.stream().map(q -> new HomeworkQuestionView(q.questionId(), q.questionOrder(),
                q.score(), q.questionType(), q.stem())).toList();
    }

    private SubmissionView toSubmissionView(Submission submission, String studentName, String studentNo) {
        List<SubmissionAnswerView> answers = submissionRepository.findAnswerDetails(submission.id()).stream()
                .map(this::toAnswerView)
                .toList();
        return new SubmissionView(submission.id(), submission.homeworkId(), submission.studentId(),
                studentName, studentNo, submission.status(), submission.reviewStatus(), submission.finalScore(),
                submission.contentText(), submission.attachmentKey(), submission.submittedAt(), answers);
    }

    private SubmissionAnswerView toAnswerView(SubmissionAnswerDetail answer) {
        return new SubmissionAnswerView(answer.id(), answer.questionId(), answer.questionOrder(),
                answer.questionType(), answer.stem(), answer.maxScore(), answer.answerText(), answer.score(),
                answer.correct(), answer.teacherComment());
    }
}
