-- 学生端 BFF：学习偏好/目标与课程课堂笔记。
CREATE TABLE mpe_student_pref (
    account_id BIGINT NOT NULL,
    eye_care TINYINT(1) NOT NULL DEFAULT 1,
    notify TINYINT(1) NOT NULL DEFAULT 1,
    remind_time VARCHAR(5) NOT NULL DEFAULT '19:30',
    difficulty VARCHAR(16) NOT NULL DEFAULT '中等',
    goal_minutes INT NOT NULL DEFAULT 30,
    updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    PRIMARY KEY (account_id),
    CONSTRAINT fk_student_pref_account FOREIGN KEY (account_id) REFERENCES mpe_account (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE mpe_student_lesson_note (
    student_id BIGINT NOT NULL,
    lesson_id BIGINT NOT NULL,
    note MEDIUMTEXT NOT NULL,
    updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    PRIMARY KEY (student_id, lesson_id),
    CONSTRAINT fk_student_note_student FOREIGN KEY (student_id) REFERENCES mpe_student (id),
    CONSTRAINT fk_student_note_lesson FOREIGN KEY (lesson_id) REFERENCES mpe_lesson (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
