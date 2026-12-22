package com.mpe.platform.identity.application;

import com.mpe.platform.common.config.SecurityProperties;
import com.mpe.platform.common.error.BusinessException;
import com.mpe.platform.common.error.ErrorCode;
import com.mpe.platform.identity.api.dto.AccountView;
import com.mpe.platform.identity.api.dto.AuthSessionResponse;
import com.mpe.platform.identity.api.dto.LoginRequest;
import com.mpe.platform.identity.domain.IdentityModels.Account;
import com.mpe.platform.identity.domain.IdentityModels.Session;
import com.mpe.platform.identity.infrastructure.AccountRepository;
import com.mpe.platform.identity.infrastructure.SessionRepository;
import com.mpe.platform.identity.security.AuthPrincipal;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.HexFormat;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.Set;

@Service
public class AuthService {
    private static final int MAX_FAILED_ATTEMPTS = 5;
    private static final Duration LOCK_DURATION = Duration.ofMinutes(10);
    private static final SecureRandom RANDOM = new SecureRandom();

    private final AccountRepository accountRepository;
    private final SessionRepository sessionRepository;
    private final PasswordEncoder passwordEncoder;
    private final SecurityProperties properties;
    private final Clock clock;
    private final String dummyHash;

    public AuthService(AccountRepository accountRepository, SessionRepository sessionRepository,
                       PasswordEncoder passwordEncoder, SecurityProperties properties, Clock clock) {
        this.accountRepository = accountRepository;
        this.sessionRepository = sessionRepository;
        this.passwordEncoder = passwordEncoder;
        this.properties = properties;
        this.clock = clock;
        this.dummyHash = passwordEncoder.encode("mpe-timing-equalizer");
    }

    /**
     * 登录失败计数和锁定时间需要在抛出认证异常后仍保留，因此明确不回滚 BusinessException。
     */
    @Transactional(noRollbackFor = BusinessException.class)
    public IssuedAuth login(LoginRequest request) {
        Instant now = Instant.now(clock);
        // 锁定读：同一账号的并发登录尝试串行执行，失败计数和锁定时间不会丢失更新。
        Account account = accountRepository.findByLoginNameForUpdate(request.loginName().trim()).orElse(null);
        if (account == null) {
            passwordEncoder.matches(request.password(), dummyHash);
            throw invalidCredentials();
        }
        if (!"ACTIVE".equals(account.status())) {
            passwordEncoder.matches(request.password(), account.passwordHash());
            throw invalidCredentials();
        }
        if (account.lockedUntil() != null && account.lockedUntil().isAfter(now)) {
            passwordEncoder.matches(request.password(), account.passwordHash());
            throw invalidCredentials();
        }
        if (!passwordEncoder.matches(request.password(), account.passwordHash())) {
            int previous = account.lockedUntil() != null && !account.lockedUntil().isAfter(now)
                    ? 0 : account.failedLoginCount();
            int failures = previous + 1;
            Instant lockedUntil = failures >= MAX_FAILED_ATTEMPTS ? now.plus(LOCK_DURATION) : null;
            accountRepository.recordLoginFailure(account.id(), failures, lockedUntil);
            throw invalidCredentials();
        }

        List<String> roles = accountRepository.findRoleCodes(account.id());
        String activeRole = resolveActiveRole(request.role(), roles);
        accountRepository.resetLoginFailure(account.id());
        return issueSession(account, activeRole, roles, now, null);
    }

    /**
     * 刷新令牌重放时需要先撤销后续会话链再返回 401；该安全处置不能随业务异常回滚。
     */
    @Transactional(noRollbackFor = BusinessException.class)
    public IssuedAuth refresh(String refreshToken) {
        if (refreshToken == null || refreshToken.isBlank()) {
            throw new BusinessException(ErrorCode.UNAUTHENTICATED, "缺少刷新令牌");
        }
        Instant now = Instant.now(clock);
        Session existing = sessionRepository.findByRefreshHashForUpdate(hash(refreshToken))
                .orElseThrow(() -> new BusinessException(ErrorCode.UNAUTHENTICATED));
        if (existing.revokedAt() != null) {
            // 已轮换的刷新令牌被重放：撤销其后整条轮换链，要求重新登录。
            revokeSessionChain(existing.id(), now);
            throw new BusinessException(ErrorCode.UNAUTHENTICATED, "刷新令牌已失效，请重新登录");
        }
        if (!existing.refreshExpiresAt().isAfter(now)) {
            throw new BusinessException(ErrorCode.UNAUTHENTICATED, "刷新令牌已失效，请重新登录");
        }
        Account account = accountRepository.findById(existing.accountId())
                .orElseThrow(() -> new BusinessException(ErrorCode.UNAUTHENTICATED));
        if (!"ACTIVE".equals(account.status())) {
            throw new BusinessException(ErrorCode.UNAUTHENTICATED);
        }
        List<String> roles = accountRepository.findRoleCodes(account.id());
        if (!roles.contains(existing.activeRole())) {
            throw new BusinessException(ErrorCode.UNAUTHENTICATED, "账号角色已变化，请重新登录");
        }
        if (sessionRepository.revoke(existing.id(), now) != 1) {
            revokeSessionChain(existing.id(), now);
            throw new BusinessException(ErrorCode.UNAUTHENTICATED, "刷新令牌已被使用");
        }
        return issueSession(account, existing.activeRole(), roles, now, existing.id());
    }

    public Optional<AuthPrincipal> authenticateAccessToken(String accessToken) {
        if (accessToken == null || accessToken.isBlank()) {
            return Optional.empty();
        }
        Instant now = Instant.now(clock);
        Optional<Session> sessionOpt = sessionRepository.findByAccessHash(hash(accessToken));
        if (sessionOpt.isEmpty()) {
            return Optional.empty();
        }
        Session session = sessionOpt.get();
        if (session.revokedAt() != null || !session.accessExpiresAt().isAfter(now)) {
            return Optional.empty();
        }
        Optional<Account> accountOpt = accountRepository.findById(session.accountId());
        if (accountOpt.isEmpty() || !"ACTIVE".equals(accountOpt.get().status())) {
            return Optional.empty();
        }
        Account account = accountOpt.get();
        List<String> roles = accountRepository.findRoleCodes(account.id());
        if (!roles.contains(session.activeRole())) {
            return Optional.empty();
        }
        // 只有本次会话选中的角色生效。多角色账号不能以 STUDENT 登录后调用 TEACHER/ADMIN 接口。
        return Optional.of(new AuthPrincipal(session.id(), account.id(), account.loginName(),
                account.displayName(), account.schoolId(), session.activeRole(), Set.of(session.activeRole()),
                account.mustChangePassword()));
    }

    public AccountView me(AuthPrincipal principal) {
        Account account = accountRepository.findById(principal.accountId())
                .orElseThrow(() -> new BusinessException(ErrorCode.UNAUTHENTICATED));
        return accountView(account, principal.activeRole(), accountRepository.findRoleCodes(account.id()));
    }

    public void logout(long sessionId) {
        sessionRepository.revoke(sessionId, Instant.now(clock));
    }

    public void logoutByRefreshToken(String refreshToken) {
        if (refreshToken == null || refreshToken.isBlank()) {
            return;
        }
        sessionRepository.findByRefreshHash(hash(refreshToken))
                .ifPresent(session -> sessionRepository.revoke(session.id(), Instant.now(clock)));
    }

    private void revokeSessionChain(long sessionId, Instant now) {
        long current = sessionId;
        java.util.Set<Long> visited = new java.util.HashSet<>();
        while (current > 0 && visited.add(current)) {
            sessionRepository.revoke(current, now);
            current = sessionRepository.findReplacedById(current);
        }
    }

    private IssuedAuth issueSession(Account account, String activeRole, List<String> roles,
                                    Instant now, Long replacedSessionId) {
        Instant accessExpiresAt = now.plus(Duration.ofMinutes(properties.accessTokenTtlMinutes()));
        Instant refreshExpiresAt = now.plus(Duration.ofDays(properties.refreshTokenTtlDays()));
        String accessToken = randomToken(32);
        String refreshToken = randomToken(48);
        long newSessionId = sessionRepository.insert(account.id(), activeRole, hash(accessToken),
                hash(refreshToken), accessExpiresAt, refreshExpiresAt);
        if (replacedSessionId != null) {
            sessionRepository.markReplaced(replacedSessionId, newSessionId);
        }
        AuthSessionResponse response = new AuthSessionResponse("Bearer", accessToken,
                Math.max(0, Duration.between(now, accessExpiresAt).toSeconds()), accessExpiresAt,
                accountView(account, activeRole, roles), account.mustChangePassword());
        return new IssuedAuth(response, refreshToken,
                Math.max(0, Duration.between(now, refreshExpiresAt).toSeconds()));
    }

    private String resolveActiveRole(String requestedRole, List<String> roles) {
        if (requestedRole != null && !requestedRole.isBlank()) {
            String normalized = requestedRole.trim().toUpperCase(Locale.ROOT);
            if (!roles.contains(normalized)) {
                throw invalidCredentials();
            }
            return normalized;
        }
        if (roles.size() == 1) {
            return roles.get(0);
        }
        throw new BusinessException(ErrorCode.UNAUTHENTICATED, "该账号有多个角色，请先选择登录入口");
    }

    private AccountView accountView(Account account, String activeRole, List<String> roles) {
        return new AccountView(account.id(), account.loginName(), account.displayName(),
                account.schoolId(), activeRole, roles, account.mustChangePassword());
    }

    private BusinessException invalidCredentials() {
        return new BusinessException(ErrorCode.UNAUTHENTICATED, "账号或密码错误");
    }

    private String randomToken(int bytes) {
        byte[] value = new byte[bytes];
        RANDOM.nextBytes(value);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(value);
    }

    private String hash(String token) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256")
                    .digest(token.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (NoSuchAlgorithmException impossible) {
            throw new IllegalStateException(impossible);
        }
    }

    public record IssuedAuth(AuthSessionResponse response, String refreshToken, long refreshExpiresInSeconds) {
    }
}
