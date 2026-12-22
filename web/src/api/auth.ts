import type { AuthRole } from '@/data/accounts'
import { isAuthRole } from '@/data/accounts'
import { useSession } from '@/stores/session'
import { ApiException, newIdempotencyKey } from '@/api/client'
import { httpGet, httpPost } from '@/api/http'

export { onUnauthorized } from '@/api/client'

export type AuthField = 'account' | 'name' | 'password' | 'confirm'

export interface AuthLoginResult {
  status: 'ok' | 'first-login' | 'bad' | 'missing'
  name?: string
  message?: string
}

export interface AuthOpResult {
  ok: boolean
  message?: string
  field?: AuthField
}

export interface AuthChangePasswordPayload {
  account: string
  name: string
  password: string
  confirmPassword?: string
}

export interface AuthUpdateAccountPayload {
  account: string
  name: string
  password?: string
  currentPassword?: string
  confirmPassword?: string
}

export interface DemoAccountInfo {
  role: AuthRole
  label: string
  account: string
  password: string
  name: string
}

export interface AuthProvider {
  isDemo: boolean
  demoAccounts: DemoAccountInfo[]
  loadDemoAccounts(): Promise<DemoAccountInfo[]>
  login(role: AuthRole, account: string, password: string): Promise<AuthLoginResult>
  changePassword(role: AuthRole, payload: AuthChangePasswordPayload): Promise<AuthOpResult>
  updateAccount(role: AuthRole, payload: AuthUpdateAccountPayload): Promise<AuthOpResult>
  fetchProfile(role: AuthRole): Promise<{ name: string } | null>
  logout(): Promise<void>
}

// 演示账号缓存只在演示 / 开发构建中通过动态 import 载入 demoAccounts.ts；正式构建不会生成该 chunk。
let demoAccountsCache: DemoAccountInfo[] = []

export async function loadDemoAccounts(): Promise<DemoAccountInfo[]> {
  if (__DEMO_MODE__) {
    const mod = await import('@/utils/demoAccounts')
    demoAccountsCache = mod.DEMO_ACCOUNT_LIST.map(function (a) {
      return { role: a.role, label: a.label, account: a.account, password: a.password, name: a.name }
    })
  }
  return demoAccountsCache
}

function isAuthField(value: unknown): value is AuthField {
  return value === 'account' || value === 'name' || value === 'password' || value === 'confirm'
}

function opResultFromError(e: unknown): AuthOpResult {
  if (e && typeof e === 'object') {
    const err = e as { name?: unknown; message?: unknown; field?: unknown }
    const msg = typeof err.message === 'string' && err.message ? err.message : '保存失败，请稍后重试。'
    if (err.name === 'LocalAuthValidationError') {
      const out: AuthOpResult = { ok: false, message: msg }
      if (isAuthField(err.field)) out.field = err.field
      else if (msg.indexOf('密码') !== -1) out.field = msg.indexOf('两次') !== -1 ? 'confirm' : 'password'
      else if (msg.indexOf('账号') !== -1) out.field = 'account'
      else if (msg.indexOf('名称') !== -1 || msg.indexOf('姓名') !== -1) out.field = 'name'
      return out
    }
    if (err.name === 'LocalAuthStorageError') return { ok: false, message: msg }
  }
  return { ok: false, message: '保存失败，请稍后重试。' }
}

function apiOpError(e: unknown): AuthOpResult {
  if (e instanceof ApiException) {
    const msg = /[\u4e00-\u9fff]/.test(e.message || '') ? e.message : (e.userMessage || '保存失败，请稍后重试。')
    const out: AuthOpResult = { ok: false, message: msg }
    if (isAuthField(e.field)) out.field = e.field
    return out
  }
  return { ok: false, message: '保存失败，请稍后重试。' }
}

async function realLogin(role: AuthRole, account: string, password: string): Promise<AuthLoginResult> {
  try {
    const res = await httpPost<{ role?: string; name?: string; mustChangePassword?: boolean }>(
      '/v1/auth/login',
      { role: role, account: account, password: password },
      { idempotencyKey: newIdempotencyKey('login'), suppressUnauthorized: true }
    )
    const data = res && res.data ? res.data : {}
    await loadSessionContext(role)
    if (data.mustChangePassword) return { status: 'first-login', name: typeof data.name === 'string' ? data.name : undefined }
    return { status: 'ok', name: typeof data.name === 'string' ? data.name : undefined }
  } catch (e) {
    if (e instanceof ApiException) {
      if (e.code === 'MPE-05-404') return { status: 'missing', message: '未找到该端的登录账号，请确认所属端或联系学校管理员。' }
      if (e.code === 'MPE-02-002' || e.code === 'MPE-02-001') return { status: 'bad', message: '账号或密码不正确，请重试。' }
      const msg = /[\u4e00-\u9fff]/.test(e.message || '') ? e.message : (e.userMessage || '登录校验没有完成，请稍后重试。')
      return { status: 'bad', message: msg }
    }
    return { status: 'bad', message: '登录校验没有完成，请稍后重试。' }
  }
}

/** 正式模式登录/刷新后把教师班级、家长孩子写入会话；失败不阻断登录，业务页仍可显示空态。 */
export async function loadSessionContext(role: AuthRole): Promise<void> {
  if (__USE_MOCK__ || __DEMO_MODE__) return
  try {
    const res = await httpGet<any>('/v1/bff/me/context', {}, { suppressUnauthorized: true })
    if (res && res.data) useSession().hydrateContext(role, res.data)
  } catch (e) { /* 不阻断登录；由业务页错误/空态处理 */ }
}

export const authProvider: AuthProvider = {
  isDemo: __DEMO_MODE__,
  get demoAccounts(): DemoAccountInfo[] { return demoAccountsCache },
  loadDemoAccounts: loadDemoAccounts,

  async login(role: AuthRole, account: string, password: string): Promise<AuthLoginResult> {
    if (!isAuthRole(role)) return { status: 'bad', message: '不支持的账号身份。' }
    if (__DEMO_MODE__) {
      const acc = account.trim()
      if (!acc || !password) return { status: 'bad', message: '请输入账号和密码。' }
      try {
        const localAuth = await import('@/utils/localAuth')
        const result = await localAuth.verifyLocalAccount(role, acc, password)
        if (result === 'missing') return { status: 'missing', message: '未找到该端的登录账号，请确认所属端或联系学校管理员。' }
        if (result !== 'ok') return { status: 'bad', message: '账号或密码不正确，请重试。' }
        const saved = await localAuth.readLocalAccount(role)
        const first = !localAuth.hasCustomLocalAccount(role)
        const out: AuthLoginResult = { status: first ? 'first-login' : 'ok' }
        if (saved && saved.name) out.name = saved.name
        return out
      } catch (e) {
        return { status: 'bad', message: '登录校验没有完成，请稍后重试。' }
      }
    }
    return realLogin(role, account, password)
  },

  async changePassword(role: AuthRole, payload: AuthChangePasswordPayload): Promise<AuthOpResult> {
    if (!isAuthRole(role)) return { ok: false, message: '不支持的账号身份。', field: 'account' }
    if (__DEMO_MODE__) {
      try {
        const localAuth = await import('@/utils/localAuth')
        const confirm = payload.confirmPassword === undefined ? payload.password : payload.confirmPassword
        const pwErr = localAuth.passwordRuleError(payload.password, confirm)
        if (pwErr) return { ok: false, field: pwErr.field, message: pwErr.message }
        await localAuth.saveLocalAccount(role, payload.account, payload.name, payload.password)
        return { ok: true }
      } catch (e) {
        return opResultFromError(e)
      }
    }
    try {
      await httpPost(
        '/v1/auth/first-password',
        { role: role, account: payload.account, name: payload.name, password: payload.password },
        { idempotencyKey: newIdempotencyKey('first-password') }
      )
      return { ok: true }
    } catch (e) {
      return apiOpError(e)
    }
  },

  async updateAccount(role: AuthRole, payload: AuthUpdateAccountPayload): Promise<AuthOpResult> {
    if (!isAuthRole(role)) return { ok: false, message: '不支持的账号身份。', field: 'account' }
    if (__DEMO_MODE__) {
      try {
        const localAuth = await import('@/utils/localAuth')
        const newPassword = typeof payload.password === 'string' ? payload.password : ''
        const confirm = typeof payload.confirmPassword === 'string' ? payload.confirmPassword : ''
        const changing = newPassword.length > 0 || confirm.length > 0
        if (changing) {
          const pwErr = localAuth.passwordRuleError(newPassword, confirm)
          if (pwErr) return { ok: false, field: pwErr.field, message: pwErr.message }
        }
        if (changing) await localAuth.updateLocalAccount(role, payload.account, payload.name, newPassword)
        else await localAuth.updateLocalAccount(role, payload.account, payload.name)
        return { ok: true }
      } catch (e) {
        return opResultFromError(e)
      }
    }
    const body: Record<string, unknown> = { role: role, account: payload.account, name: payload.name }
    if (typeof payload.password === 'string' && payload.password.length > 0) body.password = payload.password
    if (typeof payload.currentPassword === 'string' && payload.currentPassword.length > 0) body.currentPassword = payload.currentPassword
    try {
      await httpPost('/v1/auth/account', body, { idempotencyKey: newIdempotencyKey('account') })
      return { ok: true }
    } catch (e) {
      return apiOpError(e)
    }
  },

  async fetchProfile(role: AuthRole): Promise<{ name: string } | null> {
    if (!isAuthRole(role)) return null
    if (__DEMO_MODE__) {
      try {
        const localAuth = await import('@/utils/localAuth')
        const saved = await localAuth.readLocalAccount(role)
        return saved ? { name: saved.name } : null
      } catch (e) {
        return null
      }
    }
    try {
      const res = await httpGet<{ role?: string; name?: string }>('/v1/auth/me', {}, { suppressUnauthorized: true })
      const data = res && res.data ? res.data : null
      if (data && data.role === role && typeof data.name === 'string' && data.name) return { name: data.name }
      return null
    } catch (e) {
      return null
    }
  },

  async logout(): Promise<void> {
    if (__DEMO_MODE__) return
    try {
      await httpPost('/v1/auth/logout', {}, { idempotencyKey: newIdempotencyKey('logout'), suppressUnauthorized: true })
    } catch (e) { /* 退出接口失败也必须清理本地会话 */ }
  }
}

// 启动引导：
// - 本地体验模式：session store 已从 sessionStorage 恢复并校验 mpe-child，无需请求；
// - 正式模式：先 GET /v1/auth/me，成功才 hydrateAuth(role, name)，401 / 无会话 / 失败一律清空保持未登录。
export async function bootstrapAuth(): Promise<void> {
  const session = useSession()
  if (__DEMO_MODE__) return
  try {
    const res = await httpGet<{ role?: string; name?: string; mustChangePassword?: boolean }>('/v1/auth/me', {}, { suppressUnauthorized: true })
    const data = res && res.data ? res.data : null
    if (data && isAuthRole(data.role)) {
      if (data.mustChangePassword) session.beginFirstPasswordSetup(data.role)
      else {
        session.hydrateAuth(data.role, typeof data.name === 'string' ? data.name : undefined)
        await loadSessionContext(data.role)
      }
    } else {
      session.logout()
    }
  } catch (e) {
    session.logout()
  }
}

// 统一登出：先 await provider.logout()，再同步清理本地会话（无论接口成败）。
export async function appLogout(): Promise<void> {
  const session = useSession()
  try {
    await authProvider.logout()
  } catch (e) { /* 忽略退出接口异常，仍清理本地会话 */ }
  finally {
    session.logout()
  }
}
