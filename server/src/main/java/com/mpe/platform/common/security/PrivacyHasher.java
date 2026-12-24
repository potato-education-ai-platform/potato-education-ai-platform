package com.mpe.platform.common.security;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Component;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.HexFormat;

/**
 * 对低熵请求/问题摘要使用服务端密钥 HMAC-SHA256，避免裸哈希被离线字典猜测。
 * 生产环境必须通过 MPE_PRIVACY_HMAC_SECRET 设置独立强密钥；默认值仅用于本地开发/测试。
 */
@Component
public class PrivacyHasher {
    private static final String DEVELOPMENT_DEFAULT = "edupotato-local-dev-only-change-me";
    private final byte[] secret;

    public PrivacyHasher(@Value("${mpe.privacy.hmac-secret:" + DEVELOPMENT_DEFAULT + "}") String secret,
                         Environment environment) {
        if (secret == null || secret.isBlank()) {
            throw new IllegalStateException("mpe.privacy.hmac-secret must not be blank");
        }
        String[] activeProfiles = environment.getActiveProfiles();
        boolean localProfile = activeProfiles.length > 0
                && Arrays.stream(activeProfiles).allMatch(profile -> profile.equals("dev") || profile.equals("test"));
        if (DEVELOPMENT_DEFAULT.equals(secret) && !localProfile) {
            throw new IllegalStateException(
                    "MPE_PRIVACY_HMAC_SECRET must be set to a non-default strong secret outside dev/test profiles");
        }
        if (!localProfile && secret.length() < 32) {
            throw new IllegalStateException(
                    "MPE_PRIVACY_HMAC_SECRET must be at least 32 characters outside dev/test profiles");
        }
        this.secret = secret.getBytes(StandardCharsets.UTF_8);
    }

    public String hmacSha256(String input) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(secret, "HmacSHA256"));
            return HexFormat.of().formatHex(mac.doFinal(input.getBytes(StandardCharsets.UTF_8)));
        } catch (Exception exception) {
            throw new IllegalStateException("HMAC-SHA256 unavailable", exception);
        }
    }
}
