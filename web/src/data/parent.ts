import type { BarItem, ListRow, StatItem, TimelineItem } from '@/types'

// 家长端演示数据（全部为示例数据，不含真实学生信息）
// 数据按「当前孩子」分桶：c1 = 马小薯（七年级 2 班）/ c2 = 马小小（四年级 1 班）
// 切换孩子（顶栏胶囊 / 课表页 chips / 孩子管理页）后，各屏数据随之变化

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

export function childOf(params: Record<string, unknown> | undefined): string {
  const id = params && typeof params.childId === 'string' ? params.childId : 'c1'
  return parentChildren.some(function (c) { return c.id === id }) ? id : 'c1'
}

function childName(id: string): string {
  const c = parentChildren.find(function (x) { return x.id === id })
  return c ? c.name : '马小薯'
}

// ---------------------------------------------------------------- 可变演示状态
// 请假记录 / 学习时间与权限 / 订单：写操作（apiPost）后落在这些内存状态里，
// 再次进入屏或切换孩子时能读到最新值（演示用，不落盘）

export const parentStore = {
  leaveRecords: [] as LeaveRecord[],
  settings: {
    c1: { maxHours: 2.5, nightOff: true, community: true, gameLimit: true, studyWindow: '06:30 – 21:30', nightWindow: '21:30 – 次日 06:30' },
    c2: { maxHours: 1.5, nightOff: true, community: false, gameLimit: true, studyWindow: '07:00 – 20:30', nightWindow: '20:30 – 次日 07:00' }
  } as Record<string, ChildSettings>,
  orders: {
    c1: [
      { id: 'o1', title: '2026 秋季课后托管与拓展服务', serviceType: '校园服务', serviceKey: 'service', amount: '¥380.00', payTime: '—', status: 'unpaid' },
      { id: 'o2', title: '初中数学思维训练课程包', serviceType: '课程包', serviceKey: 'course', amount: '¥1280.00', payTime: '2026-09-05', status: 'paid' },
      { id: 'o3', title: '2026 秋季午餐订餐服务', serviceType: '校园服务', serviceKey: 'service', amount: '¥600.00', payTime: '2026-09-01', status: 'paid' }
    ],
    c2: [
      { id: 'o1', title: '2026 秋季课后托管服务', serviceType: '校园服务', serviceKey: 'service', amount: '¥260.00', payTime: '—', status: 'unpaid' },
      { id: 'o2', title: '小学数学思维启蒙课程包', serviceType: '课程包', serviceKey: 'course', amount: '¥880.00', payTime: '2026-09-10', status: 'paid' },
      { id: 'o3', title: '2026 秋季午餐订餐服务', serviceType: '校园服务', serviceKey: 'service', amount: '¥480.00', payTime: '2026-09-01', status: 'paid' }
    ]
  } as Record<string, FeeOrder[]>,
  invoices: {
    c1: [
      { id: 'i1', title: '初中数学思维训练课程包', amount: '¥1280.00', date: '2026-09-05' },
      { id: 'i2', title: '2026 秋季午餐订餐服务', amount: '¥600.00', date: '2026-09-01' },
      { id: 'i3', title: '2026 春季午餐订餐服务', amount: '¥600.00', date: '2026-03-01' }
    ],
    c2: [] as FeeInvoice[]
  } as Record<string, FeeInvoice[]>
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
      { id: 't2', label: '家长会：12 月 17 日 16:30 确认是否参加', tag: { text: '待确认', tone: 'info' }, route: '/parent/messages' },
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
      { id: 't2', label: '家长会：12 月 18 日 15:30 确认是否参加', tag: { text: '待确认', tone: 'info' }, route: '/parent/messages' }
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
        { id: 'e1', name: '数学 · 第三单元随堂测', date: '2026-12-08', score: '92 分', avg: '86 分', comment: '计算准确，步骤完整' },
        { id: 'e2', name: '英语 · Unit 5 词汇小测', date: '2026-12-05', score: '91 分', avg: '84 分', comment: '词汇掌握扎实' },
        { id: 'e3', name: '语文 · 古诗鉴赏小测', date: '2026-12-03', score: '87 分', avg: '81 分', comment: '意象理解有进步' }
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
        { id: 'e1', name: '数学 · 11 月阶段测评', date: '2026-11-28', score: '95 分', avg: '88 分', comment: '思维活跃，解题思路清晰' },
        { id: 'e2', name: '科学 · 光与热测评', date: '2026-11-25', score: '92 分', avg: '85 分', comment: '课堂互动积极，实验报告优秀' },
        { id: 'e3', name: '语文 · 期中综合测评', date: '2026-11-15', score: '88 分', avg: '82 分', comment: '阅读理解有进步，基础需巩固' }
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
        { id: 'e1', name: '数学 · 第三单元测评', date: '2026-11-28', score: '95 分', avg: '88 分', comment: '思维活跃，解题思路清晰' },
        { id: 'e2', name: '科学 · 光与热测评', date: '2026-11-25', score: '92 分', avg: '85 分', comment: '课堂互动积极，实验报告优秀' },
        { id: 'e3', name: '语文 · 期中综合测评', date: '2026-11-15', score: '88 分', avg: '82 分', comment: '阅读理解有进步，基础需巩固' }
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
        { id: 'e1', name: '语文 · 第四单元随堂测', date: '2026-12-08', score: '94 分', avg: '89 分', comment: '朗读流利，书写工整' },
        { id: 'e2', name: '数学 · 两位数乘法小测', date: '2026-12-05', score: '92 分', avg: '87 分', comment: '计算速度快' },
        { id: 'e3', name: '英语 · 字母与发音小测', date: '2026-12-03', score: '90 分', avg: '85 分', comment: '发音有进步' }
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
        { id: 'e1', name: '语文 · 11 月阶段测评', date: '2026-11-27', score: '93 分', avg: '88 分', comment: '阅读理解到位' },
        { id: 'e2', name: '数学 · 11 月阶段测评', date: '2026-11-24', score: '91 分', avg: '86 分', comment: '应用题还需多练' },
        { id: 'e3', name: '科学 · 观察与记录测评', date: '2026-11-16', score: '94 分', avg: '89 分', comment: '记录完整、条理清楚' }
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
        { id: 'e1', name: '语文 · 期中综合测评', date: '2026-11-27', score: '94 分', avg: '88 分', comment: '阅读理解到位，书写工整' },
        { id: 'e2', name: '数学 · 期中综合测评', date: '2026-11-24', score: '92 分', avg: '86 分', comment: '计算准确，应用题有进步' },
        { id: 'e3', name: '英语 · 期中综合测评', date: '2026-11-18', score: '89 分', avg: '84 分', comment: '听力进步明显' }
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
        art: { subject: 'math' as const, label: '奖状位 · 数学思维竞赛二等奖' },
        title: '数学思维竞赛二等奖', tag: { text: '优秀', tone: 'ok' as const },
        date: '2026-07-21', meta: '校级学科竞赛'
      },
      {
        id: 'r2', category: 'work', catLabel: '优秀作品', icon: 'pen',
        art: { subject: 'chinese' as const, label: '作品位 · 作文《秋日的校园》手稿' },
        title: '作文《秋日的校园》', tag: { text: '语文', tone: 'outline' as const },
        date: '2026-10', meta: '已入选班级优秀作品集'
      },
      {
        id: 'r3', category: 'word', catLabel: '教师寄语', icon: 'message',
        teacher: { name: '期末评语', sub: '王老师 · 班主任（数学）', avatar: '王' },
        tags: ['积极主动', '善于思考'],
        text: '马小薯同学本学期表现积极，课堂上乐于思考、敢于表达，数学思维与逻辑能力进步明显；望假期保持阅读习惯，新学期再接再厉。'
      },
      {
        id: 'r4', category: 'practice', catLabel: '实践活动', icon: 'sprout',
        art: { subject: 'geo' as const, label: '实践照片位 1' },
        art2: { subject: 'science' as const, label: '实践照片位 2' },
        title: '环保志愿服务活动', tag: { text: '课外实践', tone: 'info' as const },
        date: '2026-07-18', meta: '社区环保志愿服务'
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
        art: { subject: 'art' as const, label: '奖状位 · 校园绘画展一等奖' },
        title: '校园绘画展一等奖', tag: { text: '优秀', tone: 'ok' as const },
        date: '2026-06-12', meta: '校级艺术活动'
      },
      {
        id: 'r2', category: 'award', catLabel: '荣誉获奖', icon: 'medal',
        art: { subject: 'english' as const, label: '奖状位 · 英语朗读比赛优秀奖' },
        title: '英语朗读比赛优秀奖', tag: { text: '优秀', tone: 'ok' as const },
        date: '2026-09-30', meta: '校级学科活动'
      },
      {
        id: 'r3', category: 'work', catLabel: '优秀作品', icon: 'pen',
        art: { subject: 'art' as const, label: '作品位 · 手工《秋天的树》' },
        title: '手工《秋天的树》', tag: { text: '美术', tone: 'outline' as const },
        date: '2026-10', meta: '已入选班级优秀作品集'
      },
      {
        id: 'r4', category: 'practice', catLabel: '实践活动', icon: 'sprout',
        art: { subject: 'science' as const, label: '实践照片位 1' },
        art2: { subject: 'geo' as const, label: '实践照片位 2' },
        title: '植物观察记录活动', tag: { text: '课外实践', tone: 'info' as const },
        date: '2026-07-16', meta: '校园植物园观察'
      }
    ]
  }
}

// ---------------------------------------------------------------- G-05 家校沟通
interface ChatMessage {
  id: string
  from: 'them' | 'me'
  text?: string
  card?: {
    title: string
    rows: { label: string; value: string; num?: boolean }[]
    actions: { key: 'join' | 'leave'; label: string }[]
  }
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
                { label: '日期', value: '2026-12-17 16:30', num: true },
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
                { label: '日期', value: '2026-12-18 15:30', num: true },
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
    { id: 's1', title: '午餐订餐', icon: 'utensils', art: { subject: 'default' as const, label: '本周菜谱位' }, desc: '按日订餐 · 下周菜谱已更新', action: '去订餐' },
    { id: 's2', title: '校车接送', icon: 'truck', art: { subject: 'geo' as const, label: '校车线路位' }, desc: '每日定点接送 · 当前线路 3', action: '去预约' },
    { id: 's3', title: '研学报名', icon: 'compass', art: { subject: 'science' as const, label: '研学活动位' }, desc: '12 月主题：科技馆探索之旅', action: '去报名' }
  ],
  c2: [
    { id: 's1', title: '午餐订餐', icon: 'utensils', art: { subject: 'default' as const, label: '本周菜谱位' }, desc: '按日订餐 · 下周菜谱已更新', action: '去订餐' },
    { id: 's2', title: '校车接送', icon: 'truck', art: { subject: 'geo' as const, label: '校车线路位' }, desc: '每日定点接送 · 当前线路 1', action: '去预约' },
    { id: 's3', title: '研学报名', icon: 'compass', art: { subject: 'history' as const, label: '研学活动位' }, desc: '12 月主题：博物馆奇妙日', action: '去报名' }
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
    counselHint: '预约内容仅心理老师可见，平台将严格保护孩子隐私。'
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
    counselHint: '预约内容仅心理老师可见，平台将严格保护孩子隐私。'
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
export const educationChips = [
  { key: 'all', label: '全部专栏' },
  { key: 'psychology', label: '青春期心理' },
  { key: 'habit', label: '学习习惯' },
  { key: 'communicate', label: '亲子沟通' },
  { key: 'plan', label: '升学规划' }
]

const education = {
  hero: {
    tag: '名师直播课堂',
    title: '名师家长课堂：如何培养初中生自主学习力',
    sub: '每周三更新 · 共 12 期 · 特邀一线名师与家庭教育专家',
    actionLabel: '立即观看',
    art: { subject: 'default' as const, label: '课程插画位 · 亲子学习场景' }
  },
  articles: [
    { id: 'a1', category: 'habit', tag: { text: '热门', tone: 'warn' as const }, views: '3.2 万', title: '告别写作业拖延症的 3 个方法', sub: '启动难、易分心？三个今晚就能用上的小工具', cover: 'default' as const, coverLabel: '文章封面位 · 书桌与闹钟' },
    { id: 'a2', category: 'psychology', tag: { text: '新课', tone: 'info' as const }, views: '1.5 万', title: '青春期孩子不愿沟通怎么办', sub: '先倾听后表达，三步打开孩子的话匣子', cover: 'art' as const, coverLabel: '文章封面位 · 沙发亲子对谈' },
    { id: 'a3', category: 'communicate', tag: { text: '育儿指南', tone: 'outline' as const }, views: '1.5 万', title: '高效亲子阅读书单推荐', sub: '分龄书单与每周共读计划，陪读不焦虑', cover: 'chinese' as const, coverLabel: '文章封面位 · 亲子共读' },
    { id: 'a4', category: 'psychology', tag: { text: '育儿指南', tone: 'outline' as const }, views: '1.2 万', title: '期中考试后的情绪疏导', sub: '先接住情绪，再和孩子一起复盘试卷', cover: 'history' as const, coverLabel: '文章封面位 · 灯下谈心' },
    { id: 'a5', category: 'habit', tag: { text: '育儿指南', tone: 'outline' as const }, views: '2.1 万', title: '番茄钟法：让孩子专注 25 分钟', sub: '把大任务拆成小番茄，专注力慢慢练出来', cover: 'science' as const, coverLabel: '文章封面位 · 番茄钟' },
    { id: 'a6', category: 'plan', tag: { text: '新课', tone: 'info' as const }, views: '1.8 万', title: '初中三年时间规划表', sub: '从七年级开始排好节奏，升学不慌张', cover: 'geo' as const, coverLabel: '文章封面位 · 规划表' },
    { id: 'a7', category: 'communicate', tag: { text: '热门', tone: 'warn' as const }, views: '2.6 万', title: '每天 15 分钟亲子对话', sub: '不追问成绩，先聊今天发生的事', cover: 'english' as const, coverLabel: '文章封面位 · 餐桌对话' },
    { id: 'a8', category: 'plan', tag: { text: '育儿指南', tone: 'outline' as const }, views: '1.1 万', title: '期末复习计划怎么排', sub: '三轮复习法，帮孩子把书读薄', cover: 'math' as const, coverLabel: '文章封面位 · 复习计划' },
    { id: 'a11', category: 'communicate', tag: { text: '育儿指南', tone: 'outline' as const }, views: '0.9 万', title: '家庭会议怎么开', sub: '每周一次 20 分钟，让孩子学会表达与协商', cover: 'default' as const, coverLabel: '文章封面位 · 家庭会议' }
  ],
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
export const parentView = {
  home: function (childId: string) {
    const d = home[childId as 'c1' | 'c2'] || home.c1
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
      leaveRecords: parentStore.leaveRecords.filter(function (r) { return r.childId === childId })
    }
  },

  report: function (childId: string, range: string) {
    const byChild = report[childId] || report.c1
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
    const d = schedule[childId as 'c1' | 'c2'] || schedule.c1
    return {
      childId: childId,
      childName: childName(childId),
      stats: d.stats,
      days: d.days,
      timetable: d.timetable,
      attendance: d.attendance,
      leaveTypes: d.leaveTypes,
      leaveRecords: parentStore.leaveRecords.filter(function (r) { return r.childId === childId })
    }
  },

  portfolio: function (childId: string) {
    const d = portfolio[childId as 'c1' | 'c2'] || portfolio.c1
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
    const d = messages[childId as 'c1' | 'c2'] || messages.c1
    return {
      childId: childId,
      childName: childName(childId),
      notice: d.notice,
      conversations: d.conversations,
      dayLabel: d.dayLabel,
      reply: d.reply
    }
  },

  fees: function (childId: string, paid: boolean) {
    const raw = parentStore.orders[childId] || parentStore.orders.c1
    // 已缴清态：同一骨架只换数据分支，不改动演示状态本身
    const orders = paid
      ? raw.map(function (o) {
          return o.status === 'paid' ? o : { id: o.id, title: o.title, serviceType: o.serviceType, serviceKey: o.serviceKey, amount: o.amount, payTime: '2026-12-09', status: 'paid' as const }
        })
      : raw
    const invoices = parentStore.invoices[childId] || []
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
        deadline: childId === 'c2' ? '2026-12-18' : '2026-12-15',
        school: childId === 'c2' ? '马铃薯小学' : '马铃薯中学',
        serviceType: first.serviceType
      } : null,
      orders: orders,
      invoices: invoices,
      services: feeServices[childId as 'c1' | 'c2'] || feeServices.c1,
      payMethods: payMethods
    }
  },

  health: function (childId: string) {
    const d = health[childId as 'c1' | 'c2'] || health.c1
    return {
      childId: childId,
      childName: childName(childId),
      stats: d.stats,
      fitness: d.fitness,
      screen: d.screen,
      mood: d.mood,
      counselTimes: d.counselTimes,
      counselHint: d.counselHint
    }
  },

  safety: function (childId: string) {
    const d = safety[childId as 'c1' | 'c2'] || safety.c1
    return {
      childId: childId,
      childName: childName(childId),
      stats: d.stats,
      usage: d.usage,
      alertsTag: d.alertsTag,
      alerts: d.alerts,
      settings: parentStore.settings[childId] || parentStore.settings.c1,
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
    return {
      childId: childId,
      children: parentChildren,
      settings: parentStore.settings[childId] || parentStore.settings.c1,
      slider: { min: 1, max: 4, step: 0.5 },
      guardians: guardians,
      bindHint: bindHint,
      scopeNote: '设置仅对当前孩子生效，切换孩子后可分别管理。'
    }
  },

  // ---- 写操作 ----
  submitLeave: function (body: Record<string, unknown>) {
    const childId = childOf(body)
    const record: LeaveRecord = {
      id: 'lv-' + Date.now().toString(36),
      childId: childId,
      childName: childName(childId),
      type: typeof body.type === 'string' ? body.type : '病假',
      date: typeof body.date === 'string' ? body.date : '',
      reason: typeof body.reason === 'string' ? body.reason : '',
      status: '待审批',
      createdAt: '刚刚'
    }
    parentStore.leaveRecords.unshift(record)
    return record
  },

  saveSettings: function (body: Record<string, unknown>) {
    const childId = childOf(body)
    const cur = parentStore.settings[childId] || parentStore.settings.c1
    const next: ChildSettings = {
      maxHours: typeof body.maxHours === 'number' ? body.maxHours : cur.maxHours,
      nightOff: typeof body.nightOff === 'boolean' ? body.nightOff : cur.nightOff,
      community: typeof body.community === 'boolean' ? body.community : cur.community,
      gameLimit: typeof body.gameLimit === 'boolean' ? body.gameLimit : cur.gameLimit,
      studyWindow: cur.studyWindow,
      nightWindow: cur.nightWindow
    }
    parentStore.settings[childId] = next
    return next
  },

  payOrder: function (body: Record<string, unknown>) {
    const childId = childOf(body)
    const orderId = typeof body.orderId === 'string' ? body.orderId : ''
    const list = parentStore.orders[childId] || parentStore.orders.c1
    const order = list.find(function (o) { return o.id === orderId })
    if (order) {
      order.status = 'paid'
      order.payTime = '2026-12-09'
    }
    return { orderId: orderId, status: 'paid', payTime: '2026-12-09', amount: order ? order.amount : '' }
  },

  sendMessage: function (body: Record<string, unknown>) {
    const childId = childOf(body)
    const d = messages[childId as 'c1' | 'c2'] || messages.c1
    return { reply: d.reply, at: '刚刚' }
  },

  replyMeeting: function (body: Record<string, unknown>) {
    return { action: typeof body.action === 'string' ? body.action : 'join', at: '刚刚' }
  },

  bookCounsel: function (body: Record<string, unknown>) {
    return { time: typeof body.time === 'string' ? body.time : '', status: '待确认' }
  },

  bindChild: function (body: Record<string, unknown>) {
    return { studentNo: typeof body.studentNo === 'string' ? body.studentNo : '', status: '待学校确认' }
  }
}
