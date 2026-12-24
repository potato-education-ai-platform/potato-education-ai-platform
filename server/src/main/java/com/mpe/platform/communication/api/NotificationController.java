package com.mpe.platform.communication.api;

import com.mpe.platform.common.api.ApiResponse;
import com.mpe.platform.common.idempotency.IdempotencyService;
import com.mpe.platform.communication.api.dto.CommunicationDtos.NotificationView;
import com.mpe.platform.communication.api.dto.CommunicationDtos.ReadAllResult;
import com.mpe.platform.communication.api.dto.CommunicationDtos.UnreadCountView;
import com.mpe.platform.communication.application.NotificationService;
import com.mpe.platform.identity.security.AuthPrincipal;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/v1/notifications")
public class NotificationController {
    private final NotificationService service;
    private final IdempotencyService idempotencyService;

    public NotificationController(NotificationService service, IdempotencyService idempotencyService) {
        this.service = service;
        this.idempotencyService = idempotencyService;
    }

    @GetMapping
    public ApiResponse<List<NotificationView>> list(
            @AuthenticationPrincipal AuthPrincipal principal,
            @RequestParam(defaultValue = "false") boolean unreadOnly,
            @RequestParam(required = false) Integer limit) {
        return ApiResponse.ok(service.list(principal, unreadOnly, limit));
    }

    @GetMapping("/unread-count")
    public ApiResponse<UnreadCountView> unreadCount(@AuthenticationPrincipal AuthPrincipal principal) {
        return ApiResponse.ok(service.unreadCount(principal));
    }

    @PostMapping("/{notificationId}/read")
    public ApiResponse<NotificationView> markRead(
            @AuthenticationPrincipal AuthPrincipal principal,
            @PathVariable long notificationId,
            @RequestHeader(name = "Idem-Key", required = false) String idemKey) {
        NotificationView result = idempotencyService.execute(principal.accountId(),
                "notification:read:" + notificationId, idemKey, Map.of("id", notificationId),
                NotificationView.class, () -> service.markRead(principal, notificationId));
        return ApiResponse.ok(result);
    }

    @PostMapping("/read-all")
    public ApiResponse<ReadAllResult> markAllRead(
            @AuthenticationPrincipal AuthPrincipal principal,
            @RequestHeader(name = "Idem-Key", required = false) String idemKey) {
        Map<String, Object> request = Map.of("action", "READ_ALL");
        ReadAllResult result = idempotencyService.execute(principal.accountId(), "notification:read-all",
                idemKey, request, ReadAllResult.class, () -> new ReadAllResult(service.markAllRead(principal)));
        return ApiResponse.ok(result);
    }
}

