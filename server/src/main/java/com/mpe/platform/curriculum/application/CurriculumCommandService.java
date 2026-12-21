package com.mpe.platform.curriculum.application;

import com.mpe.platform.common.error.BusinessException;
import com.mpe.platform.common.error.ErrorCode;
import com.mpe.platform.communication.application.NotificationService;
import com.mpe.platform.compliance.application.AuditService;
import com.mpe.platform.curriculum.api.dto.CurriculumDtos.CourseDetailView;
import com.mpe.platform.curriculum.api.dto.CurriculumDtos.CourseView;
import com.mpe.platform.curriculum.api.dto.CurriculumDtos.CreateCourseRequest;
import com.mpe.platform.curriculum.api.dto.CurriculumDtos.CreateLessonRequest;
import com.mpe.platform.curriculum.api.dto.CurriculumDtos.EnrollmentResult;
import com.mpe.platform.curriculum.api.dto.CurriculumDtos.LessonProgressView;
import com.mpe.platform.curriculum.api.dto.CurriculumDtos.LessonView;
import com.mpe.platform.curriculum.api.dto.CurriculumDtos.ReviewCourseRequest;
import com.mpe.platform.curriculum.api.dto.CurriculumDtos.UpdateProgressRequest;
import com.mpe.platform.curriculum.domain.CurriculumModels.Course;
import com.mpe.platform.curriculum.domain.CurriculumModels.Enrollment;
import com.mpe.platform.curriculum.domain.CurriculumModels.Lesson;
import com.mpe.platform.curriculum.domain.CurriculumModels.LessonProgress;
import com.mpe.platform.curriculum.infrastructure.CurriculumRepository;
import com.mpe.platform.identity.application.OrganizationAccessService;
import com.mpe.platform.identity.domain.IdentityModels.Student;
import com.mpe.platform.identity.domain.IdentityModels.Teacher;
import com.mpe.platform.identity.security.AuthPrincipal;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.Locale;
import java.util.Map;

@Service
public class CurriculumCommandService {
    private final CurriculumRepository repository;
    private final OrganizationAccessService access;
    private final AuditService auditService;
    private final NotificationService notificationService;
    private final Clock clock;

    public CurriculumCommandService(CurriculumRepository repository, OrganizationAccessService access,
                                    AuditService auditService, NotificationService notificationService, Clock clock) {
        this.repository = repository;
        this.access = access;
        this.auditService = auditService;
        this.notificationService = notificationService;
        this.clock = clock;
    }

    @Transactional
    public CourseView createCourse(AuthPrincipal principal, CreateCourseRequest request) {
        Teacher teacher = access.requireTeacher(principal);
        Instant now = Instant.now(clock);
        String subject = normalizeUpper(request.subjectCode());
        String grade = normalizeUpper(request.gradeCode());
        long id = repository.insertCourse(teacher.schoolId(), request.title().trim(),
                trimToNull(request.description()), subject, grade, trimToNull(request.coverKey()),
                "DRAFT", principal.accountId(), now);
        auditService.record(teacher.schoolId(), principal.accountId(), "COURSE_CREATED", "COURSE",
                String.valueOf(id), Map.of("subjectCode", subject));
        return toCourseView(repository.findCourse(id).orElseThrow());
    }

    @Transactional(isolation = Isolation.READ_COMMITTED)
    public LessonView addLesson(AuthPrincipal principal, long courseId, CreateLessonRequest request) {
        Course course = requireOwnedCourseForUpdate(principal, courseId);
        if (!"DRAFT".equals(course.status()) && !"REJECTED".equals(course.status())) {
            throw new BusinessException(ErrorCode.CONFLICT, "当前课程状态不允许编辑课时");
        }
        String title = request.title().trim();
        String content = trimToNull(request.contentText());
        String videoKey = trimToNull(request.videoKey());
        int duration = request.durationSeconds() == null ? 0 : request.durationSeconds();
        long id = repository.insertLesson(courseId, request.lessonNo(), title, content, videoKey, duration);
        repository.touchCourse(courseId, Instant.now(clock));
        auditService.record(course.schoolId(), principal.accountId(), "LESSON_CREATED", "LESSON",
                String.valueOf(id), Map.of("courseId", courseId, "lessonNo", request.lessonNo()));
        return new LessonView(id, courseId, request.lessonNo(), title, content, videoKey, duration);
    }

    @Transactional(isolation = Isolation.READ_COMMITTED)
    public CourseView submitForReview(AuthPrincipal principal, long courseId) {
        Course course = requireOwnedCourseForUpdate(principal, courseId);
        if (!"DRAFT".equals(course.status()) && !"REJECTED".equals(course.status())) {
            throw new BusinessException(ErrorCode.CONFLICT, "只有草稿或被退回的课程可以提交审核");
        }
        if (repository.lessonCount(courseId) == 0) {
            throw new BusinessException(ErrorCode.BUSINESS_RULE, "课程至少需要一个课时才能提交审核");
        }
        Instant now = Instant.now(clock);
        if (repository.submitForReview(courseId, principal.accountId(), now) != 1) {
            throw new BusinessException(ErrorCode.CONFLICT, "课程状态已变化，请刷新后重试");
        }
        auditService.record(course.schoolId(), principal.accountId(), "COURSE_SUBMITTED_FOR_REVIEW",
                "COURSE", String.valueOf(courseId), Map.of("previousStatus", course.status()));
        return toCourseView(repository.findCourse(courseId).orElseThrow());
    }

    @Transactional(isolation = Isolation.READ_COMMITTED)
    public CourseView reviewCourse(AuthPrincipal principal, long courseId, ReviewCourseRequest request) {
        access.requireAdmin(principal);
        Course course = repository.findCourseForUpdate(courseId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "课程不存在"));
        if (course.schoolId() != principal.schoolId()) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "只能审核本校课程");
        }
        if (!"PENDING_REVIEW".equals(course.status())) {
            throw new BusinessException(ErrorCode.CONFLICT, "只有待审核课程可以审核");
        }
        String decision = request.decision().trim().toUpperCase(Locale.ROOT);
        String nextStatus = "APPROVE".equals(decision) ? "PUBLISHED" : "REJECTED";
        Instant now = Instant.now(clock);
        if (repository.review(courseId, course.schoolId(), nextStatus, now) != 1) {
            throw new BusinessException(ErrorCode.CONFLICT, "课程状态已变化，请刷新后重试");
        }
        repository.insertCourseReview(courseId, principal.accountId(), decision,
                trimToNull(request.comment()), now);
        auditService.record(course.schoolId(), principal.accountId(),
                "APPROVE".equals(decision) ? "COURSE_APPROVED" : "COURSE_REJECTED",
                "COURSE", String.valueOf(courseId), Map.of("decision", decision));
        String comment = trimToNull(request.comment());
        String body = "APPROVE".equals(decision)
                ? "你提交的课程「" + course.title() + "」已通过审核并发布。"
                : "你提交的课程「" + course.title() + "」未通过审核" + (comment == null ? "。" : "：" + comment);
        notificationService.notify(course.schoolId(), course.createdByAccountId(),
                "APPROVE".equals(decision) ? "COURSE_APPROVED" : "COURSE_REJECTED",
                "APPROVE".equals(decision) ? "课程审核通过" : "课程审核未通过",
                body.length() <= 1000 ? body : body.substring(0, 1000), "COURSE", String.valueOf(courseId));
        return toCourseView(repository.findCourse(courseId).orElseThrow());
    }

    @Transactional(isolation = Isolation.READ_COMMITTED)
    public EnrollmentResult enroll(AuthPrincipal principal, long courseId) {
        Student student = access.requireStudent(principal);
        Course course = requirePublishedForStudent(student, courseId);
        Instant now = Instant.now(clock);
        CurriculumRepository.EnrollmentInsertOutcome outcome =
                repository.insertEnrollmentIfAbsent(course.id(), student.id(), now);
        if (outcome.created()) {
            auditService.record(student.schoolId(), principal.accountId(), "COURSE_ENROLLED", "COURSE",
                    String.valueOf(courseId), Map.of("enrollmentId", outcome.enrollment().id()));
        }
        return toEnrollmentResult(outcome.enrollment());
    }

    @Transactional(isolation = Isolation.READ_COMMITTED)
    public LessonProgressView updateProgress(AuthPrincipal principal, long lessonId, UpdateProgressRequest request) {
        Student student = access.requireStudent(principal);
        Lesson lesson = repository.findLesson(lessonId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "课时不存在"));
        Course course = requirePublishedForStudent(student, lesson.courseId());
        Enrollment enrollment = repository.findEnrollmentForUpdate(course.id(), student.id())
                .orElseThrow(() -> new BusinessException(ErrorCode.BUSINESS_RULE, "请先选课再记录学习进度"));
        int lastPosition = request.lastPositionSeconds() == null ? 0 : request.lastPositionSeconds();
        if (lastPosition > lesson.durationSeconds()) {
            throw new BusinessException(ErrorCode.BUSINESS_RULE, "播放位置不能超过课时时长");
        }
        int percent = request.progressPercent();
        Instant now = Instant.now(clock);
        LessonProgress existing = repository.findProgressForUpdate(enrollment.id(), lessonId).orElse(null);
        if (existing != null && percent < existing.progressPercent()) {
            throw new BusinessException(ErrorCode.BUSINESS_RULE, "学习进度不能回退");
        }
        Instant completedAt = existing == null ? null : existing.completedAt();
        if (percent == 100 && completedAt == null) {
            completedAt = now;
        }
        String status = percent == 100 ? "COMPLETED" : "IN_PROGRESS";
        long progressId;
        if (existing == null) {
            progressId = repository.insertProgress(enrollment.id(), lessonId, percent, lastPosition,
                    status, completedAt, now);
        } else {
            repository.updateProgress(existing.id(), percent, lastPosition, status, completedAt, now);
            progressId = existing.id();
        }
        List<LessonProgress> allProgress = repository.listProgressForUpdate(enrollment.id());
        long completed = allProgress.stream().filter(p -> "COMPLETED".equals(p.status())).count();
        if (completed == repository.lessonCount(course.id())) {
            repository.markEnrollmentCompleted(enrollment.id(), now);
        }
        auditService.record(student.schoolId(), principal.accountId(), "LESSON_PROGRESS_UPDATED", "LESSON",
                String.valueOf(lessonId), Map.of("courseId", course.id(), "progressPercent", percent));
        LessonProgress saved = repository.findProgressById(progressId).orElseThrow();
        return new LessonProgressView(saved.enrollmentId(), course.id(), saved.lessonId(),
                saved.progressPercent(), saved.lastPositionSeconds(), saved.status(), saved.completedAt(),
                saved.updatedAt());
    }

    private Course requireOwnedCourse(AuthPrincipal principal, long courseId) {
        Teacher teacher = access.requireTeacher(principal);
        Course course = repository.findCourse(courseId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "课程不存在"));
        if (course.createdByAccountId() != teacher.accountId() || course.schoolId() != teacher.schoolId()) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "只能管理自己创建的课程");
        }
        return course;
    }

    private Course requireOwnedCourseForUpdate(AuthPrincipal principal, long courseId) {
        Teacher teacher = access.requireTeacher(principal);
        Course course = repository.findCourseForUpdate(courseId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "课程不存在"));
        if (course.createdByAccountId() != teacher.accountId() || course.schoolId() != teacher.schoolId()) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "只能管理自己创建的课程");
        }
        return course;
    }

    private Course requirePublishedForStudent(Student student, long courseId) {
        return repository.findCourse(courseId)
                .filter(c -> "PUBLISHED".equals(c.status()) && c.schoolId() == student.schoolId())
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "课程不存在或尚未发布"));
    }

    private CourseView toCourseView(Course course) {
        return new CourseView(course.id(), course.title(), course.description(), course.subjectCode(),
                course.gradeCode(), course.coverKey(), course.status(), course.createdByAccountId(),
                repository.findDisplayName(course.createdByAccountId()), repository.lessonCount(course.id()),
                repository.totalDurationSeconds(course.id()), course.submittedAt(), course.publishedAt(),
                course.createdAt(), course.updatedAt(), course.version());
    }

    private EnrollmentResult toEnrollmentResult(Enrollment enrollment) {
        return new EnrollmentResult(enrollment.id(), enrollment.courseId(), enrollment.studentId(),
                enrollment.status(), enrollment.enrolledAt(), enrollment.completedAt());
    }

    private String normalizeUpper(String value) {
        return value.trim().toUpperCase(Locale.ROOT);
    }

    private String trimToNull(String value) {
        if (value == null) {
            return null;
        }
        String trimmed = value.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }
}
