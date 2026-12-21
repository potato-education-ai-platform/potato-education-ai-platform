-- 独立配额锁行：AI 调用在计数前锁定此账号的配额锚点，串行化同账号并发请求；
-- 不锁 mpe_account，避免与幂等记录等外键共享锁发生锁升级死锁。
CREATE TABLE mpe_ai_quota_anchor (
    account_id BIGINT NOT NULL,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (account_id),
    CONSTRAINT fk_ai_quota_account FOREIGN KEY (account_id) REFERENCES mpe_account (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
