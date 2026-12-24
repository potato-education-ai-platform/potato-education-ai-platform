package com.mpe.platform.bff;

import com.fasterxml.jackson.databind.JsonNode;
import com.mpe.platform.support.IntegrationTestSupport;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import java.util.Map;
import java.time.LocalDate;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class TeacherBffIntegrationTest extends IntegrationTestSupport {
    @Autowired
    private JdbcTemplate jdbc;

    @Test
    void teacherContextClassesProfileAnalyticsAndNoticePersistWithinAssignedClasses() throws Exception {
        LoginSession teacher = login("TEA12345", "12345678", "TEACHER");
        String bearer = teacher.bearer();
        MvcResult ctxResult = mockMvc.perform(get("/v1/bff/me/context").header("Authorization", bearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.role").value("teacher"))
                .andExpect(jsonPath("$.data.teacher.classes.length()").value(1))
                .andExpect(jsonPath("$.data.teacher.classes[0].name").value("七年级2班"))
                .andExpect(jsonPath("$.data.teacher.classes[0].label").value("七年级2班（班主任）"))
                .andReturn();
        JsonNode teacherCtx = objectMapper.readTree(ctxResult.getResponse().getContentAsString()).path("data").path("teacher");
        String classId = teacherCtx.path("classes").get(0).path("id").asText();
        assertThat(classId).isNotBlank();
        assertThat(teacherCtx.path("defaultClassId").asText()).isEqualTo(classId);

        // 真实班级/个人资料/学情/首页读模型。
        mockMvc.perform(get("/v1/bff/teacher/classes").param("classId", classId).header("Authorization", bearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.roster.length()").value(2))
                .andExpect(jsonPath("$.data.roster[?(@.name == '马小薯')].studentNo").value("20260702"))
                .andExpect(jsonPath("$.data.stats[0].value").value("2"))
                .andExpect(jsonPath("$.data.notices").isArray());
        // 同班另一位教师的作业/成绩不得进入当前教师名册聚合，且已批改状态必须用 REVIEWED。
        long teacherId = jdbc.queryForObject("SELECT id FROM mpe_teacher WHERE account_id = ?", Long.class,
                teacher.accountId());
        long teacher2Id = jdbc.queryForObject("""
                SELECT t.id FROM mpe_teacher t JOIN mpe_account a ON a.id = t.account_id
                WHERE a.login_name = 'TEA67890'
                """, Long.class);
        jdbc.update("""
                INSERT INTO mpe_teacher_assignment (teacher_id, class_id, subject_code, assignment_type)
                VALUES (?, ?, 'MATH', 'SUBJECT')
                """, teacher2Id, Long.parseLong(classId));
        long ownHomework = insertHomework(teacherId, Long.parseLong(classId), "本教师补测作业", "20.00");
        long otherHomework = insertHomework(teacher2Id, Long.parseLong(classId), "其他教师补测作业", "99.00");
        long student1 = jdbc.queryForObject("""
                SELECT s.id FROM mpe_student s JOIN mpe_account a ON a.id = s.account_id WHERE a.login_name = 'STU12345'
                """, Long.class);
        jdbc.update("""
                INSERT INTO mpe_submission (homework_id, student_id, status, content_text, submitted_at,
                    final_score, review_status) VALUES (?, ?, 'REVIEWED', '答案', NOW(6), 14.00, 'REVIEWED')
                """, ownHomework, student1);
        jdbc.update("""
                INSERT INTO mpe_submission (homework_id, student_id, status, content_text, submitted_at,
                    final_score, review_status) VALUES (?, ?, 'REVIEWED', '答案', NOW(6), 99.00, 'REVIEWED')
                """, otherHomework, student1);
        mockMvc.perform(get("/v1/bff/teacher/classes").param("classId", classId).header("Authorization", bearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.roster[?(@.name == '马小薯')].score").value("70.0"))
                .andExpect(jsonPath("$.data.roster[?(@.name == '马小薯')].submitRate").value(100));
        mockMvc.perform(get("/v1/bff/teacher/profile").header("Authorization", bearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.realName").value("王老师"))
                .andExpect(jsonPath("$.data.subject").value("数学"))
                .andExpect(jsonPath("$.data.liveRemind").value(true));
        mockMvc.perform(jsonPost("/v1/bff/teacher/profile/save", bearer, "teacher-profile-1",
                        Map.of("name", "王老师改", "subject", "数学", "liveRemind", false, "signature", "handwritten")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.profile.realName").value("王老师改"))
                .andExpect(jsonPath("$.data.profile.liveRemind").value(false));
        assertThat(jdbc.queryForObject("SELECT signature_mode FROM mpe_teacher_pref WHERE account_id = ?",
                String.class, teacher.accountId())).isEqualTo("handwritten");
        mockMvc.perform(get("/v1/bff/teacher/analytics").param("classId", classId).header("Authorization", bearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.stats.length()").value(4))
                .andExpect(jsonPath("$.data.distribution.length()").value(4))
                .andExpect(jsonPath("$.data.stats[?(@.label == '班级均分')].value").value("70.0"))
                .andExpect(jsonPath("$.data.distribution[1].label").value("及格"))
                .andExpect(jsonPath("$.data.distribution[1].value").value(1))
                .andExpect(jsonPath("$.data.warnings").isArray());

        // 首页未读通知是真实 DB 数据；待办完成态写入服务端并在回读生效。
        jdbc.update("""
                INSERT INTO mpe_notification (school_id, recipient_account_id, type, title, body)
                SELECT school_id, id, 'SYSTEM', '补测通知', '测试未读' FROM mpe_account WHERE id = ?
                """, teacher.accountId());
        mockMvc.perform(get("/v1/bff/teacher/home").header("Authorization", bearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.stats.length()").value(4))
                .andExpect(jsonPath("$.data.tasks[0].id").value("unread-notifications"))
                .andExpect(jsonPath("$.data.tasks[0].done").value(false));
        mockMvc.perform(jsonPost("/v1/bff/teacher/home/tasks", bearer, "teacher-task-1",
                        Map.of("id", "unread-notifications", "done", true)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.done").value(true));
        mockMvc.perform(get("/v1/bff/teacher/home").header("Authorization", bearer))
                .andExpect(jsonPath("$.data.tasks[0].done").value(true));

        // 班级公告真实持久化，其他班级参数越权拒绝。
        mockMvc.perform(jsonPost("/v1/bff/teacher/classes/notice", bearer, "teacher-notice-1",
                        Map.of("classId", classId, "klass", "七年级2班", "title", "补测公告", "body", "真实保存的班级公告")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.title").value("补测公告"))
                .andExpect(jsonPath("$.data.id").isNotEmpty());
        mockMvc.perform(get("/v1/bff/teacher/classes").param("classId", classId).header("Authorization", bearer))
                .andExpect(jsonPath("$.data.notices[0].title").value("补测公告"));
        Long otherClassId = jdbc.queryForObject("SELECT id FROM mpe_class WHERE class_code = 'G7C1'", Long.class);
        mockMvc.perform(get("/v1/bff/teacher/classes").param("classId", String.valueOf(otherClassId))
                        .header("Authorization", bearer))
                .andExpect(status().isForbidden());
        mockMvc.perform(jsonPost("/v1/bff/teacher/classes/notice", bearer, "teacher-notice-other",
                        Map.of("classId", String.valueOf(otherClassId), "title", "越权", "body", "不应写入")))
                .andExpect(status().isForbidden());
        mockMvc.perform(jsonPost("/v1/bff/teacher/analytics/export", bearer, "teacher-analytics-export-1",
                        Map.of("classId", classId)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.ok").value(true));

        // 备课/任务型作业/题库：真实创建教师自己的课程草稿后新建教案；作业仅标题/班级/截止等任务字段，不自动带题。
        jdbc.update("""
                INSERT INTO mpe_course (school_id, title, description, subject_code, grade_code, status,
                    created_by_account_id, version)
                SELECT school_id, '教师补测课程', 'BFF 测试课程', 'MATH', 'J7', 'DRAFT', account_id, 0
                FROM mpe_teacher WHERE id = ?
                """, teacherId);
        mockMvc.perform(get("/v1/bff/teacher/lessons").header("Authorization", bearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.courseOptions[0]").value("教师补测课程"))
                .andExpect(jsonPath("$.data.lessons").isArray());
        mockMvc.perform(jsonPost("/v1/bff/teacher/lessons/create", bearer, "teacher-lesson-1",
                        Map.of("course", "教师补测课程", "chapter", "第一单元", "name", "函数入门教案")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.lesson.title").value("函数入门教案"))
                .andExpect(jsonPath("$.data.lesson.chapters").value("第一单元"));
        assertThat(jdbc.queryForObject("""
                SELECT COUNT(*) FROM mpe_lesson l JOIN mpe_course c ON c.id = l.course_id
                WHERE c.title = '教师补测课程' AND l.title = '函数入门教案' AND l.chapter_name = '第一单元'
                """, Integer.class)).isEqualTo(1);
        String dueDay = LocalDate.now(java.time.ZoneId.of("Asia/Shanghai")).plusDays(3).toString();
        int homeworkBefore = jdbc.queryForObject("SELECT COUNT(*) FROM mpe_homework", Integer.class);
        // 当前前端新建表单不含题目：必须明确拒绝，不能发布学生永远无法提交/教师无法批改的无题 PUBLISHED 作业。
        mockMvc.perform(jsonPost("/v1/bff/teacher/homework/create", bearer, "teacher-hw-1",
                        Map.of("title", "补测任务型作业", "klass", "七年级2班", "type", "预习任务",
                                "deadline", dueDay, "note", "任务说明", "editingId", "")))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.message").value(org.hamcrest.Matchers.containsString("未包含题目")));
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM mpe_homework", Integer.class)).isEqualTo(homeworkBefore);
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM mpe_homework_question hq JOIN mpe_homework h ON h.id = hq.homework_id WHERE h.title = '补测任务型作业'", Integer.class)).isZero();
        mockMvc.perform(get("/v1/bff/teacher/homework").header("Authorization", bearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.items[?(@.title == '本教师补测作业')].title").value("本教师补测作业"));
        mockMvc.perform(get("/v1/bff/teacher/question-bank").header("Authorization", bearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.questions.length()").value(2))
                .andExpect(jsonPath("$.data.questions[0].type").value("解答"));
        String questionId = jdbc.queryForObject("SELECT CAST(id AS CHAR) FROM mpe_question ORDER BY id LIMIT 1", String.class);
        mockMvc.perform(jsonPost("/v1/bff/teacher/question-bank/basket", bearer, "teacher-basket-1",
                        Map.of("basket", java.util.List.of(Map.of("id", questionId, "type", "解答", "difficultyValue", 3)))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.basket.length()").value(1));
        mockMvc.perform(get("/v1/bff/teacher/question-bank").header("Authorization", bearer))
                .andExpect(jsonPath("$.data.basket[0].id").value(questionId));
        mockMvc.perform(jsonPost("/v1/bff/teacher/question-bank/paper", bearer, "teacher-paper-1",
                        Map.of("ids", java.util.List.of(questionId), "difficulty", "中等")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.count").value(1));

        // 社区：已发布帖子真实读取、点赞真实落库；发新话题经既有治理服务进入 PENDING_REVIEW。
        jdbc.update("""
                INSERT INTO mpe_content_item (school_id, author_account_id, content_type, title, body, status, published_at)
                SELECT school_id, id, 'POST', '补测教研帖', '补测正文', 'PUBLISHED', NOW(6)
                FROM mpe_account WHERE id = ?
                """, teacher.accountId());
        long postId = jdbc.queryForObject("SELECT id FROM mpe_content_item WHERE title = '补测教研帖'", Long.class);
        mockMvc.perform(get("/v1/bff/teacher/community").header("Authorization", bearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.posts[?(@.title == '补测教研帖')].likes").value(0));
        mockMvc.perform(jsonPost("/v1/bff/teacher/community/interact", bearer, "teacher-like-1",
                        Map.of("type", "like", "id", String.valueOf(postId), "on", true)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.liked").value(true))
                .andExpect(jsonPath("$.data.likes").value(1));
        mockMvc.perform(get("/v1/bff/teacher/community").header("Authorization", bearer))
                .andExpect(jsonPath("$.data.posts[?(@.title == '补测教研帖')].liked").value(true));
        mockMvc.perform(jsonPost("/v1/bff/teacher/community/interact", bearer, "teacher-mark-1",
                        Map.of("type", "mark", "id", String.valueOf(postId), "on", true)))
                .andExpect(status().isNotImplemented());
        mockMvc.perform(jsonPost("/v1/bff/teacher/community/topics", bearer, "teacher-topic-1",
                        Map.of("title", "待审核话题", "category", "教案分享", "body", "必须人工审核后发布")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.pendingReview").value(true));
        assertThat(jdbc.queryForObject("SELECT status FROM mpe_content_item WHERE title = '待审核话题'", String.class))
                .isEqualTo("PENDING_REVIEW");

        // 消息：只读空会话；班级广播真实写学生站内通知；私信/直播动作明确未接入。
        mockMvc.perform(get("/v1/bff/teacher/messages").header("Authorization", bearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.sessions").isEmpty())
                .andExpect(jsonPath("$.data.classOptions[0]").value("七年级2班"));
        mockMvc.perform(jsonPost("/v1/bff/teacher/messages/broadcast", bearer, "teacher-broadcast-1",
                        Map.of("classId", classId, "klass", "七年级2班", "content", "补测班级通知")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.recipientCount").value(2));
        assertThat(jdbc.queryForObject("""
                SELECT COUNT(*) FROM mpe_notification WHERE type = 'TEACHER_BROADCAST' AND body = '补测班级通知'
                """, Integer.class)).isEqualTo(2);
        mockMvc.perform(jsonPost("/v1/bff/teacher/messages/send", bearer, "teacher-message-1",
                        Map.of("sessionId", "s1", "text", "不会成功")))
                .andExpect(status().isNotImplemented());
        mockMvc.perform(get("/v1/bff/teacher/live").header("Authorization", bearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.online").value(0))
                .andExpect(jsonPath("$.data.quiz.options").isArray());
        mockMvc.perform(jsonPost("/v1/bff/teacher/live/quiz", bearer, "teacher-live-quiz-1",
                        Map.of("title", "直播答题", "answer", "A")))
                .andExpect(status().isNotImplemented());
        mockMvc.perform(jsonPost("/v1/bff/teacher/live/end", bearer, "teacher-live-end-1",
                        Map.of("title", "结束直播")))
                .andExpect(status().isNotImplemented());

        // 其他角色不能调用教师 BFF；家长 context 返回自己的已确认孩子。
        LoginSession student = login("STU12345", "123456", "STUDENT");
        mockMvc.perform(get("/v1/bff/teacher/home").header("Authorization", student.bearer()))
                .andExpect(status().isForbidden());
        LoginSession parent = login("PAR12345", "1234567", "PARENT");
        mockMvc.perform(get("/v1/bff/me/context").header("Authorization", parent.bearer()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.parent.children.length()").value(1))
                .andExpect(jsonPath("$.data.parent.children[0].name").value("马小薯"))
                .andExpect(jsonPath("$.data.parent.children[0].klass").value("七年级2班"));
    }

    private MockHttpServletRequestBuilder jsonPost(String path, String bearer, String idemKey, Object body)
            throws Exception {
        return post(path).header("Authorization", bearer).header("Idempotency-Key", idemKey)
                .contentType(MediaType.APPLICATION_JSON).content(objectMapper.writeValueAsString(body));
    }

    private long insertHomework(long teacherId, long classId, String title, String totalScore) {
        jdbc.update("""
                INSERT INTO mpe_homework (school_id, class_id, subject_code, title, due_at, status,
                    total_score, created_by_teacher_id, published_at)
                SELECT school_id, ?, 'MATH', ?, DATE_ADD(NOW(6), INTERVAL 1 DAY), 'PUBLISHED', ?, ?, NOW(6)
                FROM mpe_teacher WHERE id = ?
                """, classId, title, new java.math.BigDecimal(totalScore), teacherId, teacherId);
        return jdbc.queryForObject("SELECT id FROM mpe_homework WHERE title = ? AND created_by_teacher_id = ?",
                Long.class, title, teacherId);
    }
}
