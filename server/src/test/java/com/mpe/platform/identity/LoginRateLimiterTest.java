package com.mpe.platform.identity;

import com.mpe.platform.common.config.LoginRateLimitProperties;
import com.mpe.platform.identity.security.LoginRateLimiter;
import org.junit.jupiter.api.Test;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;

import static org.assertj.core.api.Assertions.assertThat;

class LoginRateLimiterTest {
    @Test
    void windowExpiresAndOtherSourcesHaveIndependentBuckets() {
        MutableClock clock = new MutableClock();
        LoginRateLimiter limiter = new LoginRateLimiter(new LoginRateLimitProperties(2, 60), clock);

        assertThat(limiter.secondsUntilRetry("127.0.0.1")).isZero();
        assertThat(limiter.secondsUntilRetry("127.0.0.1")).isZero();
        assertThat(limiter.secondsUntilRetry("127.0.0.1")).isBetween(1L, 60L);
        assertThat(limiter.secondsUntilRetry("127.0.0.2")).isZero();

        clock.advanceSeconds(59);
        assertThat(limiter.secondsUntilRetry("127.0.0.1")).isEqualTo(1);
        clock.advanceSeconds(1);
        assertThat(limiter.secondsUntilRetry("127.0.0.1")).isZero();
    }

    @Test
    void concurrentAttemptsCannotExceedTheWindowLimit() throws Exception {
        LoginRateLimiter limiter = new LoginRateLimiter(
                new LoginRateLimitProperties(5, 60), new MutableClock());
        int workers = 24;
        ExecutorService pool = Executors.newFixedThreadPool(workers);
        CountDownLatch ready = new CountDownLatch(workers);
        CountDownLatch start = new CountDownLatch(1);
        AtomicInteger allowed = new AtomicInteger();
        try {
            for (int i = 0; i < workers; i++) {
                pool.submit(() -> {
                    ready.countDown();
                    start.await(5, TimeUnit.SECONDS);
                    if (limiter.secondsUntilRetry("127.0.0.1") == 0) {
                        allowed.incrementAndGet();
                    }
                    return null;
                });
            }
            assertThat(ready.await(5, TimeUnit.SECONDS)).isTrue();
            start.countDown();
            pool.shutdown();
            assertThat(pool.awaitTermination(10, TimeUnit.SECONDS)).isTrue();
        } finally {
            pool.shutdownNow();
        }
        assertThat(allowed.get()).isEqualTo(5);
    }

    @Test
    void nonPositiveConfigurationFallsBackToDefaultsAndBackwardClockClampsRetryAfter() {
        LoginRateLimitProperties defaults = new LoginRateLimitProperties(0, 0);
        assertThat(defaults.maxAttemptsPerWindow()).isEqualTo(20);
        assertThat(defaults.windowSeconds()).isEqualTo(60);

        MutableClock clock = new MutableClock();
        LoginRateLimiter limiter = new LoginRateLimiter(new LoginRateLimitProperties(1, 60), clock);
        assertThat(limiter.secondsUntilRetry("127.0.0.1")).isZero();
        clock.moveTo(Instant.parse("2026-12-22T23:00:00Z"));
        assertThat(limiter.secondsUntilRetry("127.0.0.1")).isEqualTo(60);
    }

    private static final class MutableClock extends Clock {
        private Instant instant = Instant.parse("2026-12-23T00:00:00Z");

        @Override
        public ZoneId getZone() {
            return ZoneOffset.UTC;
        }

        @Override
        public Clock withZone(ZoneId zone) {
            return this;
        }

        @Override
        public Instant instant() {
            return instant;
        }

        void advanceSeconds(long seconds) {
            instant = instant.plusSeconds(seconds);
        }

        void moveTo(Instant target) {
            instant = target;
        }
    }
}
