package com.mpe.platform.bff.api;

import com.mpe.platform.bff.application.StudentBffService;
import com.mpe.platform.common.api.ApiResponse;
import com.mpe.platform.common.idempotency.IdempotencyService;
import com.mpe.platform.identity.security.AuthPrincipal;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;
import java.util.function.Supplier;

@RestController
@RequestMapping("/v1/bff/student")
@PreAuthorize("hasRole('STUDENT')")
public class StudentBffController {
    private final StudentBffService service;
    private final IdempotencyService idempotencyService;

    public StudentBffController(StudentBffService service, IdempotencyService idempotencyService) {
        this.service = service;
        this.idempotencyService = idempotencyService;
    }

    @GetMapping("/profile")
    public ApiResponse<Map<String, Object>> profile(@AuthenticationPrincipal AuthPrincipal principal) {
        return ApiResponse.ok(service.profile(principal));
    }

    @PostMapping("/profile")
    public ApiResponse<Map<String, Object>> updateProfile(@AuthenticationPrincipal AuthPrincipal principal,
                                                          @RequestHeader(name = "Idem-Key", required = false) String idemKey,
                                                          @RequestHeader(name = "Idempotency-Key", required = false) String idempotencyKey,
                                                          @RequestBody Map<String, Object> body) {
        return ApiResponse.ok(run(principal, "bff:student:profile", firstKey(idemKey, idempotencyKey), body,
                () -> service.updateProfile(principal, body)));
    }

    @PostMapping("/unbind")
    public ApiResponse<Map<String, Object>> unbind(@AuthenticationPrincipal AuthPrincipal principal,
                                                   @RequestHeader(name = "Idem-Key", required = false) String idemKey,
                                                   @RequestHeader(name = "Idempotency-Key", required = false) String idempotencyKey,
                                                   @RequestBody(required = false) Map<String, Object> body) {
        Map<String, Object> request = body == null ? Map.of() : body;
        return ApiResponse.ok(run(principal, "bff:student:unbind", firstKey(idemKey, idempotencyKey), request,
                () -> service.unbindGuardian(principal)));
    }

    @GetMapping("/home")
    public ApiResponse<Map<String, Object>> home(@AuthenticationPrincipal AuthPrincipal principal) {
        return ApiResponse.ok(service.home(principal));
    }

    @GetMapping("/courses")
    public ApiResponse<Map<String, Object>> courses(@AuthenticationPrincipal AuthPrincipal principal) {
        return ApiResponse.ok(service.courses(principal));
    }

    @GetMapping("/course-detail")
    public ApiResponse<Map<String, Object>> courseDetail(@AuthenticationPrincipal AuthPrincipal principal,
                                                         @RequestParam(required = false) String id) {
        return ApiResponse.ok(service.courseDetail(principal, id == null ? "" : id));
    }

    @GetMapping("/classroom")
    public ApiResponse<Map<String, Object>> classroom(@AuthenticationPrincipal AuthPrincipal principal) {
        return ApiResponse.ok(service.classroom(principal));
    }

    @PostMapping("/classroom/notes")
    public ApiResponse<Map<String, Object>> saveNote(@AuthenticationPrincipal AuthPrincipal principal,
                                                     @RequestHeader(name = "Idem-Key", required = false) String idemKey,
                                                     @RequestHeader(name = "Idempotency-Key", required = false) String idempotencyKey,
                                                     @RequestBody Map<String, Object> body) {
        return ApiResponse.ok(run(principal, "bff:student:classroom:notes", firstKey(idemKey, idempotencyKey),
                body, () -> service.saveNote(principal, body)));
    }

    @GetMapping("/schedule")
    public ApiResponse<Map<String, Object>> schedule(@AuthenticationPrincipal AuthPrincipal principal) {
        return ApiResponse.ok(service.schedule(principal));
    }

    @PostMapping("/leave")
    public ApiResponse<Map<String, Object>> leave(@AuthenticationPrincipal AuthPrincipal principal,
                                                 @RequestHeader(name = "Idem-Key", required = false) String idemKey,
                                                 @RequestHeader(name = "Idempotency-Key", required = false) String idempotencyKey,
                                                 @RequestBody Map<String, Object> body) {
        return ApiResponse.ok(run(principal, "bff:student:leave", firstKey(idemKey, idempotencyKey), body,
                () -> service.submitLeave(principal, body)));
    }

    @GetMapping("/growth")
    public ApiResponse<Map<String, Object>> growth(@AuthenticationPrincipal AuthPrincipal principal) {
        return ApiResponse.ok(service.growth(principal));
    }

    @GetMapping("/tools")
    public ApiResponse<Map<String, Object>> tools(@AuthenticationPrincipal AuthPrincipal principal) {
        return ApiResponse.ok(service.tools(principal));
    }

    @GetMapping("/explore")
    public ApiResponse<Map<String, Object>> explore(@AuthenticationPrincipal AuthPrincipal principal) {
        return ApiResponse.ok(service.explore(principal));
    }

    @GetMapping("/community")
    public ApiResponse<Map<String, Object>> community(@AuthenticationPrincipal AuthPrincipal principal) {
        return ApiResponse.ok(service.community(principal));
    }

    @GetMapping("/messages")
    public ApiResponse<Map<String, Object>> messages(@AuthenticationPrincipal AuthPrincipal principal) {
        return ApiResponse.ok(service.messages(principal));
    }

    @PostMapping("/messages/send")
    public ApiResponse<Map<String, Object>> sendMessage(@AuthenticationPrincipal AuthPrincipal principal,
                                                        @RequestHeader(name = "Idem-Key", required = false) String idemKey,
                                                        @RequestHeader(name = "Idempotency-Key", required = false) String idempotencyKey,
                                                        @RequestBody Map<String, Object> body) {
        return ApiResponse.ok(run(principal, "bff:student:messages:send", firstKey(idemKey, idempotencyKey), body,
                () -> service.unsupportedStudentAction(principal, body, "学生消息发送尚未接入，未发送或保存任何内容")));
    }

    @GetMapping("/live")
    public ApiResponse<Map<String, Object>> live(@AuthenticationPrincipal AuthPrincipal principal) {
        return ApiResponse.ok(service.live(principal));
    }

    @GetMapping("/portfolio")
    public ApiResponse<Map<String, Object>> portfolio(@AuthenticationPrincipal AuthPrincipal principal) {
        return ApiResponse.ok(service.portfolio(principal));
    }

    @PostMapping("/community/save")
    public ApiResponse<Map<String, Object>> communitySave(@AuthenticationPrincipal AuthPrincipal principal,
                                                          @RequestHeader(name = "Idem-Key", required = false) String idemKey,
                                                          @RequestHeader(name = "Idempotency-Key", required = false) String idempotencyKey,
                                                          @RequestBody(required = false) Map<String, Object> body) {
        return communityAction(principal, "save", idemKey, idempotencyKey, body);
    }

    @PostMapping("/community/groups/join")
    public ApiResponse<Map<String, Object>> communityJoin(@AuthenticationPrincipal AuthPrincipal principal,
                                                          @RequestHeader(name = "Idem-Key", required = false) String idemKey,
                                                          @RequestHeader(name = "Idempotency-Key", required = false) String idempotencyKey,
                                                          @RequestBody(required = false) Map<String, Object> body) {
        return communityAction(principal, "join", idemKey, idempotencyKey, body);
    }

    @PostMapping("/community/posts")
    public ApiResponse<Map<String, Object>> communityPost(@AuthenticationPrincipal AuthPrincipal principal,
                                                          @RequestHeader(name = "Idem-Key", required = false) String idemKey,
                                                          @RequestHeader(name = "Idempotency-Key", required = false) String idempotencyKey,
                                                          @RequestBody(required = false) Map<String, Object> body) {
        return communityAction(principal, "post", idemKey, idempotencyKey, body);
    }

    @PostMapping("/community/reports")
    public ApiResponse<Map<String, Object>> communityReport(@AuthenticationPrincipal AuthPrincipal principal,
                                                             @RequestHeader(name = "Idem-Key", required = false) String idemKey,
                                                             @RequestHeader(name = "Idempotency-Key", required = false) String idempotencyKey,
                                                             @RequestBody(required = false) Map<String, Object> body) {
        return communityAction(principal, "report", idemKey, idempotencyKey, body);
    }

    @PostMapping("/community/like")
    public ApiResponse<Map<String, Object>> communityLike(@AuthenticationPrincipal AuthPrincipal principal,
                                                          @RequestHeader(name = "Idem-Key", required = false) String idemKey,
                                                          @RequestHeader(name = "Idempotency-Key", required = false) String idempotencyKey,
                                                          @RequestBody Map<String, Object> body) {
        return ApiResponse.ok(run(principal, "bff:student:community:like", firstKey(idemKey, idempotencyKey), body,
                () -> service.likeCommunityPost(principal, body)));
    }

    private ApiResponse<Map<String, Object>> communityAction(AuthPrincipal principal, String action, String idemKey,
                                                             String idempotencyKey, Map<String, Object> body) {
        Map<String, Object> request = body == null ? Map.of() : body;
        return ApiResponse.ok(run(principal, "bff:student:community:" + action, firstKey(idemKey, idempotencyKey),
                request, () -> service.unsupportedStudentAction(principal, request,
                        "学生社区收藏、小组加入与发帖尚未接入，未保存或发布任何内容")));
    }

    @GetMapping("/homework")
    public ApiResponse<Map<String, Object>> homework(@AuthenticationPrincipal AuthPrincipal principal) {
        return ApiResponse.ok(service.homework(principal));
    }

    @PostMapping("/homework/submit")
    public ApiResponse<Map<String, Object>> homeworkSubmit(@AuthenticationPrincipal AuthPrincipal principal,
                                                           @RequestHeader(name = "Idem-Key", required = false) String idemKey,
                                                           @RequestHeader(name = "Idempotency-Key", required = false) String idempotencyKey,
                                                           @RequestBody(required = false) Map<String, Object> body) {
        return homeworkAction(principal, "submit", idemKey, idempotencyKey, body);
    }

    @PostMapping("/homework/withdraw")
    public ApiResponse<Map<String, Object>> homeworkWithdraw(@AuthenticationPrincipal AuthPrincipal principal,
                                                             @RequestHeader(name = "Idem-Key", required = false) String idemKey,
                                                             @RequestHeader(name = "Idempotency-Key", required = false) String idempotencyKey,
                                                             @RequestBody(required = false) Map<String, Object> body) {
        return homeworkAction(principal, "withdraw", idemKey, idempotencyKey, body);
    }

    private ApiResponse<Map<String, Object>> homeworkAction(AuthPrincipal principal, String action, String idemKey,
                                                            String idempotencyKey, Map<String, Object> body) {
        Map<String, Object> request = body == null ? Map.of() : body;
        return ApiResponse.ok(run(principal, "bff:student:homework:" + action, firstKey(idemKey, idempotencyKey), request,
                () -> service.unsupportedStudentAction(principal, request,
                        "学生作业提交与撤回尚未接入，未保存文件或提交回执")));
    }

    @GetMapping("/practice")
    public ApiResponse<Map<String, Object>> practice(@AuthenticationPrincipal AuthPrincipal principal) {
        return ApiResponse.ok(service.practice(principal));
    }

    @SuppressWarnings({"unchecked", "rawtypes"})
    private Map<String, Object> run(AuthPrincipal principal, String scope, String idemKey, Object request,
                                    Supplier<Map<String, Object>> action) {
        Class<Map<String, Object>> type = (Class) Map.class;
        return idempotencyService.execute(principal.accountId(), scope, idemKey, request, type, action);
    }

    private String firstKey(String idemKey, String idempotencyKey) {
        return idemKey != null && !idemKey.isBlank() ? idemKey : idempotencyKey;
    }
}
