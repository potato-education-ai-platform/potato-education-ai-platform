import type { NavItem, Role } from '@/types'

// 四端导航（顺序即视觉顺序）；todo 项为规格书 Q-01～Q-03 的缺页
export const NAV: Record<string, NavItem[]> = {
  student: [
    { key: 'student-home', label: '学习首页', icon: 'home', route: '/student/home' },
    { key: 'student-courses', label: '课程中心', icon: 'book-open', route: '/student/courses' },
    { key: 'student-classroom', label: '在线课堂', icon: 'play-circle', route: '/student/classroom' },
    { key: 'student-live', label: '直播课堂', icon: 'video', route: '/student/live' },
    { key: 'student-homework', label: '作业与考试', icon: 'clipboard', route: '/student/homework' },
    { key: 'student-practice', label: '练习中心', icon: 'target', route: '/student/practice' },
    { key: 'student-ai-tutor', label: 'AI 学伴', icon: 'sparkles', route: '/student/ai-tutor' },
    { key: 'student-growth', label: '成长报告', icon: 'chart', route: '/student/growth' },
    { key: 'student-portfolio', label: '成长档案', icon: 'award', route: '/student/portfolio' },
    { key: 'student-community', label: '同伴社区', icon: 'users', route: '/student/community' },
    { key: 'student-explore', label: '探索发现', icon: 'compass', route: '/student/explore' },
    { key: 'student-tools', label: '学习工具', icon: 'calculator', route: '/student/tools' },
    { key: 'student-schedule', label: '课表与考勤', icon: 'calendar', route: '/student/schedule' },
    { key: 'student-message', label: '家校沟通', icon: 'message', route: '/student/messages' },
    { key: 'student-profile', label: '个人中心', icon: 'user', route: '/student/profile' }
  ],
  teacher: [
    { key: 'teacher-home', label: '教学工作台', icon: 'home', route: '/teacher/home' },
    { key: 'teacher-class', label: '班级管理', icon: 'users', route: '/teacher/classes' },
    { key: 'teacher-lessons', label: '课程与备课', icon: 'book-open', route: '/teacher/lessons' },
    { key: 'teacher-homework', label: '作业与测评', icon: 'clipboard', route: '/teacher/homework' },
    { key: 'teacher-analytics', label: '学情分析', icon: 'chart', route: '/teacher/analytics' },
    { key: 'teacher-question-bank', label: '题库与组卷', icon: 'file-text', route: '/teacher/question-bank' },
    { key: 'teacher-live', label: '直播教学', icon: 'video', route: '/teacher/live' },
    { key: 'teacher-community', label: '教研社区', icon: 'message', route: '/teacher/community' },
    { key: 'teacher-message', label: '家校沟通', icon: 'mail', route: '/teacher/messages' },
    { key: 'teacher-ai', label: 'AI 教学助手', icon: 'sparkles', route: '/teacher/ai' },
  { key: 'teacher-profile', label: '个人中心', icon: 'user', route: '/teacher/profile' }
  ],
  parent: [
    { key: 'parent-home', label: '家长首页', icon: 'home', route: '/parent/home' },
    { key: 'parent-report', label: '学情报告', icon: 'chart', route: '/parent/report' },
    { key: 'parent-schedule', label: '课表与考勤', icon: 'calendar', route: '/parent/schedule' },
    { key: 'parent-portfolio', label: '成长档案', icon: 'award', route: '/parent/portfolio' },
    { key: 'parent-message', label: '家校沟通', icon: 'message', route: '/parent/messages' },
    { key: 'parent-fees', label: '服务与缴费', icon: 'wallet', route: '/parent/fees' },
    { key: 'parent-health', label: '身心健康', icon: 'heart', route: '/parent/health' },
    { key: 'parent-safety', label: '安全守护', icon: 'shield', route: '/parent/safety' },
    { key: 'parent-education', label: '家庭教育', icon: 'book-open', route: '/parent/education' },
    { key: 'parent-child', label: '孩子管理', icon: 'users', route: '/parent/children' },
    { key: 'parent-ai', label: 'AI 学情助手', icon: 'sparkles', route: '/parent/ai' },
  { key: 'parent-profile', label: '个人中心', icon: 'user', route: '/parent/profile' }
  ],
  admin: [
    { key: 'admin-dashboard', label: '运营大盘', icon: 'pie', route: '/admin/dashboard' },
    { key: 'admin-ai', label: 'AI 运营助手', icon: 'sparkles', route: '/admin/ai' },
  { key: 'admin-users', label: '用户管理', icon: 'users', route: '/admin/users' },
    { key: 'admin-teachers', label: '教师管理', icon: 'user', route: '/admin/teachers' },
    { key: 'admin-class', label: '班级管理', icon: 'grid', route: '/admin/classes' },
    { key: 'admin-courses', label: '课程管理', icon: 'book-open', route: '/admin/courses' },
    { key: 'admin-review', label: '内容审核', icon: 'shield-check', route: '/admin/review' },
    { key: 'admin-finance', label: '订单与财务', icon: 'wallet', route: '/admin/finance' },
    { key: 'admin-settings', label: '系统设置', icon: 'settings', route: '/admin/settings' }
  ]
}

// 学生 / 家长 H5 底部导航（对齐《系统详细设计》：学生 / 家长 H5 用底部导航）
export const BOTTOM_NAV: Record<string, string[]> = {
  student: ['student-home', 'student-courses', 'student-homework', 'student-ai-tutor', 'student-profile'],
  parent: ['parent-home', 'parent-report', 'parent-message', 'parent-fees', 'parent-child']
}

export const BRAND: Record<string, { name: string; sub: string; search: string }> = {
  student: { name: '马铃薯教育', sub: 'AI 学习平台', search: '搜索课程、知识点或内容…' },
  teacher: { name: '马铃薯教育', sub: '教师工作台', search: '搜索课程、知识点或班级…' },
  parent: { name: '马铃薯教育', sub: '家长端', search: '搜索学情、通知或教育内容…' },
  admin: { name: '马铃薯教育 · 管理后台', sub: '管理后台', search: '搜索用户、课程、订单或日志…' }
}

export function navOf(role: Role): NavItem[] {
  return NAV[role] || []
}
