import type { AuthRole } from '@/data/accounts'
import { isAuthRole } from '@/data/accounts'
import { useSession } from '@/stores/session'
import { ApiException, newIdempotencyKey } from '@/api/client'
import { httpGet, httpPost } from '@/api/http'
import { validateNewPassword } from '@/utils/passwordRules'

export { onUnauthorized } from '@/api/client'

export type AuthField = 'account' | 'name' | 'password' | 'confirm'

export interface AuthLoginResult {
  status: 'ok' | 'first-login' | 'bad' | 'missing'
  name?: string
  account?: string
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
  // D-19：账号设置页账号可留空（表示保持当前账号）；首次设置仍使用 AuthChangePasswordPayload 的必填 account。
  account?: string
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
  fetchProfile(role: AuthRole): Promise<{ name: string; account?: string } | null>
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

// 服务端只返回中文 message 或本地校验缺 field 时，按文案推断应聚焦的字段。
function inferAuthField(message: string): AuthField | undefined {
  if (message.indexOf('两次') !== -1 || message.indexOf('确认') !== -1) return 'confirm'
  if (message.indexOf('密码') !== -1) return 'password'
  if (message.indexOf('账号') !== -1) return 'account'
  if (message.indexOf('名称') !== -1 || message.indexOf('姓名') !== -1) return 'name'
  return undefined
}

function opResultFromError(e: unknown): AuthOpResult {
  if (e && typeof e === 'object') {
    const err = e as { name?: unknown; message?: unknown; field?: unknown }
    const msg = typeof err.message === 'string' && err.message ? err.message : '保存失败，请稍后重试。'
    if (err.name === 'LocalAuthValidationError') {
      const out: AuthOpResult = { ok: false, message: msg }
      if (isAuthField(err.field)) out.field = err.field
      else {
        const inferred = inferAuthField(msg)
        if (inferred) out.field = inferred
      }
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
    else {
      const inferred = inferAuthField(msg)
      if (inferred) out.field = inferred
    }
    return out
  }
  return { ok: false, message: '保存失败，请稍后重试。' }
}

async function realLogin(role: AuthRole, account: string, password: string): Promise<AuthLoginResult> {
  try {
    const res = await httpPost<{ role?: string; name?: string; account?: string; mustChangePassword?: boolean }>(
      '/v1/auth/login',
      { role: role, account: account, password: password },
      { idempotencyKey: newIdempotencyKey('login'), suppressUnauthorized: true }
    )
    const data = res && res.data ? res.data : {}
    const loggedInAccount = typeof data.account === 'string' && data.account.trim() ? data.account.trim() : account.trim()
    const name = typeof data.name === 'string' ? data.name : undefined
    if (data.mustChangePassword) return { status: 'first-login', name: name, account: loggedInAccount }
    await loadSessionContext(role)
    return { status: 'ok', name: name, account: loggedInAccount }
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
        const out: AuthLoginResult = { status: first ? 'first-login' : 'ok', account: (saved && saved.account) || acc }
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
    const nextPassword = typeof payload.password === 'string' ? payload.password : ''
    const confirm = payload.confirmPassword === undefined ? nextPassword : (typeof payload.confirmPassword === 'string' ? payload.confirmPassword : '')
    const pwErr = await validateNewPassword(nextPassword, confirm)
    if (pwErr) return { ok: false, field: pwErr.field, message: pwErr.message }
    try {
      await httpPost(
        '/v1/auth/first-password',
        { role: role, account: payload.account, name: payload.name, password: nextPassword },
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
        const confirm = payload.confirmPassword === undefined ? newPassword : (typeof payload.confirmPassword === 'string' ? payload.confirmPassword : '')
        const changing = newPassword.length > 0 || confirm.length > 0
        if (changing) {
          const pwErr = localAuth.passwordRuleError(newPassword, confirm)
          if (pwErr) return { ok: false, field: pwErr.field, message: pwErr.message }
        }
        if (changing) await localAuth.updateLocalAccount(role, payload.account || '', payload.name, newPassword)
        else await localAuth.updateLocalAccount(role, payload.account || '', payload.name)
        return { ok: true }
      } catch (e) {
        return opResultFromError(e)
      }
    }
    const rawPassword = typeof payload.password === 'string' ? payload.password : ''
    const rawConfirm = typeof payload.confirmPassword === 'string' ? payload.confirmPassword : ''
    const changing = rawPassword.length > 0 || rawConfirm.length > 0
    if (changing) {
      const confirm = payload.confirmPassword === undefined ? rawPassword : rawConfirm
      const pwErr = await validateNewPassword(rawPassword, confirm)
      if (pwErr) return { ok: false, field: pwErr.field, message: pwErr.message }
    }
    // D-19：账号留空/仅空白时发送空字符串 account:''，后端将其视为保持当前登录账号；非空账号仍按输入发送。
    const account = typeof payload.account === 'string' ? payload.account.trim() : ''
    const body: Record<string, unknown> = { role: role, account: account, name: payload.name }
    if (rawPassword.length > 0) body.password = rawPassword
    if (typeof payload.currentPassword === 'string' && payload.currentPassword.length > 0) body.currentPassword = payload.currentPassword
    try {
      await httpPost('/v1/auth/account', body, { idempotencyKey: newIdempotencyKey('account') })
      return { ok: true }
    } catch (e) {
      return apiOpError(e)
    }
  },

  async fetchProfile(role: AuthRole): Promise<{ name: string; account?: string } | null> {
    if (!isAuthRole(role)) return null
    if (__DEMO_MODE__) {
      try {
        const localAuth = await import('@/utils/localAuth')
        const saved = await localAuth.readLocalAccount(role)
        return saved ? { name: saved.name, account: saved.account } : null
      } catch (e) {
        return null
      }
    }
    try {
      const res = await httpGet<{ role?: string; name?: string; account?: string }>('/v1/auth/me', {}, { suppressUnauthorized: true })
      const data = res && res.data ? res.data : null
      if (data && data.role === role && typeof data.name === 'string' && data.name) {
        const out: { name: string; account?: string } = { name: data.name }
        if (typeof data.account === 'string' && data.account.trim()) out.account = data.account.trim()
        return out
      }
      return null
    } catch (e) {
      // 会话过期/无权限：静默清理本地会话（不触发全局 401 跳转），让调用方回退到阻断页；其它错误不动会话。
      if (e instanceof ApiException && (e.code === 'MPE-02-002' || e.code === 'MPE-02-001')) {
        try { useSession().logout() } catch (err) { /* 忽略清理异常 */ }
      }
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
// - 正式模式：仅当本地有“已有会话”提示时才 GET /v1/auth/me；无提示不请求也不打扰。
//   有提示时按 mustChangePassword 承接首次设密或正常登录态；401 / 无会话 / 失败一律清空保持未登录。
export async function bootstrapAuth(): Promise<void> {
  const session = useSession()
  if (__DEMO_MODE__) return
  if (!session.hasSessionHint) return
  try {
    const res = await httpGet<{ role?: string; name?: string; account?: string; mustChangePassword?: boolean }>('/v1/auth/me', {}, { suppressUnauthorized: true })
    const data = res && res.data ? res.data : null
    if (data && isAuthRole(data.role)) {
      const responseAccount = typeof data.account === 'string' && data.account.trim() ? data.account.trim() : ''
      const account = responseAccount || session.account
      const name = typeof data.name === 'string' ? data.name : undefined
      if (data.mustChangePassword === true) session.beginFirstPasswordSetup(data.role, account || undefined)
      else {
        session.hydrateAuth(data.role, name, account || undefined)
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
