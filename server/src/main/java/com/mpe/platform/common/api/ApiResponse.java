package com.mpe.platform.common.api;

import org.slf4j.MDC;

public record ApiResponse<T>(String code, String message, String traceId, T data) {

    public static final String SUCCESS_CODE = "MPE-00-000";

    public static <T> ApiResponse<T> ok(T data) {
        return new ApiResponse<>(SUCCESS_CODE, "ok", currentTraceId(), data);
    }

    public static ApiResponse<Void> ok() {
        return ok(null);
    }

    public static ApiResponse<Object> error(String code, String message) {
        return new ApiResponse<>(code, message, currentTraceId(), null);
    }

    private static String currentTraceId() {
        String value = MDC.get("traceId");
        return value == null ? "mpe-no-trace" : value;
    }
}
