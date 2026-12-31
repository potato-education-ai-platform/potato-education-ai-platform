package com.mpe.platform.bff;

import com.mpe.platform.support.IntegrationTestSupport;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class StudentBffIntegrationTest extends IntegrationTestSupport {
    @Autowired
    private JdbcTemplate jdbc;

    @Test
    void studentProfileHomeCoursesClassroomNotesAndUnbindUseOwnRealData() throws Exception {
        LoginSession student = login("STU12345", "123456", "STUDENT");
        String bearer = student.bearer();

        mockMvc.perform(get("/v1/bff/student/profile").header("Authorization", bearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.basic.name").value("马小薯"))
                .andExpect(jsonPath("$.data.basic.studentNo").value("20260702"))
                .andExpect(jsonPath("$.data.basic.klass").value("七年级2班"))
                .andExpect(jsonPath("$.data.basic.parent").value(org.hamcrest.Matchers.containsString("马妈妈")))
                .andExpect(jsonPath("$.data.classes.length()").value(1))
                .andExpect(jsonPath("$.data.goalSettings.minutes").value(30))
                .andExpect(jsonPath("$.data.unbound").value(false));
        mockMvc.perform(jsonPost("/v1/bff/student/profile", bearer, "student-pref-1",
                        Map.of("eyeCare", false, "notify", false, "remindTime", "20:15",
                                "difficulty", "较难", "goalMinutes", 45)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.profile.prefs.eyeCare").value(false))
                .andExpect(jsonPath("$.data.profile.prefs.remindTime").value("20:15"))
                .andExpect(jsonPath("$.data.profile.goalSettings.minutes").value(45));
        assertThat(jdbc.queryForObject("SELECT goal_minutes FROM mpe_student_pref WHERE account_id = ?",
                Integer.class, student.accountId())).isEqualTo(45);
        mockMvc.perform(jsonPost("/v1/bff/student/profile", bearer, "student-name-1",
                        Map.of("name", "马小薯改")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.profile.basic.name").value("马小薯改"));
        mockMvc.perform(jsonPost("/v1/bff/student/profile", bearer, "student-class-1",
                        Map.of("klass", "七年级1班")))
                .andExpect(status().isForbidden());
        mockMvc.perform(jsonPost("/v1/bff/student/profile", bearer, "student-phone-1",
                        Map.of("phone", "13800138000")))
                .andExpect(status().isUnprocessableEntity());

        // 演示种子自带最小课程/课时/选课，首页今日课程和课程列表不再为空。
        mockMvc.perform(get("/v1/bff/student/home").header("Authorization", bearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.todayCourse.title").value("七年级数学：一次函数入门"))
                .andExpect(jsonPath("$.data.todayCourse.progress").value(0))
                .andExpect(jsonPath("$.data.todayCourse.total").value(2))
                .andExpect(jsonPath("$.data.metrics.length()").value(4))
                .andExpect(jsonPath("$.data.metrics[0].value").value("1"))
                .andExpect(jsonPath("$.data.tasks").isEmpty())
                .andExpect(jsonPath("$.data.aiAssistant.actionRoute").value("/student/ai"));
        mockMvc.perform(get("/v1/bff/student/courses").header("Authorization", bearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.list.length()").value(1))
                .andExpect(jsonPath("$.data.list[0].title").value("七年级数学：一次函数入门"))
                .andExpect(jsonPath("$.data.list[0].enrolled").value(true));

        // 插入一个真实发布课程（两个课时）并给当前学生选课。
        long teacherAccount = jdbc.queryForObject("SELECT id FROM mpe_account WHERE login_name = 'TEA12345'", Long.class);
        jdbc.update("""
                INSERT INTO mpe_course (school_id, title, description, subject_code, grade_code, status,
                    created_by_account_id, published_at, version)
                VALUES (1, '学生补测课程', '课程说明', 'MATH', 'G7', 'PUBLISHED', ?, NOW(6), 0)
                """, teacherAccount);
        long courseId = jdbc.queryForObject("SELECT id FROM mpe_course WHERE title = '学生补测课程'", Long.class);
        jdbc.update("""
                INSERT INTO mpe_lesson (course_id, lesson_no, title, content_text, duration_seconds)
                VALUES (?, 1, '第一课时', '第一课时真实内容', 180), (?, 2, '第二课时', '第二课时内容', 240)
                """, courseId, courseId);
        long studentId = jdbc.queryForObject("""
                SELECT s.id FROM mpe_student s JOIN mpe_account a ON a.id = s.account_id WHERE a.login_name = 'STU12345'
                """, Long.class);
        jdbc.update("INSERT INTO mpe_course_enrollment (course_id, student_id) VALUES (?, ?)", courseId, studentId);
        mockMvc.perform(get("/v1/bff/student/courses").header("Authorization", bearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.list.length()").value(2))
                .andExpect(jsonPath("$.data.list[1].title").value("学生补测课程"))
                .andExpect(jsonPath("$.data.list[1].lessons").value(2))
                .andExpect(jsonPath("$.data.list[1].enrolled").value(true))
                .andExpect(jsonPath("$.data.list[1].action").value("继续学习"));
        mockMvc.perform(get("/v1/bff/student/home").header("Authorization", bearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.todayCourse.title").value("七年级数学：一次函数入门"))
                .andExpect(jsonPath("$.data.todayCourse.progress").value(0));
        mockMvc.perform(get("/v1/bff/student/course-detail").param("id", String.valueOf(courseId))
                        .header("Authorization", bearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.title").value("学生补测课程"))
                .andExpect(jsonPath("$.data.category").value("数学"))
                .andExpect(jsonPath("$.data.teacher.name").value("王老师"))
                .andExpect(jsonPath("$.data.chapters[0].lessons.length()").value(2))
                .andExpect(jsonPath("$.data.chapters[0].lessons[0].state").value("playing"))
                .andExpect(jsonPath("$.data.chapters[0].lessons[1].state").value("locked"));
        mockMvc.perform(get("/v1/bff/student/course-detail").param("id", "999999").header("Authorization", bearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.empty").value(true))
                .andExpect(jsonPath("$.data.reason").value("course-not-found"));
        mockMvc.perform(get("/v1/bff/student/classroom").header("Authorization", bearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.courseTitle").value("学生补测课程"))
                .andExpect(jsonPath("$.data.lessonNo").value(1))
                .andExpect(jsonPath("$.data.lessonTitle").value("第一课时"))
                .andExpect(jsonPath("$.data.summary[0].text").value("第一课时真实内容"));
        mockMvc.perform(jsonPost("/v1/bff/student/classroom/notes", bearer, "student-note-1",
                        Map.of("courseTitle", "学生补测课程", "lessonNo", 1, "text", "我的课堂笔记")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.updatedAt").isNotEmpty());
        mockMvc.perform(get("/v1/bff/student/classroom").header("Authorization", bearer))
                .andExpect(jsonPath("$.data.note").value("我的课堂笔记"));
        mockMvc.perform(jsonPost("/v1/bff/student/classroom/notes", bearer, "student-note-bad",
                        Map.of("courseTitle", "不存在课程", "lessonNo", 1, "text", "不应保存")))
                .andExpect(status().isNotFound());

        // 课表/考勤无真实数据源为空，请假申请真实落库并回读。
        mockMvc.perform(get("/v1/bff/student/schedule").header("Authorization", bearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.stats.length()").value(4))
                .andExpect(jsonPath("$.data.periods").isEmpty())
                .andExpect(jsonPath("$.data.leaves").isEmpty());
        mockMvc.perform(jsonPost("/v1/bff/student/leave", bearer, "student-leave-bad",
                        Map.of("type", "病假", "date", "not-a-date", "reason", "测试")))
                .andExpect(status().isBadRequest());
        String leaveDate = java.time.LocalDate.now(java.time.ZoneId.of("Asia/Shanghai")).plusDays(2).toString();
        mockMvc.perform(jsonPost("/v1/bff/student/leave", bearer, "student-leave-1",
                        Map.of("type", "病假", "date", leaveDate, "reason", "感冒休息")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.leave.status").value("待审批"))
                .andExpect(jsonPath("$.data.leave.id").isNotEmpty());
        mockMvc.perform(jsonPost("/v1/bff/student/leave", bearer, "student-leave-dup",
                        Map.of("type", "病假", "date", leaveDate, "reason", "重复申请")))
                .andExpect(status().isConflict());
        mockMvc.perform(jsonPost("/v1/bff/student/leave", bearer, "student-leave-past",
                        Map.of("type", "病假", "date", "2020-01-01", "reason", "过去日期")))
                .andExpect(status().isBadRequest());
        mockMvc.perform(get("/v1/bff/student/schedule").header("Authorization", bearer))
                .andExpect(jsonPath("$.data.leaves[0].type").value("病假"))
                .andExpect(jsonPath("$.data.leaves[0].date").value(leaveDate))
                .andExpect(jsonPath("$.data.leaves[0].status").value("待审批"));
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM mpe_student_leave WHERE student_id = ?",
                Integer.class, studentId)).isEqualTo(1);
        mockMvc.perform(get("/v1/bff/student/growth").header("Authorization", bearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.stats.length()").value(4))
                .andExpect(jsonPath("$.data.radar").isArray())
                .andExpect(jsonPath("$.data.medals").isArray())
                .andExpect(jsonPath("$.data.comment").isNotEmpty());
        mockMvc.perform(get("/v1/bff/student/tools").header("Authorization", bearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.list.length()").value(6))
                .andExpect(jsonPath("$.data.list[0].key").value("calc"));
        mockMvc.perform(get("/v1/bff/student/explore").header("Authorization", bearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.topics").isEmpty())
                .andExpect(jsonPath("$.data.banner.title").value("探索内容尚未接入"));
        jdbc.update("""
                INSERT INTO mpe_content_item (school_id, author_account_id, content_type, title, body, status, published_at)
                SELECT school_id, id, 'POST', 'BFF社区真实帖', '来自已发布治理内容的帖子正文', 'PUBLISHED', NOW(6)
                FROM mpe_account WHERE login_name = 'TEA12345'
                """);
        long communityPostId = jdbc.queryForObject("SELECT id FROM mpe_content_item WHERE title = 'BFF社区真实帖'", Long.class);
        mockMvc.perform(get("/v1/bff/student/community").header("Authorization", bearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.chips.length()").value(2))
                .andExpect(jsonPath("$.data.posts.length()").value(1))
                .andExpect(jsonPath("$.data.posts[0].title").value("BFF社区真实帖"))
                .andExpect(jsonPath("$.data.posts[0].cat").value("campus"))
                .andExpect(jsonPath("$.data.posts[0].catLabel").value("校园动态"))
                .andExpect(jsonPath("$.data.posts[0].likes").value(0))
                .andExpect(jsonPath("$.data.groups").isEmpty())
                .andExpect(jsonPath("$.data.stars").isEmpty())
                .andExpect(jsonPath("$.data.reportReasons").isEmpty());
        mockMvc.perform(jsonPost("/v1/bff/student/community/like", bearer, "student-community-like-1",
                        Map.of("postId", String.valueOf(communityPostId), "on", true)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.liked").value(true))
                .andExpect(jsonPath("$.data.likes").value(1));
        mockMvc.perform(get("/v1/bff/student/community").header("Authorization", bearer))
                .andExpect(jsonPath("$.data.posts[0].liked").value(true))
                .andExpect(jsonPath("$.data.posts[0].likes").value(1));
        mockMvc.perform(jsonPost("/v1/bff/student/community/like", bearer, "student-community-unlike-1",
                        Map.of("postId", String.valueOf(communityPostId), "on", false)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.liked").value(false))
                .andExpect(jsonPath("$.data.likes").value(0));
        mockMvc.perform(jsonPost("/v1/bff/student/community/save", bearer, "student-community-save-1",
                        Map.of("postId", "p1")))
                .andExpect(status().isNotImplemented());
        mockMvc.perform(jsonPost("/v1/bff/student/community/groups/join", bearer, "student-community-group-1",
                        Map.of("groupId", "g1")))
                .andExpect(status().isNotImplemented());
        mockMvc.perform(jsonPost("/v1/bff/student/community/posts", bearer, "student-community-post-1",
                        Map.of("title", "不会发布", "body", "不会保存", "cat", "note", "tags", java.util.List.of())))
                .andExpect(status().isNotImplemented());
        mockMvc.perform(jsonPost("/v1/bff/student/community/reports", bearer, "student-community-report-1",
                        Map.of("postId", "p1", "reason", "不实信息", "detail", "不会举报")))
                .andExpect(status().isNotImplemented());
        mockMvc.perform(get("/v1/bff/student/messages").header("Authorization", bearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.contacts").isEmpty())
                .andExpect(jsonPath("$.data.notices").isEmpty())
                .andExpect(jsonPath("$.data.threads").isEmpty())
                .andExpect(jsonPath("$.data.quickReplies").isEmpty())
                .andExpect(jsonPath("$.data.message.title").value("消息服务尚未接入"));
        mockMvc.perform(jsonPost("/v1/bff/student/messages/send", bearer, "student-message-send-1",
                        Map.of("contactId", "c1", "text", "不会发送")))
                .andExpect(status().isNotImplemented());
        mockMvc.perform(get("/v1/bff/student/live").header("Authorization", bearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.empty").value(true))
                .andExpect(jsonPath("$.data.reason").value("live-not-connected"));
        mockMvc.perform(get("/v1/bff/student/portfolio").header("Authorization", bearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.chips.length()").value(5))
                .andExpect(jsonPath("$.data.metrics").isEmpty())
                .andExpect(jsonPath("$.data.records").isEmpty())
                .andExpect(jsonPath("$.data.term").value("暂无成长档案数据"));
        Long homeworkClass = jdbc.queryForObject("""
                SELECT class_id FROM mpe_class_student WHERE student_id = ? AND left_at IS NULL ORDER BY id DESC LIMIT 1
                """, Long.class, studentId);
        Long homeworkTeacher = jdbc.queryForObject("""
                SELECT t.id FROM mpe_teacher t JOIN mpe_account a ON a.id = t.account_id WHERE a.login_name = 'TEA12345'
                """, Long.class);
        jdbc.update("""
                INSERT INTO mpe_homework (school_id, class_id, subject_code, title, description, due_at, status,
                    total_score, created_by_teacher_id, published_at)
                VALUES (1, ?, 'MATH', 'BFF真实作业', '来自真实assessment作业表', DATE_ADD(NOW(6), INTERVAL 2 DAY),
                    'PUBLISHED', 10.00, ?, NOW(6))
                """, homeworkClass, homeworkTeacher);
        long bffHomeworkId = jdbc.queryForObject(
                "SELECT id FROM mpe_homework WHERE title = 'BFF真实作业'", Long.class);
        mockMvc.perform(get("/v1/bff/student/homework").header("Authorization", bearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.unavailable").doesNotExist())
                .andExpect(jsonPath("$.data.submissionUnavailable").doesNotExist())
                .andExpect(jsonPath("$.data.submissionAvailable").value(true))
                .andExpect(jsonPath("$.data.todo.length()").value(1))
                .andExpect(jsonPath("$.data.todo[0].title").value("BFF真实作业"))
                .andExpect(jsonPath("$.data.todo[0].subject").value("数学"))
                .andExpect(jsonPath("$.data.todo[0].subjectKey").value("math"))
                .andExpect(jsonPath("$.data.todo[0].deadline").isNotEmpty())
                .andExpect(jsonPath("$.data.todo[0].deadlineAt").isNotEmpty())
                .andExpect(jsonPath("$.data.todo[0].questions").isArray())
                .andExpect(jsonPath("$.data.submitted").isEmpty())
                .andExpect(jsonPath("$.data.graded").isEmpty())
                .andExpect(jsonPath("$.data.exam.title").value("在线考试尚未接入"))
                .andExpect(jsonPath("$.data.stats.length()").value(4))
                .andExpect(jsonPath("$.data.subjects.length()").value(2))
                .andExpect(jsonPath("$.data.submitFlow.supported").value(true))
                .andExpect(jsonPath("$.data.submitFlow.scope.maxAnswers").value(200))
                .andExpect(jsonPath("$.data.submitFlow.scope.modes[0]").value("逐题在线作答"));
        mockMvc.perform(jsonPost("/v1/bff/student/homework/submit", bearer, "student-homework-submit-1",
                        Map.of("homeworkId", String.valueOf(bffHomeworkId), "files", java.util.List.of(
                                Map.of("name", "paper.pdf", "size", 100, "type", "application/pdf")))))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("MPE-03-001"))
                .andExpect(jsonPath("$.message").value(org.hamcrest.Matchers.containsString("文件/图片上传尚未接入")));
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM mpe_submission", Integer.class)).isZero();
        mockMvc.perform(jsonPost("/v1/bff/student/homework/withdraw", bearer, "student-homework-withdraw-1",
                        Map.of("homeworkId", String.valueOf(bffHomeworkId))))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("MPE-03-404"));
        mockMvc.perform(get("/v1/bff/student/practice").header("Authorization", bearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.unavailable").value(true))
                .andExpect(jsonPath("$.data.entries").isEmpty())
                .andExpect(jsonPath("$.data.weak").isEmpty())
                .andExpect(jsonPath("$.data.weekBars").isEmpty())
                .andExpect(jsonPath("$.data.bank").isEmpty())
                .andExpect(jsonPath("$.data.accuracy.value").value(0));

        LoginSession teacher = login("TEA12345", "12345678", "TEACHER");
        mockMvc.perform(get("/v1/bff/student/profile").header("Authorization", teacher.bearer()))
                .andExpect(status().isForbidden());
        mockMvc.perform(jsonPost("/v1/bff/student/unbind", bearer, "student-unbind-1", Map.of()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.profile.unbound").value(true))
                .andExpect(jsonPath("$.data.profile.basic.parent").value("未绑定家长"));
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM mpe_guardian_student_binding WHERE student_id = ? AND status = 'ACTIVE'",
                Integer.class, studentId)).isZero();
    }

    private MockHttpServletRequestBuilder jsonPost(String path, String bearer, String idemKey, Object body)
            throws Exception {
        return post(path).header("Authorization", bearer).header("Idempotency-Key", idemKey)
                .contentType(MediaType.APPLICATION_JSON).content(objectMapper.writeValueAsString(body));
    }
}
