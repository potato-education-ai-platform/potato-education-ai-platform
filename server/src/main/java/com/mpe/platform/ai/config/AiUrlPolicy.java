package com.mpe.platform.ai.config;

import org.springframework.core.env.Environment;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.net.Inet4Address;
import java.net.Inet6Address;
import java.net.InetAddress;
import java.net.URI;
import java.util.Arrays;
import java.util.Locale;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * 管理端配置的上游地址会由服务端主动访问，必须限制为 https 公网地址；
 * 仅当 active profiles 全部为 dev/test 时允许 localhost/127.0.0.1 的 http 联调地址。
 */
@Component
public class AiUrlPolicy {
    private final boolean localProfiles;
    private final Set<String> allowedHosts;

    public AiUrlPolicy(Environment environment, @Value("${mpe.ai.allowed-hosts:apihub.agnes-ai.com}") String allowedHosts) {
        String[] active = environment.getActiveProfiles();
        this.localProfiles = active.length > 0
                && Arrays.stream(active).allMatch(p -> p.equals("dev") || p.equals("test"));
        this.allowedHosts = Arrays.stream(allowedHosts.split(","))
                .map(String::trim).filter(value -> !value.isBlank())
                .map(value -> value.toLowerCase(Locale.ROOT)).collect(Collectors.toUnmodifiableSet());
    }

    public String normalizeBaseUrl(String raw) {
        if (raw == null || raw.isBlank()) {
            throw new IllegalArgumentException("接口地址不能为空");
        }
        URI uri;
        try {
            uri = URI.create(raw.trim());
        } catch (IllegalArgumentException exception) {
            throw new IllegalArgumentException("接口地址格式不正确");
        }
        String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(Locale.ROOT);
        String host = uri.getHost();
        if (host == null || host.isBlank()) {
            throw new IllegalArgumentException("接口地址必须包含主机名");
        }
        if (uri.getRawUserInfo() != null) {
            throw new IllegalArgumentException("接口地址不能包含用户名或密码");
        }
        if (uri.getRawQuery() != null || uri.getRawFragment() != null) {
            throw new IllegalArgumentException("接口地址不能包含查询参数或片段");
        }
        String path = uri.getRawPath() == null ? "" : uri.getRawPath();
        if (path.contains("..") || path.contains("\\")) {
            throw new IllegalArgumentException("接口地址路径不合法");
        }
        boolean localHost = host.equalsIgnoreCase("localhost") || host.equals("127.0.0.1")
                || host.equals("::1");
        if (localHost) {
            if (!localProfiles) {
                throw new IllegalArgumentException("生产环境接口地址必须使用公网 https 地址");
            }
            if (!scheme.equals("http") && !scheme.equals("https")) {
                throw new IllegalArgumentException("接口地址仅支持 http/https");
            }
        } else {
            if (!scheme.equals("https")) {
                throw new IllegalArgumentException("接口地址必须使用 https");
            }
            if (!localProfiles && !allowedHosts.contains(host.toLowerCase(Locale.ROOT))) {
                throw new IllegalArgumentException("接口地址主机不在允许列表，请先由运维配置 MPE_AI_ALLOWED_HOSTS");
            }
            validatePublicHost(host);
        }
        String normalized = raw.trim();
        while (normalized.endsWith("/")) {
            normalized = normalized.substring(0, normalized.length() - 1);
        }
        return normalized;
    }

    public boolean localProfiles() {
        return localProfiles;
    }

    private void validatePublicHost(String host) {
        try {
            InetAddress[] addresses = InetAddress.getAllByName(host);
            if (addresses.length == 0) {
                throw new IllegalArgumentException("接口地址主机无法解析");
            }
            for (InetAddress address : addresses) {
                if (isPrivateAddress(address)) {
                    throw new IllegalArgumentException("接口地址不能指向本机、内网或保留地址");
                }
            }
        } catch (IllegalArgumentException exception) {
            throw exception;
        } catch (Exception exception) {
            throw new IllegalArgumentException("接口地址主机无法解析");
        }
    }

    static boolean isPrivateAddress(InetAddress address) {
        if (address.isAnyLocalAddress() || address.isLoopbackAddress()
                || address.isLinkLocalAddress() || address.isSiteLocalAddress()
                || address.isMulticastAddress()) {
            return true;
        }
        if (address instanceof Inet4Address) {
            byte[] b = address.getAddress();
            int first = b[0] & 0xff;
            int second = b[1] & 0xff;
            if (first == 0 || first == 10 || first == 127) {
                return true;
            }
            if (first == 100 && second >= 64 && second <= 127) {
                return true;
            }
            if (first == 172 && second >= 16 && second <= 31) {
                return true;
            }
            if (first == 192 && second == 168) {
                return true;
            }
            if (first == 169 && second == 254) {
                return true;
            }
            if (first == 198 && (second == 18 || second == 19)) {
                return true;
            }
            return first >= 224;
        }
        if (address instanceof Inet6Address) {
            byte first = address.getAddress()[0];
            return (first & 0xfe) == 0xfc;
        }
        return true;
    }
}
