package com.mpe.platform.curriculum.api;

import com.mpe.platform.common.api.ApiResponse;
import com.mpe.platform.curriculum.api.dto.CurriculumDtos.CourseDetailView;
import com.mpe.platform.curriculum.api.dto.CurriculumDtos.CourseView;
import com.mpe.platform.curriculum.api.dto.CurriculumDtos.StudentCourseView;
import com.mpe.platform.curriculum.application.CurriculumQueryService;
import com.mpe.platform.identity.security.AuthPrincipal;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/v1")
public class CurriculumQueryController {
    private final CurriculumQueryService queryService;

    public CurriculumQueryController(CurriculumQueryService queryService) {
        this.queryService = queryService;
    }

    @GetMapping("/teacher/courses")
    @PreAuthorize("hasRole('TEACHER')")
    public ApiResponse<List<CourseView>> teacherCourses(@AuthenticationPrincipal AuthPrincipal principal) {
        return ApiResponse.ok(queryService.teacherCourses(principal));
    }

    @GetMapping("/teacher/courses/{courseId}")
    @PreAuthorize("hasRole('TEACHER')")
    public ApiResponse<CourseDetailView> teacherCourse(@AuthenticationPrincipal AuthPrincipal principal,
                                                        @PathVariable long courseId) {
        return ApiResponse.ok(queryService.teacherCourse(principal, courseId));
    }

    @GetMapping("/admin/courses")
    @PreAuthorize("hasRole('ADMIN')")
    public ApiResponse<List<CourseView>> adminCourses(@AuthenticationPrincipal AuthPrincipal principal,
                                                       @RequestParam(required = false) String status) {
        return ApiResponse.ok(queryService.adminCourses(principal, status));
    }

    @GetMapping("/admin/courses/{courseId}")
    @PreAuthorize("hasRole('ADMIN')")
    public ApiResponse<CourseDetailView> adminCourse(@AuthenticationPrincipal AuthPrincipal principal,
                                                      @PathVariable long courseId) {
        return ApiResponse.ok(queryService.adminCourse(principal, courseId));
    }

    @GetMapping("/student/courses")
    @PreAuthorize("hasRole('STUDENT')")
    public ApiResponse<List<StudentCourseView>> studentCourses(@AuthenticationPrincipal AuthPrincipal principal,
                                                                @RequestParam(required = false) String subjectCode) {
        return ApiResponse.ok(queryService.studentCourses(principal, subjectCode));
    }

    @GetMapping("/student/courses/{courseId}")
    @PreAuthorize("hasRole('STUDENT')")
    public ApiResponse<CourseDetailView> studentCourse(@AuthenticationPrincipal AuthPrincipal principal,
                                                        @PathVariable long courseId) {
        return ApiResponse.ok(queryService.studentCourse(principal, courseId));
    }
}

