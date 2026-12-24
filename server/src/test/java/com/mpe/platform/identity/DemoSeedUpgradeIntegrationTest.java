package com.mpe.platform.identity;

import com.mpe.platform.identity.infrastructure.DemoDataSeeder;
import com.mpe.platform.support.IntegrationTestSupport;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

class DemoSeedUpgradeIntegrationTest extends IntegrationTestSupport {
    private static final String DEMO_COURSE = "七年级数学：一次函数入门";

    @Autowired
    private JdbcTemplate jdbc;

    @Test
    void existingSeedDataIsUpgradedIdempotentlyWithoutReopeningChangedPasswords() throws Exception {
        // 模拟 v0.1.0 旧演示库：首次改密标记为 0，且还没有演示课程。
        jdbc.update("""
                UPDATE mpe_account SET must_change_password = 0
                WHERE login_name IN ('STU12345', 'TEA12345', 'PAR12345', 'admin')
                """);
        deleteDemoCourse();

        seeder.seedDemoData();

        assertThat(jdbc.queryForList("""
                SELECT must_change_password FROM mpe_account
                WHERE login_name IN ('STU12345', 'TEA12345', 'PAR12345', 'admin')
                """, Boolean.class)).containsOnly(true);
        assertDemoCourseCounts();

        // 幂等：重复执行不产生第二门课程、课时或选课。
        seeder.seedDemoData();
        assertDemoCourseCounts();

        // 已自行改过密码的账号不应被升级逻辑强制再次改密；仍使用初始密码的账号必须补标记。
        login("STU12345", "123456", "STUDENT");
        jdbc.update("""
                UPDATE mpe_account SET must_change_password = 0
                WHERE login_name IN ('TEA12345', 'PAR12345', 'admin')
                """);
        deleteDemoCourse();
        seeder.seedDemoData();

        assertThat(jdbc.queryForObject(
                "SELECT must_change_password FROM mpe_account WHERE login_name = 'STU12345'", Boolean.class))
                .isFalse();
        assertThat(jdbc.queryForList("""
                SELECT must_change_password FROM mpe_account
                WHERE login_name IN ('TEA12345', 'PAR12345', 'admin')
                """, Boolean.class)).containsOnly(true);
        assertDemoCourseCounts();
    }

    private void deleteDemoCourse() {
        List<Long> ids = jdbc.queryForList(
                "SELECT id FROM mpe_course WHERE title = ?", Long.class, DEMO_COURSE);
        for (Long id : ids) {
            jdbc.update("DELETE FROM mpe_course_enrollment WHERE course_id = ?", id);
            jdbc.update("DELETE FROM mpe_lesson WHERE course_id = ?", id);
            jdbc.update("DELETE FROM mpe_course WHERE id = ?", id);
        }
    }

    private void assertDemoCourseCounts() {
        Long courseId = jdbc.queryForObject(
                "SELECT id FROM mpe_course WHERE title = ? AND status = 'PUBLISHED' ORDER BY id LIMIT 1",
                Long.class, DEMO_COURSE);
        assertThat(jdbc.queryForObject(
                "SELECT COUNT(*) FROM mpe_lesson WHERE course_id = ?", Integer.class, courseId)).isEqualTo(2);
        assertThat(jdbc.queryForObject(
                "SELECT COUNT(*) FROM mpe_course_enrollment WHERE course_id = ?", Integer.class, courseId))
                .isEqualTo(2);
        assertThat(jdbc.queryForObject(
                "SELECT COUNT(*) FROM mpe_course WHERE title = ?", Integer.class, DEMO_COURSE)).isEqualTo(1);
    }
}
