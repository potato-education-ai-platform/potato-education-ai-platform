package com.mpe.platform.bff.api;

import com.mpe.platform.bff.application.AdminBffService;
import com.mpe.platform.ai.config.AiKeyCipher;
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
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.function.Supplier;

@RestController
@RequestMapping("/v1/bff/admin")
@PreAuthorize("hasRole('ADMIN')")
public class AdminBffController {
    private final AdminBffService service;
    private final IdempotencyService idempotencyService;
    private final AiKeyCipher keyCipher;

    public AdminBffController(AdminBffService service, IdempotencyService idempotencyService,
                              AiKeyCipher keyCipher) {
        this.service = service;
        this.idempotencyService = idempotencyService;
        this.keyCipher = keyCipher;
    }

    @GetMapping("/dashboard")
    public ApiResponse<Map<String, Object>> dashboard(@AuthenticationPrincipal AuthPrincipal principal,
                                                       @RequestParam(required = false) String range) {
        return ApiResponse.ok(service.dashboard(principal, range));
    }

    @PostMapping("/dashboard/export")
    public ApiResponse<Map<String, Object>> exportDashboard(@AuthenticationPrincipal AuthPrincipal principal,
                                                             @RequestHeader(name = "Idem-Key", required = false) String idemKey,
                                                             @RequestHeader(name = "Idempotency-Key", required = false) String idempotencyKey,
                                                             @RequestBody(required = false) Map<String, Object> body) {
        Map<String, Object> request = body == null ? Map.of() : body;
        return ApiResponse.ok(run(principal, "bff:admin:dashboard:export", firstKey(idemKey, idempotencyKey),
                request, () -> service.exportDashboard(principal, request)));
    }

    @GetMapping("/users")
    public ApiResponse<Map<String, Object>> users(@AuthenticationPrincipal AuthPrincipal principal) {
        return ApiResponse.ok(service.users(principal));
    }

    @PostMapping("/users/create")
    public ApiResponse<Map<String, Object>> createUser(@AuthenticationPrincipal AuthPrincipal principal,
                                                        @RequestHeader(name = "Idem-Key", required = false) String idemKey,
                                                        @RequestHeader(name = "Idempotency-Key", required = false) String idempotencyKey,
                                                        @RequestBody Map<String, Object> body) {
        return ApiResponse.ok(run(principal, "bff:admin:users:create", firstKey(idemKey, idempotencyKey), body,
                () -> service.createUser(principal, body)));
    }

    @PostMapping("/users/update")
    public ApiResponse<Map<String, Object>> updateUser(@AuthenticationPrincipal AuthPrincipal principal,
                                                        @RequestHeader(name = "Idem-Key", required = false) String idemKey,
                                                        @RequestHeader(name = "Idempotency-Key", required = false) String idempotencyKey,
                                                        @RequestBody Map<String, Object> body) {
        return ApiResponse.ok(run(principal, "bff:admin:users:update", firstKey(idemKey, idempotencyKey), body,
                () -> service.updateUser(principal, body)));
    }

    @PostMapping("/users/status")
    public ApiResponse<Map<String, Object>> setUserStatus(@AuthenticationPrincipal AuthPrincipal principal,
                                                           @RequestHeader(name = "Idem-Key", required = false) String idemKey,
                                                           @RequestHeader(name = "Idempotency-Key", required = false) String idempotencyKey,
                                                           @RequestBody Map<String, Object> body) {
        return ApiResponse.ok(run(principal, "bff:admin:users:status", firstKey(idemKey, idempotencyKey), body,
                () -> service.setUserStatus(principal, body)));
    }

    @PostMapping("/users/import")
    public ApiResponse<Map<String, Object>> importUsers(@AuthenticationPrincipal AuthPrincipal principal,
                                                         @RequestHeader(name = "Idem-Key", required = false) String idemKey,
                                                         @RequestHeader(name = "Idempotency-Key", required = false) String idempotencyKey,
                                                         @RequestBody Map<String, Object> body) {
        return ApiResponse.ok(run(principal, "bff:admin:users:import", firstKey(idemKey, idempotencyKey), body,
                () -> service.importUsers(principal, body)));
    }

    @GetMapping("/teachers")
    public ApiResponse<Map<String, Object>> teachers(@AuthenticationPrincipal AuthPrincipal principal) {
        return ApiResponse.ok(service.teachers(principal));
    }

    @PostMapping("/teachers/create")
    public ApiResponse<Map<String, Object>> createTeacher(@AuthenticationPrincipal AuthPrincipal principal,
                                                           @RequestHeader(name = "Idem-Key", required = false) String idemKey,
                                                           @RequestHeader(name = "Idempotency-Key", required = false) String idempotencyKey,
                                                           @RequestBody Map<String, Object> body) {
        return ApiResponse.ok(run(principal, "bff:admin:teachers:create", firstKey(idemKey, idempotencyKey), body,
                () -> service.createTeacher(principal, body)));
    }

    @PostMapping("/teachers/export")
    public ApiResponse<Map<String, Object>> exportTeachers(@AuthenticationPrincipal AuthPrincipal principal,
                                                            @RequestHeader(name = "Idem-Key", required = false) String idemKey,
                                                            @RequestHeader(name = "Idempotency-Key", required = false) String idempotencyKey,
                                                            @RequestBody(required = false) Map<String, Object> body) {
        Map<String, Object> request = body == null ? Map.of() : body;
        return ApiResponse.ok(run(principal, "bff:admin:teachers:export", firstKey(idemKey, idempotencyKey),
                request, () -> service.exportTeachers(principal, request)));
    }

    @GetMapping("/classes")
    public ApiResponse<Map<String, Object>> classes(@AuthenticationPrincipal AuthPrincipal principal) {
        return ApiResponse.ok(service.classes(principal));
    }

    @PostMapping("/classes/create")
    public ApiResponse<Map<String, Object>> createClass(@AuthenticationPrincipal AuthPrincipal principal,
                                                         @RequestHeader(name = "Idem-Key", required = false) String idemKey,
                                                         @RequestHeader(name = "Idempotency-Key", required = false) String idempotencyKey,
                                                         @RequestBody Map<String, Object> body) {
        return ApiResponse.ok(run(principal, "bff:admin:classes:create", firstKey(idemKey, idempotencyKey), body,
                () -> service.createClass(principal, body)));
    }

    @PostMapping("/classes/update")
    public ApiResponse<Map<String, Object>> updateClass(@AuthenticationPrincipal AuthPrincipal principal,
                                                         @RequestHeader(name = "Idem-Key", required = false) String idemKey,
                                                         @RequestHeader(name = "Idempotency-Key", required = false) String idempotencyKey,
                                                         @RequestBody Map<String, Object> body) {
        return ApiResponse.ok(run(principal, "bff:admin:classes:update", firstKey(idemKey, idempotencyKey), body,
                () -> service.updateClass(principal, body)));
    }

    @GetMapping("/courses")
    public ApiResponse<Map<String, Object>> courses(@AuthenticationPrincipal AuthPrincipal principal) {
        return ApiResponse.ok(service.courses(principal));
    }

    @GetMapping("/course-detail")
    public ApiResponse<Map<String, Object>> courseDetail(@AuthenticationPrincipal AuthPrincipal principal,
                                                          @RequestParam(required = false) String id) {
        return ApiResponse.ok(service.courseDetail(principal, id));
    }

    @PostMapping("/courses/create")
    public ApiResponse<Map<String, Object>> createCourse(@AuthenticationPrincipal AuthPrincipal principal,
                                                          @RequestHeader(name = "Idem-Key", required = false) String idemKey,
                                                          @RequestHeader(name = "Idempotency-Key", required = false) String idempotencyKey,
                                                          @RequestBody Map<String, Object> body) {
        return ApiResponse.ok(run(principal, "bff:admin:courses:create", firstKey(idemKey, idempotencyKey), body,
                () -> service.createCourse(principal, body)));
    }

    @PostMapping("/courses/update")
    public ApiResponse<Map<String, Object>> updateCourse(@AuthenticationPrincipal AuthPrincipal principal,
                                                          @RequestHeader(name = "Idem-Key", required = false) String idemKey,
                                                          @RequestHeader(name = "Idempotency-Key", required = false) String idempotencyKey,
                                                          @RequestBody Map<String, Object> body) {
        return ApiResponse.ok(run(principal, "bff:admin:courses:update", firstKey(idemKey, idempotencyKey), body,
                () -> service.updateCourse(principal, body)));
    }

    @PostMapping("/courses/status")
    public ApiResponse<Map<String, Object>> setCourseStatus(@AuthenticationPrincipal AuthPrincipal principal,
                                                             @RequestHeader(name = "Idem-Key", required = false) String idemKey,
                                                             @RequestHeader(name = "Idempotency-Key", required = false) String idempotencyKey,
                                                             @RequestBody Map<String, Object> body) {
        return ApiResponse.ok(run(principal, "bff:admin:courses:status", firstKey(idemKey, idempotencyKey), body,
                () -> service.setCourseStatus(principal, body)));
    }

    @PostMapping("/courses/review")
    public ApiResponse<Map<String, Object>> reviewCourse(@AuthenticationPrincipal AuthPrincipal principal,
                                                          @RequestHeader(name = "Idem-Key", required = false) String idemKey,
                                                          @RequestHeader(name = "Idempotency-Key", required = false) String idempotencyKey,
                                                          @RequestBody Map<String, Object> body) {
        return ApiResponse.ok(run(principal, "bff:admin:courses:review", firstKey(idemKey, idempotencyKey), body,
                () -> service.reviewCourse(principal, body)));
    }

    @GetMapping("/review")
    public ApiResponse<Map<String, Object>> review(@AuthenticationPrincipal AuthPrincipal principal) {
        return ApiResponse.ok(service.review(principal));
    }

    @PostMapping("/review/decision")
    public ApiResponse<Map<String, Object>> decideReview(@AuthenticationPrincipal AuthPrincipal principal,
                                                          @RequestHeader(name = "Idem-Key", required = false) String idemKey,
                                                          @RequestHeader(name = "Idempotency-Key", required = false) String idempotencyKey,
                                                          @RequestBody Map<String, Object> body) {
        return ApiResponse.ok(run(principal, "bff:admin:review:decision", firstKey(idemKey, idempotencyKey), body,
                () -> service.decideReview(principal, body)));
    }

    @GetMapping("/finance")
    public ApiResponse<Map<String, Object>> finance(@AuthenticationPrincipal AuthPrincipal principal) {
        return ApiResponse.ok(service.finance(principal));
    }

    @PostMapping("/finance/export")
    public ApiResponse<Map<String, Object>> exportFinance(@AuthenticationPrincipal AuthPrincipal principal,
                                                           @RequestHeader(name = "Idem-Key", required = false) String idemKey,
                                                           @RequestHeader(name = "Idempotency-Key", required = false) String idempotencyKey,
                                                           @RequestBody(required = false) Map<String, Object> body) {
        Map<String, Object> request = body == null ? Map.of() : body;
        return ApiResponse.ok(run(principal, "bff:admin:finance:export", firstKey(idemKey, idempotencyKey),
                request, () -> service.exportFinance(principal, request)));
    }

    @PostMapping("/finance/refund")
    public ApiResponse<Map<String, Object>> refundFinance(@AuthenticationPrincipal AuthPrincipal principal,
                                                           @RequestHeader(name = "Idem-Key", required = false) String idemKey,
                                                           @RequestHeader(name = "Idempotency-Key", required = false) String idempotencyKey,
                                                           @RequestBody Map<String, Object> body) {
        return ApiResponse.ok(run(principal, "bff:admin:finance:refund", firstKey(idemKey, idempotencyKey), body,
                () -> service.refundFinance(principal, body)));
    }

    @GetMapping("/settings")
    public ApiResponse<Map<String, Object>> settings(@AuthenticationPrincipal AuthPrincipal principal) {
        return ApiResponse.ok(service.settings(principal));
    }

    @PostMapping("/settings/save")
    public ApiResponse<Map<String, Object>> saveSettings(@AuthenticationPrincipal AuthPrincipal principal,
                                                          @RequestHeader(name = "Idem-Key", required = false) String idemKey,
                                                          @RequestHeader(name = "Idempotency-Key", required = false) String idempotencyKey,
                                                          @RequestBody Map<String, Object> body) {
        return ApiResponse.ok(run(principal, "bff:admin:settings:save", firstKey(idemKey, idempotencyKey), body,
                () -> service.saveSettings(principal, body)));
    }

    @PostMapping("/settings/toggle")
    public ApiResponse<Map<String, Object>> toggleSetting(@AuthenticationPrincipal AuthPrincipal principal,
                                                           @RequestHeader(name = "Idem-Key", required = false) String idemKey,
                                                           @RequestHeader(name = "Idempotency-Key", required = false) String idempotencyKey,
                                                           @RequestBody Map<String, Object> body) {
        return ApiResponse.ok(run(principal, "bff:admin:settings:toggle", firstKey(idemKey, idempotencyKey), body,
                () -> service.toggleSetting(principal, body)));
    }

    @SuppressWarnings({"unchecked", "rawtypes"})
    private Map<String, Object> run(AuthPrincipal principal, String scope, String idemKey, Object request,
                                    Supplier<Map<String, Object>> action) {
        Class<Map<String, Object>> type = (Class) Map.class;
        Map<String, Object> cached = idempotencyService.execute(principal.accountId(), scope, idemKey, request,
                type, () -> protectPasswords(action.get()));
        return restorePasswords(cached);
    }

    private String firstKey(String idemKey, String idempotencyKey) {
        return idemKey != null && !idemKey.isBlank() ? idemKey : idempotencyKey;
    }

    /**
     * 新建账号时只向前端返回一次初始密码；幂等缓存中必须加密，避免 response_json 成为明文凭据仓库。
     */
    @SuppressWarnings("unchecked")
    private Map<String, Object> protectPasswords(Map<String, Object> source) {
        LinkedHashMap<String, Object> out = new LinkedHashMap<>();
        for (Map.Entry<String, Object> entry : source.entrySet()) {
            Object value = entry.getValue();
            if ("initialPassword".equals(entry.getKey()) && value instanceof String plain && !plain.isBlank()
                    && !plain.startsWith("enc:")) {
                out.put(entry.getKey(), "enc:" + keyCipher.encrypt(plain));
            } else if (value instanceof Map<?, ?> map) {
                out.put(entry.getKey(), protectPasswords((Map<String, Object>) map));
            } else if (value instanceof List<?> list) {
                out.put(entry.getKey(), protectList(list, true));
            } else {
                out.put(entry.getKey(), value);
            }
        }
        return out;
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> restorePasswords(Map<String, Object> source) {
        LinkedHashMap<String, Object> out = new LinkedHashMap<>();
        for (Map.Entry<String, Object> entry : source.entrySet()) {
            Object value = entry.getValue();
            if ("initialPassword".equals(entry.getKey()) && value instanceof String cipher && cipher.startsWith("enc:")) {
                out.put(entry.getKey(), keyCipher.decrypt(cipher.substring(4)));
            } else if (value instanceof Map<?, ?> map) {
                out.put(entry.getKey(), restorePasswords((Map<String, Object>) map));
            } else if (value instanceof List<?> list) {
                out.put(entry.getKey(), restoreList(list, false));
            } else {
                out.put(entry.getKey(), value);
            }
        }
        return out;
    }

    @SuppressWarnings("unchecked")
    private List<Object> protectList(List<?> source, boolean protect) {
        List<Object> out = new ArrayList<>();
        for (Object value : source) {
            if (value instanceof Map<?, ?> map) {
                out.add(protect ? protectPasswords((Map<String, Object>) map) : restorePasswords((Map<String, Object>) map));
            } else if (value instanceof List<?> nested) {
                out.add(protectList(nested, protect));
            } else {
                out.add(value);
            }
        }
        return out;
    }

    private List<Object> restoreList(List<?> source, boolean unused) {
        return protectList(source, false);
    }
}
