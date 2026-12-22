import { describe, it, expect, beforeEach } from 'vitest'
import {
  apiGet, apiPost, register, resetClientForTests, setFault, getFault,
  newIdempotencyKey, getClientMode, hasRoute, ERR, ApiException, friendly, onUnauthorized
} from '@/api/client'

// 模拟模式（__USE_MOCK__=true）下 client.ts 的 M0-1 语义验证。
beforeEach(() => {
  resetClientForTests()
  ;(window as any).__MPE_FAST__ = true
})

describe('client 基础导出', () => {
  it('模拟模式返回 mock；错误码含超时 / 取消 / 401', () => {
    expect(getClientMode()).toBe('mock')
    expect(ERR.TIMEOUT).toBe('MPE-05-002')
    expect(ERR.CANCELED).toBe('MPE-05-003')
    expect(ERR.UNAUTHORIZED).toBe('MPE-02-002')
    expect(friendly(ERR.TIMEOUT)).toContain('稍后重试')
    expect(typeof onUnauthorized).toBe('function')
    expect(hasRoute('/v1/not-registered')).toBe(false)
  })

  it('newIdempotencyKey 每次生成不同键并支持前缀', () => {
    const a = newIdempotencyKey('op')
    const b = newIdempotencyKey('op')
    expect(a).not.toBe(b)
    expect(a.startsWith('op-')).toBe(true)
    expect(newIdempotencyKey().length).toBeGreaterThan(8)
  })
})

describe('apiPost 不缓存、只合并在途（M0-1）', () => {
  it('连续 3 次相同写请求（禁用→启用→禁用同参）resolver 执行 3 次', async () => {
    let calls = 0
    register('/v1/test/users/toggle', () => { calls += 1; return { ok: true, seq: calls } })
    const body = { userId: 'u-1', enabled: false }
    const r1 = await apiPost('/v1/test/users/toggle', body)
    const r2 = await apiPost('/v1/test/users/toggle', { userId: 'u-1', enabled: true })
    const r3 = await apiPost('/v1/test/users/toggle', body)
    expect(calls).toBe(3)
    expect(r1.data).toMatchObject({ seq: 1 })
    expect(r2.data).toMatchObject({ seq: 2 })
    expect(r3.data).toMatchObject({ seq: 3 })
  })

  it('在途相同请求（同路径同参数）合并为 1 次执行，完成后不再复用结果', async () => {
    let calls = 0
    register('/v1/test/messages/send', (p) => { calls += 1; return { ok: true, echo: p.text, seq: calls } })
    const [a, b, c] = await Promise.all([
      apiPost('/v1/test/messages/send', { text: '同一句消息' }),
      apiPost('/v1/test/messages/send', { text: '同一句消息' }),
      apiPost('/v1/test/messages/send', { text: '同一句消息' })
    ])
    expect(calls).toBe(1)
    expect(a.data).toEqual(b.data)
    expect(b.data).toEqual(c.data)
    // 完成后再次发送同一句消息：必须重新执行
    await apiPost('/v1/test/messages/send', { text: '同一句消息' })
    expect(calls).toBe(2)
  })

  it('不同操作（不同幂等键）即使同路径同参数也各执行一次', async () => {
    let calls = 0
    register('/v1/test/op', () => { calls += 1; return { ok: true, seq: calls } })
    const [a, b] = await Promise.all([
      apiPost('/v1/test/op', { x: 1 }, 'op-key-1'),
      apiPost('/v1/test/op', { x: 1 }, 'op-key-2')
    ])
    expect(calls).toBe(2)
    expect(a.data).toMatchObject({ seq: 1 })
    expect(b.data).toMatchObject({ seq: 2 })
  })

  it('相同幂等键在途合并；失败后重试复用同一键会再次执行', async () => {
    let calls = 0
    let fail = true
    register('/v1/test/retry', () => {
      calls += 1
      if (fail) { fail = false; throw new Error('MPE-03-001') }
      return { ok: true, attempt: calls }
    })
    await expect(apiPost('/v1/test/retry', { x: 1 }, 'retry-key-1')).rejects.toBeInstanceOf(ApiException)
    expect(calls).toBe(1)
    const ok = await apiPost('/v1/test/retry', { x: 1 }, 'retry-key-1')
    expect(calls).toBe(2)
    expect(ok.data).toMatchObject({ ok: true, attempt: 2 })
    // 同一键在途合并（显式字符串第三参兼容旧签名）
    fail = false
    const p1 = apiPost('/v1/test/retry', { x: 2 }, 'retry-key-2')
    const p2 = apiPost('/v1/test/retry', { x: 2 }, 'retry-key-2')
    const [r1, r2] = await Promise.all([p1, p2])
    expect(calls).toBe(3)
    expect(r1.data).toEqual(r2.data)
  })

  it('apiGet 不缓存：连续 3 次读取 resolver 执行 3 次', async () => {
    let calls = 0
    register('/v1/test/home', () => { calls += 1; return { n: calls } })
    const a = await apiGet('/v1/test/home')
    const b = await apiGet('/v1/test/home')
    const c = await apiGet('/v1/test/home')
    expect(calls).toBe(3)
    expect([a.data.n, b.data.n, c.data.n]).toEqual([1, 2, 3])
  })

  it('未注册路径返回 NOT_FOUND（no resolver 仅存在于模拟层）', async () => {
    await expect(apiGet('/v1/not-registered')).rejects.toMatchObject({ code: ERR.NOT_FOUND })
  })
})

describe('apiPost 超时 / 取消', () => {
  it('mock 模式 timeoutMs 超时抛 TIMEOUT（MPE-05-002），不执行 resolver', async () => {
    ;(window as any).__MPE_FAST__ = false
    let calls = 0
    register('/v1/test/slow', () => { calls += 1; return { ok: true } })
    await expect(apiPost('/v1/test/slow', {}, { idempotencyKey: 'k-timeout', timeoutMs: 15 })).rejects.toMatchObject({ code: ERR.TIMEOUT })
    expect(calls).toBe(0)
  })

  it('外部 AbortSignal 取消抛 CANCELED（MPE-05-003），并释放在途键', async () => {
    ;(window as any).__MPE_FAST__ = false
    let calls = 0
    register('/v1/test/cancel', () => { calls += 1; return { ok: true } })
    const ctrl = new AbortController()
    const p = apiPost('/v1/test/cancel', {}, { idempotencyKey: 'k-cancel', signal: ctrl.signal, timeoutMs: 5000 })
    setTimeout(() => ctrl.abort(), 10)
    await expect(p).rejects.toMatchObject({ code: ERR.CANCELED })
    expect(calls).toBe(0)
    ;(window as any).__MPE_FAST__ = true
    // 取消后在途表已清理：同一键可再次发起
    const ok = await apiPost('/v1/test/cancel', {}, { idempotencyKey: 'k-cancel' })
    expect(calls).toBe(1)
    expect(ok.data).toMatchObject({ ok: true })
  })

  it('已取消的 signal 立即抛 CANCELED', async () => {
    const ctrl = new AbortController()
    ctrl.abort()
    await expect(apiGet('/v1/test/any', {}, { signal: ctrl.signal })).rejects.toMatchObject({ code: ERR.CANCELED })
  })
})

describe('故障注入仅在 __FAULT_INJECTION__ 开启时生效', () => {
  it('setFault error/timeout 在模拟构建中生效，reset 后恢复', async () => {
    register('/v1/test/fault', () => ({ ok: true }))
    expect(getFault()).toBe('none')
    setFault('error')
    expect(getFault()).toBe('error')
    await expect(apiGet('/v1/test/fault')).rejects.toMatchObject({ code: ERR.SYSTEM })
    setFault('timeout')
    await expect(apiGet('/v1/test/fault')).rejects.toMatchObject({ code: ERR.TIMEOUT })
    setFault('slow')
    expect(getFault()).toBe('slow')
    setFault('none')
    await expect(apiGet('/v1/test/fault')).resolves.toMatchObject({ code: 'MPE-00-000' })
  })
})
