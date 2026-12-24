-- 教师备课/任务型作业/题库试题篮的最小持久化字段与表。
ALTER TABLE mpe_lesson ADD COLUMN chapter_name VARCHAR(120) NULL AFTER lesson_no;
ALTER TABLE mpe_homework ADD COLUMN homework_type VARCHAR(32) NULL AFTER title;

CREATE TABLE mpe_teacher_question_basket (
    account_id BIGINT NOT NULL,
    question_id BIGINT NOT NULL,
    sort_order INT NOT NULL,
    display_type VARCHAR(8) NOT NULL,
    difficulty_value DECIMAL(6,2) NOT NULL DEFAULT 0,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (account_id, question_id),
    KEY idx_basket_account_order (account_id, sort_order),
    CONSTRAINT fk_basket_account FOREIGN KEY (account_id) REFERENCES mpe_account (id),
    CONSTRAINT fk_basket_question FOREIGN KEY (question_id) REFERENCES mpe_question (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
