-- 家长提醒偏好持久化；真实消息渠道（短信/站内推送）尚未接入，仅保存开关。
CREATE TABLE mpe_parent_pref (
    account_id BIGINT NOT NULL,
    notify_notice TINYINT(1) NOT NULL DEFAULT 1,
    notify_report TINYINT(1) NOT NULL DEFAULT 1,
    notify_fee TINYINT(1) NOT NULL DEFAULT 1,
    notify_marketing TINYINT(1) NOT NULL DEFAULT 0,
    updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    PRIMARY KEY (account_id),
    CONSTRAINT fk_parent_pref_account FOREIGN KEY (account_id) REFERENCES mpe_account (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
