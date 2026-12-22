import type { BarItem, ListRow, MetricItem, StatItem, TimelineItem } from '@/types'
import { addDays, isoDate, todayOffset } from '@/utils/date'

// 演示数据里的日期一律相对「今天」推算，避免出现「今天截止却发布于 11-20」这类过期日期。
function monthDay(offset: number): string {
  return isoDate(addDays(new Date(), offset)).slice(5)
}
function monthLabel(offset: number): string {
  const now = new Date()
  return (new Date(now.getFullYear(), now.getMonth() + offset, 1).getMonth() + 1) + ' 月'
}
function yearMonth(offset: number): string {
  const now = new Date()
  const d = new Date(now.getFullYear(), now.getMonth() + offset, 1)
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0')
}
function isoMinutesAgo(minutes: number): string {
  return new Date(Date.now() - minutes * 60000).toISOString()
}
function isoDaysAgoAt(days: number, hh: number, mm: number): string {
  const d = new Date()
  d.setDate(d.getDate() - days)
  d.setHours(hh, mm, 0, 0)
  return d.toISOString()
}
function termLabel(): string {
  const now = new Date()
  const year = now.getFullYear()
  const month = now.getMonth() + 1
  if (month >= 9) return year + ' 秋季学期'
  if (month === 1) return (year - 1) + ' 秋季学期'
  return year + ' 春季学期'
}

// 学生端演示数据（全部为示例数据，不含真实学生信息）
export const studentData = {
  home: {
    todayCourse: {
      subject: '数学',
      title: '有理数的乘法',
      estimate: '预计 15 分钟',
      last: '上次学到 08:15',
      cover: 'math' as const,
      progress: 1,
      total: 3,
      actionLabel: '继续学习',
      actionRoute: '/student/classroom'
    },
    metrics: [
      { label: '本周任务', value: '3 / 5', icon: 'clipboard' },
      { label: '连续学习', value: '12', unit: '天', icon: 'calendar' },
      { label: '本月学习', value: '4.5', unit: '小时', icon: 'clock' },
      { label: '获得勋章', value: '6', unit: '枚', icon: 'medal' }
    ] as MetricItem[],
    schedule: [
      { time: '08:30 – 09:15', title: '数学 · 有理数的乘法', tag: { text: '进行中', tone: 'ok' } },
      { time: '10:00 – 10:45', title: '英语 · Unit 5 词汇学习', tag: { text: '未开始', tone: 'outline' }, muted: true },
      { time: '14:00 – 14:45', title: '语文 · 古诗鉴赏', tag: { text: '未开始', tone: 'outline' }, muted: true },
      { time: '16:00 – 16:45', title: '科学 · 物质的变化', tag: { text: '未开始', tone: 'outline' }, muted: true }
    ] as TimelineItem[],
    tasks: [
      { id: 't1', label: '完成数学课后练习', done: true, tag: { text: '已完成', tone: 'ok' } },
      { id: 't2', label: '阅读《科学探索》章节', done: true, tag: { text: '已完成', tone: 'ok' } },
      { id: 't3', label: '提交语文作文草稿', done: false, tag: { text: '待提交', tone: 'info' } },
      { id: 't4', label: '复习英语单词 (Unit 5)', done: false, tag: { text: '待复习', tone: 'warn' } }
    ],
    insight: { value: 86, label: '数学正确率', trend: '+7%', text: '一次函数部分掌握稳定，几何证明需要多练习。' },
    weekBars: [
      { label: '周一', value: 1.2, text: '1.2h' },
      { label: '周二', value: 1.8, text: '1.8h' },
      { label: '周三', value: 1.5, text: '1.5h' },
      { label: '周四', value: 2.0, text: '2.0h' },
      { label: '周五', value: 1.9, text: '1.9h' },
      { label: '周六', value: 2.3, text: '2.3h', light: true },
      { label: '周日', value: 2.5, text: '2.5h', peak: true }
    ] as BarItem[],
    weekAvg: '日均 1.9h',
    classFeed: [
      { id: 'f1', title: '李同学 完成了《有理数的乘法》课程学习', sub: '2 小时前 · 数学', avatar: '李', route: '/student/community' },
      { id: 'f2', title: '张同学 获得了「学习之星」勋章', sub: '3 小时前 · 成长', avatar: '张', route: '/student/community' },
      { id: 'f3', title: '王同学 提交了数学作业', sub: '5 小时前 · 作业', avatar: '王', route: '/student/community' }
    ] as ListRow[],
    aiAssistant: {
      text: '今天的学习任务已完成大半，继续保持哦！遇到不会的题随时来问我。',
      actionLabel: '和我聊聊',
      actionRoute: '/student/ai-tutor'
    }
  },

  courses: {
    heroMetrics: [
      { label: '已学课程', value: '6', unit: '门', icon: 'book-open' },
      { label: '本周学习', value: '4.5', unit: '小时', icon: 'clock' },
      { label: '完成课时', value: '38', unit: '节', icon: 'check-circle' },
      { label: '获得证书', value: '2', unit: '张', icon: 'award' }
    ] as MetricItem[],
    subjects: [
      { key: 'all', label: '全部' },
      { key: 'math', label: '数学' },
      { key: 'chinese', label: '语文' },
      { key: 'english', label: '英语' },
      { key: 'science', label: '科学' },
      { key: 'coding', label: '编程' },
      { key: 'history', label: '历史' },
      { key: 'geo', label: '地理' },
      { key: 'art', label: '艺术' },
      { key: 'more', label: '更多' }
    ],
    sorts: [
      { key: 'recommend', label: '综合排序' },
      { key: 'newest', label: '最新上架' },
      { key: 'popular', label: '学习人数最多' }
    ],
    list: [
      { id: 'c1', title: '初中数学 · 函数进阶', subject: '数学', subjectKey: 'math', cover: 'math', lessons: '24 节', progress: 42, learners: 1286, action: '继续学习' },
      { id: 'c2', title: '七年级语文 · 古诗文精读', subject: '语文', subjectKey: 'chinese', cover: 'chinese', lessons: '18 节', progress: 0, learners: 964, action: '开始学习' },
      { id: 'c3', title: '英语 · 核心词汇与阅读', subject: '英语', subjectKey: 'english', cover: 'english', lessons: '20 节', progress: 0, learners: 1102, action: '开始学习' },
      { id: 'c4', title: '科学 · 物质与变化', subject: '科学', subjectKey: 'science', cover: 'science', lessons: '16 节', progress: 0, learners: 843, action: '开始学习' },
      { id: 'c5', title: '编程 · Python 入门', subject: '编程', subjectKey: 'coding', cover: 'coding', lessons: '22 节', progress: 0, learners: 1520, action: '开始学习' },
      { id: 'c6', title: '历史 · 中华文明简史', subject: '历史', subjectKey: 'history', cover: 'history', lessons: '14 节', progress: 0, learners: 672, action: '开始学习' },
      { id: 'c7', title: '地理 · 地球与地图', subject: '地理', subjectKey: 'geo', cover: 'geo', lessons: '12 节', progress: 0, learners: 588, action: '开始学习' },
      { id: 'c8', title: '艺术 · 色彩与构图', subject: '艺术', subjectKey: 'art', cover: 'art', lessons: '10 节', progress: 0, learners: 496, action: '开始学习' }
    ],
    total: 32
  },

  courseDetail: {
    status: '正在学习',
    category: '同步课堂',
    grade: '七年级',
    title: '初中数学 · 函数进阶',
    desc: '本课程为初中学生量身定制的函数体系课，从函数概念到一次函数图像与性质，配套阶段检测与错题重练。',
    metrics: [
      { label: '核心课时', value: '24', unit: '节', icon: 'book-open' },
      { label: '专属教材', value: '3', unit: '套', icon: 'book' },
      { label: '阶段检测', value: '5', unit: '次', icon: 'clipboard' },
      { label: '答疑辅导', value: '1 对 1', icon: 'message' }
    ] as MetricItem[],
    chapters: [
      {
        title: '第一章 一次函数与图象的认识',
        meta: '已完成 2/2',
        tone: 'ok' as const,
        open: false,
        lessons: [
          { title: '第 1 节 · 函数的概念', duration: '12:30', state: 'done' },
          { title: '第 2 节 · 一次函数基础', duration: '15:20', state: 'done' }
        ]
      },
      {
        title: '第二章 一次函数的应用',
        meta: '进行中 1/2',
        tone: 'info' as const,
        open: true,
        lessons: [
          { title: '第 3 节 · 一次函数图像', duration: '45:00', state: 'playing' },
          { title: '第 4 节 · 一次函数的应用', duration: '38:10', state: 'locked' }
        ]
      },
      {
        title: '第三章 二次函数的初步探索',
        meta: '未开始',
        tone: 'outline' as const,
        open: false,
        lessons: [
          { title: '第 5 节 · 单元复习与小结', duration: '30:00', state: 'locked' }
        ]
      }
    ],
    highlights: ['24 节核心课时', '3 套专属教材', '5 次阶段检测', '1 对 1 答疑辅导'],
    teacher: { name: '王老师', title: '七年级数学 · 教龄 9 年', desc: '市级骨干教师，擅长把抽象函数讲成看得见的图像。', avatar: '王' },
    files: [
      { name: '第 3 节《一次函数图像》课件.pdf', size: '2.4 MB' },
      { name: '第 3 节 课后练习.pdf', size: '860 KB' },
      { name: '函数速查手册.pdf', size: '1.1 MB' }
    ],
    reviews: [
      { id: 'r1', name: '李同学', time: '3 天前', score: 5, text: '图像那节讲得很清楚，配套练习也刚好。' },
      { id: 'r2', name: '张同学', time: '上周', score: 4, text: '难度适中，建议多给几道变式题。' }
    ]
  },

  homework: {
    stats: [
      { label: '待完成', value: '4', unit: '份', icon: 'clipboard' },
      { label: '本周已交', value: '0', unit: '份', icon: 'calendar' },
      { label: '平均正确率', value: '89%', icon: 'pie' },
      { label: '即将截止', value: '1', unit: '份', icon: 'clock' }
    ] as StatItem[],
    subjects: [
      { key: 'all', label: '全部' },
      { key: 'math', label: '数学' },
      { key: 'chinese', label: '语文' },
      { key: 'english', label: '英语' },
      { key: 'science', label: '科学' }
    ],
    sorts: [
      { key: 'default', label: '综合排序' },
      { key: 'deadline', label: '截止时间优先' },
      { key: 'newest', label: '最近发布' }
    ],
    // 发布日在前、截止日在后，全部由今天推算；提交后由 registry 合并 mockDb 中的提交记录
    todo: [
      { id: 'h1', subject: '数学', subjectKey: 'math', title: '有理数的乘法课后练习', publish: monthDay(-1), deadline: '今天 23:59', countdown: 0, urgent: true, pages: ['第 1 页 · 第 1–8 题', '第 2 页 · 第 9–16 题', '第 3 页 · 第 17–20 题'] },
      { id: 'h2', subject: '语文', subjectKey: 'chinese', title: '古诗鉴赏阅读理解', publish: monthDay(-1), deadline: '明天 12:00', countdown: 0, urgent: false, pages: ['第 1 页 · 阅读材料', '第 2 页 · 第 1–5 题'] },
      { id: 'h3', subject: '英语', subjectKey: 'english', title: 'Unit 5 词汇小测', publish: monthDay(-3), deadline: isoDate(addDays(new Date(), 2)).slice(5), countdown: 0, urgent: false, pages: ['第 1 页 · 词汇小测'] },
      { id: 'h4', subject: '数学', subjectKey: 'math', title: '七年级期中数学模拟卷', publish: monthDay(-4), deadline: isoDate(addDays(new Date(), 1)).slice(5), countdown: 0, urgent: false, pages: ['第 1 页 · 选择题', '第 2 页 · 填空题', '第 3 页 · 解答题'] }
    ],
    // 演示用已提交 / 已批改记录，时间同样是相对今天推算；新提交由 mockDb 追加
    submitted: [
      { id: 's1', title: '一元一次方程应用练习', subject: '数学', subjectKey: 'math', submittedAt: isoMinutesAgo(45), pages: 2, totalPages: 2, mode: '整页提交（推荐）' },
      { id: 's2', title: '说明文阅读练习', subject: '语文', subjectKey: 'chinese', submittedAt: isoDaysAgoAt(1, 18, 40), pages: 2, totalPages: 2, mode: '整页提交（推荐）' },
      { id: 's3', title: 'Unit 4 语法小测', subject: '英语', subjectKey: 'english', submittedAt: isoDaysAgoAt(2, 20, 5), pages: 1, totalPages: 1, mode: '整页提交（推荐）' }
    ],
    graded: [
      { id: 'g1', title: '一元一次方程应用专项', subject: '数学', subjectKey: 'math', gradedAt: isoDaysAgoAt(6, 16, 20), score: 95, level: '优' },
      { id: 'g2', title: '古诗文默写练习', subject: '语文', subjectKey: 'chinese', gradedAt: isoDaysAgoAt(8, 15, 10), score: 88, level: '良' },
      { id: 'g3', title: 'Unit 3 语法小测', subject: '英语', subjectKey: 'english', gradedAt: isoDaysAgoAt(10, 9, 30), score: 92, level: '优' }
    ],
    exam: {
      tags: ['在线考试', '期中模拟'],
      title: '七年级期中数学模拟卷',
      start: todayOffset(2) + ' 19:00',
      duration: '90',
      total: '100'
    },
    total: 4,
    // 作业提交流程（规格书 Q-13）：上传 → 确认范围 → 提交；回执按真实提交记录生成（见 registry.student.ts）
    submitFlow: {
      steps: [
        { key: 'upload', label: '拍照 / 上传', desc: '拍整页或上传 PDF' },
        { key: 'scope', label: '确认范围', desc: '勾选本次提交的页' },
        { key: 'receipt', label: '提交回执', desc: '老师批改后出结果' }
      ],
      scope: {
        modes: ['整页提交（推荐）', '逐题提交'],
        maxPages: 6
      },
      receipt: {
        teacherNote: '王老师会在「作业与测评」里逐题批注，结果同步到作业列表的「已批改」。',
        expect: '提交后 1 个工作日内完成批改'
      },
      result: {
        score: '92',
        full: '100',
        rank: '班级第 6 / 42',
        gradedAt: isoDaysAgoAt(2, 20, 15),
        wrong: [
          { no: '第 7 题', point: '符号处理', advice: '先定符号再算绝对值，负负得正' },
          { no: '第 15 题', point: '分配律', advice: '括号外的因数漏乘了第二项' }
        ]
      }
    }
  },

  practice: {
    entries: [
      { key: 'daily', title: '每日一练', desc: '每日课练，积少成多', icon: 'calendar', subject: 'default' as const },
      { key: 'wrong', title: '智能错题本', desc: '24 道待复习', icon: 'book', subject: 'chinese' as const },
      { key: 'special', title: '专项突破', desc: '按知识点集中训练', icon: 'target', subject: 'math' as const },
      { key: 'mock', title: '模拟测试', desc: '限时套卷，查漏补缺', icon: 'clipboard', subject: 'english' as const }
    ],
    weak: [
      { id: 'w1', name: '一元一次方程的应用', mastery: 45 },
      { id: 'w2', name: '英语一般现在时', mastery: 60 },
      { id: 'w3', name: '几何证明初步', mastery: 55 }
    ],
    weekBars: [
      { label: '周一', value: 2.0, text: '2.0h' },
      { label: '周二', value: 3.0, text: '3.0h' },
      { label: '周三', value: 1.5, text: '1.5h' },
      { label: '周四', value: 3.5, text: '3.5h' },
      { label: '周五', value: 2.5, text: '2.5h' },
      { label: '周六', value: 2.0, text: '2.0h', light: true },
      { label: '周日', value: 2.4, text: '2.4h', peak: true }
    ] as BarItem[],
    accuracy: { value: 86, streak: 7 },
    bank: [
      { id: 'q1', subject: '数学', point: '一元一次方程的应用', stem: '某数的 3 倍加 5 等于 20，这个数是多少？', options: ['4', '5', '6', '7'], answer: 1, explain: '设这个数为 x，则 3x + 5 = 20，移项得 3x = 15，所以 x = 5。' },
      { id: 'q2', subject: '数学', point: '一元一次方程的应用', stem: '小明买了 x 支同样的笔，每支 4 元，付了 30 元找回 6 元。x 等于多少？', options: ['5', '6', '7', '8'], answer: 1, explain: '4x = 30 - 6 = 24，两边除以 4 得 x = 6。' },
      { id: 'q3', subject: '数学', point: '一次函数', stem: '一次函数 y = 2x - 3 的图像与 y 轴交点的坐标是？', options: ['(0, -3)', '(0, 3)', '(1.5, 0)', '(-3, 0)'], answer: 0, explain: '令 x = 0，得 y = -3，所以与 y 轴交点为 (0, -3)。' },
      { id: 'q4', subject: '数学', point: '一次函数', stem: '若一次函数 y = kx + 2 的图像经过点 (1, 5)，则 k 的值是？', options: ['2', '3', '4', '5'], answer: 1, explain: '把 (1, 5) 代入得 5 = k + 2，所以 k = 3。' },
      { id: 'q5', subject: '数学', point: '几何证明初步', stem: '三角形三个内角的和是多少度？', options: ['90°', '180°', '270°', '360°'], answer: 1, explain: '过三角形一个顶点作对边的平行线，利用平角可证内角和为 180°。' },
      { id: 'q6', subject: '数学', point: '几何证明初步', stem: '等腰三角形的顶角为 40°，它的一个底角是多少度？', options: ['40°', '60°', '70°', '80°'], answer: 2, explain: '两底角相等，底角 = (180° - 40°) ÷ 2 = 70°。' },
      { id: 'q7', subject: '英语', point: '英语一般现在时', stem: 'She ____ to school every day.', options: ['go', 'goes', 'going', 'went'], answer: 1, explain: '一般现在时中主语 She 是第三人称单数，动词 go 变为 goes。' },
      { id: 'q8', subject: '英语', point: '英语一般现在时', stem: 'They ____ football on Sundays.', options: ['play', 'plays', 'playing', 'played'], answer: 0, explain: '主语 They 是复数，一般现在时使用动词原形 play。' },
      { id: 'q9', subject: '语文', point: '古诗文积累', stem: '“海内存知己，天涯若比邻”的作者是？', options: ['王勃', '李白', '杜甫', '王维'], answer: 0, explain: '诗句出自唐代诗人王勃的《送杜少府之任蜀州》。' },
      { id: 'q10', subject: '科学', point: '物质与生命', stem: '植物进行光合作用的主要场所是？', options: ['细胞核', '叶绿体', '线粒体', '液泡'], answer: 1, explain: '叶绿体中含有叶绿素，是光合作用的主要场所。' },
      { id: 'q11', subject: '历史', point: '中华文明简史', stem: '我国历史上第一个统一的多民族封建国家是？', options: ['夏朝', '商朝', '秦朝', '汉朝'], answer: 2, explain: '公元前 221 年秦灭六国，建立我国历史上第一个统一的多民族封建国家。' },
      { id: 'q12', subject: '地理', point: '地球与地图', stem: '地球公转一周的时间约为？', options: ['24 小时', '30 天', '365 天', '12 小时'], answer: 2, explain: '地球绕太阳公转一周约需 365 天，即一年。' }
    ]
  },

  classroom: {
    courseTitle: '初中数学 · 函数进阶',
    lessonNo: 3,
    lessonTitle: '一次函数图像',
    current: '08:15',
    duration: '45:00',
    speed: '1.0x',
    chapters: [
      { title: '第 1 节 · 函数的概念', state: 'done' },
      { title: '第 2 节 · 一次函数基础', state: 'done' },
      { title: '第 3 节 · 一次函数图像', state: 'playing', sub: '正在学习 · 08:15' },
      { title: '第 4 节 · 一次函数的应用', state: 'locked', muted: true },
      { title: '第 5 节 · 单元复习与小结', state: 'locked', muted: true }
    ],
    summary: [
      { no: 1, title: '一次函数的定义', text: '形如 y = kx + b（k ≠ 0）的函数叫做一次函数。' },
      { no: 2, title: '图像与性质：k > 0，b > 0 时的特征', points: [
        { tone: 'ok', text: 'k > 0，b > 0：图像经过一、二、三象限，y 随 x 增大而增大' },
        { tone: 'warn', text: 'k > 0 时直线从左向右上升，函数为增函数' },
        { tone: 'info', text: 'b 是直线与 y 轴交点的纵坐标（截距）' }
      ] }
    ],
    notes: '第 3 节：一次函数图像。k 决定倾斜方向，b 决定与 y 轴的交点，画图先找两个点再连线。',
    files: [
      { name: '第 3 节《一次函数图像》课件.pdf', size: '2.4 MB' },
      { name: '第 3 节 课后练习.pdf', size: '860 KB' }
    ],
    danmaku: [
      { avatar: '李', text: '听懂了！' },
      { avatar: '王', text: '老师，k 决定什么？' },
      { avatar: '张', text: '画图好方便' }
    ],
    replies: ['k 决定直线的倾斜方向：k 越大，直线越陡哦。', '先找两个点，再连成直线就好啦。']
  },

  live: {
    title: '七年级数学期中冲刺直播课',
    teacherName: '王老师',
    teacherAvatar: '王',
    online: 128,
    attendees: [
      { name: '王', role: '老师' }, { name: '李' }, { name: '张' }, { name: '陈' }, { name: '赵' }
    ],
    moreCount: 123,
    chat: [
      { avatar: '李', text: '这道题太经典了！' },
      { avatar: '张', text: '懂了，老师讲得很清楚' },
      { avatar: '李', text: '', image: '小薯表情' },
      { avatar: '王', text: 'A 选项为什么不对呢？' }
    ],
    replies: ['好问题！A 选项漏掉了等腰对等角，再想一想～'],
    question: {
      index: 2,
      text: '△ABC 中，∠A = 50°，∠B = 60°，则 ∠C 的度数为？',
      options: ['A', 'B', 'C', 'D'],
      answer: 'C'
    }
  },

  aiTutor: {
    history: [
      { id: 'h1', title: '关于一次函数图像', meta: '刚刚', active: true },
      {
        id: 'h2', title: '英语作文修改', meta: '昨天',
        messages: [
          { who: 'ai' as const, day: '昨天' },
          { who: 'me' as const, avatar: '马', text: '小薯，我的英语作文《My Weekend》怎么改得更自然？' },
          { who: 'ai' as const, avatar: '薯', text: '可以用「时间顺序 + 具体动作 + 一点感受」来写。比如把 I go to park 改成 I went to the park with my parents, and we flew a kite. 注意用一般过去时叙述周末发生的活动，句与句之间加上 then、after that 让衔接更自然。' },
          { who: 'me' as const, avatar: '马', text: '明白了，我把动作和时间都写具体一些，谢谢小薯！' }
        ]
      },
      {
        id: 'h3', title: '二元一次方程组', meta: '3 天前',
        messages: [
          { who: 'ai' as const, day: '3 天前' },
          { who: 'me' as const, avatar: '马', text: '方程组 x + y = 5，2x − y = 1 怎么解？' },
          { who: 'ai' as const, avatar: '薯', text: '用加减消元法：两个方程相加，(x + y) + (2x − y) = 5 + 1，得到 3x = 6，所以 x = 2。再代入 x + y = 5，得到 y = 3。检验：2×2 − 3 = 1，符合第二个方程，所以解是 x = 2，y = 3。', steps: ['① 两式相加消去 y：3x = 6，x = 2', '② 代入 x + y = 5：y = 3', '③ 代入第二个方程检验：4 − 3 = 1 ✓'] },
          { who: 'me' as const, avatar: '马', text: '原来相加就能消去 y，我记住了！' }
        ]
      }
    ],
    skills: [
      { key: 'photo', title: '拍照解题', icon: 'camera', prompt: '请帮我解答这道题，并写出解题步骤。' },
      { key: 'essay', title: '作文润色', icon: 'pen', prompt: '请帮我润色这篇作文，先指出可以改进的地方：' },
      { key: 'speak', title: '英语口语陪练', icon: 'message', prompt: '请陪我用英语练习日常对话，从自我介绍开始。' },
      { key: 'plan', title: '制定复习计划', icon: 'list-checks', prompt: '请根据我本周的作业和考试，帮我制定一份复习计划。' }
    ],
    messages: [
      { who: 'ai' as const, day: '今天' },
      { who: 'me' as const, avatar: '马', text: '请问一次函数 y = 2x + 3 怎么画图像？' },
      {
        who: 'ai' as const,
        avatar: '薯',
        text: '你好！画一次函数 y = 2x + 3 的图像非常简单，我们只需要确定两个点，然后连成一条直线。步骤如下：',
        steps: [
          '设 x = 0，求得 y = 3，得到点 (0, 3)（这是 y 轴截距）。',
          '设 y = 0，求得 x = −1.5，得到点 (−1.5, 0)（这是 x 轴截距）。',
          '描点并连线：在坐标系中找到这两个点，用直尺将它们连成一条直线。'
        ],
        image: '函数图像'
      },
      { who: 'me' as const, avatar: '马', text: '收到，我这就去试试！' }
    ],
    quick: ['不懂，能再细讲一下吗？', '出几道类似的练习题', '怎么求它的斜率？'],
    replies: [
      '好的，我明白啦。可以先把今天的错题本过一遍，有问题随时问我。',
      '这道题的关键是先确定两个点，再把它们连成一条直线。',
      '我们一步步来：先看题干条件，再列式，最后检查单位。'
    ]
  },

  tools: {
    pomodoro: { seconds: 1500, done: 3 },
    list: [
      { key: 'calc', title: '科学计算器', desc: '支持复杂函数、公式计算，数学好帮手', icon: 'calculator' },
      { key: 'mind', title: '思维导图笔记', desc: '快速梳理知识框架，激发灵感', icon: 'mindmap' },
      { key: 'words', title: '英语单词本', desc: '科学记忆法，轻松掌握核心词汇', icon: 'book' },
      { key: 'poem', title: '古诗词背诵助手', desc: '智能测评，带你玩转传统文化', icon: 'book-open' },
      { key: 'formula', title: '公式速查手册', desc: '数理化公式一网打尽，随时查阅', icon: 'sigma' },
      { key: 'plan', title: '学习计划清单', desc: '合理规划每日任务，告别拖延', icon: 'list-checks' }
    ]
  },

  growth: {
    stats: [
      { label: '综合评分', value: '92', unit: '分', icon: 'star' },
      { label: '累计学习', value: '128', unit: '小时', icon: 'clock' },
      { label: '已获勋章', value: '18', unit: '枚', icon: 'medal' },
      { label: '班级排名', value: '前 10%', icon: 'trophy' }
    ],
    radar: [
      { label: '代数', value: 88 },
      { label: '几何', value: 72 },
      { label: '函数', value: 81 },
      { label: '阅读', value: 76 },
      { label: '写作', value: 69 },
      { label: '编程', value: 84 }
    ],
    trend: [
      { label: monthLabel(-3), value: 78, text: '78' },
      { label: monthLabel(-2), value: 82, text: '82' },
      { label: monthLabel(-1), value: 86, text: '86' },
      { label: monthLabel(0), value: 92, text: '92' }
    ],
    comment: '马小薯同学在数学与编程上表现优异！建议继续保持探索精神，写作与几何可以多做针对性练习。',
    medals: [
      { name: '智慧之星', unlocked: true },
      { name: '坚持不懈', unlocked: true },
      { name: '编程达人', unlocked: true },
      { name: '科学先锋', unlocked: true },
      { name: '写作新星', unlocked: false },
      { name: '表达之星', unlocked: false }
    ],
    unlocked: 4,
    milestones: [
      { time: monthLabel(-2), title: '开启七年级新旅程', sub: '完成入学测评' },
      { time: monthLabel(-1), title: '数学期中测试优异', sub: '班级前 5' },
      { time: monthLabel(0), title: '荣获「编程达人」勋章', sub: '完成 22 节编程课' }
    ]
  },

  explore: {
    chips: [
      { key: 'all', label: '全部推荐' },
      { key: 'science', label: '科学实验' },
      { key: 'history', label: '人文历史' },
      { key: 'coding', label: '编程创意' },
      { key: 'lecture', label: '名师讲座' },
      { key: 'contest', label: '趣味竞赛' }
    ],
    banner: {
      title: '本周专题 · 仰望星空',
      desc: '从望远镜到行星轨道，一次看懂天文学的入门脉络。',
      detail: '本期专题用四篇短文串起天文学的第一课：先认识望远镜里的星空，再沿着行星轨道理解四季与昼夜，最后动手做一次观星记录。适合课后 30 分钟阅读，读完后可以在「同伴社区」分享你的观星笔记。',
      cover: 'geo' as const
    },
    topics: [
      { id: 't1', title: '物理小实验：光的折射', cat: 'science', catLabel: '科学实验', cover: 'science' as const, desc: '用一只水杯和一支笔，在家也能看清光线的路线，理解折射的基本规律。' },
      { id: 't2', title: '故宫建筑里的智慧', cat: 'history', catLabel: '人文历史', cover: 'history' as const, desc: '从中轴线到榫卯结构，看看古建筑如何在细节里藏着数学与美。' },
      { id: 't3', title: 'AI 绘画入门', cat: 'coding', catLabel: '编程创意', cover: 'art' as const, desc: '认识提示词与画面的关系，用几个小练习理解生成式绘画的基本思路。' },
      { id: 't4', title: '诗词里的四季', cat: 'history', catLabel: '人文历史', cover: 'chinese' as const, desc: '沿着春夏秋冬读四首古诗，从意象里感受诗人的时间感。' }
    ]
  },

  community: {
    reportReasons: ['垃圾广告', '不实信息', '人身攻击', '色情低俗', '其他'],
    chips: [
      { key: 'all', label: '全部动态' },
      { key: 'note', label: '学习笔记' },
      { key: 'wrong', label: '错题讨论' },
      { key: 'checkin', label: '打卡挑战' }
    ],
    posts: [
      {
        id: 'p1', author: '刘同学', avatar: '刘', time: '2 小时前', cat: 'note', catLabel: '学习笔记',
        title: '七年级数学 · 一次函数图像笔记',
        body: '把 k 和 b 的作用整理成一张表，复习时一眼就能对上图像。',
        media: ['math', 'default'], tags: ['一次函数', '图像'], likes: 158, comments: 24, liked: false, saved: false
      },
      {
        id: 'p2', author: '陈同学', avatar: '陈', time: '5 小时前', cat: 'wrong', catLabel: '错题讨论',
        title: '这道几何题我错在哪？',
        body: '辅助线画了两次都不对，求大佬指点。',
        media: ['science'], tags: ['几何证明'], likes: 96, comments: 12, liked: true, saved: false
      },
      {
        id: 'p3', author: '王同学', avatar: '王', time: '昨天', cat: 'checkin', catLabel: '打卡挑战',
        title: '连续打卡 21 天',
        body: '每天 20 分钟，背完 Unit 5 全部单词。',
        media: ['english'], tags: ['打卡', '英语'], likes: 64, comments: 38, liked: false, saved: true
      }
    ],
    groups: [
      { id: 'g1', name: '七年级数学冲刺营', members: '1.2万', posts: '3.5k', joined: false },
      { id: 'g2', name: '英语朗读打卡组', members: '8.6k', posts: '2.1k', joined: true },
      { id: 'g3', name: '编程创客社', members: '5.4k', posts: '1.2k', joined: false }
    ],
    stars: [
      { name: '李同学', value: '98 分' },
      { name: '张同学', value: '96 分' },
      { name: '王同学', value: '95 分' },
      { name: '刘同学', value: '93 分' },
      { name: '陈同学', value: '91 分' }
    ]
  },

  schedule: {
    stats: [
      { label: '本月出勤', value: '20/20', unit: '天', icon: 'check-circle' },
      { label: '准时到校率', value: '100%', icon: 'clock' },
      { label: '在线直播出勤', value: '100%', icon: 'video' },
      { label: '请假记录', value: '0', unit: '次', icon: 'file-text' }
    ],
    periods: ['08:30 – 09:15', '09:25 – 10:10', '10:25 – 11:10', '14:00 – 14:45', '14:55 – 15:40', '15:50 – 16:35'],
    grid: [
      ['数学 · 王', '语文 · 李', '英语 · 张', '数学 · 王', '语文 · 李'],
      ['语文 · 李', '数学 · 王', '科学 · 陈', '英语 · 张', '数学 · 王'],
      ['英语 · 张', '科学 · 陈', '数学 · 王', '语文 · 李', '编程 · 刘'],
      ['科学 · 陈', '英语 · 张', '语文 · 李', '编程 · 刘', '科学 · 陈'],
      ['编程 · 刘', '数学 · 王', '英语 · 张', '科学 · 陈', '英语 · 张'],
      ['班会 · 王', '体育 · 赵', '音乐 · 孙', '美术 · 周', '自习']
    ],
    attendance: [
      { time: '07:52', title: '到校打卡', sub: '正常', tone: 'ok' as const },
      { time: '08:30', title: '第一节 数学课', sub: '已签到', tone: 'ok' as const }
    ],
    leaveTypes: ['病假', '事假', '其他']
  },

  portfolio: {
    chips: [
      { key: 'all', label: '全部记录' },
      { key: 'honor', label: '荣誉获奖' },
      { key: 'work', label: '优秀作品' },
      { key: 'comment', label: '教师寄语' },
      { key: 'practice', label: '实践活动' }
    ],
    metrics: [
      { label: '思想品德', value: '优秀', icon: 'heart' },
      { label: '学业水平', value: '92', icon: 'book-open' },
      { label: '身心健康', value: '良好', icon: 'activity' },
      { label: '艺术素养', value: '良好', icon: 'star' },
      { label: '劳动实践', value: '优秀', icon: 'check-circle' }
    ],
    term: termLabel(),
    records: [
      { id: 'r1', cat: 'honor', catLabel: '荣誉获奖', title: '数学思维竞赛二等奖', time: yearMonth(-2), cover: 'math' as const },
      { id: 'r2', cat: 'work', catLabel: '优秀作品', title: '作文《秋日的校园》', time: yearMonth(-3), cover: 'chinese' as const },
      { id: 'r3', cat: 'comment', catLabel: '教师寄语', title: '王老师：坚持思考，稳步向前', time: yearMonth(-1), cover: 'default' as const },
      { id: 'r4', cat: 'practice', catLabel: '实践活动', title: '社区图书馆志愿服务', time: yearMonth(-5), cover: 'default' as const }
    ]
  },

  profile: {
    tabs: [
      { key: 'basic', label: '基本信息' },
      { key: 'fav', label: '我的收藏' },
      { key: 'pref', label: '学习偏好' },
      { key: 'security', label: '账号与安全' }
    ],
    basic: { name: '马小薯', klass: '七年级 2 班', parent: '马妈妈', studentNo: '20260702' },
    classes: ['七年级 1 班', '七年级 2 班', '七年级 3 班'],
    prefs: { eyeCare: true, notify: true, remindTime: '19:30', difficulty: '中等' },
    security: { phone: '138****1234' },
    achievements: [
      { name: '学习萌新', unlocked: true },
      { name: '打卡达人', unlocked: true },
      { name: '学习达人', unlocked: true },
      { name: '学习领航', unlocked: false }
    ],
    goal: { value: 72, label: '本周目标完成度', target: '每天 30 分钟' },
    goalSettings: { minutes: 30, weekMinutes: 150 }
  }
}

// 课程详情：c1 使用手写详情；其余课程按列表生成各自的详情，未知 id 由 registry 返回空态
const COURSE_TEACHERS: Record<string, { name: string; title: string; desc: string; avatar: string }> = {
  math: { name: '王老师', title: '七年级数学 · 教龄 9 年', desc: '市级骨干教师，擅长把抽象函数讲成看得见的图像。', avatar: '王' },
  chinese: { name: '李老师', title: '七年级语文 · 教龄 8 年', desc: '市优秀语文教师，带学生从字里行间读出画面。', avatar: '李' },
  english: { name: '陈老师', title: '七年级英语 · 教龄 7 年', desc: '英语教研组成员，注重词汇与语感的同步积累。', avatar: '陈' },
  science: { name: '陈老师', title: '七年级科学 · 教龄 10 年', desc: '实验教学能手，把原理讲进每一个小实验里。', avatar: '陈' },
  coding: { name: '刘老师', title: '信息科技 · 教龄 6 年', desc: '编程启蒙教师，从第一个小作品开始建立计算思维。', avatar: '刘' },
  history: { name: '赵老师', title: '七年级历史 · 教龄 12 年', desc: '以故事串起时间线，让历史知识有来处也有去处。', avatar: '赵' },
  geo: { name: '孙老师', title: '七年级地理 · 教龄 9 年', desc: '地图达人，带学生从一张图里认识大世界。', avatar: '孙' },
  art: { name: '周老师', title: '七年级美术 · 教龄 11 年', desc: '美育课程负责人，鼓励每个孩子画出自己的色彩。', avatar: '周' }
}
function makeCourseDetail(c: any) {
  const matched = /(\d+)/.exec(String(c.lessons || ''))
  const total = matched ? matched[1] : '12'
  const started = c.progress > 0
  const teacher = COURSE_TEACHERS[c.subjectKey] || COURSE_TEACHERS.math
  return {
    status: started ? '正在学习' : '未开始',
    category: '同步课堂',
    grade: '七年级',
    title: c.title,
    desc: '围绕「' + c.title + '」的核心知识点设计的分层课程，从基础概念到典型例题逐步展开，配套阶段检测与错题回顾。',
    metrics: [
      { label: '核心课时', value: total, unit: '节', icon: 'book-open' },
      { label: '专属教材', value: '2', unit: '套', icon: 'book' },
      { label: '阶段检测', value: '3', unit: '次', icon: 'clipboard' },
      { label: '答疑辅导', value: '1 对 1', icon: 'message' }
    ],
    chapters: [
      {
        title: '第一章 基础认知',
        meta: started ? '已完成 2/2' : '未开始',
        tone: started ? 'ok' : 'outline',
        open: false,
        lessons: [
          { title: '第 1 节 · 课程导读', duration: '08:40', state: started ? 'done' : 'locked' },
          { title: '第 2 节 · 核心概念', duration: '14:10', state: started ? 'done' : 'locked' }
        ]
      },
      {
        title: '第二章 重点突破',
        meta: started ? '进行中 1/2' : '未开始',
        tone: started ? 'info' : 'outline',
        open: started,
        lessons: [
          { title: '第 3 节 · 典型例题', duration: '16:30', state: started ? 'playing' : 'locked' },
          { title: '第 4 节 · 易错点辨析', duration: '12:50', state: 'locked' }
        ]
      },
      {
        title: '第三章 综合应用',
        meta: '未开始',
        tone: 'outline',
        open: false,
        lessons: [
          { title: '第 5 节 · 单元回顾与检测', duration: '20:00', state: 'locked' }
        ]
      }
    ],
    highlights: [total + ' 节核心课时', '2 套专属教材', '3 次阶段检测', '1 对 1 答疑辅导'],
    teacher: teacher,
    files: [
      { name: c.title + ' · 第 1 讲课件.pdf', size: '2.1 MB' },
      { name: c.title + ' · 随堂练习.pdf', size: '760 KB' },
      { name: '学科速查手册.pdf', size: '1.0 MB' }
    ],
    reviews: [
      { id: 'r1', name: '李同学', time: '3 天前', score: 5, text: '讲得清楚，例题选得也很典型。' },
      { id: 'r2', name: '张同学', time: '上周', score: 4, text: '难度适中，课后练习很有帮助。' }
    ]
  }
}
const extraCourseDetails: Record<string, any> = {}
for (const c of studentData.courses.list) {
  if (c.id !== 'c1') extraCourseDetails[c.id] = makeCourseDetail(c)
}
export const studentCourseDetails: Record<string, any> = { c1: studentData.courseDetail, ...extraCourseDetails }
