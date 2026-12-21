-- F5 素养/学科课程、课时、选课、学习进度与课程上架审核。
CREATE TABLE mpe_course (
    id BIGINT NOT NULL AUTO_INCREMENT,
    school_id BIGINT NOT NULL,
    title VARCHAR(160) NOT NULL,
    description VARCHAR(2000) NULL,
    subject_code VARCHAR(32) NOT NULL,
    grade_code VARCHAR(20) NOT NULL,
    cover_key VARCHAR(512) NULL,
    status VARCHAR(24) NOT NULL DEFAULT 'DRAFT',
    created_by_account_id BIGINT NOT NULL,
    submitted_at DATETIME(6) NULL,
    published_at DATETIME(6) NULL,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    version INT NOT NULL DEFAULT 0,
    PRIMARY KEY (id),
    KEY idx_course_school_status (school_id, status, subject_code),
    KEY idx_course_creator (created_by_account_id, created_at),
    CONSTRAINT fk_course_school FOREIGN KEY (school_id) REFERENCES mpe_school (id),
    CONSTRAINT fk_course_creator FOREIGN KEY (created_by_account_id) REFERENCES mpe_account (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE mpe_lesson (
    id BIGINT NOT NULL AUTO_INCREMENT,
    course_id BIGINT NOT NULL,
    lesson_no INT NOT NULL,
    title VARCHAR(160) NOT NULL,
    content_text TEXT NULL,
    video_key VARCHAR(512) NULL,
    duration_seconds INT NOT NULL DEFAULT 0,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    UNIQUE KEY uk_lesson_course_no (course_id, lesson_no),
    KEY idx_lesson_course (course_id, lesson_no),
    CONSTRAINT fk_lesson_course FOREIGN KEY (course_id) REFERENCES mpe_course (id),
    CONSTRAINT chk_lesson_duration CHECK (duration_seconds >= 0),
    CONSTRAINT chk_lesson_no CHECK (lesson_no > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE mpe_course_enrollment (
    id BIGINT NOT NULL AUTO_INCREMENT,
    course_id BIGINT NOT NULL,
    student_id BIGINT NOT NULL,
    status VARCHAR(16) NOT NULL DEFAULT 'ACTIVE',
    enrolled_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    completed_at DATETIME(6) NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_enrollment_course_student (course_id, student_id),
    KEY idx_enrollment_student (student_id, enrolled_at),
    CONSTRAINT fk_enrollment_course FOREIGN KEY (course_id) REFERENCES mpe_course (id),
    CONSTRAINT fk_enrollment_student FOREIGN KEY (student_id) REFERENCES mpe_student (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE mpe_lesson_progress (
    id BIGINT NOT NULL AUTO_INCREMENT,
    enrollment_id BIGINT NOT NULL,
    lesson_id BIGINT NOT NULL,
    progress_percent INT NOT NULL DEFAULT 0,
    last_position_seconds INT NOT NULL DEFAULT 0,
    status VARCHAR(24) NOT NULL DEFAULT 'IN_PROGRESS',
    completed_at DATETIME(6) NULL,
    updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    UNIQUE KEY uk_progress_enrollment_lesson (enrollment_id, lesson_id),
    KEY idx_progress_lesson (lesson_id),
    CONSTRAINT fk_progress_enrollment FOREIGN KEY (enrollment_id) REFERENCES mpe_course_enrollment (id),
    CONSTRAINT fk_progress_lesson FOREIGN KEY (lesson_id) REFERENCES mpe_lesson (id),
    CONSTRAINT chk_progress_percent CHECK (progress_percent BETWEEN 0 AND 100),
    CONSTRAINT chk_progress_position CHECK (last_position_seconds >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE mpe_course_review (
    id BIGINT NOT NULL AUTO_INCREMENT,
    course_id BIGINT NOT NULL,
    reviewer_account_id BIGINT NOT NULL,
    decision VARCHAR(16) NOT NULL,
    comment VARCHAR(1000) NULL,
    reviewed_at DATETIME(6) NOT NULL,
    PRIMARY KEY (id),
    KEY idx_course_review_course (course_id, reviewed_at),
    CONSTRAINT fk_course_review_course FOREIGN KEY (course_id) REFERENCES mpe_course (id),
    CONSTRAINT fk_course_review_account FOREIGN KEY (reviewer_account_id) REFERENCES mpe_account (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
