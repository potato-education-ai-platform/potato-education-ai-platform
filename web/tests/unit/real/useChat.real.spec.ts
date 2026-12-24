import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useChat } from '@/composables/useChat'
import { resetClientForTests } from '@/api/client'

function jsonResponse(body: unknown) {
  const text = JSON.stringify(body)
  return {
    ok: true,
    status: 200,
    headers: { get: (name: string) => name.toLowerCase() === 'content-type' ? 'application/json' : null },
    text: async () => text,
    json: async () => body
  }
}

let fetchMock: ReturnType<typeof vi.fn>
beforeEach(() => {
  resetClientForTests()
  fetchMock = vi.fn()
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => {
  vi.unstubAllGlobals()
})

describe('真实模式拍照解题', () => {
  it('有图片时向 /v1/ai/chat 发送 images 并展示真实回复（不标模拟）', async () => {
    fetchMock.mockResolvedValue(jsonResponse({
      code: 'MPE-00-000', message: 'ok', traceId: 't',
      data: { mode: 'ok', reply: '图片中是一道一次函数题。', remaining: 9, simulated: false }
    }))
    const chat = useChat({ role: 'student', initial: [] })
    const ok = await chat.send('请看图', { images: ['data:image/png;base64,iVBORw0KGgo='] })
    expect(ok).toBe(true)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const call = fetchMock.mock.calls[0] as any[]
    expect(String(call[0])).toBe('/api/v1/ai/chat')
    const body = JSON.parse(String(call[1].body))
    expect(body).toMatchObject({ role: 'student', text: '请看图', images: ['data:image/png;base64,iVBORw0KGgo='] })
    expect(body.history).toBeUndefined()
    expect(chat.status.value).toBe('ready')
    expect(chat.simulated.value).toBe(false)
    expect(chat.messages.value[chat.messages.value.length - 1].text).toBe('图片中是一道一次函数题。')
  })

  it('纯文本仍走普通 /v1/ai/chat 且不附加 images 字段', async () => {
    fetchMock.mockResolvedValue(jsonResponse({
      code: 'MPE-00-000', message: 'ok', traceId: 't',
      data: { mode: 'ok', reply: '纯文本回复', remaining: 8, simulated: false }
    }))
    const chat = useChat({ role: 'teacher', initial: [] })
    expect(await chat.send('生成一份练习')).toBe(true)
    const body = JSON.parse(String((fetchMock.mock.calls[0] as any[])[1].body))
    expect(body).toEqual({ role: 'teacher', text: '生成一份练习' })
  })
})
