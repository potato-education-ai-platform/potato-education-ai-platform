-- 家长对孩子学习权限偏好的持久化；设备/应用实际管控尚未接入，这里只保存偏好。
CREATE TABLE mpe_parent_child_setting (
    account_id BIGINT NOT NULL,
    student_id BIGINT NOT NULL,
    max_hours DECIMAL(4,1) NOT NULL DEFAULT 2.5,
    night_off TINYINT(1) NOT NULL DEFAULT 1,
    community TINYINT(1) NOT NULL DEFAULT 1,
    game_limit TINYINT(1) NOT NULL DEFAULT 1,
    night_window VARCHAR(32) NOT NULL DEFAULT '22:00 – 07:00',
    updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    PRIMARY KEY (account_id, student_id),
    CONSTRAINT fk_parent_child_setting_account FOREIGN KEY (account_id) REFERENCES mpe_account (id),
    CONSTRAINT fk_parent_child_setting_student FOREIGN KEY (student_id) REFERENCES mpe_student (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
