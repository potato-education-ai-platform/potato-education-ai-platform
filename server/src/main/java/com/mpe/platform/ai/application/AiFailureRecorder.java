package com.mpe.platform.ai.application;

import com.mpe.platform.ai.config.AiConfigModels.AiConfig;
import com.mpe.platform.ai.infrastructure.AiRepository;
import com.mpe.platform.common.error.ErrorCode;
import com.mpe.platform.compliance.application.AuditService;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Instant;
import java.util.Map;

/**
 * 媒体接口以异常返回错误；其失败调用/审计必须独立事务提交，避免随主事务回滚而丢失。
 */
@Component
public class AiFailureRecorder {
    private final AiRepository aiRepository;
    private final AuditService auditService;
    private final TransactionTemplate template;

    public AiFailureRecorder(AiRepository aiRepository, AuditService auditService,
                             PlatformTransactionManager transactionManager) {
        this.aiRepository = aiRepository;
        this.auditService = auditService;
        this.template = new TransactionTemplate(transactionManager);
        this.template.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
        this.template.setIsolationLevel(TransactionDefinition.ISOLATION_READ_COMMITTED);
    }

    public void record(long schoolId, long accountId, String purpose, AiConfig config, String inputHash,
                       String errorCode, Instant started, Instant completed, long latencyMs, String role,
                       String modelName, String promptVersion) {
        String action = "AI_" + purpose + "_FAILED";
        template.executeWithoutResult(status -> {
            aiRepository.insertInvocation(schoolId, accountId, purpose, config.provider(), modelName,
                    promptVersion, inputHash, "FAILED", errorCode,
                    null, null, null, true, null, (int) latencyMs, started, completed);
            auditService.record(schoolId, accountId, action, "AI_" + purpose,
                    inputHash.substring(0, 20), Map.of("role", role, "provider", config.provider(),
                            "model", modelName, "errorCode", errorCode, "latencyMs", latencyMs));
        });
    }
}
