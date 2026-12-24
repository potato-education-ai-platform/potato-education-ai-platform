-- F10 通用内容审核：用户内容先入 PENDING_REVIEW，经本校管理员审阅后才能出现在已发布内容流。
CREATE TABLE mpe_content_item (
    id BIGINT NOT NULL AUTO_INCREMENT,
    school_id BIGINT NOT NULL,
    author_account_id BIGINT NOT NULL,
    content_type VARCHAR(32) NOT NULL,
    title VARCHAR(160) NULL,
    body MEDIUMTEXT NOT NULL,
    status VARCHAR(24) NOT NULL DEFAULT 'PENDING_REVIEW',
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    published_at DATETIME(6) NULL,
    version INT NOT NULL DEFAULT 0,
    PRIMARY KEY (id),
    KEY idx_content_school_status (school_id, status, published_at),
    KEY idx_content_author (author_account_id, created_at),
    CONSTRAINT fk_content_school FOREIGN KEY (school_id) REFERENCES mpe_school (id),
    CONSTRAINT fk_content_author FOREIGN KEY (author_account_id) REFERENCES mpe_account (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE mpe_content_review_task (
    id BIGINT NOT NULL AUTO_INCREMENT,
    content_item_id BIGINT NOT NULL,
    school_id BIGINT NOT NULL,
    status VARCHAR(16) NOT NULL DEFAULT 'PENDING',
    submitted_at DATETIME(6) NOT NULL,
    reviewer_account_id BIGINT NULL,
    decision_comment VARCHAR(1000) NULL,
    reviewed_at DATETIME(6) NULL,
    version INT NOT NULL DEFAULT 0,
    PRIMARY KEY (id),
    UNIQUE KEY uk_task_content (content_item_id),
    KEY idx_task_school_status (school_id, status, submitted_at),
    CONSTRAINT fk_task_content FOREIGN KEY (content_item_id) REFERENCES mpe_content_item (id),
    CONSTRAINT fk_task_school FOREIGN KEY (school_id) REFERENCES mpe_school (id),
    CONSTRAINT fk_task_reviewer FOREIGN KEY (reviewer_account_id) REFERENCES mpe_account (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
