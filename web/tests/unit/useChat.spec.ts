import { describe, it, expect, beforeEach, vi } from 'vitest'
import { nextTick, ref } from 'vue'
import type { AuthRole } from '@/data/accounts'

vi.mock('@/api/aiConfig', () => ({ aiChat: vi.fn() }))

import { aiChat } from '@/api/aiConfig'
import { useChat, type ChatMsg } from '@/composables/useChat'

const mockedAiChat = vi.mocked(aiChat)

function deferred<T>() {
  let resolve!: (v: T) => void
  let reject!: (e: unknown) => void
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}

beforeEach(() => {
  mockedAiChat.mockReset()
})

describe('useChat 状态机与模拟标注（M3）', () => {
  it('初始消息复制；空内容返回 false 且不请求、状态不变', async () => {
    const initial: ChatMsg[] = [{ who: 'ai', text: '你好，我是学伴' }]
    const chat = useChat({ role: 'student', initial })
    expect(chat.messages.value.length).toBe(1)
    expect(chat.messages.value).not.toBe(initial)
    expect(chat.typing.value).toBe(false)
    expect(chat.status.value).toBe('idle')
    expect(chat.simulated.value).toBe(false)
    expect(await chat.send('')).toBe(false)
    expect(await chat.send('   ')).toBe(false)
    expect(mockedAiChat).not.toHaveBeenCalled()
    expect(chat.messages.value.length).toBe(1)
  })

  it('发送成功：用户消息立即上屏、typing 期间为 true、回复标注 simulated、历史快照传给 aiChat', async () => {
    const d = deferred<any>()
    mockedAiChat.mockReturnValue(d.promise)
    const initial: ChatMsg[] = [{ who: 'me', text: '旧问题' }, { who: 'ai', text: '旧回答' }]
    const chat = useChat({ role: 'student', initial })
    const p = chat.send('新问题')
    expect(chat.typing.value).toBe(true)
    expect(chat.status.value).toBe('loading')
    expect(chat.messages.value.length).toBe(3)
    expect(chat.messages.value[2]).toMatchObject({ who: 'me', text: '新问题' })
    expect(mockedAiChat).toHaveBeenCalledTimes(1)
    const [roleArg, inputArg, optsArg] = mockedAiChat.mock.calls[0] as any[]
    expect(roleArg).toBe('student')
    expect(inputArg).toMatchObject({ text: '新问题' })
    expect(inputArg.history).toEqual([{ role: 'user', content: '旧问题' }, { role: 'assistant', content: '旧回答' }])
    expect(typeof optsArg.idempotencyKey).toBe('string')
    expect(optsArg.idempotencyKey.length).toBeGreaterThan(6)
    expect(optsArg.signal).toBeInstanceOf(AbortSignal)
    d.resolve({ mode: 'ok', reply: '这是演示模拟回答', simulated: true })
    expect(await p).toBe(true)
    expect(chat.typing.value).toBe(false)
    expect(chat.status.value).toBe('ready')
    expect(chat.simulated.value).toBe(true)
    expect(chat.error.value).toBe('')
    expect(chat.messages.value.length).toBe(4)
    expect(chat.messages.value[3]).toMatchObject({ who: 'ai', text: '这是演示模拟回答', simulated: true })
  })

  it('防连点：等待回复期间再次 send 返回 false，不重复请求、不追加用户消息', async () => {
    const d = deferred<any>()
    mockedAiChat.mockReturnValue(d.promise)
    const chat = useChat({ role: 'teacher', initial: [] })
    const p1 = chat.send('第一个问题')
    expect(await chat.send('第二个问题')).toBe(false)
    expect(mockedAiChat).toHaveBeenCalledTimes(1)
    expect(chat.messages.value.filter((m) => m.who === 'me').length).toBe(1)
    d.resolve({ mode: 'ok', reply: '回复一', simulated: true })
    expect(await p1).toBe(true)
    mockedAiChat.mockResolvedValue({ mode: 'ok', reply: '回复二', simulated: true })
    expect(await chat.send('第三个问题')).toBe(true)
    expect(mockedAiChat).toHaveBeenCalledTimes(2)
  })

  it('错误 / 超时 / 配额 / 未配置 / 禁用 / 取消：返回 false、状态与提示正确，不伪造 AI 回复', async () => {
    const cases: Array<[string, boolean]> = [
      ['not-configured', false],
      ['disabled', false],
      ['quota-exceeded', false],
      ['timeout', true],
      ['canceled', true],
      ['error', true]
    ]
    for (const [mode, shouldFail] of cases) {
      mockedAiChat.mockResolvedValue({ mode: mode as any, simulated: false, message: '场景提示：' + mode })
      const chat = useChat({ role: 'student', initial: [] })
      const ok = await chat.send('问题-' + mode)
      expect(ok).toBe(false)
      expect(chat.typing.value).toBe(false)
      expect(chat.status.value).toBe(mode)
      expect(chat.error.value).toBe('场景提示：' + mode)
      expect(chat.simulated.value).toBe(false)
      expect(chat.messages.value.filter((m) => m.who === 'ai').length).toBe(0)
      const userMsg = chat.messages.value[0]
      expect(!!userMsg.failed).toBe(shouldFail)
    }
  })

  it('未配置/禁用/超配额使用默认中文提示（后端未返回 message 时）', async () => {
    const expectDefault: Record<string, RegExp> = {
      'not-configured': /配置/,
      'disabled': /关闭/,
      'quota-exceeded': /次数/,
      'timeout': /超时/,
      'canceled': /取消/,
      'error': /暂时不可用/
    }
    for (const [mode, re] of Object.entries(expectDefault)) {
      mockedAiChat.mockResolvedValue({ mode: mode as any, simulated: false })
      const chat = useChat({ role: 'student', initial: [] })
      expect(await chat.send('问题')).toBe(false)
      expect(chat.status.value).toBe(mode)
      expect(chat.error.value).toMatch(re)
    }
  })

  it('aiChat 抛异常：转换 error 状态并给出中文提示，不产生未捕获异常', async () => {
    mockedAiChat.mockRejectedValue(Object.assign(new Error('boom'), { userMessage: '服务异常，请稍后再试' }))
    const chat = useChat({ role: 'student', initial: [] })
    expect(await chat.send('会失败的问题')).toBe(false)
    expect(chat.status.value).toBe('error')
    expect(chat.error.value).toBe('服务异常，请稍后再试')
    expect(chat.typing.value).toBe(false)
    expect(chat.messages.value[0].failed).toBe(true)
    expect(chat.messages.value.length).toBe(1)
  })

  it('retryLast：失败后重试复用同一 Idempotency-Key 与同一用户消息，不重复追加；成功后不再可重试', async () => {
    mockedAiChat.mockResolvedValueOnce({ mode: 'error', simulated: false, message: '第一次失败' })
    const chat = useChat({ role: 'student', initial: [] })
    expect(await chat.send('需要重试的问题')).toBe(false)
    expect(chat.messages.value.length).toBe(1)
    expect(chat.messages.value[0].failed).toBe(true)
    const firstKey = (mockedAiChat.mock.calls[0] as any[])[2].idempotencyKey
    mockedAiChat.mockResolvedValueOnce({ mode: 'ok', reply: '重试成功', simulated: true })
    expect(await chat.retryLast()).toBe(true)
    expect(mockedAiChat).toHaveBeenCalledTimes(2)
    const secondCall = mockedAiChat.mock.calls[1] as any[]
    expect(secondCall[2].idempotencyKey).toBe(firstKey)
    expect(secondCall[1].text).toBe('需要重试的问题')
    expect(chat.messages.value.length).toBe(2)
    expect(chat.messages.value[0]).toMatchObject({ who: 'me', text: '需要重试的问题' })
    expect(chat.messages.value[0].failed).toBeFalsy()
    expect(chat.messages.value[1]).toMatchObject({ who: 'ai', text: '重试成功', simulated: true })
    expect(chat.status.value).toBe('ready')
    // 已成功，再次 retryLast 不请求
    expect(await chat.retryLast()).toBe(false)
    expect(mockedAiChat).toHaveBeenCalledTimes(2)
    // 没有失败记录时 retryLast 返回 false
    const fresh = useChat({ role: 'student', initial: [] })
    expect(await fresh.retryLast()).toBe(false)
  })

  it('cancel：立即结束 typing、状态 canceled、标记可重试；随后 retryLast 成功补回回复', async () => {
    mockedAiChat.mockImplementationOnce((_role, _input, opts: any) => new Promise((resolve) => {
      opts.signal.addEventListener('abort', () => resolve({ mode: 'canceled', simulated: false, message: '已取消本次提问。' }))
    }))
    const chat = useChat({ role: 'student', initial: [] })
    const p = chat.send('这题要等很久')
    expect(chat.typing.value).toBe(true)
    chat.cancel()
    expect(chat.typing.value).toBe(false)
    expect(chat.status.value).toBe('canceled')
    expect(chat.error.value).toContain('取消')
    expect(chat.messages.value[0].failed).toBe(true)
    expect(await p).toBe(false)
    expect(chat.messages.value.length).toBe(1)
    mockedAiChat.mockResolvedValueOnce({ mode: 'ok', reply: '取消后重试的回复', simulated: true })
    expect(await chat.retryLast()).toBe(true)
    expect(chat.messages.value.length).toBe(2)
    expect(chat.messages.value[0].failed).toBeFalsy()
    expect(chat.messages.value[1].text).toBe('取消后重试的回复')
    expect(chat.status.value).toBe('ready')
    // 不在发送中时 cancel 为 no-op
    chat.cancel()
    expect(chat.status.value).toBe('ready')
  })

  it('replies 兜底：回复为空时用预设回复并标注模拟；无预设时报错不伪造', async () => {
    mockedAiChat.mockResolvedValue({ mode: 'ok', reply: '', simulated: false })
    const chat = useChat({ role: 'student', initial: [], replies: ['预设回复A', '预设回复B'] })
    expect(await chat.send('问题一')).toBe(true)
    expect(chat.messages.value[1]).toMatchObject({ who: 'ai', text: '预设回复A', simulated: true })
    expect(chat.simulated.value).toBe(true)
    expect(await chat.send('问题二')).toBe(true)
    expect(chat.messages.value[3]).toMatchObject({ who: 'ai', text: '预设回复B', simulated: true })
    const noReplies = useChat({ role: 'student', initial: [] })
    expect(await noReplies.send('问题三')).toBe(false)
    expect(noReplies.status.value).toBe('error')
    expect(noReplies.error.value.length).toBeGreaterThan(0)
    expect(noReplies.messages.value.filter((m) => m.who === 'ai').length).toBe(0)
  })

  it('role 支持 Ref 并校验非法角色回退 student', async () => {
    mockedAiChat.mockResolvedValue({ mode: 'ok', reply: '好', simulated: true })
    const role = ref<AuthRole>('teacher')
    const chat = useChat({ role, initial: [] })
    await chat.send('老师的问题')
    expect(mockedAiChat.mock.calls[0][0]).toBe('teacher')
    const bad = useChat({ role: 'unknown' as any, initial: [] })
    await bad.send('问题')
    expect(mockedAiChat.mock.calls[1][0]).toBe('student')
  })

  it('logRef 自动滚动到底部；消息超过上限时裁剪旧消息', async () => {
    mockedAiChat.mockResolvedValue({ mode: 'ok', reply: '好', simulated: true })
    const el = document.createElement('div')
    Object.defineProperty(el, 'scrollHeight', { configurable: true, value: 480 })
    el.scrollTop = 0
    const logRef = ref<HTMLElement | null>(el)
    const chat = useChat({ role: 'student', initial: [], logRef })
    await chat.send('滚动测试')
    await nextTick()
    expect(el.scrollTop).toBe(480)
    for (let i = 0; i < 100; i++) await chat.send('批量消息 ' + i)
    expect(chat.messages.value.length).toBeLessThanOrEqual(200)
    expect(chat.messages.value[chat.messages.value.length - 1].text).toBe('好')
  })
})
