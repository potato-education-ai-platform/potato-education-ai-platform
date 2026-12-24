package com.mpe.platform.bff.application;

import com.mpe.platform.common.error.BusinessException;
import com.mpe.platform.common.error.ErrorCode;
import com.mpe.platform.compliance.application.AuditService;
import com.mpe.platform.identity.security.AuthPrincipal;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** 家长端核心只读 BFF；只允许访问自己当前有效绑定的孩子，缺失数据保持空态。 */
@Service
public class ParentBffService {
    private static final ZoneId ZONE = ZoneId.of("Asia/Shanghai");
    private final NamedParameterJdbcTemplate jdbc;
    private final AuditService auditService;
    private final Clock clock;

    public ParentBffService(NamedParameterJdbcTemplate jdbc, AuditService auditService, Clock clock) {
        this.jdbc = jdbc;
        this.auditService = auditService;
        this.clock = clock;
    }

    public Map<String, Object> children(AuthPrincipal principal, String rawChildId) {
        ParentScope scope = parentScope(principal);
        List<Map<String, Object>> children = boundChildren(scope);
        Map<String, Object> selected = child(scope, rawChildId);
        if (selected == null) return Map.of("empty", true);
        Map<String, Object> settings = childSettings(scope, idOf(selected));
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("childId", String.valueOf(selected.get("id")));
        result.put("childName", selected.get("name"));
        result.put("children", children);
        result.put("pendingChildren", List.of());
        result.put("settings", settings);
        result.put("slider", Map.of("min", 1, "max", 4, "step", 0.5));
        result.put("guardians", List.of());
        result.put("bindHint", "");
        result.put("scopeNote", "这里是学习权限偏好记录；设备/应用实际管控尚未接入，保存不会限制孩子的设备或应用。");
        return result;
    }

    public Map<String, Object> home(AuthPrincipal principal, String rawChildId) {
        ParentScope scope = parentScope(principal);
        Map<String, Object> child = child(scope, rawChildId);
        if (child == null) return Map.of("empty", true);
        long studentId = idOf(child);
        List<Map<String, Object>> leaves = leaves(scope, studentId);
        long leaveCount = leaveCount(studentId);
        long completed = count("""
                SELECT COUNT(*) FROM mpe_lesson_progress lp JOIN mpe_course_enrollment e ON e.id = lp.enrollment_id
                WHERE e.student_id = :studentId AND lp.status = 'COMPLETED'
                """, params().addValue("studentId", studentId));
        long enrolled = count("SELECT COUNT(*) FROM mpe_course_enrollment WHERE student_id = :studentId",
                params().addValue("studentId", studentId));
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("childId", String.valueOf(studentId));
        result.put("childName", child.get("name"));
        result.put("stats", List.of(
                metric("已完成课时", String.valueOf(completed), "节", "check-circle"),
                metric("已选课程", String.valueOf(enrolled), "门", "book-open"),
                metric("请假申请", String.valueOf(leaveCount), "次", "file-text")));
        result.put("todayTimeline", List.of());
        result.put("homeworkFeed", List.of());
        Map<String, Object> brief = new LinkedHashMap<>();
        brief.put("text", "暂无足够的真实学情数据生成家长摘要；可在学情报告中查看课程进度与请假记录。");
        brief.put("fallback", "暂无足够的真实学情数据生成家长摘要。");
        brief.put("actionLabel", "查看学情报告");
        brief.put("route", "/parent/report");
        result.put("aiBrief", brief);
        result.put("todos", List.of());
        result.put("quickEntries", List.of());
        result.put("leaveTypes", List.of("病假", "事假", "其他"));
        result.put("leaveRecords", leaves);
        return result;
    }

    public Map<String, Object> report(AuthPrincipal principal, String rawChildId, String rawRange) {
        ParentScope scope = parentScope(principal);
        Map<String, Object> child = child(scope, rawChildId);
        if (child == null) return Map.of("empty", true);
        // 当前只提供累计口径；不把全历史累计数字伪装成周/月统计。
        String range = "term";
        long studentId = idOf(child);
        long completed = count("""
                SELECT COUNT(*) FROM mpe_lesson_progress lp JOIN mpe_course_enrollment e ON e.id = lp.enrollment_id
                WHERE e.student_id = :studentId AND lp.status = 'COMPLETED'
                """, params().addValue("studentId", studentId));
        long enrolled = count("SELECT COUNT(*) FROM mpe_course_enrollment WHERE student_id = :studentId",
                params().addValue("studentId", studentId));
        long leaveCount = leaveCount(studentId);
        String advice = "当前暂无足够的真实考试/测验数据生成个性化建议；下方为累计课程进度与请假记录，并非本周/本月统计。";
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("childId", String.valueOf(studentId));
        result.put("childName", child.get("name"));
        result.put("range", range);
        result.put("ranges", List.of(option("term", "累计")));
        result.put("stats", List.of(
                metric("累计已完成课时", String.valueOf(completed), "节", "check-circle"),
                metric("累计已选课程", String.valueOf(enrolled), "门", "book-open"),
                metric("请假申请", String.valueOf(leaveCount), "次", "file-text"),
                metric("考试记录", "未接入", null, "file-text")));
        result.put("fullMark", "—");
        result.put("bars", List.of());
        result.put("radar", List.of());
        result.put("advice", advice);
        result.put("adviceFallback", advice);
        result.put("adviceGenerated", false);
        result.put("exams", List.of());
        return result;
    }

    public Map<String, Object> schedule(AuthPrincipal principal, String rawChildId) {
        ParentScope scope = parentScope(principal);
        Map<String, Object> child = child(scope, rawChildId);
        if (child == null) return Map.of("empty", true);
        long studentId = idOf(child);
        List<Map<String, Object>> leaves = leaves(scope, studentId);
        long leaveCount = leaveCount(studentId);
        Map<String, Object> attendance = new LinkedHashMap<>();
        attendance.put("tag", "未接入");
        attendance.put("timeline", List.of());
        attendance.put("summary", "考勤数据尚未接入，暂无出勤结论；请假申请与审批状态来自真实记录。");
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("childId", String.valueOf(studentId));
        result.put("childName", child.get("name"));
        result.put("stats", List.of(
                metric("课表", "未接入", null, "calendar"),
                metric("考勤", "未接入", null, "check-circle"),
                metric("请假申请", String.valueOf(leaveCount), "次", "file-text")));
        result.put("days", List.of("周一", "周二", "周三", "周四", "周五"));
        result.put("timetable", List.of());
        result.put("attendance", attendance);
        result.put("leaveTypes", List.of("病假", "事假", "其他"));
        result.put("leaveRecords", leaves);
        return result;
    }

    @Transactional
    public Map<String, Object> submitLeave(AuthPrincipal principal, Map<String, Object> body) {
        ParentScope scope = parentScope(principal);
        Map<String, Object> child = child(scope, body.get("childId") == null ? "" : String.valueOf(body.get("childId")));
        if (child == null) throw new BusinessException(ErrorCode.FORBIDDEN, "只能为本人当前绑定的孩子提交请假");
        long studentId = idOf(child);
        String type = body.get("type") == null ? "" : String.valueOf(body.get("type")).trim();
        if (!List.of("病假", "事假", "其他").contains(type)) throw new BusinessException(ErrorCode.VALIDATION, "请假类型不正确");
        String date = body.get("date") == null ? "" : String.valueOf(body.get("date")).trim();
        java.time.LocalDate leaveDate;
        try { leaveDate = java.time.LocalDate.parse(date); }
        catch (Exception e) { throw new BusinessException(ErrorCode.VALIDATION, "请假日期格式应为 YYYY-MM-DD"); }
        java.time.LocalDate today = java.time.LocalDate.now(clock.withZone(ZONE));
        if (leaveDate.isBefore(today) || leaveDate.isAfter(today.plusDays(365))) {
            throw new BusinessException(ErrorCode.VALIDATION, "请假日期需为今天起365天内");
        }
        String reason = body.get("reason") == null ? "" : String.valueOf(body.get("reason")).trim();
        if (reason.isEmpty() || reason.length() > 200) throw new BusinessException(ErrorCode.VALIDATION, "请假事由需为1到200字");
        if (count("""
                SELECT COUNT(*) FROM mpe_student_leave
                WHERE student_id = :studentId AND leave_date = :leaveDate AND status = 'PENDING'
                """, params().addValue("studentId", studentId)
                .addValue("leaveDate", java.sql.Date.valueOf(leaveDate))) > 0) {
            throw new BusinessException(ErrorCode.CONFLICT, "该日期已有待审批的请假申请，请勿重复提交");
        }
        try {
            jdbc.update("""
                    INSERT INTO mpe_student_leave (student_id, school_id, leave_type, leave_date, reason, status)
                    VALUES (:studentId, :schoolId, :type, :leaveDate, :reason, 'PENDING')
                    """, params().addValue("studentId", studentId).addValue("schoolId",
                            jdbc.queryForObject("SELECT school_id FROM mpe_student WHERE id = :studentId",
                                    params().addValue("studentId", studentId), Long.class))
                    .addValue("type", type).addValue("leaveDate", java.sql.Date.valueOf(leaveDate)).addValue("reason", reason));
        } catch (org.springframework.dao.DuplicateKeyException e) {
            throw new BusinessException(ErrorCode.CONFLICT, "该日期已有待审批的请假申请，请勿重复提交");
        }
        auditService.record(jdbc.queryForObject("SELECT school_id FROM mpe_student WHERE id = :studentId",
                        params().addValue("studentId", studentId), Long.class), principal.accountId(), "PARENT_LEAVE_SUBMITTED", "STUDENT",
                String.valueOf(studentId), Map.of("type", type));
        Map<String, Object> leave = new LinkedHashMap<>();
        leave.put("id", String.valueOf(jdbc.queryForObject("SELECT LAST_INSERT_ID()", params(), Long.class)));
        leave.put("type", type); leave.put("date", date); leave.put("reason", reason); leave.put("status", "待审批");
        return Map.of("ok", true, "leave", leave);
    }

    private List<Map<String, Object>> leaves(ParentScope scope, long studentId) {
        List<Map<String, Object>> rows = jdbc.queryForList("""
                SELECT id, leave_type, DATE_FORMAT(leave_date, '%Y-%m-%d') AS leave_date, reason, status
                FROM mpe_student_leave WHERE student_id = :studentId ORDER BY id DESC LIMIT 100
                """, params().addValue("studentId", studentId));
        List<Map<String, Object>> out = new ArrayList<>();
        for (Map<String, Object> row : rows) {
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("id", String.valueOf(row.get("id")));
            item.put("type", String.valueOf(row.get("leave_type")));
            item.put("date", String.valueOf(row.get("leave_date")));
            item.put("reason", String.valueOf(row.get("reason")));
            item.put("status", switch (String.valueOf(row.get("status"))) {
                case "APPROVED" -> "已批准"; case "REJECTED" -> "已驳回"; default -> "待审批";
            });
            out.add(item);
        }
        return out;
    }

    private long leaveCount(long studentId) {
        return count("SELECT COUNT(*) FROM mpe_student_leave WHERE student_id = :studentId",
                params().addValue("studentId", studentId));
    }

    private Map<String, Object> child(ParentScope scope, String rawChildId) {
        long id;
        try { id = Long.parseLong(rawChildId == null ? "" : rawChildId); }
        catch (Exception e) { return null; }
        for (Map<String, Object> child : boundChildren(scope)) if (idOf(child) == id) return child;
        return null;
    }

    private List<Map<String, Object>> boundChildren(ParentScope scope) {
        List<Map<String, Object>> rows = jdbc.queryForList("""
                SELECT s.id, a.display_name, s.student_no, sch.school_name AS school_name, c.class_name
                FROM mpe_guardian g
                JOIN mpe_guardian_student_binding b ON b.guardian_id = g.id AND b.status = 'ACTIVE'
                    AND (b.revoked_at IS NULL OR b.revoked_at > :now)
                JOIN mpe_student s ON s.id = b.student_id
                JOIN mpe_account a ON a.id = s.account_id
                JOIN mpe_school sch ON sch.id = s.school_id
                LEFT JOIN mpe_class_student cs ON cs.student_id = s.id AND cs.left_at IS NULL
                LEFT JOIN mpe_class c ON c.id = cs.class_id
                WHERE g.account_id = :accountId AND a.status = 'ACTIVE'
                ORDER BY s.id, c.id
                """, params().addValue("accountId", scope.accountId()).addValue("now", Timestamp.from(scope.now())));
        Map<Long, Map<String, Object>> unique = new LinkedHashMap<>();
        for (Map<String, Object> row : rows) {
            long id = num(row.get("id"));
            if (unique.containsKey(id)) continue;
            String name = String.valueOf(row.getOrDefault("display_name", ""));
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("id", String.valueOf(id));
            item.put("name", name);
            item.put("klass", row.get("class_name") == null ? "未分班" : String.valueOf(row.get("class_name")));
            item.put("studentNo", String.valueOf(row.getOrDefault("student_no", "")));
            item.put("school", row.get("school_name") == null ? "" : String.valueOf(row.get("school_name")));
            item.put("avatar", name.isEmpty() ? "学" : name.substring(0, 1));
            unique.put(id, item);
        }
        return new ArrayList<>(unique.values());
    }

    // ------------------------------------------------------------------ profile/portfolio
    public Map<String, Object> profile(AuthPrincipal principal) {
        ParentScope scope = parentScope(principal);
        List<Map<String, Object>> accounts = jdbc.queryForList("""
                SELECT a.display_name, a.created_at
                FROM mpe_account a WHERE a.id = :accountId
                """, params().addValue("accountId", scope.accountId()));
        if (accounts.isEmpty()) throw new BusinessException(ErrorCode.NOT_FOUND, "账号不存在");
        Map<String, Object> row = accounts.get(0);
        String name = String.valueOf(row.getOrDefault("display_name", "家长"));
        List<Map<String, Object>> children = boundChildren(scope);
        Map<String, Object> account = new LinkedHashMap<>();
        account.put("name", name);
        account.put("phone", "未绑定手机号");
        account.put("relation", "家长");
        Object createdAt = row.get("created_at");
        String joined = createdAt instanceof Timestamp ts
                ? DateTimeFormatter.ofPattern("yyyy-MM").format(ts.toInstant().atZone(ZONE)) : "";
        account.put("joined", joined);
        account.put("avatar", name.isEmpty() ? "家" : name.substring(0, 1));
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("account", account);
        result.put("stats", List.of(
                metric("已绑定孩子", String.valueOf(children.size()), "位", "users"),
                metric("沟通记录", "未接入", null, "message"),
                metric("缴费订单", "未接入", null, "receipt")));
        result.put("children", children);
        result.put("settings", notifySettings(scope.accountId()));
        result.put("services", List.of());
        return result;
    }

    @Transactional
    public Map<String, Object> notify(AuthPrincipal principal, Map<String, Object> body) {
        ParentScope scope = parentScope(principal);
        String key = body.get("key") == null ? "" : String.valueOf(body.get("key")).trim();
        String column = switch (key) {
            case "notice" -> "notify_notice";
            case "report" -> "notify_report";
            case "fee" -> "notify_fee";
            case "marketing" -> "notify_marketing";
            default -> throw new BusinessException(ErrorCode.VALIDATION, "未知的提醒设置项");
        };
        if (!(body.get("on") instanceof Boolean on)) throw new BusinessException(ErrorCode.VALIDATION, "on 需为布尔值");
        jdbc.update("INSERT IGNORE INTO mpe_parent_pref (account_id) VALUES (:accountId)",
                params().addValue("accountId", scope.accountId()));
        jdbc.update("UPDATE mpe_parent_pref SET " + column + " = :on WHERE account_id = :accountId",
                params().addValue("on", on ? 1 : 0).addValue("accountId", scope.accountId()));
        auditService.record(null, principal.accountId(), "PARENT_NOTIFY_PREF_UPDATED", "ACCOUNT",
                String.valueOf(scope.accountId()), Map.of("key", key, "on", on));
        return Map.of("ok", true, "key", key, "on", on, "settings", notifySettings(scope.accountId()));
    }

    private List<Map<String, Object>> notifySettings(long accountId) {
        List<Map<String, Object>> rows = jdbc.queryForList("""
                SELECT notify_notice, notify_report, notify_fee, notify_marketing
                FROM mpe_parent_pref WHERE account_id = :accountId
                """, params().addValue("accountId", accountId));
        Map<String, Object> r = rows.isEmpty() ? Map.of() : rows.get(0);
        List<Map<String, Object>> out = new ArrayList<>();
        out.add(setting("notice", "作业与考勤提醒", r.get("notify_notice") == null || truthy(r.get("notify_notice"))));
        out.add(setting("report", "每周学情周报", r.get("notify_report") == null || truthy(r.get("notify_report"))));
        out.add(setting("fee", "缴费到期提醒", r.get("notify_fee") == null || truthy(r.get("notify_fee"))));
        out.add(setting("marketing", "课程推荐消息", truthy(r.get("notify_marketing"))));
        return out;
    }

    private Map<String, Object> setting(String key, String label, boolean on) {
        Map<String, Object> s = new LinkedHashMap<>();
        s.put("key", key); s.put("label", label);
        s.put("desc", "提醒偏好已保存；短信及实时推送渠道尚未接入。");
        s.put("on", on);
        return s;
    }

    private boolean truthy(Object value) {
        if (value instanceof Boolean b) return b;
        return value instanceof Number n && n.intValue() != 0;
    }

    public Map<String, Object> portfolio(AuthPrincipal principal, String rawChildId) {
        ParentScope scope = parentScope(principal);
        Map<String, Object> child = child(scope, rawChildId);
        if (child == null) return Map.of("empty", true);
        Map<String, Object> overall = new LinkedHashMap<>();
        overall.put("label", "整合评价（暂无成长档案数据）");
        overall.put("stars", 0);
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("childId", String.valueOf(idOf(child)));
        result.put("childName", child.get("name"));
        result.put("chips", List.of(option("all", "全部记录"), option("award", "荣誉获奖"),
                option("work", "优秀作品"), option("word", "教师寄语"), option("practice", "实践活动")));
        result.put("overall", overall);
        result.put("evaluation", List.of());
        result.put("records", List.of());
        return result;
    }

    @Transactional
    public Map<String, Object> saveChildSettings(AuthPrincipal principal, Map<String, Object> body) {
        ParentScope scope = parentScope(principal);
        Map<String, Object> child = child(scope, body.get("childId") == null ? "" : String.valueOf(body.get("childId")));
        if (child == null) throw new BusinessException(ErrorCode.FORBIDDEN, "只能设置本人当前绑定孩子的偏好");
        if (body.get("maxHours") == null || !(body.get("maxHours") instanceof Number hoursNumber)) {
            throw new BusinessException(ErrorCode.VALIDATION, "maxHours 需为数字");
        }
        double maxHours = hoursNumber.doubleValue();
        if (!(maxHours >= 1 && maxHours <= 4) || Math.abs(maxHours * 2 - Math.round(maxHours * 2)) > 0.0001) {
            throw new BusinessException(ErrorCode.VALIDATION, "学习时长需在1到4小时之间，步长0.5小时");
        }
        if (!(body.get("nightOff") instanceof Boolean nightOff) || !(body.get("community") instanceof Boolean community)
                || !(body.get("gameLimit") instanceof Boolean gameLimit)) {
            throw new BusinessException(ErrorCode.VALIDATION, "nightOff/community/gameLimit 需为布尔值");
        }
        long studentId = idOf(child);
        jdbc.update("""
                INSERT INTO mpe_parent_child_setting (account_id, student_id, max_hours, night_off, community, game_limit)
                VALUES (:accountId, :studentId, :maxHours, :nightOff, :community, :gameLimit)
                ON DUPLICATE KEY UPDATE max_hours = VALUES(max_hours), night_off = VALUES(night_off),
                    community = VALUES(community), game_limit = VALUES(game_limit)
                """, params().addValue("accountId", scope.accountId()).addValue("studentId", studentId)
                .addValue("maxHours", maxHours).addValue("nightOff", nightOff ? 1 : 0)
                .addValue("community", community ? 1 : 0).addValue("gameLimit", gameLimit ? 1 : 0));
        long schoolId = jdbc.queryForObject("SELECT school_id FROM mpe_student WHERE id = :studentId",
                params().addValue("studentId", studentId), Long.class);
        auditService.record(schoolId, principal.accountId(), "PARENT_CHILD_SETTING_SAVED", "STUDENT",
                String.valueOf(studentId), Map.of("maxHours", maxHours, "nightOff", nightOff,
                        "community", community, "gameLimit", gameLimit));
        return Map.of("ok", true, "settings", childSettings(scope, studentId));
    }

    private Map<String, Object> childSettings(ParentScope scope, long studentId) {
        List<Map<String, Object>> rows = jdbc.queryForList("""
                SELECT max_hours, night_off, community, game_limit, night_window
                FROM mpe_parent_child_setting WHERE account_id = :accountId AND student_id = :studentId
                """, params().addValue("accountId", scope.accountId()).addValue("studentId", studentId));
        Map<String, Object> settings = new LinkedHashMap<>();
        if (rows.isEmpty()) {
            settings.put("maxHours", 2.5); settings.put("nightOff", true);
            settings.put("community", true); settings.put("gameLimit", true);
            settings.put("nightWindow", "22:00 – 07:00");
        } else {
            Map<String, Object> r = rows.get(0);
            settings.put("maxHours", ((Number) r.get("max_hours")).doubleValue());
            settings.put("nightOff", truthy(r.get("night_off")));
            settings.put("community", truthy(r.get("community")));
            settings.put("gameLimit", truthy(r.get("game_limit")));
            settings.put("nightWindow", String.valueOf(r.get("night_window")));
        }
        return settings;
    }

    public Map<String, Object> unsupportedChildAction(AuthPrincipal principal, Map<String, Object> body) {
        parentScope(principal);
        throw new BusinessException(ErrorCode.NOT_IMPLEMENTED, "孩子绑定码、学校确认与关系管理流程尚未接入，连接受理也未保存");
    }

    public Map<String, Object> messages(AuthPrincipal principal, String rawChildId) {
        ParentScope scope = parentScope(principal);
        Map<String, Object> child = child(scope, rawChildId);
        if (child == null) return Map.of("empty", true);
        Map<String, Object> notice = new LinkedHashMap<>();
        notice.put("title", "消息服务尚未接入");
        notice.put("text", "当前没有真实的班级通知或家校会话数据；消息发送与家长会回复尚未接入，不会伪造老师回复。");
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("childId", String.valueOf(idOf(child)));
        result.put("childName", child.get("name"));
        result.put("notice", notice);
        result.put("conversations", List.of());
        result.put("dayLabel", "");
        result.put("reply", "");
        result.put("meetingStatus", Map.of());
        return result;
    }

    public Map<String, Object> unsupportedMessageAction(AuthPrincipal principal, Map<String, Object> body) {
        parentScope(principal);
        throw new BusinessException(ErrorCode.NOT_IMPLEMENTED, "家校消息发送与家长会回复尚未接入，未发送或保存任何内容");
    }

    public Map<String, Object> safety(AuthPrincipal principal, String rawChildId) {
        ParentScope scope = parentScope(principal);
        Map<String, Object> child = child(scope, rawChildId);
        if (child == null) return Map.of("empty", true);
        long studentId = idOf(child);
        Map<String, Object> settings = childSettings(scope, studentId);
        settings.put("studyWindow", "未接入");
        Map<String, Object> usage = new LinkedHashMap<>();
        usage.put("total", "未接入");
        usage.put("rows", List.of());
        usage.put("note", "设备使用记录与异常与遥测尚未接入，当前只展示已保存的家长权限偏好。");
        Map<String, Object> alertsTag = new LinkedHashMap<>();
        alertsTag.put("text", "未接入");
        alertsTag.put("tone", "outline");
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("childId", String.valueOf(studentId));
        result.put("childName", child.get("name"));
        result.put("stats", List.of(
                metric("使用记录", "未接入", null, "clock"),
                metric("异常提醒", "未接入", null, "shield"),
                metric("时长偏好", String.valueOf(settings.get("maxHours")), "小时", "timer"),
                metric("管控状态", "未接入", null, "lock")));
        result.put("usage", usage);
        result.put("settings", settings);
        result.put("slider", Map.of("min", 1, "max", 4, "step", 0.5));
        result.put("alertsTag", alertsTag);
        result.put("alerts", List.of());
        return result;
    }

    public Map<String, Object> education(AuthPrincipal principal) {
        ParentScope scope = parentScope(principal);
        List<Map<String, Object>> children = boundChildren(scope);
        if (children.isEmpty()) return Map.of("empty", true);
        // 没有运营内容源：返回明确空负载，不复制演示文章到服务端；前端若展示内置离线专栏属于客户端静态内容。
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("empty", true);
        result.put("reason", "education-content-not-connected");
        result.put("articles", List.of());
        result.put("chips", List.of());
        return result;
    }

    public Map<String, Object> health(AuthPrincipal principal, String rawChildId) {
        ParentScope scope = parentScope(principal);
        Map<String, Object> child = child(scope, rawChildId);
        if (child == null) return Map.of("empty", true);
        Map<String, Object> fitness = new LinkedHashMap<>();
        fitness.put("tag", "未接入");
        fitness.put("passLine", "未接入");
        fitness.put("bars", List.of());
        fitness.put("raw", List.of());
        fitness.put("note", "体测成绩尚未接入，当前没有真实健康评估。");
        Map<String, Object> screen = new LinkedHashMap<>();
        screen.put("donut", Map.of("value", 0, "label", "未接入", "sub", "无真实屏幕时长数据"));
        screen.put("tag", "未接入");
        screen.put("tip", "屏幕使用时长尚未接入，不提供推断。");
        screen.put("weekAvg", "未接入");
        screen.put("weekBars", List.of());
        Map<String, Object> mood = new LinkedHashMap<>();
        mood.put("tag", "未接入");
        mood.put("donut", Map.of("value", 0, "label", "未接入", "sub", "无真实情绪评估数据"));
        mood.put("tips", List.of());
        mood.put("actionLabel", "心理老师预约（未接入）");
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("childId", String.valueOf(idOf(child)));
        result.put("childName", child.get("name"));
        result.put("stats", List.of(
                metric("体测成绩", "未接入", null, "activity"),
                metric("屏幕时长", "未接入", null, "monitor"),
                metric("情绪状态", "未接入", null, "heart"),
                metric("健康预警", "未接入", null, "alert-triangle")));
        result.put("fitness", fitness);
        result.put("screen", screen);
        result.put("mood", mood);
        result.put("counselTimes", List.of());
        result.put("counselBookings", List.of());
        result.put("counselHint", "健康数据与心理老师预约尚未接入；当前不提供医疗或心理诊断建议。");
        return result;
    }

    public Map<String, Object> fees(AuthPrincipal principal, String rawChildId, String rawPaid) {
        ParentScope scope = parentScope(principal);
        Map<String, Object> child = child(scope, rawChildId);
        if (child == null) return Map.of("empty", true);
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("childId", String.valueOf(idOf(child)));
        result.put("childName", child.get("name"));
        result.put("stats", List.of());
        result.put("chips", List.of(option("all", "全部订单"), option("unpaid", "待缴费"),
                option("paid", "已支付"), option("service", "校园服务"), option("invoice", "发票管理")));
        result.put("pending", null);
        result.put("orders", List.of());
        result.put("invoices", List.of());
        result.put("services", List.of());
        result.put("payMethods", List.of());
        result.put("noPaymentBackend", true);
        return result;
    }

    public Map<String, Object> unsupportedHealthAction(AuthPrincipal principal, Map<String, Object> body) {
        parentScope(principal);
        throw new BusinessException(ErrorCode.NOT_IMPLEMENTED, "健康档案与心理老师预约尚未接入，未保存任何预约或健康信息");
    }

    public Map<String, Object> unsupportedPaymentAction(AuthPrincipal principal, Map<String, Object> body) {
        parentScope(principal);
        throw new BusinessException(ErrorCode.NOT_IMPLEMENTED, "真实支付渠道、账单与退款尚未接入，未发起支付或更改订单状态");
    }

    private ParentScope parentScope(AuthPrincipal principal) {
        if (principal == null || !"PARENT".equalsIgnoreCase(principal.activeRole())) {
            throw new BusinessException(ErrorCode.FORBIDDEN, "仅家长可以使用家长端接口");
        }
        List<Map<String, Object>> rows = jdbc.queryForList("""
                SELECT g.id FROM mpe_guardian g WHERE g.account_id = :accountId
                """, params().addValue("accountId", principal.accountId()));
        if (rows.isEmpty()) throw new BusinessException(ErrorCode.FORBIDDEN, "当前账号没有家长档案");
        return new ParentScope(principal.accountId(), num(rows.get(0).get("id")), Instant.now(clock));
    }

    private MapSqlParameterSource params() { return new MapSqlParameterSource(); }

    private Map<String, Object> metric(String label, String value, String unit, String icon) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("label", label); m.put("value", value); if (unit != null) m.put("unit", unit); m.put("icon", icon);
        return m;
    }

    private Map<String, Object> option(String key, String label) { return Map.of("key", key, "label", label); }

    private long count(String sql, MapSqlParameterSource params) {
        Long value = jdbc.queryForObject(sql, params, Long.class);
        return value == null ? 0 : value;
    }

    private static long num(Object value) { return value instanceof Number n ? n.longValue() : 0L; }

    private static long idOf(Map<String, Object> map) {
        try { return Long.parseLong(String.valueOf(map.get("id"))); }
        catch (Exception e) { return 0L; }
    }

    private record ParentScope(long accountId, long guardianId, Instant now) {
    }
}
