package com.mpe.platform.ai.config;

import com.mpe.platform.common.security.PrivacyHasher;
import org.springframework.stereotype.Component;

import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.util.Arrays;
import java.util.Base64;
import java.util.HexFormat;

/**
 * 管理员填写的模型 API Key 只以 AES-256-GCM 密文落库；密钥由安装级 HMAC 密钥派生。
 * 明文字段只在内存中的一次上游调用期间存在，不写日志、不进入响应。
 */
@Component
public class AiKeyCipher {
    private static final String PREFIX = "v1:";
    private static final String DERIVATION_CONTEXT = "mpe-ai-config-aes-256-gcm-v1";
    private final SecretKeySpec key;
    private final SecureRandom random = new SecureRandom();

    public AiKeyCipher(PrivacyHasher privacyHasher) {
        byte[] material = HexFormat.of().parseHex(privacyHasher.hmacSha256(DERIVATION_CONTEXT));
        this.key = new SecretKeySpec(Arrays.copyOf(material, 32), "AES");
    }

    public String encrypt(String plaintext) {
        try {
            byte[] iv = new byte[12];
            random.nextBytes(iv);
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE, key, new GCMParameterSpec(128, iv));
            byte[] encrypted = cipher.doFinal(plaintext.getBytes(StandardCharsets.UTF_8));
            byte[] combined = new byte[iv.length + encrypted.length];
            System.arraycopy(iv, 0, combined, 0, iv.length);
            System.arraycopy(encrypted, 0, combined, iv.length, encrypted.length);
            return PREFIX + Base64.getUrlEncoder().withoutPadding().encodeToString(combined);
        } catch (Exception exception) {
            throw new IllegalStateException("Unable to encrypt AI provider key", exception);
        }
    }

    public String decrypt(String ciphertext) {
        if (ciphertext == null || !ciphertext.startsWith(PREFIX)) {
            throw new IllegalStateException("Invalid AI provider key ciphertext");
        }
        try {
            byte[] combined = Base64.getUrlDecoder().decode(ciphertext.substring(PREFIX.length()));
            if (combined.length < 29) {
                throw new IllegalArgumentException("ciphertext too short");
            }
            byte[] iv = Arrays.copyOfRange(combined, 0, 12);
            byte[] encrypted = Arrays.copyOfRange(combined, 12, combined.length);
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(128, iv));
            return new String(cipher.doFinal(encrypted), StandardCharsets.UTF_8);
        } catch (Exception exception) {
            throw new IllegalStateException("Unable to decrypt AI provider key", exception);
        }
    }
}
