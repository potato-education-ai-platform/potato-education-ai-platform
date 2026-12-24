-- 通知列表按收件人+id倒序；未读列表按收件人+read_at IS NULL+id倒序。
ALTER TABLE mpe_notification
    DROP INDEX idx_notification_recipient,
    ADD INDEX idx_notification_inbox (recipient_account_id, id),
    ADD INDEX idx_notification_unread (recipient_account_id, read_at, id);
