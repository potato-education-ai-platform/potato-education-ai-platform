package com.mpe.platform.analytics.api.dto;

import java.math.BigDecimal;
import java.time.Instant;

public record ReportView(
        long studentId,
        String studentName,
        String studentNo,
        int submittedCount,
        int reviewedCount,
        BigDecimal earnedTotal,
        BigDecimal possibleTotal,
        BigDecimal masteryRate,
        Instant generatedAt,
        int version
) {
}

