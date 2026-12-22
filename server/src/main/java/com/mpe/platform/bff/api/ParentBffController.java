package com.mpe.platform.bff.api;

import com.mpe.platform.bff.application.ParentBffService;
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
@RequestMapping("/v1/bff/parent")
@PreAuthorize("hasRole('PARENT')")
public class ParentBffController {
    private final ParentBffService service;
    private final IdempotencyService idempotencyService;

    public ParentBffController(ParentBffService service, IdempotencyService idempotencyService) {
        this.service = service;
        this.idempotencyService = idempotencyService;
    }

    @GetMapping("/children")
    public ApiResponse<Map<String, Object>> children(@AuthenticationPrincipal AuthPrincipal principal,
                                                     @RequestParam(required = false) String childId) {
        return ApiResponse.ok(service.children(principal, childId));
    }

    @GetMapping("/home")
    public ApiResponse<Map<String, Object>> home(@AuthenticationPrincipal AuthPrincipal principal,
                                                 @RequestParam(required = false) String childId) {
        return ApiResponse.ok(service.home(principal, childId));
    }

    @GetMapping("/report")
    public ApiResponse<Map<String, Object>> report(@AuthenticationPrincipal AuthPrincipal principal,
                                                   @RequestParam(required = false) String childId,
                                                   @RequestParam(required = false) String range) {
        return ApiResponse.ok(service.report(principal, childId, range));
    }

    @GetMapping("/schedule")
    public ApiResponse<Map<String, Object>> schedule(@AuthenticationPrincipal AuthPrincipal principal,
                                                     @RequestParam(required = false) String childId) {
        return ApiResponse.ok(service.schedule(principal, childId));
    }

    @PostMapping("/leave")
    public ApiResponse<Map<String, Object>> leave(@AuthenticationPrincipal AuthPrincipal principal,
                                                 @RequestHeader(name = "Idem-Key", required = false) String idemKey,
                                                 @RequestHeader(name = "Idempotency-Key", required = false) String idempotencyKey,
                                                 @RequestBody Map<String, Object> body) {
        return ApiResponse.ok(run(principal, "bff:parent:leave", firstKey(idemKey, idempotencyKey), body,
                () -> service.submitLeave(principal, body)));
    }

    @GetMapping("/profile")
    public ApiResponse<Map<String, Object>> profile(@AuthenticationPrincipal AuthPrincipal principal) {
        return ApiResponse.ok(service.profile(principal));
    }

    @PostMapping("/notify")
    public ApiResponse<Map<String, Object>> notifyPref(@AuthenticationPrincipal AuthPrincipal principal,
                                                       @RequestHeader(name = "Idem-Key", required = false) String idemKey,
                                                       @RequestHeader(name = "Idempotency-Key", required = false) String idempotencyKey,
                                                       @RequestBody Map<String, Object> body) {
        return ApiResponse.ok(run(principal, "bff:parent:notify", firstKey(idemKey, idempotencyKey), body,
                () -> service.notify(principal, body)));
    }

    @GetMapping("/portfolio")
    public ApiResponse<Map<String, Object>> portfolio(@AuthenticationPrincipal AuthPrincipal principal,
                                                      @RequestParam(required = false) String childId) {
        return ApiResponse.ok(service.portfolio(principal, childId));
    }

    @PostMapping("/settings/save")
    public ApiResponse<Map<String, Object>> saveSettings(@AuthenticationPrincipal AuthPrincipal principal,
                                                          @RequestHeader(name = "Idem-Key", required = false) String idemKey,
                                                          @RequestHeader(name = "Idempotency-Key", required = false) String idempotencyKey,
                                                          @RequestBody Map<String, Object> body) {
        return ApiResponse.ok(run(principal, "bff:parent:settings:save", firstKey(idemKey, idempotencyKey), body,
                () -> service.saveChildSettings(principal, body)));
    }

    @PostMapping("/children/code")
    public ApiResponse<Map<String, Object>> childCode(@AuthenticationPrincipal AuthPrincipal principal,
                                                       @RequestHeader(name = "Idem-Key", required = false) String idemKey,
                                                       @RequestHeader(name = "Idempotency-Key", required = false) String idempotencyKey,
                                                       @RequestBody Map<String, Object> body) {
        return ApiResponse.ok(run(principal, "bff:parent:children:code", firstKey(idemKey, idempotencyKey), body,
                () -> service.unsupportedChildAction(principal, body)));
    }

    @PostMapping("/children/bind")
    public ApiResponse<Map<String, Object>> childBind(@AuthenticationPrincipal AuthPrincipal principal,
                                                       @RequestHeader(name = "Idem-Key", required = false) String idemKey,
                                                       @RequestHeader(name = "Idempotency-Key", required = false) String idempotencyKey,
                                                       @RequestBody Map<String, Object> body) {
        return ApiResponse.ok(run(principal, "bff:parent:children:bind", firstKey(idemKey, idempotencyKey), body,
                () -> service.unsupportedChildAction(principal, body)));
    }

    @GetMapping("/messages")
    public ApiResponse<Map<String, Object>> messages(@AuthenticationPrincipal AuthPrincipal principal,
                                                     @RequestParam(required = false) String childId) {
        return ApiResponse.ok(service.messages(principal, childId));
    }

    @PostMapping("/messages/send")
    public ApiResponse<Map<String, Object>> sendMessage(@AuthenticationPrincipal AuthPrincipal principal,
                                                        @RequestHeader(name = "Idem-Key", required = false) String idemKey,
                                                        @RequestHeader(name = "Idempotency-Key", required = false) String idempotencyKey,
                                                        @RequestBody Map<String, Object> body) {
        return ApiResponse.ok(run(principal, "bff:parent:messages:send", firstKey(idemKey, idempotencyKey), body,
                () -> service.unsupportedMessageAction(principal, body)));
    }

    @PostMapping("/messages/meeting")
    public ApiResponse<Map<String, Object>> meetingReply(@AuthenticationPrincipal AuthPrincipal principal,
                                                         @RequestHeader(name = "Idem-Key", required = false) String idemKey,
                                                         @RequestHeader(name = "Idempotency-Key", required = false) String idempotencyKey,
                                                         @RequestBody Map<String, Object> body) {
        return ApiResponse.ok(run(principal, "bff:parent:messages:meeting", firstKey(idemKey, idempotencyKey), body,
                () -> service.unsupportedMessageAction(principal, body)));
    }

    @GetMapping("/safety")
    public ApiResponse<Map<String, Object>> safety(@AuthenticationPrincipal AuthPrincipal principal,
                                                   @RequestParam(required = false) String childId) {
        return ApiResponse.ok(service.safety(principal, childId));
    }

    @GetMapping("/education")
    public ApiResponse<Map<String, Object>> education(@AuthenticationPrincipal AuthPrincipal principal) {
        return ApiResponse.ok(service.education(principal));
    }

    @GetMapping("/health")
    public ApiResponse<Map<String, Object>> health(@AuthenticationPrincipal AuthPrincipal principal,
                                                   @RequestParam(required = false) String childId) {
        return ApiResponse.ok(service.health(principal, childId));
    }

    @PostMapping("/health/counsel")
    public ApiResponse<Map<String, Object>> counsel(@AuthenticationPrincipal AuthPrincipal principal,
                                                    @RequestHeader(name = "Idem-Key", required = false) String idemKey,
                                                    @RequestHeader(name = "Idempotency-Key", required = false) String idempotencyKey,
                                                    @RequestBody Map<String, Object> body) {
        return ApiResponse.ok(run(principal, "bff:parent:health:counsel", firstKey(idemKey, idempotencyKey), body,
                () -> service.unsupportedHealthAction(principal, body)));
    }

    @GetMapping("/fees")
    public ApiResponse<Map<String, Object>> fees(@AuthenticationPrincipal AuthPrincipal principal,
                                                 @RequestParam(required = false) String childId,
                                                 @RequestParam(required = false) String paid) {
        return ApiResponse.ok(service.fees(principal, childId, paid));
    }

    @PostMapping("/fees/pay")
    public ApiResponse<Map<String, Object>> pay(@AuthenticationPrincipal AuthPrincipal principal,
                                                @RequestHeader(name = "Idem-Key", required = false) String idemKey,
                                                @RequestHeader(name = "Idempotency-Key", required = false) String idempotencyKey,
                                                @RequestBody Map<String, Object> body) {
        return ApiResponse.ok(run(principal, "bff:parent:fees:pay", firstKey(idemKey, idempotencyKey), body,
                () -> service.unsupportedPaymentAction(principal, body)));
    }

    @SuppressWarnings({"unchecked", "rawtypes"})
    private Map<String, Object> run(AuthPrincipal principal, String scope, String key, Object request,
                                    Supplier<Map<String, Object>> action) {
        Class<Map<String, Object>> type = (Class) Map.class;
        return idempotencyService.execute(principal.accountId(), scope, key, request, type, action);
    }

    private String firstKey(String a, String b) { return a != null && !a.isBlank() ? a : b; }
}
