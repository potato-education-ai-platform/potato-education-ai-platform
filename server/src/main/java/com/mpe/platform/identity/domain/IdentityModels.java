package com.mpe.platform.identity.domain;

import java.time.Instant;
import java.util.List;

public final class IdentityModels {
    private IdentityModels() {
    }

    public record Account(
            long id,
            Long schoolId,
            String loginName,
            String passwordHash,
            String displayName,
            String status,
            int failedLoginCount,
            Instant lockedUntil,
            boolean mustChangePassword
    ) {
    }

    public record Session(
            long id,
            long accountId,
            String activeRole,
            String accessTokenHash,
            String refreshTokenHash,
            Instant accessExpiresAt,
            Instant refreshExpiresAt,
            Instant revokedAt,
            Long replacedBySessionId
    ) {
    }

    public record Teacher(long id, long accountId, long schoolId, String staffNo, String subjectCode, String title) {
    }

    public record Student(long id, long accountId, long schoolId, String studentNo) {
    }

    public record Guardian(long id, long accountId) {
    }

    public record TeacherClass(
            long id,
            String classCode,
            String className,
            String gradeCode,
            String subjectCodes,
            String assignmentTypes
    ) {
    }

    public record BoundChild(
            long studentId,
            String name,
            String studentNo,
            Long classId,
            String className,
            String schoolName
    ) {
    }

    public record UserSummary(
            long id,
            String loginName,
            String displayName,
            Long schoolId,
            String status,
            List<String> roles
    ) {
    }
}
