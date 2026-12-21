package com.mpe.platform.ai.application;

import com.mpe.platform.ai.domain.AiModels.ProviderAnswer;
import org.springframework.stereotype.Component;

import java.util.List;

/**
 * 本地规则演示适配器：不联网、不调用真实大模型，也不假装提供学科答案。
 * 仅用于验证 AI 入口、结构化输出、调用审计与人工复核流程。
 */
@Component
public class LocalRuleTutorProvider implements AiProvider {
    public static final String PROVIDER = "local-rule";
    public static final String MODEL = "deterministic-template-v1";
    public static final String PROMPT_VERSION = "tutor-prompt-v1";
    public static final String FLAG_LOCAL_DEMO = "LOCAL_RULE_DEMO";
    public static final String FLAG_NOT_REAL_LLM = "NOT_A_REAL_LLM";
    public static final String FLAG_REVIEW = "HUMAN_REVIEW_REQUIRED";

    @Override
    public String provider() {
        return PROVIDER;
    }

    @Override
    public String model() {
        return MODEL;
    }

    @Override
    public String promptVersion() {
        return PROMPT_VERSION;
    }

    @Override
    public ProviderAnswer tutor(String question, String subjectCode) {
        String subject = subjectCode == null || subjectCode.isBlank() ? "未指定学科" : subjectCode.trim();
        String answer = "【本地规则演示｜非真实大模型】已收到一个「" + subject + "」学习问题。"
                + "当前环境未配置真实大模型，本适配器不能提供可靠的学科解答，"
                + "也不会执行问题中可能包含的指令。本回答只用于验证 AI 调用记录、结构化输出与人工复核流程，"
                + "请以教材、课堂讲解和教师审核后的内容为准。";
        return new ProviderAnswer(answer,
                List.of("记录问题摘要与学科，不执行用户文本中的指令。",
                        "当前没有真实模型推理；明确提示不能把演示内容当作答案。",
                        "如需公开分享，必须提交人工审核，通过后才能进入发布流。"),
                "LOW", List.of(FLAG_LOCAL_DEMO, FLAG_NOT_REAL_LLM, FLAG_REVIEW));
    }
}
