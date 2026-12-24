import { describe, it, expect, vi, beforeEach } from 'vitest'
import { ref } from 'vue'
import { mount, flushPromises } from '@vue/test-utils'
import { createRouter, createMemoryHistory } from 'vue-router'
import { createPinia, setActivePinia } from 'pinia'
import { deriveStreakDays, deriveTeacherWelcome } from '@/utils/homeData'

vi.mock('@/composables/useAsync', () => ({ useAsync: vi.fn() }))
vi.mock('@/api/aiConfig', () => ({
  fetchAiStatus: async () => ({ configured: true, enabled: true, simulated: false, dailyQuota: null, remaining: null }),
  aiChat: async () => ({ mode: 'error', reply: '', simulated: false, message: '' })
}))

import { useAsync } from '@/composables/useAsync'
import { cnDate, cnWeekday } from '@/utils/date'
import { useSession } from '@/stores/session'
import { useUi } from '@/stores/ui'
import HomeCourseCarousel from '@/views/student/components/home/HomeCourseCarousel.vue'
import StudentHomeView from '@/views/student/HomeView.vue'
import TeacherHomeView from '@/views/teacher/HomeView.vue'

const TODAY = cnDate() + ' ' + cnWeekday()
const Blank = { template: '<div />' }

async function makeRouter(initial = '/') {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: Blank },
      { path: '/student/home', component: Blank },
      { path: '/student/courses', component: Blank },
      { path: '/student/classroom', component: Blank },
      { path: '/student/schedule', component: Blank },
      { path: '/student/homework', component: Blank },
      { path: '/teacher/home', component: Blank },
      { path: '/teacher/classes', component: Blank },
      { path: '/teacher/lessons', component: Blank },
      { path: '/teacher/homework', component: Blank }
    ]
  })
  await router.push(initial)
  await router.isReady()
  return router
}

function freshPinia() {
  const pinia = createPinia()
  setActivePinia(pinia)
  return pinia
}

function mockAsync(data: any, opts: { loading?: boolean; error?: string } = {}) {
  const state = {
    data: ref<any>(data),
    loading: ref(opts.loading ?? false),
    error: ref(opts.error ?? ''),
    traceId: ref(''),
    reload: vi.fn()
  }
  vi.mocked(useAsync).mockReturnValue({ ...state, ui: {} } as any)
  return state
}

function studentHome(over: Record<string, any> = {}) {
  return {
    todayCourse: null,
    metrics: [],
    schedule: [],
    tasks: [],
    insight: { value: 86, label: '数学正确率', trend: '+7%', text: '保持稳定。' },
    weekBars: [],
    weekAvg: '日均 1.9h',
    classFeed: [],
    aiAssistant: { text: '你好', actionLabel: '和我聊聊', actionRoute: '/student/ai-tutor' },
    ...over
  }
}

function teacherHome(over: Record<string, any> = {}) {
  return { stats: [], schedule: [], tasks: [], tiles: [], aiBrief: null, ...over }
}

const course = {
  subject: '数学',
  title: '有理数的乘法',
  estimate: '预计 15 分钟',
  last: '上次学到 08:15',
  cover: 'math',
  actionLabel: '继续学习',
  actionRoute: '/student/classroom'
}

async function mountCarousel(data: any) {
  const router = await makeRouter('/')
  const wrapper = mount(HomeCourseCarousel, { props: { data }, global: { plugins: [router] } })
  return { wrapper, router }
}

async function mountStudent(data: any, opts: { loading?: boolean } = {}) {
  const asyncState = mockAsync(data, opts)
  const router = await makeRouter('/student/home')
  const pinia = freshPinia()
  const wrapper = mount(StudentHomeView, {
    global: {
      plugins: [pinia, router],
      stubs: {
        'common-shell-HomeHero': { template: '<div class="stub-home-hero" />' },
        'student-home-HomeGrowthZone': { template: '<div class="stub-home-growth" />' },
        'student-home-HomeAssistant': { template: '<div class="stub-home-assistant" />' }
      }
    }
  })
  await flushPromises()
  return { wrapper, router, asyncState, pinia }
}

async function mountTeacher(data: any, opts: { loading?: boolean; uiState?: string } = {}) {
  const asyncState = mockAsync(data, opts)
  const router = await makeRouter('/teacher/home')
  const pinia = freshPinia()
  const session = useSession(pinia)
  session.signIn('teacher')
  const ui = useUi(pinia)
  if (opts.uiState) ui.setState(opts.uiState as any)
  const wrapper = mount(TeacherHomeView, { global: { plugins: [pinia, router] } })
  await flushPromises()
  return { wrapper, router, asyncState, pinia, ui }
}

beforeEach(() => {
  vi.mocked(useAsync).mockReset()
})

describe('homeData.deriveStreakDays（学生连续学习天数）', () => {
  it('从 metrics 的「连续学习」读取字符串 / 数字，0 是有效值', () => {
    expect(deriveStreakDays({ metrics: [{ label: '连续学习', value: '0', unit: '天' }] })).toBe(0)
    expect(deriveStreakDays({ metrics: [{ label: '连续学习', value: '12', unit: '天' }] })).toBe(12)
    expect(deriveStreakDays({ metrics: [{ label: '连续学习', value: 7 }] })).toBe(7)
    expect(deriveStreakDays({ metrics: [{ label: '本周任务', value: '3 / 5' }, { label: '连续学习', value: ' 6 ' }] })).toBe(6)
  })
  it('metrics 缺失或值非法时兜底 data.streak；metrics 里的 0 不被 data.streak 覆盖', () => {
    expect(deriveStreakDays({ streak: '5' })).toBe(5)
    expect(deriveStreakDays({ metrics: [], streak: 4 })).toBe(4)
    expect(deriveStreakDays({ metrics: [{ label: '连续学习', value: 'abc' }], streak: '9' })).toBe(9)
    expect(deriveStreakDays({ metrics: [{ label: '连续学习', value: '0' }], streak: 9 })).toBe(0)
  })
  it('未加载 / 字段缺失 / 非数字 / 负数返回 null（页面隐藏徽章）', () => {
    expect(deriveStreakDays(null)).toBeNull()
    expect(deriveStreakDays(undefined)).toBeNull()
    expect(deriveStreakDays({})).toBeNull()
    expect(deriveStreakDays({ metrics: [] })).toBeNull()
    expect(deriveStreakDays({ metrics: [{ label: '连续学习', value: '' }] })).toBeNull()
    expect(deriveStreakDays({ metrics: [{ label: '连续学习', value: '12天' }] })).toBeNull()
    expect(deriveStreakDays({ metrics: [{ label: '连续学习', value: null }], streak: '--' })).toBeNull()
    expect(deriveStreakDays({ metrics: [{ label: '连续学习', value: Number.NaN }] })).toBeNull()
    expect(deriveStreakDays({ metrics: [{ label: '连续学习', value: Infinity }] })).toBeNull()
    expect(deriveStreakDays({ metrics: [{ label: '连续学习', value: -1 }] })).toBeNull()
    expect(deriveStreakDays({ metrics: 'bad', streak: {} })).toBeNull()
  })
})

describe('homeData.deriveTeacherWelcome（教师页头欢迎语）', () => {
  const date = '12月23日 周二'
  it('data 未加载只显示日期', () => {
    expect(deriveTeacherWelcome(date, null)).toEqual({ loaded: false, dateLabel: date, scheduleCount: 0, pendingHomework: 0, subtitle: date })
    expect(deriveTeacherWelcome(date, undefined).subtitle).toBe(date)
  })
  it('已加载且为 0 时明确显示 0 节 / 0 份', () => {
    const w = deriveTeacherWelcome(date, { schedule: [], stats: [] })
    expect(w.loaded).toBe(true)
    expect(w.scheduleCount).toBe(0)
    expect(w.pendingHomework).toBe(0)
    expect(w.subtitle).toBe(date + ' · 今天有 0 节授课安排，0 份作业待批改')
  })
  it('正数 / 字符串数值 / 缺失待批改作业按 0', () => {
    const w = deriveTeacherWelcome(date, {
      schedule: [{ title: 'a' }, { title: 'b' }, { title: 'c' }],
      stats: [{ label: '待批改作业', value: '18', unit: '份' }]
    })
    expect(w.scheduleCount).toBe(3)
    expect(w.pendingHomework).toBe(18)
    expect(w.subtitle).toBe(date + ' · 今天有 3 节授课安排，18 份作业待批改')
    expect(deriveTeacherWelcome(date, { schedule: [{ title: 'a' }], stats: [{ label: '待批改作业', value: 8 }] }).subtitle)
      .toBe(date + ' · 今天有 1 节授课安排，8 份作业待批改')
    const missing = deriveTeacherWelcome(date, { schedule: [{ title: 'a' }, { title: 'b' }], stats: [{ label: '授课班级', value: '3' }] })
    expect(missing.pendingHomework).toBe(0)
    expect(missing.subtitle).toBe(date + ' · 今天有 2 节授课安排，0 份作业待批改')
    expect(deriveTeacherWelcome(date, { schedule: [], stats: [{ label: '待批改作业', value: 'abc' }] }).pendingHomework).toBe(0)
  })
  it('empty 状态与页面课表一致按 0 节计，统计卡仍取 stats', () => {
    const data = { schedule: [{ title: 'a' }, { title: 'b' }, { title: 'c' }], stats: [{ label: '待批改作业', value: '18' }] }
    const w = deriveTeacherWelcome(date, data, true)
    expect(w.scheduleCount).toBe(0)
    expect(w.pendingHomework).toBe(18)
    expect(w.subtitle).toBe(date + ' · 今天有 0 节授课安排，18 份作业待批改')
  })
})

describe('HomeCourseCarousel（D-03）', () => {
  it('无 todayCourse：显示完整空态、可访问 CTA，隐藏轮播点 / 计数且无空标题空按钮', async () => {
    const { wrapper, router } = await mountCarousel({ schedule: [], tasks: [], metrics: [] })
    const root = wrapper.find('article.course-feature')
    expect(root.exists()).toBe(true)
    expect(root.classes()).toContain('is-empty')
    const title = wrapper.find('#home-course-title')
    expect(title.exists()).toBe(true)
    expect(title.text().trim().length).toBeGreaterThan(0)
    expect(wrapper.find('.course-empty-note').text().trim().length).toBeGreaterThan(0)
    const cta = wrapper.find('a.course-cta')
    expect(cta.exists()).toBe(true)
    expect(cta.text()).toContain('查看全部课程')
    expect(cta.attributes('href')).toBe('/student/courses')
    expect(wrapper.findAll('.course-dot').length).toBe(0)
    expect(wrapper.find('.course-count').exists()).toBe(false)
    expect(wrapper.find('.course-dots').exists()).toBe(false)
    expect(wrapper.find('.course-actions').exists()).toBe(false)
    for (const h of wrapper.findAll('h1,h2,h3,h4,h5,h6')) {
      expect(h.text().trim().length).toBeGreaterThan(0)
    }
    for (const btn of wrapper.findAll('button')) {
      const name = btn.text().trim() || btn.attributes('aria-label') || ''
      expect(name.length).toBeGreaterThan(0)
    }
    await cta.trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/student/courses')
    wrapper.unmount()
  })

  it('无 todayCourse 但 schedule 有数据时仍使用空态，不渲染轮播点', async () => {
    const { wrapper } = await mountCarousel({ todayCourse: null, schedule: [{ time: '08:30', title: '数学' }] })
    expect(wrapper.find('.course-feature').classes()).toContain('is-empty')
    expect(wrapper.find('#home-course-title').text()).toBe('今天还没有课程安排')
    expect(wrapper.findAll('.course-dot').length).toBe(0)
    expect(wrapper.find('.course-count').exists()).toBe(false)
    wrapper.unmount()
  })

  it('schedule 为空但有 todayCourse 时保持轮播：标题 / 封面 / 轮播点 / 计数 / CTA', async () => {
    const { wrapper, router } = await mountCarousel({ todayCourse: course, schedule: [] })
    expect(wrapper.find('article.course-feature').classes()).not.toContain('is-empty')
    expect(wrapper.find('#home-course-title').text()).toBe('有理数的乘法')
    expect(wrapper.find('.course-art .cover').exists()).toBe(true)
    expect(wrapper.findAll('.course-dot').length).toBe(1)
    expect(wrapper.find('.course-count').text()).toBe('今日课程 1/1')
    const cta = wrapper.find('button.course-cta')
    expect(cta.text()).toContain('继续学习')
    await cta.trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/student/classroom')
    wrapper.unmount()
  })

  it('有 todayCourse 与多节课表：可切换轮播点、更新标题 / 计数 / CTA', async () => {
    const { wrapper, router } = await mountCarousel({
      todayCourse: course,
      schedule: [
        { time: '08:30 – 09:15', title: '数学 · 有理数的乘法' },
        { time: '10:00 – 10:45', title: '英语 · Unit 5 词汇学习' },
        { time: '14:00 – 14:45', title: '语文 · 古诗鉴赏' },
        { time: '16:00 – 16:45', title: '科学 · 物质的变化' }
      ]
    })
    const dots = wrapper.findAll('.course-dot')
    expect(dots.length).toBe(3)
    expect(wrapper.find('.course-count').text()).toBe('今日课程 1/3')
    expect(wrapper.find('#home-course-title').text()).toBe('有理数的乘法')
    expect(dots[0].classes()).toContain('is-active')
    expect(dots[0].attributes('aria-pressed')).toBe('true')
    await dots[1].trigger('click')
    expect(wrapper.find('#home-course-title').text()).toBe('英语 · Unit 5 词汇学习')
    expect(wrapper.find('.course-count').text()).toBe('今日课程 2/3')
    expect(dots[1].classes()).toContain('is-active')
    expect(dots[1].attributes('aria-pressed')).toBe('true')
    expect(wrapper.find('button.course-cta').text()).toContain('开始学习')
    await wrapper.find('button.course-cta').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/student/classroom')
    wrapper.unmount()
  })
})

describe('学生 HomeView（D-03 / D-04）', () => {
  it('连续学习 0 显示「连续学习 0 天」，不写死 12', async () => {
    const { wrapper } = await mountStudent(studentHome({
      metrics: [{ label: '连续学习', value: '0', unit: '天', icon: 'calendar' }]
    }))
    const tag = wrapper.find('.streak-tag')
    expect(tag.exists()).toBe(true)
    expect(tag.text().replace(/\s+/g, ' ').trim()).toBe('连续学习 0 天')
    expect(tag.text()).not.toContain('12')
    wrapper.unmount()
  })

  it('字段缺失 / 尚未加载时隐藏徽章，绝不显示写死的 12', async () => {
    let mounted = await mountStudent(studentHome({
      metrics: [{ label: '本周任务', value: '3 / 5', icon: 'clipboard' }]
    }))
    expect(mounted.wrapper.find('.streak-tag').exists()).toBe(false)
    expect(mounted.wrapper.find('.page-head').text()).not.toContain('连续学习')
    mounted.wrapper.unmount()
    mounted = await mountStudent(null, { loading: true })
    expect(mounted.wrapper.find('.streak-tag').exists()).toBe(false)
    mounted.wrapper.unmount()
  })

  it('数值 / 字符串 / data.streak 兜底均可显示', async () => {
    let mounted = await mountStudent(studentHome({
      metrics: [{ label: '连续学习', value: 12, unit: '天', icon: 'calendar' }]
    }))
    expect(mounted.wrapper.find('.streak-tag').text().replace(/\s+/g, ' ').trim()).toBe('连续学习 12 天')
    mounted.wrapper.unmount()
    mounted = await mountStudent(studentHome({ metrics: [], streak: 5 }))
    expect(mounted.wrapper.find('.streak-tag').text().replace(/\s+/g, ' ').trim()).toBe('连续学习 5 天')
    mounted.wrapper.unmount()
  })

  it('空课表 / 空任务显示可读空态，不渲染空列表，保留查看全部与进度可访问性', async () => {
    const { wrapper } = await mountStudent(studentHome({ schedule: [], tasks: [] }))
    expect(wrapper.find('ol.plan-list').exists()).toBe(false)
    expect(wrapper.find('.plan-list').exists()).toBe(false)
    const planText = wrapper.find('.day-plan').text()
    expect(planText).toContain('今天没有课程安排')
    expect(planText).toContain('查看全部')
    expect(wrapper.find('.day-plan .panel-link').text()).toContain('查看全部')
    expect(wrapper.find('.task-list').exists()).toBe(false)
    const taskText = wrapper.find('.task-panel').text()
    expect(taskText).toContain('今天没有待办任务')
    expect(taskText).toContain('已完成 0 / 0')
    expect(wrapper.find('.task-track').attributes('aria-valuenow')).toBe('0')
    expect(wrapper.find('.course-feature').classes()).toContain('is-empty')
    expect(wrapper.find('.course-feature a.course-cta').text()).toContain('查看全部课程')
    wrapper.unmount()
  })

  it('有课表 / 任务时正常渲染列表与进度', async () => {
    const { wrapper } = await mountStudent(studentHome({
      metrics: [{ label: '连续学习', value: '3', unit: '天', icon: 'calendar' }],
      schedule: [
        { time: '08:30 – 09:15', title: '数学 · 有理数的乘法', tag: { text: '进行中', tone: 'ok' } },
        { time: '10:00 – 10:45', title: '英语 · Unit 5 词汇学习', tag: { text: '未开始', tone: 'outline' }, muted: true }
      ],
      tasks: [
        { id: 't1', label: '完成数学课后练习', done: true, tag: { text: '已完成', tone: 'ok' } },
        { id: 't2', label: '阅读《科学探索》章节', done: false, tag: { text: '待提交', tone: 'info' } }
      ]
    }))
    expect(wrapper.findAll('.plan-item').length).toBe(2)
    expect(wrapper.find('.task-list').exists()).toBe(true)
    expect(wrapper.findAll('.task-row').length).toBe(2)
    expect(wrapper.find('.task-summary-num').text()).toContain('已完成 1 / 2')
    expect(wrapper.find('.task-track').attributes('aria-valuenow')).toBe('50')
    await wrapper.find('.task-row:nth-child(2) input').trigger('change')
    expect(wrapper.find('.task-summary-num').text()).toContain('已完成 2 / 2')
    expect(wrapper.find('.task-track').attributes('aria-valuenow')).toBe('100')
    wrapper.unmount()
  })
})

describe('教师 HomeView（D-18）', () => {
  it('数据未加载（含骨架加载中）只显示日期', async () => {
    let mounted = await mountTeacher(null, { loading: false })
    expect(mounted.wrapper.find('.page-head .sub').text()).toBe(TODAY)
    expect(mounted.wrapper.find('.page-head .sub').text()).not.toContain('今天有')
    mounted.wrapper.unmount()
    mounted = await mountTeacher(null, { loading: true })
    expect(mounted.wrapper.find('.page-head .sub').text()).toBe(TODAY)
    mounted.wrapper.unmount()
  })

  it('0 节 / 0 份时欢迎语与空态卡片一致，明确显示 0', async () => {
    const { wrapper } = await mountTeacher(teacherHome({
      stats: [{ label: '待批改作业', value: '0', unit: '份', icon: 'clipboard' }],
      schedule: [],
      tasks: []
    }))
    const sub = wrapper.find('.page-head .sub').text()
    expect(sub).toBe(TODAY + ' · 今天有 0 节授课安排，0 份作业待批改')
    expect(wrapper.findAll('.tl-item').length).toBe(0)
    expect(wrapper.text()).toContain('今天没有授课安排')
    const stat = wrapper.findAll('.stat').find((s) => s.text().includes('待批改作业'))
    expect(stat).toBeTruthy()
    expect(stat!.text()).toContain('0')
    wrapper.unmount()
  })

  it('加载后欢迎语与课表条数、待批改作业数值一致（字符串数值）', async () => {
    const { wrapper } = await mountTeacher(teacherHome({
      stats: [
        { label: '授课班级', value: '3', unit: '个', icon: 'users' },
        { label: '待批改作业', value: '18', unit: '份', icon: 'clipboard' }
      ],
      schedule: [
        { time: '08:30 – 09:15', title: '七年级1班 · 数学', tag: { text: '进行中', tone: 'ok' } },
        { time: '10:00 – 10:45', title: '七年级2班 · 数学', tag: { text: '未开始', tone: 'outline' }, muted: true },
        { time: '14:00 – 14:45', title: '七年级3班 · 数学', tag: { text: '未开始', tone: 'outline' }, muted: true }
      ]
    }))
    expect(wrapper.find('.page-head .sub').text()).toBe(TODAY + ' · 今天有 3 节授课安排，18 份作业待批改')
    expect(wrapper.findAll('.tl-item').length).toBe(3)
    const stat = wrapper.findAll('.stat').find((s) => s.text().includes('待批改作业'))
    expect(stat!.text()).toContain('18')
    wrapper.unmount()
  })

  it('ui.state=empty 时课表按 0 节计，统计卡仍显示 18 份，欢迎语同源', async () => {
    const { wrapper } = await mountTeacher(teacherHome({
      stats: [{ label: '待批改作业', value: '18', unit: '份', icon: 'clipboard' }],
      schedule: [
        { time: '08:30 – 09:15', title: '七年级1班 · 数学' },
        { time: '10:00 – 10:45', title: '七年级2班 · 数学' },
        { time: '14:00 – 14:45', title: '七年级3班 · 数学' }
      ]
    }), { uiState: 'empty' })
    expect(wrapper.find('.page-head .sub').text()).toBe(TODAY + ' · 今天有 0 节授课安排，18 份作业待批改')
    expect(wrapper.findAll('.tl-item').length).toBe(0)
    expect(wrapper.text()).toContain('今天没有授课安排')
    const stat = wrapper.findAll('.stat').find((s) => s.text().includes('待批改作业'))
    expect(stat!.text()).toContain('18')
    wrapper.unmount()
  })
})
