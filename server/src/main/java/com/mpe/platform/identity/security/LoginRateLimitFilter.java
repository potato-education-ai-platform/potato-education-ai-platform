package com.mpe.platform.identity.security;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.mpe.platform.common.api.ApiResponse;
import com.mpe.platform.common.error.ErrorCode;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.web.util.UrlPathHelper;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;

/**
 * 对登录入口按连接来源限速，返回 429 与 Retry-After，不暴露账号是否锁定。
 * 仅使用容器提供的 remoteAddr，避免 X-Forwarded-For 伪造绕过（部署反向代理时应由代理限速）。
 */
public class LoginRateLimitFilter extends OncePerRequestFilter {
    private static final String LOGIN_PATH = "/v1/auth/login";
    private static final UrlPathHelper PATH_HELPER = new UrlPathHelper();
    private final LoginRateLimiter limiter;
    private final ObjectMapper objectMapper;

    public LoginRateLimitFilter(LoginRateLimiter limiter, ObjectMapper objectMapper) {
        this.limiter = limiter;
        this.objectMapper = objectMapper;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        // 与 Spring MVC 一致地使用解码后的应用内路径，防止 %6c 等编码形式绕过。
        String path = PATH_HELPER.getPathWithinApplication(request);
        if ("POST".equalsIgnoreCase(request.getMethod()) && LOGIN_PATH.equals(path)) {
            long retryAfter = limiter.secondsUntilRetry(request.getRemoteAddr());
            if (retryAfter > 0) {
                response.setStatus(ErrorCode.TOO_MANY_REQUESTS.status().value());
                response.setHeader(HttpHeaders.RETRY_AFTER, Long.toString(retryAfter));
                response.setHeader(HttpHeaders.CACHE_CONTROL, "no-store");
                response.setCharacterEncoding("UTF-8");
                response.setContentType(MediaType.APPLICATION_JSON_VALUE);
                objectMapper.writeValue(response.getWriter(), ApiResponse.error(
                        ErrorCode.TOO_MANY_REQUESTS.code(), "登录尝试过于频繁，请在 " + retryAfter + " 秒后重试"));
                return;
            }
        }
        chain.doFilter(request, response);
    }
}
