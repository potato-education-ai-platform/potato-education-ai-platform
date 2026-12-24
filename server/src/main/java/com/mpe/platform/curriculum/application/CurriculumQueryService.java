package com.mpe.platform.curriculum.application;

import com.mpe.platform.common.error.BusinessException;
import com.mpe.platform.common.error.ErrorCode;
import com.mpe.platform.curriculum.api.dto.CurriculumDtos.CourseDetailView;
import com.mpe.platform.curriculum.api.dto.CurriculumDtos.CourseView;
import com.mpe.platform.curriculum.api.dto.CurriculumDtos.LessonProgressView;
import com.mpe.platform.curriculum.api.dto.CurriculumDtos.LessonView;
import com.mpe.platform.curriculum.api.dto.CurriculumDtos.StudentCourseView;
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
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Locale;
import java.util.Set;

@Service
public class CurriculumQueryService {
    private static final Set<String> COURSE_STATUSES =
            Set.of("DRAFT", "PENDING_REVIEW", "PUBLISHED", "REJECTED", "ARCHIVED", "OFFLINE");

    private final CurriculumRepository repository;
    private final OrganizationAccessService access;

    public CurriculumQueryService(CurriculumRepository repository, OrganizationAccessService access) {
        this.repository = repository;
        this.access = access;
    }

    @Transactional(readOnly = true)
    public List<CourseView> teacherCourses(AuthPrincipal principal) {
        Teacher teacher = access.requireTeacher(principal);
        return repository.listTeacherCourses(teacher.accountId()).stream().map(this::toCourseView).toList();
    }

    @Transactional(readOnly = true)
    public CourseDetailView teacherCourse(AuthPrincipal principal, long courseId) {
        Teacher teacher = access.requireTeacher(principal);
        Course course = repository.findCourse(courseId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "课程不存在"));
        if (course.createdByAccountId() != teacher.accountId() || course.schoolId() != teacher.schoolId()) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "只能查看自己创建的课程");
        }
        return managedDetail(course);
    }

    @Transactional(readOnly = true)
    public List<CourseView> adminCourses(AuthPrincipal principal, String status) {
        access.requireAdmin(principal);
        String normalizedStatus = null;
        if (status != null && !status.isBlank()) {
            normalizedStatus = status.trim().toUpperCase(Locale.ROOT);
            if (!COURSE_STATUSES.contains(normalizedStatus)) {
                throw new BusinessException(ErrorCode.VALIDATION, "课程状态不合法");
            }
        }
        return repository.listForAdmin(principal.schoolId(), normalizedStatus).stream()
                .map(this::toCourseView).toList();
    }

    @Transactional(readOnly = true)
    public CourseDetailView adminCourse(AuthPrincipal principal, long courseId) {
        access.requireAdmin(principal);
        Course course = requireAdminCourse(principal, courseId);
        return managedDetail(course);
    }

    @Transactional(readOnly = true)
    public List<StudentCourseView> studentCourses(AuthPrincipal principal, String subjectCode) {
        Student student = access.requireStudent(principal);
        String subject = subjectCode == null || subjectCode.isBlank()
                ? null : subjectCode.trim().toUpperCase(Locale.ROOT);
        return repository.listPublished(student.schoolId(), subject).stream()
                .map(course -> toStudentCourse(course, student)).toList();
    }

    @Transactional(readOnly = true)
    public CourseDetailView studentCourse(AuthPrincipal principal, long courseId) {
        Student student = access.requireStudent(principal);
        Course course = repository.findCourse(courseId)
                .filter(c -> "PUBLISHED".equals(c.status()) && c.schoolId() == student.schoolId())
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "课程不存在或尚未发布"));
        List<Lesson> lessons = repository.findLessons(course.id());
        Enrollment enrollment = repository.findEnrollment(course.id(), student.id()).orElse(null);
        List<LessonProgress> progress = enrollment == null ? List.of() : repository.listProgress(enrollment.id());
        Integer overall = enrollment == null ? null : overallProgress(progress, lessons.size());
        return new CourseDetailView(toCourseView(course), lessons.stream().map(this::toLessonView).toList(),
                enrollment != null, enrollment == null ? null : enrollment.id(), overall,
                progress.stream().map(p -> toProgressView(p, course.id())).toList());
    }

    private CourseDetailView managedDetail(Course course) {
        List<Lesson> lessons = repository.findLessons(course.id());
        return new CourseDetailView(toCourseView(course), lessons.stream().map(this::toLessonView).toList(),
                null, null, null, List.of());
    }

    private Course requireAdminCourse(AuthPrincipal principal, long courseId) {
        Course course = repository.findCourse(courseId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "课程不存在"));
        if (course.schoolId() != principal.schoolId()) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "只能管理本校课程");
        }
        return course;
    }

    private StudentCourseView toStudentCourse(Course course, Student student) {
        Enrollment enrollment = repository.findEnrollment(course.id(), student.id()).orElse(null);
        Integer progress = null;
        if (enrollment != null) {
            List<Lesson> lessons = repository.findLessons(course.id());
            progress = overallProgress(repository.listProgress(enrollment.id()), lessons.size());
        }
        return new StudentCourseView(course.id(), course.title(), course.description(), course.subjectCode(),
                course.gradeCode(), course.coverKey(), repository.findDisplayName(course.createdByAccountId()),
                repository.lessonCount(course.id()), repository.totalDurationSeconds(course.id()),
                enrollment != null, enrollment == null ? null : enrollment.id(), progress);
    }

    private CourseView toCourseView(Course course) {
        return new CourseView(course.id(), course.title(), course.description(), course.subjectCode(),
                course.gradeCode(), course.coverKey(), course.status(), course.createdByAccountId(),
                repository.findDisplayName(course.createdByAccountId()), repository.lessonCount(course.id()),
                repository.totalDurationSeconds(course.id()), course.submittedAt(), course.publishedAt(),
                course.createdAt(), course.updatedAt(), course.version());
    }

    private LessonView toLessonView(Lesson lesson) {
        return new LessonView(lesson.id(), lesson.courseId(), lesson.lessonNo(), lesson.title(),
                lesson.contentText(), lesson.videoKey(), lesson.durationSeconds());
    }

    private LessonProgressView toProgressView(LessonProgress progress, long courseId) {
        return new LessonProgressView(progress.enrollmentId(), courseId, progress.lessonId(),
                progress.progressPercent(), progress.lastPositionSeconds(), progress.status(),
                progress.completedAt(), progress.updatedAt());
    }

    static int overallProgress(List<LessonProgress> progress, int lessonCount) {
        if (lessonCount <= 0) {
            return 0;
        }
        int sum = progress.stream().mapToInt(LessonProgress::progressPercent).sum();
        return Math.min(100, sum / lessonCount);
    }
}
