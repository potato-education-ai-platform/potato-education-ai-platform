package com.mpe.platform.identity.security;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.mpe.platform.common.config.SecurityProperties;
import com.mpe.platform.identity.api.AuthController;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;
import org.slf4j.MDC;

import java.io.IOException;
import java.net.URI;
import java.util.List;
import java.util.Locale;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * Cookie 自动认证下，对浏览器发起的非安全方法做 Origin 校验。
 * Bearer 调用不在浏览器环境中携带环境 Cookie，仍由既有令牌边界保护。
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE + 20)
public class CookieOriginGuardFilter extends OncePerRequestFilter {
    private final Set<String> allowedOrigins;
    private final ObjectMapper objectMapper;

    public CookieOriginGuardFilter(SecurityProperties properties, ObjectMapper objectMapper) {
        this.allowedOrigins = properties.corsAllowedOrigins() == null ? Set.of()
                : properties.corsAllowedOrigins().stream().map(this::canonicalOrigin)
                .filter(value -> !value.isBlank()).collect(Collectors.toUnmodifiableSet());
        this.objectMapper = objectMapper;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        String method = request.getMethod() == null ? "" : request.getMethod().toUpperCase(Locale.ROOT);
        boolean unsafe = List.of("POST", "PUT", "PATCH", "DELETE").contains(method);
        String authorization = request.getHeader(HttpHeaders.AUTHORIZATION);
        boolean bearer = authorization != null && authorization.startsWith("Bearer ");
        if (unsafe && !bearer && hasAccessCookie(request)) {
            String origin = request.getHeader(HttpHeaders.ORIGIN);
            if (origin != null && !origin.isBlank() && !isAllowed(origin, request)) {
                response.setStatus(HttpServletResponse.SC_FORBIDDEN);
                response.setContentType(MediaType.APPLICATION_JSON_VALUE);
                response.setCharacterEncoding("UTF-8");
                String traceId = MDC.get("traceId");
                if (traceId == null) {
                    traceId = request.getHeader("X-Trace-Id") == null ? "" : request.getHeader("X-Trace-Id");
                }
                Map<String, Object> body = new LinkedHashMap<>();
                body.put("code", "MPE-02-002");
                body.put("message", "跨站请求来源校验失败");
                body.put("traceId", traceId);
                body.put("data", null);
                response.getWriter().write(objectMapper.writeValueAsString(body));
                return;
            }
        }
        chain.doFilter(request, response);
    }

    private boolean hasAccessCookie(HttpServletRequest request) {
        if (request.getCookies() == null) {
            return false;
        }
        for (Cookie cookie : request.getCookies()) {
            if (AuthController.ACCESS_COOKIE.equals(cookie.getName())) {
                return true;
            }
        }
        return false;
    }

    private boolean isAllowed(String origin, HttpServletRequest request) {
        String canonical;
        try {
            canonical = canonicalOrigin(origin);
        } catch (IllegalArgumentException exception) {
            return false;
        }
        if (allowedOrigins.contains(canonical)) {
            return true;
        }
        try {
            String own = canonicalOrigin(request.getScheme() + "://" + request.getServerName()
                    + (request.getServerPort() > 0 ? ":" + request.getServerPort() : ""));
            return canonical.equals(own);
        } catch (IllegalArgumentException exception) {
            return false;
        }
    }

    private String canonicalOrigin(String raw) {
        if (raw == null || raw.isBlank()) {
            return "";
        }
        URI uri = URI.create(raw.trim());
        String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(Locale.ROOT);
        String host = uri.getHost();
        if (host == null || !(scheme.equals("http") || scheme.equals("https"))) {
            throw new IllegalArgumentException("invalid origin");
        }
        int port = uri.getPort();
        int defaultPort = scheme.equals("https") ? 443 : 80;
        return scheme + "://" + host.toLowerCase(Locale.ROOT) + (port > 0 && port != defaultPort ? ":" + port : "");
    }
}
