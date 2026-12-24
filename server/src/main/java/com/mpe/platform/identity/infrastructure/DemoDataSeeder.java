package com.mpe.platform.identity.infrastructure;

import com.mpe.platform.common.config.SeedProperties;
import com.mpe.platform.common.persistence.Db;
import com.mpe.platform.identity.domain.IdentityModels.Account;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
/**
 * 仅用于本地演示/自动化测试的虚构数据；生产环境设置 MPE_SEED_ENABLED=false。
 */
@Component
@ConditionalOnProperty(prefix = "mpe.seed", name = "enabled", havingValue = "true")
public class DemoDataSeeder implements ApplicationRunner {
    static final String DEMO_COURSE_TITLE = "七年级数学：一次函数入门";
    public static final String DEMO_HOMEWORK_TITLE = "一次函数巩固练习（演示）";
    static final String DEMO_HOMEWORK_DESCRIPTION = "用 10 分钟完成两道一次函数基础题；提交后可在老师批改前撤回重交。";
    private static final List<DemoCredential> DEMO_CREDENTIALS = List.of(
            new DemoCredential("STU12345", "123456", "STUDENT"),
            new DemoCredential("TEA12345", "12345678", "TEACHER"),
            new DemoCredential("PAR12345", "1234567", "PARENT"),
            new DemoCredential("admin", "12345", "ADMIN"));

    private final Db db;
    private final AccountRepository accountRepository;
    private final PasswordEncoder passwordEncoder;
    private final SeedProperties seedProperties;

    public DemoDataSeeder(Db db, AccountRepository accountRepository, PasswordEncoder passwordEncoder,
                          SeedProperties seedProperties) {
        this.db = db;
        this.accountRepository = accountRepository;
        this.passwordEncoder = passwordEncoder;
        this.seedProperties = seedProperties;
    }

    @Override
    @Transactional
    public void run(ApplicationArguments args) {
        if (seedProperties.enabled() && accountRepository.findByLoginName("STU12345").isEmpty()) {
            seed();
        }
        upgradeExistingDemoSeed();
    }

    /**
     * 测试在 Flyway clean + migrate 后调用；只应在显式启用 seed 的环境使用。
     */
    @Transactional
    public void seedDemoData() {
        if (accountRepository.findByLoginName("STU12345").isEmpty()) {
            seed();
        }
        upgradeExistingDemoSeed();
    }

    private void seed() {
        long schoolId = db.insert("""
                INSERT INTO mpe_school (school_code, school_name, region_code, stage_type, ai_quota)
                VALUES ('MPE-DEMO', '马铃薯中学', '110108', 2, 30)
                """, new MapSqlParameterSource());
        long class2 = insertClass(schoolId, "G7C2", "七年级2班", "G7");
        long class1 = insertClass(schoolId, "G7C1", "七年级1班", "G7");

        long studentRole = accountRepository.roleId("STUDENT");
        long teacherRole = accountRepository.roleId("TEACHER");
        long parentRole = accountRepository.roleId("PARENT");
        long adminRole = accountRepository.roleId("ADMIN");

        long student1Account = createAccount("STU12345", "123456", "马小薯", schoolId, studentRole);
        long student2Account = createAccount("STU67890", "123456", "李同学", schoolId, studentRole);
        long student3Account = createAccount("STU99999", "123456", "王同学", schoolId, studentRole);
        long teacher1Account = createAccount("TEA12345", "12345678", "王老师", schoolId, teacherRole);
        long teacher2Account = createAccount("TEA67890", "12345678", "李老师", schoolId, teacherRole);
        long parent1Account = createAccount("PAR12345", "1234567", "马妈妈", null, parentRole);
        long parent2Account = createAccount("PAR67890", "1234567", "李妈妈", null, parentRole);
        createAccount("admin", "12345", "张校长", schoolId, adminRole);

        long student1 = insertStudent(student1Account, schoolId, "20260702");
        long student2 = insertStudent(student2Account, schoolId, "20260703");
        long student3 = insertStudent(student3Account, schoolId, "20260704");
        long teacher1 = insertTeacher(teacher1Account, schoolId, "T001", "MATH", "一级教师");
        long teacher2 = insertTeacher(teacher2Account, schoolId, "T002", "MATH", "一级教师");
        long guardian1 = insertGuardian(parent1Account);
        long guardian2 = insertGuardian(parent2Account);

        insertClassStudent(class2, student1);
        insertClassStudent(class2, student2);
        insertClassStudent(class1, student3);
        insertAssignment(teacher1, class2, "MATH", "HEAD_TEACHER");
        insertAssignment(teacher1, class2, "MATH", "SUBJECT");
        insertAssignment(teacher2, class1, "MATH", "HEAD_TEACHER");
        insertAssignment(teacher2, class1, "MATH", "SUBJECT");
        insertBinding(guardian1, student1);
        insertBinding(guardian2, student2);

        ensureDemoCourse(schoolId);

        long kp1 = insertKnowledge(schoolId, "MATH-G7-FUNC-01", "MATH", "G7", "一次函数的概念");
        long kp2 = insertKnowledge(schoolId, "MATH-G7-FUNC-02", "MATH", "G7", "一次函数的图象与性质");
        long question1 = insertQuestion(schoolId, "MATH", "SHORT_ANSWER", 2,
                "若一次函数 y = 2x + 1，当 x = 2 时，y 的值是多少？", "5", "10.00", teacher1Account);
        long question2 = insertQuestion(schoolId, "MATH", "SHORT_ANSWER", 2,
                "一次函数 y = -x + 3 的图象与 y 轴交点的坐标是什么？", "(0,3)", "10.00", teacher1Account);
        db.update("INSERT INTO mpe_question_knowledge (question_id, knowledge_point_id) VALUES (:q, :k)",
                new MapSqlParameterSource().addValue("q", question1).addValue("k", kp1));
        db.update("INSERT INTO mpe_question_knowledge (question_id, knowledge_point_id) VALUES (:q, :k)",
                new MapSqlParameterSource().addValue("q", question2).addValue("k", kp2));
    }

    private long createAccount(String loginName, String rawPassword, String displayName, Long schoolId, long roleId) {
        long id = accountRepository.insertRequiringPasswordChange(loginName, passwordEncoder.encode(rawPassword),
                displayName, schoolId);
        accountRepository.assignRole(id, roleId);
        return id;
    }

    private long insertClass(long schoolId, String code, String name, String gradeCode) {
        return db.insert("""
                INSERT INTO mpe_class (school_id, class_code, class_name, grade_code)
                VALUES (:schoolId, :code, :name, :gradeCode)
                """, new MapSqlParameterSource().addValue("schoolId", schoolId).addValue("code", code)
                .addValue("name", name).addValue("gradeCode", gradeCode));
    }

    private long insertStudent(long accountId, long schoolId, String studentNo) {
        return db.insert("""
                INSERT INTO mpe_student (account_id, school_id, student_no)
                VALUES (:accountId, :schoolId, :studentNo)
                """, new MapSqlParameterSource().addValue("accountId", accountId)
                .addValue("schoolId", schoolId).addValue("studentNo", studentNo));
    }

    private long insertTeacher(long accountId, long schoolId, String staffNo, String subject, String title) {
        return db.insert("""
                INSERT INTO mpe_teacher (account_id, school_id, staff_no, subject_code, title)
                VALUES (:accountId, :schoolId, :staffNo, :subject, :title)
                """, new MapSqlParameterSource().addValue("accountId", accountId)
                .addValue("schoolId", schoolId).addValue("staffNo", staffNo)
                .addValue("subject", subject).addValue("title", title));
    }

    private long insertGuardian(long accountId) {
        return db.insert("INSERT INTO mpe_guardian (account_id) VALUES (:accountId)",
                new MapSqlParameterSource("accountId", accountId));
    }

    private void insertClassStudent(long classId, long studentId) {
        db.update("INSERT INTO mpe_class_student (class_id, student_id) VALUES (:classId, :studentId)",
                new MapSqlParameterSource().addValue("classId", classId).addValue("studentId", studentId));
    }

    private void insertAssignment(long teacherId, long classId, String subject, String assignmentType) {
        db.update("""
                INSERT INTO mpe_teacher_assignment (teacher_id, class_id, subject_code, assignment_type)
                VALUES (:teacherId, :classId, :subject, :assignmentType)
                """, new MapSqlParameterSource().addValue("teacherId", teacherId).addValue("classId", classId)
                .addValue("subject", subject).addValue("assignmentType", assignmentType));
    }

    private void insertBinding(long guardianId, long studentId) {
        db.update("""
                INSERT INTO mpe_guardian_student_binding (guardian_id, student_id, status, scope_code)
                VALUES (:guardianId, :studentId, 'ACTIVE', 'READ')
                """, new MapSqlParameterSource().addValue("guardianId", guardianId).addValue("studentId", studentId));
    }

    private long insertCourse(long schoolId, String title, String description, String subject, String grade,
                              long creatorAccountId) {
        return db.insert("""
                INSERT INTO mpe_course (school_id, title, description, subject_code, grade_code, cover_key,
                    status, created_by_account_id, submitted_at, published_at)
                VALUES (:schoolId, :title, :description, :subject, :grade, 'math',
                    'PUBLISHED', :creator, NOW(6), NOW(6))
                """, new MapSqlParameterSource().addValue("schoolId", schoolId).addValue("title", title)
                .addValue("description", description).addValue("subject", subject).addValue("grade", grade)
                .addValue("creator", creatorAccountId));
    }

    private void insertLesson(long courseId, int lessonNo, String title, String content, int durationSeconds) {
        db.update("""
                INSERT INTO mpe_lesson (course_id, lesson_no, title, content_text, duration_seconds)
                VALUES (:courseId, :lessonNo, :title, :content, :duration)
                """, new MapSqlParameterSource().addValue("courseId", courseId).addValue("lessonNo", lessonNo)
                .addValue("title", title).addValue("content", content).addValue("duration", durationSeconds));
    }

    private void insertEnrollment(long courseId, long studentId) {
        db.update("""
                INSERT INTO mpe_course_enrollment (course_id, student_id, status)
                VALUES (:courseId, :studentId, 'ACTIVE')
                """, new MapSqlParameterSource().addValue("courseId", courseId).addValue("studentId", studentId));
    }

    /**
     * v0.1.0 的已有演示库不会重新 seed；升级时只补齐仍使用初始密码的演示账号和缺失的演示课程，保持幂等。
     */
    private void upgradeExistingDemoSeed() {
        List<Long> demoSchoolIds = db.query("""
                SELECT id FROM mpe_school WHERE school_code = 'MPE-DEMO' ORDER BY id LIMIT 1
                """, new MapSqlParameterSource(), (rs, rowNum) -> rs.getLong(1));
        if (demoSchoolIds.isEmpty()) return;
        long schoolId = demoSchoolIds.get(0);
        for (DemoCredential credential : DEMO_CREDENTIALS) {
            Optional<Account> optional = accountRepository.findByLoginName(credential.loginName());
            if (optional.isEmpty()) continue;
            Account account = optional.get();
            if (!accountRepository.findRoleCodes(account.id()).contains(credential.role())) continue;
            boolean sameSchool = "PARENT".equals(credential.role())
                    ? account.schoolId() == null : Long.valueOf(schoolId).equals(account.schoolId());
            if (!sameSchool) continue;
            if (!account.mustChangePassword() && passwordEncoder.matches(credential.initialPassword(),
                    account.passwordHash())) {
                accountRepository.requirePasswordChange(account.id());
            }
        }
        ensureDemoCourse(schoolId);
        ensureDemoHomework(schoolId);
    }

    private void ensureDemoCourse(long schoolId) {
        Optional<Account> teacherOptional = accountRepository.findByLoginName("TEA12345");
        if (teacherOptional.isEmpty()) return;
        Account teacher = teacherOptional.get();
        if (!Long.valueOf(schoolId).equals(teacher.schoolId())
                || !accountRepository.findRoleCodes(teacher.id()).contains("TEACHER")) return;
        long existing = db.queryLong("""
                SELECT COUNT(*) FROM mpe_course
                WHERE school_id = :schoolId AND title = :title AND created_by_account_id = :creator
                """, new MapSqlParameterSource().addValue("schoolId", schoolId)
                .addValue("title", DEMO_COURSE_TITLE).addValue("creator", teacher.id()));
        if (existing > 0) return;

        long course = insertCourse(schoolId, DEMO_COURSE_TITLE,
                "从变量关系出发认识一次函数，学习它的图象与性质。", "MATH", "G7", teacher.id());
        insertLesson(course, 1, "认识一次函数",
                "理解一次函数 y=kx+b（k≠0）的形式，能判断变量之间的一次关系。", 900);
        insertLesson(course, 2, "一次函数的图象与性质",
                "通过描点画出一次函数图象，理解 k 与 b 对直线的影响。", 1200);
        for (String loginName : List.of("STU12345", "STU67890")) {
            List<Long> studentIds = db.query("""
                    SELECT s.id FROM mpe_student s JOIN mpe_account a ON a.id = s.account_id
                    WHERE a.login_name = :login AND s.school_id = :schoolId LIMIT 1
                    """, new MapSqlParameterSource().addValue("login", loginName).addValue("schoolId", schoolId),
                    (rs, rowNum) -> rs.getLong(1));
            if (!studentIds.isEmpty()) insertEnrollment(course, studentIds.get(0));
        }
    }

    private void ensureDemoHomework(long schoolId) {
        if (!seedProperties.demoHomework()) return;
        Optional<Account> teacherOptional = accountRepository.findByLoginName("TEA12345");
        if (teacherOptional.isEmpty()) return;
        Account teacherAccount = teacherOptional.get();
        if (!Long.valueOf(schoolId).equals(teacherAccount.schoolId())
                || !accountRepository.findRoleCodes(teacherAccount.id()).contains("TEACHER")) return;
        List<Long> teacherIds = db.query("""
                SELECT id FROM mpe_teacher WHERE account_id = :accountId AND school_id = :schoolId
                """, new MapSqlParameterSource().addValue("accountId", teacherAccount.id())
                .addValue("schoolId", schoolId), (rs, rowNum) -> rs.getLong(1));
        if (teacherIds.isEmpty()) return;
        long teacherId = teacherIds.get(0);
        List<Long> classIds = db.query("""
                SELECT id FROM mpe_class WHERE school_id = :schoolId AND class_code = 'G7C2'
                """, new MapSqlParameterSource("schoolId", schoolId), (rs, rowNum) -> rs.getLong(1));
        if (classIds.isEmpty()) return;
        long classId = classIds.get(0);
        Instant now = Instant.now();
        Instant dueAt = now.plus(Duration.ofDays(7));
        List<Long> existing = db.query("""
                SELECT id FROM mpe_homework
                WHERE school_id = :schoolId AND class_id = :classId AND title = :title
                  AND description = :description
                  AND created_by_teacher_id = :teacherId
                LIMIT 1
                """, new MapSqlParameterSource().addValue("schoolId", schoolId).addValue("classId", classId)
                .addValue("title", DEMO_HOMEWORK_TITLE).addValue("description", DEMO_HOMEWORK_DESCRIPTION)
                .addValue("teacherId", teacherId),
                (rs, rowNum) -> rs.getLong(1));
        if (!existing.isEmpty()) {
            // 演示库可能跨周使用：已截止的演示作业在启动时顺延到未来 7 天，已批改记录保持不变。
            db.update("""
                    UPDATE mpe_homework SET due_at = :dueAt
                    WHERE id = :homeworkId AND status = 'PUBLISHED' AND due_at <= :now
                    """, new MapSqlParameterSource().addValue("dueAt", Timestamp.from(dueAt))
                    .addValue("homeworkId", existing.get(0)).addValue("now", Timestamp.from(now)));
            return;
        }
        List<Long> questionIds = db.query("""
                SELECT id FROM mpe_question
                WHERE school_id = :schoolId AND subject_code = 'MATH'
                  AND question_type = 'SHORT_ANSWER' AND created_by_account_id = :creator
                ORDER BY id LIMIT 2
                """, new MapSqlParameterSource().addValue("schoolId", schoolId)
                .addValue("creator", teacherAccount.id()), (rs, rowNum) -> rs.getLong(1));
        if (questionIds.size() < 2) return;
        long homeworkId = db.insert("""
                INSERT INTO mpe_homework
                    (school_id, class_id, subject_code, title, description, due_at, status, total_score,
                     created_by_teacher_id, created_at, updated_at, published_at)
                VALUES (:schoolId, :classId, 'MATH', :title, :description, :dueAt, 'PUBLISHED', 20.00,
                        :teacherId, :now, :now, :now)
                """, new MapSqlParameterSource().addValue("schoolId", schoolId).addValue("classId", classId)
                .addValue("title", DEMO_HOMEWORK_TITLE)
                .addValue("description", DEMO_HOMEWORK_DESCRIPTION)
                .addValue("dueAt", Timestamp.from(dueAt)).addValue("teacherId", teacherId)
                .addValue("now", Timestamp.from(now)));
        for (int i = 0; i < 2; i++) {
            db.update("""
                    INSERT INTO mpe_homework_question (homework_id, question_id, question_order, score)
                    VALUES (:homeworkId, :questionId, :questionOrder, 10.00)
                    """, new MapSqlParameterSource().addValue("homeworkId", homeworkId)
                    .addValue("questionId", questionIds.get(i)).addValue("questionOrder", i + 1));
        }
    }

    private record DemoCredential(String loginName, String initialPassword, String role) {
    }

    private long insertKnowledge(long schoolId, String code, String subject, String grade, String name) {
        return db.insert("""
                INSERT INTO mpe_knowledge_point (school_id, code, subject_code, grade_code, name)
                VALUES (:schoolId, :code, :subject, :grade, :name)
                """, new MapSqlParameterSource().addValue("schoolId", schoolId).addValue("code", code)
                .addValue("subject", subject).addValue("grade", grade).addValue("name", name));
    }

    private long insertQuestion(long schoolId, String subject, String type, int difficulty, String stem,
                                String answer, String score, long creatorAccountId) {
        return db.insert("""
                INSERT INTO mpe_question
                    (school_id, subject_code, question_type, difficulty, stem, reference_answer,
                     default_score, created_by_account_id)
                VALUES (:schoolId, :subject, :type, :difficulty, :stem, :answer, :score, :creator)
                """, new MapSqlParameterSource().addValue("schoolId", schoolId).addValue("subject", subject)
                .addValue("type", type).addValue("difficulty", difficulty).addValue("stem", stem)
                .addValue("answer", answer).addValue("score", new java.math.BigDecimal(score))
                .addValue("creator", creatorAccountId));
    }
}
