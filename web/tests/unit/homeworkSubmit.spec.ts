import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mount, flushPromises, enableAutoUnmount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createRouter, createMemoryHistory, type Router } from 'vue-router'

// 组件测试桩：useAsync 返回共享 ref（reload 可直接替换数据），apiPost 只替换写请求，其余 client 保持真实。
const harness = vi.hoisted(function () {
  return {
    data: null as any,
    loading: null as any,
    error: null as any,
    reload: null as any,
    apiPost: null as any,
    paths: [] as string[]
  }
})

vi.mock('@/composables/useAsync', async function () {
  const vue = await import('vue')
  harness.data = vue.ref(null)
  harness.loading = vue.ref(false)
  harness.error = vue.ref('')
  harness.reload = vi.fn()
  return {
    useAsync: function (path: string) {
      harness.paths.push(path)
      return {
        data: harness.data,
        loading: harness.loading,
        error: harness.error,
        traceId: vue.ref(''),
        reload: harness.reload,
        ui: {}
      }
    }
  }
})

vi.mock('@/api/client', async function (importOriginal) {
  const actual = await importOriginal<Record<string, any>>()
  return {
    ...actual,
    apiPost: function (...args: any[]) { return harness.apiPost(...args) }
  }
})

import { ApiException } from '@/api/client'
import { useUi } from '@/stores/ui'
import HomeworkSubmitView from '@/views/student/HomeworkSubmitView.vue'
import HomeworkView from '@/views/student/HomeworkView.vue'

enableAutoUnmount(afterEach)

const FORBIDDEN = /即将支持|暂未开放|待接入|暂未接|尚未开放|敬请期待|准备中|开发中|待实现|暂不支持|待开发|即将上线|暂未支持|正在准备|下个版本开放|演示模式|仅演示|用于展示.*交互/

function q(id: string, no: number, type = '计算题', stem = '题干 ' + id, score = 5) {
  return { id: id, questionId: id, no: no, order: no, type: type, stem: stem, score: score }
}
const HOMEWORK_QS = [
  q('h1-q1', 1, '计算题', '计算：(−3) × 4 × (−2) = ?', 5),
  q('h1-q2', 2, '解答题', '用乘法分配律计算：(−7) × (1/7 − 1/2)。', 15)
]

function todoItem(over: Record<string, any> = {}) {
  return {
    id: 'h1', title: '有理数的乘法课后练习', subject: '数学', subjectKey: 'math',
    // 使用相对未来的截止文案，避免测试夹具在真实日期跨过 12-23 后被计时器判为已截止。
    publish: '12-22 10:00', deadline: '明天 23:59', countdown: 3600, urgent: true,
    questions: HOMEWORK_QS,
    ...over
  }
}

function baseData(over: Record<string, any> = {}) {
  return {
    submissionAvailable: true,
    message: '请逐题填写答案，提交后在教师批改前可撤回重交。',
    stats: [
      { label: '待完成', value: '1', unit: '份', icon: 'clipboard' },
      { label: '已提交', value: '0', unit: '份', icon: 'send' },
      { label: '已批改', value: '0', unit: '份', icon: 'check-circle' },
      { label: '即将截止', value: '1', unit: '份', icon: 'clock' }
    ],
    subjects: [{ key: 'all', label: '全部科目' }, { key: 'math', label: '数学' }],
    sorts: [{ key: 'newest', label: '最近发布' }, { key: 'deadline', label: '截止时间' }],
    todo: [todoItem()],
    submitted: [],
    graded: [],
    exam: { tags: [], title: '在线考试尚未接入', start: '—', duration: 0, total: 0 },
    submitFlow: { supported: true, scope: { maxAnswers: 200, maxTextLength: 10000, modes: ['逐题在线作答'] }, result: null },
    receipts: {},
    results: {},
    ...over
  }
}

function receiptFixture(over: Record<string, any> = {}) {
  return {
    no: 'SUB-123456',
    at: '2026-12-23 19:30',
    pages: { picked: 2, total: 2 },
    pageUnit: '题',
    mode: '逐题在线作答',
    expect: '等待老师批改',
    studentNote: '第一次提交，请老师查看。',
    files: [{ name: 'old-upload-page-1.png', size: 2048 }, { name: 'legacy-file.pdf', size: 1024 }],
    teacherNote: '旧版老师备注不应展示',
    answers: [
      { questionId: 'h1-q1', order: 1, type: '计算题', stem: '计算：(−3) × 4 × (−2) = ?', maxScore: 5, answerText: '24', score: null, correct: null, teacherComment: '' },
      { questionId: 'h1-q2', order: 2, type: '解答题', stem: '用乘法分配律计算：(−7) × (1/7 − 1/2)。', maxScore: 15, answerText: '', score: null, correct: null, teacherComment: '' }
    ],
    graded: false,
    withdrawable: true,
    ...over
  }
}

function afterSubmitData(over: Record<string, any> = {}) {
  return baseData({
    todo: [],
    submitted: [todoItem({ sub: '提交于 2026-12-23 19:30 · 等待批改', tag: { text: '待批改', tone: 'info' } })],
    receipts: { h1: receiptFixture() },
    ...over
  })
}

function gradedData(over: Record<string, any> = {}) {
  return baseData({
    todo: [],
    submitted: [],
    graded: [{
      id: 'g1', title: '一元一次方程应用专项', subject: '数学', subjectKey: 'math',
      publish: '12-14 10:00', deadline: '12-17 23:59', countdown: 0, urgent: false,
      questions: [q('g1-q1', 1), q('g1-q2', 2)],
      sub: '得分 92 / 100', tag: { text: '已批改', tone: 'ok' }
    }],
    results: {
      g1: {
        score: 92, full: 100, rank: '第 1 名', gradedAt: '2099-01-01 00:00',
        answers: [
          { questionId: 'g1-q1', order: 1, type: '计算题', stem: '解方程：2x + 9 = 25。', maxScore: 20, answerText: 'x = 8', score: 20, correct: true, teacherComment: '步骤完整。' },
          { questionId: 'g1-q2', order: 2, type: '应用题', stem: '相遇问题', maxScore: 80, answerText: 'x = 3', score: 72, correct: false, teacherComment: '最后一步计算有误。' }
        ],
        wrong: [{ questionId: 'g1-q2', no: '第 2 题', point: '应用题', question: '相遇问题', yourAnswer: 'x = 3', advice: '注意最后一步计算。' }]
      }
    },
    receipts: { g1: receiptFixture({ graded: true, withdrawable: false, expect: '已完成批改' }) },
    ...over
  })
}

const Blank = { template: '<div />' }

function makeRouter(): Router {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/student/homework', component: Blank },
      { path: '/student/homework/submit', component: Blank },
      { path: '/student/practice', component: Blank },
      { path: '/:pathMatch(.*)*', component: Blank }
    ]
  })
}

async function mountSubmit(query: Record<string, string> = {}, data?: any) {
  if (data !== undefined) harness.data.value = data
  const router = makeRouter()
  await router.push({ path: '/student/homework/submit', query: query })
  await router.isReady()
  const pinia = createPinia()
  setActivePinia(pinia)
  // attachTo 让 focus/activeElement 在 happy-dom 中真实生效（校验焦点的断言需要挂到 document.body）。
  const wrapper = mount(HomeworkSubmitView, { attachTo: document.body, global: { plugins: [pinia, router] } })
  await flushPromises()
  return { wrapper, router, ui: useUi() }
}

async function mountList(data?: any) {
  if (data !== undefined) harness.data.value = data
  const router = makeRouter()
  await router.push('/student/homework')
  await router.isReady()
  const pinia = createPinia()
  setActivePinia(pinia)
  const wrapper = mount(HomeworkView, { attachTo: document.body, global: { plugins: [pinia, router] } })
  await flushPromises()
  return { wrapper, router }
}

beforeEach(function () {
  harness.paths.length = 0
  harness.data.value = null
  harness.loading.value = false
  harness.error.value = ''
  harness.reload = vi.fn(async function () { /* 默认 reload 不替换数据 */ })
  harness.apiPost = vi.fn(async function () {
    return { code: 'MPE-00-000', message: 'ok', traceId: 't', data: {} }
  })
})

describe('R2 学生作业逐题提交（HomeworkSubmitView）', function () {
  it('逐题渲染题目/题号/题型/分值/题面、作答说明与输入框，不含旧上传 UI 与旧告警', async function () {
    const { wrapper } = await mountSubmit({}, baseData())
    expect(wrapper.find('h1').text()).toContain('作业提交')
    expect(wrapper.text()).toContain('有理数的乘法课后练习')
    expect(wrapper.text()).toContain('仅支持逐题文字作答，文件/图片上传尚未接入')
    expect(wrapper.text()).toContain('第 1 题')
    expect(wrapper.text()).toContain('计算题')
    expect(wrapper.text()).toContain('5 分')
    expect(wrapper.text()).toContain('计算：(−3) × 4 × (−2) = ?')
    expect(wrapper.text()).toContain('第 2 题')
    expect(wrapper.text()).toContain('解答题')
    expect(wrapper.text()).toContain('15 分')
    expect(wrapper.text()).toContain('用乘法分配律计算：(−7) × (1/7 − 1/2)。')
    expect(wrapper.text()).not.toContain('参考答案')
    expect(wrapper.findAll('.hw-question').length).toBe(2)
    const inputs = wrapper.findAll('textarea.hw-answer-input')
    expect(inputs.length).toBe(2)
    expect(inputs[0].attributes('id')).toBe('hw-answer-h1-q1')
    expect(inputs[1].attributes('id')).toBe('hw-answer-h1-q2')
    expect(inputs[0].attributes('maxlength')).toBe('10000')
    expect(inputs[0].attributes('aria-describedby')).toBe('hw-answer-h1-q1-hint')
    expect(wrapper.find('label[for="hw-answer-h1-q1"]').exists()).toBe(true)
    expect(wrapper.find('label[for="hw-answer-h1-q2"]').exists()).toBe(true)
    expect(wrapper.find('#hw-content-text').exists()).toBe(true)
    expect(wrapper.find('#hw-content-text').attributes('maxlength')).toBe('10000')
    expect(wrapper.find('#hw-submit-btn').exists()).toBe(true)
    expect(wrapper.find('#hw-submit-btn').attributes('type')).toBe('button')
    // 旧上传式 UI 与旧告警完全移除
    expect(wrapper.find('input[type="file"]').exists()).toBe(false)
    expect(wrapper.find('#wf-mode').exists()).toBe(false)
    expect(wrapper.find('select').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('文件上传与网页提交尚未接入')
    expect(wrapper.text()).not.toContain('拍照')
    expect(wrapper.text()).not.toContain('上传文件')
    expect(wrapper.text()).not.toContain('确认范围')
    expect(wrapper.text()).not.toContain('提交方式')
    expect(wrapper.text()).not.toContain('页数')
    expect(harness.paths).toContain('/v1/bff/student/homework')
    expect(FORBIDDEN.test(wrapper.text())).toBe(false)
  })

  it('全空提交被拦截：校验错误用 AlertBar 展示、不发请求、不 reload', async function () {
    const { wrapper } = await mountSubmit({}, baseData())
    await wrapper.find('#hw-submit-btn').trigger('click')
    await flushPromises()
    expect(harness.apiPost).not.toHaveBeenCalled()
    expect(harness.reload).not.toHaveBeenCalled()
    const alert = wrapper.find('.alert-bad')
    expect(alert.exists()).toBe(true)
    expect(alert.text()).toContain('请至少填写一题的答案或提交说明。')
    expect(alert.attributes('role')).toBe('alert')
    expect(wrapper.find('[data-testid="hw-receipt"]').exists()).toBe(false)
  })

  it('部分作答提交：payload 含全部题（空白也带条目）与 contentText、走 BFF 路径；成功 reload 后显示刷新回执，不显示 files/teacherNote', async function () {
    harness.reload.mockImplementation(async function () { harness.data.value = afterSubmitData() })
    const { wrapper } = await mountSubmit({}, baseData())
    await wrapper.find('#hw-answer-h1-q1').setValue('24')
    await wrapper.find('#hw-content-text').setValue('请老师查看步骤')
    await wrapper.find('#hw-submit-btn').trigger('click')
    await flushPromises()
    expect(harness.apiPost).toHaveBeenCalledTimes(1)
    const call = harness.apiPost.mock.calls[0]
    expect(call[0]).toBe('/v1/bff/student/homework/submit')
    expect(call[1]).toEqual({
      homeworkId: 'h1',
      contentText: '请老师查看步骤',
      answers: [
        { questionId: 'h1-q1', answerText: '24' },
        { questionId: 'h1-q2', answerText: '' }
      ]
    })
    expect(Object.keys(call[1]).sort()).toEqual(['answers', 'contentText', 'homeworkId'])
    expect(typeof call[2]).toBe('string')
    expect(call[2].length).toBeGreaterThan(10)
    expect(harness.reload).toHaveBeenCalledTimes(1)
    const receipt = wrapper.find('[data-testid="hw-receipt"]')
    expect(receipt.exists()).toBe(true)
    const text = receipt.text()
    expect(text).toContain('提交回执')
    expect(text).toContain('SUB-123456')
    expect(text).toContain('2026-12-23 19:30')
    expect(text).toContain('2 / 2 题')
    expect(text).toContain('逐题在线作答')
    expect(text).toContain('等待老师批改')
    expect(text).toContain('第一次提交，请老师查看。')
    expect(text).toContain('计算：(−3) × 4 × (−2) = ?')
    expect(text).toContain('24')
    expect(text).toContain('未作答')
    expect(receipt.findAll('.hw-receipt-answer').length).toBe(2)
    // 旧 files / teacherNote 字段即使存在也不展示
    expect(wrapper.html()).not.toContain('old-upload-page-1.png')
    expect(wrapper.html()).not.toContain('legacy-file.pdf')
    expect(wrapper.html()).not.toContain('旧版老师备注不应展示')
    expect(wrapper.find('[data-testid="hw-answer"]').exists()).toBe(false)
    expect(wrapper.find('#hw-submit-btn').exists()).toBe(false)
    expect(wrapper.find('.hw-answer-input').exists()).toBe(false)
  })

  it('幂等键：同 payload 失败重试复用同一 key，修改答案后换新 key，错误优先展示接口中文 message', async function () {
    const { wrapper } = await mountSubmit({}, baseData())
    harness.apiPost.mockRejectedValueOnce(new ApiException('MPE-03-409', '这份作业已经提交过了，可在回执页撤回重交。', 'tr-1'))
    await wrapper.find('#hw-answer-h1-q1').setValue('24')
    await wrapper.find('#hw-submit-btn').trigger('click')
    await flushPromises()
    expect(harness.apiPost).toHaveBeenCalledTimes(1)
    const key1 = harness.apiPost.mock.calls[0][2]
    expect(typeof key1).toBe('string')
    expect(wrapper.find('.alert-bad').text()).toContain('这份作业已经提交过了，可在回执页撤回重交。')
    expect(harness.reload).not.toHaveBeenCalled()
    expect((wrapper.find('#hw-answer-h1-q1').element as HTMLTextAreaElement).value).toBe('24')
    expect((wrapper.find('#hw-submit-btn').element as HTMLButtonElement).disabled).toBe(false)

    // 不改内容重试：复用同一个 key
    harness.apiPost.mockRejectedValueOnce(new ApiException('MPE-03-409', '这份作业已经提交过了，可在回执页撤回重交。', 'tr-2'))
    await wrapper.find('#hw-submit-btn').trigger('click')
    await flushPromises()
    expect(harness.apiPost).toHaveBeenCalledTimes(2)
    expect(harness.apiPost.mock.calls[1][2]).toBe(key1)
    expect(harness.apiPost.mock.calls[1][1]).toEqual(harness.apiPost.mock.calls[0][1])

    // 修改内容后重试：换新 key，payload 随之变化；无中文 message 的 409 走中文映射
    await wrapper.find('#hw-answer-h1-q1').setValue('25')
    harness.apiPost.mockRejectedValueOnce(new ApiException('MPE-03-409', 'conflict', 'tr-3', undefined, undefined, 409))
    await wrapper.find('#hw-submit-btn').trigger('click')
    await flushPromises()
    expect(harness.apiPost).toHaveBeenCalledTimes(3)
    const key2 = harness.apiPost.mock.calls[2][2]
    expect(key2).not.toBe(key1)
    expect(harness.apiPost.mock.calls[2][1].answers[0].answerText).toBe('25')
    expect(harness.apiPost.mock.calls[2][1].answers[1].answerText).toBe('')
    expect(wrapper.find('.alert-bad').text()).toContain('提交状态已变化或操作发生冲突（409），请刷新页面后重试。')
  })

  it('超长答案与超长提交说明就地报错（aria-invalid/aria-describedby）并聚焦对应输入框，不发请求', async function () {
    const { wrapper } = await mountSubmit({}, baseData())
    const long = '答'.repeat(10001)
    await wrapper.find('#hw-answer-h1-q1').setValue(long)
    await wrapper.find('#hw-submit-btn').trigger('click')
    await flushPromises()
    expect(harness.apiPost).not.toHaveBeenCalled()
    const q1 = wrapper.find('#hw-answer-h1-q1')
    expect(q1.attributes('aria-invalid')).toBe('true')
    expect(q1.attributes('aria-describedby')).toBe('hw-answer-h1-q1-err')
    expect(wrapper.find('#hw-answer-h1-q1-err').text()).toContain('答案最多 10000 字，请精简后再作答。')
    expect(wrapper.find('.alert-bad').exists()).toBe(false)
    expect(document.activeElement).toBe(q1.element)

    // 改回合法答案，但提交说明超长：字段错误转移到提交说明并聚焦
    await q1.setValue('24')
    await wrapper.find('#hw-content-text').setValue(long)
    await wrapper.find('#hw-submit-btn').trigger('click')
    await flushPromises()
    expect(harness.apiPost).not.toHaveBeenCalled()
    const content = wrapper.find('#hw-content-text')
    expect(content.attributes('aria-invalid')).toBe('true')
    expect(content.attributes('aria-describedby')).toBe('hw-content-text-err')
    expect(wrapper.find('#hw-content-text-err').text()).toContain('提交说明最多 10000 字，请精简后再填写。')
    expect(wrapper.find('#hw-answer-h1-q1-err').exists()).toBe(false)
    expect(document.activeElement).toBe(content.element)
  })

  it('回执不可撤回：按钮禁用并显示原因（已截止 / 已批改），点击不发请求', async function () {
    const dataClosed = afterSubmitData({ receipts: { h1: receiptFixture({ withdrawable: false, graded: false }) } })
    const one = await mountSubmit({ id: 'h1', step: 'receipt' }, dataClosed)
    const btn = one.wrapper.find('#hw-withdraw-btn')
    expect(btn.exists()).toBe(true)
    expect(btn.attributes('disabled')).toBeDefined()
    expect(one.wrapper.find('#hw-withdraw-reason').text()).toContain('作业已截止或当前状态不可撤回，不能撤回提交。')
    expect(one.wrapper.find('[data-testid="hw-receipt"]').exists()).toBe(true)
    await btn.trigger('click')
    await flushPromises()
    expect(harness.apiPost).not.toHaveBeenCalled()
    expect(one.wrapper.find('.alert-bad').exists()).toBe(false)
    one.wrapper.unmount()

    const dataGraded = afterSubmitData({
      submitted: [],
      graded: [{ id: 'h1', title: '有理数的乘法课后练习', subject: '数学', subjectKey: 'math', questions: HOMEWORK_QS, sub: '得分 80 / 100', tag: { text: '已批改', tone: 'ok' } }],
      receipts: { h1: receiptFixture({ withdrawable: false, graded: true, expect: '已完成批改' }) },
      results: {}
    })
    const two = await mountSubmit({ id: 'h1', step: 'receipt' }, dataGraded)
    const btn2 = two.wrapper.find('#hw-withdraw-btn')
    expect(btn2.attributes('disabled')).toBeDefined()
    expect(two.wrapper.find('#hw-withdraw-reason').text()).toContain('老师已完成批改，不能撤回提交。')
    expect(two.wrapper.text()).toContain('已完成批改')
    await btn2.trigger('click')
    await flushPromises()
    expect(harness.apiPost).not.toHaveBeenCalled()
  })

  it('回执可撤回：取消确认不发请求；409 中文提示并 reload；重试复用同一 key；成功后回到作答页清空草稿', async function () {
    const { wrapper, ui } = await mountSubmit({ id: 'h1', step: 'receipt' }, afterSubmitData())
    expect(wrapper.find('#hw-withdraw-btn').attributes('disabled')).toBeUndefined()
    expect(wrapper.find('#hw-withdraw-reason').exists()).toBe(false)
    expect(wrapper.find('[data-testid="hw-receipt"]').text()).toContain('2 / 2 题')

    // 首次确认后取消：不发请求
    await wrapper.find('#hw-withdraw-btn').trigger('click')
    await flushPromises()
    expect(ui.confirmState.open).toBe(true)
    expect(ui.confirmState.text).toContain('确定撤回这份作业的提交吗')
    expect(harness.apiPost).not.toHaveBeenCalled()
    ui.confirmResolve(false)
    await flushPromises()
    expect(harness.apiPost).not.toHaveBeenCalled()
    expect(wrapper.find('[data-testid="hw-receipt"]').exists()).toBe(true)

    // 确认撤回但服务端 409（非中文 message + status 409 → 映射中文），并触发 reload 刷新状态
    harness.reload.mockImplementation(async function () { harness.data.value = afterSubmitData() })
    harness.apiPost.mockRejectedValueOnce(new ApiException('MPE-03-409', 'conflict', 'tr-w1', undefined, undefined, 409))
    await wrapper.find('#hw-withdraw-btn').trigger('click')
    await flushPromises()
    expect(ui.confirmState.open).toBe(true)
    ui.confirmResolve(true)
    await flushPromises()
    expect(harness.apiPost).toHaveBeenCalledTimes(1)
    const firstCall = harness.apiPost.mock.calls[0]
    expect(firstCall[0]).toBe('/v1/bff/student/homework/withdraw')
    expect(firstCall[1]).toEqual({ homeworkId: 'h1' })
    expect(typeof firstCall[2]).toBe('string')
    expect(harness.reload).toHaveBeenCalledTimes(1)
    expect(wrapper.find('.alert-bad').text()).toContain('提交状态已变化或操作发生冲突（409），请刷新页面后重试。')
    expect(wrapper.find('[data-testid="hw-receipt"]').exists()).toBe(true)

    // 重试撤回成功：同一 key；成功后 reload 数据回到待完成并回到逐题作答（草稿清空）
    harness.reload.mockImplementation(async function () { harness.data.value = baseData() })
    harness.apiPost.mockResolvedValueOnce({ code: 'MPE-00-000', message: 'ok', traceId: 't', data: { ok: true, status: 'WITHDRAWN' } })
    await wrapper.find('#hw-withdraw-btn').trigger('click')
    await flushPromises()
    expect(ui.confirmState.open).toBe(true)
    ui.confirmResolve(true)
    await flushPromises()
    expect(harness.apiPost).toHaveBeenCalledTimes(2)
    const secondCall = harness.apiPost.mock.calls[1]
    expect(secondCall[0]).toBe('/v1/bff/student/homework/withdraw')
    expect(secondCall[1]).toEqual({ homeworkId: 'h1' })
    expect(secondCall[2]).toBe(firstCall[2])
    expect(harness.reload).toHaveBeenCalledTimes(2)
    expect(wrapper.find('[data-testid="hw-receipt"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="hw-answer"]').exists()).toBe(true)
    expect(wrapper.find('#hw-submit-btn').exists()).toBe(true)
    expect((wrapper.find('#hw-answer-h1-q1').element as HTMLTextAreaElement).value).toBe('')
    expect((wrapper.find('#hw-answer-h1-q2').element as HTMLTextAreaElement).value).toBe('')
    expect((wrapper.find('#hw-content-text').element as HTMLTextAreaElement).value).toBe('')
    expect(wrapper.find('.alert-bad').exists()).toBe(false)
  })

  it('成功后新操作使用新 key：提交 → 撤回 → 再次提交的 key 互不相同', async function () {
    const { wrapper, ui } = await mountSubmit({}, baseData())
    harness.reload.mockImplementation(async function () { harness.data.value = afterSubmitData() })
    await wrapper.find('#hw-answer-h1-q1').setValue('24')
    await wrapper.find('#hw-submit-btn').trigger('click')
    await flushPromises()
    expect(harness.apiPost).toHaveBeenCalledTimes(1)
    const submitKey1 = harness.apiPost.mock.calls[0][2]
    expect(wrapper.find('[data-testid="hw-receipt"]').exists()).toBe(true)

    harness.reload.mockImplementation(async function () { harness.data.value = baseData() })
    harness.apiPost.mockResolvedValueOnce({ code: 'MPE-00-000', message: 'ok', traceId: 't', data: { ok: true } })
    await wrapper.find('#hw-withdraw-btn').trigger('click')
    await flushPromises()
    expect(ui.confirmState.open).toBe(true)
    ui.confirmResolve(true)
    await flushPromises()
    expect(harness.apiPost).toHaveBeenCalledTimes(2)
    const withdrawKey = harness.apiPost.mock.calls[1][2]
    expect(harness.apiPost.mock.calls[1][0]).toBe('/v1/bff/student/homework/withdraw')
    expect(wrapper.find('[data-testid="hw-answer"]').exists()).toBe(true)
    expect((wrapper.find('#hw-answer-h1-q1').element as HTMLTextAreaElement).value).toBe('')

    // 再次提交同内容：成功后已重置，使用新 key
    harness.reload.mockImplementation(async function () { harness.data.value = afterSubmitData() })
    await wrapper.find('#hw-answer-h1-q1').setValue('24')
    await wrapper.find('#hw-submit-btn').trigger('click')
    await flushPromises()
    expect(harness.apiPost).toHaveBeenCalledTimes(3)
    const submitKey2 = harness.apiPost.mock.calls[2][2]
    expect(harness.apiPost.mock.calls[2][0]).toBe('/v1/bff/student/homework/submit')
    expect(submitKey2).not.toBe(submitKey1)
    expect(withdrawKey).not.toBe(submitKey1)
    expect(harness.apiPost.mock.calls[2][1]).toEqual(harness.apiPost.mock.calls[0][1])
  })

  it('批改结果：无 id 按 step=result 落到第一个已批改；渲染 score/full、逐题答案/得分/评语与需订正题，不显示假 rank/gradedAt', async function () {
    const { wrapper, router } = await mountSubmit({ step: 'result' }, gradedData())
    const result = wrapper.find('[data-testid="hw-result"]')
    expect(result.exists()).toBe(true)
    const text = result.text()
    expect(text).toContain('批改结果')
    expect(text).toContain('92')
    expect(text).toContain('/ 100')
    expect(text).toContain('一元一次方程应用专项')
    expect(text).toContain('x = 8')
    expect(text).toContain('20 / 20')
    expect(text).toContain('步骤完整。')
    expect(text).toContain('x = 3')
    expect(text).toContain('72 / 80')
    expect(text).toContain('需订正')
    expect(text).toContain('注意最后一步计算。')
    expect(text).toContain('第 2 题')
    expect(text).toContain('应用题')
    expect(text).toContain('你的答案：')
    expect(result.findAll('.hw-result-answer').length).toBe(2)
    expect(result.findAll('.wf-wrong-row').length).toBe(1)
    // 假排名 / 假批改时间即使返回也不展示
    expect(wrapper.html()).not.toContain('第 1 名')
    expect(wrapper.html()).not.toContain('2099-01-01 00:00')
    expect(wrapper.text()).not.toContain('批改于')
    expect(wrapper.text()).not.toContain('NaN')

    const practiceBtn = wrapper.findAll('button').find(function (b) { return b.text().indexOf('去练习中心') >= 0 })
    expect(practiceBtn).toBeTruthy()
    await practiceBtn!.trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/student/practice')
    const backBtn = wrapper.findAll('button').find(function (b) { return b.text().indexOf('返回作业列表') >= 0 })
    await backBtn!.trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/student/homework')
  })

  it('结果缺失 / 回执缺失显示诚实空态，不伪造分数或回执', async function () {
    const missingResult = baseData({
      todo: [],
      graded: [{ id: 'g2', title: '待公布结果作业', subject: '数学', subjectKey: 'math', questions: [] }],
      results: {},
      receipts: {}
    })
    const one = await mountSubmit({ id: 'g2', step: 'result' }, missingResult)
    expect(one.wrapper.find('[data-testid="hw-result"]').exists()).toBe(false)
    expect(one.wrapper.find('.wf-score').exists()).toBe(false)
    expect(one.wrapper.text()).toContain('这份作业还没有批改结果')
    expect(one.wrapper.text()).not.toContain('NaN')
    one.wrapper.unmount()

    const two = await mountSubmit({ id: 'h1', step: 'receipt' }, baseData())
    expect(two.wrapper.find('[data-testid="hw-receipt"]').exists()).toBe(false)
    expect(two.wrapper.text()).toContain('还没有提交回执')
    const goAnswer = two.wrapper.findAll('button').find(function (b) { return b.text() === '去作答' })
    expect(goAnswer).toBeTruthy()
    await goAnswer!.trigger('click')
    await flushPromises()
    expect(two.wrapper.find('[data-testid="hw-answer"]').exists()).toBe(true)
    expect(two.wrapper.find('#hw-answer-h1-q1').exists()).toBe(true)
    expect(two.router.currentRoute.value.query.step).toBe('answer')
    two.wrapper.unmount()
  })

  it('边界：无题目、submissionAvailable!==true、显式 id 找不到均诚实空态且不显示假表单/禁用词', async function () {
    const noQ = baseData({ todo: [todoItem({ questions: [] })] })
    const one = await mountSubmit({}, noQ)
    expect(one.wrapper.text()).toContain('这份作业暂时没有可作答的题目')
    expect(one.wrapper.find('.hw-answer-input').exists()).toBe(false)
    expect(one.wrapper.find('#hw-submit-btn').exists()).toBe(false)
    one.wrapper.unmount()

    const closed = baseData({ submissionAvailable: false })
    const two = await mountSubmit({}, closed)
    expect(two.wrapper.text()).toContain('这份作业当前无法在线提交')
    expect(two.wrapper.text()).not.toContain('仅支持逐题文字作答')
    expect(two.wrapper.find('.hw-answer-input').exists()).toBe(false)
    expect(two.wrapper.find('#hw-submit-btn').exists()).toBe(false)
    expect(FORBIDDEN.test(two.wrapper.text())).toBe(false)
    two.wrapper.unmount()

    const three = await mountSubmit({ id: 'nope', step: 'answer' }, baseData())
    expect(three.wrapper.text()).toContain('没有找到这份作业')
    expect(three.wrapper.find('.hw-answer-input').exists()).toBe(false)
    expect(three.wrapper.text()).not.toContain('有理数的乘法课后练习')
    three.wrapper.unmount()

    const four = await mountSubmit({}, baseData({ todo: [] }))
    expect(four.wrapper.text()).toContain('当前没有待完成的作业')
    expect(four.wrapper.find('.hw-answer-input').exists()).toBe(false)
    four.wrapper.unmount()
  })

  it('旧 query step=upload / scope 按逐题作答处理', async function () {
    for (const legacy of ['upload', 'scope']) {
      const { wrapper } = await mountSubmit({ id: 'h1', step: legacy }, baseData())
      expect(wrapper.find('[data-testid="hw-answer"]').exists()).toBe(true)
      expect(wrapper.findAll('.hw-answer-input').length).toBe(2)
      expect(wrapper.text()).not.toContain('拍照')
      expect(wrapper.text()).not.toContain('确认范围')
      wrapper.unmount()
    }
  })
})

describe('R2 学生作业列表（HomeworkView）', function () {
  it('列表入口：BFF 路径、题数/摘要、筛选兜底（sorts 补综合排序、subjects 补全部科目），go 跳转 step=answer', async function () {
    const data = baseData({
      subjects: undefined,
      sorts: [{ key: 'newest', label: '最近发布' }],
      stats: undefined
    })
    const { wrapper, router } = await mountList(data)
    expect(harness.paths).toContain('/v1/bff/student/homework')
    expect(wrapper.text()).toContain('作业与考试')
    expect(wrapper.text()).toContain('有理数的乘法课后练习')
    expect(wrapper.text()).toContain('共 2 题')
    expect(wrapper.findAll('.chip').some(function (c) { return c.text().indexOf('全部科目') >= 0 })).toBe(true)
    const select = wrapper.find('select[aria-label="排序方式"]')
    expect(select.exists()).toBe(true)
    const opts = select.findAll('option').map(function (o) { return { value: o.attributes('value'), text: o.text() } })
    expect(opts[0]).toEqual({ value: 'default', text: '综合排序' })
    expect(opts.some(function (o) { return o.value === 'newest' })).toBe(true)
    expect((select.element as HTMLSelectElement).value).toBe('default')
    expect(wrapper.text()).toContain('待完成')
    expect(wrapper.text()).toContain('即将截止')

    const goBtn = wrapper.find('.hw-go')
    expect(goBtn.exists()).toBe(true)
    await goBtn.trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/student/homework/submit')
    expect(router.currentRoute.value.query).toEqual({ id: 'h1', step: 'answer' })
  })

  it('Tab 切换：已提交/已批改列表与空态、在线考试诚实边界；行点击带 step=receipt / result', async function () {
    const full = baseData({
      submitted: [{ id: 's1', title: '已提交作业甲', subject: '数学', subjectKey: 'math', questions: [q('s1-q1', 1)], sub: '提交于 2026-12-22 18:00 · 等待批改', tag: { text: '待批改', tone: 'info' } }],
      graded: [{ id: 'g1', title: '已批改作业乙', subject: '数学', subjectKey: 'math', questions: [q('g1-q1', 1), q('g1-q2', 2)], sub: '得分 88 / 100', tag: { text: '已批改', tone: 'ok' } }],
      exam: { tags: ['旧标签'], title: '旧假考试标题', start: '2099-01-01 09:00', duration: 120, total: 150 }
    })
    const { wrapper, router } = await mountList(full)
    const tabBtn = function (label: string) {
      return wrapper.findAll('.tab').find(function (t) { return t.text().indexOf(label) >= 0 })
    }
    await tabBtn('已提交')!.trigger('click')
    await flushPromises()
    const subRow = wrapper.find('[data-testid="hw-submitted-row"]')
    expect(subRow.exists()).toBe(true)
    expect(subRow.text()).toContain('已提交作业甲')
    expect(subRow.text()).toContain('共 1 题')
    expect(subRow.text()).toContain('提交于 2026-12-22 18:00 · 等待批改')
    expect(subRow.text()).toContain('待批改')
    await subRow.trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/student/homework/submit')
    expect(router.currentRoute.value.query).toEqual({ id: 's1', step: 'receipt' })

    await tabBtn('已批改')!.trigger('click')
    await flushPromises()
    const gradeRow = wrapper.find('[data-testid="hw-graded-row"]')
    expect(gradeRow.exists()).toBe(true)
    expect(gradeRow.text()).toContain('已批改作业乙')
    expect(gradeRow.text()).toContain('共 2 题')
    expect(gradeRow.text()).toContain('得分 88 / 100')
    await gradeRow.trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query).toEqual({ id: 'g1', step: 'result' })

    // 在线考试：不展示假考试信息/假按钮，诚实边界
    await tabBtn('在线考试')!.trigger('click')
    await flushPromises()
    const exam = wrapper.find('[data-testid="hw-exam-boundary"]')
    expect(exam.exists()).toBe(true)
    expect(exam.text()).toContain('在线考试尚未接入')
    expect(wrapper.text()).not.toContain('旧假考试标题')
    expect(wrapper.text()).not.toContain('2099-01-01 09:00')
    expect(wrapper.text()).not.toContain('进入考试')
    expect(wrapper.text()).not.toContain('120 分钟')
    expect(FORBIDDEN.test(wrapper.text())).toBe(false)
    wrapper.unmount()

    // 空态：已提交 / 已批改 无数据
    const empty = await mountList(baseData())
    await empty.wrapper.findAll('.tab').find(function (t) { return t.text().indexOf('已提交') >= 0 })!.trigger('click')
    await flushPromises()
    expect(empty.wrapper.find('[data-testid="hw-submitted-empty"]').text()).toContain('还没有已提交的作业')
    expect(empty.wrapper.text()).not.toContain('NaN')
    await empty.wrapper.findAll('.tab').find(function (t) { return t.text().indexOf('已批改') >= 0 })!.trigger('click')
    await flushPromises()
    expect(empty.wrapper.find('[data-testid="hw-graded-empty"]').text()).toContain('还没有已批改的作业')
  })

  it('缺失字段安全：submitted/graded 无 sub/tag/questions 也能渲染；空数据不崩溃', async function () {
    const sparse = {
      submissionAvailable: true,
      todo: [todoItem()],
      submitted: [{ id: 's9', title: '缺字段提交' }],
      graded: [{ id: 'g9', title: '缺字段批改' }]
    }
    const { wrapper } = await mountList(sparse)
    await wrapper.findAll('.tab').find(function (t) { return t.text().indexOf('已提交') >= 0 })!.trigger('click')
    await flushPromises()
    expect(wrapper.find('[data-testid="hw-submitted-row"]').text()).toContain('缺字段提交')
    expect(wrapper.find('[data-testid="hw-submitted-row"]').text()).toContain('待批改')
    await wrapper.findAll('.tab').find(function (t) { return t.text().indexOf('已批改') >= 0 })!.trigger('click')
    await flushPromises()
    expect(wrapper.find('[data-testid="hw-graded-row"]').text()).toContain('缺字段批改')
    expect(wrapper.find('[data-testid="hw-graded-row"]').text()).toContain('已批改')
    expect(wrapper.text()).not.toContain('NaN')
    wrapper.unmount()

    const blank = await mountList({})
    expect(blank.wrapper.text()).toContain('太棒了，作业都完成啦')
    expect(blank.wrapper.text()).not.toContain('NaN')
  })

  it('跨年截止：优先使用精确 deadlineAt，忽略旧缓存中的错误日期并保持可提交', async function () {
    const id = 'cross-year'
    const stale = new Date(2026, 0, 6, 14, 38).getTime()
    localStorage.setItem('mpe-hw-due-' + id, String(stale))
    const data = baseData({
      todo: [todoItem({
        id: id,
        deadline: '01-06 14:38',
        deadlineAt: '2099-01-06T06:38:00Z',
        countdown: 2000000000,
        urgent: false
      })]
    })
    const { wrapper } = await mountList(data)
    expect(wrapper.text()).toContain('倒计时')
    expect(wrapper.text()).not.toContain('已截止')
    expect(wrapper.find('.hw-go').attributes('disabled')).toBeUndefined()
    wrapper.unmount()
    localStorage.removeItem('mpe-hw-due-' + id)
  })
})
