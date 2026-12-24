package com.mpe.platform.governance.infrastructure;

import com.mpe.platform.common.persistence.Db;
import com.mpe.platform.governance.domain.GovernanceModels.AuditLogRow;
import com.mpe.platform.governance.domain.GovernanceModels.ContentItem;
import com.mpe.platform.governance.domain.GovernanceModels.PublishedContentRow;
import com.mpe.platform.governance.domain.GovernanceModels.ReviewTask;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.stereotype.Repository;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Optional;

@Repository
public class GovernanceRepository {
    private final Db db;

    public GovernanceRepository(Db db) {
        this.db = db;
    }

    public long insertContent(long schoolId, long authorAccountId, String contentType, String title,
                              String body, Long parentContentId, String status, Instant now) {
        return db.insert("""
                INSERT INTO mpe_content_item
                    (school_id, author_account_id, content_type, title, body, parent_content_id,
                     status, created_at, updated_at)
                VALUES (:schoolId, :authorAccountId, :contentType, :title, :body, :parentContentId,
                        :status, :now, :now)
                """, new MapSqlParameterSource().addValue("schoolId", schoolId)
                .addValue("authorAccountId", authorAccountId).addValue("contentType", contentType)
                .addValue("title", title).addValue("body", body).addValue("parentContentId", parentContentId)
                .addValue("status", status)
                .addValue("now", Timestamp.from(now)));
    }

    public long insertTask(long contentItemId, long schoolId, Instant submittedAt) {
        return db.insert("""
                INSERT INTO mpe_content_review_task (content_item_id, school_id, status, submitted_at)
                VALUES (:contentItemId, :schoolId, 'PENDING', :submittedAt)
                """, new MapSqlParameterSource().addValue("contentItemId", contentItemId)
                .addValue("schoolId", schoolId).addValue("submittedAt", Timestamp.from(submittedAt)));
    }

    public Optional<ContentItem> findContent(long id) {
        return db.queryOne("""
                SELECT id, school_id, author_account_id, content_type, title, body, parent_content_id, status,
                       created_at, updated_at, published_at, version
                FROM mpe_content_item WHERE id = :id
                """, new MapSqlParameterSource("id", id), GovernanceRepository::mapContent);
    }

    public Optional<ReviewTask> findTask(long id) {
        return db.queryOne(taskSelect() + " WHERE id = :id", new MapSqlParameterSource("id", id),
                GovernanceRepository::mapTask);
    }

    public Optional<ReviewTask> findTaskByContent(long contentItemId) {
        return db.queryOne(taskSelect() + " WHERE content_item_id = :contentItemId",
                new MapSqlParameterSource("contentItemId", contentItemId), GovernanceRepository::mapTask);
    }

    public List<ReviewTask> listTasks(long schoolId, String status, int limit) {
        if (status == null || status.isBlank()) {
            return db.query(taskSelect() + """
                     WHERE school_id = :schoolId ORDER BY submitted_at, id LIMIT :limit
                    """, new MapSqlParameterSource().addValue("schoolId", schoolId).addValue("limit", limit),
                    GovernanceRepository::mapTask);
        }
        return db.query(taskSelect() + """
                 WHERE school_id = :schoolId AND status = :status ORDER BY submitted_at, id LIMIT :limit
                """, new MapSqlParameterSource().addValue("schoolId", schoolId).addValue("status", status)
                .addValue("limit", limit),
                GovernanceRepository::mapTask);
    }

    public int decideTask(long taskId, long schoolId, String status, long reviewerAccountId,
                          String comment, Instant now) {
        return db.update("""
                UPDATE mpe_content_review_task
                SET status = :status, reviewer_account_id = :reviewerAccountId,
                    decision_comment = :comment, reviewed_at = :now, version = version + 1
                WHERE id = :taskId AND school_id = :schoolId AND status = 'PENDING'
                """, new MapSqlParameterSource().addValue("status", status).addValue("reviewerAccountId", reviewerAccountId)
                .addValue("comment", comment).addValue("now", Timestamp.from(now)).addValue("taskId", taskId)
                .addValue("schoolId", schoolId));
    }

    public int updateContentStatus(long contentId, long schoolId, String status, Instant now) {
        return db.update("""
                UPDATE mpe_content_item
                SET status = :status,
                    published_at = CASE WHEN :status = 'PUBLISHED' THEN :now ELSE published_at END,
                    updated_at = :now, version = version + 1
                WHERE id = :contentId AND school_id = :schoolId AND status = 'PENDING_REVIEW'
                """, new MapSqlParameterSource().addValue("status", status).addValue("now", Timestamp.from(now))
                .addValue("contentId", contentId).addValue("schoolId", schoolId));
    }

    public String displayName(long accountId) {
        return db.query("SELECT display_name FROM mpe_account WHERE id = :id",
                new MapSqlParameterSource("id", accountId), (rs, rowNum) -> rs.getString("display_name"))
                .stream().findFirst().orElse(null);
    }

    public List<PublishedContentRow> listPublished(long schoolId, String contentType, long viewerAccountId, int limit) {
        MapSqlParameterSource params = new MapSqlParameterSource().addValue("schoolId", schoolId)
                .addValue("viewerAccountId", viewerAccountId).addValue("limit", limit);
        String typeFilter = "";
        if (contentType != null && !contentType.isBlank()) {
            typeFilter = " AND c.content_type = :contentType ";
            params.addValue("contentType", contentType);
        }
        return db.query(publishedSelect() + typeFilter + " ORDER BY c.published_at DESC, c.id DESC LIMIT :limit ",
                params, this::mapPublished);
    }

    public List<PublishedContentRow> listPublishedChildren(long schoolId, long parentContentId,
                                                            long viewerAccountId, int limit) {
        return db.query(publishedSelect() + """
                 AND c.parent_content_id = :parentContentId
                 ORDER BY c.published_at, c.id LIMIT :limit
                """, new MapSqlParameterSource().addValue("schoolId", schoolId)
                .addValue("viewerAccountId", viewerAccountId)
                .addValue("parentContentId", parentContentId).addValue("limit", limit), this::mapPublished);
    }

    public boolean insertLike(long contentId, long accountId, Instant now) {
        return db.update("""
                INSERT IGNORE INTO mpe_content_like (content_item_id, account_id, created_at)
                VALUES (:contentId, :accountId, :now)
                """, new MapSqlParameterSource().addValue("contentId", contentId).addValue("accountId", accountId)
                .addValue("now", Timestamp.from(now))) == 1;
    }

    public void deleteLike(long contentId, long accountId) {
        db.update("DELETE FROM mpe_content_like WHERE content_item_id = :contentId AND account_id = :accountId",
                new MapSqlParameterSource().addValue("contentId", contentId).addValue("accountId", accountId));
    }

    public int countLikes(long contentId) {
        return (int) db.queryLong("SELECT COUNT(*) FROM mpe_content_like WHERE content_item_id = :contentId",
                new MapSqlParameterSource("contentId", contentId));
    }

    public boolean likedBy(long contentId, long accountId) {
        return db.queryLong("""
                SELECT COUNT(*) FROM mpe_content_like WHERE content_item_id = :contentId AND account_id = :accountId
                """, new MapSqlParameterSource().addValue("contentId", contentId).addValue("accountId", accountId)) > 0;
    }

    public List<AuditLogRow> listAudit(long schoolId, String action, int limit) {
        MapSqlParameterSource params = new MapSqlParameterSource().addValue("schoolId", schoolId)
                .addValue("limit", limit);
        String actionFilter = "";
        if (action != null && !action.isBlank()) {
            actionFilter = " AND action = :action ";
            params.addValue("action", action);
        }
        return db.query("""
                SELECT id, actor_account_id, action, resource_type, resource_id, trace_id,
                       detail_json, occurred_at
                FROM mpe_audit_log
                WHERE school_id = :schoolId
                """ + actionFilter + " ORDER BY id DESC LIMIT :limit ", params,
                (rs, rowNum) -> new AuditLogRow(rs.getLong("id"),
                        rs.getObject("actor_account_id") == null ? null : rs.getLong("actor_account_id"),
                        rs.getString("action"), rs.getString("resource_type"), rs.getString("resource_id"),
                        rs.getString("trace_id"), rs.getString("detail_json"),
                        rs.getTimestamp("occurred_at").toInstant()));
    }

    public int countAccounts(long schoolId) {
        return count("SELECT COUNT(*) FROM mpe_account WHERE school_id = :schoolId", schoolId);
    }

    public int countTeachers(long schoolId) {
        return count("SELECT COUNT(*) FROM mpe_teacher WHERE school_id = :schoolId", schoolId);
    }

    public int countStudents(long schoolId) {
        return count("SELECT COUNT(*) FROM mpe_student WHERE school_id = :schoolId", schoolId);
    }

    public int countClasses(long schoolId) {
        return count("SELECT COUNT(*) FROM mpe_class WHERE school_id = :schoolId", schoolId);
    }

    public int countCourses(long schoolId) {
        return count("SELECT COUNT(*) FROM mpe_course WHERE school_id = :schoolId", schoolId);
    }

    public int countCoursesByStatus(long schoolId, String status) {
        return (int) db.queryLong("SELECT COUNT(*) FROM mpe_course WHERE school_id = :schoolId AND status = :status",
                new MapSqlParameterSource().addValue("schoolId", schoolId).addValue("status", status));
    }

    public int countContentsByStatus(long schoolId, String status) {
        return (int) db.queryLong("""
                SELECT COUNT(*) FROM mpe_content_item WHERE school_id = :schoolId AND status = :status
                """, new MapSqlParameterSource().addValue("schoolId", schoolId).addValue("status", status));
    }

    private int count(String sql, long schoolId) {
        return (int) db.queryLong(sql, new MapSqlParameterSource("schoolId", schoolId));
    }

    private String taskSelect() {
        return """
                SELECT id, content_item_id, school_id, status, submitted_at,
                       reviewer_account_id, decision_comment, reviewed_at, version
                FROM mpe_content_review_task
                """;
    }

    private String publishedSelect() {
        return """
                SELECT c.id, c.parent_content_id, c.content_type, c.title, c.body, c.published_at,
                       a.display_name AS author_name,
                       (SELECT COUNT(*) FROM mpe_content_like l WHERE l.content_item_id = c.id) AS like_count,
                       (SELECT COUNT(*) FROM mpe_content_item r
                        WHERE r.parent_content_id = c.id AND r.status = 'PUBLISHED') AS comment_count,
                       EXISTS(SELECT 1 FROM mpe_content_like mine
                              WHERE mine.content_item_id = c.id AND mine.account_id = :viewerAccountId) AS liked_by_me
                FROM mpe_content_item c JOIN mpe_account a ON a.id = c.author_account_id
                WHERE c.school_id = :schoolId AND c.status = 'PUBLISHED'
                """;
    }

    private PublishedContentRow mapPublished(ResultSet rs, int rowNum) throws SQLException {
        return new PublishedContentRow(rs.getLong("id"),
                rs.getObject("parent_content_id") == null ? null : rs.getLong("parent_content_id"),
                rs.getString("content_type"), rs.getString("title"), rs.getString("body"),
                rs.getString("author_name"), rs.getTimestamp("published_at").toInstant(),
                rs.getInt("like_count"), rs.getInt("comment_count"), rs.getBoolean("liked_by_me"));
    }

    private static ContentItem mapContent(ResultSet rs, int rowNum) throws SQLException {
        return new ContentItem(rs.getLong("id"), rs.getLong("school_id"), rs.getLong("author_account_id"),
                rs.getString("content_type"), rs.getString("title"), rs.getString("body"),
                rs.getObject("parent_content_id") == null ? null : rs.getLong("parent_content_id"),
                rs.getString("status"), rs.getTimestamp("created_at").toInstant(),
                rs.getTimestamp("updated_at").toInstant(), instant(rs.getTimestamp("published_at")),
                rs.getInt("version"));
    }

    private static ReviewTask mapTask(ResultSet rs, int rowNum) throws SQLException {
        Long reviewer = rs.getObject("reviewer_account_id") == null ? null : rs.getLong("reviewer_account_id");
        return new ReviewTask(rs.getLong("id"), rs.getLong("content_item_id"), rs.getLong("school_id"),
                rs.getString("status"), rs.getTimestamp("submitted_at").toInstant(), reviewer,
                rs.getString("decision_comment"), instant(rs.getTimestamp("reviewed_at")), rs.getInt("version"));
    }

    private static Instant instant(Timestamp timestamp) {
        return timestamp == null ? null : timestamp.toInstant();
    }
}
