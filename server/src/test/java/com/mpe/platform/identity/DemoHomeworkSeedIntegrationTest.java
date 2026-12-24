package com.mpe.platform.identity;

import com.mpe.platform.identity.infrastructure.DemoDataSeeder;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;

import static org.assertj.core.api.Assertions.assertThat;

@SpringBootTest(properties = "mpe.seed.demo-homework=true")
@ActiveProfiles("test")
class DemoHomeworkSeedIntegrationTest {
    @Autowired
    private Flyway flyway;
    @Autowired
    private DemoDataSeeder seeder;
    @Autowired
    private JdbcTemplate jdbc;

    @BeforeEach
    void reset() {
        flyway.clean();
        flyway.migrate();
        seeder.seedDemoData();
    }

    @Test
    void freshDemoAndUpgradedDemoGetOneIdempotentPublishableHomeworkForClassG7C2() {
        assertDemoHomework();

        // 重复 seed/启动升级不产生第二份作业或题目关联。
        seeder.seedDemoData();
        assertDemoHomework();

        // 旧演示库中已截止的演示作业在启动升级时顺延截止时间，不复制作业。
        long expiredId = demoHomeworkId();
        jdbc.update("UPDATE mpe_homework SET due_at = DATE_SUB(NOW(6), INTERVAL 1 DAY) WHERE id = ?", expiredId);
        seeder.seedDemoData();
        assertDemoHomework();

        // 同名但非演示描述的自建作业不属于种子，不应被顺延截止时间。
        jdbc.update("""
                INSERT INTO mpe_homework
                    (school_id, class_id, subject_code, title, description, due_at, status, total_score,
                     created_by_teacher_id, published_at)
                SELECT h.school_id, h.class_id, 'MATH', h.title, '教师自行创建的同名作业',
                       DATE_SUB(NOW(6), INTERVAL 1 DAY), 'OFFLINE', 10.00, h.created_by_teacher_id, NOW(6)
                FROM mpe_homework h WHERE h.id = ?
                """, demoHomeworkId());
        long customId = jdbc.queryForObject("SELECT id FROM mpe_homework WHERE description = '教师自行创建的同名作业'", Long.class);
        seeder.seedDemoData();
        assertThat(jdbc.queryForObject("SELECT due_at < NOW(6) FROM mpe_homework WHERE id = ?", Boolean.class, customId))
                .isTrue();
        jdbc.update("DELETE FROM mpe_homework WHERE id = ?", customId);

        // 模拟旧演示库缺失该作业；已有账号、题库和课程保持不动，升级仅重新补作业。
        long homeworkId = demoHomeworkId();
        jdbc.update("DELETE FROM mpe_homework_question WHERE homework_id = ?", homeworkId);
        jdbc.update("DELETE FROM mpe_homework WHERE id = ?", homeworkId);
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM mpe_homework WHERE title = ?", Integer.class,
                DemoDataSeeder.DEMO_HOMEWORK_TITLE)).isZero();
        seeder.seedDemoData();
        assertDemoHomework();
    }

    private void assertDemoHomework() {
        long homeworkId = demoHomeworkId();
        assertThat(jdbc.queryForObject("""
                SELECT COUNT(*) FROM mpe_homework WHERE title = ? AND class_id = (
                    SELECT id FROM mpe_class WHERE class_code = 'G7C2') AND subject_code = 'MATH'
                  AND status = 'PUBLISHED' AND total_score = 20.00 AND due_at > NOW(6)
                """, Integer.class, DemoDataSeeder.DEMO_HOMEWORK_TITLE)).isEqualTo(1);
        assertThat(jdbc.queryForObject(
                "SELECT COUNT(*) FROM mpe_homework_question WHERE homework_id = ? AND score = 10.00",
                Integer.class, homeworkId)).isEqualTo(2);
        assertThat(jdbc.queryForObject("""
                SELECT COUNT(DISTINCT hq.question_id) FROM mpe_homework_question hq
                JOIN mpe_question q ON q.id = hq.question_id
                WHERE hq.homework_id = ? AND q.subject_code = 'MATH'
                  AND (q.stem LIKE '若一次函数 y = 2x + 1%' OR q.stem LIKE '一次函数 y = -x + 3%')
                """, Integer.class, homeworkId)).isEqualTo(2);
    }

    private long demoHomeworkId() {
        return jdbc.queryForObject("SELECT id FROM mpe_homework WHERE title = ?",
                Long.class, DemoDataSeeder.DEMO_HOMEWORK_TITLE);
    }
}
