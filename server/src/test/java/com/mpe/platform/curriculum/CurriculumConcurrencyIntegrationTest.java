package com.mpe.platform.curriculum;

import com.mpe.platform.common.error.BusinessException;
import com.mpe.platform.common.error.ErrorCode;
import com.mpe.platform.curriculum.api.dto.CurriculumDtos.CourseView;
import com.mpe.platform.curriculum.api.dto.CurriculumDtos.CreateCourseRequest;
import com.mpe.platform.curriculum.api.dto.CurriculumDtos.CreateLessonRequest;
import com.mpe.platform.curriculum.api.dto.CurriculumDtos.EnrollmentResult;
import com.mpe.platform.curriculum.api.dto.CurriculumDtos.LessonProgressView;
import com.mpe.platform.curriculum.api.dto.CurriculumDtos.LessonView;
import com.mpe.platform.curriculum.api.dto.CurriculumDtos.ReviewCourseRequest;
import com.mpe.platform.curriculum.api.dto.CurriculumDtos.UpdateProgressRequest;
import com.mpe.platform.curriculum.application.CurriculumCommandService;
import com.mpe.platform.curriculum.infrastructure.CurriculumRepository;
import com.mpe.platform.identity.application.AuthService;
import com.mpe.platform.identity.security.AuthPrincipal;
import com.mpe.platform.support.IntegrationTestSupport;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class CurriculumConcurrencyIntegrationTest extends IntegrationTestSupport {
    @Autowired
    private CurriculumCommandService commandService;
    @Autowired
    private CurriculumRepository repository;
    @Autowired
    private AuthService authService;
    @Autowired
    private TransactionTemplate transactions;
    @Autowired
    private JdbcTemplate jdbc;

    @Test
    void concurrentDifferentLessonCompletionMarksEnrollmentCompleted() throws Exception {
        Actors actors = actors();
        PublishedCourse course = publishedCourse(actors, "并发完课课程", 2);
        commandService.enroll(actors.student(), course.courseId());
        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            List<LessonProgressView> results = runTwo(pool,
                    () -> commandService.updateProgress(actors.student(), course.lesson1Id(),
                            new UpdateProgressRequest(100, 600)),
                    () -> commandService.updateProgress(actors.student(), course.lesson2Id(),
                            new UpdateProgressRequest(100, 900)));
            assertThat(results).hasSize(2);
        } finally {
            pool.shutdownNow();
        }
        Map<String, Object> enrollment = jdbc.queryForMap(
                "SELECT status, completed_at FROM mpe_course_enrollment WHERE course_id = ?",
                course.courseId());
        assertThat(enrollment.get("status")).isEqualTo("COMPLETED");
        assertThat(enrollment.get("completed_at")).isNotNull();
        Integer completed = jdbc.queryForObject("""
                SELECT COUNT(*) FROM mpe_lesson_progress p
                JOIN mpe_course_enrollment e ON e.id = p.enrollment_id
                WHERE e.course_id = ? AND p.status = 'COMPLETED'
                """, Integer.class, course.courseId());
        assertThat(completed).isEqualTo(2);
    }

    @Test
    void concurrentProgressUpdatesCannotRegressAfterLockWait() throws Exception {
        Actors actors = actors();
        PublishedCourse course = publishedCourse(actors, "并发进度不回退课程", 1);
        commandService.enroll(actors.student(), course.courseId());
        commandService.updateProgress(actors.student(), course.lesson1Id(), new UpdateProgressRequest(30, 100));
        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            Future<LessonProgressView> up = pool.submit(() -> commandService.updateProgress(
                    actors.student(), course.lesson1Id(), new UpdateProgressRequest(100, 600)));
            Future<?> lower = pool.submit(() -> {
                try {
                    commandService.updateProgress(actors.student(), course.lesson1Id(),
                            new UpdateProgressRequest(40, 200));
                } catch (BusinessException expected) {
                    // 若 100 已先提交，40 必须被“不回退”规则拒绝。
                }
                return null;
            });
            assertThat(up.get(15, TimeUnit.SECONDS).progressPercent()).isEqualTo(100);
            lower.get(15, TimeUnit.SECONDS);
        } finally {
            pool.shutdownNow();
        }
        Map<String, Object> row = jdbc.queryForMap("""
                SELECT p.progress_percent, p.status, p.completed_at
                FROM mpe_lesson_progress p JOIN mpe_course_enrollment e ON e.id = p.enrollment_id
                WHERE e.course_id = ? AND p.lesson_id = ?
                """, course.courseId(), course.lesson1Id());
        assertThat(((Number) row.get("progress_percent")).intValue()).isEqualTo(100);
        assertThat(row.get("status")).isEqualTo("COMPLETED");
        assertThat(row.get("completed_at")).isNotNull();
    }

    @Test
    void concurrentEnrollReturnsSameEnrollmentAndWritesSingleAudit() throws Exception {
        Actors actors = actors();
        PublishedCourse course = publishedCourse(actors, "并发选课课程", 1);
        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            List<EnrollmentResult> results = runTwo(pool,
                    () -> commandService.enroll(actors.student(), course.courseId()),
                    () -> commandService.enroll(actors.student(), course.courseId()));
            assertThat(results.get(0).enrollmentId()).isEqualTo(results.get(1).enrollmentId());
        } finally {
            pool.shutdownNow();
        }
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM mpe_course_enrollment WHERE course_id = ?",
                Integer.class, course.courseId())).isEqualTo(1);
        assertThat(jdbc.queryForObject("""
                SELECT COUNT(*) FROM mpe_audit_log WHERE action = 'COURSE_ENROLLED' AND resource_id = ?
                """, Integer.class, String.valueOf(course.courseId()))).isEqualTo(1);
    }

    @Test
    void addLessonWaitsForSubmitAndSubmittedSummaryIncludesIt() throws Exception {
        Actors actors = actors();
        CourseView course = commandService.createCourse(actors.teacher(),
                new CreateCourseRequest("提审并发课程", "描述", "MATH", "G7", null));
        commandService.addLesson(actors.teacher(), course.id(),
                new CreateLessonRequest(1, "第一课时", "内容", null, 600));
        ExecutorService pool = Executors.newFixedThreadPool(2);
        CountDownLatch locked = new CountDownLatch(1);
        CountDownLatch proceed = new CountDownLatch(1);
        try {
            Future<?> writer = pool.submit(() -> transactions.executeWithoutResult(status -> {
                repository.findCourseForUpdate(course.id());
                locked.countDown();
                await(proceed);
                repository.insertLesson(course.id(), 2, "第二课时", "内容", null, 900);
                repository.touchCourse(course.id(), Instant.now());
            }));
            assertThat(locked.await(5, TimeUnit.SECONDS)).isTrue();
            Future<CourseView> submitter = pool.submit(() -> commandService.submitForReview(
                    actors.teacher(), course.id()));
            Thread.sleep(300);
            assertThat(submitter.isDone()).isFalse();
            proceed.countDown();
            writer.get(15, TimeUnit.SECONDS);
            CourseView submitted = submitter.get(15, TimeUnit.SECONDS);
            assertThat(submitted.status()).isEqualTo("PENDING_REVIEW");
            assertThat(submitted.lessonCount()).isEqualTo(2);
            assertThat(submitted.totalDurationSeconds()).isEqualTo(1500);
        } finally {
            proceed.countDown();
            pool.shutdownNow();
        }
    }

    @Test
    void addLessonCannotSneakIntoCourseBeingPublished() throws Exception {
        Actors actors = actors();
        CourseView course = commandService.createCourse(actors.teacher(),
                new CreateCourseRequest("发布并发课程", "描述", "MATH", "G7", null));
        commandService.addLesson(actors.teacher(), course.id(),
                new CreateLessonRequest(1, "第一课时", "内容", null, 600));
        ExecutorService pool = Executors.newFixedThreadPool(2);
        CountDownLatch lockHeldAndPublished = new CountDownLatch(1);
        CountDownLatch proceed = new CountDownLatch(1);
        try {
            Future<?> publisher = pool.submit(() -> transactions.executeWithoutResult(status -> {
                repository.findCourseForUpdate(course.id());
                repository.submitForReview(course.id(), actors.teacher().accountId(), Instant.now());
                repository.review(course.id(), actors.teacher().schoolId(), "PUBLISHED", Instant.now());
                lockHeldAndPublished.countDown();
                await(proceed);
            }));
            assertThat(lockHeldAndPublished.await(5, TimeUnit.SECONDS)).isTrue();
            Future<LessonView> editor = pool.submit(() -> commandService.addLesson(actors.teacher(),
                    course.id(), new CreateLessonRequest(2, "偷偷追加课时", "内容", null, 100)));
            Thread.sleep(300);
            assertThat(editor.isDone()).isFalse();
            proceed.countDown();
            publisher.get(15, TimeUnit.SECONDS);
            assertThatThrownBy(() -> editor.get(15, TimeUnit.SECONDS))
                    .isInstanceOf(ExecutionException.class)
                    .hasCauseInstanceOf(BusinessException.class)
                    .satisfies(ex -> assertThat(((BusinessException) ex.getCause()).errorCode())
                            .isEqualTo(ErrorCode.CONFLICT));
        } finally {
            proceed.countDown();
            pool.shutdownNow();
        }
        Map<String, Object> row = jdbc.queryForMap("SELECT status FROM mpe_course WHERE id = ?", course.id());
        assertThat(row.get("status")).isEqualTo("PUBLISHED");
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM mpe_lesson WHERE course_id = ?",
                Integer.class, course.id())).isEqualTo(1);
    }

    private PublishedCourse publishedCourse(Actors actors, String title, int lessonCount) {
        CourseView course = commandService.createCourse(actors.teacher(),
                new CreateCourseRequest(title, "描述", "MATH", "G7", null));
        List<Long> lessonIds = new ArrayList<>();
        for (int i = 1; i <= lessonCount; i++) {
            LessonView lesson = commandService.addLesson(actors.teacher(), course.id(),
                    new CreateLessonRequest(i, "第" + i + "课时", "内容", null, i == 1 ? 600 : 900));
            lessonIds.add(lesson.id());
        }
        commandService.submitForReview(actors.teacher(), course.id());
        commandService.reviewCourse(actors.admin(), course.id(),
                new ReviewCourseRequest("APPROVE", "ok"));
        return new PublishedCourse(course.id(), lessonIds.get(0),
                lessonIds.size() > 1 ? lessonIds.get(1) : null);
    }

    private Actors actors() throws Exception {
        return new Actors(principal("TEA12345", "12345678", "TEACHER"),
                principal("STU12345", "123456", "STUDENT"),
                principal("admin", "12345", "ADMIN"));
    }

    private AuthPrincipal principal(String login, String password, String role) throws Exception {
        LoginSession session = login(login, password, role);
        return authService.authenticateAccessToken(session.accessToken()).orElseThrow();
    }

    private <T> List<T> runTwo(ExecutorService pool, ThrowingSupplier<T> first,
                               ThrowingSupplier<T> second) throws Exception {
        CountDownLatch ready = new CountDownLatch(2);
        CountDownLatch start = new CountDownLatch(1);
        List<Future<T>> futures = new ArrayList<>();
        futures.add(pool.submit(() -> {
            ready.countDown();
            start.await(5, TimeUnit.SECONDS);
            return first.get();
        }));
        futures.add(pool.submit(() -> {
            ready.countDown();
            start.await(5, TimeUnit.SECONDS);
            return second.get();
        }));
        assertThat(ready.await(5, TimeUnit.SECONDS)).isTrue();
        start.countDown();
        List<T> results = new ArrayList<>();
        for (Future<T> future : futures) {
            results.add(future.get(15, TimeUnit.SECONDS));
        }
        return results;
    }

    private static void await(CountDownLatch latch) {
        try {
            if (!latch.await(15, TimeUnit.SECONDS)) {
                throw new IllegalStateException("Timed out waiting for test coordination");
            }
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException(e);
        }
    }

    @FunctionalInterface
    private interface ThrowingSupplier<T> {
        T get() throws Exception;
    }

    private record Actors(AuthPrincipal teacher, AuthPrincipal student, AuthPrincipal admin) {
    }

    private record PublishedCourse(long courseId, long lesson1Id, Long lesson2Id) {
    }
}
