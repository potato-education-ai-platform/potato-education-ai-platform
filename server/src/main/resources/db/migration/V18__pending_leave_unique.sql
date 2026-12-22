-- 同一学生同一天最多一条待审批请假；生成列仅在 PENDING 时有值，批准/驳回后释放该日期。
ALTER TABLE mpe_student_leave
    ADD COLUMN pending_student_id BIGINT GENERATED ALWAYS AS (CASE WHEN status = 'PENDING' THEN student_id ELSE NULL END) STORED,
    ADD COLUMN pending_leave_date DATE GENERATED ALWAYS AS (CASE WHEN status = 'PENDING' THEN leave_date ELSE NULL END) STORED,
    ADD UNIQUE KEY uk_student_leave_one_pending (pending_student_id, pending_leave_date);
