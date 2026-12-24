-- 每名学生最多只有一条“当前班级”记录；历史离班记录 left_at 非空，不受唯一约束影响。
ALTER TABLE mpe_class_student
    ADD COLUMN active_student_id BIGINT
        GENERATED ALWAYS AS (CASE WHEN left_at IS NULL THEN student_id ELSE NULL END) STORED,
    ADD UNIQUE KEY uk_class_student_active (active_student_id);

-- 幂等键是调用方提供的技术标识，区分大小写；不沿用中文排序规则的大小写不敏感比较。
ALTER TABLE mpe_idempotency_record
    MODIFY COLUMN idem_key VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL;
