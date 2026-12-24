package com.mpe.platform.governance.application;

import com.mpe.platform.common.error.BusinessException;
import com.mpe.platform.common.error.ErrorCode;
import com.mpe.platform.communication.application.NotificationService;
import com.mpe.platform.compliance.application.AuditService;
import com.mpe.platform.governance.api.dto.GovernanceDtos.AdminOverviewView;
import com.mpe.platform.governance.api.dto.GovernanceDtos.AuditLogView;
import com.mpe.platform.governance.api.dto.GovernanceDtos.ContentItemView;
import com.mpe.platform.governance.api.dto.GovernanceDtos.PublishedContentView;
import com.mpe.platform.governance.api.dto.GovernanceDtos.ReviewDecisionRequest;
import com.mpe.platform.governance.api.dto.GovernanceDtos.ReviewTaskView;
import com.mpe.platform.governance.api.dto.GovernanceDtos.SubmitContentRequest;
import com.mpe.platform.governance.domain.GovernanceModels.ContentItem;
import com.mpe.platform.governance.domain.GovernanceModels.ReviewTask;
import com.mpe.platform.governance.infrastructure.GovernanceRepository;
import com.mpe.platform.identity.application.OrganizationAccessService;
import com.mpe.platform.identity.security.AuthPrincipal;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

@Service
public class GovernanceService {
    private static final Set<String> CONTENT_TYPES = Set.of("POST", "COMMENT");
    private static final Set<String> TASK_STATUSES = Set.of("PENDING", "APPROVED", "REJECTED");

    private final GovernanceRepository repository;
    private final OrganizationAccessService access;
    private final AuditService auditService;
    private final NotificationService notificationService;
    private final Clock clock;

    public GovernanceService(GovernanceRepository repository, OrganizationAccessService access,
                             AuditService auditService, NotificationService notificationService, Clock clock) {
        this.repository = repository;
        this.access = access;
        this.auditService = auditService;
        this.notificationService = notificationService;
        this.clock = clock;
    }

    @Transactional
    public ContentItemView submitContent(AuthPrincipal principal, SubmitContentRequest request) {
        if (principal.schoolId() == null) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "当前账号未关联学校，不能提交校内内容");
        }
        String contentType = normalizeUpper(request.contentType());
        if (!CONTENT_TYPES.contains(contentType)) {
            throw new BusinessException(ErrorCode.VALIDATION, "内容类型不合法");
        }
        Instant now = Instant.now(clock);
        String title = trimToNull(request.title());
        String body = request.body().trim();
        Long parentContentId = request.parentContentId();
        if ("POST".equals(contentType) && parentContentId != null) {
            throw new BusinessException(ErrorCode.VALIDATION, "POST 不能指定父内容");
        }
        if ("COMMENT".equals(contentType)) {
            if (parentContentId == null) {
                throw new BusinessException(ErrorCode.VALIDATION, "评论必须关联一个已发布的帖子");
            }
            if (body.length() > 2000) {
                throw new BusinessException(ErrorCode.VALIDATION, "评论正文不能超过 2000 字符");
            }
            repository.findContent(parentContentId)
                    .filter(parent -> parent.schoolId() == principal.schoolId()
                            && "POST".equals(parent.contentType()) && "PUBLISHED".equals(parent.status()))
                    .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "只能评论本校已发布内容"));
        }
        long contentId = repository.insertContent(principal.schoolId(), principal.accountId(),
                contentType, title, body, parentContentId, "PENDING_REVIEW", now);
        long taskId = repository.insertTask(contentId, principal.schoolId(), now);
        auditService.record(principal.schoolId(), principal.accountId(), "CONTENT_SUBMITTED", "CONTENT",
                String.valueOf(contentId), Map.of("contentType", contentType, "taskId", taskId));
        ContentItem item = repository.findContent(contentId).orElseThrow();
        return toContentItemView(item, taskId);
    }

    @Transactional(readOnly = true)
    public ContentItemView getContentItem(AuthPrincipal principal, long contentId) {
        ContentItem item = repository.findContent(contentId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "内容不存在"));
        boolean author = item.authorAccountId() == principal.accountId();
        boolean adminSameSchool = principal.hasRole("ADMIN") && principal.schoolId() != null
                && item.schoolId() == principal.schoolId();
        if (!author && !adminSameSchool) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "只能查看自己的内容或本校审核内容");
        }
        Long taskId = repository.findTaskByContent(contentId).map(ReviewTask::id).orElse(null);
        return toContentItemView(item, taskId);
    }

    @Transactional(readOnly = true)
    public List<ReviewTaskView> listReviewTasks(AuthPrincipal principal, String status, Integer limit) {
        access.requireAdmin(principal);
        String normalizedStatus = null;
        if (status != null && !status.isBlank()) {
            normalizedStatus = normalizeUpper(status);
            if (!TASK_STATUSES.contains(normalizedStatus)) {
                throw new BusinessException(ErrorCode.VALIDATION, "审核任务状态不合法");
            }
        }
        int boundedLimit = normalizeLimit(limit, 100);
        return repository.listTasks(principal.schoolId(), normalizedStatus, boundedLimit).stream()
                .map(this::toTaskView).toList();
    }

    @Transactional
    public ReviewTaskView decideTask(AuthPrincipal principal, long taskId, ReviewDecisionRequest request) {
        access.requireAdmin(principal);
        ReviewTask task = repository.findTask(taskId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "审核任务不存在"));
        if (task.schoolId() != principal.schoolId()) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "只能审核本校内容");
        }
        if (!"PENDING".equals(task.status())) {
            throw new BusinessException(ErrorCode.CONFLICT, "审核任务已处理");
        }
        String decision = normalizeUpper(request.decision());
        boolean approve = "APPROVE".equals(decision);
        String taskStatus = approve ? "APPROVED" : "REJECTED";
        String contentStatus = approve ? "PUBLISHED" : "REJECTED";
        Instant now = Instant.now(clock);
        String comment = trimToNull(request.comment());
        if (repository.decideTask(taskId, principal.schoolId(), taskStatus, principal.accountId(), comment, now) != 1) {
            throw new BusinessException(ErrorCode.CONFLICT, "审核任务状态已变化，请刷新后重试");
        }
        if (repository.updateContentStatus(task.contentItemId(), principal.schoolId(), contentStatus, now) != 1) {
            throw new BusinessException(ErrorCode.CONFLICT, "内容状态已变化，无法完成审核");
        }
        auditService.record(principal.schoolId(), principal.accountId(),
                approve ? "CONTENT_APPROVED" : "CONTENT_REJECTED", "CONTENT",
                String.valueOf(task.contentItemId()), Map.of("taskId", taskId, "decision", decision));
        ContentItem content = repository.findContent(task.contentItemId()).orElseThrow();
        String subject = content.title() == null || content.title().isBlank()
                ? "内容 #" + content.id() : content.title();
        String notificationBody = approve ? "你提交的「" + subject + "」已通过审核并发布。"
                : "你提交的「" + subject + "」未通过审核" + (comment == null ? "。" : "：" + comment);
        notificationService.notify(principal.schoolId(), content.authorAccountId(),
                approve ? "CONTENT_APPROVED" : "CONTENT_REJECTED",
                approve ? "内容审核通过" : "内容审核未通过",
                limitText(notificationBody, 1000), "CONTENT", String.valueOf(content.id()));
        return toTaskView(repository.findTask(taskId).orElseThrow());
    }

    @Transactional(readOnly = true)
    public List<PublishedContentView> listPublished(AuthPrincipal principal, String contentType, Integer limit) {
        if (principal.schoolId() == null) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "当前账号未关联学校");
        }
        String normalizedType = trimToNull(contentType);
        if (normalizedType != null) {
            normalizedType = normalizeUpper(normalizedType);
            if (!CONTENT_TYPES.contains(normalizedType)) {
                throw new BusinessException(ErrorCode.VALIDATION, "内容类型不合法");
            }
        }
        int boundedLimit = normalizeLimit(limit, 20);
        return repository.listPublished(principal.schoolId(), normalizedType, principal.accountId(), boundedLimit)
                .stream().map(row -> new PublishedContentView(row.id(), row.parentContentId(), row.contentType(),
                        row.title(), row.body(), row.authorName(), row.publishedAt(), row.likeCount(),
                        row.commentCount(), row.likedByMe()))
                .toList();
    }

    @Transactional(readOnly = true)
    public AdminOverviewView adminOverview(AuthPrincipal principal) {
        access.requireAdmin(principal);
        long schoolId = principal.schoolId();
        return new AdminOverviewView(repository.countAccounts(schoolId), repository.countTeachers(schoolId),
                repository.countStudents(schoolId), repository.countClasses(schoolId),
                repository.countCourses(schoolId), repository.countCoursesByStatus(schoolId, "PUBLISHED"),
                repository.countCoursesByStatus(schoolId, "PENDING_REVIEW"),
                repository.countContentsByStatus(schoolId, "PENDING_REVIEW"),
                repository.countContentsByStatus(schoolId, "PUBLISHED"));
    }

    @Transactional(readOnly = true)
    public List<AuditLogView> auditLogs(AuthPrincipal principal, String action, Integer limit) {
        access.requireAdmin(principal);
        String normalizedAction = trimToNull(action);
        if (normalizedAction != null) {
            normalizedAction = normalizeUpper(normalizedAction);
        }
        int boundedLimit = normalizeLimit(limit, 50);
        return repository.listAudit(principal.schoolId(), normalizedAction, boundedLimit).stream()
                .map(row -> new AuditLogView(row.id(), row.actorAccountId(), row.action(), row.resourceType(),
                        row.resourceId(), row.traceId(), row.detailJson(), row.occurredAt()))
                .toList();
    }

    private ContentItemView toContentItemView(ContentItem item, Long taskId) {
        return new ContentItemView(item.id(), item.schoolId(), item.authorAccountId(),
                repository.displayName(item.authorAccountId()), item.contentType(), item.title(),
                item.body(), item.parentContentId(), item.status(), taskId, item.createdAt(), item.updatedAt(),
                item.publishedAt(), item.version());
    }

    private ReviewTaskView toTaskView(ReviewTask task) {
        ContentItem item = repository.findContent(task.contentItemId()).orElseThrow();
        return new ReviewTaskView(task.id(), task.contentItemId(), item.contentType(), item.title(),
                item.body(), item.parentContentId(), item.authorAccountId(),
                repository.displayName(item.authorAccountId()),
                task.status(), task.submittedAt(), task.reviewerAccountId(),
                task.reviewerAccountId() == null ? null : repository.displayName(task.reviewerAccountId()),
                task.decisionComment(), task.reviewedAt(), task.version());
    }

    private int normalizeLimit(Integer limit, int defaultLimit) {
        if (limit == null) {
            return defaultLimit;
        }
        return Math.max(1, Math.min(200, limit));
    }

    private String limitText(String value, int maxLength) {
        return value.length() <= maxLength ? value : value.substring(0, maxLength);
    }

    private String normalizeUpper(String value) {
        return value.trim().toUpperCase(Locale.ROOT);
    }

    private String trimToNull(String value) {
        if (value == null) {
            return null;
        }
        String trimmed = value.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }
}
