package com.mpe.platform.communication.api;

import com.mpe.platform.common.api.ApiResponse;
import com.mpe.platform.common.idempotency.IdempotencyService;
import com.mpe.platform.communication.api.dto.CommunicationDtos.CreateCommentRequest;
import com.mpe.platform.communication.api.dto.CommunicationDtos.LikeRequest;
import com.mpe.platform.communication.api.dto.CommunicationDtos.LikeStateView;
import com.mpe.platform.communication.application.CommunityService;
import com.mpe.platform.governance.api.dto.GovernanceDtos.ContentItemView;
import com.mpe.platform.governance.api.dto.GovernanceDtos.PublishedContentView;
import com.mpe.platform.identity.security.AuthPrincipal;
import jakarta.validation.Valid;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/v1/community")
public class CommunityController {
    private final CommunityService service;
    private final IdempotencyService idempotencyService;

    public CommunityController(CommunityService service, IdempotencyService idempotencyService) {
        this.service = service;
        this.idempotencyService = idempotencyService;
    }

    @GetMapping("/posts")
    public ApiResponse<List<PublishedContentView>> listPosts(
            @AuthenticationPrincipal AuthPrincipal principal,
            @RequestParam(required = false) Integer limit) {
        return ApiResponse.ok(service.listPosts(principal, limit));
    }

    @GetMapping("/posts/{postId}/comments")
    public ApiResponse<List<PublishedContentView>> listComments(
            @AuthenticationPrincipal AuthPrincipal principal,
            @PathVariable long postId,
            @RequestParam(required = false) Integer limit) {
        return ApiResponse.ok(service.listComments(principal, postId, limit));
    }

    @PostMapping("/posts/{postId}/comments")
    public ApiResponse<ContentItemView> createComment(
            @AuthenticationPrincipal AuthPrincipal principal,
            @PathVariable long postId,
            @RequestHeader(name = "Idem-Key", required = false) String idemKey,
            @Valid @RequestBody CreateCommentRequest request) {
        ContentItemView result = idempotencyService.execute(principal.accountId(),
                "community:comment:" + postId, idemKey, request, ContentItemView.class,
                () -> service.createComment(principal, postId, request));
        return ApiResponse.ok(result);
    }

    @PostMapping("/contents/{contentId}/likes")
    public ApiResponse<LikeStateView> setLike(
            @AuthenticationPrincipal AuthPrincipal principal,
            @PathVariable long contentId,
            @RequestHeader(name = "Idem-Key", required = false) String idemKey,
            @Valid @RequestBody LikeRequest request) {
        LikeStateView result = idempotencyService.execute(principal.accountId(),
                "community:like:" + contentId, idemKey, request, LikeStateView.class,
                () -> service.setLike(principal, contentId, request.liked()));
        return ApiResponse.ok(result);
    }
}
