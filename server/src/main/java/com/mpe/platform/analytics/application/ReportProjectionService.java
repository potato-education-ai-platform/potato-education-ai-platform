package com.mpe.platform.analytics.application;

import com.mpe.platform.analytics.api.dto.ReportView;
import com.mpe.platform.analytics.infrastructure.ReportRepository;
import com.mpe.platform.analytics.infrastructure.ReportRepository.ReviewedFacts;
import com.mpe.platform.common.error.BusinessException;
import com.mpe.platform.common.error.ErrorCode;
import com.mpe.platform.identity.application.OrganizationAccessService;
import com.mpe.platform.identity.domain.IdentityModels.Student;
import com.mpe.platform.identity.security.AuthPrincipal;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.Instant;

@Service
public class ReportProjectionService {
    private static final BigDecimal HUNDRED = new BigDecimal("100");

    private final ReportRepository reportRepository;
    private final OrganizationAccessService access;
    private final Clock clock;

    public ReportProjectionService(ReportRepository reportRepository, OrganizationAccessService access, Clock clock) {
        this.reportRepository = reportRepository;
        this.access = access;
        this.clock = clock;
    }

    /**
     * 由 Outbox 消费者在复核完成后调用；允许重复执行，upsert 保证幂等，版本号表示重建次数。
     */
    @Transactional
    public void rebuildForStudent(long studentId) {
        long schoolId = reportRepository.findSchoolIdByStudentId(studentId)
                .orElseThrow(() -> new IllegalStateException("Student not found for report projection: " + studentId));
        int submittedCount = reportRepository.countSubmitted(studentId);
        ReviewedFacts facts = reportRepository.reviewedFacts(studentId);
        BigDecimal earned = facts.earnedTotal() == null ? BigDecimal.ZERO : facts.earnedTotal();
        BigDecimal possible = facts.possibleTotal() == null ? BigDecimal.ZERO : facts.possibleTotal();
        BigDecimal masteryRate = possible.compareTo(BigDecimal.ZERO) == 0
                ? BigDecimal.ZERO.setScale(2)
                : earned.multiply(HUNDRED).divide(possible, 2, RoundingMode.HALF_UP);
        reportRepository.upsert(schoolId, studentId, submittedCount, facts.reviewedCount(),
                earned, possible, masteryRate, Instant.now(clock));
    }

    @Transactional(readOnly = true)
    public ReportView studentReport(AuthPrincipal principal) {
        Student student = access.requireStudent(principal);
        return reportRepository.findByStudentId(student.id())
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "暂无学情报告，请等待教师完成复核"));
    }

    @Transactional(readOnly = true)
    public ReportView parentReport(AuthPrincipal principal, long childId) {
        access.requireBoundChild(principal, childId);
        return reportRepository.findByStudentId(childId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "暂无学情报告，请等待教师完成复核"));
    }
}

