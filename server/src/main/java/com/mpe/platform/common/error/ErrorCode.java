package com.mpe.platform.common.error;

import org.springframework.http.HttpStatus;

public enum ErrorCode {
    VALIDATION("MPE-01-001", HttpStatus.BAD_REQUEST, "请求参数不合法"),
    IDEMPOTENCY_KEY_REQUIRED("MPE-01-002", HttpStatus.BAD_REQUEST, "写操作必须携带 Idem-Key 请求头"),
    METHOD_NOT_ALLOWED("MPE-01-405", HttpStatus.METHOD_NOT_ALLOWED, "请求方法不支持"),
    UNSUPPORTED_MEDIA_TYPE("MPE-01-415", HttpStatus.UNSUPPORTED_MEDIA_TYPE, "请求媒体类型不支持"),
    UNAUTHENTICATED("MPE-02-001", HttpStatus.UNAUTHORIZED, "未登录或登录已失效"),
    FORBIDDEN("MPE-02-002", HttpStatus.FORBIDDEN, "无权访问该资源"),
    TOO_MANY_REQUESTS("MPE-02-003", HttpStatus.TOO_MANY_REQUESTS, "请求过于频繁，请稍后再试"),
    NOT_FOUND("MPE-03-404", HttpStatus.NOT_FOUND, "资源不存在"),
    CONFLICT("MPE-03-409", HttpStatus.CONFLICT, "业务状态冲突"),
    IDEMPOTENCY_CONFLICT("MPE-03-410", HttpStatus.CONFLICT, "相同幂等键对应不同的请求内容"),
    BUSINESS_RULE("MPE-03-001", HttpStatus.UNPROCESSABLE_ENTITY, "业务规则不满足"),
    AI_QUOTA_EXCEEDED("MPE-03-002", HttpStatus.TOO_MANY_REQUESTS, "今日 AI 使用次数已达上限"),
    DEPENDENCY("MPE-04-001", HttpStatus.BAD_GATEWAY, "依赖服务暂时不可用"),
    AI_DEGRADED("MPE-04-002", HttpStatus.SERVICE_UNAVAILABLE, "AI 服务暂时降级"),
    AI_TIMEOUT("MPE-05-002", HttpStatus.GATEWAY_TIMEOUT, "AI 上游响应超时"),
    AI_CANCELED("MPE-05-003", HttpStatus.REQUEST_TIMEOUT, "AI 请求已取消"),
    AI_NOT_CONFIGURED("MPE-05-004", HttpStatus.SERVICE_UNAVAILABLE, "AI 服务尚未配置"),
    SYSTEM("MPE-05-001", HttpStatus.INTERNAL_SERVER_ERROR, "系统内部错误"),
    NOT_IMPLEMENTED("MPE-05-005", HttpStatus.NOT_IMPLEMENTED, "功能尚未实现");

    private final String code;
    private final HttpStatus status;
    private final String defaultMessage;

    ErrorCode(String code, HttpStatus status, String defaultMessage) {
        this.code = code;
        this.status = status;
        this.defaultMessage = defaultMessage;
    }

    public String code() {
        return code;
    }

    public HttpStatus status() {
        return status;
    }

    public String defaultMessage() {
        return defaultMessage;
    }
}
