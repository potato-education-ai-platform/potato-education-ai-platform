-- 教师端 BFF 的最小持久化扩展：个人偏好、首页待办完成状态、班级公告。
CREATE TABLE mpe_teacher_pref (
    account_id BIGINT NOT NULL,
    live_remind TINYINT(1) NOT NULL DEFAULT 1,
    signature_mode VARCHAR(16) NOT NULL DEFAULT '',
    updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    PRIMARY KEY (account_id),
    CONSTRAINT fk_teacher_pref_account FOREIGN KEY (account_id) REFERENCES mpe_account (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE mpe_teacher_task_state (
    account_id BIGINT NOT NULL,
    task_key VARCHAR(64) NOT NULL,
    done TINYINT(1) NOT NULL DEFAULT 0,
    updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    PRIMARY KEY (account_id, task_key),
    CONSTRAINT fk_teacher_task_account FOREIGN KEY (account_id) REFERENCES mpe_account (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE mpe_class_notice (
    id BIGINT NOT NULL AUTO_INCREMENT,
    school_id BIGINT NOT NULL,
    class_id BIGINT NOT NULL,
    author_account_id BIGINT NOT NULL,
    title VARCHAR(160) NOT NULL,
    body VARCHAR(2000) NOT NULL,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    KEY idx_class_notice_class (class_id, created_at),
    CONSTRAINT fk_class_notice_school FOREIGN KEY (school_id) REFERENCES mpe_school (id),
    CONSTRAINT fk_class_notice_class FOREIGN KEY (class_id) REFERENCES mpe_class (id),
    CONSTRAINT fk_class_notice_account FOREIGN KEY (author_account_id) REFERENCES mpe_account (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
