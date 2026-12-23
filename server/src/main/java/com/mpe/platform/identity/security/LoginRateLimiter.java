package com.mpe.platform.identity.security;

import com.mpe.platform.common.config.LoginRateLimitProperties;
import org.springframework.stereotype.Component;

import java.time.Clock;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicLong;

/**
 * 认证入口的按来源固定窗口限速。只统计 /v1/auth/login 的 HTTP 尝试，
 * 不替代账号 5 次失败锁定，也不信任可伪造的 X-Forwarded-For。
 */
@Component
public class LoginRateLimiter {
    private static final int CLEANUP_THRESHOLD = 4096;
    private final int maxAttempts;
    private final long windowSeconds;
    private final long windowMillis;
    private final Clock clock;
    private final ConcurrentHashMap<String, AttemptWindow> windows = new ConcurrentHashMap<>();
    private final AtomicLong lastCleanupMillis = new AtomicLong(0L);

    public LoginRateLimiter(LoginRateLimitProperties properties, Clock clock) {
        this.maxAttempts = properties.maxAttemptsPerWindow();
        this.windowSeconds = properties.windowSeconds();
        this.windowMillis = windowSeconds * 1000L;
        this.clock = clock;
    }

    /**
     * @return 0 表示本次尝试允许并已计入窗口；正数表示拒绝，数值为建议重试的秒数（至少 1）。
     */
    public long secondsUntilRetry(String source) {
        String key = source == null || source.isBlank() ? "unknown" : source;
        long now = clock.millis();
        long[] retryAfter = {0L};
        windows.compute(key, (ignored, existing) -> {
            if (existing == null || now - existing.windowStartMillis() >= windowMillis) {
                return new AttemptWindow(now, 1);
            }
            if (existing.attempts() >= maxAttempts) {
                long retrySeconds = Math.max(1L,
                        (existing.windowStartMillis() + windowMillis - now + 999L) / 1000L);
                retryAfter[0] = Math.min(windowSeconds, retrySeconds);
                return existing;
            }
            return new AttemptWindow(existing.windowStartMillis(), existing.attempts() + 1);
        });
        long previousCleanup = lastCleanupMillis.get();
        if (windows.size() > CLEANUP_THRESHOLD && now - previousCleanup >= windowMillis
                && lastCleanupMillis.compareAndSet(previousCleanup, now)) {
            windows.entrySet().removeIf(entry -> now - entry.getValue().windowStartMillis() >= windowMillis);
        }
        return retryAfter[0];
    }

    /** 供自动化测试隔离用例；运行中不对外暴露清空入口。 */
    public void clear() {
        windows.clear();
    }

    private record AttemptWindow(long windowStartMillis, int attempts) {
    }
}
