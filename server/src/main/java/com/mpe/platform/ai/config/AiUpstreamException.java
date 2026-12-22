package com.mpe.platform.ai.config;

import com.mpe.platform.common.error.ErrorCode;

public class AiUpstreamException extends RuntimeException {
    private final ErrorCode publicCode;
    private final String failureCode;
    private final String safeMessage;

    public AiUpstreamException(ErrorCode publicCode, String failureCode, String safeMessage) {
        super(failureCode);
        this.publicCode = publicCode;
        this.failureCode = failureCode;
        this.safeMessage = safeMessage;
    }

    public ErrorCode publicCode() {
        return publicCode;
    }

    public String failureCode() {
        return failureCode;
    }

    public String safeMessage() {
        return safeMessage;
    }
}

