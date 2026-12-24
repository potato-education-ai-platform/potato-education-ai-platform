package com.mpe.platform.communication.infrastructure;

import com.mpe.platform.common.persistence.Db;
import com.mpe.platform.communication.domain.CommunicationModels.Notification;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.stereotype.Repository;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Optional;

@Repository
public class NotificationRepository {
    private final Db db;

    public NotificationRepository(Db db) {
        this.db = db;
    }

    public long insert(long schoolId, long recipientAccountId, String type, String title, String body,
                       String resourceType, String resourceId, Instant now) {
        return db.insert("""
                INSERT INTO mpe_notification
                    (school_id, recipient_account_id, type, title, body, resource_type, resource_id, created_at)
                VALUES (:schoolId, :recipientAccountId, :type, :title, :body, :resourceType, :resourceId, :now)
                """, new MapSqlParameterSource().addValue("schoolId", schoolId)
                .addValue("recipientAccountId", recipientAccountId).addValue("type", type)
                .addValue("title", title).addValue("body", body).addValue("resourceType", resourceType)
                .addValue("resourceId", resourceId).addValue("now", Timestamp.from(now)));
    }

    public List<Notification> list(long recipientAccountId, boolean unreadOnly, int limit) {
        String unreadFilter = unreadOnly ? " AND read_at IS NULL " : "";
        return db.query(selectSql() + " WHERE recipient_account_id = :recipientAccountId" + unreadFilter
                + " ORDER BY id DESC LIMIT :limit ", new MapSqlParameterSource()
                .addValue("recipientAccountId", recipientAccountId).addValue("limit", limit), this::map);
    }

    public long countUnread(long recipientAccountId) {
        return db.queryLong("""
                SELECT COUNT(*) FROM mpe_notification
                WHERE recipient_account_id = :recipientAccountId AND read_at IS NULL
                """, new MapSqlParameterSource("recipientAccountId", recipientAccountId));
    }

    public Optional<Notification> findForRecipient(long id, long recipientAccountId) {
        return db.queryOne(selectSql() + """
                 WHERE id = :id AND recipient_account_id = :recipientAccountId
                """, new MapSqlParameterSource().addValue("id", id).addValue("recipientAccountId", recipientAccountId),
                this::map);
    }

    public int markRead(long id, long recipientAccountId, Instant now) {
        return db.update("""
                UPDATE mpe_notification SET read_at = COALESCE(read_at, :now)
                WHERE id = :id AND recipient_account_id = :recipientAccountId
                """, new MapSqlParameterSource().addValue("id", id).addValue("recipientAccountId", recipientAccountId)
                .addValue("now", Timestamp.from(now)));
    }

    public int markAllRead(long recipientAccountId, Instant now) {
        return db.update("""
                UPDATE mpe_notification SET read_at = :now
                WHERE recipient_account_id = :recipientAccountId AND read_at IS NULL
                """, new MapSqlParameterSource().addValue("recipientAccountId", recipientAccountId)
                .addValue("now", Timestamp.from(now)));
    }

    private String selectSql() {
        return """
                SELECT id, school_id, recipient_account_id, type, title, body,
                       resource_type, resource_id, read_at, created_at
                FROM mpe_notification
                """;
    }

    private Notification map(ResultSet rs, int rowNum) throws SQLException {
        return new Notification(rs.getLong("id"), rs.getLong("school_id"), rs.getLong("recipient_account_id"),
                rs.getString("type"), rs.getString("title"), rs.getString("body"),
                rs.getString("resource_type"), rs.getString("resource_id"),
                instant(rs.getTimestamp("read_at")), rs.getTimestamp("created_at").toInstant());
    }

    private Instant instant(Timestamp timestamp) {
        return timestamp == null ? null : timestamp.toInstant();
    }
}
