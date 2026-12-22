package com.mpe.platform.identity.security;

import com.mpe.platform.identity.application.AuthService;
import com.mpe.platform.identity.api.AuthController;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.HttpHeaders;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.List;

@Component
public class TokenAuthenticationFilter extends OncePerRequestFilter {
    private final AuthService authService;

    public TokenAuthenticationFilter(AuthService authService) {
        this.authService = authService;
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
