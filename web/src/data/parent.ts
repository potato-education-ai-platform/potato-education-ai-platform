import type { BarItem, ListRow, StatItem, TimelineItem } from '@/types'
import { addDays, cnDate, isoDate, todayOffset } from '@/utils/date'
import { mockDbGet, mockDbSet } from '@/api/mockDb'
import { ApiException, ERR } from '@/api/client'
import { mergeChildProfile, readChildProfileOverrides } from '@/views/parent/parentLocal'
import { educationArticles, educationChips as EDUCATION_CHIPS, educationHero } from '@/views/parent/educationContent'

// 家长端基础数据（不含真实学生信息）
// 数据按「当前孩子」分桶：c1 = 马小薯（七年级 2 班）/ c2 = 马小小（四年级 1 班）
// 切换孩子（顶栏胶囊 / 课表页 chips / 孩子管理页）后，各屏数据随之变化

// 日期一律按「当天」推算，避免写死的日期过期；模块加载时取一次基准
const TODAY = new Date()
function cnOffset(n: number): string { return cnDate(addDays(TODAY, n)) }
function monthOffset(n: number): string { return todayOffset(n).slice(0, 7) }
function dateTimeLabel(d: Date): string {
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  return isoDate(d) + ' ' + hh + ':' + mm
}
function nowLabel(): string { return dateTimeLabel(new Date()) }

export interface ParentChild {
  id: string
  name: string
  klass: string
  studentNo: string
  school: string
  avatar: string
}

export interface LeaveRecord {
  id: string
  childId: string
  childName: string
  type: string
  date: string
  reason: string
  status: string
  createdAt: string
}

export interface ChildSettings {
  maxHours: number
  nightOff: boolean
  community: boolean
  gameLimit: boolean
  studyWindow: string
  nightWindow: string
}

export interface FeeOrder {
  id: string
  title: string
  serviceType: string
  serviceKey: 'service' | 'course'
  amount: string
  payTime: string
  status: 'unpaid' | 'paid'
}

export interface FeeInvoice {
  id: string
  title: string
  amount: string
  date: string
}

export const parentChildren: ParentChild[] = [
  { id: 'c1', name: '马小薯', klass: '七年级 2 班', studentNo: '20260702', school: '马铃薯中学', avatar: '薯' },
  { id: 'c2', name: '马小小', klass: '四年级 1 班', studentNo: '20290915', school: '马铃薯小学', avatar: '小' }
]

function isConfirmedChild(id: string): boolean {
  return parentChildren.some(function (c) { return c.id === id })
}

// 只接受已确认孩子 id（parentChildren 内），未知或缺失一律返回空串，绝不回退到其他孩子
export function childOf(params: Record<string, unknown> | undefined): string {
  const id = params && typeof params.childId === 'string' ? params.childId : ''
  return isConfirmedChild(id) ? id : ''
}

function childName(id: string): string {
  const c = parentChildren.find(function (x) { return x.id === id })
  if (!c) return ''
  const override = readChildProfileOverrides()[id]
  return override && typeof override.name === 'string' && override.name.trim() ? override.name.trim() : c.name
}

// ---------------------------------------------------------------- 可变业务状态
// 请假记录 / 学习时间与权限 / 订单 / 消息 / 会议回复 / 咨询预约等写操作，
// 统一持久化到 mockDb（键前缀 parent.*），刷新页面后仍可恢复。
const DB_KEYS = {
  leave: 'parent.leaveRecords',
  settings: 'parent.settings',
  orders: 'parent.orders',
  invoices: 'parent.invoices',
  messages: 'parent.messages',
  meetings: 'parent.meetings',
  counsel: 'parent.counsel',
  notify: 'parent.notifySettings',
  pending: 'parent.pendingChildren',
  codes: 'parent.codeIssued'
} as const

const DEFAULT_SETTINGS: Record<string, ChildSettings> = {
  c1: { maxHours: 2.5, nightOff: true, community: true, gameLimit: true, studyWindow: '06:30 – 21:30', nightWindow: '21:30 – 次日 06:30' },
  c2: { maxHours: 1.5, nightOff: true, community: false, gameLimit: true, studyWindow: '07:00 – 20:30', nightWindow: '20:30 – 次日 07:00' }
}
const DEFAULT_ORDERS: Record<string, FeeOrder[]> = {
  c1: [
    { id: 'o1', title: '2026 秋季课后托管与拓展服务', serviceType: '校园服务', serviceKey: 'service', amount: '¥380.00', payTime: '—', status: 'unpaid' },
    { id: 'o2', title: '初中数学思维训练课程包', serviceType: '课程包', serviceKey: 'course', amount: '¥1280.00', payTime: todayOffset(-30), status: 'paid' },
    { id: 'o3', title: '2026 秋季午餐订餐服务', serviceType: '校园服务', serviceKey: 'service', amount: '¥600.00', payTime: todayOffset(-34), status: 'paid' }
  ],
  c2: [
    { id: 'o1', title: '2026 秋季课后托管服务', serviceType: '校园服务', serviceKey: 'service', amount: '¥260.00', payTime: '—', status: 'unpaid' },
    { id: 'o2', title: '小学数学思维启蒙课程包', serviceType: '课程包', serviceKey: 'course', amount: '¥880.00', payTime: todayOffset(-25), status: 'paid' },
    { id: 'o3', title: '2026 秋季午餐订餐服务', serviceType: '校园服务', serviceKey: 'service', amount: '¥480.00', payTime: todayOffset(-34), status: 'paid' }
  ]
}
const DEFAULT_INVOICES: Record<string, FeeInvoice[]> = {
  c1: [
    { id: 'i1', title: '初中数学思维训练课程包', amount: '¥1280.00', date: todayOffset(-30) },
    { id: 'i2', title: '2026 秋季午餐订餐服务', amount: '¥600.00', date: todayOffset(-34) },
    { id: 'i3', title: '2026 春季午餐订餐服务', amount: '¥600.00', date: todayOffset(-180) }
  ],
  c2: []
}

function cloneValue<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}
function emptyChildIdError(): ApiException {
  return new ApiException(ERR.PARAM, 'MPE-01-001', 'parent-param', '请先选择已确认的孩子，再执行操作。')
}
function paramError(message: string): ApiException {
  return new ApiException(ERR.PARAM, message, 'parent-param', message)
}
function businessError(code: string, message: string): ApiException {
  return new ApiException(code, message, 'parent-business', message)
}

function loadSettings(): Record<string, ChildSettings> {
  const saved = mockDbGet<Record<string, Partial<ChildSettings>>>(DB_KEYS.settings, {})
  const out: Record<string, ChildSettings> = {}
  for (const id of Object.keys(DEFAULT_SETTINGS)) {
    out[id] = { ...DEFAULT_SETTINGS[id], ...(saved && typeof saved[id] === 'object' && saved[id] ? saved[id] : {}) }
  }
  return out
}
function loadOrders(): Record<string, FeeOrder[]> {
  const saved = mockDbGet<Record<string, FeeOrder[]> | null>(DB_KEYS.orders, null)
  if (saved && typeof saved === 'object' && Array.isArray(saved.c1) && Array.isArray(saved.c2)) return saved
  return cloneValue(DEFAULT_ORDERS)
}
function loadInvoices(): Record<string, FeeInvoice[]> {
  const saved = mockDbGet<Record<string, FeeInvoice[]> | null>(DB_KEYS.invoices, null)
  if (saved && typeof saved === 'object' && Array.isArray(saved.c1) && Array.isArray(saved.c2)) return saved
  return cloneValue(DEFAULT_INVOICES)
}
function loadLeaveRecords(): LeaveRecord[] {
  const saved = mockDbGet<LeaveRecord[]>(DB_KEYS.leave, [])
  return Array.isArray(saved) ? saved : []
}
function loadPendingChildren(): Array<ParentChild & { status: 'pending'; source?: string; createdAt?: string }> {
  const saved = mockDbGet<any[]>(DB_KEYS.pending, [])
  return Array.isArray(saved) ? saved : []
}
function loadIssuedCodes(): Record<string, { code?: string; expiresAt?: number }> {
  const saved = mockDbGet<Record<string, { code?: string; expiresAt?: number }>>(DB_KEYS.codes, {})
  return saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {}
}

// ---------------------------------------------------------------- G-01 家长首页
const home = {
  c1: {
    stats: [
      { label: '本周学习时长', value: '14.5', unit: '小时', icon: 'clock' },
      { label: '作业完成率', value: '95%', icon: 'clipboard' },
      { label: '考勤状态', value: '正常全勤', icon: 'calendar' },
      { label: '教师新消息', value: '2', unit: '条', icon: 'message' }
    ] as StatItem[],
    todayTimeline: [
      { time: '08:30 – 09:15', title: '数学 · 有理数的乘法', tag: { text: '已出勤', tone: 'ok' } },
      { time: '10:00 – 10:45', title: '英语 · Unit 5', tag: { text: '已出勤', tone: 'ok' } },
      { time: '14:00 – 14:45', title: '语文 · 古诗鉴赏', tag: { text: '待考勤', tone: 'outline' }, muted: true }
    ] as TimelineItem[],
    homeworkFeed: [
      { id: 'h1', title: '数学作业：有理数的乘法', sub: '今天 12:30 提交', tag: { text: '优', tone: 'ok' } },
      { id: 'h2', title: '语文作业：古诗鉴赏', sub: '今天 10:12 提交', tag: { text: '待批改', tone: 'info' } },
      { id: 'h3', title: '英语作业：Unit 5 词汇小测', sub: '昨天 18:40 提交', tag: { text: '已提交', tone: 'outline' } },
      { id: 'h4', title: '数学练习：一元一次方程', sub: '昨天 · 已批改', tag: { text: '95 分', tone: 'ok' } }
    ] as ListRow[],
    aiBrief: {
      text: '马小薯本周在数学和英语上表现非常棒，作业按时完成，继续保持哦！',
      fallback: '本周学习数据已汇总：作业按时提交，课堂出勤正常。智能简报暂时不可用，先看看下方各科动态。',
      actionLabel: '查看详情',
      route: '/parent/report'
    },
    todos: [
      { id: 't1', label: '缴费：2026 秋季课后托管与拓展服务 ¥380.00', tag: { text: '待缴费', tone: 'warn' }, route: '/parent/fees' },
      { id: 't2', label: '家长会：' + cnOffset(5) + ' 16:30 确认是否参加', tag: { text: '待确认', tone: 'info' }, route: '/parent/messages' },
      { id: 't3', label: '数学错题订正 3 道', tag: { text: '待订正', tone: 'outline' }, route: '/parent/report' }
    ],
    quickEntries: [
      { key: 'leave', label: '请假申请', icon: 'calendar', kind: 'dialog' },
      { key: 'report', label: '查看报告', icon: 'chart', kind: 'route', route: '/parent/report' },
      { key: 'message', label: '联系老师', icon: 'message', kind: 'route', route: '/parent/messages' }
    ],
    leaveTypes: ['病假', '事假', '其他']
  },
  c2: {
    stats: [
      { label: '本周学习时长', value: '8.5', unit: '小时', icon: 'clock' },
      { label: '作业完成率', value: '100%', icon: 'clipboard' },
      { label: '考勤状态', value: '正常全勤', icon: 'calendar' },
      { label: '教师新消息', value: '1', unit: '条', icon: 'message' }
    ] as StatItem[],
    todayTimeline: [
      { time: '08:30 – 09:15', title: '语文 · 识字与朗读', tag: { text: '已出勤', tone: 'ok' } },
      { time: '10:00 – 10:45', title: '数学 · 两位数乘法', tag: { text: '已出勤', tone: 'ok' } },
      { time: '14:00 – 14:45', title: '英语 · 字母与发音', tag: { text: '待考勤', tone: 'outline' }, muted: true }
    ] as TimelineItem[],
    homeworkFeed: [
      { id: 'h1', title: '语文作业：朗读《秋天的雨》', sub: '今天 11:20 提交', tag: { text: '优', tone: 'ok' } },
      { id: 'h2', title: '数学作业：两位数乘法口算', sub: '今天 09:40 提交', tag: { text: '待批改', tone: 'info' } },
      { id: 'h3', title: '英语作业：字母书写练习', sub: '昨天 17:30 提交', tag: { text: '已提交', tone: 'outline' } },
      { id: 'h4', title: '数学练习：认识图形', sub: '昨天 · 已批改', tag: { text: '98 分', tone: 'ok' } }
    ] as ListRow[],
    aiBrief: {
      text: '马小小本周课堂参与度很高，朗读与书写都有进步，继续加油！',
      fallback: '本周学习数据已汇总：作业按时提交，课堂出勤正常。智能简报暂时不可用，先看看下方各科动态。',
      actionLabel: '查看详情',
      route: '/parent/report'
    },
    todos: [
      { id: 't1', label: '缴费：2026 秋季课后托管服务 ¥260.00', tag: { text: '待缴费', tone: 'warn' }, route: '/parent/fees' },
      { id: 't2', label: '家长会：' + cnOffset(6) + ' 15:30 确认是否参加', tag: { text: '待确认', tone: 'info' }, route: '/parent/messages' }
    ],
    quickEntries: [
      { key: 'leave', label: '请假申请', icon: 'calendar', kind: 'dialog' },
      { key: 'report', label: '查看报告', icon: 'chart', kind: 'route', route: '/parent/report' },
      { key: 'message', label: '联系老师', icon: 'message', kind: 'route', route: '/parent/messages' }
    ],
    leaveTypes: ['病假', '事假', '其他']
  }
}

// ---------------------------------------------------------------- G-02 学情报告
interface ReportRange {
  stats: StatItem[]
  fullMark: string
  bars: BarItem[]
  radar: { label: string; value: number }[]
  advice: string
  adviceFallback: string
  exams: { id: string; name: string; date: string; score: string; avg: string; comment: string }[]
}

const report: Record<string, Record<string, ReportRange>> = {
  c1: {
    week: {
      stats: [
        { label: '综合成绩', value: '89.6', unit: '分', icon: 'pie' },
        { label: '较上周提升', value: '+1.5%', icon: 'chart', trend: 'up' },
        { label: '课堂专注度', value: '95%', icon: 'eye' },
        { label: '错题订正率', value: '90%', icon: 'file-text' }
      ],
      fullMark: '满分 120',
      bars: [
        { label: '数学', value: 92, text: '92' },
        { label: '语文', value: 87, text: '87' },
        { label: '英语', value: 91, text: '91' },
        { label: '科学', value: 95, text: '95', peak: true },
        { label: '编程', value: 89, text: '89' }
      ],
      radar: [
        { label: '数学', value: 92 },
        { label: '语文', value: 80 },
        { label: '英语', value: 86 },
        { label: '科学', value: 91 },
        { label: '编程', value: 84 }
      ],
      advice: '本周数学与科学状态很好，语文阅读理解还可以多练两篇；周末可以和孩子一起订正错题。',
      adviceFallback: '本周各科成绩已汇总，语文相对薄弱，建议继续巩固阅读理解。智能建议暂时不可用。',
      exams: [
        { id: 'e1', name: '数学 · 第三单元随堂测', date: todayOffset(-2), score: '92 分', avg: '86 分', comment: '计算准确，步骤完整' },
        { id: 'e2', name: '英语 · Unit 5 词汇小测', date: todayOffset(-5), score: '91 分', avg: '84 分', comment: '词汇掌握扎实' },
        { id: 'e3', name: '语文 · 古诗鉴赏小测', date: todayOffset(-7), score: '87 分', avg: '81 分', comment: '意象理解有进步' }
      ]
    },
    month: {
      stats: [
        { label: '综合成绩', value: '90.2', unit: '分', icon: 'pie' },
        { label: '较上月提升', value: '+2.8%', icon: 'chart', trend: 'up' },
        { label: '课堂专注度', value: '92%', icon: 'eye' },
        { label: '错题订正率', value: '85%', icon: 'file-text' }
      ],
      fullMark: '满分 120',
      bars: [
        { label: '数学', value: 93, text: '93' },
        { label: '语文', value: 86, text: '86' },
        { label: '英语', value: 90, text: '90' },
        { label: '科学', value: 94, text: '94', peak: true },
        { label: '编程', value: 88, text: '88' }
      ],
      radar: [
        { label: '数学', value: 93 },
        { label: '语文', value: 81 },
        { label: '英语', value: 87 },
        { label: '科学', value: 92 },
        { label: '编程', value: 85 }
      ],
      advice: '本月整体稳中有升，科学探究能力进步明显；语文基础字词可以每天听写 5 个。',
      adviceFallback: '本月各科成绩已汇总，整体稳中有升。智能建议暂时不可用，可先查看下方测评详情。',
      exams: [
        { id: 'e1', name: '数学 · 阶段测评', date: todayOffset(-30), score: '95 分', avg: '88 分', comment: '思维活跃，解题思路清晰' },
        { id: 'e2', name: '科学 · 光与热测评', date: todayOffset(-33), score: '92 分', avg: '85 分', comment: '课堂互动积极，实验报告优秀' },
        { id: 'e3', name: '语文 · 阶段综合测评', date: todayOffset(-44), score: '88 分', avg: '82 分', comment: '阅读理解有进步，基础需巩固' }
      ]
    },
    term: {
      stats: [
        { label: '综合成绩', value: '91.5', unit: '分', icon: 'pie' },
        { label: '较上月提升', value: '+4.2%', icon: 'chart', trend: 'up' },
        { label: '课堂专注度', value: '94%', icon: 'eye' },
        { label: '错题订正率', value: '88%', icon: 'file-text' }
      ],
      fullMark: '满分 120',
      bars: [
        { label: '数学', value: 95, text: '95' },
        { label: '语文', value: 88, text: '88' },
        { label: '英语', value: 92, text: '92' },
        { label: '科学', value: 96, text: '96', peak: true },
        { label: '编程', value: 90, text: '90' }
      ],
      radar: [
        { label: '数学', value: 95 },
        { label: '语文', value: 82 },
        { label: '英语', value: 88 },
        { label: '科学', value: 92 },
        { label: '编程', value: 86 }
      ],
      advice: '小薯在数学和编程上表现优异，科学的探究能力也有提升。建议多关注语文阅读理解的巩固，继续保持好习惯哦！',
      adviceFallback: '本学期各科成绩已汇总，数学与科学表现突出，语文阅读理解仍需巩固。智能建议暂时不可用。',
      exams: [
        { id: 'e1', name: '数学 · 第三单元测评', date: todayOffset(-30), score: '95 分', avg: '88 分', comment: '思维活跃，解题思路清晰' },
        { id: 'e2', name: '科学 · 光与热测评', date: todayOffset(-33), score: '92 分', avg: '85 分', comment: '课堂互动积极，实验报告优秀' },
        { id: 'e3', name: '语文 · 阶段综合测评', date: todayOffset(-44), score: '88 分', avg: '82 分', comment: '阅读理解有进步，基础需巩固' }
      ]
    }
  },
  c2: {
    week: {
      stats: [
        { label: '综合成绩', value: '94.0', unit: '分', icon: 'pie' },
        { label: '较上周提升', value: '+1.2%', icon: 'chart', trend: 'up' },
        { label: '课堂专注度', value: '90%', icon: 'eye' },
        { label: '错题订正率', value: '92%', icon: 'file-text' }
      ],
      fullMark: '满分 100',
      bars: [
        { label: '语文', value: 94, text: '94', peak: true },
        { label: '数学', value: 92, text: '92' },
        { label: '英语', value: 90, text: '90' },
        { label: '科学', value: 95, text: '95' },
        { label: '美术', value: 93, text: '93' }
      ],
      radar: [
        { label: '语文', value: 94 },
        { label: '数学', value: 90 },
        { label: '英语', value: 86 },
        { label: '科学', value: 92 },
        { label: '美术', value: 93 }
      ],
      advice: '本周朗读和书写都很认真，英语字母发音可以多听多跟读。',
      adviceFallback: '本周各科成绩已汇总，英语相对薄弱，建议多听多跟读。智能建议暂时不可用。',
      exams: [
        { id: 'e1', name: '语文 · 第四单元随堂测', date: todayOffset(-2), score: '94 分', avg: '89 分', comment: '朗读流利，书写工整' },
        { id: 'e2', name: '数学 · 两位数乘法小测', date: todayOffset(-5), score: '92 分', avg: '87 分', comment: '计算速度快' },
        { id: 'e3', name: '英语 · 字母与发音小测', date: todayOffset(-7), score: '90 分', avg: '85 分', comment: '发音有进步' }
      ]
    },
    month: {
      stats: [
        { label: '综合成绩', value: '93.2', unit: '分', icon: 'pie' },
        { label: '较上月提升', value: '+2.0%', icon: 'chart', trend: 'up' },
        { label: '课堂专注度', value: '88%', icon: 'eye' },
        { label: '错题订正率', value: '90%', icon: 'file-text' }
      ],
      fullMark: '满分 100',
      bars: [
        { label: '语文', value: 93, text: '93' },
        { label: '数学', value: 91, text: '91' },
        { label: '英语', value: 88, text: '88' },
        { label: '科学', value: 94, text: '94', peak: true },
        { label: '美术', value: 92, text: '92' }
      ],
      radar: [
        { label: '语文', value: 93 },
        { label: '数学', value: 89 },
        { label: '英语', value: 85 },
        { label: '科学', value: 91 },
        { label: '美术', value: 92 }
      ],
      advice: '本月学习习惯稳定，课堂发言更积极了；英语可以每天坚持 10 分钟跟读。',
      adviceFallback: '本月各科成绩已汇总，学习习惯稳定。智能建议暂时不可用，可先查看下方测评详情。',
      exams: [
        { id: 'e1', name: '语文 · 阶段测评', date: todayOffset(-31), score: '93 分', avg: '88 分', comment: '阅读理解到位' },
        { id: 'e2', name: '数学 · 阶段测评', date: todayOffset(-34), score: '91 分', avg: '86 分', comment: '应用题还需多练' },
        { id: 'e3', name: '科学 · 观察与记录测评', date: todayOffset(-43), score: '94 分', avg: '89 分', comment: '记录完整、条理清楚' }
      ]
    },
    term: {
      stats: [
        { label: '综合成绩', value: '93.8', unit: '分', icon: 'pie' },
        { label: '较上月提升', value: '+3.1%', icon: 'chart', trend: 'up' },
        { label: '课堂专注度', value: '89%', icon: 'eye' },
        { label: '错题订正率', value: '91%', icon: 'file-text' }
      ],
      fullMark: '满分 100',
      bars: [
        { label: '语文', value: 94, text: '94' },
        { label: '数学', value: 92, text: '92' },
        { label: '英语', value: 89, text: '89' },
        { label: '科学', value: 95, text: '95', peak: true },
        { label: '美术', value: 93, text: '93' }
      ],
      radar: [
        { label: '语文', value: 94 },
        { label: '数学', value: 90 },
        { label: '英语', value: 86 },
        { label: '科学', value: 93 },
        { label: '美术', value: 93 }
      ],
      advice: '小小本学期进步明显，朗读与书写习惯都已养成；建议继续鼓励孩子多表达，数学应用题可以多读两遍题。',
      adviceFallback: '本学期各科成绩已汇总，整体进步明显。智能建议暂时不可用，可先查看下方测评详情。',
      exams: [
        { id: 'e1', name: '语文 · 阶段综合测评', date: todayOffset(-31), score: '94 分', avg: '88 分', comment: '阅读理解到位，书写工整' },
        { id: 'e2', name: '数学 · 阶段综合测评', date: todayOffset(-34), score: '92 分', avg: '86 分', comment: '计算准确，应用题有进步' },
        { id: 'e3', name: '英语 · 阶段综合测评', date: todayOffset(-43), score: '89 分', avg: '84 分', comment: '听力进步明显' }
      ]
    }
  }
}

export const reportRanges = [
  { key: 'week', label: '本周' },
  { key: 'month', label: '本月' },
  { key: 'term', label: '本学期' }
]

// ---------------------------------------------------------------- G-03 课表与考勤
interface TimetableCell { subject: string; teacher: string }
interface TimetableRow { time: string; no: string; cells: (TimetableCell | null)[] }

const schedule = {
  c1: {
    stats: [
      { label: '本月出勤', value: '20/20', unit: '天', icon: 'check-circle' },
      { label: '准时到校率', value: '100%', icon: 'calendar' },
      { label: '在线直播出勤', value: '100%', icon: 'video' },
      { label: '请假', value: '0', unit: '次', icon: 'file-text' }
    ] as StatItem[],
    days: ['周一', '周二', '周三', '周四', '周五'],
    timetable: [
      { time: '08:30 – 09:15', no: '第一节', cells: [
        { subject: '数学', teacher: '王老师' }, { subject: '语文', teacher: '李老师' }, { subject: '英语', teacher: '张老师' }, { subject: '科学', teacher: '陈老师' }, { subject: '编程', teacher: '刘老师' }
      ] },
      { time: '09:30 – 10:15', no: '第二节', cells: [
        { subject: '语文', teacher: '李老师' }, { subject: '数学', teacher: '王老师' }, { subject: '数学', teacher: '王老师' }, { subject: '编程', teacher: '刘老师' }, { subject: '英语', teacher: '张老师' }
      ] },
      { time: '10:30 – 11:15', no: '第三节', cells: [
        { subject: '英语', teacher: '张老师' }, { subject: '科学', teacher: '陈老师' }, { subject: '语文', teacher: '李老师' }, { subject: '语文', teacher: '李老师' }, { subject: '数学', teacher: '王老师' }
      ] },
      { time: '11:30 – 12:15', no: '第四节', cells: [
        { subject: '科学', teacher: '陈老师' }, { subject: '英语', teacher: '张老师' }, { subject: '编程', teacher: '刘老师' }, { subject: '科学', teacher: '陈老师' }, { subject: '语文', teacher: '李老师' }
      ] },
      { time: '14:00 – 14:45', no: '第五节', cells: [
        { subject: '编程', teacher: '刘老师' }, { subject: '语文', teacher: '李老师' }, { subject: '数学', teacher: '王老师' }, { subject: '英语', teacher: '张老师' }, { subject: '科学', teacher: '陈老师' }
      ] },
      { time: '14:55 – 15:40', no: '第六节', cells: [
        { subject: '数学', teacher: '王老师' }, { subject: '英语', teacher: '张老师' }, { subject: '科学', teacher: '陈老师' }, { subject: '数学', teacher: '王老师' }, null
      ] }
    ] as TimetableRow[],
    attendance: {
      tag: '已到校',
      timeline: [
        { time: '07:52', title: '到校打卡', tag: { text: '正常', tone: 'ok' } },
        { time: '08:30', title: '第一节 · 数学课', tag: { text: '已签到', tone: 'ok' } },
        { time: '14:00', title: '第五节 · 编程课', tag: { text: '待考勤', tone: 'outline' }, muted: true }
      ] as TimelineItem[],
      summary: '今日打卡完毕，状态良好'
    },
    leaveTypes: ['病假', '事假', '其他']
  },
  c2: {
    stats: [
      { label: '本月出勤', value: '19/19', unit: '天', icon: 'check-circle' },
      { label: '准时到校率', value: '100%', icon: 'calendar' },
      { label: '在线直播出勤', value: '95%', icon: 'video' },
      { label: '请假', value: '1', unit: '次', icon: 'file-text' }
    ] as StatItem[],
    days: ['周一', '周二', '周三', '周四', '周五'],
    timetable: [
      { time: '08:30 – 09:15', no: '第一节', cells: [
        { subject: '语文', teacher: '周老师' }, { subject: '数学', teacher: '陈老师' }, { subject: '英语', teacher: '林老师' }, { subject: '语文', teacher: '周老师' }, { subject: '数学', teacher: '陈老师' }
      ] },
      { time: '09:30 – 10:15', no: '第二节', cells: [
        { subject: '数学', teacher: '陈老师' }, { subject: '语文', teacher: '周老师' }, { subject: '数学', teacher: '陈老师' }, { subject: '英语', teacher: '林老师' }, { subject: '语文', teacher: '周老师' }
      ] },
      { time: '10:30 – 11:15', no: '第三节', cells: [
        { subject: '英语', teacher: '林老师' }, { subject: '科学', teacher: '吴老师' }, { subject: '语文', teacher: '周老师' }, { subject: '美术', teacher: '许老师' }, { subject: '英语', teacher: '林老师' }
      ] },
      { time: '11:30 – 12:15', no: '第四节', cells: [
        { subject: '科学', teacher: '吴老师' }, { subject: '英语', teacher: '林老师' }, { subject: '美术', teacher: '许老师' }, { subject: '科学', teacher: '吴老师' }, { subject: '科学', teacher: '吴老师' }
      ] },
      { time: '14:00 – 14:45', no: '第五节', cells: [
        { subject: '美术', teacher: '许老师' }, { subject: '科学', teacher: '吴老师' }, { subject: '英语', teacher: '林老师' }, { subject: '数学', teacher: '陈老师' }, { subject: '美术', teacher: '许老师' }
      ] },
      { time: '14:55 – 15:40', no: '第六节', cells: [
        { subject: '语文', teacher: '周老师' }, { subject: '美术', teacher: '许老师' }, { subject: '科学', teacher: '吴老师' }, null, null
      ] }
    ] as TimetableRow[],
    attendance: {
      tag: '已到校',
      timeline: [
        { time: '07:58', title: '到校打卡', tag: { text: '正常', tone: 'ok' } },
        { time: '08:30', title: '第一节 · 语文课', tag: { text: '已签到', tone: 'ok' } },
        { time: '14:00', title: '第五节 · 美术课', tag: { text: '待考勤', tone: 'outline' }, muted: true }
      ] as TimelineItem[],
      summary: '今日打卡完毕，状态良好'
    },
    leaveTypes: ['病假', '事假', '其他']
  }
}

// ---------------------------------------------------------------- G-04 成长档案
export const portfolioChips = [
  { key: 'all', label: '全部记录' },
  { key: 'award', label: '荣誉获奖' },
  { key: 'work', label: '优秀作品' },
  { key: 'word', label: '教师寄语' },
  { key: 'practice', label: '实践活动' }
]

const portfolio = {
  c1: {
    overall: { label: '整合评价', stars: 4 },
    evaluation: [
      { label: '思想品德', icon: 'medal', stars: 5 },
      { label: '学业水平', icon: 'graduation', stars: 4 },
      { label: '身心健康', icon: 'heart', stars: 4 },
      { label: '艺术素养', icon: 'award', stars: 4 },
      { label: '劳动实践', icon: 'sprout', stars: 4 }
    ],
    records: [
      {
        id: 'r1', category: 'award', catLabel: '荣誉获奖', icon: 'trophy',
        art: { subject: 'math' as const, label: '数学思维竞赛二等奖' },
        title: '数学思维竞赛二等奖', tag: { text: '优秀', tone: 'ok' as const },
        date: todayOffset(-155), meta: '校级学科竞赛'
      },
      {
        id: 'r2', category: 'work', catLabel: '优秀作品', icon: 'pen',
        art: { subject: 'chinese' as const, label: '作文《秋日的校园》手稿' },
        title: '作文《秋日的校园》', tag: { text: '语文', tone: 'outline' as const },
        date: monthOffset(-64), meta: '已入选班级优秀作品集'
      },
      {
        id: 'r3', category: 'word', catLabel: '教师寄语', icon: 'message',
        teacher: { name: '期末评语', sub: '王老师 · 班主任（数学）', avatar: '王' },
        tags: ['积极主动', '善于思考'],
        text: '马小薯同学本学期表现积极，课堂上乐于思考、敢于表达，数学思维与逻辑能力进步明显；望假期保持阅读习惯，新学期再接再厉。'
      },
      {
        id: 'r4', category: 'practice', catLabel: '实践活动', icon: 'sprout',
        art: { subject: 'geo' as const, label: '环保志愿服务记录 1' },
        art2: { subject: 'science' as const, label: '环保志愿服务记录 2' },
        title: '环保志愿服务活动', tag: { text: '课外实践', tone: 'info' as const },
        date: todayOffset(-158), meta: '社区环保志愿服务'
      }
    ]
  },
  c2: {
    overall: { label: '整合评价', stars: 4 },
    evaluation: [
      { label: '思想品德', icon: 'medal', stars: 5 },
      { label: '学业水平', icon: 'graduation', stars: 4 },
      { label: '身心健康', icon: 'heart', stars: 5 },
      { label: '艺术素养', icon: 'award', stars: 5 },
      { label: '劳动实践', icon: 'sprout', stars: 4 }
    ],
    records: [
      {
        id: 'r1', category: 'award', catLabel: '荣誉获奖', icon: 'trophy',
        art: { subject: 'art' as const, label: '校园绘画展一等奖' },
        title: '校园绘画展一等奖', tag: { text: '优秀', tone: 'ok' as const },
        date: todayOffset(-193), meta: '校级艺术活动'
      },
      {
        id: 'r2', category: 'award', catLabel: '荣誉获奖', icon: 'medal',
        art: { subject: 'english' as const, label: '英语朗读比赛优秀奖' },
        title: '英语朗读比赛优秀奖', tag: { text: '优秀', tone: 'ok' as const },
        date: todayOffset(-83), meta: '校级学科活动'
      },
      {
        id: 'r3', category: 'work', catLabel: '优秀作品', icon: 'pen',
        art: { subject: 'art' as const, label: '手工《秋天的树》' },
        title: '手工《秋天的树》', tag: { text: '美术', tone: 'outline' as const },
        date: monthOffset(-60), meta: '已入选班级优秀作品集'
      },
      {
        id: 'r4', category: 'practice', catLabel: '实践活动', icon: 'sprout',
        art: { subject: 'science' as const, label: '植物观察记录 1' },
        art2: { subject: 'geo' as const, label: '植物观察记录 2' },
        title: '植物观察记录活动', tag: { text: '课外实践', tone: 'info' as const },
        date: todayOffset(-160), meta: '校园植物园观察'
      }
    ]
  }
}

// ---------------------------------------------------------------- G-05 家校沟通
interface ChatMessage {
  id: string
  from: 'them' | 'me'
  text?: string
  attachments?: ChatAttachment[]
  card?: {
    title: string
    rows: { label: string; value: string; num?: boolean }[]
    actions: { key: 'join' | 'leave'; label: string }[]
  }
}
interface ChatAttachment {
  name: string
  size: number
  kind: 'image' | 'file'
  dataUrl?: string
}

const messages = {
  c1: {
    notice: { title: '班级通知', text: '重要班级通知，近期马小薯学习安排与期中家长会信息，请家长留意查收。' },
    conversations: [
      {
        id: 'm1', name: '王老师 · 班主任', sub: '数学 / 班主任 · 七年级 2 班', avatar: '王', unread: 1,
        preview: '马小薯妈妈，您好！最近马小…',
        messages: [
          { id: 'x1', from: 'them', text: '马小薯妈妈，您好！最近马小薯在数学课上的表现很好，尤其在口头表达与逻辑思维上进步明显，课堂反应活跃、回答问题积极。特别是想和您聊聊下周的家长会安排。' },
          {
            id: 'x2', from: 'them',
            card: {
              title: '【家长会通知】七年级第二学期期中家长会',
              rows: [
                { label: '日期', value: todayOffset(5) + ' 16:30', num: true },
                { label: '地点', value: '学校阶梯教室' }
              ],
              actions: [
                { key: 'join' as const, label: '确认参加' },
                { key: 'leave' as const, label: '请假' }
              ]
            }
          },
          { id: 'x3', from: 'me', text: '好的，王老师，我们一定会按时参加的，谢谢王老师！' },
          { id: 'x4', from: 'me', text: '会议我们会准时出席的，谢谢王老师，辛苦了！' }
        ] as ChatMessage[]
      },
      {
        id: 'm2', name: '李老师 · 语文老师', sub: '语文 · 七年级 2 班', avatar: '李', unread: 0,
        preview: '近期消息：作文《秋日的校园》已批改',
        messages: [
          { id: 'y1', from: 'them', text: '马小薯妈妈，作文《秋日的校园》已批改完成，这次的结构和细节都比上次好，结尾的感悟很真诚。' },
          { id: 'y2', from: 'me', text: '好的，谢谢李老师！' }
        ] as ChatMessage[]
      },
      {
        id: 'm3', name: '张老师 · 英语老师', sub: '英语 · 七年级 2 班', avatar: '张', unread: 0,
        preview: '近期消息：Unit 5 词汇小测成绩已发布',
        messages: [
          { id: 'z1', from: 'them', text: '马小薯妈妈，Unit 5 词汇小测成绩已发布，91 分，听力部分全对，可以多鼓励孩子开口朗读。' }
        ] as ChatMessage[]
      },
      {
        id: 'm4', name: '七年级 2 班家长群', sub: '班级群 · 46 位家长', avatar: '群', avatarDark: true, unread: 0,
        preview: '王老师：下周家长会请准时参加',
        messages: [
          { id: 'g1', from: 'them', text: '各位家长好，下周家长会请准时参加，地点在学校阶梯教室。' },
          { id: 'g2', from: 'me', text: '收到，谢谢王老师。' }
        ] as ChatMessage[]
      }
    ],
    dayLabel: '今天 14:30',
    reply: '收到，我会在课后多关注一下，谢谢老师！'
  },
  c2: {
    notice: { title: '班级通知', text: '重要班级通知，近期马小小学习安排与期末汇报演出信息，请家长留意查收。' },
    conversations: [
      {
        id: 'm1', name: '周老师 · 班主任', sub: '语文 / 班主任 · 四年级 1 班', avatar: '周', unread: 1,
        preview: '马小小妈妈，您好！最近…',
        messages: [
          { id: 'x1', from: 'them', text: '马小小妈妈，您好！最近马小小在课堂上发言很积极，朗读声音洪亮，书写也比开学时工整了很多。下周有一场家长会，想邀请您参加。' },
          {
            id: 'x2', from: 'them',
            card: {
              title: '【家长会通知】四年级第一学期期末家长会',
              rows: [
                { label: '日期', value: todayOffset(6) + ' 15:30', num: true },
                { label: '地点', value: '学校报告厅' }
              ],
              actions: [
                { key: 'join' as const, label: '确认参加' },
                { key: 'leave' as const, label: '请假' }
              ]
            }
          },
          { id: 'x3', from: 'me', text: '好的，周老师，我们会按时参加，谢谢！' }
        ] as ChatMessage[]
      },
      {
        id: 'm2', name: '陈老师 · 数学老师', sub: '数学 · 四年级 1 班', avatar: '陈', unread: 0,
        preview: '近期消息：两位数乘法小测已批改',
        messages: [
          { id: 'y1', from: 'them', text: '马小小妈妈，两位数乘法小测已批改，92 分，应用题部分还可以多读两遍题。' }
        ] as ChatMessage[]
      },
      {
        id: 'm3', name: '林老师 · 英语老师', sub: '英语 · 四年级 1 班', avatar: '林', unread: 0,
        preview: '近期消息：字母与发音小测成绩已发布',
        messages: [
          { id: 'z1', from: 'them', text: '马小小妈妈，字母与发音小测成绩已发布，90 分，建议每天跟读 10 分钟。' }
        ] as ChatMessage[]
      },
      {
        id: 'm4', name: '四年级 1 班家长群', sub: '班级群 · 42 位家长', avatar: '群', avatarDark: true, unread: 0,
        preview: '周老师：下周家长会请准时参加',
        messages: [
          { id: 'g1', from: 'them', text: '各位家长好，下周家长会请准时参加，地点在学校报告厅。' },
          { id: 'g2', from: 'me', text: '收到，谢谢周老师。' }
        ] as ChatMessage[]
      }
    ],
    dayLabel: '今天 15:10',
    reply: '好的，谢谢老师，我们回家多练习。'
  }
}

// ---------------------------------------------------------------- G-06 服务与缴费
export const feeChips = [
  { key: 'all', label: '全部订单' },
  { key: 'unpaid', label: '待缴费' },
  { key: 'paid', label: '已支付' },
  { key: 'service', label: '校园服务' },
  { key: 'invoice', label: '发票管理' }
]

const feeServices = {
  c1: [
    { id: 's1', title: '午餐订餐', icon: 'utensils', art: { subject: 'default' as const, label: '每周营养菜谱' }, desc: '按日订餐 · 下周菜谱已更新', action: '去订餐' },
    { id: 's2', title: '校车接送', icon: 'truck', art: { subject: 'geo' as const, label: '校车接送线路' }, desc: '每日定点接送 · 当前线路 3', action: '去预约' },
    { id: 's3', title: '研学报名', icon: 'compass', art: { subject: 'science' as const, label: '研学实践活动' }, desc: '本期主题：科技馆探索之旅', action: '去报名' }
  ],
  c2: [
    { id: 's1', title: '午餐订餐', icon: 'utensils', art: { subject: 'default' as const, label: '每周营养菜谱' }, desc: '按日订餐 · 下周菜谱已更新', action: '去订餐' },
    { id: 's2', title: '校车接送', icon: 'truck', art: { subject: 'geo' as const, label: '校车接送线路' }, desc: '每日定点接送 · 当前线路 1', action: '去预约' },
    { id: 's3', title: '研学报名', icon: 'compass', art: { subject: 'history' as const, label: '研学实践活动' }, desc: '本期主题：博物馆奇妙日', action: '去报名' }
  ]
}

export const payMethods = [
  { key: 'wechat', label: '微信支付', tag: '推荐' },
  { key: 'alipay', label: '支付宝', tag: '' }
]

// ---------------------------------------------------------------- G-07 身心健康
const health = {
  c1: {
    stats: [
      { label: '体测达标', value: '4/4', unit: '项', icon: 'trophy', trend: 'up', trendText: '全部达标' },
      { label: '屏幕时长', value: '1.5', unit: '小时', icon: 'eye' },
      { label: '睡眠', value: '8.5', unit: '小时', icon: 'moon' },
      { label: '情绪状态', value: '积极愉悦', icon: 'smile' }
    ] as StatItem[],
    fitness: {
      tag: '本学期体测',
      bars: [
        { label: '肺活量', value: 92, text: '92%' },
        { label: '50 米跑', value: 88, text: '88%' },
        { label: '跳绳', value: 98, text: '98%', peak: true },
        { label: '坐位体前屈', value: 85, text: '85%' }
      ] as BarItem[],
      raw: [
        { label: '肺活量', value: '3200 ml' },
        { label: '50 米跑', value: '8.2 秒' },
        { label: '跳绳达标率', value: '98%' }
      ],
      passLine: '达标线 80%',
      note: '体测成绩较上学期均有提升，心肺耐力进步明显。'
    },
    screen: {
      donut: { value: 37, label: '1.5h', sub: '今日屏幕' },
      tag: '护眼提醒已开启',
      tip: '每 20 分钟提醒远眺放松；今日用时低于建议上限 4h。',
      weekAvg: '本周日均 2.6h',
      weekBars: [
        { label: '周一', value: 2.4, text: '2.4h' },
        { label: '周二', value: 2.9, text: '2.9h', peak: true },
        { label: '周三', value: 2.6, text: '2.6h' },
        { label: '周四', value: 2.1, text: '2.1h', light: true },
        { label: '周五', value: 2.8, text: '2.8h' },
        { label: '周六', value: 2.7, text: '2.7h' },
        { label: '周日', value: 2.5, text: '2.5h' }
      ] as BarItem[]
    },
    mood: {
      tag: '情绪稳定',
      donut: { value: 86, label: '86%', sub: '情绪稳定' },
      tips: ['保持积极的心态，面对日常挑战', '遇到困扰，多与信任的老师、家长沟通', '每天保障充足的休息与户外活动'],
      actionLabel: '预约心理老师'
    },
    counselTimes: ['本周三 16:30 – 17:00', '本周五 16:30 – 17:00', '下周一 16:30 – 17:00'],
    counselHint: '预约记录保存在本机，可在本页查看预约信息。'
  },
  c2: {
    stats: [
      { label: '体测达标', value: '4/4', unit: '项', icon: 'trophy', trend: 'up', trendText: '全部达标' },
      { label: '屏幕时长', value: '1.0', unit: '小时', icon: 'eye' },
      { label: '睡眠', value: '9.5', unit: '小时', icon: 'moon' },
      { label: '情绪状态', value: '活泼开朗', icon: 'smile' }
    ] as StatItem[],
    fitness: {
      tag: '本学期体测',
      bars: [
        { label: '肺活量', value: 90, text: '90%' },
        { label: '50 米跑', value: 94, text: '94%', peak: true },
        { label: '跳绳', value: 96, text: '96%' },
        { label: '坐位体前屈', value: 88, text: '88%' }
      ] as BarItem[],
      raw: [
        { label: '肺活量', value: '2400 ml' },
        { label: '50 米跑', value: '9.6 秒' },
        { label: '跳绳达标率', value: '96%' }
      ],
      passLine: '达标线 80%',
      note: '体测成绩较上学期均有提升，柔韧与协调性进步明显。'
    },
    screen: {
      donut: { value: 25, label: '1.0h', sub: '今日屏幕' },
      tag: '护眼提醒已开启',
      tip: '每 20 分钟提醒远眺放松；今日用时低于建议上限 3h。',
      weekAvg: '本周日均 1.8h',
      weekBars: [
        { label: '周一', value: 1.6, text: '1.6h' },
        { label: '周二', value: 1.9, text: '1.9h' },
        { label: '周三', value: 1.7, text: '1.7h' },
        { label: '周四', value: 1.5, text: '1.5h', light: true },
        { label: '周五', value: 2.0, text: '2.0h', peak: true },
        { label: '周六', value: 1.8, text: '1.8h' },
        { label: '周日', value: 1.7, text: '1.7h' }
      ] as BarItem[]
    },
    mood: {
      tag: '情绪稳定',
      donut: { value: 92, label: '92%', sub: '情绪稳定' },
      tips: ['保持积极的心态，面对日常挑战', '遇到困扰，多与信任的老师、家长沟通', '每天保障充足的休息与户外活动'],
      actionLabel: '预约心理老师'
    },
    counselTimes: ['本周四 16:00 – 16:30', '本周五 16:00 – 16:30', '下周二 16:00 – 16:30'],
    counselHint: '预约记录保存在本机，可在本页查看预约信息。'
  }
}

// ---------------------------------------------------------------- G-08 安全守护
const safety = {
  c1: {
    stats: [
      { label: '今日使用时长', value: '1.5', unit: '小时', icon: 'clock' },
      { label: '时段管控', value: '已开启', icon: 'shield' },
      { label: '异常提醒', value: '1', unit: '条', icon: 'alert-triangle' },
      { label: '安全评分', value: '92', unit: '分', icon: 'shield-check' }
    ] as StatItem[],
    usage: {
      total: '合计 1.5h',
      rows: [
        { label: '网课学习', hours: '1.0h', pct: 100 },
        { label: '作业练习', hours: '0.3h', pct: 30 },
        { label: '社区互动', hours: '0.2h', pct: 20 }
      ],
      note: '网课与作业时间不计入娱乐限制；社区互动仅可在允许时段内进行。'
    },
    alertsTag: '1 条新提醒',
    alerts: [
      { id: 'a1', title: '尝试在禁用时段使用平板', sub: '昨天 22:10 · 已自动拦截', tag: { text: '已拦截', tone: 'warn' as const } },
      { id: 'a2', title: '连续使用超过 45 分钟', sub: '上周五 · 已提醒休息', tag: { text: '已提醒', tone: 'info' as const } }
    ]
  },
  c2: {
    stats: [
      { label: '今日使用时长', value: '1.0', unit: '小时', icon: 'clock' },
      { label: '时段管控', value: '已开启', icon: 'shield' },
      { label: '异常提醒', value: '0', unit: '条', icon: 'alert-triangle' },
      { label: '安全评分', value: '96', unit: '分', icon: 'shield-check' }
    ] as StatItem[],
    usage: {
      total: '合计 1.0h',
      rows: [
        { label: '网课学习', hours: '0.7h', pct: 100 },
        { label: '作业练习', hours: '0.2h', pct: 30 },
        { label: '社区互动', hours: '0.1h', pct: 15 }
      ],
      note: '网课与作业时间不计入娱乐限制；社区互动仅可在允许时段内进行。'
    },
    alertsTag: '暂无新提醒',
    alerts: [
      { id: 'a1', title: '连续使用超过 45 分钟', sub: '上周三 · 已提醒休息', tag: { text: '已提醒', tone: 'info' as const } }
    ]
  }
}

// ---------------------------------------------------------------- G-09 家庭教育
export const educationChips = EDUCATION_CHIPS

const education = {
  hero: educationHero,
  articles: educationArticles,
  pageSize: 4
}

// ---------------------------------------------------------------- G-10 孩子管理
const guardians = [
  { id: 'g1', name: '马爸爸', avatar: '爸', role: '管理员（主账号）', roleTone: 'solid', phone: '138****1234', primary: true },
  { id: 'g2', name: '马妈妈', avatar: '妈', role: '共同监护人', roleTone: 'info', phone: '139****5678', primary: false },
  { id: 'g3', name: '外婆', avatar: '外', role: '仅查看权限', roleTone: 'outline', phone: '136****9012', primary: false }
]

const bindHint = '同一账号最多绑定 3 名子女；绑定后需学校或对方家长确认。'

// ---------------------------------------------------------------- 视图组装（接口返回体）
// 空态负载契约：childId 无效/为空时返回 empty: true、reason: "child-not-found"、childId: ""，
// 字段结构保持稳定且不包含任何孩子数据；绝不回退到 c1。
const EMPTY_REASON = 'child-not-found' as const
const EMPTY_SLIDER = { min: 1, max: 4, step: 0.5 }
const EMPTY_SETTINGS: ChildSettings = { maxHours: 0, nightOff: false, community: false, gameLimit: false, studyWindow: '', nightWindow: '' }
const ALLOWED_LEAVE_TYPES = ['病假', '事假', '其他']
const ALLOWED_PAY_METHODS = ['wechat', 'alipay']
const ALLOWED_MEETING_ACTIONS = ['join', 'leave']
const NOTIFY_KEYS = ['notice', 'report', 'fee', 'marketing']
const PENDING_STATUS = 'pending' as const
const CODE_TTL_SECONDS = 300
const MAX_REASON_LENGTH = 200
const MAX_MESSAGE_LENGTH = 500

function emptyPayload<T extends Record<string, unknown>>(shape: T): T & { childId: ''; childName: ''; empty: true; reason: typeof EMPTY_REASON } {
  return { ...shape, childId: '', childName: '', empty: true, reason: EMPTY_REASON }
}

function loadMessageLog(): Record<string, Record<string, ChatMessage[]>> {
  const saved = mockDbGet<Record<string, Record<string, ChatMessage[]>>>(DB_KEYS.messages, {})
  return saved && typeof saved === 'object' ? saved : {}
}
function loadMeetings(): Record<string, Record<string, 'join' | 'leave'>> {
  const saved = mockDbGet<Record<string, Record<string, 'join' | 'leave'>>>(DB_KEYS.meetings, {})
  return saved && typeof saved === 'object' ? saved : {}
}
interface CounselBooking {
  id: string
  childId: string
  time: string
  note: string
  status: string
  createdAt: string
}
function loadCounsel(): Record<string, CounselBooking[]> {
  const saved = mockDbGet<Record<string, CounselBooking[]>>(DB_KEYS.counsel, {})
  return saved && typeof saved === 'object' ? saved : {}
}
function loadNotify(): Record<string, boolean> {
  const saved = mockDbGet<Record<string, boolean>>(DB_KEYS.notify, {})
  return saved && typeof saved === 'object' ? saved : {}
}
function pushId(prefix: string): string {
  return prefix + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6)
}
const MAX_ATTACHMENTS = 3
const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024
const MAX_INLINE_IMAGE_CHARS = 500 * 1024
function normalizeAttachments(raw: unknown): ChatAttachment[] {
  if (raw === undefined || raw === null) return []
  if (!Array.isArray(raw)) throw paramError('附件格式无效，请重新选择文件')
  if (raw.length > MAX_ATTACHMENTS) throw paramError('一次最多发送 ' + MAX_ATTACHMENTS + ' 个附件')
  const out: ChatAttachment[] = []
  raw.forEach(function (item) {
    if (!item || typeof item !== 'object') return
    const r = item as Record<string, unknown>
    const name = typeof r.name === 'string' ? r.name.trim().slice(0, 120) : ''
    if (!name) throw paramError('附件缺少文件名')
    const size = typeof r.size === 'number' && Number.isFinite(r.size) && r.size >= 0 ? Math.round(r.size) : 0
    if (size > MAX_ATTACHMENT_BYTES) throw paramError('单个附件不能超过 5MB')
    const kind: 'image' | 'file' = r.kind === 'image' ? 'image' : 'file'
    const att: ChatAttachment = { name: name, size: size, kind: kind }
    if (kind === 'image' && typeof r.dataUrl === 'string' && /^data:image\/(png|jpeg|webp|gif);base64,/i.test(r.dataUrl) && r.dataUrl.length <= MAX_INLINE_IMAGE_CHARS) {
      att.dataUrl = r.dataUrl
    }
    out.push(att)
  })
  return out
}
function randomSixDigitCode(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      const arr = new Uint32Array(1)
      crypto.getRandomValues(arr)
      return String(100000 + (arr[0] % 900000))
    }
  } catch (e) { /* 回退到 Math.random */ }
  return String(100000 + Math.floor(Math.random() * 900000))
}

export const parentView = {
  home: function (childId: string) {
    if (!isConfirmedChild(childId)) {
      return emptyPayload({
        stats: [] as StatItem[],
        todayTimeline: [] as TimelineItem[],
        homeworkFeed: [] as ListRow[],
        aiBrief: { text: '', fallback: '', actionLabel: '', route: '/parent/report' },
        todos: [] as Array<{ id: string; label: string; tag?: { text: string; tone: string }; route?: string }>,
        quickEntries: [] as Array<{ key: string; label: string; icon: string; kind: string; route?: string }>,
        leaveTypes: [] as string[],
        leaveRecords: [] as LeaveRecord[]
      })
    }
    const d = home[childId as 'c1' | 'c2']
    return {
      childId: childId,
      childName: childName(childId),
      stats: d.stats,
      todayTimeline: d.todayTimeline,
      homeworkFeed: d.homeworkFeed,
      aiBrief: d.aiBrief,
      todos: d.todos,
      quickEntries: d.quickEntries,
      leaveTypes: d.leaveTypes,
      leaveRecords: loadLeaveRecords().filter(function (r) { return r.childId === childId })
    }
  },

  report: function (childId: string, range: string) {
    if (!isConfirmedChild(childId)) {
      return emptyPayload({
        range: 'term',
        ranges: reportRanges,
        stats: [] as StatItem[],
        fullMark: '',
        bars: [] as BarItem[],
        radar: [] as { label: string; value: number }[],
        advice: '',
        adviceFallback: '',
        exams: [] as { id: string; name: string; date: string; score: string; avg: string; comment: string }[]
      })
    }
    const byChild = report[childId]
    const r = byChild[range] || byChild.term
    return {
      childId: childId,
      childName: childName(childId),
      range: byChild[range] ? range : 'term',
      ranges: reportRanges,
      stats: r.stats,
      fullMark: r.fullMark,
      bars: r.bars,
      radar: r.radar,
      advice: r.advice,
      adviceFallback: r.adviceFallback,
      exams: r.exams
    }
  },

  schedule: function (childId: string) {
    if (!isConfirmedChild(childId)) {
      return emptyPayload({
        stats: [] as StatItem[],
        days: [] as string[],
        timetable: [] as TimetableRow[],
        attendance: { tag: '', timeline: [] as TimelineItem[], summary: '' },
        leaveTypes: [] as string[],
        leaveRecords: [] as LeaveRecord[]
      })
    }
    const d = schedule[childId as 'c1' | 'c2']
    return {
      childId: childId,
      childName: childName(childId),
      stats: d.stats,
      days: d.days,
      timetable: d.timetable,
      attendance: d.attendance,
      leaveTypes: d.leaveTypes,
      leaveRecords: loadLeaveRecords().filter(function (r) { return r.childId === childId })
    }
  },

  portfolio: function (childId: string) {
    if (!isConfirmedChild(childId)) {
      return emptyPayload({
        chips: portfolioChips,
        overall: { label: '', stars: 0 },
        evaluation: [] as Array<{ label: string; icon: string; stars: number }>,
        records: [] as any[]
      })
    }
    const d = portfolio[childId as 'c1' | 'c2']
    return {
      childId: childId,
      childName: childName(childId),
      chips: portfolioChips,
      overall: d.overall,
      evaluation: d.evaluation,
      records: d.records
    }
  },

  messages: function (childId: string) {
    if (!isConfirmedChild(childId)) {
      return emptyPayload({
        notice: { title: '', text: '' },
        conversations: [] as any[],
        dayLabel: '',
        reply: '',
        meetingStatus: {} as Record<string, string>
      })
    }
    const d = messages[childId as 'c1' | 'c2']
    const log = loadMessageLog()[childId] || {}
    const meetings = loadMeetings()[childId] || {}
    const conversations = d.conversations.map(function (c) {
      return { ...c, messages: (c.messages || []).concat(log[c.id] || []) }
    })
    return {
      childId: childId,
      childName: childName(childId),
      notice: d.notice,
      conversations: conversations,
      dayLabel: d.dayLabel,
      reply: d.reply,
      meetingStatus: meetings
    }
  },

  fees: function (childId: string, paid: boolean) {
    if (!isConfirmedChild(childId)) {
      return emptyPayload({
        stats: [] as StatItem[],
        chips: feeChips,
        pending: null as null | { id: string; title: string; amount: string; deadline: string; school: string; serviceType: string },
        orders: [] as FeeOrder[],
        invoices: [] as FeeInvoice[],
        services: [] as any[],
        payMethods: payMethods
      })
    }
    const rawOrders = loadOrders()[childId] || []
    // 已缴清态：同一骨架只换数据分支，不改动持久化状态本身
    const orders = paid
      ? rawOrders.map(function (o) {
          return o.status === 'paid'
            ? o
            : { id: o.id, title: o.title, serviceType: o.serviceType, serviceKey: o.serviceKey, amount: o.amount, payTime: todayOffset(0), status: 'paid' as const }
        })
      : rawOrders
    const invoices = loadInvoices()[childId] || []
    const unpaid = orders.filter(function (o) { return o.status === 'unpaid' })
    const first = unpaid[0]
    return {
      childId: childId,
      childName: childName(childId),
      stats: [
        { label: '待缴费账单', value: String(unpaid.length), unit: '笔 · ' + (first ? first.amount : '¥0.00'), icon: 'receipt' },
        { label: '已购课程包', value: String(orders.filter(function (o) { return o.serviceKey === 'course' }).length + 3), unit: '个', icon: 'package' },
        { label: '可开具发票', value: String(invoices.length), unit: '张', icon: 'file-text' }
      ] as StatItem[],
      chips: feeChips,
      pending: first ? {
        id: first.id,
        title: first.title,
        amount: first.amount,
        deadline: todayOffset(childId === 'c2' ? 6 : 3),
        school: childId === 'c2' ? '马铃薯小学' : '马铃薯中学',
        serviceType: first.serviceType
      } : null,
      orders: orders,
      invoices: invoices,
      services: feeServices[childId as 'c1' | 'c2'],
      payMethods: payMethods
    }
  },

  health: function (childId: string) {
    if (!isConfirmedChild(childId)) {
      return emptyPayload({
        stats: [] as StatItem[],
        fitness: { tag: '', bars: [] as BarItem[], raw: [] as { label: string; value: string }[], passLine: '', note: '' },
        screen: { donut: { value: 0, label: '', sub: '' }, tag: '', tip: '', weekAvg: '', weekBars: [] as BarItem[] },
        mood: { tag: '', donut: { value: 0, label: '', sub: '' }, tips: [] as string[], actionLabel: '' },
        counselTimes: [] as string[],
        counselHint: '',
        counselBookings: [] as CounselBooking[]
      })
    }
    const d = health[childId as 'c1' | 'c2']
    return {
      childId: childId,
      childName: childName(childId),
      stats: d.stats,
      fitness: d.fitness,
      screen: d.screen,
      mood: d.mood,
      counselTimes: d.counselTimes,
      counselHint: d.counselHint,
      counselBookings: loadCounsel()[childId] || []
    }
  },

  safety: function (childId: string) {
    if (!isConfirmedChild(childId)) {
      return emptyPayload({
        stats: [] as StatItem[],
        usage: { total: '', rows: [] as Array<{ label: string; hours: string; pct: number }>, note: '' },
        alertsTag: '',
        alerts: [] as any[],
        settings: { ...EMPTY_SETTINGS },
        slider: { ...EMPTY_SLIDER }
      })
    }
    const d = safety[childId as 'c1' | 'c2']
    return {
      childId: childId,
      childName: childName(childId),
      stats: d.stats,
      usage: d.usage,
      alertsTag: d.alertsTag,
      alerts: d.alerts,
      settings: loadSettings()[childId] || DEFAULT_SETTINGS[childId],
      slider: { min: 1, max: 4, step: 0.5 }
    }
  },

  education: function () {
    return {
      hero: education.hero,
      chips: educationChips,
      articles: education.articles,
      pageSize: education.pageSize
    }
  },

  children: function (childId: string) {
    if (!isConfirmedChild(childId)) {
      return emptyPayload({
        children: [] as ParentChild[],
        pendingChildren: [] as any[],
        settings: { ...EMPTY_SETTINGS },
        slider: { ...EMPTY_SLIDER },
        guardians: [] as any[],
        bindHint: bindHint,
        scopeNote: '设置仅对当前孩子生效，切换孩子后可分别管理。'
      })
    }
    return {
      childId: childId,
      children: parentChildren.map(function (c) { return mergeChildProfile(c) }),
      pendingChildren: loadPendingChildren().filter(function (p) { return p && p.status === PENDING_STATUS }),
      settings: loadSettings()[childId] || DEFAULT_SETTINGS[childId],
      slider: { min: 1, max: 4, step: 0.5 },
      guardians: guardians,
      bindHint: bindHint,
      scopeNote: '设置仅对当前孩子生效，切换孩子后可分别管理。'
    }
  },

  notifyState: function () {
    return loadNotify()
  },

  // ---- 写操作（均做入参校验并持久化到 mockDb） ----
  submitLeave: function (body: Record<string, unknown>) {
    const childId = childOf(body)
    if (!childId) throw emptyChildIdError()
    const type = typeof body.type === 'string' ? body.type.trim() : ''
    if (ALLOWED_LEAVE_TYPES.indexOf(type) < 0) throw paramError('请选择有效的请假类型')
    const date = typeof body.date === 'string' ? body.date.trim() : ''
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw paramError('请选择请假日期')
    const reason = typeof body.reason === 'string' ? body.reason.trim() : ''
    if (!reason) throw paramError('请填写请假事由')
    if (reason.length > MAX_REASON_LENGTH) throw paramError('请假事由请控制在 ' + MAX_REASON_LENGTH + ' 字以内')
    const record: LeaveRecord = {
      id: pushId('lv'),
      childId: childId,
      childName: childName(childId),
      type: type,
      date: date,
      reason: reason,
      status: '待审批',
      createdAt: nowLabel()
    }
    const list = loadLeaveRecords()
    list.unshift(record)
    mockDbSet(DB_KEYS.leave, list)
    return record
  },

  saveSettings: function (body: Record<string, unknown>) {
    const childId = childOf(body)
    if (!childId) throw emptyChildIdError()
    const settings = loadSettings()
    const cur = settings[childId] || DEFAULT_SETTINGS.c1
    const maxHours = body.maxHours === undefined ? cur.maxHours : Number(body.maxHours)
    if (!Number.isFinite(maxHours) || maxHours < 1 || maxHours > 4 || Math.round(maxHours * 2) !== maxHours * 2) {
      throw paramError('每日最长学习时间需在 1 到 4 小时之间，每次调整 0.5 小时')
    }
    const next: ChildSettings = {
      maxHours: maxHours,
      nightOff: typeof body.nightOff === 'boolean' ? body.nightOff : cur.nightOff,
      community: typeof body.community === 'boolean' ? body.community : cur.community,
      gameLimit: typeof body.gameLimit === 'boolean' ? body.gameLimit : cur.gameLimit,
      studyWindow: cur.studyWindow,
      nightWindow: cur.nightWindow
    }
    settings[childId] = next
    mockDbSet(DB_KEYS.settings, settings)
    return next
  },

  payOrder: function (body: Record<string, unknown>) {
    const childId = childOf(body)
    if (!childId) throw emptyChildIdError()
    const orderId = typeof body.orderId === 'string' ? body.orderId : ''
    if (!orderId) throw paramError('请选择要支付的订单')
    const method = typeof body.method === 'string' ? body.method : ''
    if (ALLOWED_PAY_METHODS.indexOf(method) < 0) throw paramError('请选择支付方式')
    const orders = loadOrders()
    const list = orders[childId] || []
    const order = list.find(function (o) { return o.id === orderId })
    if (!order) throw businessError(ERR.NOT_FOUND, '没有找到这笔订单，请刷新后重试。')
    if (order.status === 'paid') throw businessError(ERR.BUSINESS, '这笔订单已支付，请勿重复缴费。')
    order.status = 'paid'
    order.payTime = todayOffset(0)
    mockDbSet(DB_KEYS.orders, orders)
    const invoices = loadInvoices()
    if (!invoices[childId]) invoices[childId] = []
    let invoice: FeeInvoice | null = null
    if (!invoices[childId].some(function (inv) { return inv.title === order.title })) {
      invoice = { id: 'inv-' + order.id, title: order.title, amount: order.amount, date: order.payTime }
      invoices[childId].unshift(invoice)
      mockDbSet(DB_KEYS.invoices, invoices)
    }
    return { orderId: orderId, status: 'paid', payTime: order.payTime, amount: order.amount, method: method, invoice: invoice }
  },

  sendMessage: function (body: Record<string, unknown>) {
    const childId = childOf(body)
    if (!childId) throw emptyChildIdError()
    const convId = typeof body.convId === 'string' ? body.convId : ''
    const d = messages[childId as 'c1' | 'c2']
    const conv = d.conversations.find(function (c) { return c.id === convId })
    if (!conv) throw paramError('没有找到要发送的会话，请刷新后重试')
    const text = typeof body.text === 'string' ? body.text.trim() : ''
    const attachments = normalizeAttachments(body.attachments)
    if (!text && attachments.length === 0) throw paramError('请输入要发送的内容或添加附件')
    if (text.length > MAX_MESSAGE_LENGTH) throw paramError('消息内容请控制在 ' + MAX_MESSAGE_LENGTH + ' 字以内')
    const stamp = Date.now().toString(36) + Math.random().toString(36).slice(2, 5)
    const mine: ChatMessage = { id: 'me-' + stamp, from: 'me' }
    if (text) mine.text = text
    if (attachments.length) mine.attachments = attachments
    const replyText = d.reply
    const replyMessage: ChatMessage = { id: 'them-' + stamp, from: 'them', text: replyText }
    const log = loadMessageLog()
    if (!log[childId]) log[childId] = {}
    if (!log[childId][convId]) log[childId][convId] = []
    log[childId][convId].push(mine, replyMessage)
    mockDbSet(DB_KEYS.messages, log)
    return { reply: replyText, message: mine, replyMessage: replyMessage, at: nowLabel() }
  },

  replyMeeting: function (body: Record<string, unknown>) {
    const childId = childOf(body)
    if (!childId) throw emptyChildIdError()
    const convId = typeof body.convId === 'string' ? body.convId : ''
    const d = messages[childId as 'c1' | 'c2']
    const conv = d.conversations.find(function (c) { return c.id === convId })
    if (!conv) throw paramError('没有找到家长会通知所在的会话')
    const action = typeof body.action === 'string' ? body.action : ''
    if (ALLOWED_MEETING_ACTIONS.indexOf(action) < 0) throw paramError('请选择确认参加或请假')
    const meetings = loadMeetings()
    if (!meetings[childId]) meetings[childId] = {}
    const previous = meetings[childId][convId]
    if (previous) {
      return { action: previous, label: previous === 'join' ? '已确认参加' : '已请假', repeated: true, at: nowLabel() }
    }
    meetings[childId][convId] = action as 'join' | 'leave'
    mockDbSet(DB_KEYS.meetings, meetings)
    return { action: action, label: action === 'join' ? '已确认参加' : '已请假', repeated: false, at: nowLabel() }
  },

  bookCounsel: function (body: Record<string, unknown>) {
    const childId = childOf(body)
    if (!childId) throw emptyChildIdError()
    const time = typeof body.time === 'string' ? body.time : ''
    const times = health[childId as 'c1' | 'c2'].counselTimes
    if (!time || times.indexOf(time) < 0) throw paramError('请选择有效的预约时间')
    const note = typeof body.note === 'string' ? body.note.trim() : ''
    if (note.length > MAX_REASON_LENGTH) throw paramError('想说的话请控制在 ' + MAX_REASON_LENGTH + ' 字以内')
    const bookings = loadCounsel()
    if (!bookings[childId]) bookings[childId] = []
    const booking: CounselBooking = {
      id: pushId('cs'),
      childId: childId,
      time: time,
      note: note,
      status: '待确认',
      createdAt: nowLabel()
    }
    bookings[childId].unshift(booking)
    mockDbSet(DB_KEYS.counsel, bookings)
    return booking
  },

  bindChildCode: function (body: Record<string, unknown>) {
    const studentNo = typeof body.studentNo === 'string' ? body.studentNo.trim() : ''
    if (!/^\d{8}$/.test(studentNo)) throw paramError('学号应为 8 位数字')
    if (parentChildren.some(function (c) { return c.studentNo === studentNo })) {
      throw businessError(ERR.BUSINESS, '该学号已绑定，请勿重复绑定。')
    }
    const pending = loadPendingChildren()
    if (pending.some(function (p) { return p.studentNo === studentNo })) {
      throw businessError(ERR.BUSINESS, '该学号已有待学校确认的绑定申请，请耐心等待。')
    }
    const codes = loadIssuedCodes()
    const code = randomSixDigitCode()
    codes[studentNo] = { code: code, expiresAt: Date.now() + CODE_TTL_SECONDS * 1000 }
    mockDbSet(DB_KEYS.codes, codes)
    return {
      studentNo: studentNo,
      code: code,
      ttl: CODE_TTL_SECONDS,
      hint: '验证码由本机生成并校验，仅用于本地体验'
    }
  },

  bindChild: function (body: Record<string, unknown>) {
    const studentNo = typeof body.studentNo === 'string' ? body.studentNo.trim() : ''
    if (!/^\d{8}$/.test(studentNo)) throw paramError('学号应为 8 位数字')
    if (parentChildren.some(function (c) { return c.studentNo === studentNo })) {
      throw businessError(ERR.BUSINESS, '该学号已绑定，请勿重复绑定。')
    }
    const pending = loadPendingChildren()
    if (pending.some(function (p) { return p.studentNo === studentNo })) {
      throw businessError(ERR.BUSINESS, '该学号已有待学校确认的绑定申请，请耐心等待。')
    }
    const codes = loadIssuedCodes()
    const issued = codes[studentNo]
    if (!issued || typeof issued !== 'object' || typeof issued.code !== 'string') throw paramError('请先获取验证码')
    if (typeof issued.expiresAt !== 'number' || issued.expiresAt < Date.now()) {
      delete codes[studentNo]
      mockDbSet(DB_KEYS.codes, codes)
      throw paramError('验证码已过期，请重新获取')
    }
    const code = typeof body.code === 'string' ? body.code.trim() : ''
    if (!/^\d{6}$/.test(code)) throw paramError('请输入 6 位数字验证码')
    if (code !== issued.code) throw paramError('验证码不正确，请核对后重试')
    const child = {
      id: 'c' + studentNo,
      name: '新绑定孩子',
      klass: '待学校确认',
      studentNo: studentNo,
      school: '待学校确认',
      avatar: '新',
      status: PENDING_STATUS,
      source: 'bind',
      createdAt: isoDate()
    }
    pending.push(child)
    mockDbSet(DB_KEYS.pending, pending)
    delete codes[studentNo]
    mockDbSet(DB_KEYS.codes, codes)
    return { ...child }
  },

  saveNotifySettings: function (body: Record<string, unknown>) {
    const key = typeof body.key === 'string' ? body.key : ''
    if (NOTIFY_KEYS.indexOf(key) < 0) throw paramError('未知的提醒设置项')
    if (typeof body.on !== 'boolean') throw paramError('请选择开启或关闭该提醒')
    const cur = loadNotify()
    cur[key] = body.on
    mockDbSet(DB_KEYS.notify, cur)
    return { key: key, on: body.on, settings: cur }
  }
}
