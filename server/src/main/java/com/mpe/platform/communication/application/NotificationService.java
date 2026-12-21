package com.mpe.platform.communication.application;

import com.mpe.platform.common.error.BusinessException;
import com.mpe.platform.common.error.ErrorCode;
import com.mpe.platform.communication.api.dto.CommunicationDtos.NotificationView;
import com.mpe.platform.communication.api.dto.CommunicationDtos.UnreadCountView;
import com.mpe.platform.communication.domain.CommunicationModels.Notification;
import com.mpe.platform.communication.infrastructure.NotificationRepository;
import com.mpe.platform.identity.security.AuthPrincipal;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Instant;
import java.util.List;

@Service
public class NotificationService {
    private final NotificationRepository repository;
    private final Clock clock;

    public NotificationService(NotificationRepository repository, Clock clock) {
        this.repository = repository;
        this.clock = clock;
    }

    @Transactional
    public void notify(long schoolId, long recipientAccountId, String type, String title, String body,
                       String resourceType, String resourceId) {
        Instant now = Instant.now(clock);
        repository.insert(schoolId, recipientAccountId, type, limitText(title, 160), limitText(body, 1000),
                resourceType, resourceId, now);
    }

    @Transactional(readOnly = true)
    public List<NotificationView> list(AuthPrincipal principal, boolean unreadOnly, Integer limit) {
        int boundedLimit = normalizeLimit(limit, 50);
        return repository.list(principal.accountId(), unreadOnly, boundedLimit).stream()
                .map(this::toView).toList();
    }

    @Transactional(readOnly = true)
    public UnreadCountView unreadCount(AuthPrincipal principal) {
        return new UnreadCountView(repository.countUnread(principal.accountId()));
    }

    @Transactional
    public NotificationView markRead(AuthPrincipal principal, long notificationId) {
        if (repository.findForRecipient(notificationId, principal.accountId()).isEmpty()) {
            throw new BusinessException(ErrorCode.NOT_FOUND, "通知不存在");
        }
        repository.markRead(notificationId, principal.accountId(), Instant.now(clock));
        return repository.findForRecipient(notificationId, principal.accountId())
                .map(this::toView).orElseThrow();
    }

    @Transactional
    public int markAllRead(AuthPrincipal principal) {
        return repository.markAllRead(principal.accountId(), Instant.now(clock));
    }

    private NotificationView toView(Notification notification) {
        return new NotificationView(notification.id(), notification.type(), notification.title(),
                notification.body(), notification.resourceType(), notification.resourceId(),
                notification.readAt(), notification.createdAt());
    }

    private int normalizeLimit(Integer limit, int defaultLimit) {
        return limit == null ? defaultLimit : Math.max(1, Math.min(100, limit));
    }

    private String limitText(String value, int maxLength) {
        if (value == null) {
            return "";
        }
        return value.length() <= maxLength ? value : value.substring(0, maxLength);
    }
}

