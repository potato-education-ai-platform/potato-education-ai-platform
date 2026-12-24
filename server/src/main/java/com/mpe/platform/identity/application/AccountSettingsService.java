package com.mpe.platform.identity.application;

import com.mpe.platform.common.error.BusinessException;
import com.mpe.platform.common.error.ErrorCode;
import com.mpe.platform.common.persistence.Db;
import com.mpe.platform.compliance.application.AuditService;
import com.mpe.platform.identity.security.AuthPrincipal;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/**
 * 前端账号与安全设置页的真实写接口。
 * first-password 仍需携带登录后的会话；首次登录响应 already 通过 mustChangePassword 引导到设置页。
 */
@Service
public class AccountSettingsService {
    /** 发布包和离线入门文档中出现过的内置初始密码，不能再次作为新密码使用。 */
    private static final Set<String> BUILT_IN_INITIAL_PASSWORDS = Set.of(
            "123456", "12345678", "1234567", "12345", "admin12345");

    private final Db db;
    private final PasswordEncoder passwordEncoder;
    private final AuditService auditService;
    private final Clock clock;

    public AccountSettingsService(Db db, PasswordEncoder passwordEncoder, AuditService auditService, Clock clock) {
        this.db = db;
        this.passwordEncoder = passwordEncoder;
        this.auditService = auditService;
        this.clock = clock;
    }

    @Transactional
    public Map<String, Object> updateAccount(AuthPrincipal principal, AccountUpdate request, boolean firstPassword) {
        String role = request.role() == null ? "" : request.role().trim().toLowerCase(Locale.ROOT);
        if (!role.equals(principal.activeRole().toLowerCase(Locale.ROOT))) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "只能修改当前登录身份对应的账号");
        }
        String loginName = request.account() == null ? "" : request.account().trim();
        if (!firstPassword && loginName.isEmpty()) {
            // “账号与安全设置”只改密码或显示名时，允许不重填当前登录账号。
            loginName = principal.loginName() == null ? "" : principal.loginName().trim();
        }
        String displayName = request.name() == null ? "" : request.name().trim();
        if (loginName.length() < 3 || loginName.length() > 40 || loginName.chars().anyMatch(Character::isWhitespace)) {
            throw new BusinessException(ErrorCode.VALIDATION, "账号需为3到40个字符且不能包含空格");
        }
        if (displayName.isEmpty() || displayName.length() > 30) {
            throw new BusinessException(ErrorCode.VALIDATION, "显示名称需为1到30个字符");
        }
        String password = request.password() == null ? null : request.password();
        if (password != null && password.isEmpty()) {
            password = null;
        }
        if (firstPassword && password == null) {
            throw new BusinessException(ErrorCode.VALIDATION, "首次设置必须填写新密码");
        }
        if (password != null && (password.length() < 6 || password.length() > 64)) {
            throw new BusinessException(ErrorCode.VALIDATION, "登录密码需为6到64位");
        }
        Map<String, Object> security = db.queryOne("""
                SELECT password_hash, must_change_password FROM mpe_account WHERE id = :id
                """, new MapSqlParameterSource("id", principal.accountId()),
                (rs, rowNum) -> Map.<String, Object>of("passwordHash", rs.getString("password_hash"),
                        "mustChange", rs.getBoolean("must_change_password"))).orElseThrow();
        if (firstPassword && !Boolean.TRUE.equals(security.get("mustChange"))) {
            throw new BusinessException(ErrorCode.BUSINESS_RULE, "当前账号不需要首次登录改密");
        }
        if (!firstPassword && password != null) {
            String currentPassword = request.currentPassword() == null ? "" : request.currentPassword();
            if (currentPassword.isEmpty() || !passwordEncoder.matches(currentPassword,
                    String.valueOf(security.get("passwordHash")))) {
                throw new BusinessException(ErrorCode.VALIDATION, "当前登录密码不正确");
            }
        }
        if (password != null) {
            if (BUILT_IN_INITIAL_PASSWORDS.contains(password)) {
                throw new BusinessException(ErrorCode.VALIDATION, "新密码不能与内置初始密码相同");
            }
            if (passwordEncoder.matches(password, String.valueOf(security.get("passwordHash")))) {
                throw new BusinessException(ErrorCode.VALIDATION, "新密码不能与当前密码相同");
            }
        }
        MapSqlParameterSource countParams = new MapSqlParameterSource()
                .addValue("loginName", loginName).addValue("selfId", principal.accountId());
        if (db.queryLong("""
                SELECT COUNT(*) FROM mpe_account WHERE login_name = :loginName AND id <> :selfId
                """, countParams) > 0) {
            throw new BusinessException(ErrorCode.CONFLICT, "该账号名已被占用，请换一个");
        }
        Instant now = Instant.now(clock);
        boolean passwordChanged = password != null;
        MapSqlParameterSource params = new MapSqlParameterSource()
                .addValue("loginName", loginName).addValue("displayName", displayName)
                .addValue("accountId", principal.accountId());
        String sql = """
                UPDATE mpe_account
                SET login_name = :loginName, display_name = :displayName,
                    failed_login_count = 0, locked_until = NULL
                """ + (passwordChanged ? ", must_change_password = 0, password_hash = :passwordHash" : "")
                + " WHERE id = :accountId";
        if (passwordChanged) {
            params.addValue("passwordHash", passwordEncoder.encode(password));
        }
        if (db.update(sql, params) != 1) {
            throw new BusinessException(ErrorCode.NOT_FOUND, "账号不存在");
        }
        if (passwordChanged) {
            // 保留当前会话，撤销其他已登录会话，避免旧密码对应的会话继续存在。
            db.update("""
                    UPDATE mpe_auth_session
                    SET revoked_at = :now
                    WHERE account_id = :accountId AND id <> :currentSession AND revoked_at IS NULL
                    """, new MapSqlParameterSource().addValue("now", Timestamp.from(now))
                    .addValue("accountId", principal.accountId()).addValue("currentSession", principal.sessionId()));
        }
        auditService.record(principal.schoolId(), principal.accountId(), "ACCOUNT_UPDATED", "ACCOUNT",
                String.valueOf(principal.accountId()), Map.of("role", role,
                        "passwordChanged", passwordChanged, "firstPassword", firstPassword));
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("ok", true);
        result.put("role", role);
        result.put("name", displayName);
        result.put("passwordChanged", passwordChanged);
        return result;
    }

    public record AccountUpdate(String role, String account, String name, String password, String currentPassword) {
    }
}
