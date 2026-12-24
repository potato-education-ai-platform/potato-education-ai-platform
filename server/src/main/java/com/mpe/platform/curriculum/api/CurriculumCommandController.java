package com.mpe.platform.curriculum.api;

import com.mpe.platform.common.api.ApiResponse;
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
import com.mpe.platform.identity.security.AuthPrincipal;
import jakarta.validation.Valid;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

@RestController
@RequestMapping("/v1")
public class CurriculumCommandController {
    private final CurriculumCommandService commandService;
    private final IdempotencyService idempotencyService;

    public CurriculumCommandController(CurriculumCommandService commandService,
                                       IdempotencyService idempotencyService) {
        this.commandService = commandService;
        this.idempotencyService = idempotencyService;
    }

    @PostMapping("/teacher/courses/create")
    @PreAuthorize("hasRole('TEACHER')")
    public ApiResponse<CourseView> createCourse(@AuthenticationPrincipal AuthPrincipal principal,
                                                 @RequestHeader(name = "Idem-Key", required = false) String idemKey,
                                                 @Valid @RequestBody CreateCourseRequest request) {
        CourseView result = idempotencyService.execute(principal.accountId(), "teacher:course:create",
                idemKey, request, CourseView.class, () -> commandService.createCourse(principal, request));
        return ApiResponse.ok(result);
    }

    @PostMapping("/teacher/courses/{courseId}/lessons")
    @PreAuthorize("hasRole('TEACHER')")
    public ApiResponse<LessonView> addLesson(@AuthenticationPrincipal AuthPrincipal principal,
                                             @PathVariable long courseId,
                                             @RequestHeader(name = "Idem-Key", required = false) String idemKey,
                                             @Valid @RequestBody CreateLessonRequest request) {
        LessonView result = idempotencyService.execute(principal.accountId(), "teacher:lesson:create:" + courseId,
                idemKey, request, LessonView.class, () -> commandService.addLesson(principal, courseId, request));
        return ApiResponse.ok(result);
    }

    @PostMapping("/teacher/courses/{courseId}/submit-review")
    @PreAuthorize("hasRole('TEACHER')")
    public ApiResponse<CourseView> submitForReview(@AuthenticationPrincipal AuthPrincipal principal,
                                                   @PathVariable long courseId,
                                                   @RequestHeader(name = "Idem-Key", required = false) String idemKey) {
        Map<String, Object> request = Map.of("courseId", courseId);
        CourseView result = idempotencyService.execute(principal.accountId(), "teacher:course:submit:" + courseId,
                idemKey, request, CourseView.class, () -> commandService.submitForReview(principal, courseId));
        return ApiResponse.ok(result);
    }

    @PostMapping("/admin/courses/{courseId}/review")
    @PreAuthorize("hasRole('ADMIN')")
    public ApiResponse<CourseView> reviewCourse(@AuthenticationPrincipal AuthPrincipal principal,
                                                @PathVariable long courseId,
                                                @RequestHeader(name = "Idem-Key", required = false) String idemKey,
                                                @Valid @RequestBody ReviewCourseRequest request) {
        CourseView result = idempotencyService.execute(principal.accountId(), "admin:course:review:" + courseId,
                idemKey, request, CourseView.class, () -> commandService.reviewCourse(principal, courseId, request));
        return ApiResponse.ok(result);
    }

    @PostMapping("/student/courses/{courseId}/enroll")
    @PreAuthorize("hasRole('STUDENT')")
    public ApiResponse<EnrollmentResult> enroll(@AuthenticationPrincipal AuthPrincipal principal,
                                                @PathVariable long courseId,
                                                @RequestHeader(name = "Idem-Key", required = false) String idemKey) {
        Map<String, Object> request = Map.of("courseId", courseId);
        EnrollmentResult result = idempotencyService.execute(principal.accountId(), "student:course:enroll:" + courseId,
                idemKey, request, EnrollmentResult.class, () -> commandService.enroll(principal, courseId));
        return ApiResponse.ok(result);
    }

    @PostMapping("/student/lessons/{lessonId}/progress")
    @PreAuthorize("hasRole('STUDENT')")
    public ApiResponse<LessonProgressView> updateProgress(@AuthenticationPrincipal AuthPrincipal principal,
                                                           @PathVariable long lessonId,
                                                           @RequestHeader(name = "Idem-Key", required = false) String idemKey,
                                                           @Valid @RequestBody UpdateProgressRequest request) {
        LessonProgressView result = idempotencyService.execute(principal.accountId(),
                "student:lesson:progress:" + lessonId, idemKey, request, LessonProgressView.class,
                () -> commandService.updateProgress(principal, lessonId, request));
        return ApiResponse.ok(result);
    }
}
