-- MPE backend MVP baseline. MySQL 8.0+ / InnoDB / utf8mb4.
-- Time columns are DATETIME(6); the application and JDBC session use UTC.

CREATE TABLE mpe_school (
    id BIGINT NOT NULL AUTO_INCREMENT,
    school_code VARCHAR(20) NOT NULL,
    school_name VARCHAR(100) NOT NULL,
    region_code VARCHAR(12) NULL,
    stage_type TINYINT NOT NULL DEFAULT 2,
    deploy_mode TINYINT NOT NULL DEFAULT 1,
    ai_quota INT NOT NULL DEFAULT 30,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    UNIQUE KEY uk_school_code (school_code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE mpe_account (
    id BIGINT NOT NULL AUTO_INCREMENT,
    school_id BIGINT NULL,
    login_name VARCHAR(64) NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    display_name VARCHAR(64) NOT NULL,
    status VARCHAR(16) NOT NULL DEFAULT 'ACTIVE',
    failed_login_count INT NOT NULL DEFAULT 0,
    locked_until DATETIME(6) NULL,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    UNIQUE KEY uk_account_login (login_name),
    KEY idx_account_school (school_id),
    CONSTRAINT fk_account_school FOREIGN KEY (school_id) REFERENCES mpe_school (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE mpe_role (
    id BIGINT NOT NULL AUTO_INCREMENT,
    code VARCHAR(20) NOT NULL,
    name VARCHAR(50) NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_role_code (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE mpe_account_role (
    account_id BIGINT NOT NULL,
    role_id BIGINT NOT NULL,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (account_id, role_id),
    CONSTRAINT fk_account_role_account FOREIGN KEY (account_id) REFERENCES mpe_account (id),
    CONSTRAINT fk_account_role_role FOREIGN KEY (role_id) REFERENCES mpe_role (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE mpe_auth_session (
    id BIGINT NOT NULL AUTO_INCREMENT,
    account_id BIGINT NOT NULL,
    active_role VARCHAR(20) NOT NULL,
    access_token_hash CHAR(64) NOT NULL,
    refresh_token_hash CHAR(64) NOT NULL,
    access_expires_at DATETIME(6) NOT NULL,
    refresh_expires_at DATETIME(6) NOT NULL,
    revoked_at DATETIME(6) NULL,
    replaced_by_session_id BIGINT NULL,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    UNIQUE KEY uk_session_access (access_token_hash),
    UNIQUE KEY uk_session_refresh (refresh_token_hash),
    KEY idx_session_account (account_id, revoked_at),
    CONSTRAINT fk_session_account FOREIGN KEY (account_id) REFERENCES mpe_account (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE mpe_teacher (
    id BIGINT NOT NULL AUTO_INCREMENT,
    account_id BIGINT NOT NULL,
    school_id BIGINT NOT NULL,
    staff_no VARCHAR(32) NOT NULL,
    subject_code VARCHAR(32) NULL,
    title VARCHAR(64) NULL,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    UNIQUE KEY uk_teacher_account (account_id),
    UNIQUE KEY uk_teacher_staff (school_id, staff_no),
    KEY idx_teacher_school (school_id),
    CONSTRAINT fk_teacher_account FOREIGN KEY (account_id) REFERENCES mpe_account (id),
    CONSTRAINT fk_teacher_school FOREIGN KEY (school_id) REFERENCES mpe_school (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE mpe_class (
    id BIGINT NOT NULL AUTO_INCREMENT,
    school_id BIGINT NOT NULL,
    class_code VARCHAR(32) NOT NULL,
    class_name VARCHAR(64) NOT NULL,
    grade_code VARCHAR(20) NOT NULL,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    UNIQUE KEY uk_class_code (school_id, class_code),
    KEY idx_class_school (school_id),
    CONSTRAINT fk_class_school FOREIGN KEY (school_id) REFERENCES mpe_school (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE mpe_student (
    id BIGINT NOT NULL AUTO_INCREMENT,
    account_id BIGINT NOT NULL,
    school_id BIGINT NOT NULL,
    student_no VARCHAR(32) NOT NULL,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    UNIQUE KEY uk_student_account (account_id),
    UNIQUE KEY uk_student_no (school_id, student_no),
    KEY idx_student_school (school_id),
    CONSTRAINT fk_student_account FOREIGN KEY (account_id) REFERENCES mpe_account (id),
    CONSTRAINT fk_student_school FOREIGN KEY (school_id) REFERENCES mpe_school (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE mpe_guardian (
    id BIGINT NOT NULL AUTO_INCREMENT,
    account_id BIGINT NOT NULL,
    phone_enc VARBINARY(255) NULL,
    phone_hash CHAR(64) NULL,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    UNIQUE KEY uk_guardian_account (account_id),
    KEY idx_guardian_phone_hash (phone_hash),
    CONSTRAINT fk_guardian_account FOREIGN KEY (account_id) REFERENCES mpe_account (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE mpe_class_student (
    id BIGINT NOT NULL AUTO_INCREMENT,
    class_id BIGINT NOT NULL,
    student_id BIGINT NOT NULL,
    joined_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    left_at DATETIME(6) NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_class_student (class_id, student_id),
    KEY idx_class_student_student (student_id, left_at),
    CONSTRAINT fk_class_student_class FOREIGN KEY (class_id) REFERENCES mpe_class (id),
    CONSTRAINT fk_class_student_student FOREIGN KEY (student_id) REFERENCES mpe_student (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE mpe_teacher_assignment (
    id BIGINT NOT NULL AUTO_INCREMENT,
    teacher_id BIGINT NOT NULL,
    class_id BIGINT NOT NULL,
    subject_code VARCHAR(32) NOT NULL,
    assignment_type VARCHAR(20) NOT NULL DEFAULT 'SUBJECT',
    active_from DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    active_to DATETIME(6) NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_teacher_assignment (teacher_id, class_id, subject_code, assignment_type),
    KEY idx_assignment_class (class_id, active_to),
    CONSTRAINT fk_assignment_teacher FOREIGN KEY (teacher_id) REFERENCES mpe_teacher (id),
    CONSTRAINT fk_assignment_class FOREIGN KEY (class_id) REFERENCES mpe_class (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE mpe_guardian_student_binding (
    id BIGINT NOT NULL AUTO_INCREMENT,
    guardian_id BIGINT NOT NULL,
    student_id BIGINT NOT NULL,
    status VARCHAR(16) NOT NULL DEFAULT 'ACTIVE',
    scope_code VARCHAR(32) NOT NULL DEFAULT 'READ',
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    revoked_at DATETIME(6) NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_guardian_student (guardian_id, student_id),
    KEY idx_binding_student (student_id, status),
    CONSTRAINT fk_binding_guardian FOREIGN KEY (guardian_id) REFERENCES mpe_guardian (id),
    CONSTRAINT fk_binding_student FOREIGN KEY (student_id) REFERENCES mpe_student (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE mpe_knowledge_point (
    id BIGINT NOT NULL AUTO_INCREMENT,
    school_id BIGINT NOT NULL,
    code VARCHAR(64) NOT NULL,
    subject_code VARCHAR(32) NOT NULL,
    grade_code VARCHAR(20) NOT NULL,
    name VARCHAR(128) NOT NULL,
    parent_id BIGINT NULL,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    UNIQUE KEY uk_knowledge_code (school_id, code),
    KEY idx_knowledge_subject (school_id, subject_code, grade_code),
    CONSTRAINT fk_knowledge_school FOREIGN KEY (school_id) REFERENCES mpe_school (id),
    CONSTRAINT fk_knowledge_parent FOREIGN KEY (parent_id) REFERENCES mpe_knowledge_point (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE mpe_question (
    id BIGINT NOT NULL AUTO_INCREMENT,
    school_id BIGINT NOT NULL,
    subject_code VARCHAR(32) NOT NULL,
    question_type VARCHAR(24) NOT NULL,
    difficulty TINYINT NOT NULL DEFAULT 2,
    stem TEXT NOT NULL,
    reference_answer TEXT NOT NULL,
    default_score DECIMAL(6,2) NOT NULL,
    status VARCHAR(16) NOT NULL DEFAULT 'ACTIVE',
    created_by_account_id BIGINT NOT NULL,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    KEY idx_question_school_subject (school_id, subject_code, status),
    CONSTRAINT fk_question_school FOREIGN KEY (school_id) REFERENCES mpe_school (id),
    CONSTRAINT fk_question_creator FOREIGN KEY (created_by_account_id) REFERENCES mpe_account (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE mpe_question_knowledge (
    question_id BIGINT NOT NULL,
    knowledge_point_id BIGINT NOT NULL,
    PRIMARY KEY (question_id, knowledge_point_id),
    CONSTRAINT fk_question_knowledge_question FOREIGN KEY (question_id) REFERENCES mpe_question (id),
    CONSTRAINT fk_question_knowledge_point FOREIGN KEY (knowledge_point_id) REFERENCES mpe_knowledge_point (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE mpe_homework (
    id BIGINT NOT NULL AUTO_INCREMENT,
    school_id BIGINT NOT NULL,
    class_id BIGINT NOT NULL,
    subject_code VARCHAR(32) NOT NULL,
    title VARCHAR(160) NOT NULL,
    description VARCHAR(1000) NULL,
    due_at DATETIME(6) NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'DRAFT',
    total_score DECIMAL(10,2) NOT NULL,
    created_by_teacher_id BIGINT NOT NULL,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    published_at DATETIME(6) NULL,
    version INT NOT NULL DEFAULT 0,
    PRIMARY KEY (id),
    KEY idx_homework_class_status (class_id, status, due_at),
    KEY idx_homework_creator (created_by_teacher_id, created_at),
    CONSTRAINT fk_homework_school FOREIGN KEY (school_id) REFERENCES mpe_school (id),
    CONSTRAINT fk_homework_class FOREIGN KEY (class_id) REFERENCES mpe_class (id),
    CONSTRAINT fk_homework_teacher FOREIGN KEY (created_by_teacher_id) REFERENCES mpe_teacher (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE mpe_homework_question (
    homework_id BIGINT NOT NULL,
    question_id BIGINT NOT NULL,
    question_order INT NOT NULL,
    score DECIMAL(6,2) NOT NULL,
    PRIMARY KEY (homework_id, question_id),
    UNIQUE KEY uk_homework_question_order (homework_id, question_order),
    KEY idx_homework_question_question (question_id),
    CONSTRAINT fk_homework_question_homework FOREIGN KEY (homework_id) REFERENCES mpe_homework (id),
    CONSTRAINT fk_homework_question_question FOREIGN KEY (question_id) REFERENCES mpe_question (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE mpe_submission (
    id BIGINT NOT NULL AUTO_INCREMENT,
    homework_id BIGINT NOT NULL,
    student_id BIGINT NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'SUBMITTED',
    content_text TEXT NULL,
    attachment_key VARCHAR(512) NULL,
    submitted_at DATETIME(6) NOT NULL,
    final_score DECIMAL(10,2) NULL,
    review_status VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    version INT NOT NULL DEFAULT 0,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    UNIQUE KEY uk_submission_homework_student (homework_id, student_id),
    KEY idx_submission_student (student_id, submitted_at),
    KEY idx_submission_review (review_status, updated_at),
    CONSTRAINT fk_submission_homework FOREIGN KEY (homework_id) REFERENCES mpe_homework (id),
    CONSTRAINT fk_submission_student FOREIGN KEY (student_id) REFERENCES mpe_student (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE mpe_submission_answer (
    id BIGINT NOT NULL AUTO_INCREMENT,
    submission_id BIGINT NOT NULL,
    question_id BIGINT NOT NULL,
    answer_text TEXT NULL,
    score DECIMAL(6,2) NULL,
    is_correct TINYINT(1) NULL,
    teacher_comment VARCHAR(500) NULL,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    UNIQUE KEY uk_answer_submission_question (submission_id, question_id),
    KEY idx_answer_question (question_id),
    CONSTRAINT fk_answer_submission FOREIGN KEY (submission_id) REFERENCES mpe_submission (id),
    CONSTRAINT fk_answer_question FOREIGN KEY (question_id) REFERENCES mpe_question (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE mpe_submission_review (
    id BIGINT NOT NULL AUTO_INCREMENT,
    submission_id BIGINT NOT NULL,
    reviewer_account_id BIGINT NOT NULL,
    total_score DECIMAL(10,2) NOT NULL,
    comment VARCHAR(1000) NULL,
    reviewed_at DATETIME(6) NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_review_submission (submission_id),
    KEY idx_review_reviewer (reviewer_account_id, reviewed_at),
    CONSTRAINT fk_review_submission FOREIGN KEY (submission_id) REFERENCES mpe_submission (id),
    CONSTRAINT fk_review_reviewer FOREIGN KEY (reviewer_account_id) REFERENCES mpe_account (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE mpe_mistake (
    id BIGINT NOT NULL AUTO_INCREMENT,
    student_id BIGINT NOT NULL,
    question_id BIGINT NOT NULL,
    source_answer_id BIGINT NOT NULL,
    error_type VARCHAR(40) NULL,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    UNIQUE KEY uk_mistake_source_answer (source_answer_id),
    KEY idx_mistake_student (student_id, created_at),
    CONSTRAINT fk_mistake_student FOREIGN KEY (student_id) REFERENCES mpe_student (id),
    CONSTRAINT fk_mistake_question FOREIGN KEY (question_id) REFERENCES mpe_question (id),
    CONSTRAINT fk_mistake_answer FOREIGN KEY (source_answer_id) REFERENCES mpe_submission_answer (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE mpe_report (
    id BIGINT NOT NULL AUTO_INCREMENT,
    school_id BIGINT NOT NULL,
    student_id BIGINT NOT NULL,
    submitted_count INT NOT NULL DEFAULT 0,
    reviewed_count INT NOT NULL DEFAULT 0,
    earned_total DECIMAL(12,2) NOT NULL DEFAULT 0,
    possible_total DECIMAL(12,2) NOT NULL DEFAULT 0,
    mastery_rate DECIMAL(5,2) NOT NULL DEFAULT 0,
    generated_at DATETIME(6) NOT NULL,
    version INT NOT NULL DEFAULT 0,
    PRIMARY KEY (id),
    UNIQUE KEY uk_report_student (student_id),
    KEY idx_report_school (school_id, generated_at),
    CONSTRAINT fk_report_school FOREIGN KEY (school_id) REFERENCES mpe_school (id),
    CONSTRAINT fk_report_student FOREIGN KEY (student_id) REFERENCES mpe_student (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE mpe_idempotency_record (
    id BIGINT NOT NULL AUTO_INCREMENT,
    account_id BIGINT NOT NULL,
    scope VARCHAR(100) NOT NULL,
    idem_key VARCHAR(64) NOT NULL,
    request_hash CHAR(64) NOT NULL,
    status VARCHAR(16) NOT NULL,
    response_json MEDIUMTEXT NULL,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    expires_at DATETIME(6) NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_idempotency (account_id, scope, idem_key),
    KEY idx_idempotency_expiry (expires_at),
    CONSTRAINT fk_idempotency_account FOREIGN KEY (account_id) REFERENCES mpe_account (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE mpe_outbox_event (
    id BIGINT NOT NULL AUTO_INCREMENT,
    event_id CHAR(36) NOT NULL,
    aggregate_type VARCHAR(64) NOT NULL,
    aggregate_id VARCHAR(64) NOT NULL,
    event_type VARCHAR(64) NOT NULL,
    payload_json TEXT NOT NULL,
    status VARCHAR(16) NOT NULL DEFAULT 'PENDING',
    retry_count INT NOT NULL DEFAULT 0,
    next_attempt_at DATETIME(6) NOT NULL,
    occurred_at DATETIME(6) NOT NULL,
    processed_at DATETIME(6) NULL,
    last_error VARCHAR(1000) NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_outbox_event_id (event_id),
    KEY idx_outbox_due (status, next_attempt_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE mpe_audit_log (
    id BIGINT NOT NULL AUTO_INCREMENT,
    school_id BIGINT NULL,
    actor_account_id BIGINT NULL,
    action VARCHAR(100) NOT NULL,
    resource_type VARCHAR(64) NOT NULL,
    resource_id VARCHAR(64) NULL,
    trace_id VARCHAR(64) NULL,
    detail_json JSON NULL,
    occurred_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    KEY idx_audit_actor_time (actor_account_id, occurred_at),
    KEY idx_audit_action_time (action, occurred_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE mpe_file_asset (
    id BIGINT NOT NULL AUTO_INCREMENT,
    school_id BIGINT NOT NULL,
    owner_account_id BIGINT NOT NULL,
    object_key VARCHAR(512) NOT NULL,
    original_name VARCHAR(255) NULL,
    content_type VARCHAR(128) NULL,
    size_bytes BIGINT NULL,
    sha256 CHAR(64) NULL,
    status VARCHAR(16) NOT NULL DEFAULT 'ACTIVE',
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    UNIQUE KEY uk_file_object_key (object_key),
    KEY idx_file_owner (owner_account_id, created_at),
    CONSTRAINT fk_file_school FOREIGN KEY (school_id) REFERENCES mpe_school (id),
    CONSTRAINT fk_file_owner FOREIGN KEY (owner_account_id) REFERENCES mpe_account (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

