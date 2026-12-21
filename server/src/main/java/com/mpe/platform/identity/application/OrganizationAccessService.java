package com.mpe.platform.identity.application;

import com.mpe.platform.common.error.BusinessException;
import com.mpe.platform.common.error.ErrorCode;
import com.mpe.platform.identity.domain.IdentityModels.BoundChild;
import com.mpe.platform.identity.domain.IdentityModels.Guardian;
import com.mpe.platform.identity.domain.IdentityModels.Student;
import com.mpe.platform.identity.domain.IdentityModels.Teacher;
import com.mpe.platform.identity.infrastructure.OrganizationRepository;
import com.mpe.platform.identity.security.AuthPrincipal;
import org.springframework.stereotype.Service;

import java.time.Clock;
import java.time.Instant;

@Service
public class OrganizationAccessService {
    private final OrganizationRepository organizationRepository;
    private final Clock clock;

    public OrganizationAccessService(OrganizationRepository organizationRepository, Clock clock) {
        this.organizationRepository = organizationRepository;
        this.clock = clock;
    }

    public Teacher requireTeacher(AuthPrincipal principal) {
        requireRole(principal, "TEACHER");
        return organizationRepository.findTeacherByAccountId(principal.accountId())
                .orElseThrow(() -> new BusinessException(ErrorCode.FORBIDDEN, "当前账号缺少教师档案"));
    }

    public Student requireStudent(AuthPrincipal principal) {
        requireRole(principal, "STUDENT");
        return organizationRepository.findStudentByAccountId(principal.accountId())
                .orElseThrow(() -> new BusinessException(ErrorCode.FORBIDDEN, "当前账号缺少学生档案"));
    }

    public Guardian requireGuardian(AuthPrincipal principal) {
        requireRole(principal, "PARENT");
        return organizationRepository.findGuardianByAccountId(principal.accountId())
                .orElseThrow(() -> new BusinessException(ErrorCode.FORBIDDEN, "当前账号缺少家长档案"));
    }

    public Teacher requireTeacherAssignedToClass(AuthPrincipal principal, long classId) {
        Teacher teacher = requireTeacher(principal);
        if (!organizationRepository.isTeacherAssignedToClass(teacher.id(), classId, now())) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "只能访问当前任课或班主任范围内的班级");
        }
        return teacher;
    }

    public Teacher requireTeacherAssignedToClassSubject(AuthPrincipal principal, long classId, String subjectCode) {
        Teacher teacher = requireTeacher(principal);
        if (!organizationRepository.isTeacherAssignedToClassSubject(teacher.id(), classId, subjectCode, now())) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "只能访问自己在该班级任教学科的作业");
        }
        return teacher;
    }

    public Student requireStudentInClass(AuthPrincipal principal, long classId) {
        Student student = requireStudent(principal);
        if (!organizationRepository.isStudentInClass(student.id(), classId)) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "只能访问本人当前所在班级的数据");
        }
        return student;
    }

    public boolean isTeacherAssignedToClassSubject(long teacherId, long classId, String subjectCode) {
        return organizationRepository.isTeacherAssignedToClassSubject(teacherId, classId, subjectCode, now());
    }

    public BoundChild requireBoundChild(AuthPrincipal principal, long childId) {
        Guardian guardian = requireGuardian(principal);
        if (!organizationRepository.isGuardianBound(guardian.id(), childId, now())) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "只能查看已绑定并授权孩子的数据");
        }
        return organizationRepository.listBoundChildren(guardian.id(), now()).stream()
                .filter(child -> child.studentId() == childId)
                .findFirst()
                .orElseThrow(() -> new BusinessException(ErrorCode.FORBIDDEN, "只能查看已绑定并授权孩子的数据"));
    }

    public void requireAdmin(AuthPrincipal principal) {
        requireRole(principal, "ADMIN");
        if (principal.schoolId() == null) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "管理员账号未关联学校");
        }
    }

    public void requireRole(AuthPrincipal principal, String role) {
        if (principal == null || !principal.hasRole(role)) {
            throw new BusinessException(ErrorCode.FORBIDDEN);
        }
    }

    private Instant now() {
        return Instant.now(clock);
    }
}
