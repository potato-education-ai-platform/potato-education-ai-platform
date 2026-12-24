package com.mpe.platform.assessment.application;

import com.mpe.platform.assessment.api.dto.AssessmentDtos.CreateHomeworkRequest;
import com.mpe.platform.assessment.api.dto.AssessmentDtos.HomeworkQuestionRequest;
import com.mpe.platform.assessment.api.dto.AssessmentDtos.HomeworkQuestionView;
import com.mpe.platform.assessment.api.dto.AssessmentDtos.HomeworkView;
import com.mpe.platform.assessment.api.dto.AssessmentDtos.ReviewAnswerRequest;
import com.mpe.platform.assessment.api.dto.AssessmentDtos.ReviewResult;
import com.mpe.platform.assessment.api.dto.AssessmentDtos.ReviewSubmissionRequest;
import com.mpe.platform.assessment.api.dto.AssessmentDtos.SubmitHomeworkRequest;
import com.mpe.platform.assessment.api.dto.AssessmentDtos.SubmitResult;
import com.mpe.platform.assessment.api.dto.AssessmentDtos.WithdrawHomeworkRequest;
import com.mpe.platform.assessment.api.dto.AssessmentDtos.WithdrawResult;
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
import com.mpe.platform.common.outbox.OutboxService;
import com.mpe.platform.compliance.application.AuditService;
import com.mpe.platform.identity.application.OrganizationAccessService;
import com.mpe.platform.identity.domain.IdentityModels.Student;
import com.mpe.platform.identity.domain.IdentityModels.Teacher;
import com.mpe.platform.identity.infrastructure.OrganizationRepository;
import com.mpe.platform.identity.security.AuthPrincipal;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;

@Service
public class AssessmentCommandService {
    private final OrganizationAccessService access;
    private final OrganizationRepository organizationRepository;
    private final QuestionRepository questionRepository;
    private final HomeworkRepository homeworkRepository;
    private final SubmissionRepository submissionRepository;
    private final OutboxService outboxService;
    private final AuditService auditService;
    private final Clock clock;

    public AssessmentCommandService(OrganizationAccessService access, OrganizationRepository organizationRepository,
                                    QuestionRepository questionRepository, HomeworkRepository homeworkRepository,
                                    SubmissionRepository submissionRepository, OutboxService outboxService,
                                    AuditService auditService, Clock clock) {
        this.access = access;
        this.organizationRepository = organizationRepository;
        this.questionRepository = questionRepository;
        this.homeworkRepository = homeworkRepository;
        this.submissionRepository = submissionRepository;
        this.outboxService = outboxService;
        this.auditService = auditService;
        this.clock = clock;
    }

    @Transactional
    public HomeworkView createHomework(AuthPrincipal principal, CreateHomeworkRequest request) {
        Teacher teacher = access.requireTeacherAssignedToClass(principal, request.classId());
        String subjectCode = request.subjectCode().trim().toUpperCase(Locale.ROOT);
        access.requireTeacherAssignedToClassSubject(principal, request.classId(), subjectCode);
        Instant now = Instant.now(clock);
        if (!request.dueAt().isAfter(now)) {
            throw new BusinessException(ErrorCode.BUSINESS_RULE, "截止时间必须晚于当前时间");
        }
        Set<Long> ids = new HashSet<>();
        for (HomeworkQuestionRequest item : request.questions()) {
            if (!ids.add(item.questionId())) {
                throw new BusinessException(ErrorCode.BUSINESS_RULE, "同一道题不能重复加入作业");
            }
        }
        List<Question> questions = questionRepository.findByIdsForSchool(teacher.schoolId(), ids);
        if (questions.size() != ids.size()) {
            throw new BusinessException(ErrorCode.BUSINESS_RULE, "存在不可用或不属于当前学校的题目");
        }
        Map<Long, Question> questionById = questions.stream()
                .collect(Collectors.toMap(Question::id, Function.identity()));
        BigDecimal totalScore = BigDecimal.ZERO;
        for (HomeworkQuestionRequest item : request.questions()) {
            Question question = questionById.get(item.questionId());
            if (!question.subjectCode().equals(subjectCode)) {
                throw new BusinessException(ErrorCode.BUSINESS_RULE, "题目学科与作业学科不一致");
            }
            totalScore = totalScore.add(item.score());
        }
        String description = trimToNull(request.description());
        long homeworkId = homeworkRepository.insert(teacher.schoolId(), request.classId(), subjectCode,
                request.title().trim(), description, request.dueAt(), "PUBLISHED", totalScore, teacher.id(), now);
        List<HomeworkQuestionView> views = new java.util.ArrayList<>();
        int order = 1;
        for (HomeworkQuestionRequest item : request.questions()) {
            homeworkRepository.insertQuestion(homeworkId, item.questionId(), order, item.score());
            Question question = questionById.get(item.questionId());
            views.add(new HomeworkQuestionView(question.id(), order, item.score(),
                    question.questionType(), question.stem()));
            order++;
        }
        auditService.record(teacher.schoolId(), principal.accountId(), "HOMEWORK_CREATED", "HOMEWORK",
                String.valueOf(homeworkId), Map.of("classId", request.classId(), "questionCount", ids.size(),
                        "totalScore", totalScore));
        return new HomeworkView(homeworkId, request.classId(), homeworkRepository.findClassName(request.classId()),
                subjectCode, request.title().trim(), description, request.dueAt(), "PUBLISHED",
                totalScore, now, List.copyOf(views));
    }

    @Transactional
    public SubmitResult submitHomework(AuthPrincipal principal, SubmitHomeworkRequest request) {
        Student student = access.requireStudent(principal);
        Instant now = Instant.now(clock);
        Homework homework = homeworkRepository.findById(request.homeworkId())
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "作业不存在"));
        if (!"PUBLISHED".equals(homework.status())) {
            throw new BusinessException(ErrorCode.BUSINESS_RULE, "该作业当前不可提交");
        }
        if (!homework.dueAt().isAfter(now)) {
            throw new BusinessException(ErrorCode.BUSINESS_RULE, "作业已截止，不能提交");
        }
        if (!organizationRepository.isStudentInClass(student.id(), homework.classId())) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "只能提交本人所在班级的作业");
        }
        if (submissionRepository.findByHomeworkAndStudent(homework.id(), student.id()).isPresent()) {
            throw new BusinessException(ErrorCode.CONFLICT, "该作业已提交，不能重复提交");
        }
        List<HomeworkQuestion> questions = homeworkRepository.findQuestions(homework.id());
        Map<Long, HomeworkQuestion> questionById = questions.stream()
                .collect(Collectors.toMap(HomeworkQuestion::questionId, Function.identity()));
        Map<Long, String> answerByQuestion = validateSubmissionAnswers(request, questionById.keySet());
        boolean hasContent = !trimToBlank(request.contentText()).isBlank()
                || !trimToBlank(request.attachmentKey()).isBlank()
                || answerByQuestion.values().stream().anyMatch(value -> !trimToBlank(value).isBlank());
        if (!hasContent) {
            throw new BusinessException(ErrorCode.VALIDATION, "请填写作答内容");
        }
        long submissionId = submissionRepository.insertSubmission(homework.id(), student.id(),
                trimToNull(request.contentText()), trimToNull(request.attachmentKey()), now);
        for (HomeworkQuestion question : questions) {
            submissionRepository.insertAnswer(submissionId, question.questionId(),
                    answerByQuestion.getOrDefault(question.questionId(), ""));
        }
        Map<String, Object> eventPayload = new LinkedHashMap<>();
        eventPayload.put("submissionId", submissionId);
        eventPayload.put("homeworkId", homework.id());
        eventPayload.put("studentId", student.id());
        eventPayload.put("schoolId", homework.schoolId());
        outboxService.append("SUBMISSION", String.valueOf(submissionId), "SUBMISSION_CREATED", eventPayload);
        auditService.record(student.schoolId(), principal.accountId(), "SUBMISSION_CREATED", "SUBMISSION",
                String.valueOf(submissionId), Map.of("homeworkId", homework.id()));
        return new SubmitResult(submissionId, homework.id(), "SUBMITTED", "PENDING", now);
    }

    @Transactional
    public WithdrawResult withdrawHomework(AuthPrincipal principal, WithdrawHomeworkRequest request) {
        Student student = access.requireStudent(principal);
        Instant now = Instant.now(clock);
        Homework homework = homeworkRepository.findById(request.homeworkId())
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "作业不存在"));
        if (!"PUBLISHED".equals(homework.status())) {
            throw new BusinessException(ErrorCode.BUSINESS_RULE, "该作业当前不可撤回提交");
        }
        if (!homework.dueAt().isAfter(now)) {
            throw new BusinessException(ErrorCode.BUSINESS_RULE, "作业已截止，不能撤回提交");
        }
        if (!organizationRepository.isStudentInClass(student.id(), homework.classId())) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "只能撤回本人所在班级的作业提交");
        }
        // 与教师复核共用提交行的排他锁：复核与撤回只能有一个先完成。
        Submission submission = submissionRepository.findByHomeworkAndStudentForUpdate(homework.id(), student.id())
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "没有可撤回的提交"));
        if (!"SUBMITTED".equals(submission.status()) || !"PENDING".equals(submission.reviewStatus())) {
            throw new BusinessException(ErrorCode.CONFLICT, "该提交已批改或状态已变化，不能撤回");
        }
        // 等锁期间可能已越过截止时间；锁内重新取时钟，避免在截止后删除已提交作业。
        Instant withdrawAt = Instant.now(clock);
        if (!homework.dueAt().isAfter(withdrawAt)) {
            throw new BusinessException(ErrorCode.BUSINESS_RULE, "作业已截止，不能撤回提交");
        }
        submissionRepository.deleteAnswers(submission.id());
        if (submissionRepository.deletePendingSubmission(submission.id(), student.id()) != 1) {
            throw new BusinessException(ErrorCode.CONFLICT, "提交状态已变化，请刷新后重试");
        }
        Map<String, Object> eventPayload = new LinkedHashMap<>();
        eventPayload.put("submissionId", submission.id());
        eventPayload.put("homeworkId", homework.id());
        eventPayload.put("studentId", student.id());
        eventPayload.put("schoolId", homework.schoolId());
        outboxService.append("SUBMISSION", String.valueOf(submission.id()), "SUBMISSION_WITHDRAWN", eventPayload);
        auditService.record(student.schoolId(), principal.accountId(), "SUBMISSION_WITHDRAWN", "SUBMISSION",
                String.valueOf(submission.id()), Map.of("homeworkId", homework.id()));
        return new WithdrawResult(submission.id(), homework.id(), "WITHDRAWN", withdrawAt);
    }

    @Transactional
    public ReviewResult reviewSubmission(AuthPrincipal principal, ReviewSubmissionRequest request) {
        Submission submission = submissionRepository.findByIdForUpdate(request.submissionId())
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "提交记录不存在"));
        Homework homework = homeworkRepository.findById(submission.homeworkId())
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "作业不存在"));
        Teacher teacher = access.requireTeacherAssignedToClassSubject(principal, homework.classId(),
                homework.subjectCode());
        if ("REVIEWED".equals(submission.reviewStatus())) {
            throw new BusinessException(ErrorCode.CONFLICT, "该提交已复核，不能重复复核");
        }
        List<HomeworkQuestion> questions = homeworkRepository.findQuestions(homework.id());
        Map<Long, HomeworkQuestion> questionById = questions.stream()
                .collect(Collectors.toMap(HomeworkQuestion::questionId, Function.identity()));
        Map<Long, ReviewAnswerRequest> reviewedByQuestion = new LinkedHashMap<>();
        for (ReviewAnswerRequest answer : request.answers()) {
            if (reviewedByQuestion.put(answer.questionId(), answer) != null) {
                throw new BusinessException(ErrorCode.BUSINESS_RULE, "同一道题不能重复评分");
            }
        }
        if (!reviewedByQuestion.keySet().equals(questionById.keySet())) {
            throw new BusinessException(ErrorCode.BUSINESS_RULE, "必须对该作业的全部题目逐题评分");
        }
        Map<Long, SubmissionAnswerDetail> answerByQuestion = submissionRepository.findAnswerDetails(submission.id())
                .stream().collect(Collectors.toMap(SubmissionAnswerDetail::questionId, Function.identity()));
        if (answerByQuestion.size() != questions.size()) {
            throw new BusinessException(ErrorCode.CONFLICT, "提交作答明细不完整，无法复核");
        }
        Instant now = Instant.now(clock);
        BigDecimal total = BigDecimal.ZERO;
        for (HomeworkQuestion question : questions) {
            ReviewAnswerRequest review = reviewedByQuestion.get(question.questionId());
            BigDecimal maxScore = question.score();
            if (review.score().compareTo(BigDecimal.ZERO) < 0 || review.score().compareTo(maxScore) > 0) {
                throw new BusinessException(ErrorCode.BUSINESS_RULE,
                        "第 " + question.questionOrder() + " 题得分必须在 0 到 " + maxScore + " 之间");
            }
            // 正确性是派生事实，不接受客户端独立指定，避免分数、错题与报告口径互相矛盾。
            boolean correct = review.score().compareTo(maxScore) == 0;
            SubmissionAnswerDetail detail = answerByQuestion.get(question.questionId());
            if (submissionRepository.updateAnswerGrade(detail.id(), review.score(), correct,
                    trimToNull(review.comment())) != 1) {
                throw new BusinessException(ErrorCode.CONFLICT, "提交作答状态已变化，请刷新后重试");
            }
            if (!correct) {
                submissionRepository.insertMistake(submission.studentId(), question.questionId(), detail.id());
            }
            total = total.add(review.score());
        }
        if (submissionRepository.markReviewed(submission.id(), total, now) != 1) {
            throw new BusinessException(ErrorCode.CONFLICT, "提交状态已变化，请刷新后重试");
        }
        submissionRepository.insertReview(submission.id(), principal.accountId(), total,
                trimToNull(request.overallComment()), now);
        Map<String, Object> eventPayload = new LinkedHashMap<>();
        eventPayload.put("submissionId", submission.id());
        eventPayload.put("homeworkId", homework.id());
        eventPayload.put("studentId", submission.studentId());
        eventPayload.put("schoolId", homework.schoolId());
        eventPayload.put("finalScore", total);
        String eventId = outboxService.append("SUBMISSION", String.valueOf(submission.id()),
                "SUBMISSION_REVIEWED", eventPayload);
        auditService.record(teacher.schoolId(), principal.accountId(), "SUBMISSION_REVIEWED", "SUBMISSION",
                String.valueOf(submission.id()), Map.of("homeworkId", homework.id(), "finalScore", total));
        return new ReviewResult(submission.id(), "REVIEWED", total, now, eventId);
    }

    private Map<Long, String> validateSubmissionAnswers(SubmitHomeworkRequest request,
                                                        Set<Long> expectedQuestionIds) {
        Map<Long, String> answers = new LinkedHashMap<>();
        for (var answer : request.answers()) {
            if (answers.put(answer.questionId(), trimToBlank(answer.answerText())) != null) {
                throw new BusinessException(ErrorCode.BUSINESS_RULE, "同一道题不能重复作答");
            }
        }
        if (!answers.keySet().equals(expectedQuestionIds)) {
            throw new BusinessException(ErrorCode.BUSINESS_RULE, "必须对该作业的全部题目逐题作答");
        }
        return answers;
    }

    private String trimToNull(String value) {
        if (value == null) {
            return null;
        }
        String trimmed = value.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }

    private String trimToBlank(String value) {
        return value == null ? "" : value.trim();
    }
}
