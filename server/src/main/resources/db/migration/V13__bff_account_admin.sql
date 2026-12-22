-- 管理员 BFF：账号首次登录必须改密、学校设置、班级扩展资料。
ALTER TABLE mpe_account
    ADD COLUMN must_change_password TINYINT(1) NOT NULL DEFAULT 0 AFTER locked_until;

CREATE TABLE mpe_admin_setting (
    school_id BIGINT NOT NULL,
    settings_json MEDIUMTEXT NOT NULL,
    updated_by_account_id BIGINT NULL,
    updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    PRIMARY KEY (school_id),
    CONSTRAINT fk_admin_setting_school FOREIGN KEY (school_id) REFERENCES mpe_school (id),
    CONSTRAINT fk_admin_setting_account FOREIGN KEY (updated_by_account_id) REFERENCES mpe_account (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE mpe_class_profile (
    class_id BIGINT NOT NULL,
    head_teacher_name VARCHAR(64) NULL,
    status_text VARCHAR(24) NOT NULL DEFAULT '正常',
    updated_by_account_id BIGINT NULL,
    updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    PRIMARY KEY (class_id),
    CONSTRAINT fk_class_profile_class FOREIGN KEY (class_id) REFERENCES mpe_class (id),
    CONSTRAINT fk_class_profile_account FOREIGN KEY (updated_by_account_id) REFERENCES mpe_account (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
