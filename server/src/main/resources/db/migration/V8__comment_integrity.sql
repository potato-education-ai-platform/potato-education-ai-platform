-- 评论必须有父内容；只有 COMMENT 可以设置 parent_content_id。
ALTER TABLE mpe_content_item
    ADD CONSTRAINT chk_content_comment_parent
        CHECK (content_type <> 'COMMENT' OR parent_content_id IS NOT NULL),
    ADD CONSTRAINT chk_content_post_has_no_parent
        CHECK (parent_content_id IS NULL OR content_type = 'COMMENT');
