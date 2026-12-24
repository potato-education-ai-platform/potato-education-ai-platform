package com.mpe.platform.communication;

import com.fasterxml.jackson.databind.JsonNode;
import com.mpe.platform.support.IntegrationTestSupport;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MvcResult;

import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class CommunicationIntegrationTest extends IntegrationTestSupport {
    @Test
    void moderatedCommentsLikesAndNotificationInboxWorkEndToEnd() throws Exception {
        LoginSession student = login("STU12345", "123456", "STUDENT");
        LoginSession classmate = login("STU67890", "123456", "STUDENT");
        LoginSession admin = login("admin", "12345", "ADMIN");

        MvcResult created = perform(student, "/v1/content/submissions", "community-post-001",
                Map.of("contentType", "POST", "title", "社区通知与评论测试",
                        "body", "先审后发的社区帖子"))
                .andExpect(status().isOk()).andReturn();
        long postId = data(created).path("id").asLong();
        long postTask = data(created).path("reviewTaskId").asLong();
        assertThat(getData("/v1/community/posts", classmate)).isEmpty();
        mockMvc.perform(post("/v1/content/submissions")
                        .header(HttpHeaders.AUTHORIZATION, classmate.bearer())
                        .header("Idem-Key", "orphan-comment")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(
                                Map.of("contentType", "COMMENT", "body", "没有父帖的评论"))))
                .andExpect(status().isBadRequest());
        mockMvc.perform(post("/v1/content/submissions")
                        .header(HttpHeaders.AUTHORIZATION, classmate.bearer())
                        .header("Idem-Key", "post-with-parent")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("contentType", "POST",
                                "body", "帖子不能有父级", "parentContentId", postId))))
                .andExpect(status().isBadRequest());
        mockMvc.perform(post("/v1/content/submissions")
                        .header(HttpHeaders.AUTHORIZATION, classmate.bearer())
                        .header("Idem-Key", "comment-too-long")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("contentType", "COMMENT",
                                "body", "评".repeat(2001), "parentContentId", postId))))
                .andExpect(status().isBadRequest());
        mockMvc.perform(post("/v1/content/submissions")
                        .header(HttpHeaders.AUTHORIZATION, classmate.bearer())
                        .header("Idem-Key", "comment-on-unpublished-parent")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("contentType", "COMMENT",
                                "body", "不能评论尚未发布的帖子", "parentContentId", postId))))
                .andExpect(status().isNotFound());
        mockMvc.perform(post("/v1/community/posts/" + postId + "/comments")
                        .header(HttpHeaders.AUTHORIZATION, classmate.bearer())
                        .header("Idem-Key", "comment-on-pending")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("body", "还不能评论待审帖子"))))
                .andExpect(status().isNotFound());

        decide(admin, postTask, "APPROVE", "community-post-approve", "社区帖子允许发布");
        JsonNode posts = getData("/v1/community/posts?limit=10", classmate);
        assertThat(posts).hasSize(1);
        assertThat(posts.get(0).path("id").asLong()).isEqualTo(postId);
        assertThat(posts.get(0).path("likeCount").asInt()).isZero();
        assertThat(posts.get(0).path("commentCount").asInt()).isZero();

        // 审核结果产生作者收件通知；其他用户不能读或标记他人的通知。
        JsonNode notifications = getData("/v1/notifications", student);
        assertThat(notifications).hasSize(1);
        assertThat(notifications.get(0).path("type").asText()).isEqualTo("CONTENT_APPROVED");
        assertThat(notifications.get(0).path("resourceId").asText()).isEqualTo(String.valueOf(postId));
        long firstNotificationId = notifications.get(0).path("id").asLong();
        assertThat(getData("/v1/notifications/unread-count", student).path("count").asInt()).isEqualTo(1);
        assertThat(getData("/v1/notifications", classmate)).isEmpty();
        mockMvc.perform(post("/v1/notifications/" + firstNotificationId + "/read")
                        .header(HttpHeaders.AUTHORIZATION, classmate.bearer())
                        .header("Idem-Key", "not-owner-read"))
                .andExpect(status().isNotFound());

        // 评论写入必须带 Idem-Key，先进入 PENDING_REVIEW，审核前不出现在评论列表。
        mockMvc.perform(post("/v1/community/posts/" + postId + "/comments")
                        .header(HttpHeaders.AUTHORIZATION, classmate.bearer())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("body", "缺少幂等键"))))
                .andExpect(status().isBadRequest());
        MvcResult comment = perform(classmate, "/v1/community/posts/" + postId + "/comments",
                "community-comment-001", Map.of("body", "这是一条先审后发的评论"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.contentType").value("COMMENT"))
                .andExpect(jsonPath("$.data.status").value("PENDING_REVIEW"))
                .andExpect(jsonPath("$.data.parentContentId").value(postId))
                .andReturn();
        long commentId = data(comment).path("id").asLong();
        long commentTask = data(comment).path("reviewTaskId").asLong();
        assertThat(getData("/v1/community/posts/" + postId + "/comments", student)).isEmpty();
        assertThat(getData("/v1/community/posts", classmate).get(0).path("commentCount").asInt()).isZero();

        decide(admin, commentTask, "APPROVE", "community-comment-approve", "评论允许发布");
        JsonNode comments = getData("/v1/community/posts/" + postId + "/comments", student);
        assertThat(comments).hasSize(1);
        assertThat(comments.get(0).path("id").asLong()).isEqualTo(commentId);
        assertThat(comments.get(0).path("parentContentId").asLong()).isEqualTo(postId);
        assertThat(comments.get(0).path("body").asText()).isEqualTo("这是一条先审后发的评论");
        assertThat(comments.get(0).path("likeCount").asInt()).isZero();
        assertThat(comments.get(0).path("likedByMe").asBoolean()).isFalse();
        assertThat(getData("/v1/community/posts", student).get(0).path("commentCount").asInt()).isEqualTo(1);
        mockMvc.perform(post("/v1/content/submissions")
                        .header(HttpHeaders.AUTHORIZATION, student.bearer())
                        .header("Idem-Key", "reply-to-a-comment")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("contentType", "COMMENT",
                                "body", "评论只能挂在 POST 下", "parentContentId", commentId))))
                .andExpect(status().isNotFound());

        // 点赞自然幂等：重复赞仍是一条，取消后计数归零；不同用户看到各自的 likedByMe。
        mockMvc.perform(post("/v1/community/contents/" + commentId + "/likes")
                        .header(HttpHeaders.AUTHORIZATION, student.bearer())
                        .header("Idem-Key", "like-missing-body")
                        .contentType(MediaType.APPLICATION_JSON).content("{}"))
                .andExpect(status().isBadRequest());
        perform(student, "/v1/community/contents/" + commentId + "/likes", "like-comment-on",
                Map.of("liked", true)).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.liked").value(true))
                .andExpect(jsonPath("$.data.likeCount").value(1));
        perform(student, "/v1/community/contents/" + commentId + "/likes", "like-comment-on-again",
                Map.of("liked", true)).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.likeCount").value(1));
        assertThat(getData("/v1/community/posts/" + postId + "/comments", student)
                .get(0).path("likedByMe").asBoolean()).isTrue();
        assertThat(getData("/v1/community/posts/" + postId + "/comments", classmate)
                .get(0).path("likedByMe").asBoolean()).isFalse();
        perform(student, "/v1/community/contents/" + commentId + "/likes", "like-comment-off",
                Map.of("liked", false)).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.liked").value(false))
                .andExpect(jsonPath("$.data.likeCount").value(0));

        // 帖子作者和评论作者各自收到一条未读审核结果通知；分别验证单条已读/重放与全部已读。
        assertThat(getData("/v1/notifications/unread-count", student).path("count").asInt()).isEqualTo(1);
        assertThat(getData("/v1/notifications/unread-count", classmate).path("count").asInt()).isEqualTo(1);
        MvcResult marked = mockMvc.perform(post("/v1/notifications/" + firstNotificationId + "/read")
                        .header(HttpHeaders.AUTHORIZATION, student.bearer())
                        .header("Idem-Key", "notification-read-001"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.readAt").isNotEmpty()).andReturn();
        String readAt = data(marked).path("readAt").asText();
        MvcResult replay = mockMvc.perform(post("/v1/notifications/" + firstNotificationId + "/read")
                        .header(HttpHeaders.AUTHORIZATION, student.bearer())
                        .header("Idem-Key", "notification-read-001"))
                .andExpect(status().isOk()).andReturn();
        assertThat(data(replay).path("readAt").asText()).isEqualTo(readAt);
        assertThat(getData("/v1/notifications/unread-count", student).path("count").asInt()).isZero();
        assertThat(getData("/v1/notifications?unreadOnly=true", student)).isEmpty();
        mockMvc.perform(post("/v1/notifications/read-all")
                        .header(HttpHeaders.AUTHORIZATION, classmate.bearer())
                        .header("Idem-Key", "notification-read-all-001"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.updated").value(1));
        assertThat(getData("/v1/notifications/unread-count", classmate).path("count").asInt()).isZero();
        assertThat(getData("/v1/notifications?unreadOnly=true", classmate)).isEmpty();
    }

    private void decide(LoginSession admin, long taskId, String decision, String key, String comment)
            throws Exception {
        perform(admin, "/v1/admin/review/tasks/" + taskId + "/decision", key,
                Map.of("decision", decision, "comment", comment))
                .andExpect(status().isOk());
    }

    private org.springframework.test.web.servlet.ResultActions perform(LoginSession session, String path,
                                                                        String key, Object body) throws Exception {
        return mockMvc.perform(post(path)
                .header(HttpHeaders.AUTHORIZATION, session.bearer())
                .header("Idem-Key", key)
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(body)));
    }

    private JsonNode getData(String path, LoginSession session) throws Exception {
        MvcResult result = mockMvc.perform(get(path).header(HttpHeaders.AUTHORIZATION, session.bearer()))
                .andExpect(status().isOk()).andReturn();
        return data(result);
    }

    private JsonNode data(MvcResult result) throws Exception {
        return objectMapper.readTree(result.getResponse().getContentAsString()).path("data");
    }
}
