package com.mpe.platform.ai.application;

import com.mpe.platform.ai.domain.AiModels.ProviderAnswer;

/**
 * 供应商无关的 AI 适配入口。当前仓库只提供明确标注的本地确定性规则适配器；
 * 后续接入真实模型时应实现独立 Bean，并保留调用审计、限流和强制人工复核边界。
 */
public interface AiProvider {
    String provider();
    String model();
    String promptVersion();
    ProviderAnswer tutor(String question, String subjectCode);
}

