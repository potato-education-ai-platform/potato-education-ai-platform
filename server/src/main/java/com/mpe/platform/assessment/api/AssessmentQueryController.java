package com.mpe.platform.assessment.api;

import com.mpe.platform.assessment.api.dto.AssessmentDtos.HomeworkView;
import com.mpe.platform.assessment.api.dto.AssessmentDtos.QuestionView;
import com.mpe.platform.assessment.api.dto.AssessmentDtos.StudentHomeworkView;
import com.mpe.platform.assessment.api.dto.AssessmentDtos.SubmissionView;
import com.mpe.platform.assessment.application.AssessmentQueryService;
import com.mpe.platform.common.api.ApiResponse;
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
public class AssessmentQueryController {
    private final AssessmentQueryService queryService;

    public AssessmentQueryController(AssessmentQueryService queryService) {
        this.queryService = queryService;
    }

    @GetMapping("/teacher/questions")
    @PreAuthorize("hasRole('TEACHER')")
    public ApiResponse<List<QuestionView>> teacherQuestions(@AuthenticationPrincipal AuthPrincipal principal,
                                                             @RequestParam(required = false) String subjectCode) {
        return ApiResponse.ok(queryService.teacherQuestions(principal, subjectCode));
    }

    @GetMapping("/teacher/homework")
    @PreAuthorize("hasRole('TEACHER')")
    public ApiResponse<List<HomeworkView>> teacherHomeworks(@AuthenticationPrincipal AuthPrincipal principal,
                                                             @RequestParam(required = false) Long classId) {
        return ApiResponse.ok(queryService.teacherHomeworks(principal, classId));
    }

    @GetMapping("/teacher/homework/{homeworkId}/submissions")
    @PreAuthorize("hasRole('TEACHER')")
    public ApiResponse<List<SubmissionView>> teacherSubmissions(@AuthenticationPrincipal AuthPrincipal principal,
                                                                 @PathVariable long homeworkId) {
        return ApiResponse.ok(queryService.teacherSubmissions(principal, homeworkId));
    }

    @GetMapping("/student/homework")
    @PreAuthorize("hasRole('STUDENT')")
    public ApiResponse<List<StudentHomeworkView>> studentHomeworks(@AuthenticationPrincipal AuthPrincipal principal) {
        return ApiResponse.ok(queryService.studentHomeworks(principal));
    }

    @GetMapping("/student/submissions/{submissionId}")
    @PreAuthorize("hasRole('STUDENT')")
    public ApiResponse<SubmissionView> studentSubmission(@AuthenticationPrincipal AuthPrincipal principal,
                                                          @PathVariable long submissionId) {
        return ApiResponse.ok(queryService.studentSubmission(principal, submissionId));
    }
}

