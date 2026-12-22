import type { BarItem, MetricItem, StatItem, TagItem, TimelineItem } from '@/types'
import { addDays, cnDate, cnWeekday, isoDate, todayOffset } from '@/utils/date'

// 教师端演示数据（全部为示例数据，不含真实学生信息）
// 口径：文案与字段照线稿 teacher-*.html；数值在合计不合理处做了修正（见文件末尾说明）
// M1-8：所有日期都按打开页面的当天推算，避免出现「发布早于今天、截止已过期」之类的矛盾。

const NOW = new Date()

function atTime(dayOffset: number, hm: string): string {
  return isoDate(addDays(NOW, dayOffset)) + ' ' + hm
}

function dotDate(dayOffset: number): string {
  return isoDate(addDays(NOW, dayOffset)).replace(/-/g, '.')
}

function clockTime(d: Date): string {
  const p = function (n: number) { return (n < 10 ? '0' : '') + n }
  return p(d.getHours()) + ':' + p(d.getMinutes())
}

// 家校消息时间：按当前时刻往前推，跨天时自动改为「昨天 / M月D日」，不出现未来时间。
function stampAgo(minutes: number): { day: string; time: string } {
  const d = new Date(NOW.getTime() - minutes * 60000)
  const startToday = new Date(NOW.getFullYear(), NOW.getMonth(), NOW.getDate()).getTime()
  const startD = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  const diff = Math.round((startToday - startD) / 86400000)
  const hm = clockTime(d)
  if (diff <= 0) return { day: '今天 ' + hm, time: hm }
  if (diff === 1) return { day: '昨天 ' + hm, time: '昨天' }
  return { day: cnDate(d) + ' ' + hm, time: cnDate(d) }
}

// 今日课表状态：按当前时刻判断未开始 / 进行中 / 已结束，避免下午还显示「进行中」。
function scheduleItem(start: string, end: string, title: string): TimelineItem {
  const mins = NOW.getHours() * 60 + NOW.getMinutes()
  const toMin = function (s: string) { const p = s.split(':'); return Number(p[0]) * 60 + Number(p[1]) }
  const time = start + ' – ' + end
  if (mins < toMin(start)) return { time: time, title: title, tag: { text: '未开始', tone: 'outline' }, muted: true }
  if (mins <= toMin(end)) return { time: time, title: title, tag: { text: '进行中', tone: 'ok' } }
  return { time: time, title: title, tag: { text: '已结束', tone: 'outline' }, muted: true }
}

/* ---------- T-01 教学工作台 ---------- */
export interface TeacherTask { id: string; label: string; done: boolean; tag: TagItem }
export interface TeacherTile { label: string; sub: string; icon: string; route: string }

export interface TeacherHome {
  stats: StatItem[]
  schedule: TimelineItem[]
  tasks: TeacherTask[]
  aiBrief: {
    value: number
    title: string
    text: string
    linkText: string
    route: string
    degradedText: string
  }
  tiles: TeacherTile[]
}

const home: TeacherHome = {
  stats: [
    { label: '授课班级', value: '3', unit: '个（135人）', icon: 'users' },
    { label: '待批改作业', value: '18', unit: '份', icon: 'clipboard' },
    { label: '今日直播', value: '14:00', icon: 'video' },
    { label: '家长未读消息', value: '4', unit: '条', icon: 'message' }
  ] as StatItem[],
  schedule: [
    scheduleItem('08:30', '09:15', '七年级1班 · 数学（一元一次方程）'),
    scheduleItem('10:00', '10:45', '七年级2班 · 数学（一次函数）'),
    scheduleItem('14:00', '14:45', '七年级3班 · 数学（几何初步）')
  ] as TimelineItem[],
  tasks: [
    { id: 't1', label: '批改七年级2班一次函数作业', done: true, tag: { text: '已完成', tone: 'ok' } },
    { id: 't2', label: '备课明天的「二元一次方程组」', done: true, tag: { text: '已完成', tone: 'ok' } },
    { id: 't3', label: '发布本周数学作业', done: false, tag: { text: '今天', tone: 'warn' } },
    { id: 't4', label: '复核 3 份 AI 预批改结果', done: false, tag: { text: '待复核', tone: 'info' } },
    { id: 't5', label: '回复 4 条家长消息', done: false, tag: { text: '今天', tone: 'warn' } }
  ] as TeacherTask[],
  aiBrief: {
    value: 86,
    title: '七年级2班一次函数作业',
    text: '平均正确率 86%，建议重点讲解第 8 题',
    linkText: '点此查看详细解析',
    route: '/teacher/analytics',
    degradedText: '智能讲解暂不可用，已切换为模板简报：本次作业平均正确率 86%，请按批改结果安排讲评。'
  },
  tiles: [
    { label: '备课中心', sub: '教案与课件', icon: 'book-open', route: '/teacher/lessons' },
    { label: '发布作业', sub: '作业与测评', icon: 'clipboard', route: '/teacher/homework' },
    { label: '学情通报', sub: '班级分析', icon: 'chart', route: '/teacher/analytics' },
    { label: '组卷系统', sub: '题库与组卷', icon: 'file-text', route: '/teacher/question-bank' }
  ] as TeacherTile[]
}

/* ---------- T-02 班级管理 ---------- */
export interface RosterRow {
  id: string
  name: string
  avatar: string
  studentNo: string
  scoreText: string
  score: number
  attendance: 'present' | 'late' | 'leave'
  attendanceText: string
  attendanceTone: 'ok' | 'warn' | 'info'
  submitRate: number
}
export interface NoticeItem { id: string; title: string; time: string }
export interface ClassDuty {
  today: string
  groups: { name: string; rank: number; tag?: TagItem }[]
  note: string
}
export interface ClassInfo {
  stats: StatItem[]
  roster: RosterRow[]
  duty: ClassDuty
  notices: NoticeItem[]
}

const dutyNote = '小组竞赛说明：按本周作业提交率与课堂表现累计小组积分，每周一班会公布排名。'

const classes: Record<string, ClassInfo> = {
  '七年级2班（班主任）': {
    stats: [
      { label: '班级人数', value: '45', unit: '人', icon: 'users' },
      { label: '今日出勤', value: '45/45', icon: 'check-circle' },
      { label: '平均作业率', value: '96%', icon: 'clipboard' },
      { label: '本周流动红旗', value: '荣誉班级', icon: 'trophy' }
    ] as StatItem[],
    roster: [
      { id: 'r1', name: '马小薯', avatar: '马', studentNo: '20260702', scoreText: '优', score: 98, attendance: 'present', attendanceText: '已到', attendanceTone: 'ok', submitRate: 100 },
      { id: 'r2', name: '李同学', avatar: '李', studentNo: '20260703', scoreText: '优', score: 95, attendance: 'present', attendanceText: '已到', attendanceTone: 'ok', submitRate: 100 },
      { id: 'r3', name: '张同学', avatar: '张', studentNo: '20260704', scoreText: '良', score: 89, attendance: 'present', attendanceText: '已到', attendanceTone: 'ok', submitRate: 96 },
      { id: 'r4', name: '王同学', avatar: '王', studentNo: '20260705', scoreText: '良', score: 86, attendance: 'present', attendanceText: '已到', attendanceTone: 'ok', submitRate: 93 }
    ] as RosterRow[],
    duty: {
      today: '马小薯、李同学',
      groups: [
        { name: '第1组', rank: 1, tag: { text: '荣誉徽章', tone: 'ok' } },
        { name: '第2组', rank: 2 },
        { name: '第3组', rank: 3 }
      ],
      note: dutyNote
    },
    notices: [
      { id: 'n1', title: '本周五家长会通知', time: atTime(-1, '16:20') },
      { id: 'n2', title: '数学作业提交时间调整', time: atTime(-4, '09:10') }
    ] as NoticeItem[]
  },
  '七年级1班': {
    stats: [
      { label: '班级人数', value: '44', unit: '人', icon: 'users' },
      { label: '今日出勤', value: '43/44', icon: 'check-circle' },
      { label: '平均作业率', value: '91%', icon: 'clipboard' },
      { label: '本周流动红旗', value: '未获得', icon: 'trophy' }
    ] as StatItem[],
    roster: [
      { id: 'r11', name: '李明', avatar: '李', studentNo: '20260711', scoreText: '良', score: 88, attendance: 'present', attendanceText: '已到', attendanceTone: 'ok', submitRate: 97 },
      { id: 'r12', name: '王芳', avatar: '王', studentNo: '20260712', scoreText: '优', score: 94, attendance: 'present', attendanceText: '已到', attendanceTone: 'ok', submitRate: 100 },
      { id: 'r13', name: '赵磊', avatar: '赵', studentNo: '20260713', scoreText: '中', score: 76, attendance: 'late', attendanceText: '迟到', attendanceTone: 'warn', submitRate: 88 },
      { id: 'r14', name: '周婷', avatar: '周', studentNo: '20260714', scoreText: '优', score: 91, attendance: 'leave', attendanceText: '请假', attendanceTone: 'info', submitRate: 95 }
    ] as RosterRow[],
    duty: {
      today: '王芳、赵磊',
      groups: [
        { name: '第2组', rank: 1, tag: { text: '荣誉徽章', tone: 'ok' } },
        { name: '第1组', rank: 2 },
        { name: '第3组', rank: 3 }
      ],
      note: dutyNote
    },
    notices: [
      { id: 'n3', title: '期末复习安排', time: atTime(-2, '15:00') }
    ] as NoticeItem[]
  },
  '七年级3班': {
    stats: [
      { label: '班级人数', value: '44', unit: '人', icon: 'users' },
      { label: '今日出勤', value: '42/44', icon: 'check-circle' },
      { label: '平均作业率', value: '94%', icon: 'clipboard' },
      { label: '本周流动红旗', value: '荣誉班级', icon: 'trophy' }
    ] as StatItem[],
    roster: [
      { id: 'r21', name: '陈宇', avatar: '陈', studentNo: '20260721', scoreText: '优', score: 93, attendance: 'present', attendanceText: '已到', attendanceTone: 'ok', submitRate: 100 },
      { id: 'r22', name: '刘洋', avatar: '刘', studentNo: '20260722', scoreText: '良', score: 85, attendance: 'present', attendanceText: '已到', attendanceTone: 'ok', submitRate: 96 },
      { id: 'r23', name: '孙悦', avatar: '孙', studentNo: '20260723', scoreText: '良', score: 82, attendance: 'late', attendanceText: '迟到', attendanceTone: 'warn', submitRate: 90 },
      { id: 'r24', name: '吴昊', avatar: '吴', studentNo: '20260724', scoreText: '中', score: 74, attendance: 'leave', attendanceText: '请假', attendanceTone: 'info', submitRate: 86 }
    ] as RosterRow[],
    duty: {
      today: '陈宇、刘洋',
      groups: [
        { name: '第3组', rank: 1, tag: { text: '荣誉徽章', tone: 'ok' } },
        { name: '第1组', rank: 2 },
        { name: '第2组', rank: 3 }
      ],
      note: dutyNote
    },
    notices: [
      { id: 'n4', title: '课堂纪律提醒', time: atTime(-5, '11:30') }
    ] as NoticeItem[]
  }
}

/* ---------- T-03 课程与备课 ---------- */
export interface LessonItem {
  id: string
  title: string
  subject: 'math' | 'chinese' | 'english' | 'science' | 'coding' | 'history' | 'geo' | 'art' | 'default'
  coverLabel: string
  kind: 'course' | 'video'
  status: TagItem
  collab: boolean
  shared?: number
  chapters?: string
  duration?: string
  updated: string
  created: string
  grade: '七年级' | '八年级'
  subjectName: '数学' | '语文'
  previewLabel: '预览课件' | '预览视频'
}
export interface LessonListRow { id: string; title: string; sub: string; subNum?: string; tag: TagItem }

export interface Lessons {
  tabs: { key: string; label: string; count?: number }[]
  gradeOptions: string[]
  sortOptions: { key: string; label: string }[]
  lessons: LessonItem[]
  mine: LessonListRow[]
  school: LessonListRow[]
  draft: LessonListRow[]
  courseOptions: string[]
  chapterOptions: string[]
}

const lessons: Lessons = {
  tabs: [
    { key: 'all', label: '全部课程' },
    { key: 'mine', label: '我的备课本', count: 3 },
    { key: 'school', label: '校本资源库', count: 2 },
    { key: 'draft', label: '草稿箱', count: 1 }
  ],
  gradeOptions: ['七年级数学', '七年级语文', '八年级数学', '全部年级科目'],
  sortOptions: [
    { key: 'updated', label: '最后修改时间' },
    { key: 'created', label: '创建时间' }
  ],
  lessons: [
    {
      id: 'l1', title: '初中数学·函数进阶', subject: 'math', coverLabel: '函数图像与性质', kind: 'course',
      status: { text: '进行中', tone: 'ok' }, collab: true, shared: 506, chapters: '4/12 节',
      updated: dotDate(-2), created: dotDate(-112), grade: '七年级', subjectName: '数学', previewLabel: '预览课件'
    },
    {
      id: 'l2', title: '一次函数图像与性质教案', subject: 'math', coverLabel: '一次函数图像', kind: 'course',
      status: { text: '备课中', tone: 'warn' }, collab: true, chapters: '2/8 节',
      updated: dotDate(-3), created: dotDate(-71), grade: '七年级', subjectName: '数学', previewLabel: '预览课件'
    },
    {
      id: 'l3', title: '有理数乘法微课视频', subject: 'math', coverLabel: '微课视频', kind: 'video',
      status: { text: '微课视频', tone: 'info' }, collab: false, duration: '15 分钟',
      updated: dotDate(-4), created: dotDate(-93), grade: '七年级', subjectName: '数学', previewLabel: '预览视频'
    },
    {
      id: 'l4', title: '期中复习专题课件', subject: 'math', coverLabel: '期中复习课件', kind: 'course',
      status: { text: '限时免费', tone: 'outline' }, collab: false, chapters: '6 章节',
      updated: dotDate(-7), created: dotDate(-55), grade: '七年级', subjectName: '数学', previewLabel: '预览课件'
    },
    {
      id: 'l5', title: '一元一次方程应用题教案', subject: 'math', coverLabel: '一元一次方程教案', kind: 'course',
      status: { text: '备课中', tone: 'warn' }, collab: true, shared: 128, chapters: '3/10 节',
      updated: dotDate(-8), created: dotDate(-63), grade: '七年级', subjectName: '数学', previewLabel: '预览课件'
    },
    {
      id: 'l6', title: '七年级语文·古诗文鉴赏课件', subject: 'chinese', coverLabel: '古诗文鉴赏课件', kind: 'course',
      status: { text: '限时免费', tone: 'outline' }, collab: false, chapters: '5 章节',
      updated: dotDate(-10), created: dotDate(-75), grade: '七年级', subjectName: '语文', previewLabel: '预览课件'
    }
  ] as LessonItem[],
  mine: [
    { id: 'm1', title: '初中数学·函数进阶', sub: '最近编辑 ' + dotDate(-2), tag: { text: '进行中', tone: 'ok' } },
    { id: 'm2', title: '一次函数图像与性质教案', sub: '最近编辑 ' + dotDate(-3), tag: { text: '备课中', tone: 'warn' } },
    { id: 'm3', title: '期中复习专题课件', sub: '最近编辑 ' + dotDate(-7), tag: { text: '限时免费', tone: 'outline' } }
  ] as LessonListRow[],
  school: [
    { id: 's1', title: '校本资源：七年级数学课件集', sub: '数学组共建 · 更新于 ' + dotDate(-12), tag: { text: '资源包', tone: 'outline' } },
    { id: 's2', title: '校本资源：期中复习题库', sub: '数学组共建 · 更新于 ' + dotDate(-20), tag: { text: '资源包', tone: 'outline' } }
  ] as LessonListRow[],
  draft: [
    { id: 'd1', title: '二元一次方程组教案（未命名）', sub: '保存于 ' + dotDate(-6), tag: { text: '草稿', tone: 'outline' } }
  ] as LessonListRow[],
  courseOptions: ['七年级数学', '七年级语文', '八年级数学'],
  chapterOptions: ['第 4 章 一次函数', '第 1 章 有理数', '第 5 章 几何初步']
}

/* ---------- T-04 作业与测评 ---------- */
export interface HomeworkItem {
  id: string
  title: string
  typeTag: TagItem
  klass: string
  deadline: string
  submitted: number
  total: number
  statusTag: TagItem
  category: 'pending' | 'closed' | 'draft'
  action: 'grade' | 'report' | 'edit'
  actionLabel: string
  publishedAt: string
}

export interface Homework {
  stats: StatItem[]
  chips: { key: string; label: string }[]
  sortOptions: { key: string; label: string }[]
  items: HomeworkItem[]
  classOptions: string[]
  typeOptions: string[]
}

const homework: Homework = {
  stats: [
    { label: '进行中作业', value: '4', unit: '份', icon: 'clipboard' },
    { label: '待批改提交', value: '18', unit: '份', icon: 'inbox' },
    { label: 'AI 自动批改率', value: '92%', icon: 'sparkles' },
    { label: '平均得分', value: '87.5', unit: '分', icon: 'award' }
  ] as StatItem[],
  chips: [
    { key: 'all', label: '全部' },
    { key: 'pending', label: '待批改' },
    { key: 'closed', label: '已截止' },
    { key: 'draft', label: '草稿' }
  ],
  sortOptions: [
    { key: 'published', label: '排序：最新发布' },
    { key: 'deadline', label: '截止时间' },
    { key: 'rate', label: '提交率' }
  ],
  items: [
    {
      id: 'h1', title: '有理数的乘法课后练习', typeTag: { text: '课后作业', tone: 'warn' }, klass: '七年级2班',
      deadline: todayOffset(1) + ' 18:00', submitted: 42, total: 45, statusTag: { text: 'AI 自动批改已完成', tone: 'ok' },
      category: 'pending', action: 'grade', actionLabel: '进入批改', publishedAt: isoDate(addDays(NOW, -2))
    },
    {
      id: 'h2', title: '一次函数单元测试卷', typeTag: { text: '单元测试', tone: 'info' }, klass: '七年级2班',
      deadline: todayOffset(2) + ' 18:00', submitted: 38, total: 45, statusTag: { text: 'AI 批改中', tone: 'info' },
      category: 'pending', action: 'grade', actionLabel: '进入批改', publishedAt: isoDate(addDays(NOW, -3))
    },
    {
      id: 'h3', title: '几何初步自主测评', typeTag: { text: '随堂练习', tone: 'ok' }, klass: '七年级2班',
      deadline: isoDate(addDays(NOW, -2)) + ' 18:00', submitted: 45, total: 45, statusTag: { text: '已批改完成', tone: 'outline' },
      category: 'closed', action: 'report', actionLabel: '查看报告', publishedAt: isoDate(addDays(NOW, -7))
    },
    {
      id: 'h4', title: '二元一次方程组课后练习', typeTag: { text: '课后作业', tone: 'warn' }, klass: '七年级1班',
      deadline: todayOffset(4) + ' 18:00', submitted: 0, total: 44, statusTag: { text: '草稿', tone: 'outline' },
      category: 'draft', action: 'edit', actionLabel: '继续编辑', publishedAt: isoDate(addDays(NOW, -1))
    },
    {
      id: 'h5', title: '一元一次方程随堂练习', typeTag: { text: '随堂练习', tone: 'ok' }, klass: '七年级3班',
      deadline: isoDate(addDays(NOW, -4)) + ' 18:00', submitted: 41, total: 44, statusTag: { text: '已批改完成', tone: 'outline' },
      category: 'closed', action: 'report', actionLabel: '查看报告', publishedAt: isoDate(addDays(NOW, -6))
    },
    {
      id: 'h6', title: '期末复习模拟卷', typeTag: { text: '单元测试', tone: 'info' }, klass: '七年级2班',
      deadline: todayOffset(3) + ' 18:00', submitted: 12, total: 45, statusTag: { text: 'AI 批改中', tone: 'info' },
      category: 'pending', action: 'grade', actionLabel: '进入批改', publishedAt: isoDate(addDays(NOW, -1))
    }
  ] as HomeworkItem[],
  classOptions: ['七年级2班', '七年级1班', '七年级3班'],
  typeOptions: ['课后作业', '单元测试', '随堂练习', '假期作业']
}

/* ---------- T-05 学情分析 ---------- */
export interface MasteryItem { name: string; value: number; weak?: boolean }
export interface WarningRow {
  id: string
  name: string
  avatar: string
  studentNo: string
  avg: string
  weakPoint: string
  level: TagItem
}
export interface AnalyticsInfo {
  stats: StatItem[]
  mastery: MasteryItem[]
  distribution: BarItem[]
  diagnosis: string
  degradedText: string
  warnings: WarningRow[]
}

const analytics: Record<string, AnalyticsInfo> = {
  '七年级2班（班主任）': {
    stats: [
      { label: '班级平均分', value: '87.5', unit: '分', icon: 'chart', trend: 'up' },
      { label: '及格率', value: '97.8%', icon: 'check-circle' },
      { label: '优秀率', value: '42%', icon: 'trophy' },
      { label: '需重点关注学生', value: '3', unit: '人', icon: 'alert-triangle' }
    ] as StatItem[],
    mastery: [
      { name: '有理数', value: 88 },
      { name: '一次函数', value: 74 },
      { name: '几何证明', value: 55, weak: true },
      { name: '古诗文鉴赏', value: 60, weak: true },
      { name: '统计与概率', value: 58 }
    ] as MasteryItem[],
    distribution: [
      { label: '<60', value: 1, text: '1', light: true },
      { label: '60-79', value: 8, text: '8', light: true },
      { label: '80-89', value: 22, text: '22', peak: true },
      { label: '90-100', value: 14, text: '14' }
    ] as BarItem[],
    diagnosis: '部分学生在「几何证明」上存在薄弱，建议加强针对性训练，并布置巩固练习。',
    degradedText: '智能讲解暂不可用，已切换为模板建议：按知识点掌握度从低到高安排讲评，先讲「几何证明」。',
    warnings: [
      { id: 'w1', name: '张小明', avatar: '张', studentNo: '20220301', avg: '87.98', weakPoint: '几何证明', level: { text: '关注', tone: 'warn' } },
      { id: 'w2', name: '李小华', avatar: '李', studentNo: '20220302', avg: '87.85', weakPoint: '几何证明', level: { text: '关注', tone: 'warn' } },
      { id: 'w3', name: '王小红', avatar: '王', studentNo: '20220303', avg: '87.77', weakPoint: '几何证明', level: { text: '关注', tone: 'warn' } }
    ] as WarningRow[]
  },
  '七年级1班': {
    stats: [
      { label: '班级平均分', value: '84.2', unit: '分', icon: 'chart', trend: 'down' },
      { label: '及格率', value: '93.2%', icon: 'check-circle' },
      { label: '优秀率', value: '34%', icon: 'trophy' },
      { label: '需重点关注学生', value: '3', unit: '人', icon: 'alert-triangle' }
    ] as StatItem[],
    mastery: [
      { name: '有理数', value: 82 },
      { name: '一次函数', value: 68, weak: true },
      { name: '几何证明', value: 49, weak: true },
      { name: '古诗文鉴赏', value: 57, weak: true },
      { name: '统计与概率', value: 61 }
    ] as MasteryItem[],
    distribution: [
      { label: '<60', value: 2, text: '2', light: true },
      { label: '60-79', value: 12, text: '12', light: true },
      { label: '80-89', value: 20, text: '20', peak: true },
      { label: '90-100', value: 10, text: '10' }
    ] as BarItem[],
    diagnosis: '一次函数的图像与性质掌握不稳，建议用「列表—描点—连线」再走一遍建模过程。',
    degradedText: '智能讲解暂不可用，已切换为模板建议：按知识点掌握度从低到高安排讲评，先讲「一次函数」。',
    warnings: [
      { id: 'w11', name: '赵磊', avatar: '赵', studentNo: '20260713', avg: '76.40', weakPoint: '一次函数', level: { text: '重点关注', tone: 'bad' } },
      { id: 'w12', name: '李明', avatar: '李', studentNo: '20260711', avg: '88.10', weakPoint: '几何证明', level: { text: '关注', tone: 'warn' } },
      { id: 'w13', name: '周婷', avatar: '周', studentNo: '20260714', avg: '91.20', weakPoint: '统计与概率', level: { text: '关注', tone: 'warn' } }
    ] as WarningRow[]
  },
  '七年级3班': {
    stats: [
      { label: '班级平均分', value: '89.6', unit: '分', icon: 'chart', trend: 'up' },
      { label: '及格率', value: '100%', icon: 'check-circle' },
      { label: '优秀率', value: '48%', icon: 'trophy' },
      { label: '需重点关注学生', value: '3', unit: '人', icon: 'alert-triangle' }
    ] as StatItem[],
    mastery: [
      { name: '有理数', value: 92 },
      { name: '一次函数', value: 81 },
      { name: '几何证明', value: 63, weak: true },
      { name: '古诗文鉴赏', value: 66 },
      { name: '统计与概率', value: 70 }
    ] as MasteryItem[],
    distribution: [
      { label: '<60', value: 0, text: '0', light: true },
      { label: '60-79', value: 5, text: '5', light: true },
      { label: '80-89', value: 19, text: '19' },
      { label: '90-100', value: 20, text: '20', peak: true }
    ] as BarItem[],
    diagnosis: '整体掌握扎实，几何证明的辅助线作法可作为下阶段提升点。',
    degradedText: '智能讲解暂不可用，已切换为模板建议：按知识点掌握度从低到高安排讲评，先讲「几何证明」。',
    warnings: [
      { id: 'w21', name: '吴昊', avatar: '吴', studentNo: '20260724', avg: '74.30', weakPoint: '几何证明', level: { text: '重点关注', tone: 'bad' } },
      { id: 'w22', name: '孙悦', avatar: '孙', studentNo: '20260723', avg: '82.10', weakPoint: '几何证明', level: { text: '关注', tone: 'warn' } },
      { id: 'w23', name: '刘洋', avatar: '刘', studentNo: '20260722', avg: '85.40', weakPoint: '统计与概率', level: { text: '关注', tone: 'warn' } }
    ] as WarningRow[]
  }
}

/* ---------- T-06 题库与组卷 ---------- */
export interface QuestionItem {
  id: string
  no: number
  type: '单选' | '填空' | '解答' | '计算' | '证明'
  difficulty: '基础' | '中等' | '压轴'
  difficultyValue: number
  used: number
  stem: string
  formulas: string[]
  tags: string[]
  figure: boolean
  version: string
  grade: string
}
export interface BasketItem { id: string; type: '单选' | '填空' | '解答'; difficultyValue: number }

export interface QuestionBank {
  versions: string[]
  grades: string[]
  types: string[]
  difficulties: string[]
  sortOptions: { key: string; label: string }[]
  questions: QuestionItem[]
  basket: BasketItem[]
}

const questionBank: QuestionBank = {
  versions: ['人教版', '苏科版', '浙教版', '北师大版'],
  grades: ['七年级', '八年级', '九年级'],
  types: ['全部', '选择', '填空', '解答', '计算', '证明'],
  difficulties: ['全部', '基础', '中等', '压轴'],
  sortOptions: [
    { key: 'used', label: '排序：使用次数' },
    { key: 'new', label: '最新收录' },
    { key: 'easy', label: '难度从低到高' }
  ],
  questions: [
    {
      id: '10241', no: 1, type: '单选', difficulty: '中等', difficultyValue: 0.52, used: 245,
      stem: '已知关于 x 的一元一次方程 ax + b = 0 的解为…',
      formulas: ['x', 'ax + b = 0'],
      tags: ['代数', '一元一次方程', '解的性质'],
      figure: true, version: '人教版', grade: '七年级'
    },
    {
      id: '10242', no: 2, type: '填空', difficulty: '中等', difficultyValue: 0.52, used: 245,
      stem: '已知关于 x 的一元一次方程 ax + b = 0 的解为 x = -1，则 a - b 的值为___。',
      formulas: ['x', 'ax + b = 0', 'x = -1', 'a - b'],
      tags: ['代数', '一元一次方程'],
      figure: false, version: '人教版', grade: '七年级'
    },
    {
      id: '10243', no: 3, type: '单选', difficulty: '中等', difficultyValue: 0.52, used: 245,
      stem: '下列各式中，是一元一次方程的是（　）。',
      formulas: [],
      tags: ['代数', '解的性质'],
      figure: false, version: '人教版', grade: '七年级'
    },
    {
      id: '10244', no: 4, type: '填空', difficulty: '中等', difficultyValue: 0.52, used: 245,
      stem: '计算：√(x²)（x ≥ 0）= ___。',
      formulas: ['√(x²)', 'x ≥ 0'],
      tags: ['代数', '计算'],
      figure: false, version: '人教版', grade: '七年级'
    }
  ] as QuestionItem[],
  // 试题篮初始 6 题（单选 2 / 填空 2 / 解答 2），预计难度 0.52
  basket: [
    { id: 'b1', type: '单选', difficultyValue: 0.45 },
    { id: 'b2', type: '单选', difficultyValue: 0.5 },
    { id: 'b7', type: '填空', difficultyValue: 0.5 },
    { id: 'b8', type: '填空', difficultyValue: 0.52 },
    { id: 'b11', type: '解答', difficultyValue: 0.6 },
    { id: 'b12', type: '解答', difficultyValue: 0.57 }
  ] as BasketItem[]
}

/* ---------- T-07 直播教学 ---------- */
export interface LiveChatMsg { id: string; name: string; avatar: string; text: string; tag?: TagItem }
export interface LiveHand { id: string; name: string; avatar: string; status: string; agreed: boolean }
export interface LiveStudent { id: string; name: string; avatar: string; online: boolean }

export interface Live {
  title: string
  klass: string
  topic: string
  online: number
  total: number
  startSeconds: number
  boardTools: { key: string; label: string; icon: string }[]
  controls: { key: string; label: string; icon: string; primary?: boolean }[]
  chat: LiveChatMsg[]
  hands: LiveHand[]
  students: LiveStudent[]
  quiz: {
    title: string
    stem: string
    options: { key: string; text: string }[]
    answer: string
  }
}

const live: Live = {
  title: '七年级2班 · 一次函数专题直播',
  klass: '七年级2班',
  topic: '一次函数专题',
  online: 44,
  total: 45,
  startSeconds: 32 * 60 + 15,
  boardTools: [
    { key: 'pen', label: '画笔', icon: 'pen' },
    { key: 'highlight', label: '荧光笔', icon: 'highlight' },
    { key: 'eraser', label: '橡皮', icon: 'eraser' },
    { key: 'upload', label: '上传PPT', icon: 'upload' }
  ],
  controls: [
    { key: 'plan', label: '课程安排', icon: 'calendar' },
    { key: 'quiz', label: '发起随堂答题', icon: 'list-checks', primary: true },
    { key: 'roll', label: '随机点名', icon: 'user', primary: true },
    { key: 'share', label: '屏幕共享', icon: 'presentation' }
  ],
  chat: [
    { id: 'c1', name: '李同学', avatar: '李', text: '老师这题怎么做？', tag: { text: '允许上台', tone: 'ok' } },
    { id: 'c2', name: '张同学', avatar: '张', text: '听懂了', tag: { text: '允许上台', tone: 'ok' } },
    { id: 'c3', name: '张同学', avatar: '张', text: '打卡了', tag: { text: '连麦', tone: 'info' } },
    { id: 'c4', name: '李同学', avatar: '李', text: '打卡了', tag: { text: '连麦', tone: 'info' } },
    { id: 'c5', name: '李同学', avatar: '李', text: '老师这题怎么做？' },
    { id: 'c6', name: '张同学', avatar: '张', text: '打卡了' }
  ] as LiveChatMsg[],
  hands: [
    { id: 'hd1', name: '张同学', avatar: '张', status: '举手等待连麦', agreed: false },
    { id: 'hd2', name: '王同学', avatar: '王', status: '举手等待连麦', agreed: false },
    { id: 'hd3', name: '赵同学', avatar: '赵', status: '举手等待连麦', agreed: false }
  ] as LiveHand[],
  students: [
    { id: 'st1', name: '马小薯', avatar: '马', online: true },
    { id: 'st2', name: '李同学', avatar: '李', online: true },
    { id: 'st3', name: '张同学', avatar: '张', online: true },
    { id: 'st4', name: '王同学', avatar: '王', online: false }
  ] as LiveStudent[],
  quiz: {
    title: '第 1 题 · 一次函数的图像',
    stem: '一次函数 y = 2x + 1 的图像经过下列哪个点？',
    options: [
      { key: 'A', text: '(0, 1)' },
      { key: 'B', text: '(1, 0)' },
      { key: 'C', text: '(0, -1)' },
      { key: 'D', text: '(-1, 0)' }
    ],
    answer: 'A'
  }
}

/* ---------- T-08 教研社区 ---------- */
export interface PostItem {
  id: string
  category: 'open' | 'lesson' | 'topic' | 'research'
  title: string
  author: string
  avatar: string
  meta: string
  tag?: TagItem
  body: string
  bodyNum?: string
  tags: string[]
  figure?: boolean
  attach?: string
  comments: number
  likes: number
  marks: number
  liked: boolean
  marked: boolean
}
export interface LivePreview { id: string; title: string; time: string; speaker: string; avatar: string; booked: boolean }
export interface Mentor { id: string; rank: number; name: string; avatar: string; title: string; shares: number; followed: boolean }

export interface Community {
  chips: { key: string; label: string }[]
  posts: PostItem[]
  previews: LivePreview[]
  mentors: Mentor[]
  categories: string[]
}

const community: Community = {
  chips: [
    { key: 'all', label: '全部动态' },
    { key: 'open', label: '公开课观摩' },
    { key: 'lesson', label: '教案分享' },
    { key: 'topic', label: '命题研讨' },
    { key: 'research', label: '课题研究' }
  ],
  posts: [
    {
      id: 'p1', category: 'lesson',
      title: '【教案分享】新课标下初中一次函数情境教学设计',
      author: '王晓阳', avatar: '王', meta: '八年级数学组 · 2小时前',
      tag: { text: '进行中', tone: 'ok' },
      body: '以「最受欢迎的奶茶店」为情境导入一次函数，引导学生从生活实例中抽象出变量关系，经历「列表—描点—连线」的完整建模过程；再结合图像讨论 k、b 的实际意义，最后分组完成分层练习巩固建模思想。',
      tags: ['新课标', '初中数学', '一次函数'],
      attach: '《一次函数情境设计.docx》',
      comments: 24, likes: 158, marks: 45, liked: false, marked: false
    },
    {
      id: 'p2', category: 'topic',
      title: '【命题研讨】期中试卷压轴题命题思路复盘与难点拆解',
      author: '刘建国', avatar: '刘', meta: '七年级数学组 · 4小时前',
      body: '本次期中压轴题以一次函数与几何综合为背景，重点考查数形结合与分类讨论思想，班级平均得分率 42%。下面对命题立意、典型失分点与讲评建议做一次复盘。',
      bodyNum: '42%',
      tags: ['命题研讨', '一次函数', '几何综合'],
      figure: true,
      attach: '《期中压轴题分析.pdf》',
      comments: 18, likes: 92, marks: 21, liked: false, marked: false
    }
  ] as PostItem[],
  previews: [
    { id: 'lv1', title: '基于新教材的单元整体教学设计', time: cnDate(addDays(NOW, 2)) + ' ' + cnWeekday(addDays(NOW, 2)) + ' 19:30 – 20:30', speaker: '特级教师 张华', avatar: '张', booked: false },
    { id: 'lv2', title: '如何提升初中生几何直观素养', time: cnDate(addDays(NOW, 5)) + ' ' + cnWeekday(addDays(NOW, 5)) + ' 14:00 – 15:30', speaker: '教研员 李丽', avatar: '李', booked: false }
  ] as LivePreview[],
  mentors: [
    { id: 'mt1', rank: 1, name: '张华', avatar: '张', title: '特级教师', shares: 52, followed: false },
    { id: 'mt2', rank: 2, name: '王红', avatar: '王', title: '骨干教师', shares: 48, followed: false },
    { id: 'mt3', rank: 3, name: '刘建国', avatar: '刘', title: '高级教师', shares: 42, followed: false }
  ] as Mentor[],
  categories: ['教案分享', '公开课观摩', '命题研讨', '课题研究']
}

/* ---------- T-09 家校沟通 ---------- */
export interface ChatMsg {
  id: string
  from: 'parent' | 'me'
  text?: string
  /** 图片消息：压缩后的 dataURL 缩略图 */
  image?: string
  /** 文件消息：文件名 / 字节数 / MIME 类型 */
  fileName?: string
  fileSize?: number
  fileType?: string
  card?: {
    title: string
    date: string
    rows: { label: string; text: string; tone: 'ok' | 'warn' | 'bad' | 'info' }[]
    action: string
  }
}
export interface SessionItem {
  id: string
  name: string
  avatar: string
  avatarDark?: boolean
  last: string
  time: string
  kind: 'parent' | 'group'
  unread: boolean
  studentTag?: string
  studentAvatar?: string
  day: string
  messages: ChatMsg[]
  reply: string
}

export interface Messages {
  chips: { key: string; label: string }[]
  sessions: SessionItem[]
  quickReplies: { label: string; text: string }[]
  classOptions: string[]
}

const messages: Messages = {
  chips: [
    { key: 'all', label: '全部家长' },
    { key: 'unread', label: '未读消息' },
    { key: 'group', label: '班级群' }
  ],
  sessions: [
    {
      id: 's1', name: '马小薯家长 · 马妈妈', avatar: '马', last: '收到，谢谢王老师，我们会督促他继续加油的！',
      kind: 'parent', unread: false, studentTag: '马小薯（七年级2班）', studentAvatar: '马',
      time: stampAgo(25).time,
      day: stampAgo(25).day,
      messages: [
        { id: 'm1', from: 'parent', text: '王老师好，想问下马小薯今天的数学作业完成得怎么样？' },
        { id: 'm2', from: 'me', text: '马妈妈您好，今天马小薯在课堂上表现很积极，作业完成得也很好，基本掌握了有理数的乘法。这是他今天的作业反馈：' },
        {
          id: 'm3', from: 'me',
          card: {
            title: '学情反馈卡',
            date: isoDate(NOW),
            rows: [
              { label: '课堂表现', text: '优秀', tone: 'ok' },
              { label: '作业完成', text: '优秀', tone: 'ok' },
              { label: '需要提升', text: '计算细心', tone: 'warn' }
            ],
            action: '查看详情'
          }
        },
        { id: 'm4', from: 'parent', text: '收到，谢谢王老师，我们会督促他继续加油的！' }
      ] as ChatMsg[],
      reply: '收到，谢谢王老师！'
    },
    {
      id: 's2', name: '李同学家长', avatar: '李', last: '谢谢您的反馈和配合…',
      kind: 'parent', unread: true, studentTag: '李同学（七年级2班）', studentAvatar: '李',
      time: stampAgo(75).time,
      day: stampAgo(75).day,
      messages: [
        { id: 'm21', from: 'parent', text: '王老师，李同学这次单元测试成绩怎么样？' },
        { id: 'm22', from: 'me', text: '李同学这次单元测试 88 分，一次函数部分还需要多练习。' },
        { id: 'm23', from: 'parent', text: '谢谢您的反馈和配合…' }
      ] as ChatMsg[],
      reply: '好的，我们在家多督促他练习。'
    },
    {
      id: 's3', name: '七年级2班家长群（45人）', avatar: '群', avatarDark: true, last: '收到，谢谢老师的通知…',
      kind: 'group', unread: false,
      time: stampAgo(170).time,
      day: stampAgo(170).day,
      messages: [
        { id: 'm31', from: 'me', text: '【班级通知】本周五下午 15:00 召开家长会，请各位家长准时参加。' },
        { id: 'm32', from: 'parent', text: '收到，谢谢老师的通知…' }
      ] as ChatMsg[],
      reply: '收到，谢谢老师！'
    },
    {
      id: 's4', name: '张同学家长', avatar: '张', last: '收到，我们会督促他完成的…',
      kind: 'parent', unread: true, studentTag: '张同学（七年级2班）', studentAvatar: '张',
      time: stampAgo(26 * 60).time,
      day: stampAgo(26 * 60).day,
      messages: [
        { id: 'm41', from: 'parent', text: '王老师，张同学今天的作业还没交吗？' },
        { id: 'm42', from: 'me', text: '已经提醒他了，今天晚上前会补交。' },
        { id: 'm43', from: 'parent', text: '收到，我们会督促他完成的…' }
      ] as ChatMsg[],
      reply: '好的，麻烦您了。'
    }
  ] as SessionItem[],
  quickReplies: [
    { label: '发送学情卡片', text: '【学情卡片】马小薯本周课堂表现优秀，作业完成情况良好。' },
    { label: '发送作业提醒', text: '【作业提醒】请提醒孩子按时完成今天的数学作业。' },
    { label: '发送表扬信', text: '【表扬信】孩子在课堂上积极发言，特此表扬。' }
  ],
  classOptions: ['七年级2班', '七年级1班', '七年级3班', '全部班级']
}

/* ---------- T-10 个人中心 ---------- */
export interface Profile {
  name: string
  realName: string
  avatar: string
  tags: string[]
  subject: string
  phone: string
  email: string
  liveRemind: boolean
  liveRemindDesc: string
  classes: { label: string; value: string }[]
  honors: { label: string; value: string }[]
  account: { label: string; value: string }[]
  metrics: MetricItem[]
  assistant: string
}

const profile: Profile = {
  name: '王老师',
  realName: '王勇',
  avatar: '王',
  tags: ['高级数学教师', '七年级2班班主任', '教龄 10 年'],
  subject: '数学',
  phone: '138****6688',
  email: 'wangy@mpe.demo',
  liveRemind: true,
  liveRemindDesc: '直播开始前 10 分钟推送通知',
  classes: [
    { label: '本学期任教', value: '七年级2班（班主任）· 七年级1班 · 七年级3班' },
    { label: '学生总数', value: '135 人' },
    { label: '备课组', value: '七年级数学备课组' }
  ],
  honors: [
    { label: '荣誉 1', value: '区级优秀教师（2025）' },
    { label: '荣誉 2', value: '校教学能手（2024）' }
  ],
  account: [
    { label: '绑定手机', value: '138****6688' },
    { label: '邮箱', value: 'wangy@mpe.demo' }
  ],
  metrics: [
    { label: '累计授课', value: '86', unit: '节', icon: 'presentation' },
    { label: '批改作业', value: '1240', unit: '份', icon: 'clipboard' },
    { label: '家长好评率', value: '99', unit: '%', icon: 'thumb' }
  ] as MetricItem[],
  assistant: '今天也要继续加油哦，老师！'
}

export const teacherData = {
  home: home,
  classes: classes,
  lessons: lessons,
  homework: homework,
  analytics: analytics,
  questionBank: questionBank,
  live: live,
  community: community,
  messages: messages,
  profile: profile
}

// 写操作返回体（演示）
export const teacherWriteResult = { ok: true }

/*
 * 数据修正说明（线稿原文与合计不一致处）：
 * 1. T-01 今日授课课表：线稿 3 节全部标「进行中」，按时间修正为第 1 节进行中、其余未开始。
 * 2. T-05 成绩分布：线稿 4 段人数合计 77，与班级 45 人不符，已按 45 人重排（1 / 8 / 22 / 14）。
 * 3. T-02 花名册：线稿 4 行成绩与提交率完全相同，保留姓名与学号，数值按演示需要错开。
 * 4. T-04 作业列表：线稿 3 条、规格书 4 条，按规格书补足到 6 条以支撑「3 页」分页。
 * 5. T-03 备课列表：线稿 4 条、规格书 6 条，补足到 6 条（新增 2 条演示教案）。
 */
