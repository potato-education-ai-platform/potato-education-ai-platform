-- 管理端审计查询按学校范围过滤并按 id 倒序分页；补齐前导 school_id 的复合索引。
CREATE INDEX idx_audit_school_id ON mpe_audit_log (school_id, id);
CREATE INDEX idx_audit_school_action_id ON mpe_audit_log (school_id, action, id);
