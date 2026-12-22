package com.mpe.platform.bff;

import com.mpe.platform.support.IntegrationTestSupport;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;

import java.time.LocalDate;
import java.time.ZoneId;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class ParentBffIntegrationTest extends IntegrationTestSupport {
    @Autowired
    private JdbcTemplate jdbc;

    @Test
    void parentOnlyReadsBoundChildrenAndCanSubmitRealLeave() throws Exception {
        LoginSession parent = login("PAR12345", "1234567", "PARENT");
        String bearer = parent.bearer();
        long ownChild = jdbc.queryForObject("""
                SELECT s.id FROM mpe_student s JOIN mpe_account a ON a.id = s.account_id WHERE a.login_name = 'STU12345'
                """, Long.class);
        long otherChild = jdbc.queryForObject("""
                SELECT s.id FROM mpe_student s JOIN mpe_account a ON a.id = s.account_id WHERE a.login_name = 'STU67890'
                """, Long.class);

        mockMvc.perform(get("/v1/bff/parent/children").param("childId", String.valueOf(ownChild))
                        .header("Authorization", bearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.childId").value(String.valueOf(ownChild)))
                .andExpect(jsonPath("$.data.childName").value("马小薯"))
                .andExpect(jsonPath("$.data.children.length()").value(1))
                .andExpect(jsonPath("$.data.children[0].id").value(String.valueOf(ownChild)))
                .andExpect(jsonPath("$.data.children[0].klass").value("七年级2班"))
                .andExpect(jsonPath("$.data.children[0].school").value("马铃薯中学"))
                .andExpect(jsonPath("$.data.pendingChildren").isEmpty())
                .andExpect(jsonPath("$.data.guardians").isEmpty())
                .andExpect(jsonPath("$.data.scopeNote").value(org.hamcrest.Matchers.containsString("尚未接入")));
        mockMvc.perform(get("/v1/bff/parent/home").param("childId", String.valueOf(ownChild))
                        .header("Authorization", bearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.childName").value("马小薯"))
                .andExpect(jsonPath("$.data.stats.length()").value(3))
                .andExpect(jsonPath("$.data.todayTimeline").isEmpty())
                .andExpect(jsonPath("$.data.homeworkFeed").isEmpty())
                .andExpect(jsonPath("$.data.aiBrief.text").value(org.hamcrest.Matchers.containsString("暂无足够")))
                .andExpect(jsonPath("$.data.leaveRecords").isEmpty());
        mockMvc.perform(get("/v1/bff/parent/report").param("childId", String.valueOf(ownChild))
                        .param("range", "bogus").header("Authorization", bearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.range").value("term"))
                .andExpect(jsonPath("$.data.ranges.length()").value(1))
                .andExpect(jsonPath("$.data.ranges[0].label").value("累计"))
                .andExpect(jsonPath("$.data.stats.length()").value(4))
                .andExpect(jsonPath("$.data.stats[0].label").value("累计已完成课时"))
                .andExpect(jsonPath("$.data.bars").isEmpty())
                .andExpect(jsonPath("$.data.radar").isEmpty())
                .andExpect(jsonPath("$.data.exams").isEmpty())
                .andExpect(jsonPath("$.data.adviceGenerated").value(false));
        mockMvc.perform(get("/v1/bff/parent/schedule").param("childId", String.valueOf(ownChild))
                        .header("Authorization", bearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.days.length()").value(5))
                .andExpect(jsonPath("$.data.timetable").isEmpty())
                .andExpect(jsonPath("$.data.attendance.tag").value("未接入"))
                .andExpect(jsonPath("$.data.leaveRecords").isEmpty());

        // 别人的孩子、未知孩子、缺失 childId 都只返回空，不泄露数据。
        for (String badChild : new String[]{String.valueOf(otherChild), "999999", ""}) {
            mockMvc.perform(get("/v1/bff/parent/home").param("childId", badChild).header("Authorization", bearer))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.data.empty").value(true));
        }
        mockMvc.perform(get("/v1/bff/parent/home").header("Authorization", bearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.empty").value(true));

        String leaveDate = LocalDate.now(ZoneId.of("Asia/Shanghai")).plusDays(3).toString();
        mockMvc.perform(jsonPost("/v1/bff/parent/leave", bearer, "parent-leave-other",
                        Map.of("childId", String.valueOf(otherChild), "type", "病假", "date", leaveDate, "reason", "不应成功")))
                .andExpect(status().isForbidden());
        mockMvc.perform(jsonPost("/v1/bff/parent/leave", bearer, "parent-leave-past",
                        Map.of("childId", String.valueOf(ownChild), "type", "病假", "date", "2020-01-01", "reason", "过去日期")))
                .andExpect(status().isBadRequest());
        mockMvc.perform(jsonPost("/v1/bff/parent/leave", bearer, "parent-leave-1",
                        Map.of("childId", String.valueOf(ownChild), "type", "病假", "date", leaveDate, "reason", "家长代为请假")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.leave.status").value("待审批"))
                .andExpect(jsonPath("$.data.leave.id").isNotEmpty());
        mockMvc.perform(jsonPost("/v1/bff/parent/leave", bearer, "parent-leave-dup",
                        Map.of("childId", String.valueOf(ownChild), "type", "病假", "date", leaveDate, "reason", "重复申请")))
                .andExpect(status().isConflict());
        mockMvc.perform(get("/v1/bff/parent/schedule").param("childId", String.valueOf(ownChild))
                        .header("Authorization", bearer))
                .andExpect(jsonPath("$.data.leaveRecords[0].type").value("病假"))
                .andExpect(jsonPath("$.data.leaveRecords[0].date").value(leaveDate))
                .andExpect(jsonPath("$.data.leaveRecords[0].status").value("待审批"));
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM mpe_student_leave WHERE student_id = ?",
                Integer.class, ownChild)).isEqualTo(1);
        // 即使绕过服务的预检查，数据库唯一约束也必须兜底阻止第二条同学生同日 PENDING。
        assertThatThrownBy(() -> jdbc.update("""
                INSERT INTO mpe_student_leave (student_id, school_id, leave_type, leave_date, reason, status)
                VALUES (?, 1, '事假', ?, '绕过服务预检查的重复申请', 'PENDING')
                """, ownChild, java.sql.Date.valueOf(leaveDate)))
                .isInstanceOf(org.springframework.dao.DataIntegrityViolationException.class);

        LoginSession teacher = login("TEA12345", "12345678", "TEACHER");
        mockMvc.perform(get("/v1/bff/parent/home").param("childId", String.valueOf(ownChild))
                        .header("Authorization", teacher.bearer()))
                .andExpect(status().isForbidden());

        // 解绑后（revoked_at <= now）再次访问应立刻为空态。
        jdbc.update("UPDATE mpe_guardian_student_binding SET status='REVOKED', revoked_at=NOW(6) WHERE student_id = ?", ownChild);
        mockMvc.perform(get("/v1/bff/parent/home").param("childId", String.valueOf(ownChild))
                        .header("Authorization", bearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.empty").value(true));
    }

    private org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder jsonPost(
            String path, String bearer, String idemKey, Object body) throws Exception {
        return post(path).header("Authorization", bearer).header("Idempotency-Key", idemKey)
                .contentType(MediaType.APPLICATION_JSON).content(objectMapper.writeValueAsString(body));
    }
}
