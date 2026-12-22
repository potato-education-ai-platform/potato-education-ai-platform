import type { BarItem, StatItem } from '@/types'
import { addDays, isoDate, todayOffset } from '@/utils/date'

// 管理后台演示数据（全部为示例数据，不含真实用户信息；手机号一律脱敏）
// M1-8：所有日期一律按「当天」推算，不写死具体日期；由 @/utils/date 统一提供。
function stamp(offsetDays: number, time: string): string {
  return todayOffset(offsetDays) + ' ' + time
}
function dayCode(offsetDays: number): string {
  return todayOffset(offsetDays).replace(/-/g, '')
}

export interface AdminTodo {
  title: string
  count: string
  tone: 'ok' | 'warn' | 'bad' | 'info'
  icon: string
  action: string
  route?: string
  todo?: string
}

export interface AdminUserRow {
  id: string
  name: string
  avatar: string
  role: 'student' | 'parent' | 'teacher' | 'admin'
  roleLabel: string
  roleTone: 'ok' | 'warn' | 'info' | 'outline'
  grade: string
  className: string
  phone: string
  status: 'ok' | 'disabled'
  lastLogin: string
}

export interface AdminTeacherRow {
  id: string
  name: string
  avatar: string
  titles: { text: string; tone?: 'ok' | 'warn' | 'bad' | 'info' | 'outline' }[]
  subject: string
  classes: string
  subjectKey: string
  hours: number
  score: string
  status: '在职' | '休假' | '认证中'
}

export interface AdminCourseRow {
  id: string
  code: string
  title: string
  cover: 'math' | 'chinese' | 'english' | 'science' | 'coding' | 'history' | 'geo' | 'art' | 'default'
  category: string
  stage: string
  teacher: string
  learners: string
  status: 'on' | 'review' | 'off'
  createdRange: '7d' | '30d' | 'older'
  desc?: string
}

export interface AdminReviewRow {
  id: string
  type: string
  typeLabel: string
  categories: string[]
  author: string
  time: string
  risk: { text: string; tone: 'ok' | 'warn' | 'bad' }
  tags: string[]
  content: string
  media: { subject: 'math' | 'chinese' | 'english' | 'science' | 'coding' | 'history' | 'geo' | 'art' | 'default'; label: string }[]
}

export interface AdminOrderRow {
  id: string
  user: string
  phone: string
  course: string
  service: string
  amount: string
  pay: '微信支付' | '支付宝'
  time: string
  status: 'paid' | 'pending' | 'refund' | 'refunded'
}

const dashStats = function (active: string, studentTrend: string, revenueTrend?: string): StatItem[] {
  return [
    { label: '在校学生总数', value: '3,240', unit: '人', icon: 'graduation', trend: 'up', trendText: studentTrend },
    { label: '在职教师', value: '168', unit: '人', icon: 'user' },
    { label: '今日活跃用户', value: active, unit: '人', icon: 'activity' },
    { label: '本月营收', value: '¥428,600', icon: 'wallet', trend: revenueTrend ? 'up' : undefined, trendText: revenueTrend }
  ]
}

const dashTodos: AdminTodo[] = [
  { title: '待审核课程', count: '2 门', tone: 'warn', icon: 'book-open', action: '去处理', route: '/admin/courses' },
  { title: '待处理反馈', count: '3 条', tone: 'info', icon: 'message', action: '去处理', route: '/admin/review' },
  { title: '提现审批', count: '2 笔', tone: 'bad', icon: 'wallet', action: '去处理', route: '/admin/finance' }
]

// 学年 / 学期按当前月份推算（8 月起进入新学年）
const today = new Date()
const schoolYearStart = today.getMonth() + 1 >= 8 ? today.getFullYear() : today.getFullYear() - 1
const schoolYearLabel = schoolYearStart + '-' + (schoolYearStart + 1)
const firstTerm = schoolYearLabel + ' 第一学期'
const secondTerm = schoolYearLabel + ' 第二学期'

// 财务月份区间与营收趋势：按当月推算，横轴日期用「MM-DD」短标签（M1-3 不折行）
function financeMonth(offset: number) {
  const now = new Date()
  const start = new Date(now.getFullYear(), now.getMonth() + offset, 1)
  const end = new Date(start.getFullYear(), start.getMonth() + 1, 1)
  const endYearPrefix = end.getFullYear() !== start.getFullYear() ? end.getFullYear() + '年' : ''
  return {
    key: isoDate(start),
    label: start.getFullYear() + '年' + (start.getMonth() + 1) + '月 – ' + endYearPrefix + (end.getMonth() + 1) + '月',
    start: start
  }
}
function financeTrend(start: Date, values: number[]): { label: string; value: number }[] {
  const first = new Date(start.getFullYear(), start.getMonth(), 8)
  return values.map(function (value, i) {
    return { label: isoDate(addDays(first, i * 3)).slice(5), value: value }
  })
}
const financeMonths = [financeMonth(-1), financeMonth(-2)]
const financeTrendByMonth: Record<string, { label: string; value: number }[]> = {}
financeTrendByMonth[financeMonths[0].key] = financeTrend(financeMonths[0].start, [1.2, 1.5, 1.3, 1.8, 2.1, 1.9, 2.4, 2.2, 2.6, 2.3])
financeTrendByMonth[financeMonths[1].key] = financeTrend(financeMonths[1].start, [1.0, 1.1, 1.3, 1.2, 1.5, 1.4, 1.7, 1.6, 1.9, 2.0])

// 订单流水：编号与交易时间按「当天 / 前 N 天」推算
const orderDefs: { offset: number; time: string; user: string; phone: string; course: string; service: string; amount: string; pay: '微信支付' | '支付宝'; status: AdminOrderRow['status'] }[] = [
  { offset: 0, time: '11:32', user: '李*华', phone: '138****1234', course: '初中数学·函数进阶（秋季班）', service: '课程', amount: '1,280.00', pay: '微信支付', status: 'paid' },
  { offset: 0, time: '10:15', user: '王*明', phone: '159****5678', course: '小学语文·阅读理解（全年）', service: '课程', amount: '1,800.00', pay: '支付宝', status: 'paid' },
  { offset: -1, time: '18:24', user: '张*强', phone: '186****9012', course: '物理探索·世界地理', service: '课程', amount: '450.00', pay: '微信支付', status: 'refund' },
  { offset: -1, time: '15:40', user: '刘*红', phone: '133****4321', course: '少儿编程：Python 基础班', service: '课程', amount: '980.00', pay: '支付宝', status: 'pending' },
  { offset: -2, time: '09:12', user: '陈*静', phone: '135****3344', course: '初中英语·核心词汇与阅读', service: '课程', amount: '1,280.00', pay: '微信支付', status: 'paid' },
  { offset: -3, time: '20:48', user: '赵*磊', phone: '159****5679', course: 'AI 学伴月度会员', service: '服务', amount: '39.00', pay: '微信支付', status: 'paid' },
  { offset: -3, time: '16:20', user: '孙*悦', phone: '188****1122', course: '小学数学·图形与空间', service: '课程', amount: '880.00', pay: '支付宝', status: 'paid' },
  { offset: -4, time: '11:05', user: '周*涛', phone: '150****7788', course: '错题本打印服务', service: '服务', amount: '68.00', pay: '微信支付', status: 'pending' },
  { offset: -5, time: '19:36', user: '吴*敏', phone: '131****2468', course: '初中语文·古诗文精读', service: '课程', amount: '1,080.00', pay: '微信支付', status: 'refund' },
  { offset: -5, time: '14:02', user: '郑*宇', phone: '186****9013', course: '科学·物质的变化', service: '课程', amount: '760.00', pay: '支付宝', status: 'paid' },
  { offset: -6, time: '21:15', user: '冯*琳', phone: '137****0002', course: '直播课回放包（秋季）', service: '服务', amount: '199.00', pay: '微信支付', status: 'paid' },
  { offset: -6, time: '10:40', user: '何*楠', phone: '139****5678', course: '历史长河·中国古代史', service: '课程', amount: '620.00', pay: '支付宝', status: 'paid' },
  { offset: -7, time: '17:28', user: '高*远', phone: '150****7789', course: '初中数学·函数进阶（寒假班）', service: '课程', amount: '1,480.00', pay: '微信支付', status: 'pending' }
]
const orderList: AdminOrderRow[] = orderDefs.map(function (o, i) {
  return {
    id: dayCode(o.offset) + String(i + 1).padStart(4, '0'),
    user: o.user,
    phone: o.phone,
    course: o.course,
    service: o.service,
    amount: o.amount,
    pay: o.pay,
    time: stamp(o.offset, o.time),
    status: o.status
  }
})

export const adminData = {
  // A-01 运营大盘：时间范围切换后整屏数据重取
  dashboard: {
    ranges: [
      { key: 'today', label: '今日' },
      { key: '7d', label: '近 7 天' },
      { key: 'month', label: '本月' }
    ],
    byRange: {
      today: {
        stats: dashStats('1,204', '+0.2%'),
        trend: [
          { label: '08:00', value: 0.12 },
          { label: '10:00', value: 0.21 },
          { label: '12:00', value: 0.18 },
          { label: '14:00', value: 0.24 },
          { label: '16:00', value: 0.27 },
          { label: '18:00', value: 0.22 },
          { label: '20:00', value: 0.19 }
        ],
        completion: [
          { label: '一年级', value: 82, text: '82%' },
          { label: '二年级', value: 84, text: '84%' },
          { label: '三年级', value: 88, text: '88%' },
          { label: '四年级', value: 83, text: '83%' },
          { label: '五年级', value: 89, text: '89%', peak: true },
          { label: '六年级', value: 86, text: '86%' }
        ] as BarItem[],
        todos: dashTodos
      },
      '7d': {
        stats: dashStats('2,890', '+5.2%'),
        trend: [
          { label: '周一', value: 1.2 },
          { label: '周二', value: 1.6 },
          { label: '周三', value: 1.4 },
          { label: '周四', value: 1.5 },
          { label: '周五', value: 1.9 },
          { label: '周六', value: 2.1 },
          { label: '周日', value: 2.4 }
        ],
        completion: [
          { label: '一年级', value: 85, text: '85%' },
          { label: '二年级', value: 85, text: '85%' },
          { label: '三年级', value: 90, text: '90%', peak: true },
          { label: '四年级', value: 85, text: '85%' },
          { label: '五年级', value: 90, text: '90%', peak: true },
          { label: '六年级', value: 88, text: '88%' }
        ] as BarItem[],
        todos: dashTodos
      },
      month: {
        stats: dashStats('2,890', '+5.2%', '+12.4% 比上月'),
        trend: [
          { label: '第 1 周', value: 2.1 },
          { label: '第 2 周', value: 2.3 },
          { label: '第 3 周', value: 2.4 },
          { label: '第 4 周', value: 2.6 }
        ],
        completion: [
          { label: '一年级', value: 84, text: '84%' },
          { label: '二年级', value: 86, text: '86%' },
          { label: '三年级', value: 91, text: '91%', peak: true },
          { label: '四年级', value: 87, text: '87%' },
          { label: '五年级', value: 89, text: '89%' },
          { label: '六年级', value: 90, text: '90%' }
        ] as BarItem[],
        todos: dashTodos
      }
    } as Record<string, { stats: StatItem[]; trend: { label: string; value: number }[]; completion: BarItem[]; todos: AdminTodo[] }>
  },

  // A-02 用户管理
  users: {
    stats: [
      { label: '全部用户', value: '6,480', unit: '人', icon: 'users' },
      { label: '学生账号', value: '3,240', unit: '人', icon: 'graduation' },
      { label: '家长账号', value: '3,072', unit: '人', icon: 'heart' },
      { label: '今日新增', value: '28', unit: '人', icon: 'arrow-up', trend: 'up', trendText: '较昨日' }
    ] as StatItem[],
    grades: ['七年级 1 班', '七年级 2 班', '七年级 3 班', '八年级 1 班', '八年级 2 班'],
    roleOptions: ['学生', '家长', '教师', '管理员'],
    list: [
      { id: 'u1', name: '马小薯', avatar: '薯', role: 'student', roleLabel: '学生', roleTone: 'ok', grade: '七年级 2 班', className: '七年级 2 班', phone: '138****1234', status: 'ok', lastLogin: stamp(0, '10:45') },
      { id: 'u2', name: '马妈妈', avatar: '马', role: 'parent', roleLabel: '家长', roleTone: 'warn', grade: '七年级 2 班', className: '七年级 2 班（马小薯家长）', phone: '139****5678', status: 'ok', lastLogin: stamp(-1, '18:20') },
      { id: 'u3', name: '李同学', avatar: '李', role: 'student', roleLabel: '学生', roleTone: 'ok', grade: '七年级 3 班', className: '七年级 3 班', phone: '137****0002', status: 'ok', lastLogin: stamp(0, '09:02') },
      { id: 'u4', name: '王同学', avatar: '王', role: 'student', roleLabel: '学生', roleTone: 'ok', grade: '七年级 1 班', className: '七年级 1 班', phone: '136****9876', status: 'disabled', lastLogin: stamp(-7, '09:12') },
      { id: 'u5', name: '张同学', avatar: '张', role: 'student', roleLabel: '学生', roleTone: 'ok', grade: '八年级 1 班', className: '八年级 1 班', phone: '135****3344', status: 'ok', lastLogin: stamp(0, '08:15') },
      { id: 'u6', name: '张爸爸', avatar: '张', role: 'parent', roleLabel: '家长', roleTone: 'warn', grade: '八年级 1 班', className: '八年级 1 班（张同学家长）', phone: '135****3345', status: 'ok', lastLogin: stamp(-2, '21:40') },
      { id: 'u7', name: '刘同学', avatar: '刘', role: 'student', roleLabel: '学生', roleTone: 'ok', grade: '七年级 2 班', className: '七年级 2 班', phone: '133****4321', status: 'ok', lastLogin: stamp(-1, '19:30') },
      { id: 'u8', name: '刘妈妈', avatar: '刘', role: 'parent', roleLabel: '家长', roleTone: 'warn', grade: '七年级 2 班', className: '七年级 2 班（刘同学家长）', phone: '133****4322', status: 'ok', lastLogin: stamp(-3, '20:05') },
      { id: 'u9', name: '陈同学', avatar: '陈', role: 'student', roleLabel: '学生', roleTone: 'ok', grade: '八年级 2 班', className: '八年级 2 班', phone: '186****9012', status: 'ok', lastLogin: stamp(0, '07:50') },
      { id: 'u10', name: '陈爸爸', avatar: '陈', role: 'parent', roleLabel: '家长', roleTone: 'warn', grade: '八年级 2 班', className: '八年级 2 班（陈同学家长）', phone: '186****9013', status: 'disabled', lastLogin: stamp(-19, '12:20') },
      { id: 'u11', name: '赵同学', avatar: '赵', role: 'student', roleLabel: '学生', roleTone: 'ok', grade: '七年级 1 班', className: '七年级 1 班', phone: '159****5678', status: 'ok', lastLogin: stamp(-1, '16:10') },
      { id: 'u12', name: '赵妈妈', avatar: '赵', role: 'parent', roleLabel: '家长', roleTone: 'warn', grade: '七年级 1 班', className: '七年级 1 班（赵同学家长）', phone: '159****5679', status: 'ok', lastLogin: stamp(-4, '18:45') },
      { id: 'u13', name: '孙同学', avatar: '孙', role: 'student', roleLabel: '学生', roleTone: 'ok', grade: '七年级 3 班', className: '七年级 3 班', phone: '188****1122', status: 'ok', lastLogin: stamp(0, '10:05') }
    ] as AdminUserRow[]
  },

  // A-03 教师管理
  teachers: {
    stats: [
      { label: '教师总数', value: '168', unit: '人', icon: 'users' },
      { label: '在职', value: '162', unit: '人', icon: 'check-circle' },
      { label: '本月新增', value: '6', unit: '人', icon: 'arrow-up', trend: 'up', trendText: '较上月' },
      { label: '平均评分', value: '4.8', unit: '分', icon: 'star' }
    ] as StatItem[],
    subjects: [
      { key: 'all', label: '全部学科' },
      { key: 'math', label: '数学组' },
      { key: 'chinese', label: '语文组' },
      { key: 'english', label: '英语组' },
      { key: 'science', label: '科学组' },
      { key: 'art', label: '艺术组' }
    ],
    subjectOptions: ['数学', '语文', '英语', '科学', '艺术'],
    titleOptions: ['二级教师', '一级教师', '骨干教师', '高级教师', '特级教师'],
    list: [
      { id: 't1', name: '王老师', avatar: '王', titles: [{ text: '高级教师' }, { text: '数学组组长', tone: 'warn' }], subject: '初中 · 数学', classes: '（七年1班、七年2班）', subjectKey: 'math', hours: 168, score: '4.9', status: '在职' },
      { id: 't2', name: '李老师', avatar: '李', titles: [{ text: '一级教师' }, { text: '优秀班主任', tone: 'info' }], subject: '初中 · 语文', classes: '（七年3班、七年4班）', subjectKey: 'chinese', hours: 182, score: '4.8', status: '在职' },
      { id: 't3', name: '张老师', avatar: '张', titles: [{ text: '骨干教师' }, { text: '新秀', tone: 'info' }], subject: '初中 · 英语', classes: '（八年1班、八年2班）', subjectKey: 'english', hours: 144, score: '4.7', status: '在职' },
      { id: 't4', name: '赵老师', avatar: '赵', titles: [{ text: '二级教师' }], subject: '初中 · 科学', classes: '（七年2班、八年1班）', subjectKey: 'science', hours: 120, score: '4.9', status: '在职' },
      { id: 't5', name: '陈老师', avatar: '陈', titles: [{ text: '高级教师' }], subject: '初中 · 数学', classes: '（八年1班、八年2班）', subjectKey: 'math', hours: 156, score: '4.8', status: '在职' },
      { id: 't6', name: '林老师', avatar: '林', titles: [{ text: '一级教师' }, { text: '备课组长', tone: 'warn' }], subject: '小学 · 语文', classes: '（五年1班、五年2班）', subjectKey: 'chinese', hours: 160, score: '4.9', status: '在职' },
      { id: 't7', name: '刘老师', avatar: '刘', titles: [{ text: '二级教师' }], subject: '小学 · 艺术', classes: '（三年1班、三年2班）', subjectKey: 'art', hours: 96, score: '4.8', status: '在职' },
      { id: 't8', name: '孙老师', avatar: '孙', titles: [{ text: '二级教师' }], subject: '初中 · 英语', classes: '（七年1班、七年2班）', subjectKey: 'english', hours: 132, score: '4.6', status: '休假' },
      { id: 't9', name: '周老师', avatar: '周', titles: [{ text: '一级教师' }], subject: '初中 · 科学', classes: '（八年2班、九年1班）', subjectKey: 'science', hours: 150, score: '4.7', status: '在职' },
      { id: 't10', name: '吴老师', avatar: '吴', titles: [{ text: '二级教师' }, { text: '新秀', tone: 'info' }], subject: '小学 · 数学', classes: '（六年1班、六年2班）', subjectKey: 'math', hours: 118, score: '4.8', status: '认证中' },
      { id: 't11', name: '郑老师', avatar: '郑', titles: [{ text: '高级教师' }, { text: '艺术组组长', tone: 'warn' }], subject: '初中 · 艺术', classes: '（七年3班、七年4班）', subjectKey: 'art', hours: 108, score: '4.9', status: '在职' },
      { id: 't12', name: '冯老师', avatar: '冯', titles: [{ text: '一级教师' }], subject: '初中 · 语文', classes: '（八年2班、九年2班）', subjectKey: 'chinese', hours: 172, score: '4.8', status: '在职' }
    ] as AdminTeacherRow[]
  },

  // A-04 课程管理
  courses: {
    stats: [
      { label: '课程总数', value: '130', unit: '门', icon: 'book-open' },
      { label: '已上架', value: '126', unit: '门', icon: 'check-circle' },
      { label: '待审核', value: '2', unit: '门', icon: 'file-text' },
      { label: '学习人次', value: '12.8', unit: '万', icon: 'users' }
    ] as StatItem[],
    tabs: [
      { key: 'all', label: '全部课程' },
      { key: 'on', label: '已上架' },
      { key: 'review', label: '待审核' },
      { key: 'off', label: '已下架' }
    ],
    categories: ['数学', '语文', '英语', '科学', '历史', '编程', '艺术', '地理'],
    stages: ['小学', '初中'],
    teachers: ['陈老师', '林老师', '王老师', '刘老师', '张老师', '吴老师', '赵老师', '李老师', '郑老师', '周老师', '孙老师'],
    categoryOptions: ['数学 · 初中', '语文 · 小学', '科学 · 初中', '历史 · 初中'],
    list: [
      { id: 'c1', code: 'CS2026001', title: '初中数学·函数进阶', cover: 'math', category: '数学', stage: '初中', teacher: '陈老师', learners: '1.2万人', status: 'on', createdRange: '30d' },
      { id: 'c2', code: 'CS2026002', title: '小学语文·阅读理解', cover: 'chinese', category: '语文', stage: '小学', teacher: '林老师', learners: '1.5万人', status: 'on', createdRange: 'older' },
      { id: 'c3', code: 'CS2026003', title: '趣味编程·Python基础', cover: 'coding', category: '编程', stage: '初中', teacher: '王老师', learners: '840人', status: 'review', createdRange: '7d' },
      { id: 'c4', code: 'CS2026004', title: '历史长河·中国古代史', cover: 'history', category: '历史', stage: '初中', teacher: '刘老师', learners: '2,400人', status: 'off', createdRange: 'older' },
      { id: 'c5', code: 'CS2026005', title: '初中英语·核心词汇与阅读', cover: 'english', category: '英语', stage: '初中', teacher: '张老师', learners: '9,600人', status: 'on', createdRange: '30d' },
      { id: 'c6', code: 'CS2026006', title: '小学数学·图形与空间', cover: 'math', category: '数学', stage: '小学', teacher: '吴老师', learners: '6,300人', status: 'on', createdRange: 'older' },
      { id: 'c7', code: 'CS2026007', title: '科学·物质的变化', cover: 'science', category: '科学', stage: '初中', teacher: '赵老师', learners: '5,100人', status: 'on', createdRange: '30d' },
      { id: 'c8', code: 'CS2026008', title: '初中语文·古诗文精读', cover: 'chinese', category: '语文', stage: '初中', teacher: '李老师', learners: '7,800人', status: 'on', createdRange: 'older' },
      { id: 'c9', code: 'CS2026009', title: '艺术·色彩与构图', cover: 'art', category: '艺术', stage: '小学', teacher: '郑老师', learners: '1,900人', status: 'review', createdRange: '7d' },
      { id: 'c10', code: 'CS2026010', title: '地理·地球与地图', cover: 'geo', category: '地理', stage: '初中', teacher: '周老师', learners: '3,200人', status: 'on', createdRange: '30d' },
      { id: 'c11', code: 'CS2026011', title: '小学英语·自然拼读入门', cover: 'english', category: '英语', stage: '小学', teacher: '孙老师', learners: '4,400人', status: 'off', createdRange: 'older' }
    ] as AdminCourseRow[]
  },

  // A-05 内容审核
  review: {
    stats: [
      { label: '待审总数', value: '12', unit: '条', icon: 'inbox' },
      { label: '机审拦截', value: '99.2', unit: '%', icon: 'shield-check' },
      { label: '今日已审', value: '146', unit: '条', icon: 'check-circle' },
      { label: '平均处理时长', value: '3.5', unit: '分钟', icon: 'clock' }
    ] as StatItem[],
    chips: [
      { key: 'all', label: '全部待审' },
      { key: 'course', label: '课程资源' },
      { key: 'community', label: '社区动态' },
      { key: 'comment', label: '评论与弹幕' },
      { key: 'report', label: '举报处理' }
    ],
    notice: 'AI 初筛结果仅作参考，最终结论以人工复核为准；驳回需填写理由并通知作者。',
    list: [
      {
        id: 'rv1', type: 'community', typeLabel: '社区动态', categories: ['community'], author: '王同学', time: stamp(0, '11:30'),
        risk: { text: 'AI 风险评估：低风险', tone: 'ok' }, tags: [],
        content: '今天和大家分享一个有趣的编程小技巧，欢迎同学们一起交流练习，把课堂上学到的循环用起来。',
        media: []
      },
      {
        id: 'rv2', type: 'course', typeLabel: '课程资源', categories: ['course', 'report'], author: '王同学', time: stamp(0, '11:30'),
        risk: { text: 'AI 风险评估：疑似敏感词', tone: 'bad' }, tags: ['编辑文件', '疑似敏词'],
        content: '感情新交友好……',
        media: []
      },
      {
        id: 'rv3', type: 'course', typeLabel: '课程资源', categories: ['course', 'comment'], author: '王同学', time: stamp(0, '11:30'),
        risk: { text: 'AI 风险评估：疑似敏感词', tone: 'bad' }, tags: ['文字'],
        content: '课件第 3 节配套素材，已按模板上传。',
        media: [
          { subject: 'math', label: '一次函数图像课件截图 1' },
          { subject: 'science', label: '科学实验课件截图 2' },
          { subject: 'coding', label: '编程入门课件截图 3' }
        ]
      }
    ] as AdminReviewRow[]
  },

  // A-06 订单与财务
  finance: {
    stats: [
      { label: '今日营收', value: '¥18,450', icon: 'credit-card', trend: 'up', trendText: '+8.2% 比昨日' },
      { label: '本月营收', value: '¥428,600', icon: 'wallet', trend: 'up', trendText: '+12.4% 比上月' },
      { label: '待退款', value: '2', unit: '笔', icon: 'rotate' },
      { label: '订单数', value: '1,240', unit: '笔', icon: 'receipt' }
    ] as StatItem[],
    months: financeMonths.map(function (m) { return { key: m.key, label: m.label } }),
    trendByMonth: financeTrendByMonth,
    tabs: [
      { key: 'all', label: '全部订单' },
      { key: 'paid', label: '已支付' },
      { key: 'pending', label: '待支付' },
      { key: 'refund', label: '退款中' }
    ],
    list: orderList as AdminOrderRow[]
  },

  // A-07 系统设置（学校信息、角色权限、通知模板与操作日志）
  settings: {
    tabs: [
      { key: 'school', label: '学校基础信息' },
      { key: 'role', label: '角色与权限矩阵' },
      { key: 'msg', label: '通知与消息模板' },
      { key: 'log', label: '安全与操作日志' }
    ],
    school: {
      name: '马铃薯示范中学',
      terms: [firstTerm, secondTerm],
      term: firstTerm,
      eyeCare: true,
      logoHint: '支持 PNG、JPG、WebP，不超过 2MB'
    },
    roles: [
      { role: '学生', menus: '学习 / 作业 / 社区', scope: '本人数据' },
      { role: '家长', menus: '报告 / 沟通 / 缴费', scope: '绑定子女（≤3 名）' },
      { role: '教师', menus: '备课 / 批改 / 学情', scope: '任教班级' },
      { role: '管理员', menus: '配置 / 审核 / 财务', scope: '全校' }
    ],
    roleHint: '权限分菜单、按钮、数据三级；越权即拒，变更全量留痕。',
    templates: [
      { title: '站内信', sub: '作业提醒、学情周报、审核通知 · 频次上限 8 条/日' },
      { title: '短信', sub: '验证码、缴费提醒 · 失败三级重试' },
      { title: '微信模板消息', sub: '家长端通知 · 支持免打扰时段' }
    ],
    logs: [
      { time: stamp(-1, '10:30'), actor: '张校长（系统管理员）', action: '修改了 AI 服务配置' },
      { time: stamp(-2, '14:15'), actor: '李主任（教务管理员）', action: '更新了 ' + firstTerm + '课表' }
    ],
    logHint: '审计日志只追加不可改，保留 6 个月；导出与权限变更全量留痕。'
  }
}
