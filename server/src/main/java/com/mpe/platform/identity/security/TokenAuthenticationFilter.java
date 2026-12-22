package com.mpe.platform.identity.security;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.mpe.platform.common.api.ApiResponse;
import com.mpe.platform.identity.application.AuthService;
import com.mpe.platform.identity.api.AuthController;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.List;
import java.util.Set;

@Component
public class TokenAuthenticationFilter extends OncePerRequestFilter {
    private static final Set<String> PASSWORD_CHANGE_ALLOWED_PATHS = Set.of(
            "/v1/auth/login", "/v1/auth/refresh", "/v1/auth/logout", "/v1/auth/me",
            "/v1/auth/account", "/v1/auth/first-password", "/v1/bff/me/context");
    private final AuthService authService;
    private final ObjectMapper objectMapper;

    public TokenAuthenticationFilter(AuthService authService, ObjectMapper objectMapper) {
        this.authService = authService;
        this.objectMapper = objectMapper;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        String header = request.getHeader(HttpHeaders.AUTHORIZATION);
        String token = null;
        if (header != null && header.startsWith("Bearer ")) {
            token = header.substring(7).trim();
        }
        boolean authenticated = authenticate(token);
        if (!authenticated && request.getCookies() != null) {
            for (Cookie cookie : request.getCookies()) {
                if (AuthController.ACCESS_COOKIE.equals(cookie.getName())) {
                    authenticate(cookie.getValue());
                    break;
                }
            }
        }
        var authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication != null && authentication.getPrincipal() instanceof AuthPrincipal principal
                && principal.mustChangePassword()
                && !PASSWORD_CHANGE_ALLOWED_PATHS.contains(request.getRequestURI())
                && !"OPTIONS".equalsIgnoreCase(request.getMethod())) {
            response.setStatus(HttpServletResponse.SC_FORBIDDEN);
            response.setCharacterEncoding("UTF-8");
            response.setContentType(MediaType.APPLICATION_JSON_VALUE);
            objectMapper.writeValue(response.getWriter(),
                    ApiResponse.error("MPE-02-002", "首次登录必须先修改初始密码"));
            return;
        }
        chain.doFilter(request, response);
    }

    private boolean authenticate(String token) {
        if (token == null || token.isBlank()) {
            return false;
        }
        var principalOpt = authService.authenticateAccessToken(token);
        principalOpt.ifPresent(principal -> {
            List<SimpleGrantedAuthority> authorities = principal.roles().stream()
                    .map(role -> new SimpleGrantedAuthority("ROLE_" + role))
                    .toList();
            UsernamePasswordAuthenticationToken authentication =
                    new UsernamePasswordAuthenticationToken(principal, null, authorities);
            SecurityContextHolder.getContext().setAuthentication(authentication);
        });
        return principalOpt.isPresent();
    }
}
