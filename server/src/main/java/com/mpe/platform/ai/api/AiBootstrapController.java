package com.mpe.platform.ai.api;

import com.mpe.platform.common.api.ApiResponse;
import com.mpe.platform.identity.security.AuthPrincipal;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 真实模式下四端 AI 页面加载所需的静态展示资料；不包含模拟回复、答案或真实业务数据。
 */
@RestController
@RequestMapping("/v1")
public class AiBootstrapController {
    @GetMapping("/teacher/assistant")
    @PreAuthorize("hasRole('TEACHER')")
    public ApiResponse<Map<String, Object>> teacherAssistant(@AuthenticationPrincipal AuthPrincipal principal) {
        return ApiResponse.ok(assistant("AI 教学助手", "备课、批改、学情诊断，按班级给到可执行建议",
                "你好，我可以协助你设计教学流程、分层练习与学情讲评建议。",
                List.of(cap("book-open", "智能备课", "按课时目标生成教案、课件提纲与分层练习"),
                        cap("clipboard", "批改建议", "归纳错因分布，给出讲评顺序与典型题"),
                        cap("chart", "学情诊断", "定位班级薄弱知识点，联动学情分析")),
                List.of("帮我备一节一次函数的课", "这次作业主要错在哪", "给我三个层次的分层练习")));
    }

    @GetMapping("/parent/assistant")
    @PreAuthorize("hasRole('PARENT')")
    public ApiResponse<Map<String, Object>> parentAssistant(@AuthenticationPrincipal AuthPrincipal principal) {
        return ApiResponse.ok(assistant("AI 学情助手", "把成绩讲成家长听得懂的话，并给出可落地的陪伴建议",
                "你好，我可以帮助你把孩子的学习情况讲清楚，并一起想可执行的陪伴方法。",
                List.of(cap("chart", "学情解读", "把分数与排名翻译成具体的能力变化"),
                        cap("message", "沟通话术", "针对成绩波动给出亲子沟通建议"),
                        cap("heart", "习惯养成", "结合作息与专注数据给陪伴计划")),
                List.of("孩子这周学得怎么样", "数学退步了我该怎么跟他说", "帮孩子排一个晚上学习计划")));
    }

    @GetMapping("/admin/assistant")
    @PreAuthorize("hasRole('ADMIN')")
    public ApiResponse<Map<String, Object>> adminAssistant(@AuthenticationPrincipal AuthPrincipal principal) {
        return ApiResponse.ok(assistant("AI 运营助手", "用一句话查指标、看异常、出简报",
                "你好，我可以协助你梳理指标、风险和运营简报框架。请以系统实时报表为准。",
                List.of(cap("pie", "指标问答", "自然语言查运营指标与趋势"),
                        cap("shield-check", "异常预警", "辅助发现出勤、退课、投诉异常"),
                        cap("file-text", "简报生成", "生成周报与汇报摘要框架")),
                List.of("本周营收和上周比怎么样", "哪些班级需要重点关注", "生成一份本周运营简报")));
    }

    @GetMapping("/student/ai-tutor")
    @PreAuthorize("hasRole('STUDENT')")
    public ApiResponse<Map<String, Object>> studentAiTutor(@AuthenticationPrincipal AuthPrincipal principal) {
        Map<String, Object> historyItem = new LinkedHashMap<>();
        historyItem.put("id", "current");
        historyItem.put("title", "新的对话");
        historyItem.put("meta", "刚刚");
        historyItem.put("active", true);
        Map<String, Object> greeting = new LinkedHashMap<>();
        greeting.put("who", "ai");
        greeting.put("day", "今天");
        greeting.put("text", "你好，我是小薯 AI 学伴。有不会的题可以问我，也可以让我陪你梳理知识点、制定复习计划。");
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("history", List.of(historyItem));
        result.put("skills", List.of(
                skill("photo", "拍照解题", "camera", "请帮我解答这道题，并写出解题步骤。"),
                skill("essay", "作文润色", "pen", "请帮我润色这篇作文，先指出可以改进的地方："),
                skill("speak", "英语口语陪练", "message", "请陪我用英语练习日常对话，从自我介绍开始。"),
                skill("plan", "制定复习计划", "list-checks", "请根据我本周的作业和考试，帮我制定一份复习计划。")));
        result.put("messages", List.of(greeting));
        result.put("quick", List.of("不懂，能再细讲一下吗？", "出几道类似的练习题", "怎么求它的斜率？"));
        result.put("replies", List.of());
        return ApiResponse.ok(result);
    }

    private Map<String, Object> assistant(String title, String subtitle, String greeting,
                                          List<Map<String, Object>> capabilities, List<String> prompts) {
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("title", title);
        result.put("subtitle", subtitle);
        result.put("greeting", greeting);
        result.put("capabilities", capabilities);
        result.put("prompts", prompts);
        return result;
    }

    private Map<String, Object> cap(String icon, String title, String desc) {
        return Map.of("icon", icon, "title", title, "desc", desc);
    }

    private Map<String, Object> skill(String key, String title, String icon, String prompt) {
        return Map.of("key", key, "title", title, "icon", icon, "prompt", prompt);
    }
}
