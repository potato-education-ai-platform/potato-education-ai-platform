import type { Role } from '@/types'

// 屏清单：路由、归属角色与页面标题的单一来源（屏数由 SCREENS.length 实时计算，不写死）
export interface ScreenDef {
  id: string
  path: string
  role: Role
  title: string
  subtitle?: string
  hero?: boolean
  heroTheme?: 'campus' | 'data' | 'live'
  states?: string[]
  layout?: 'A' | 'B' | 'C' | 'D' | 'E' | 'F'
  ready?: boolean
}

export const SCREENS: ScreenDef[] = [
  { id: 'overview', path: '/overview', role: 'public', title: '原型总览', subtitle: '四端页面 + 登录 · 演示数据（屏数按清单实时计算）', layout: 'A', ready: true },
  { id: 'login', path: '/login', role: 'public', title: '登录', layout: 'F', ready: true },

  { id: 'student-home', path: '/student/home', role: 'student', title: '学习首页', subtitle: '今天也要加油学习哦～', hero: true, heroTheme: 'campus', layout: 'A', ready: true },
  { id: 'student-courses', path: '/student/courses', role: 'student', title: '课程中心', subtitle: '发现更有趣的课程，开启更高效的学习之旅', hero: true, heroTheme: 'campus', layout: 'E' },
  { id: 'student-course-detail', path: '/student/courses/detail', role: 'student', title: '课程详情', layout: 'C' },
  { id: 'student-classroom', path: '/student/classroom', role: 'student', title: '在线课堂', layout: 'D' },
  { id: 'student-live', path: '/student/live', role: 'student', title: '直播课堂', layout: 'D' },
  { id: 'student-homework', path: '/student/homework', role: 'student', title: '作业与考试', subtitle: '按时完成作业，巩固每日所学知识', hero: true, heroTheme: 'campus', states: ['default', 'empty', 'error'], layout: 'B' },
  { id: 'student-homework-submit', path: '/student/homework/submit', role: 'student', title: '作业提交', subtitle: '拍照 / 上传 → 确认范围 → 提交，3 步完成', hero: true, heroTheme: 'campus', states: ['upload', 'scope', 'receipt', 'result'], layout: 'B', ready: true },
  { id: 'student-practice', path: '/student/practice', role: 'student', title: '练习中心', subtitle: '精准刷题巩固，攻克每一个薄弱知识点', hero: true, heroTheme: 'campus', layout: 'E' },
  { id: 'student-ai-tutor', path: '/student/ai-tutor', role: 'student', title: 'AI 学伴', subtitle: '不会就问，随时都在', states: ['default', 'loading', 'degraded'], layout: 'C' },
  { id: 'student-growth', path: '/student/growth', role: 'student', title: '成长报告', subtitle: '记录每一次进步，见证更好的自己', hero: true, heroTheme: 'data', layout: 'A' },
  { id: 'student-explore', path: '/student/explore', role: 'student', title: '探索发现', subtitle: '拓宽知识视野，发现课本之外的奇妙世界', hero: true, heroTheme: 'campus', layout: 'E' },
  { id: 'student-community', path: '/student/community', role: 'student', title: '同伴社区', subtitle: '和同学们一起交流笔记、组队打卡、共同进步', hero: true, heroTheme: 'campus', layout: 'C' },
  { id: 'student-tools', path: '/student/tools', role: 'student', title: '学习工具', subtitle: '高效实用的学习小工具，让学习事半功倍', hero: true, heroTheme: 'campus', layout: 'E' },
  { id: 'student-schedule', path: '/student/schedule', role: 'student', title: '课表与考勤', subtitle: '查看每周课程安排与每日到校打卡记录', hero: true, heroTheme: 'campus', layout: 'B' },
  { id: 'student-portfolio', path: '/student/portfolio', role: 'student', title: '成长档案', subtitle: '珍藏每一份荣誉证书、优秀作品与成长瞬间', hero: true, heroTheme: 'campus', layout: 'E' },
  { id: 'student-message', path: '/student/messages', role: 'student', title: '家校沟通', subtitle: '与老师随时保持联系，重要通知不漏读', hero: true, heroTheme: 'campus', layout: 'D' },
  { id: 'student-profile', path: '/student/profile', role: 'student', title: '个人中心', layout: 'C' },

  { id: 'teacher-home', path: '/teacher/home', role: 'teacher', title: '教学工作台', subtitle: '今天有 3 节授课安排，18 份作业待批改', hero: true, heroTheme: 'campus', layout: 'A' },
  { id: 'teacher-class', path: '/teacher/classes', role: 'teacher', title: '班级管理', subtitle: '管理所带班级花名册、考勤纪律与班风建设', hero: true, heroTheme: 'campus', layout: 'B' },
  { id: 'teacher-lessons', path: '/teacher/lessons', role: 'teacher', title: '课程与备课', subtitle: '一站式管理课程大纲、PPT 课件与 AI 智能备课', hero: true, heroTheme: 'campus', layout: 'E' },
  { id: 'teacher-homework', path: '/teacher/homework', role: 'teacher', title: '作业与测评', subtitle: '布置分层作业、AI 智能批改与发布随堂测评', hero: true, heroTheme: 'campus', layout: 'B' },
  { id: 'teacher-analytics', path: '/teacher/analytics', role: 'teacher', title: '学情分析', subtitle: '精准定位班级薄弱知识点，数据驱动分层教学', hero: true, heroTheme: 'data', layout: 'A' },
  { id: 'teacher-question-bank', path: '/teacher/question-bank', role: 'teacher', title: '题库与组卷', subtitle: '海量校本与名校真题库，支持 AI 智能一键组卷', hero: true, heroTheme: 'data', layout: 'C' },
  { id: 'teacher-live', path: '/teacher/live', role: 'teacher', title: '直播教学', subtitle: '七年级2班 · 一次函数专题', layout: 'D' },
  { id: 'teacher-community', path: '/teacher/community', role: 'teacher', title: '教研社区', subtitle: '跨校名师教研交流、精品公开课观摩与教案分享', hero: true, heroTheme: 'campus', layout: 'C' },
  { id: 'teacher-message', path: '/teacher/messages', role: 'teacher', title: '家校沟通', layout: 'D' },
  { id: 'teacher-ai', path: '/teacher/ai', role: 'teacher', title: 'AI 教学助手', subtitle: '备课、批改建议与学情诊断', hero: true, heroTheme: 'data', layout: 'C' },
  { id: 'teacher-profile', path: '/teacher/profile', role: 'teacher', title: '个人中心', layout: 'C' },

  { id: 'parent-home', path: '/parent/home', role: 'parent', title: '家长首页', subtitle: '随时掌握马小薯的学习与成长动态', hero: true, heroTheme: 'campus', layout: 'A' },
  { id: 'parent-report', path: '/parent/report', role: 'parent', title: '学情报告', subtitle: '全方位洞察马小薯的学情掌握与进步趋势', hero: true, heroTheme: 'data', layout: 'A' },
  { id: 'parent-schedule', path: '/parent/schedule', role: 'parent', title: '课表与考勤', subtitle: '查看孩子的每周课程安排与每日到校、直播考勤记录', hero: true, heroTheme: 'campus', layout: 'B' },
  { id: 'parent-portfolio', path: '/parent/portfolio', role: 'parent', title: '成长档案', subtitle: '珍藏马小薯的荣誉证书、优秀作品与成长瞬间', hero: true, heroTheme: 'campus', layout: 'E' },
  { id: 'parent-message', path: '/parent/messages', role: 'parent', title: '家校沟通', subtitle: '与老师保持沟通，及时了解孩子在校情况', layout: 'D' },
  { id: 'parent-fees', path: '/parent/fees', role: 'parent', title: '服务与缴费', subtitle: '便捷管理课程订单、校园服务与电子发票', hero: true, heroTheme: 'campus', states: ['default', 'paid'], layout: 'A' },
  { id: 'parent-health', path: '/parent/health', role: 'parent', title: '身心健康', subtitle: '关注孩子体能发展、用眼健康与情绪状态', hero: true, heroTheme: 'campus', layout: 'A' },
  { id: 'parent-safety', path: '/parent/safety', role: 'parent', title: '安全守护', subtitle: '合理安排使用时长，管控使用时段，及时接收异常提醒', hero: true, heroTheme: 'campus', layout: 'A' },
  { id: 'parent-education', path: '/parent/education', role: 'parent', title: '家庭教育', subtitle: '科学育儿指南、青春期沟通与亲子共读课堂', hero: true, heroTheme: 'campus', layout: 'E' },
  { id: 'parent-ai', path: '/parent/ai', role: 'parent', title: 'AI 学情助手', subtitle: '把成绩讲成家长听得懂的话', hero: true, heroTheme: 'data', layout: 'C' },
  { id: 'parent-profile', path: '/parent/profile', role: 'parent', title: '个人中心', subtitle: '管理账号、绑定孩子与消息提醒', hero: true, heroTheme: 'campus', layout: 'A' },
  { id: 'parent-child', path: '/parent/children', role: 'parent', title: '孩子管理', subtitle: '管理已绑定的学生账号、学习权限与家庭成员', hero: true, heroTheme: 'campus', layout: 'C' },

  { id: 'admin-dashboard', path: '/admin/dashboard', role: 'admin', title: '运营大盘', subtitle: '全校教学运营核心指标与实时数据监控', layout: 'A' },
  { id: 'admin-users', path: '/admin/users', role: 'admin', title: '用户管理', subtitle: '统一管理全校学生、家长账号与角色权限', layout: 'B' },
  { id: 'admin-teachers', path: '/admin/teachers', role: 'admin', title: '教师管理', subtitle: '管理教师资质认证、授课排班与教学绩效考核', layout: 'B' },
  { id: 'admin-class', path: '/admin/classes', role: 'admin', title: '班级管理', subtitle: '统一维护班级建制、班主任配置与考勤概览', layout: 'B' },
  { id: 'admin-courses', path: '/admin/courses', role: 'admin', title: '课程管理', subtitle: '统筹全校课程上架、分类目录与质量巡检', layout: 'B' },
  { id: 'admin-review', path: '/admin/review', role: 'admin', title: '内容审核', subtitle: 'AI 智能初筛 + 人工复核，守护校园绿色清朗学习环境', states: ['default', 'empty'], layout: 'B' },
  { id: 'admin-finance', path: '/admin/finance', role: 'admin', title: '订单与财务', subtitle: '全平台课程订单流水、退费审批与财务对账中心', layout: 'B' },
  { id: 'admin-ai', path: '/admin/ai', role: 'admin', title: 'AI 运营助手', subtitle: '一句话查指标、看异常、出简报', layout: 'C' },
  { id: 'admin-settings', path: '/admin/settings', role: 'admin', title: '系统设置', subtitle: '配置学校基础信息、角色权限、安全策略与系统日志', layout: 'C' }
]

export const ROLE_LABEL: Record<string, string> = {
  public: '公共', student: '学生端', teacher: '教师端', parent: '家长端', admin: '管理后台'
}

export function screensByRole(role: string): ScreenDef[] {
  return SCREENS.filter(function (s) { return s.role === role })
}
