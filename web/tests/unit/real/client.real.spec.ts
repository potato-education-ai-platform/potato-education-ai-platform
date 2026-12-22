import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import {
  apiGet, apiPost, resetClientForTests, setFault, getFault, getClientMode, hasRoute, register,
  onUnauthorized, ERR
} from '@/api/client'
import { buildApiUrl, httpGet, DEFAULT_TIMEOUT_MS } from '@/api/http'

// 正式/真实模式（__USE_MOCK__=false、__FAULT_INJECTION__=false）：只读本机 fetch 桩，不访问网络。
function jsonResponse(status: number, body: unknown, headers?: Record<string, string>) {
  const text = typeof body === 'string' ? body : JSON.stringify(body)
  const hdrs = new Map(Object.entries({ 'content-type': 'application/json', ...(headers || {}) }).map(([k, v]) => [k.toLowerCase(), v]))
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (name: string) => hdrs.get(String(name).toLowerCase()) ?? null },
    text: async () => text,
    json: async () => JSON.parse(text)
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
  vi.useRealTimers()
})

function lastCall() {
  const [url, init] = fetchMock.mock.calls[fetchMock.mock.calls.length - 1] as any[]
  return { url: String(url), init: init as RequestInit, headers: (init?.headers || {}) as Record<string, string> }
}

describe('正式模式基础', () => {
  it('getClientMode=real；hasRoute=false；register 无效', () => {
    expect(getClientMode()).toBe('real')
    expect(() => register('/v1/test/whatever', () => 1)).not.toThrow()
    expect(hasRoute('/v1/test/whatever')).toBe(false)
    expect(DEFAULT_TIMEOUT_MS).toBe(15000)
    expect(buildApiUrl('/v1/items', { b: 2, a: 'x y', nil: undefined })).toBe('/api/v1/items?a=x+y&b=2')
  })

  it('GET 带查询参数、credentials: include、不写 localStorage/sessionStorage', async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { code: 'MPE-00-000', message: 'ok', traceId: 't-1', data: { role: 'student', name: '小薯' } }))
    const res = await apiGet('/v1/auth/me', { page: 2 })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const call = lastCall()
    expect(call.url).toBe('/api/v1/auth/me?page=2')
    expect(call.init.method).toBe('GET')
    expect(call.init.credentials).toBe('include')
    expect(res.data).toEqual({ role: 'student', name: '小薯' })
    expect(localStorage.length).toBe(0)
    expect(sessionStorage.length).toBe(0)
  })
})

describe('POST 幂等键与在途合并（M0-1 真实请求）', () => {
  it('连续 3 次写请求每次生成新的 Idempotency-Key 并各发 3 次 fetch', async () => {
    fetchMock.mockImplementation(async () => jsonResponse(200, { code: 'MPE-00-000', message: 'ok', traceId: 't', data: { ok: true } }))
    await apiPost('/v1/admin/users/status', { userId: 'u1', enabled: false })
    await apiPost('/v1/admin/users/status', { userId: 'u1', enabled: true })
    await apiPost('/v1/admin/users/status', { userId: 'u1', enabled: false })
    expect(fetchMock).toHaveBeenCalledTimes(3)
    const keys = fetchMock.mock.calls.map((c: any[]) => (c[1].headers || {})['Idempotency-Key'])
    expect(new Set(keys).size).toBe(3)
    expect(keys.every((k: string) => typeof k === 'string' && k.length > 6)).toBe(true)
    const call = lastCall()
    expect(call.url).toBe('/api/v1/admin/users/status')
    expect(call.init.method).toBe('POST')
    expect(call.init.credentials).toBe('include')
    expect(call.headers['Content-Type']).toBe('application/json')
    expect(JSON.parse(String(call.init.body))).toEqual({ userId: 'u1', enabled: false })
  })

  it('同键重试复用同一个 Idempotency-Key；不同键不合并', async () => {
    fetchMock.mockImplementation(async () => jsonResponse(200, { data: { ok: true } }))
    await apiPost('/v1/test/retry', { x: 1 }, { idempotencyKey: 'op-retry-1' })
    await apiPost('/v1/test/retry', { x: 1 }, { idempotencyKey: 'op-retry-1' })
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(lastCall().headers['Idempotency-Key']).toBe('op-retry-1')
    await apiPost('/v1/test/retry', { x: 1 }, 'op-other')
    expect(lastCall().headers['Idempotency-Key']).toBe('op-other')
  })

  it('在途同键并发只发 1 次 fetch，完成后再次提交会重新发', async () => {
    let release: (v: any) => void = () => {}
    fetchMock.mockImplementationOnce(() => new Promise((resolve) => { release = resolve }))
    fetchMock.mockImplementation(async () => jsonResponse(200, { data: { ok: true } }))
    const p1 = apiPost('/v1/student/community/posts', { text: '发帖' }, { idempotencyKey: 'op-post-1' })
    const p2 = apiPost('/v1/student/community/posts', { text: '发帖' }, { idempotencyKey: 'op-post-1' })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    release(jsonResponse(200, { data: { id: 'p1' } }))
    const [r1, r2] = await Promise.all([p1, p2])
    expect(r1.data).toEqual(r2.data)
    await apiPost('/v1/student/community/posts', { text: '发帖' }, { idempotencyKey: 'op-post-1' })
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('无显式键的相同在途写请求自动合并，完成后不复用', async () => {
    let release: (v: any) => void = () => {}
    fetchMock.mockImplementationOnce(() => new Promise((resolve) => { release = resolve }))
    fetchMock.mockImplementation(async () => jsonResponse(200, { data: { ok: true } }))
    const p1 = apiPost('/v1/student/messages/send', { text: '你好老师' })
    const p2 = apiPost('/v1/student/messages/send', { text: '你好老师' })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    release(jsonResponse(200, { data: { id: 'm1' } }))
    await Promise.all([p1, p2])
    await apiPost('/v1/student/messages/send', { text: '你好老师' })
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('GET 不缓存，连续请求每次都发 fetch；并发相同 GET 合并在途', async () => {
    fetchMock.mockImplementation(async () => jsonResponse(200, { data: { ok: true } }))
    await apiGet('/v1/student/home')
    await apiGet('/v1/student/home')
    await apiGet('/v1/student/home')
    expect(fetchMock).toHaveBeenCalledTimes(3)
    fetchMock.mockClear()
    let release: (v: any) => void = () => {}
    fetchMock.mockImplementationOnce(() => new Promise((resolve) => { release = resolve }))
    const p1 = apiGet('/v1/student/home')
    const p2 = apiGet('/v1/student/home')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    release(jsonResponse(200, { data: { now: 1 } }))
    await Promise.all([p1, p2])
    await apiGet('/v1/student/home')
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })
})

describe('401 / 错误体 / 网络错误', () => {
  it('401 触发 onUnauthorized 并抛 UNAUTHORIZED（MPE-02-002），可取消订阅', async () => {
    let hits = 0
    const off = onUnauthorized(() => { hits += 1 })
    fetchMock.mockResolvedValue(jsonResponse(401, { code: 'MPE-02-002', message: '登录已过期', traceId: 'trace-401' }))
    await expect(apiGet('/v1/student/home')).rejects.toMatchObject({ code: ERR.UNAUTHORIZED, traceId: 'trace-401' })
    expect(hits).toBe(1)
    off()
    await expect(apiGet('/v1/student/home')).rejects.toMatchObject({ code: ERR.UNAUTHORIZED })
    expect(hits).toBe(1)
  })

  it('业务错误体 { code, message, traceId, field } 被解析并抛出', async () => {
    fetchMock.mockResolvedValue(jsonResponse(422, { code: 'MPE-03-002', message: '次数已用完', traceId: 't-422', field: 'password' }))
    await expect(apiPost('/v1/test/x', {})).rejects.toMatchObject({ code: 'MPE-03-002', message: '次数已用完', traceId: 't-422', field: 'password' })
  })

  it('HTTP 状态码映射：403/404/429/500', async () => {
    const map: Array<[number, string]> = [[403, ERR.FORBIDDEN], [404, ERR.NOT_FOUND], [429, ERR.QUOTA], [500, ERR.DEPENDENCY]]
    for (const [status, code] of map) {
      fetchMock.mockResolvedValueOnce(jsonResponse(status, { message: 'x' }))
      await expect(apiGet('/v1/test/status')).rejects.toMatchObject({ code })
    }
  })

  it('网络错误抛 DEPENDENCY（MPE-04-001）', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))
    await expect(apiGet('/v1/test/net')).rejects.toMatchObject({ code: ERR.DEPENDENCY })
  })
})

describe('超时 / 取消', () => {
  function hangingFetch() {
    return (_url: string, init: RequestInit) => new Promise((_resolve, reject) => {
      const signal = init.signal
      if (signal) {
        if (signal.aborted) { reject(Object.assign(new Error('Aborted'), { name: 'AbortError' })); return }
        signal.addEventListener('abort', () => reject(Object.assign(new Error('Aborted'), { name: 'AbortError' })), { once: true })
      }
    })
  }

  it('超过 timeoutMs 抛 TIMEOUT（MPE-05-002）', async () => {
    fetchMock.mockImplementation(hangingFetch())
    await expect(apiGet('/v1/test/slow', {}, { timeoutMs: 20 })).rejects.toMatchObject({ code: ERR.TIMEOUT })
  })

  it('外部 AbortSignal 取消抛 CANCELED（MPE-05-003）', async () => {
    fetchMock.mockImplementation(hangingFetch())
    const ctrl = new AbortController()
    const p = apiPost('/v1/test/cancel', { x: 1 }, { idempotencyKey: 'k-cancel', signal: ctrl.signal, timeoutMs: 5000 })
    setTimeout(() => ctrl.abort(), 10)
    await expect(p).rejects.toMatchObject({ code: ERR.CANCELED })
  })

  it('已取消的 signal 不发 fetch 直接抛 CANCELED', async () => {
    const ctrl = new AbortController()
    ctrl.abort()
    await expect(httpGet('/v1/test/cancel', {}, { signal: ctrl.signal })).rejects.toMatchObject({ code: ERR.CANCELED })
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('正式构建关闭故障注入', () => {
  it('setFault 无效、getFault 恒为 none、请求照常成功', async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { code: 'MPE-00-000', message: 'ok', traceId: 't', data: { ok: true } }))
    setFault('error')
    expect(getFault()).toBe('none')
    setFault('timeout')
    expect(getFault()).toBe('none')
    const res = await apiGet('/v1/test/fault')
    expect(res.data).toEqual({ ok: true })
  })
})
