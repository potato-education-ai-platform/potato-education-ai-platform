import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { defineComponent } from 'vue'
import { mount, flushPromises, enableAutoUnmount } from '@vue/test-utils'
import { createRouter, createMemoryHistory } from 'vue-router'
import { authProvider, bootstrapAuth, onUnauthorized } from '@/api/auth'
import { resetClientForTests } from '@/api/client'
import AccountSetupView from '@/views/common/AccountSetupView.vue'
import LoginView from '@/views/common/LoginView.vue'
import {
  useSession, AUTHED_STORAGE_KEY, PENDING_SETUP_STORAGE_KEY, AUTH_ACCOUNT_STORAGE_KEY, SESSION_HINT_STORAGE_KEY
} from '@/stores/session'

// 正式/真实模式（__DEMO_MODE__=false、__USE_MOCK__=false）：只读本机 fetch 桩，不访问网络。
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

function okEnvelope(data: unknown) {
  return jsonResponse(200, { code: 'MPE-00-000', message: 'ok', traceId: 't-real', data })
}

let fetchMock: ReturnType<typeof vi.fn>

function freshSession() {
  const pinia = createPinia()
  setActivePinia(pinia)
  return useSession(pinia as any)
}

function callAt(index = 0) {
  const [url, init] = fetchMock.mock.calls[index] as any[]
  return { url: String(url), init: (init || {}) as RequestInit, headers: ((init && init.headers) || {}) as Record<string, string> }
}
function lastCall() {
  expect(fetchMock.mock.calls.length).toBeGreaterThan(0)
  return callAt(fetchMock.mock.calls.length - 1)
}
function bodyOf(init: RequestInit) {
  return JSON.parse(String(init.body || '{}'))
}

const STRONG = 'Strong#Pass2026'
const STRONG2 = 'Another#Pass2027'
const BUILTIN = ['123456', '12345678', '1234567', 'admin12345']

beforeEach(() => {
  resetClientForTests()
  try { localStorage.clear() } catch (e) { /* 忽略 */ }
  try { sessionStorage.clear() } catch (e) { /* 忽略 */ }
  fetchMock = vi.fn()
  vi.stubGlobal('fetch', fetchMock)
  // 每个用例使用全新 Pinia / session store，模拟一次页面加载
  freshSession()
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
  try { localStorage.clear() } catch (e) { /* 忽略 */ }
  try { sessionStorage.clear() } catch (e) { /* 忽略 */ }
})
enableAutoUnmount(afterEach)

describe('正式模式启动引导（bootstrapAuth）', () => {
  it('无 hint：不发 /v1/auth/me，authedRole/pendingSetupRole 为空；生产初始登录态不采用 sessionStorage 旧值', async () => {
    sessionStorage.setItem(AUTHED_STORAGE_KEY, 'student')
    sessionStorage.setItem(AUTH_ACCOUNT_STORAGE_KEY, 'STU_STORED')
    const s = freshSession()
    expect(s.authedRole).toBe('')
    expect(s.pendingSetupRole).toBe('')
    expect(s.account).toBe('STU_STORED')
    expect(s.hasSessionHint).toBe(false)
    await bootstrapAuth()
    expect(fetchMock).not.toHaveBeenCalled()
    expect(s.authedRole).toBe('')
    expect(s.pendingSetupRole).toBe('')
    expect(s.isAuthed).toBe(false)
    expect(s.hasSessionHint).toBe(false)
  })

  it('hint + /me 返回正常登录态：hydrateAuth 成功，显示名、账号、hint 保留', async () => {
    localStorage.setItem(SESSION_HINT_STORAGE_KEY, '1')
    sessionStorage.setItem(AUTH_ACCOUNT_STORAGE_KEY, 'STU_OLD')
    const s = freshSession()
    fetchMock.mockResolvedValue(okEnvelope({ role: 'student', name: '马小薯', account: 'STU12345', mustChangePassword: false }))
    await bootstrapAuth()
    // 整合线在 /me 之后额外 hydrate 真实上下文（/v1/bff/me/context）。
    expect(fetchMock).toHaveBeenCalledTimes(2)
    const call = callAt(0)
    expect(call.url).toBe('/api/v1/auth/me')
    expect(call.init.method).toBe('GET')
    expect(call.init.credentials).toBe('include')
    expect(callAt(1).url).toBe('/api/v1/bff/me/context')
    expect(s.authedRole).toBe('student')
    expect(s.pendingSetupRole).toBe('')
    expect(s.user.name).toBe('马小薯')
    expect(s.account).toBe('STU12345')
    expect(s.hasSessionHint).toBe(true)
    expect(sessionStorage.getItem(AUTHED_STORAGE_KEY)).toBe('student')
    expect(sessionStorage.getItem(PENDING_SETUP_STORAGE_KEY)).toBeNull()
    expect(sessionStorage.getItem(AUTH_ACCOUNT_STORAGE_KEY)).toBe('STU12345')
    expect(localStorage.getItem(SESSION_HINT_STORAGE_KEY)).toBe('1')
  })

  it('hint + /me mustChangePassword=true：不写登录态，进入待首次设密；账号优先 /me.account，否则回退已存账号', async () => {
    localStorage.setItem(SESSION_HINT_STORAGE_KEY, '1')
    sessionStorage.setItem(AUTH_ACCOUNT_STORAGE_KEY, 'STU_SAVED')
    let s = freshSession()
    fetchMock.mockResolvedValueOnce(okEnvelope({ role: 'student', name: '马小薯', account: 'STU_FROM_ME', mustChangePassword: true }))
    await bootstrapAuth()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(s.authedRole).toBe('')
    expect(s.pendingSetupRole).toBe('student')
    expect(s.isAuthed).toBe(false)
    expect(s.account).toBe('STU_FROM_ME')
    expect(s.hasSessionHint).toBe(true)
    expect(sessionStorage.getItem(AUTHED_STORAGE_KEY)).toBeNull()
    expect(sessionStorage.getItem(PENDING_SETUP_STORAGE_KEY)).toBe('student')
    expect(sessionStorage.getItem(AUTH_ACCOUNT_STORAGE_KEY)).toBe('STU_FROM_ME')
    expect(localStorage.getItem(SESSION_HINT_STORAGE_KEY)).toBe('1')

    // /me 未返回 account：沿用本地已存账号
    sessionStorage.clear()
    localStorage.clear()
    localStorage.setItem(SESSION_HINT_STORAGE_KEY, '1')
    sessionStorage.setItem(AUTH_ACCOUNT_STORAGE_KEY, 'TEA_SAVED')
    fetchMock.mockClear()
    fetchMock.mockResolvedValueOnce(okEnvelope({ role: 'teacher', name: '王老师', mustChangePassword: true }))
    s = freshSession()
    await bootstrapAuth()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(s.authedRole).toBe('')
    expect(s.pendingSetupRole).toBe('teacher')
    expect(s.account).toBe('TEA_SAVED')
    expect(s.hasSessionHint).toBe(true)

    // 两边都没有 account：仍可进入待设密，account 为空
    sessionStorage.clear()
    localStorage.clear()
    localStorage.setItem(SESSION_HINT_STORAGE_KEY, '1')
    fetchMock.mockClear()
    fetchMock.mockResolvedValueOnce(okEnvelope({ role: 'parent', mustChangePassword: true }))
    s = freshSession()
    await bootstrapAuth()
    expect(s.authedRole).toBe('')
    expect(s.pendingSetupRole).toBe('parent')
    expect(s.account).toBe('')
    expect(s.hasSessionHint).toBe(true)
    expect(sessionStorage.getItem(PENDING_SETUP_STORAGE_KEY)).toBe('parent')
  })

  it('hint + /me 401：logout 清空 authed/pending/account/hint，fetch 恰好一次 /api/v1/auth/me 且不触发全局未经授权回调', async () => {
    let unauthorizedHits = 0
    const off = onUnauthorized(() => { unauthorizedHits += 1 })
    const s = freshSession()
    s.signIn('student', 'STU12345')
    expect(s.authedRole).toBe('student')
    fetchMock.mockResolvedValue(jsonResponse(401, { code: 'MPE-02-002', message: '登录已过期', traceId: 'trace-401' }))
    await bootstrapAuth()
    off()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(callAt(0).url).toBe('/api/v1/auth/me')
    expect(callAt(0).init.method).toBe('GET')
    expect(unauthorizedHits).toBe(0)
    expect(s.authedRole).toBe('')
    expect(s.pendingSetupRole).toBe('')
    expect(s.account).toBe('')
    expect(s.hasSessionHint).toBe(false)
    expect(sessionStorage.getItem(AUTHED_STORAGE_KEY)).toBeNull()
    expect(sessionStorage.getItem(PENDING_SETUP_STORAGE_KEY)).toBeNull()
    expect(sessionStorage.getItem(AUTH_ACCOUNT_STORAGE_KEY)).toBeNull()
    expect(localStorage.getItem(SESSION_HINT_STORAGE_KEY)).toBeNull()

    // 待设密状态遇到 401：pending/account/hint 同样清空
    localStorage.setItem(SESSION_HINT_STORAGE_KEY, '1')
    sessionStorage.setItem(PENDING_SETUP_STORAGE_KEY, 'teacher')
    sessionStorage.setItem(AUTH_ACCOUNT_STORAGE_KEY, 'TEA12345')
    fetchMock.mockClear()
    fetchMock.mockResolvedValue(jsonResponse(401, { code: 'MPE-02-002', message: '登录已过期' }))
    const s2 = freshSession()
    expect(s2.beginFirstPasswordSetup('teacher', 'TEA12345')).toBe(true)
    await bootstrapAuth()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(s2.authedRole).toBe('')
    expect(s2.pendingSetupRole).toBe('')
    expect(s2.account).toBe('')
    expect(s2.hasSessionHint).toBe(false)
    expect(sessionStorage.getItem(PENDING_SETUP_STORAGE_KEY)).toBeNull()
    expect(sessionStorage.getItem(AUTH_ACCOUNT_STORAGE_KEY)).toBeNull()
    expect(localStorage.getItem(SESSION_HINT_STORAGE_KEY)).toBeNull()
  })

  it('hint + /me 非法角色或空响应：logout 清空登录态与 hint', async () => {
    localStorage.setItem(SESSION_HINT_STORAGE_KEY, '1')
    sessionStorage.setItem(AUTH_ACCOUNT_STORAGE_KEY, 'STU12345')
    fetchMock.mockResolvedValueOnce(okEnvelope({ role: 'bogus', name: '未知', account: 'STU12345' }))
    const s = freshSession()
    await bootstrapAuth()
    expect(s.authedRole).toBe('')
    expect(s.pendingSetupRole).toBe('')
    expect(s.account).toBe('')
    expect(s.hasSessionHint).toBe(false)
    expect(localStorage.getItem(SESSION_HINT_STORAGE_KEY)).toBeNull()
    expect(sessionStorage.getItem(AUTH_ACCOUNT_STORAGE_KEY)).toBeNull()
  })
})

describe('正式模式 authProvider.fetchProfile', () => {
  it('GET /v1/auth/me 角色匹配返回 name/account，不匹配返回 null', async () => {
    let unauthorizedHits = 0
    const off = onUnauthorized(() => { unauthorizedHits += 1 })
    fetchMock.mockResolvedValueOnce(okEnvelope({ role: 'student', name: '马小薯', account: 'STU12345' }))
    await expect(authProvider.fetchProfile('student')).resolves.toEqual({ name: '马小薯', account: 'STU12345' })
    expect(lastCall().url).toBe('/api/v1/auth/me')
    expect(lastCall().init.credentials).toBe('include')
    fetchMock.mockResolvedValueOnce(okEnvelope({ role: 'teacher', name: '王老师', account: 'TEA12345' }))
    await expect(authProvider.fetchProfile('student')).resolves.toBeNull()
    fetchMock.mockResolvedValueOnce(okEnvelope({ role: 'teacher', name: '王老师' }))
    await expect(authProvider.fetchProfile('teacher')).resolves.toEqual({ name: '王老师' })
    off()
    expect(unauthorizedHits).toBe(0)
  })

  it('401（MPE-02-002）：静默清理本地会话（authed/pending/account/hint），不触发全局 unauthorized 回调', async () => {
    let unauthorizedHits = 0
    const off = onUnauthorized(() => { unauthorizedHits += 1 })
    const s = freshSession()
    s.signIn('teacher', 'TEA12345')
    expect(s.hasSessionHint).toBe(true)
    fetchMock.mockResolvedValueOnce(jsonResponse(401, { code: 'MPE-02-002', message: '登录已过期' }))
    await expect(authProvider.fetchProfile('teacher')).resolves.toBeNull()
    off()
    expect(unauthorizedHits).toBe(0)
    expect(s.authedRole).toBe('')
    expect(s.pendingSetupRole).toBe('')
    expect(s.account).toBe('')
    expect(s.hasSessionHint).toBe(false)
    expect(localStorage.getItem(SESSION_HINT_STORAGE_KEY)).toBeNull()
    expect(sessionStorage.getItem(AUTH_ACCOUNT_STORAGE_KEY)).toBeNull()
    expect(sessionStorage.getItem(AUTHED_STORAGE_KEY)).toBeNull()
  })

  it('403 MPE-02-001 同样清理会话；500 等其它错误只返回 null、不清会话', async () => {
    let unauthorizedHits = 0
    const off = onUnauthorized(() => { unauthorizedHits += 1 })
    let s = freshSession()
    s.signIn('student', 'STU12345')
    fetchMock.mockResolvedValueOnce(jsonResponse(403, { code: 'MPE-02-001', message: '无权限' }))
    await expect(authProvider.fetchProfile('student')).resolves.toBeNull()
    expect(s.authedRole).toBe('')
    expect(s.hasSessionHint).toBe(false)
    expect(sessionStorage.getItem(AUTH_ACCOUNT_STORAGE_KEY)).toBeNull()

    s = freshSession()
    s.signIn('teacher', 'TEA12345')
    fetchMock.mockResolvedValueOnce(jsonResponse(500, { code: 'MPE-05-001', message: '服务异常' }))
    await expect(authProvider.fetchProfile('teacher')).resolves.toBeNull()
    off()
    expect(unauthorizedHits).toBe(0)
    expect(s.authedRole).toBe('teacher')
    expect(s.account).toBe('TEA12345')
    expect(s.hasSessionHint).toBe(true)
    expect(localStorage.getItem(SESSION_HINT_STORAGE_KEY)).toBe('1')
    expect(sessionStorage.getItem(AUTH_ACCOUNT_STORAGE_KEY)).toBe('TEA12345')
  })
})

describe('正式模式登录与首次设密数据流', () => {
  it('login 解析响应 account 与 mustChangePassword；响应 account 缺失/空白时回退输入账号', async () => {
    fetchMock.mockResolvedValueOnce(okEnvelope({ role: 'student', name: '马小薯', account: 'STU_SERVER', mustChangePassword: true }))
    const first = await authProvider.login('student', 'STU_INPUT', 'init-pass')
    expect(first).toEqual({ status: 'first-login', name: '马小薯', account: 'STU_SERVER' })
    let call = lastCall()
    expect(call.url).toBe('/api/v1/auth/login')
    expect(call.init.method).toBe('POST')
    expect(call.init.credentials).toBe('include')
    expect(bodyOf(call.init)).toEqual({ role: 'student', account: 'STU_INPUT', password: 'init-pass' })
    expect(typeof call.headers['Idempotency-Key']).toBe('string')
    expect(String(call.headers['Idempotency-Key']).length).toBeGreaterThan(6)

    fetchMock.mockResolvedValueOnce(okEnvelope({ role: 'student', name: '马小薯', mustChangePassword: false }))
    const ok = await authProvider.login('student', 'STU_FALLBACK', 'pw')
    expect(ok).toEqual({ status: 'ok', name: '马小薯', account: 'STU_FALLBACK' })

    fetchMock.mockResolvedValueOnce(okEnvelope({ role: 'teacher', account: '   ', mustChangePassword: true }))
    const blank = await authProvider.login('teacher', 'TEA_INPUT', 'pw')
    expect(blank).toEqual({ status: 'first-login', name: undefined, account: 'TEA_INPUT' })

    fetchMock.mockResolvedValueOnce(okEnvelope({ role: 'parent', account: '  PAR_SERVER  ', mustChangePassword: false }))
    const trimmed = await authProvider.login('parent', 'PAR_INPUT', 'pw')
    expect(trimmed.account).toBe('PAR_SERVER')
    expect(trimmed.status).toBe('ok')
  })

  it('LoginView 数据流：first-login + account 写入 pending/account/hint，改密成功后 signIn 进入工作台', async () => {
    const s = freshSession()
    fetchMock.mockResolvedValueOnce(okEnvelope({ role: 'student', name: '马小薯', account: 'STU77777', mustChangePassword: true }))
    const res = await authProvider.login('student', 'INPUT_ACC', 'init-pass')
    expect(res).toEqual({ status: 'first-login', name: '马小薯', account: 'STU77777' })
    // LoginView 首次登录分支
    expect(s.beginFirstPasswordSetup('student', res.account || 'INPUT_ACC')).toBe(true)
    expect(s.authedRole).toBe('')
    expect(s.pendingSetupRole).toBe('student')
    expect(s.account).toBe('STU77777')
    expect(s.hasSessionHint).toBe(true)
    expect(sessionStorage.getItem(PENDING_SETUP_STORAGE_KEY)).toBe('student')
    expect(sessionStorage.getItem(AUTHED_STORAGE_KEY)).toBeNull()
    expect(sessionStorage.getItem(AUTH_ACCOUNT_STORAGE_KEY)).toBe('STU77777')
    expect(localStorage.getItem(SESSION_HINT_STORAGE_KEY)).toBe('1')
    // AccountSetupView 首次设密提交（共享校验通过后 POST /v1/auth/first-password）
    fetchMock.mockResolvedValueOnce(okEnvelope({ ok: true }))
    const op = await authProvider.changePassword('student', { account: 'STU77777', name: '马小薯', password: STRONG, confirmPassword: STRONG })
    expect(op).toEqual({ ok: true })
    const call = lastCall()
    expect(call.url).toBe('/api/v1/auth/first-password')
    expect(call.init.method).toBe('POST')
    expect(bodyOf(call.init)).toEqual({ role: 'student', account: 'STU77777', name: '马小薯', password: STRONG })
    // AccountSetupView 成功后同步 session
    expect(s.signIn('student', 'STU77777')).toBe(true)
    expect(s.authedRole).toBe('student')
    expect(s.pendingSetupRole).toBe('')
    expect(s.account).toBe('STU77777')
    expect(s.hasSessionHint).toBe(true)
    expect(sessionStorage.getItem(AUTHED_STORAGE_KEY)).toBe('student')
    expect(sessionStorage.getItem(PENDING_SETUP_STORAGE_KEY)).toBeNull()
    expect(sessionStorage.getItem(AUTH_ACCOUNT_STORAGE_KEY)).toBe('STU77777')
  })

  it('正常登录：LoginView 用 result.account || 输入账号 signIn，写入 account 与 hint', async () => {
    const s = freshSession()
    fetchMock.mockResolvedValueOnce(okEnvelope({ role: 'teacher', name: '王老师', mustChangePassword: false }))
    const res = await authProvider.login('teacher', 'TEA_INPUT', 'pw-strong')
    expect(res.status).toBe('ok')
    expect(res.account).toBe('TEA_INPUT')
    // LoginView：先按返回的 name 更新显示名，再 signIn
    if (res.name) s.setDisplayName('teacher', res.name)
    expect(s.signIn('teacher', res.account || 'TEA_INPUT')).toBe(true)
    expect(s.authedRole).toBe('teacher')
    expect(s.account).toBe('TEA_INPUT')
    expect(s.hasSessionHint).toBe(true)
    expect(s.user.name).toBe('王老师')
  })
})

describe('正式模式改密 / 账号设置的请求前校验与请求体', () => {
  it('changePassword：黑名单/空/过短/超长/不一致在 fetch 前被拒，字段正确', async () => {
    for (const bad of BUILTIN) {
      const r1 = await authProvider.changePassword('student', { account: 'STU12345', name: '马小薯', password: bad, confirmPassword: bad })
      expect(r1.ok).toBe(false)
      expect(r1.field).toBe('password')
      expect(r1.message).toContain('初始密码')
    }
    const empty = await authProvider.changePassword('student', { account: 'STU12345', name: '马小薯', password: '', confirmPassword: '' })
    expect(empty).toMatchObject({ ok: false, field: 'password' })
    expect(empty.message).toBe('请设置登录密码。')
    const short = await authProvider.changePassword('student', { account: 'STU12345', name: '马小薯', password: 'abc', confirmPassword: 'abc' })
    expect(short).toMatchObject({ ok: false, field: 'password' })
    expect(short.message).toContain('至少')
    const long = await authProvider.changePassword('student', { account: 'STU12345', name: '马小薯', password: 'a'.repeat(65), confirmPassword: 'a'.repeat(65) })
    expect(long).toMatchObject({ ok: false, field: 'password' })
    expect(long.message).toContain('64')
    const mismatch = await authProvider.changePassword('student', { account: 'STU12345', name: '马小薯', password: STRONG, confirmPassword: STRONG2 })
    expect(mismatch).toMatchObject({ ok: false, field: 'confirm' })
    expect(mismatch.message).toBe('两次输入的密码不一致。')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('changePassword：confirmPassword 缺省视为 password；强密码 POST /v1/auth/first-password', async () => {
    fetchMock.mockResolvedValueOnce(okEnvelope({ ok: true }))
    const ok = await authProvider.changePassword('student', { account: 'STU12345', name: '马小薯', password: STRONG })
    expect(ok).toEqual({ ok: true })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const call = lastCall()
    expect(call.url).toBe('/api/v1/auth/first-password')
    expect(call.init.method).toBe('POST')
    expect(call.init.credentials).toBe('include')
    expect(bodyOf(call.init)).toEqual({ role: 'student', account: 'STU12345', name: '马小薯', password: STRONG })
    expect(typeof call.headers['Idempotency-Key']).toBe('string')
  })

  it('updateAccount：password/confirm 任一非空时先校验；空密码报 field password、黑名单/不一致不发 fetch', async () => {
    const cases: Array<[Record<string, unknown>, string, string]> = [
      [{ password: '123456', confirmPassword: '123456' }, 'password', '初始密码'],
      [{ password: 'admin12345', confirmPassword: 'admin12345' }, 'password', '初始密码'],
      [{ password: 'abc', confirmPassword: 'abc' }, 'password', '至少'],
      [{ password: 'a'.repeat(65), confirmPassword: 'a'.repeat(65) }, 'password', '64'],
      [{ password: STRONG, confirmPassword: STRONG2 }, 'confirm', '不一致'],
      [{ password: '', confirmPassword: 'Something#1' }, 'password', '请设置登录密码'],
      [{ password: '', confirmPassword: STRONG }, 'password', '请设置登录密码']
    ]
    for (const [extra, field, messagePart] of cases) {
      const res = await authProvider.updateAccount('student', { account: 'STU12345', name: '马小薯', ...(extra as any) })
      expect(res.ok).toBe(false)
      expect(res.field).toBe(field)
      expect(res.message).toContain(messagePart)
    }
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('updateAccount：不改密只发 {role,account,name}；改密发 {role,account,name,password}（无 confirmPassword/currentPassword）', async () => {
    const s = freshSession()
    s.signIn('student', 'STU12345')
    fetchMock.mockResolvedValueOnce(okEnvelope({ ok: true }))
    const plain = await authProvider.updateAccount('student', { account: 'STU99999', name: '马小薯同学' })
    expect(plain).toEqual({ ok: true })
    let call = lastCall()
    expect(call.url).toBe('/api/v1/auth/account')
    expect(call.init.method).toBe('POST')
    expect(call.init.credentials).toBe('include')
    let body = bodyOf(call.init)
    expect(body).toEqual({ role: 'student', account: 'STU99999', name: '马小薯同学' })
    expect(Object.keys(body).sort()).toEqual(['account', 'name', 'role'])
    // AccountSetupView 成功后同步 session.setAccount(acc)（保持已登录与 hint）
    s.setAccount('STU99999')
    expect(s.authedRole).toBe('student')
    expect(s.account).toBe('STU99999')
    expect(s.hasSessionHint).toBe(true)

    fetchMock.mockResolvedValueOnce(okEnvelope({ ok: true }))
    const withPw = await authProvider.updateAccount('student', { account: 'STU99999', name: '马小薯同学', password: STRONG2, confirmPassword: STRONG2 })
    expect(withPw).toEqual({ ok: true })
    call = lastCall()
    expect(call.url).toBe('/api/v1/auth/account')
    body = bodyOf(call.init)
    expect(body).toEqual({ role: 'student', account: 'STU99999', name: '马小薯同学', password: STRONG2 })
    expect(Object.keys(body).sort()).toEqual(['account', 'name', 'password', 'role'])
    expect(body.confirmPassword).toBeUndefined()
    expect(body.currentPassword).toBeUndefined()

    // 仅传 password（confirm 缺省）同样允许；请求体只含 password
    fetchMock.mockResolvedValueOnce(okEnvelope({ ok: true }))
    const noConfirm = await authProvider.updateAccount('student', { account: 'STU99999', name: '马小薯同学', password: STRONG })
    expect(noConfirm).toEqual({ ok: true })
    expect(bodyOf(lastCall().init)).toEqual({ role: 'student', account: 'STU99999', name: '马小薯同学', password: STRONG })
  })

  it('D-19 updateAccount：账号留空/空白时请求体发送 account:""、name/password 正确且不误带 currentPassword', async () => {
    const s = freshSession()
    s.signIn('teacher', 'TEA12345')
    fetchMock.mockResolvedValueOnce(okEnvelope({ ok: true }))
    const blank = await authProvider.updateAccount('teacher', { account: '', name: '王老师' })
    expect(blank).toEqual({ ok: true })
    let call = lastCall()
    expect(call.url).toBe('/api/v1/auth/account')
    expect(call.init.method).toBe('POST')
    expect(call.init.credentials).toBe('include')
    let body = bodyOf(call.init)
    expect(body).toEqual({ role: 'teacher', account: '', name: '王老师' })
    expect(Object.keys(body).sort()).toEqual(['account', 'name', 'role'])
    // 仅空格同样归一为空字符串；缺省 account 也发送空字符串
    fetchMock.mockResolvedValueOnce(okEnvelope({ ok: true }))
    await authProvider.updateAccount('teacher', { account: '   ', name: '王老师' })
    expect(bodyOf(lastCall().init)).toEqual({ role: 'teacher', account: '', name: '王老师' })
    fetchMock.mockResolvedValueOnce(okEnvelope({ ok: true }))
    await authProvider.updateAccount('teacher', { name: '王老师' })
    expect(bodyOf(lastCall().init)).toEqual({ role: 'teacher', account: '', name: '王老师' })
    // 留空账号 + 改密码：account:'' 与 password 正确，不带 confirmPassword/currentPassword
    fetchMock.mockResolvedValueOnce(okEnvelope({ ok: true }))
    const changed = await authProvider.updateAccount('teacher', { account: '', name: '王老师', password: STRONG2, confirmPassword: STRONG2 })
    expect(changed).toEqual({ ok: true })
    call = lastCall()
    expect(call.url).toBe('/api/v1/auth/account')
    body = bodyOf(call.init)
    expect(body).toEqual({ role: 'teacher', account: '', name: '王老师', password: STRONG2 })
    expect(Object.keys(body).sort()).toEqual(['account', 'name', 'password', 'role'])
    expect(body.confirmPassword).toBeUndefined()
    expect(body.currentPassword).toBeUndefined()
  })

  it('服务端 400：顶层 field 保留；仅 message 时按中文文案推断（当前密码→password、账号→account、名称→name、两次/确认→confirm）', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(400, { code: 'MPE-01-001', message: '新密码不能与当前密码相同', traceId: 't-400' }))
    const samePw = await authProvider.changePassword('student', { account: 'STU99999', name: '马小薯同学', password: STRONG2, confirmPassword: STRONG2 })
    expect(samePw).toEqual({ ok: false, field: 'password', message: '新密码不能与当前密码相同' })

    fetchMock.mockResolvedValueOnce(jsonResponse(400, { code: 'MPE-01-001', message: '两次输入的密码不一致', field: 'confirm' }))
    const mismatch = await authProvider.changePassword('student', { account: 'STU99999', name: '马小薯同学', password: STRONG2, confirmPassword: STRONG2 })
    expect(mismatch).toEqual({ ok: false, field: 'confirm', message: '两次输入的密码不一致' })

    // 顶层 field 优先于文案推断
    fetchMock.mockResolvedValueOnce(jsonResponse(422, { message: '该值不可用', field: 'name' }))
    const topField = await authProvider.updateAccount('student', { account: 'STU99999', name: '马小薯同学' })
    expect(topField).toEqual({ ok: false, field: 'name', message: '该值不可用' })

    const inferred: Array<[string, string]> = [
      ['账号已被占用', 'account'],
      ['显示名称重复', 'name'],
      ['两次输入的内容不同', 'confirm'],
      ['请确认新密码', 'confirm'],
      ['密码不符合要求', 'password']
    ]
    for (const [message, field] of inferred) {
      fetchMock.mockResolvedValueOnce(jsonResponse(400, { message }))
      const res = await authProvider.updateAccount('student', { account: 'STU99999', name: '马小薯同学' })
      expect(res.ok).toBe(false)
      expect(res.field).toBe(field)
      expect(res.message).toBe(message)
    }
  })
})

describe('session hint/account 与 bootstrap 配合完整流程', () => {
  it('signIn 写 hint/account → 刷新（生产初始 authed 为空但恢复 account/hint）→ bootstrap /me 恢复登录 → logout 后不再请求 /me', async () => {
    const s1 = freshSession()
    expect(s1.signIn('student', 'STU12345')).toBe(true)
    expect(sessionStorage.getItem(AUTH_ACCOUNT_STORAGE_KEY)).toBe('STU12345')
    expect(localStorage.getItem(SESSION_HINT_STORAGE_KEY)).toBe('1')
    // 模拟刷新：新建 Pinia / store（生产不直接信任 sessionStorage 的登录角色）
    const s2 = freshSession()
    expect(s2.authedRole).toBe('')
    expect(s2.pendingSetupRole).toBe('')
    expect(s2.account).toBe('STU12345')
    expect(s2.hasSessionHint).toBe(true)
    fetchMock.mockResolvedValueOnce(okEnvelope({ role: 'student', name: '马小薯', account: 'STU12345', mustChangePassword: false }))
    await bootstrapAuth()
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(callAt(0).url).toBe('/api/v1/auth/me')
    expect(callAt(1).url).toBe('/api/v1/bff/me/context')
    expect(s2.authedRole).toBe('student')
    expect(s2.user.name).toBe('马小薯')
    expect(s2.account).toBe('STU12345')
    expect(s2.hasSessionHint).toBe(true)
    // 退出：清空账号与提示；再刷新后 bootstrap 不请求 /me
    s2.logout()
    expect(s2.authedRole).toBe('')
    expect(s2.account).toBe('')
    expect(s2.hasSessionHint).toBe(false)
    expect(sessionStorage.getItem(AUTH_ACCOUNT_STORAGE_KEY)).toBeNull()
    expect(localStorage.getItem(SESSION_HINT_STORAGE_KEY)).toBeNull()
    fetchMock.mockClear()
    const s3 = freshSession()
    await bootstrapAuth()
    expect(fetchMock).not.toHaveBeenCalled()
    expect(s3.authedRole).toBe('')
    expect(s3.pendingSetupRole).toBe('')
  })

  it('首次设密后刷新：hint + /me mustChangePassword=true 仍恢复 pending/account，改密后 signIn 清 pending 并保留 hint', async () => {
    const s1 = freshSession()
    expect(s1.beginFirstPasswordSetup('teacher', 'TEA12345')).toBe(true)
    expect(sessionStorage.getItem(PENDING_SETUP_STORAGE_KEY)).toBe('teacher')
    expect(sessionStorage.getItem(AUTH_ACCOUNT_STORAGE_KEY)).toBe('TEA12345')
    expect(localStorage.getItem(SESSION_HINT_STORAGE_KEY)).toBe('1')
    const s2 = freshSession()
    expect(s2.authedRole).toBe('')
    expect(s2.pendingSetupRole).toBe('')
    expect(s2.account).toBe('TEA12345')
    expect(s2.hasSessionHint).toBe(true)
    fetchMock.mockResolvedValueOnce(okEnvelope({ role: 'teacher', account: 'TEA12345', mustChangePassword: true }))
    await bootstrapAuth()
    expect(s2.authedRole).toBe('')
    expect(s2.pendingSetupRole).toBe('teacher')
    expect(s2.account).toBe('TEA12345')
    expect(s2.hasSessionHint).toBe(true)
    expect(sessionStorage.getItem(PENDING_SETUP_STORAGE_KEY)).toBe('teacher')
    // 首次设密成功：signIn(role, account) 清 pending、写 authed/account/hint
    expect(s2.signIn('teacher', 'TEA12345')).toBe(true)
    expect(s2.authedRole).toBe('teacher')
    expect(s2.pendingSetupRole).toBe('')
    expect(s2.account).toBe('TEA12345')
    expect(s2.hasSessionHint).toBe(true)
    expect(sessionStorage.getItem(PENDING_SETUP_STORAGE_KEY)).toBeNull()
    expect(sessionStorage.getItem(AUTHED_STORAGE_KEY)).toBe('teacher')
  })
})

const DummyPage = defineComponent({ template: '<div />' })
function makeMemoryRouter() {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', name: 'site-home', component: DummyPage },
      { path: '/login', name: 'login', component: DummyPage },
      { path: '/account-setup', name: 'account-setup', component: DummyPage },
      { path: '/student/home', name: 'student-home', component: DummyPage },
      { path: '/teacher/home', name: 'teacher-home', component: DummyPage },
      { path: '/parent/home', name: 'parent-home', component: DummyPage },
      { path: '/admin/dashboard', name: 'admin-dashboard', component: DummyPage },
      { path: '/:pathMatch(.*)*', name: 'not-found', component: DummyPage }
    ]
  })
}
function makePinia() {
  const pinia = createPinia()
  setActivePinia(pinia)
  const session = useSession(pinia as any)
  return { pinia, session }
}
async function mountSetup(pinia: any, query: Record<string, string>) {
  const router = makeMemoryRouter()
  await router.push({ path: '/account-setup', query })
  await router.isReady()
  const wrapper = mount(AccountSetupView, { global: { plugins: [pinia, router] } })
  await flushPromises()
  return { wrapper, router }
}
async function mountLogin(pinia: any, query: Record<string, string>) {
  const router = makeMemoryRouter()
  await router.push({ path: '/login', query })
  await router.isReady()
  const wrapper = mount(LoginView, { global: { plugins: [pinia, router] } })
  await flushPromises()
  return { wrapper, router }
}

describe('正式模式 AccountSetupView：阻断页 / 预填 / 共享校验 / session 同步', () => {
  it('allowed=false：不渲染表单/输入、不发任何请求，阻断卡与标题无“已验证/已通过初始密码验证”，返回登录带 role', async () => {
    const { pinia } = makePinia()
    const { wrapper } = await mountSetup(pinia, { role: 'student', first: '1' })
    expect(fetchMock).not.toHaveBeenCalled()
    expect(wrapper.find('form').exists()).toBe(false)
    expect(wrapper.find('#setup-account').exists()).toBe(false)
    expect(wrapper.find('#setup-password').exists()).toBe(false)
    const text = wrapper.text()
    expect(text).toContain('需要先验证身份')
    expect(text).toContain('此页面仅对已通过登录验证的用户开放。')
    expect(text).not.toContain('已验证')
    expect(text).not.toContain('已通过初始密码验证')
    expect(wrapper.find('.setup-back').text()).toContain('返回登录')
    expect(wrapper.find('.setup-back').attributes('href')).toBe('/login?role=student')
    expect(wrapper.find('.setup-blocked-btn').text()).toBe('返回登录')
    expect(wrapper.find('.setup-blocked-btn').attributes('href')).toBe('/login?role=student')
  })

  it('allowed=false 且已登录：顶部返回链接与阻断卡按钮均回自己的工作台；非法 role 仍给合理默认', async () => {
    const { pinia, session } = makePinia()
    session.signIn('teacher', 'TEA12345')
    const { wrapper } = await mountSetup(pinia, { role: 'student', from: 'account' })
    expect(fetchMock).not.toHaveBeenCalled()
    expect(wrapper.find('form').exists()).toBe(false)
    expect(wrapper.find('.setup-back').text()).toContain('返回工作台')
    expect(wrapper.find('.setup-back').attributes('href')).toBe('/teacher/home')
    expect(wrapper.find('.setup-blocked-btn').text()).toBe('返回工作台')
    expect(wrapper.find('.setup-blocked-btn').attributes('href')).toBe('/teacher/home')
    const second = await mountSetup(pinia, { role: 'bogus', from: 'account' })
    expect(second.wrapper.find('.setup-back').attributes('href')).toBe('/teacher/home')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('已登录访问 first=1（含 from=account）：阻断页、无表单、不调 fetchProfile、保持登录并回自己工作台', async () => {
    const { pinia, session } = makePinia()
    session.signIn('teacher', 'TEA12345')
    const queries = [
      { role: 'teacher', first: '1' },
      { role: 'teacher', from: 'account', first: '1' }
    ]
    for (const query of queries) {
      const { wrapper } = await mountSetup(pinia, query)
      await flushPromises()
      expect(fetchMock).not.toHaveBeenCalled()
      expect(wrapper.find('form').exists()).toBe(false)
      expect(wrapper.find('#setup-account').exists()).toBe(false)
      expect(wrapper.find('.setup-blocked').exists()).toBe(true)
      expect(wrapper.text()).toContain('需要先验证身份')
      expect(wrapper.find('.setup-back').text()).toContain('返回工作台')
      expect(wrapper.find('.setup-back').attributes('href')).toBe('/teacher/home')
      expect(wrapper.find('.setup-blocked-btn').text()).toBe('返回工作台')
      expect(wrapper.find('.setup-blocked-btn').attributes('href')).toBe('/teacher/home')
      expect(session.authedRole).toBe('teacher')
      expect(session.account).toBe('TEA12345')
      expect(session.hasSessionHint).toBe(true)
      wrapper.unmount()
    }
  })

  it('生产 from=account：预填 session.account + /me name、不清空账号；提交后 setAccount 保持登录与 hint', async () => {
    const { pinia, session } = makePinia()
    session.signIn('student', 'STU_SAVED')
    fetchMock.mockResolvedValueOnce(okEnvelope({ role: 'student', name: '马小薯', account: 'STU_PROFILE', mustChangePassword: false }))
    fetchMock.mockResolvedValueOnce(okEnvelope({ ok: true }))
    const { wrapper, router } = await mountSetup(pinia, { role: 'student', from: 'account' })
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
    expect(String(fetchMock.mock.calls[0][0])).toBe('/api/v1/auth/me')
    expect((wrapper.find('#setup-account').element as HTMLInputElement).value).toBe('STU_SAVED')
    expect((wrapper.find('#setup-name').element as HTMLInputElement).value).toBe('马小薯')
    await wrapper.find('#setup-account').setValue('STU_NEW')
    await wrapper.find('#setup-name').setValue('马小薯新')
    await wrapper.find('form').trigger('submit')
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2))
    const call = fetchMock.mock.calls[1] as any[]
    expect(String(call[0])).toBe('/api/v1/auth/account')
    expect(JSON.parse(String(call[1].body))).toEqual({ role: 'student', account: 'STU_NEW', name: '马小薯新' })
    await vi.waitFor(() => expect(router.currentRoute.value.path).toBe('/student/home'))
    expect(session.authedRole).toBe('student')
    expect(session.account).toBe('STU_NEW')
    expect(session.hasSessionHint).toBe(true)
    expect(sessionStorage.getItem(AUTH_ACCOUNT_STORAGE_KEY)).toBe('STU_NEW')
    expect(localStorage.getItem(SESSION_HINT_STORAGE_KEY)).toBe('1')
  })

  it('D-19 生产 from=account：账号可留空（提示与 aria-describedby 关联），非空非法仍拦截；清空提交成功且保留 session.account', async () => {
    const { pinia, session } = makePinia()
    session.signIn('teacher', 'TEA12345')
    fetchMock.mockResolvedValueOnce(okEnvelope({ role: 'teacher', name: '王老师', account: 'TEA12345', mustChangePassword: false }))
    fetchMock.mockResolvedValueOnce(okEnvelope({ ok: true }))
    const { wrapper, router } = await mountSetup(pinia, { role: 'teacher', from: 'account' })
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
    expect((wrapper.find('#setup-account').element as HTMLInputElement).value).toBe('TEA12345')
    // 账号留空提示、字段关联与页面 lead/步骤文案
    const hint = wrapper.find('#setup-account-hint')
    expect(hint.exists()).toBe(true)
    expect(hint.text()).toContain('账号留空表示保持当前账号')
    expect(wrapper.find('#setup-account').attributes('aria-describedby') || '').toContain('setup-account-hint')
    expect(wrapper.find('.setup-lead').text()).toContain('账号留空表示保持当前账号，密码留空表示保持原密码不变')
    expect(wrapper.find('.setup-steps').text()).toContain('账号留空表示保持当前账号')
    expect(wrapper.find('.setup-steps').text()).toContain('密码留空表示保持原密码不变')
    // 非空非法账号仍前端拦截，不发请求
    await wrapper.find('#setup-account').setValue('ab')
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(wrapper.find('#setup-account-error').text()).toContain('账号至少需要 3 个字符。')
    expect(wrapper.find('#setup-account').attributes('aria-invalid')).toBe('true')
    expect(wrapper.find('#setup-account').attributes('aria-describedby') || '').toContain('setup-account-error')
    expect(wrapper.find('#setup-account').attributes('aria-describedby') || '').toContain('setup-account-hint')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    // 清空账号 + 修改显示名提交：account 发送空串，账号沿用 session.account，显示名照常同步
    await wrapper.find('#setup-account').setValue('')
    await wrapper.find('#setup-name').setValue('王老师新')
    await wrapper.find('form').trigger('submit')
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2))
    const call = fetchMock.mock.calls[1] as any[]
    expect(String(call[0])).toBe('/api/v1/auth/account')
    expect(JSON.parse(String(call[1].body))).toEqual({ role: 'teacher', account: '', name: '王老师新' })
    await vi.waitFor(() => expect(router.currentRoute.value.path).toBe('/teacher/home'))
    expect(session.authedRole).toBe('teacher')
    expect(session.account).toBe('TEA12345')
    expect(session.user.name).toBe('王老师新')
    expect(session.hasSessionHint).toBe(true)
    expect(sessionStorage.getItem(AUTH_ACCOUNT_STORAGE_KEY)).toBe('TEA12345')
    expect(wrapper.find('#setup-account-error').exists()).toBe(false)
  })

  it('D-19 生产 from=account：账号留空并改密码时提交 account:"" 与 password，成功后保留 session.account', async () => {
    const { pinia, session } = makePinia()
    session.signIn('student', 'STU_SAVED')
    fetchMock.mockResolvedValueOnce(okEnvelope({ role: 'student', name: '马小薯', account: 'STU_SAVED', mustChangePassword: false }))
    fetchMock.mockResolvedValueOnce(okEnvelope({ ok: true }))
    const { wrapper, router } = await mountSetup(pinia, { role: 'student', from: 'account' })
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
    await wrapper.find('#setup-account').setValue(' ')
    await wrapper.find('#setup-current-password').setValue('Current#Pass2026')
    await wrapper.find('#setup-password').setValue(STRONG)
    await wrapper.find('#setup-confirm').setValue(STRONG)
    await wrapper.find('form').trigger('submit')
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2))
    const call = fetchMock.mock.calls[1] as any[]
    expect(String(call[0])).toBe('/api/v1/auth/account')
    const body = JSON.parse(String(call[1].body))
    expect(body).toEqual({
      role: 'student', account: '', name: '马小薯', password: STRONG, currentPassword: 'Current#Pass2026'
    })
    expect(body.confirmPassword).toBeUndefined()
    await vi.waitFor(() => expect(router.currentRoute.value.path).toBe('/student/home'))
    expect(session.account).toBe('STU_SAVED')
    expect(session.authedRole).toBe('student')
    expect(session.hasSessionHint).toBe(true)
  })

  it('生产 from=account 且 session.account 为空：回退 fetchProfile 返回的 account', async () => {
    const { pinia, session } = makePinia()
    session.signIn('student')
    expect(session.account).toBe('')
    fetchMock.mockResolvedValueOnce(okEnvelope({ role: 'student', name: '马小薯', account: 'STU_PROFILE', mustChangePassword: false }))
    const { wrapper } = await mountSetup(pinia, { role: 'student', from: 'account' })
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
    expect((wrapper.find('#setup-account').element as HTMLInputElement).value).toBe('STU_PROFILE')
    expect((wrapper.find('#setup-name').element as HTMLInputElement).value).toBe('马小薯')
  })

  it('生产 first=1 且 /me 无 name：教师/家长/管理员回填各自默认名，不会取到学生显示名', async () => {
    const cases = [
      ['teacher', '老师'],
      ['parent', '家长'],
      ['admin', '管理员']
    ] as const
    for (const [role, expectedName] of cases) {
      localStorage.clear()
      sessionStorage.clear()
      resetClientForTests()
      fetchMock.mockClear()
      const { pinia, session } = makePinia()
      expect(session.beginFirstPasswordSetup(role, role.toUpperCase() + '_SAVED')).toBe(true)
      // /me 缺 name：fetchProfile 返回 null，只能使用角色默认显示名兜底
      fetchMock.mockResolvedValueOnce(okEnvelope({ role, mustChangePassword: true }))
      const { wrapper } = await mountSetup(pinia, { role, first: '1' })
      await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
      await flushPromises()
      const nameValue = (wrapper.find('#setup-name').element as HTMLInputElement).value
      expect(nameValue).toBe(expectedName)
      expect(nameValue).not.toBe('同学')
      expect(nameValue).not.toBe('马小薯')
      wrapper.unmount()
    }
  })

  it('生产 first=1：account 留空必须新填；共享 validateNewPassword 拦截黑名单与不一致；成功后 signIn 清 pending 并写 account/hint', async () => {
    const { pinia, session } = makePinia()
    session.beginFirstPasswordSetup('student', 'STU_SAVED')
    session.setDisplayName('student', '马小薯')
    fetchMock.mockResolvedValueOnce(okEnvelope({ role: 'student', name: '马小薯', account: 'STU_SAVED', mustChangePassword: true }))
    fetchMock.mockResolvedValueOnce(okEnvelope({ ok: true }))
    fetchMock.mockResolvedValueOnce(okEnvelope({ student: { className: '七年级2班' } }))
    const { wrapper, router } = await mountSetup(pinia, { role: 'student', first: '1' })
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
    expect(fetchMock.mock.calls[0][0]).toBe('/api/v1/auth/me')
    expect((wrapper.find('#setup-account').element as HTMLInputElement).value).toBe('')
    expect((wrapper.find('#setup-name').element as HTMLInputElement).value).toBe('马小薯')
    // D-19：首次设置页不提供“账号留空保持当前账号”提示，空账号必须被拦截
    expect(wrapper.find('#setup-account-hint').exists()).toBe(false)
    expect(wrapper.find('#setup-account').attributes('aria-describedby') || '').not.toContain('setup-account-hint')
    await wrapper.find('#setup-password').setValue(STRONG)
    await wrapper.find('#setup-confirm').setValue(STRONG)
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(wrapper.find('#setup-account-error').text()).toContain('账号至少需要 3 个字符。')
    expect(wrapper.find('#setup-account').attributes('aria-invalid')).toBe('true')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    await wrapper.find('#setup-account').setValue('STU_NEW')
    await wrapper.find('#setup-password').setValue('123456')
    await wrapper.find('#setup-confirm').setValue('123456')
    await wrapper.find('form').trigger('submit')
    await vi.waitFor(() => expect(wrapper.find('#setup-password-error').exists()).toBe(true))
    expect(wrapper.find('#setup-password-error').text()).toContain('初始密码')
    expect(wrapper.find('#setup-password').attributes('aria-invalid')).toBe('true')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    await wrapper.find('#setup-password').setValue(STRONG)
    await wrapper.find('#setup-confirm').setValue(STRONG2)
    await wrapper.find('form').trigger('submit')
    await vi.waitFor(() => expect(wrapper.find('#setup-confirm-error').exists()).toBe(true))
    expect(wrapper.find('#setup-confirm-error').text()).toContain('不一致')
    expect(wrapper.find('#setup-confirm').attributes('aria-invalid')).toBe('true')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    await wrapper.find('#setup-confirm').setValue(STRONG)
    await wrapper.find('form').trigger('submit')
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3))
    const call = fetchMock.mock.calls[1] as any[]
    expect(String(call[0])).toBe('/api/v1/auth/first-password')
    expect(JSON.parse(String(call[1].body))).toEqual({ role: 'student', account: 'STU_NEW', name: '马小薯', password: STRONG })
    expect(String(fetchMock.mock.calls[2][0])).toBe('/api/v1/bff/me/context')
    await vi.waitFor(() => expect(router.currentRoute.value.path).toBe('/student/home'))
    expect(session.authedRole).toBe('student')
    expect(session.pendingSetupRole).toBe('')
    expect(session.account).toBe('STU_NEW')
    expect(session.hasSessionHint).toBe(true)
    expect(sessionStorage.getItem(AUTHED_STORAGE_KEY)).toBe('student')
    expect(sessionStorage.getItem(PENDING_SETUP_STORAGE_KEY)).toBeNull()
  })

  it('from=account 遇到 /me 401：静默清理会话并回退阻断页，不预填、不触发全局回调', async () => {
    let unauthorizedHits = 0
    const off = onUnauthorized(() => { unauthorizedHits += 1 })
    const { pinia, session } = makePinia()
    session.signIn('student', 'STU_SAVED')
    fetchMock.mockResolvedValueOnce(jsonResponse(401, { code: 'MPE-02-002', message: '登录已过期' }))
    const { wrapper } = await mountSetup(pinia, { role: 'student', from: 'account' })
    await vi.waitFor(() => expect(wrapper.find('form').exists()).toBe(false))
    await vi.waitFor(() => expect(wrapper.find('.setup-blocked').exists()).toBe(true))
    await flushPromises()
    off()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(String(fetchMock.mock.calls[0][0])).toBe('/api/v1/auth/me')
    expect(unauthorizedHits).toBe(0)
    expect(wrapper.find('#setup-account').exists()).toBe(false)
    expect(wrapper.text()).toContain('需要先验证身份')
    expect(wrapper.find('.setup-back').text()).toContain('返回登录')
    expect(wrapper.find('.setup-back').attributes('href')).toBe('/login?role=student')
    expect(session.authedRole).toBe('')
    expect(session.pendingSetupRole).toBe('')
    expect(session.account).toBe('')
    expect(session.hasSessionHint).toBe(false)
    expect(localStorage.getItem(SESSION_HINT_STORAGE_KEY)).toBeNull()
    expect(sessionStorage.getItem(AUTH_ACCOUNT_STORAGE_KEY)).toBeNull()
    expect(sessionStorage.getItem(AUTHED_STORAGE_KEY)).toBeNull()
  })
})

describe('正式模式 LoginView：登录成功写入 session 并跳转', () => {
  it('first-login：写入 pending/account/hint 并跳转 account-setup?first=1', async () => {
    const { pinia, session } = makePinia()
    fetchMock.mockResolvedValueOnce(okEnvelope({ role: 'student', name: '马小薯', account: 'STU_SERVER', mustChangePassword: true }))
    const { wrapper, router } = await mountLogin(pinia, { role: 'student' })
    await wrapper.find('#login-account').setValue('STU_INPUT')
    await wrapper.find('#login-password').setValue('123456')
    await wrapper.find('form').trigger('submit')
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
    await vi.waitFor(() => expect(router.currentRoute.value.path).toBe('/account-setup'))
    const call = fetchMock.mock.calls[0] as any[]
    expect(String(call[0])).toBe('/api/v1/auth/login')
    expect(JSON.parse(String(call[1].body))).toEqual({ role: 'student', account: 'STU_INPUT', password: '123456' })
    expect(router.currentRoute.value.query).toMatchObject({ role: 'student', first: '1' })
    expect(session.authedRole).toBe('')
    expect(session.pendingSetupRole).toBe('student')
    expect(session.account).toBe('STU_SERVER')
    expect(session.hasSessionHint).toBe(true)
    expect(localStorage.getItem(SESSION_HINT_STORAGE_KEY)).toBe('1')
  })

  it('正常登录：signIn 写入 authed/account/hint，显示名更新并回工作台', async () => {
    const { pinia, session } = makePinia()
    fetchMock.mockResolvedValueOnce(okEnvelope({ role: 'teacher', name: '王老师', mustChangePassword: false }))
    const { wrapper, router } = await mountLogin(pinia, { role: 'teacher' })
    await wrapper.find('#login-account').setValue('TEA_INPUT')
    await wrapper.find('#login-password').setValue('pw-strong')
    await wrapper.find('form').trigger('submit')
    await vi.waitFor(() => expect(router.currentRoute.value.path).toBe('/teacher/home'))
    expect(session.authedRole).toBe('teacher')
    expect(session.account).toBe('TEA_INPUT')
    expect(session.hasSessionHint).toBe(true)
    expect(session.user.name).toBe('王老师')
    expect(sessionStorage.getItem(AUTH_ACCOUNT_STORAGE_KEY)).toBe('TEA_INPUT')
  })
})
