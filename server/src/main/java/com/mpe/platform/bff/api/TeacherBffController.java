package com.mpe.platform.bff.api;

import com.mpe.platform.bff.application.TeacherBffService;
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
@RequestMapping("/v1/bff/teacher")
@PreAuthorize("hasRole('TEACHER')")
public class TeacherBffController {
    private final TeacherBffService service;
    private final IdempotencyService idempotencyService;

    public TeacherBffController(TeacherBffService service, IdempotencyService idempotencyService) {
        this.service = service;
        this.idempotencyService = idempotencyService;
    }

    @GetMapping("/home")
    public ApiResponse<Map<String, Object>> home(@AuthenticationPrincipal AuthPrincipal principal) {
        return ApiResponse.ok(service.home(principal));
    }

    @PostMapping("/home/tasks")
    public ApiResponse<Map<String, Object>> toggleTask(@AuthenticationPrincipal AuthPrincipal principal,
                                                       @RequestHeader(name = "Idem-Key", required = false) String idemKey,
                                                       @RequestHeader(name = "Idempotency-Key", required = false) String idempotencyKey,
                                                       @RequestBody Map<String, Object> body) {
        return ApiResponse.ok(run(principal, "bff:teacher:home:tasks", firstKey(idemKey, idempotencyKey), body,
                () -> service.toggleTask(principal, body)));
    }

    @GetMapping("/profile")
    public ApiResponse<Map<String, Object>> profile(@AuthenticationPrincipal AuthPrincipal principal) {
        return ApiResponse.ok(service.profile(principal));
    }

    @PostMapping("/profile/save")
    public ApiResponse<Map<String, Object>> saveProfile(@AuthenticationPrincipal AuthPrincipal principal,
                                                        @RequestHeader(name = "Idem-Key", required = false) String idemKey,
                                                        @RequestHeader(name = "Idempotency-Key", required = false) String idempotencyKey,
                                                        @RequestBody Map<String, Object> body) {
        return ApiResponse.ok(run(principal, "bff:teacher:profile:save", firstKey(idemKey, idempotencyKey), body,
                () -> service.saveProfile(principal, body)));
    }

    @GetMapping("/classes")
    public ApiResponse<Map<String, Object>> classes(@AuthenticationPrincipal AuthPrincipal principal,
                                                    @RequestParam(required = false) String classId) {
        return ApiResponse.ok(service.classes(principal, classId));
    }

    @PostMapping("/classes/notice")
    public ApiResponse<Map<String, Object>> notice(@AuthenticationPrincipal AuthPrincipal principal,
                                                   @RequestHeader(name = "Idem-Key", required = false) String idemKey,
                                                   @RequestHeader(name = "Idempotency-Key", required = false) String idempotencyKey,
                                                   @RequestBody Map<String, Object> body) {
        return ApiResponse.ok(run(principal, "bff:teacher:classes:notice", firstKey(idemKey, idempotencyKey), body,
                () -> service.notice(principal, body)));
    }

    @GetMapping("/analytics")
    public ApiResponse<Map<String, Object>> analytics(@AuthenticationPrincipal AuthPrincipal principal,
                                                      @RequestParam(required = false) String classId) {
        return ApiResponse.ok(service.analytics(principal, classId));
    }

    @PostMapping("/analytics/export")
    public ApiResponse<Map<String, Object>> exportAnalytics(@AuthenticationPrincipal AuthPrincipal principal,
                                                            @RequestHeader(name = "Idem-Key", required = false) String idemKey,
                                                            @RequestHeader(name = "Idempotency-Key", required = false) String idempotencyKey,
                                                            @RequestBody(required = false) Map<String, Object> body) {
        Map<String, Object> request = body == null ? Map.of() : body;
        return ApiResponse.ok(run(principal, "bff:teacher:analytics:export", firstKey(idemKey, idempotencyKey),
                request, () -> service.exportAnalytics(principal, request)));
    }

    @GetMapping("/lessons")
    public ApiResponse<Map<String, Object>> lessons(@AuthenticationPrincipal AuthPrincipal principal) {
        return ApiResponse.ok(service.lessons(principal));
    }

    @PostMapping("/lessons/create")
    public ApiResponse<Map<String, Object>> createLesson(@AuthenticationPrincipal AuthPrincipal principal,
                                                         @RequestHeader(name = "Idem-Key", required = false) String idemKey,
                                                         @RequestHeader(name = "Idempotency-Key", required = false) String idempotencyKey,
                                                         @RequestBody Map<String, Object> body) {
        return ApiResponse.ok(run(principal, "bff:teacher:lessons:create", firstKey(idemKey, idempotencyKey), body,
                () -> service.createLesson(principal, body)));
    }

    @GetMapping("/homework")
    public ApiResponse<Map<String, Object>> homework(@AuthenticationPrincipal AuthPrincipal principal) {
        return ApiResponse.ok(service.homework(principal));
    }

    @PostMapping("/homework/create")
    public ApiResponse<Map<String, Object>> saveHomework(@AuthenticationPrincipal AuthPrincipal principal,
                                                         @RequestHeader(name = "Idem-Key", required = false) String idemKey,
                                                         @RequestHeader(name = "Idempotency-Key", required = false) String idempotencyKey,
                                                         @RequestBody Map<String, Object> body) {
        return ApiResponse.ok(run(principal, "bff:teacher:homework:create", firstKey(idemKey, idempotencyKey), body,
                () -> service.saveHomework(principal, body)));
    }

    @GetMapping("/question-bank")
    public ApiResponse<Map<String, Object>> questionBank(@AuthenticationPrincipal AuthPrincipal principal) {
        return ApiResponse.ok(service.questionBank(principal));
    }

    @PostMapping("/question-bank/basket")
    public ApiResponse<Map<String, Object>> saveBasket(@AuthenticationPrincipal AuthPrincipal principal,
                                                       @RequestHeader(name = "Idem-Key", required = false) String idemKey,
                                                       @RequestHeader(name = "Idempotency-Key", required = false) String idempotencyKey,
                                                       @RequestBody Map<String, Object> body) {
        return ApiResponse.ok(run(principal, "bff:teacher:question-bank:basket", firstKey(idemKey, idempotencyKey),
                body, () -> service.saveBasket(principal, body)));
    }

    @PostMapping("/question-bank/paper")
    public ApiResponse<Map<String, Object>> generatePaper(@AuthenticationPrincipal AuthPrincipal principal,
                                                          @RequestHeader(name = "Idem-Key", required = false) String idemKey,
                                                          @RequestHeader(name = "Idempotency-Key", required = false) String idempotencyKey,
                                                          @RequestBody Map<String, Object> body) {
        return ApiResponse.ok(run(principal, "bff:teacher:question-bank:paper", firstKey(idemKey, idempotencyKey),
                body, () -> service.generatePaper(principal, body)));
    }

    @GetMapping("/community")
    public ApiResponse<Map<String, Object>> community(@AuthenticationPrincipal AuthPrincipal principal) {
        return ApiResponse.ok(service.community(principal));
    }

    @PostMapping("/community/topics")
    public ApiResponse<Map<String, Object>> submitTopic(@AuthenticationPrincipal AuthPrincipal principal,
                                                        @RequestHeader(name = "Idem-Key", required = false) String idemKey,
                                                        @RequestHeader(name = "Idempotency-Key", required = false) String idempotencyKey,
                                                        @RequestBody Map<String, Object> body) {
        return ApiResponse.ok(run(principal, "bff:teacher:community:topics", firstKey(idemKey, idempotencyKey),
                body, () -> service.submitTopic(principal, body)));
    }

    @PostMapping("/community/interact")
    public ApiResponse<Map<String, Object>> interact(@AuthenticationPrincipal AuthPrincipal principal,
                                                     @RequestHeader(name = "Idem-Key", required = false) String idemKey,
                                                     @RequestHeader(name = "Idempotency-Key", required = false) String idempotencyKey,
                                                     @RequestBody Map<String, Object> body) {
        return ApiResponse.ok(run(principal, "bff:teacher:community:interact", firstKey(idemKey, idempotencyKey),
                body, () -> service.interactCommunity(principal, body)));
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
        return ApiResponse.ok(run(principal, "bff:teacher:messages:send", firstKey(idemKey, idempotencyKey),
                body, () -> service.sendMessage(principal, body)));
    }

    @PostMapping("/messages/broadcast")
    public ApiResponse<Map<String, Object>> broadcast(@AuthenticationPrincipal AuthPrincipal principal,
                                                      @RequestHeader(name = "Idem-Key", required = false) String idemKey,
                                                      @RequestHeader(name = "Idempotency-Key", required = false) String idempotencyKey,
                                                      @RequestBody Map<String, Object> body) {
        return ApiResponse.ok(run(principal, "bff:teacher:messages:broadcast", firstKey(idemKey, idempotencyKey),
                body, () -> service.broadcast(principal, body)));
    }

    @GetMapping("/live")
    public ApiResponse<Map<String, Object>> live(@AuthenticationPrincipal AuthPrincipal principal) {
        return ApiResponse.ok(service.live(principal));
    }

    @PostMapping("/live/quiz")
    public ApiResponse<Map<String, Object>> liveQuiz(@AuthenticationPrincipal AuthPrincipal principal,
                                                     @RequestHeader(name = "Idem-Key", required = false) String idemKey,
                                                     @RequestHeader(name = "Idempotency-Key", required = false) String idempotencyKey,
                                                     @RequestBody Map<String, Object> body) {
        return ApiResponse.ok(run(principal, "bff:teacher:live:quiz", firstKey(idemKey, idempotencyKey), body,
                () -> service.unsupportedLiveAction(principal, body)));
    }

    @PostMapping("/live/end")
    public ApiResponse<Map<String, Object>> liveEnd(@AuthenticationPrincipal AuthPrincipal principal,
                                                    @RequestHeader(name = "Idem-Key", required = false) String idemKey,
                                                    @RequestHeader(name = "Idempotency-Key", required = false) String idempotencyKey,
                                                    @RequestBody Map<String, Object> body) {
        return ApiResponse.ok(run(principal, "bff:teacher:live:end", firstKey(idemKey, idempotencyKey), body,
                () -> service.unsupportedLiveAction(principal, body)));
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
