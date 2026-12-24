-- F6/F8 社区评论从属关系、已发布内容点赞、站内通知。
ALTER TABLE mpe_content_item
    ADD COLUMN parent_content_id BIGINT NULL AFTER body,
    ADD KEY idx_content_parent (parent_content_id, status, published_at),
    ADD CONSTRAINT fk_content_parent FOREIGN KEY (parent_content_id) REFERENCES mpe_content_item (id);

CREATE TABLE mpe_content_like (
    id BIGINT NOT NULL AUTO_INCREMENT,
    content_item_id BIGINT NOT NULL,
    account_id BIGINT NOT NULL,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    UNIQUE KEY uk_like_content_account (content_item_id, account_id),
    KEY idx_like_account (account_id, created_at),
    CONSTRAINT fk_like_content FOREIGN KEY (content_item_id) REFERENCES mpe_content_item (id),
    CONSTRAINT fk_like_account FOREIGN KEY (account_id) REFERENCES mpe_account (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE mpe_notification (
    id BIGINT NOT NULL AUTO_INCREMENT,
    school_id BIGINT NOT NULL,
    recipient_account_id BIGINT NOT NULL,
    type VARCHAR(40) NOT NULL,
    title VARCHAR(160) NOT NULL,
    body VARCHAR(1000) NOT NULL,
    resource_type VARCHAR(40) NULL,
    resource_id VARCHAR(80) NULL,
    read_at DATETIME(6) NULL,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    KEY idx_notification_recipient (recipient_account_id, read_at, created_at, id),
    KEY idx_notification_school (school_id, created_at),
    CONSTRAINT fk_notification_school FOREIGN KEY (school_id) REFERENCES mpe_school (id),
    CONSTRAINT fk_notification_recipient FOREIGN KEY (recipient_account_id) REFERENCES mpe_account (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
