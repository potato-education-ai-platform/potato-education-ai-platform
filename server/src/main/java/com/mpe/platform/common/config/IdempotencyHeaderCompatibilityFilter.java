package com.mpe.platform.common.config;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletRequestWrapper;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.Collections;
import java.util.Enumeration;
import java.util.List;

/**
 * 2026-12-22 前端统一发送 Idempotency-Key；既有客户端和文档使用 Idem-Key。
 * 在进入控制器前把新头名兼容映射为既有头名，旧名称优先。
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE + 10)
public class IdempotencyHeaderCompatibilityFilter extends OncePerRequestFilter {
    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        String legacy = request.getHeader("Idem-Key");
        String modern = request.getHeader("Idempotency-Key");
        if ((legacy == null || legacy.isBlank()) && modern != null && !modern.isBlank()) {
            chain.doFilter(new HttpServletRequestWrapper(request) {
                @Override
                public String getHeader(String name) {
                    if ("Idem-Key".equalsIgnoreCase(name)) {
                        return modern;
                    }
                    return super.getHeader(name);
                }

                @Override
                public Enumeration<String> getHeaders(String name) {
                    if ("Idem-Key".equalsIgnoreCase(name)) {
                        return Collections.enumeration(List.of(modern));
                    }
                    return super.getHeaders(name);
                }
            }, response);
            return;
        }
        chain.doFilter(request, response);
    }
}
