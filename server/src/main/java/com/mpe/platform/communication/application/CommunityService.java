package com.mpe.platform.communication.application;

import com.mpe.platform.common.error.BusinessException;
import com.mpe.platform.common.error.ErrorCode;
import com.mpe.platform.communication.api.dto.CommunicationDtos.CreateCommentRequest;
import com.mpe.platform.communication.api.dto.CommunicationDtos.LikeStateView;
import com.mpe.platform.governance.api.dto.GovernanceDtos.ContentItemView;
import com.mpe.platform.governance.api.dto.GovernanceDtos.PublishedContentView;
import com.mpe.platform.governance.api.dto.GovernanceDtos.SubmitContentRequest;
import com.mpe.platform.governance.application.GovernanceService;
import com.mpe.platform.governance.domain.GovernanceModels.ContentItem;
import com.mpe.platform.governance.domain.GovernanceModels.PublishedContentRow;
import com.mpe.platform.governance.infrastructure.GovernanceRepository;
import com.mpe.platform.identity.security.AuthPrincipal;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Instant;
import java.util.List;

@Service
public class CommunityService {
    private final GovernanceRepository governanceRepository;
    private final GovernanceService governanceService;
    private final Clock clock;

    public CommunityService(GovernanceRepository governanceRepository, GovernanceService governanceService,
                            Clock clock) {
        this.governanceRepository = governanceRepository;
        this.governanceService = governanceService;
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    public List<PublishedContentView> listPosts(AuthPrincipal principal, Integer limit) {
        requireSchool(principal);
        return governanceRepository.listPublished(principal.schoolId(), "POST", principal.accountId(),
                normalizeLimit(limit, 20)).stream().map(this::toView).toList();
    }

    @Transactional(readOnly = true)
    public List<PublishedContentView> listComments(AuthPrincipal principal, long postId, Integer limit) {
        requireSchool(principal);
        requirePublishedPost(principal, postId);
        return governanceRepository.listPublishedChildren(principal.schoolId(), postId, principal.accountId(),
                normalizeLimit(limit, 50)).stream().map(this::toView).toList();
    }

    @Transactional
    public ContentItemView createComment(AuthPrincipal principal, long postId, CreateCommentRequest request) {
        requireSchool(principal);
        requirePublishedPost(principal, postId);
        String body = request.body() == null ? "" : request.body().trim();
        if (body.isEmpty() || body.length() > 2000) {
            throw new BusinessException(ErrorCode.VALIDATION, "评论正文须为 1–2000 字符");
        }
        return governanceService.submitContent(principal,
                new SubmitContentRequest("COMMENT", null, body, postId));
    }

    @Transactional
    public LikeStateView setLike(AuthPrincipal principal, long contentId, boolean liked) {
        requireSchool(principal);
        ContentItem content = governanceRepository.findContent(contentId)
                .filter(item -> item.schoolId() == principal.schoolId() && "PUBLISHED".equals(item.status()))
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "内容不存在或尚未发布"));
        if (liked) {
            governanceRepository.insertLike(contentId, principal.accountId(), Instant.now(clock));
        } else {
            governanceRepository.deleteLike(contentId, principal.accountId());
        }
        return new LikeStateView(contentId, liked, governanceRepository.countLikes(contentId));
    }

    private void requireSchool(AuthPrincipal principal) {
        if (principal.schoolId() == null) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "当前账号未关联学校");
        }
    }

    private ContentItem requirePublishedPost(AuthPrincipal principal, long postId) {
        return governanceRepository.findContent(postId)
                .filter(item -> item.schoolId() == principal.schoolId()
                        && "POST".equals(item.contentType()) && "PUBLISHED".equals(item.status()))
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "帖子不存在或尚未发布"));
    }

    private PublishedContentView toView(PublishedContentRow row) {
        return new PublishedContentView(row.id(), row.parentContentId(), row.contentType(), row.title(),
                row.body(), row.authorName(), row.publishedAt(), row.likeCount(), row.commentCount(),
                row.likedByMe());
    }

    private int normalizeLimit(Integer limit, int defaultLimit) {
        return limit == null ? defaultLimit : Math.max(1, Math.min(100, limit));
    }
}
