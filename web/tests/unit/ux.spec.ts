import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mount, flushPromises, enableAutoUnmount } from '@vue/test-utils'
import { createPinia, setActivePinia, type Pinia } from 'pinia'
import { createRouter, createMemoryHistory, type Router } from 'vue-router'
import fs from 'node:fs'
import crypto from 'node:crypto'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

// 组件测试用可配置桩：useAsync 返回当前用例数据；apiPost 只替换写请求，其余 client 行为保持真实。
const harness = vi.hoisted(function () {
  return {
    asyncData: null as any,
    asyncLoading: false,
    asyncError: '',
    reload: vi.fn(),
    apiPost: vi.fn()
  }
})

vi.mock('@/composables/useAsync', async function () {
  const { ref } = await import('vue')
  return {
    useAsync: function () {
      return {
        data: ref(harness.asyncData),
        loading: ref(harness.asyncLoading),
        error: ref(harness.asyncError),
        traceId: ref(''),
        reload: harness.reload,
        ui: {}
      }
    }
  }
})

vi.mock('@/api/client', async function (importOriginal) {
  const actual = await importOriginal<Record<string, any>>()
  return { ...actual, apiPost: harness.apiPost }
})

vi.mock('@/views/teacher/useTeacherAi', async function () {
  const { computed } = await import('vue')
  return {
    useTeacherAi: function () {
      return {
        statusTitle: computed(function () { return '' }),
        statusUnavailable: computed(function () { return false })
      }
    }
  }
})

import BarChart from '@/components/charts/BarChart.vue'
import LineChart from '@/components/charts/LineChart.vue'
import DashboardView from '@/views/admin/DashboardView.vue'
import NotFoundView from '@/views/common/NotFoundView.vue'
import TeacherProfileView from '@/views/teacher/ProfileView.vue'
import StudentProfileView from '@/views/student/ProfileView.vue'
import { useSession } from '@/stores/session'

enableAutoUnmount(afterEach)

let pinia: Pinia
let session: ReturnType<typeof useSession>

beforeEach(function () {
  harness.asyncData = null
  harness.asyncLoading = false
  harness.asyncError = ''
  harness.reload.mockReset()
  harness.apiPost.mockReset()
  pinia = createPinia()
  setActivePinia(pinia)
  session = useSession()
})

function makeRouter(): Router {
  const Blank = { template: '<div class="route-blank" />' }
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: Blank },
      { path: '/login', component: Blank },
      { path: '/admin/dashboard', component: Blank },
      { path: '/admin/courses', component: Blank },
      { path: '/admin/review', component: Blank },
      { path: '/admin/finance', component: Blank },
      { path: '/teacher/home', component: Blank },
      { path: '/student/home', component: Blank },
      { path: '/parent/home', component: Blank },
      { path: '/:pathMatch(.*)*', component: Blank }
    ]
  })
}

async function mountWithRoute(component: any, target: string) {
  const router = makeRouter()
  await router.push(target)
  await router.isReady()
  const wrapper = mount(component, { global: { plugins: [pinia, router] } })
  return { wrapper, router }
}

/* ---------- D-10 图表空态 ---------- */
describe('D-10 图表空态与安全渲染', function () {
  it('BarChart：items 为空数组时显示可访问的“暂无数据”，不渲染空图/NaN', function () {
    const wrapper = mount(BarChart, { props: { items: [] } })
    const status = wrapper.find('[role="status"]')
    expect(status.exists()).toBe(true)
    expect(status.text()).toContain('暂无数据')
    expect(wrapper.find('.bars').exists()).toBe(false)
    expect(wrapper.find('.bar-labels').exists()).toBe(false)
    expect(wrapper.html()).not.toContain('NaN')
  })

  it('BarChart：非空时保持原有 .bar / .bar-labels 结构与比例', function () {
    const wrapper = mount(BarChart, {
      props: {
        items: [
          { label: '七年级', value: 10, text: '10 人' },
          { label: '八年级', value: 20, text: '20 人', peak: true }
        ]
      }
    })
    expect(wrapper.findAll('.bar').length).toBe(2)
    expect(wrapper.find('.bar.is-peak').exists()).toBe(true)
    expect(wrapper.findAll('.bar-labels span').map(function (s) { return s.text() })).toEqual(['七年级', '八年级'])
    expect(wrapper.find('[role="status"]').exists()).toBe(false)
    const bars = wrapper.findAll('.bar i')
    expect(bars[0].attributes('style')).toContain('--v: 50')
    expect(bars[1].attributes('style')).toContain('--v: 100')
    expect(wrapper.html()).not.toContain('NaN')
  })

  it('LineChart：points 为空数组时显示可访问的“暂无数据”，不渲染空 svg/NaN', function () {
    const wrapper = mount(LineChart, { props: { points: [] } })
    const status = wrapper.find('[role="status"]')
    expect(status.exists()).toBe(true)
    expect(status.text()).toContain('暂无数据')
    expect(wrapper.find('svg').exists()).toBe(false)
    expect(wrapper.find('.lc-labels').exists()).toBe(false)
    expect(wrapper.html()).not.toContain('NaN')
  })

  it('LineChart：非空时正常渲染 svg、数据点与横轴标签', function () {
    const wrapper = mount(LineChart, {
      props: {
        points: [
          { label: '周一', value: 12, text: '12' },
          { label: '周二', value: 18, text: '18' }
        ]
      }
    })
    expect(wrapper.find('svg.lc-svg').exists()).toBe(true)
    expect(wrapper.findAll('.lc-dot').length).toBe(2)
    expect(wrapper.findAll('.lc-labels span').map(function (s) { return s.text() })).toEqual(['周一', '周二'])
    expect(wrapper.find('[role="status"]').exists()).toBe(false)
    expect(wrapper.html()).not.toContain('NaN')
  })
})

/* ---------- D-10 管理端大盘 ---------- */
describe('D-10 管理端 DashboardView 空态与待办过滤', function () {
  function emptyTodoData() {
    return {
      stats: [
        { label: '活跃学生', value: '1,280', unit: '人', icon: 'users', trend: 'up', trendText: '较上周 +4%' }
      ],
      // 故意不提供 trend / completion，验证模板默认空数组兜底
      todos: [
        { title: '待审核课程', count: 0, tone: 'warn', icon: 'book-open', action: '去处理', route: '/admin/courses' },
        { title: '待处理反馈', count: '0 条', tone: 'info', icon: 'message', action: '去处理', route: '/admin/review' },
        { title: '提现审批', count: '—', tone: 'bad', icon: 'wallet', action: '去处理', route: '/admin/finance' },
        { title: '异常负数', count: -2, tone: 'info', icon: 'message', action: '去处理', route: '/admin/review' }
      ]
    }
  }

  it('趋势/完课率缺失时显示两个“暂无数据”；待办全为 0/无效时不渲染空 Alert/操作按钮/“立即处理”', async function () {
    harness.asyncData = emptyTodoData()
    const { wrapper } = await mountWithRoute(DashboardView, '/admin/dashboard')
    await flushPromises()
    const statusTexts = wrapper.findAll('[role="status"]').map(function (n) { return n.text() })
    expect(statusTexts.filter(function (t) { return t.indexOf('暂无数据') >= 0 }).length).toBe(2)
    expect(wrapper.find('.todo-empty').exists()).toBe(true)
    expect(wrapper.find('.todo-empty').text()).toContain('暂无待处理事项')
    expect(wrapper.findAll('.alert').length).toBe(0)
    expect(wrapper.findAll('.dashboard-card .alert .ops button').length).toBe(0)
    expect(wrapper.text()).not.toContain('立即处理')
    expect(wrapper.text()).not.toContain('去处理')
    expect(wrapper.text()).not.toContain('共 0 项')
    expect(wrapper.text()).not.toContain('建议优先完成')
    expect(wrapper.html()).not.toContain('NaN')
    // 导出报表仍可用，但待办区没有任何可点操作按钮
    expect(wrapper.text()).toContain('导出报表')
  })

  it('有正数待办时只渲染正数项，pendingCount 求和正确，“立即处理”指向首个正数项', async function () {
    harness.asyncData = {
      stats: [
        { label: '活跃学生', value: '1,280', unit: '人', icon: 'users', trend: 'up', trendText: '较上周 +4%' }
      ],
      trend: [
        { label: '周一', value: 12, text: '12' },
        { label: '周二', value: 18, text: '18' }
      ],
      completion: [
        { label: '七年级', value: 1, text: '90%' },
        { label: '八年级', value: 2, text: '80%' }
      ],
      todos: [
        { title: '待审核课程', count: '3 门', tone: 'warn', icon: 'book-open', action: '去处理', route: '/admin/courses' },
        { title: '待处理反馈', count: 0, tone: 'info', icon: 'message', action: '去处理', route: '/admin/review' },
        { title: '提现审批', count: '2 笔', tone: 'bad', icon: 'wallet', action: '去处理', route: '/admin/finance' },
        { title: '无效计数', count: '—', tone: 'info', icon: 'message', action: '去处理', route: '/admin/review' },
        { title: '负数计数', count: -1, tone: 'info', icon: 'message', action: '去处理', route: '/admin/review' }
      ]
    }
    const { wrapper, router } = await mountWithRoute(DashboardView, '/admin/dashboard')
    await flushPromises()
    expect(wrapper.findAll('.dashboard-card .alert').length).toBe(2)
    expect(wrapper.text()).toContain('待审核课程')
    expect(wrapper.text()).toContain('提现审批')
    expect(wrapper.text()).not.toContain('待处理反馈')
    expect(wrapper.text()).not.toContain('无效计数')
    expect(wrapper.text()).not.toContain('负数计数')
    expect(wrapper.text()).toContain('共 5 项待处理')
    expect(wrapper.text()).not.toContain('暂无待处理事项')
    expect(wrapper.findAll('.bar').length).toBe(2)
    expect(wrapper.findAll('.lc-dot').length).toBe(2)
    const todoButtons = wrapper.findAll('.dashboard-card .alert .ops button')
    expect(todoButtons.length).toBe(2)
    expect(todoButtons[0].attributes('disabled')).toBeUndefined()
    const immediate = wrapper.findAll('button').filter(function (b) { return b.text().indexOf('立即处理') >= 0 })
    expect(immediate.length).toBe(1)
    expect(immediate[0].attributes('disabled')).toBeUndefined()
    await immediate[0].trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/admin/courses')
  })

  it('首个正数待办没有 route 时“立即处理”禁用', async function () {
    harness.asyncData = {
      stats: [],
      trend: [],
      completion: [],
      todos: [
        { title: '待审核课程', count: '2 门', tone: 'warn', icon: 'book-open', action: '去处理', route: '' }
      ]
    }
    const { wrapper } = await mountWithRoute(DashboardView, '/admin/dashboard')
    await flushPromises()
    const immediate = wrapper.findAll('button').filter(function (b) { return b.text().indexOf('立即处理') >= 0 })
    expect(immediate.length).toBe(1)
    expect(immediate[0].attributes('disabled')).toBeDefined()
    expect(wrapper.text()).toContain('共 2 项待处理')
  })
})

/* ---------- D-23 独立 404 页 ---------- */
describe('D-23 NotFoundView 独立 404 页', function () {
  it('未登录：显示 h1 与“返回官网首页”（/）及次要“去登录”，不改变登录态', async function () {
    const { wrapper } = await mountWithRoute(NotFoundView, '/definitely-missing')
    expect(wrapper.find('h1').text()).toContain('没有找到这个页面')
    expect(wrapper.text()).toContain('链接可能写错')
    expect(wrapper.text()).toContain('页面已经被移除')
    const links = wrapper.findAll('a').map(function (a) { return { text: a.text(), href: a.attributes('href') } })
    expect(links.some(function (l) { return l.text.indexOf('返回官网首页') >= 0 && l.href === '/' })).toBe(true)
    expect(links.some(function (l) { return l.text.indexOf('去登录') >= 0 && l.href === '/login' })).toBe(true)
    expect(wrapper.text()).not.toContain('返回工作台')
    expect(wrapper.find('main').exists()).toBe(true)
    expect(wrapper.find('section').attributes('aria-labelledby')).toBe('nf-title')
    expect(wrapper.find('#nf-title').exists()).toBe(true)
    expect(wrapper.find('[aria-describedby="nf-desc"]').exists()).toBe(true)
    expect(wrapper.find('.nf-code').attributes('aria-hidden')).toBe('true')
    expect(wrapper.find('img').attributes('alt')).toBe('马铃薯教育')
    expect(session.authedRole).toBe('')
    expect(harness.apiPost).not.toHaveBeenCalled()
  })

  it('已登录教师：显示“返回工作台”到 /teacher/home，且登录态保持 teacher', async function () {
    session.signIn('teacher')
    expect(session.authedRole).toBe('teacher')
    const { wrapper } = await mountWithRoute(NotFoundView, '/not-exist')
    expect(wrapper.find('h1').text()).toContain('没有找到这个页面')
    const links = wrapper.findAll('a').map(function (a) { return { text: a.text(), href: a.attributes('href') } })
    expect(links.some(function (l) { return l.text.indexOf('返回工作台') >= 0 && l.href === '/teacher/home' })).toBe(true)
    expect(wrapper.text()).not.toContain('返回官网首页')
    expect(wrapper.text()).not.toContain('去登录')
    expect(wrapper.text()).toContain('教师端')
    expect(session.authedRole).toBe('teacher')
    expect(sessionStorage.getItem('mpe-authed-role')).toBe('teacher')
    expect(harness.apiPost).not.toHaveBeenCalled()
  })
})

/* ---------- D-20 教师/学生保存后显示名同步 ---------- */
function teacherProfileFixture() {
  return {
    name: '王老师',
    realName: '王勇',
    avatar: '王',
    tags: ['高级数学教师', '七年级2班班主任', '教龄 10 年'],
    subject: '数学',
    phone: '138****6688',
    email: 'wangy@mpe.demo',
    liveRemind: true,
    liveRemindDesc: '直播开始前 10 分钟推送通知',
    classes: [{ label: '本学期任教', value: '七年级2班（班主任）· 七年级1班' }],
    honors: [{ label: '荣誉 1', value: '区级优秀教师（2025）' }],
    account: [{ label: '绑定手机', value: '138****6688' }],
    metrics: [{ label: '累计授课', value: '86', unit: '节', icon: 'presentation' }],
    assistant: '今天也要继续加油哦，老师！'
  }
}

function studentProfileFixture() {
  return {
    tabs: [
      { key: 'basic', label: '基本信息' },
      { key: 'fav', label: '我的收藏' },
      { key: 'pref', label: '学习偏好' },
      { key: 'security', label: '账号与安全' }
    ],
    basic: { name: '马小薯', klass: '七年级 2 班', parent: '马妈妈', studentNo: '20260702' },
    editable: { name: '马小薯', klass: '七年级 2 班' },
    classes: ['七年级 1 班', '七年级 2 班'],
    prefs: { eyeCare: true, notify: true, remindTime: '19:30', difficulty: '中等' },
    security: { phone: '138****1234' },
    achievements: [
      { name: '学习萌新', unlocked: true },
      { name: '学习领航', unlocked: false }
    ],
    goal: { value: 72, label: '本周目标完成度', target: '每天 30 分钟' },
    goalSettings: { minutes: 30, weekMinutes: 150 },
    unbound: false
  }
}

describe('D-20 教师/学生个人资料保存后同步显示名', function () {
  it('教师端：保存成功后 session.user.name 立即更新为保存的姓名', async function () {
    session.signIn('teacher')
    harness.asyncData = teacherProfileFixture()
    harness.apiPost.mockResolvedValue({ data: { realName: '李老师', subject: '数学' }, traceId: 'test' })
    const { wrapper } = await mountWithRoute(TeacherProfileView, '/teacher/profile')
    await flushPromises()
    const input = wrapper.find('#pf-name')
    expect(input.exists()).toBe(true)
    await input.setValue('李老师')
    const saveBtn = wrapper.findAll('button').filter(function (b) { return b.text().trim() === '保存' })
    expect(saveBtn.length).toBe(1)
    await saveBtn[0].trigger('click')
    await flushPromises()
    expect(harness.apiPost).toHaveBeenCalledTimes(1)
    const [url, body] = harness.apiPost.mock.calls[0]
    expect(url).toBe('/v1/bff/teacher/profile/save')
    expect(body).toMatchObject({ name: '李老师', subject: '数学' })
    expect(session.user.name).toBe('李老师')
    // 资料卡主标题与右上角同步为同一个保存后的姓名，不再保留旧显示名
    expect(wrapper.find('.card-tint h2').text()).toBe('李老师')
  })

  it('教师端：保存失败时不改动 session.user.name', async function () {
    session.signIn('teacher')
    const before = session.user.name
    harness.asyncData = teacherProfileFixture()
    harness.apiPost.mockRejectedValue({ userMessage: '保存失败，请稍后再试。' })
    const { wrapper } = await mountWithRoute(TeacherProfileView, '/teacher/profile')
    await flushPromises()
    await wrapper.find('#pf-name').setValue('李老师')
    const saveBtn = wrapper.findAll('button').filter(function (b) { return b.text().trim() === '保存' })
    await saveBtn[0].trigger('click')
    await flushPromises()
    expect(session.user.name).toBe(before)
  })

  it('学生端：保存基本信息姓名成功后 session.user.name 立即更新', async function () {
    session.signIn('student')
    harness.asyncData = studentProfileFixture()
    const updated = studentProfileFixture()
    updated.basic.name = '马小薯二号'
    updated.editable.name = '马小薯二号'
    harness.apiPost.mockResolvedValue({ data: { ok: true, profile: updated }, traceId: 'test' })
    const { wrapper } = await mountWithRoute(StudentProfileView, '/student/profile')
    await flushPromises()
    const input = wrapper.find('#pf-name')
    expect(input.exists()).toBe(true)
    await input.setValue('马小薯二号')
    const saveBtn = wrapper.findAll('button').filter(function (b) { return b.text().trim() === '保存修改' })
    expect(saveBtn.length).toBe(1)
    await saveBtn[0].trigger('click')
    await flushPromises()
    expect(harness.apiPost).toHaveBeenCalledTimes(1)
    const [url, body] = harness.apiPost.mock.calls[0]
    expect(url).toBe('/v1/bff/student/profile')
    expect(body).toMatchObject({ name: '马小薯二号' })
    expect(session.user.name).toBe('马小薯二号')
  })

  it('学生端：保存失败时不改动 session.user.name', async function () {
    session.signIn('student')
    const before = session.user.name
    harness.asyncData = studentProfileFixture()
    harness.apiPost.mockRejectedValue({ userMessage: '修改没能保存，请稍后重试。' })
    const { wrapper } = await mountWithRoute(StudentProfileView, '/student/profile')
    await flushPromises()
    await wrapper.find('#pf-name').setValue('马小薯二号')
    const saveBtn = wrapper.findAll('button').filter(function (b) { return b.text().trim() === '保存修改' })
    await saveBtn[0].trigger('click')
    await flushPromises()
    expect(session.user.name).toBe(before)
  })
})

/* ---------- D-09 favicon 静态资源 ---------- */
describe('D-09 favicon 静态资源与 index.html', function () {
  const webRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')

  it('public/favicon.svg 与 favicon.ico 存在、非空且格式有效', function () {
    const svgPath = path.join(webRoot, 'public', 'favicon.svg')
    const icoPath = path.join(webRoot, 'public', 'favicon.ico')
    expect(fs.existsSync(svgPath)).toBe(true)
    expect(fs.existsSync(icoPath)).toBe(true)
    const svg = fs.readFileSync(svgPath, 'utf8')
    expect(svg.length).toBeGreaterThan(0)
    expect(svg).toContain('<svg')
    expect(svg).toContain('viewBox="0 0 64 64"')
    // 不引用外部 URL（xmlns 除外），也不含演示凭据
    expect(svg.replace('http://www.w3.org/2000/svg', '')).not.toMatch(/https?:\/\//)
    expect(svg).not.toMatch(/STU12345|TEA12345|PAR12345|admin12345|12345678/)
    const ico = fs.readFileSync(icoPath)
    expect(ico.length).toBeGreaterThan(0)
    // ICO 头魔数 00 00 01 00 + 至少 1 个图标条目
    expect(Array.from(ico.subarray(0, 4))).toEqual([0, 0, 1, 0])
    expect(ico.readUInt16LE(4)).toBeGreaterThan(0)
  })

  it('index.html 使用随包 favicon.ico 作为 rel="icon"，不再内联旧 SVG', function () {
    const html = fs.readFileSync(path.join(webRoot, 'index.html'), 'utf8')
    expect(html).toMatch(/<link[^>]*rel="icon"[^>]*type="image\/x-icon"[^>]*href="\/favicon\.ico"/)
    expect(html).not.toMatch(/rel="icon"[^>]*data:image\/svg\+xml/)
    expect(html).not.toMatch(/href="https?:\/\//)
  })

  it('随包 favicon.ico 与安装器使用同一份用户提供的品牌 ICO', function () {
    const ico = fs.readFileSync(path.join(webRoot, 'public', 'favicon.ico'))
    const installerIcon = path.resolve(webRoot, '..', 'installer', 'assets', 'edupotato.ico')
    expect(fs.existsSync(installerIcon)).toBe(true)
    expect(fs.readFileSync(installerIcon).equals(ico)).toBe(true)
    // SHA256 锁定已修复的品牌图标，避免后续构建误用旧默认图标或含重复 256 帧的旧文件。
    expect(crypto.createHash('sha256').update(ico).digest('hex')).toBe('2e539f67cbaf552a39dfd6c3e36565bfd811f8f593b73062f22eaa1e2ef56701')
    const count = ico.readUInt16LE(4)
    const sizes = Array.from({ length: count }, function (_, i) {
      const o = 6 + i * 16
      return (ico[o] || 256) + 'x' + (ico[o + 1] || 256)
    }).sort()
    expect(sizes).toEqual(['16x16', '24x24', '256x256', '32x32', '64x64'])
  })
})
