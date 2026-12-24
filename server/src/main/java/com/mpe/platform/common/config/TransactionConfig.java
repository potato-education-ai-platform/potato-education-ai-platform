package com.mpe.platform.common.config;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

@Configuration
public class TransactionConfig {

    /**
     * 幂等执行器、Outbox 处理器以及业务命令共享同一事务模板。
     * READ_COMMITTED 确保等锁后的普通 SELECT 看到最新已提交数据，并避免缺失进度行上的
     * REPEATABLE_READ gap-lock 死锁；业务 @Transactional REQUIRED 会加入此隔离级别。
     */
    @Bean
    public TransactionTemplate transactionTemplate(PlatformTransactionManager transactionManager) {
        TransactionTemplate template = new TransactionTemplate(transactionManager);
        template.setIsolationLevel(TransactionDefinition.ISOLATION_READ_COMMITTED);
        return template;
    }
}
