package com.mpe.platform.identity.api;

import com.mpe.platform.common.api.ApiResponse;
import com.mpe.platform.common.config.SecurityProperties;
import com.mpe.platform.identity.api.dto.AccountView;
import com.mpe.platform.identity.api.dto.AuthSessionResponse;
import com.mpe.platform.identity.api.dto.LoginRequest;
import com.mpe.platform.identity.application.AuthService;
import com.mpe.platform.identity.application.AuthService.IssuedAuth;
import com.mpe.platform.identity.security.AuthPrincipal;
import jakarta.validation.Valid;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseCookie;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.CookieValue;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.time.Duration;

@RestController
@RequestMapping("/v1/auth")
public class AuthController {
    public static final String REFRESH_COOKIE = "mpe_refresh";
    public static final String ACCESS_COOKIE = "mpe_access";

    private final AuthService authService;
    private final SecurityProperties properties;

    public AuthController(AuthService authService, SecurityProperties properties) {
        this.authService = authService;
        this.properties = properties;
    }

    @PostMapping("/login")
    public ResponseEntity<ApiResponse<AuthSessionResponse>> login(@Valid @RequestBody LoginRequest request) {
        IssuedAuth issued = authService.login(request);
        return withRefreshCookie(issued, issued.refreshExpiresInSeconds());
    }

    @PostMapping("/refresh")
    public ResponseEntity<ApiResponse<AuthSessionResponse>> refresh(
            @CookieValue(name = REFRESH_COOKIE, required = false) String refreshToken) {
        IssuedAuth issued = authService.refresh(refreshToken);
        return withRefreshCookie(issued, issued.refreshExpiresInSeconds());
    }

    @PostMapping("/logout")
    public ResponseEntity<ApiResponse<Void>> logout(
            @AuthenticationPrincipal AuthPrincipal principal,
            @CookieValue(name = REFRESH_COOKIE, required = false) String refreshToken) {
        if (principal != null) {
            authService.logout(principal.sessionId());
        }
        authService.logoutByRefreshToken(refreshToken);
        return ResponseEntity.ok()
                .header(HttpHeaders.SET_COOKIE, accessCookie("", Duration.ZERO).toString())
                .header(HttpHeaders.SET_COOKIE, refreshCookie("", Duration.ZERO).toString())
                .body(ApiResponse.ok());
    }

    @GetMapping("/me")
    public ApiResponse<AccountView> me(@AuthenticationPrincipal AuthPrincipal principal) {
        return ApiResponse.ok(authService.me(principal));
    }

    private ResponseEntity<ApiResponse<AuthSessionResponse>> withRefreshCookie(IssuedAuth issued, long maxAgeSeconds) {
        ResponseCookie cookie = refreshCookie(issued.refreshToken(), Duration.ofSeconds(maxAgeSeconds));
        return ResponseEntity.ok()
                .header(HttpHeaders.SET_COOKIE, accessCookie(issued.response().accessToken(),
                        Duration.ofSeconds(issued.response().expiresInSeconds())).toString())
                .header(HttpHeaders.SET_COOKIE, cookie.toString())
                .body(ApiResponse.ok(issued.response()));
    }

    private ResponseCookie refreshCookie(String value, Duration maxAge) {
        return ResponseCookie.from(REFRESH_COOKIE, value)
                .httpOnly(true)
                .secure(properties.cookieSecure())
                .sameSite(properties.cookieSameSite())
                .path("/v1/auth")
                .maxAge(maxAge)
                .build();
    }

    private ResponseCookie accessCookie(String value, Duration maxAge) {
        return ResponseCookie.from(ACCESS_COOKIE, value)
                .httpOnly(true)
                .secure(properties.cookieSecure())
                .sameSite(properties.cookieSameSite())
                .path("/")
                .maxAge(maxAge)
                .build();
    }
}
