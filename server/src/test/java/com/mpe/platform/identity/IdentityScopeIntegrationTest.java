package com.mpe.platform.identity;

import com.mpe.platform.identity.infrastructure.AccountRepository;
import com.mpe.platform.support.IntegrationTestSupport;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;

import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class IdentityScopeIntegrationTest extends IntegrationTestSupport {
    @Autowired
    private AccountRepository accountRepository;

    @Test
    void teacherOnlySeesAssignedClassAndParentOnlySeesBoundChild() throws Exception {
        LoginSession teacher1 = login("TEA12345", "12345678", "TEACHER");
        mockMvc.perform(get("/v1/teacher/classes").header(HttpHeaders.AUTHORIZATION, teacher1.bearer()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data", hasSize(1)))
                .andExpect(jsonPath("$.data[0].classCode").value("G7C2"))
                .andExpect(jsonPath("$.data[0].assignmentTypes").value("HEAD_TEACHER,SUBJECT"));

        LoginSession teacher2 = login("TEA67890", "12345678", "TEACHER");
        mockMvc.perform(get("/v1/teacher/classes").header(HttpHeaders.AUTHORIZATION, teacher2.bearer()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data", hasSize(1)))
                .andExpect(jsonPath("$.data[0].classCode").value("G7C1"));

        LoginSession parent = login("PAR12345", "1234567", "PARENT");
        mockMvc.perform(get("/v1/parent/children").header(HttpHeaders.AUTHORIZATION, parent.bearer()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data", hasSize(1)))
                .andExpect(jsonPath("$.data[0].name").value("马小薯"))
                .andExpect(jsonPath("$.data[0].classId").isNumber());
    }

    @Test
    void adminOnlySeesOwnSchoolAndCannotCallTeacherEndpoint() throws Exception {
        LoginSession admin = login("admin", "12345", "ADMIN");
        mockMvc.perform(get("/v1/admin/users").header(HttpHeaders.AUTHORIZATION, admin.bearer()))
                .andExpect(status().isOk())
                // 本校教职工与学生共 6 人；家长账号不属于某所学校，因此不应出现在本校用户列表中。
                .andExpect(jsonPath("$.data", hasSize(6)))
                .andExpect(jsonPath("$.data[*].loginName").value(org.hamcrest.Matchers.hasItem("TEA12345")))
                .andExpect(jsonPath("$.data[*].loginName").value(org.hamcrest.Matchers.not(
                        org.hamcrest.Matchers.hasItem("PAR12345"))));

        mockMvc.perform(get("/v1/teacher/classes").header(HttpHeaders.AUTHORIZATION, admin.bearer()))
                .andExpect(status().isForbidden());
    }

    @Test
    void multiRoleAccountCanOnlyUseTheRoleSelectedAtLogin() throws Exception {
        long studentAccountId = accountRepository.findByLoginName("STU12345").orElseThrow().id();
        accountRepository.assignRole(studentAccountId, accountRepository.roleId("ADMIN"));

        LoginSession asStudent = login("STU12345", "123456", "STUDENT");
        mockMvc.perform(get("/v1/student/homework").header(HttpHeaders.AUTHORIZATION, asStudent.bearer()))
                .andExpect(status().isOk());
        mockMvc.perform(get("/v1/admin/users").header(HttpHeaders.AUTHORIZATION, asStudent.bearer()))
                .andExpect(status().isForbidden());

        LoginSession asAdmin = login("STU12345", "123456", "ADMIN");
        mockMvc.perform(get("/v1/admin/users").header(HttpHeaders.AUTHORIZATION, asAdmin.bearer()))
                .andExpect(status().isOk());
        mockMvc.perform(get("/v1/student/homework").header(HttpHeaders.AUTHORIZATION, asAdmin.bearer()))
                .andExpect(status().isForbidden());
    }
}
