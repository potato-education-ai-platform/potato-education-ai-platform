-- 学生请假申请；课表/考勤无真实数据源时不伪造。
CREATE TABLE mpe_student_leave (
    id BIGINT NOT NULL AUTO_INCREMENT,
    student_id BIGINT NOT NULL,
    school_id BIGINT NOT NULL,
    leave_type VARCHAR(16) NOT NULL,
    leave_date DATE NOT NULL,
    reason VARCHAR(200) NOT NULL,
    status VARCHAR(16) NOT NULL DEFAULT 'PENDING',
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    KEY idx_leave_student_date (student_id, leave_date),
    CONSTRAINT fk_student_leave_student FOREIGN KEY (student_id) REFERENCES mpe_student (id),
    CONSTRAINT fk_student_leave_school FOREIGN KEY (school_id) REFERENCES mpe_school (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
