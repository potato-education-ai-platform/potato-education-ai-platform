-- 管理员可配置的真实 AI Provider、按账号/角色/自然日用量及异步视频任务映射。
CREATE TABLE mpe_ai_config (
    school_id BIGINT NOT NULL,
    provider VARCHAR(32) NOT NULL DEFAULT 'agnes',
    base_url VARCHAR(512) NOT NULL DEFAULT 'https://apihub.agnes-ai.com/v1',
    model VARCHAR(128) NOT NULL DEFAULT 'agnes-2.5-flash',
    image_model VARCHAR(128) NULL,
    video_model VARCHAR(128) NULL,
    api_key_ciphertext TEXT NULL,
    api_key_last4 VARCHAR(8) NULL,
    enabled TINYINT(1) NOT NULL DEFAULT 0,
    daily_quota INT NOT NULL DEFAULT 50,
    timeout_fallback TINYINT(1) NOT NULL DEFAULT 1,
    timeout_ms INT NOT NULL DEFAULT 15000,
    updated_by_account_id BIGINT NULL,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    version INT NOT NULL DEFAULT 0,
    PRIMARY KEY (school_id),
    CONSTRAINT fk_ai_config_school FOREIGN KEY (school_id) REFERENCES mpe_school (id),
    CONSTRAINT fk_ai_config_updater FOREIGN KEY (updated_by_account_id) REFERENCES mpe_account (id),
    CONSTRAINT chk_ai_config_daily_quota CHECK (daily_quota >= 1 AND daily_quota <= 100000),
    CONSTRAINT chk_ai_config_timeout CHECK (timeout_ms >= 1000 AND timeout_ms <= 120000)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE mpe_ai_daily_usage (
    school_id BIGINT NOT NULL,
    account_id BIGINT NOT NULL,
    usage_date DATE NOT NULL,
    role VARCHAR(16) NOT NULL,
    used_count INT NOT NULL DEFAULT 0,
    updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    PRIMARY KEY (account_id, usage_date, role),
    KEY idx_ai_daily_usage_school (school_id, usage_date),
    CONSTRAINT fk_ai_daily_usage_school FOREIGN KEY (school_id) REFERENCES mpe_school (id),
    CONSTRAINT fk_ai_daily_usage_account FOREIGN KEY (account_id) REFERENCES mpe_account (id),
    CONSTRAINT chk_ai_daily_usage_nonnegative CHECK (used_count >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE mpe_ai_video_task (
    id BIGINT NOT NULL AUTO_INCREMENT,
    school_id BIGINT NOT NULL,
    requester_account_id BIGINT NOT NULL,
    requester_role VARCHAR(16) NOT NULL,
    video_id CHAR(36) NOT NULL,
    upstream_video_id VARCHAR(160) NOT NULL,
    provider VARCHAR(32) NOT NULL,
    upstream_base_url VARCHAR(512) NOT NULL,
    model_name VARCHAR(128) NOT NULL,
    status VARCHAR(16) NOT NULL,
    progress INT NOT NULL DEFAULT 0,
    url TEXT NULL,
    error_message VARCHAR(500) NULL,
    seconds VARCHAR(8) NULL,
    size VARCHAR(16) NULL,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    UNIQUE KEY uk_ai_video_task_video_id (video_id),
    KEY idx_ai_video_task_owner (requester_account_id, created_at),
    CONSTRAINT fk_ai_video_task_school FOREIGN KEY (school_id) REFERENCES mpe_school (id),
    CONSTRAINT fk_ai_video_task_account FOREIGN KEY (requester_account_id) REFERENCES mpe_account (id),
    CONSTRAINT chk_ai_video_progress CHECK (progress BETWEEN 0 AND 100)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
