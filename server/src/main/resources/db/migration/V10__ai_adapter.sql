-- F11 AI 学习助手：不保存原始提问正文（只存哈希），结构化回答强制人工复核，可提交既有内容审核流程。
CREATE TABLE mpe_ai_invocation (
    id BIGINT NOT NULL AUTO_INCREMENT,
    school_id BIGINT NOT NULL,
    requester_account_id BIGINT NOT NULL,
    purpose VARCHAR(32) NOT NULL,
    provider VARCHAR(40) NOT NULL,
    model VARCHAR(80) NOT NULL,
    prompt_version VARCHAR(40) NOT NULL,
    input_hash CHAR(64) NOT NULL,
    status VARCHAR(16) NOT NULL,
    error_code VARCHAR(40) NULL,
    answer_text MEDIUMTEXT NULL,
    steps_json TEXT NULL,
    confidence VARCHAR(16) NULL,
    requires_human_review TINYINT(1) NOT NULL DEFAULT 1,
    safety_flags_json VARCHAR(500) NULL,
    submitted_content_id BIGINT NULL,
    latency_ms INT NOT NULL DEFAULT 0,
    created_at DATETIME(6) NOT NULL,
    completed_at DATETIME(6) NULL,
    version INT NOT NULL DEFAULT 0,
    PRIMARY KEY (id),
    UNIQUE KEY uk_ai_invocation_submitted_content (submitted_content_id),
    KEY idx_ai_invocation_requester (requester_account_id, created_at),
    KEY idx_ai_invocation_school (school_id, created_at),
    CONSTRAINT fk_ai_invocation_school FOREIGN KEY (school_id) REFERENCES mpe_school (id),
    CONSTRAINT fk_ai_invocation_requester FOREIGN KEY (requester_account_id) REFERENCES mpe_account (id),
    CONSTRAINT fk_ai_invocation_submitted_content FOREIGN KEY (submitted_content_id) REFERENCES mpe_content_item (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE mpe_ai_evaluation_run (
    id BIGINT NOT NULL AUTO_INCREMENT,
    school_id BIGINT NOT NULL,
    provider VARCHAR(40) NOT NULL,
    model VARCHAR(80) NOT NULL,
    prompt_version VARCHAR(40) NOT NULL,
    total_cases INT NOT NULL,
    passed_cases INT NOT NULL,
    score_percent INT NOT NULL,
    created_by_account_id BIGINT NOT NULL,
    created_at DATETIME(6) NOT NULL,
    PRIMARY KEY (id),
    KEY idx_ai_eval_run_school (school_id, created_at),
    CONSTRAINT fk_ai_eval_run_school FOREIGN KEY (school_id) REFERENCES mpe_school (id),
    CONSTRAINT fk_ai_eval_run_account FOREIGN KEY (created_by_account_id) REFERENCES mpe_account (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE mpe_ai_evaluation_result (
    id BIGINT NOT NULL AUTO_INCREMENT,
    run_id BIGINT NOT NULL,
    case_key VARCHAR(64) NOT NULL,
    passed TINYINT(1) NOT NULL,
    detail VARCHAR(500) NOT NULL,
    PRIMARY KEY (id),
    KEY idx_ai_eval_result_run (run_id),
    CONSTRAINT fk_ai_eval_result_run FOREIGN KEY (run_id) REFERENCES mpe_ai_evaluation_run (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
