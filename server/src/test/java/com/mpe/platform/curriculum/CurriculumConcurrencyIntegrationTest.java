package com.mpe.platform.curriculum;

import com.mpe.platform.common.error.BusinessException;
import com.mpe.platform.common.idempotency.IdempotencyService;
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
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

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
    @Autowired
    private IdempotencyService idempotencyService;

    @Test
    void concurrentDifferentLessonCompletionMarksEnrollmentCompleted() throws Exception {
        assertThat(transactions.getIsolationLevel()).isEqualTo(TransactionDefinition.ISOLATION_READ_COMMITTED);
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
    void concurrentFirstProgressForDifferentEnrollmentsThroughIdempotencyWrapperDoesNotDeadlock()
            throws Exception {
        Actors actors = actors();
        AuthPrincipal student2 = principal("STU67890", "123456", "STUDENT");
        PublishedCourse course = publishedCourse(actors, "不同选课并发首次进度", 1);
        commandService.enroll(actors.student(), course.courseId());
        commandService.enroll(student2, course.courseId());
        UpdateProgressRequest firstRequest = new UpdateProgressRequest(50, 100);
        UpdateProgressRequest secondRequest = new UpdateProgressRequest(60, 120);
        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            List<LessonProgressView> results = runTwo(pool,
                    () -> idempotencyService.execute(actors.student().accountId(),
                            "student:lesson:progress:" + course.lesson1Id(), "first-progress-s1",
                            firstRequest, LessonProgressView.class,
                            () -> commandService.updateProgress(actors.student(), course.lesson1Id(), firstRequest)),
                    () -> idempotencyService.execute(student2.accountId(),
                            "student:lesson:progress:" + course.lesson1Id(), "first-progress-s2",
                            secondRequest, LessonProgressView.class,
                            () -> commandService.updateProgress(student2, course.lesson1Id(), secondRequest)));
            assertThat(results.get(0).progressPercent()).isEqualTo(50);
            assertThat(results.get(1).progressPercent()).isEqualTo(60);
        } finally {
            pool.shutdownNow();
        }
        assertThat(jdbc.queryForObject("""
                SELECT COUNT(*) FROM mpe_lesson_progress p
                JOIN mpe_course_enrollment e ON e.id = p.enrollment_id
                WHERE e.course_id = ? AND p.lesson_id = ?
                """, Integer.class, course.courseId(), course.lesson1Id())).isEqualTo(2);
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
            Future<MvcResult> submitter = pool.submit(() -> mockMvc.perform(post(
                            "/v1/teacher/courses/" + course.id() + "/submit-review")
                            .header(HttpHeaders.AUTHORIZATION, actors.rawTeacher().bearer())
                            .header("Idem-Key", "concurrent-http-submit-" + course.id()))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.data.lessonCount").value(2))
                    .andExpect(jsonPath("$.data.totalDurationSeconds").value(1500))
                    .andReturn());
            Thread.sleep(300);
            assertThat(submitter.isDone()).isFalse();
            proceed.countDown();
            writer.get(15, TimeUnit.SECONDS);
            MvcResult submitted = submitter.get(15, TimeUnit.SECONDS);
            assertThat(submitted.getResponse().getStatus()).isEqualTo(200);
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
            Future<MvcResult> editor = pool.submit(() -> mockMvc.perform(post(
                            "/v1/teacher/courses/" + course.id() + "/lessons")
                            .header(HttpHeaders.AUTHORIZATION, actors.rawTeacher().bearer())
                            .header("Idem-Key", "concurrent-http-add-" + course.id())
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(objectMapper.writeValueAsString(
                                    new CreateLessonRequest(2, "偷偷追加课时", "内容", null, 100))))
                    .andExpect(status().isConflict())
                    .andExpect(jsonPath("$.code").value("MPE-03-409"))
                    .andReturn());
            Thread.sleep(300);
            assertThat(editor.isDone()).isFalse();
            proceed.countDown();
            publisher.get(15, TimeUnit.SECONDS);
            MvcResult denied = editor.get(15, TimeUnit.SECONDS);
            assertThat(denied.getResponse().getStatus()).isEqualTo(409);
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
        LoginSession rawTeacher = login("TEA12345", "12345678", "TEACHER");
        LoginSession rawStudent = login("STU12345", "123456", "STUDENT");
        LoginSession rawAdmin = login("admin", "12345", "ADMIN");
        return new Actors(rawTeacher, rawStudent, rawAdmin,
                authService.authenticateAccessToken(rawTeacher.accessToken()).orElseThrow(),
                authService.authenticateAccessToken(rawStudent.accessToken()).orElseThrow(),
                authService.authenticateAccessToken(rawAdmin.accessToken()).orElseThrow());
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

    private record Actors(LoginSession rawTeacher, LoginSession rawStudent, LoginSession rawAdmin,
                          AuthPrincipal teacher, AuthPrincipal student, AuthPrincipal admin) {
    }

    private record PublishedCourse(long courseId, long lesson1Id, Long lesson2Id) {
    }
}
