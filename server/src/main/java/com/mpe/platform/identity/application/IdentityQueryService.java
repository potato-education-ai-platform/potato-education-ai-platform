package com.mpe.platform.identity.application;

import com.mpe.platform.identity.api.dto.AccountView;
import com.mpe.platform.identity.domain.IdentityModels.Account;
import com.mpe.platform.identity.domain.IdentityModels.BoundChild;
import com.mpe.platform.identity.domain.IdentityModels.Guardian;
import com.mpe.platform.identity.domain.IdentityModels.Student;
import com.mpe.platform.identity.domain.IdentityModels.Teacher;
import com.mpe.platform.identity.domain.IdentityModels.TeacherClass;
import com.mpe.platform.identity.domain.IdentityModels.UserSummary;
import com.mpe.platform.identity.infrastructure.AccountRepository;
import com.mpe.platform.identity.infrastructure.OrganizationRepository;
import com.mpe.platform.identity.security.AuthPrincipal;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Instant;
import java.util.List;

@Service
public class IdentityQueryService {
    private final OrganizationAccessService access;
    private final OrganizationRepository organizationRepository;
    private final AccountRepository accountRepository;
    private final Clock clock;

    public IdentityQueryService(OrganizationAccessService access, OrganizationRepository organizationRepository,
                                AccountRepository accountRepository, Clock clock) {
        this.access = access;
        this.organizationRepository = organizationRepository;
        this.accountRepository = accountRepository;
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    public List<TeacherClass> teacherClasses(AuthPrincipal principal) {
        Teacher teacher = access.requireTeacher(principal);
        return organizationRepository.listAssignedClasses(teacher.id(), Instant.now(clock));
    }

    @Transactional(readOnly = true)
    public List<BoundChild> parentChildren(AuthPrincipal principal) {
        Guardian guardian = access.requireGuardian(principal);
        return organizationRepository.listBoundChildren(guardian.id(), Instant.now(clock));
    }

    @Transactional(readOnly = true)
    public List<UserSummary> schoolUsers(AuthPrincipal principal) {
        access.requireAdmin(principal);
        return accountRepository.findBySchoolId(principal.schoolId()).stream()
                .map(this::summary)
                .toList();
    }

    private UserSummary summary(Account account) {
        return new UserSummary(account.id(), account.loginName(), account.displayName(), account.schoolId(),
                account.status(), accountRepository.findRoleCodes(account.id()));
    }
}

