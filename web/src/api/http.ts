import type { ApiResponse } from '@/types'

// 错误码：MPE-类别-序号（01 参数 / 02 权限 / 03 业务 / 04 依赖 / 05 系统）
export const ERR = {
  PARAM: 'MPE-01-001',
  FORBIDDEN: 'MPE-02-001',
  UNAUTHORIZED: 'MPE-02-002',
  BUSINESS: 'MPE-03-001',
  QUOTA: 'MPE-03-002',
  DEPENDENCY: 'MPE-04-001',
  AI_DEGRADED: 'MPE-04-002',
  SYSTEM: 'MPE-05-001',
  TIMEOUT: 'MPE-05-002',
  CANCELED: 'MPE-05-003',
  NOT_CONFIGURED: 'MPE-05-004',
  NOT_FOUND: 'MPE-05-404'
} as const

export type AuthErrorField = 'account' | 'name' | 'password' | 'confirm'

export class ApiException extends Error {
  code: string
  traceId: string
  userMessage: string
  field?: string
  /** HTTP 状态码（真实模式非 2xx 抛出时携带；mock 与旧调用方可不传） */
  status?: number
  constructor(code: string, message: string, traceId: string, userMessage?: string, field?: string, status?: number) {
    super(message || code)
    this.name = 'ApiException'
    this.code = code
    this.traceId = traceId || ''
    this.userMessage = userMessage || friendly(code)
    if (field) this.field = field
    if (typeof status === 'number') this.status = status
  }
}

// 面向学生 / 家长的提示：日常中文，不出现术语；两段式「发生了什么 + 可以怎么做」
const FRIENDLY: Record<string, string> = {
  'MPE-01-001': '填写的内容还不完整，请检查后重试。',
  'MPE-02-001': '你暂时没有权限查看这部分内容，如需帮助请联系老师。',
  'MPE-02-002': '登录已过期，请重新登录。',
  'MPE-03-001': '这次操作没能完成，请稍后再试一次。',
  'MPE-03-002': '今日使用次数已达上限，请明天再试。',
  'MPE-04-001': '智能服务暂时忙不过来，我们先用普通方式继续，稍后会自动恢复。',
  'MPE-04-002': '该智能服务暂时不可用，请稍后再试。',
  'MPE-05-001': '网络开小差了，请检查网络后重试。',
  'MPE-05-002': '请求等待时间过长，请稍后重试。',
  'MPE-05-003': '操作已取消，请重新尝试。',
  'MPE-05-004': '该服务暂时还没有完成配置，请联系管理员。',
  'MPE-05-404': '这部分内容还没有准备好，请稍后再来看看。'
}

export function friendly(code: string): string {
  return FRIENDLY[code] || '这次操作没能完成，请稍后再试。'
}

export function makeTraceId(): string {
  const s = Math.random().toString(36).slice(2, 10)
  return 'mpe-' + Date.now().toString(36) + '-' + s
}

// 401 回调：由 main.ts 注册，清理登录态并跳转登录页。
export type UnauthorizedHandler = () => void
const unauthorizedHandlers: UnauthorizedHandler[] = []

export function onUnauthorized(fn: UnauthorizedHandler): () => void {
  if (typeof fn !== 'function') return function () {}
  unauthorizedHandlers.push(fn)
  return function () {
    const i = unauthorizedHandlers.indexOf(fn)
    if (i >= 0) unauthorizedHandlers.splice(i, 1)
  }
}

export function resetUnauthorizedHandlers(): void {
  unauthorizedHandlers.length = 0
}

function notifyUnauthorized(): void {
  const list = unauthorizedHandlers.slice()
  for (let i = 0; i < list.length; i++) {
    try { list[i]() } catch (e) { /* 回调异常不影响错误抛出 */ }
  }
}

export const DEFAULT_TIMEOUT_MS = 15000

export interface HttpRequestOptions {
  timeoutMs?: number
  signal?: AbortSignal
  idempotencyKey?: string
  /** 登录 / 启动校验等接口：401 不触发全局过期跳转回调。 */
  suppressUnauthorized?: boolean
}

function normalizeBase(): string {
  let base = ''
  try { base = String(__API_BASE_URL__ || '') } catch (e) { base = '/api' }
  base = base.trim()
  if (!base) base = '/api'
  return base.replace(/\/+$/, '')
}

function buildQuery(params: Record<string, unknown> | undefined): string {
  if (!params) return ''
  const usp = new URLSearchParams()
  Object.keys(params).sort().forEach(function (key) {
    const value = params[key]
    if (value === undefined || value === null) return
    if (Array.isArray(value)) {
      value.forEach(function (item) { if (item !== undefined && item !== null) usp.append(key, String(item)) })
    } else if (typeof value === 'object') {
      usp.append(key, JSON.stringify(value))
    } else {
      usp.append(key, String(value))
    }
  })
  const q = usp.toString()
  return q ? '?' + q : ''
}

export function buildApiUrl(path: string, params?: Record<string, unknown>): string {
  let p = String(path || '')
  if (!p || p.charAt(0) !== '/') p = '/' + p
  return normalizeBase() + p + buildQuery(params)
}

interface ParsedBody { json: unknown; text: string }

async function readBody(res: Response): Promise<ParsedBody> {
  if (res && typeof (res as any).text === 'function') {
    const text = await res.text()
    if (!text) return { json: null, text: '' }
    try { return { json: JSON.parse(text), text: text } } catch (e) { return { json: null, text: text } }
  }
  if (res && typeof (res as any).json === 'function') {
    try { return { json: await res.json(), text: '' } } catch (e) { return { json: null, text: '' } }
  }
  return { json: null, text: '' }
}

function isAbortError(e: unknown): boolean {
  if (!e || typeof e !== 'object') return false
  const err = e as { name?: string; code?: string; message?: string }
  return err.name === 'AbortError' || err.code === 'ABORT_ERR' || /abort/i.test(String(err.message || ''))
}

function headerTrace(res: Response): string {
  try {
    const h = (res as any).headers
    if (h && typeof h.get === 'function') return String(h.get('x-trace-id') || '')
  } catch (e) { /* 忽略 */ }
  return ''
}

async function request<T>(
  method: 'GET' | 'POST',
  path: string,
  params: Record<string, unknown> | undefined,
  body: Record<string, unknown> | undefined,
  options: HttpRequestOptions = {}
): Promise<ApiResponse<T>> {
  const url = method === 'GET' ? buildApiUrl(path, params) : buildApiUrl(path)
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null
  const external = options.signal
  const timeoutMs = options.timeoutMs === undefined ? DEFAULT_TIMEOUT_MS : options.timeoutMs
  let timedOut = false
  let timer: ReturnType<typeof setTimeout> | null = null
  let onExternalAbort: (() => void) | null = null

  if (external && external.aborted) {
    throw new ApiException(ERR.CANCELED, 'request canceled', makeTraceId(), friendly(ERR.CANCELED))
  }
  if (external && controller) {
    onExternalAbort = function () { try { controller.abort() } catch (e) { /* 忽略 */ } }
    external.addEventListener('abort', onExternalAbort, { once: true })
  }
  if (controller && timeoutMs > 0) {
    timer = setTimeout(function () {
      timedOut = true
      try { controller.abort() } catch (e) { /* 忽略 */ }
    }, timeoutMs)
  }

  const headers: Record<string, string> = { Accept: 'application/json' }
  let requestBody: string | undefined
  if (method === 'POST') {
    headers['Content-Type'] = 'application/json'
    if (options.idempotencyKey) headers['Idempotency-Key'] = options.idempotencyKey
    try { requestBody = JSON.stringify(body || {}) } catch (e) { requestBody = '{}' }
  }

  let res: Response
  let parsed: ParsedBody = { json: null, text: '' }
  try {
    res = await fetch(url, {
      method: method,
      headers: headers,
      body: requestBody,
      credentials: 'include',
      signal: controller ? controller.signal : external
    } as RequestInit)
    parsed = await readBody(res)
  } catch (e) {
    if (timedOut) {
      throw new ApiException(ERR.TIMEOUT, 'request timeout after ' + timeoutMs + 'ms', makeTraceId(), friendly(ERR.TIMEOUT))
    }
    if ((external && external.aborted) || isAbortError(e)) {
      throw new ApiException(ERR.CANCELED, 'request canceled', makeTraceId(), friendly(ERR.CANCELED))
    }
    const msg = e instanceof Error ? e.message : 'network error'
    throw new ApiException(ERR.DEPENDENCY, msg, makeTraceId(), friendly(ERR.DEPENDENCY))
  } finally {
    if (timer) clearTimeout(timer)
    if (external && onExternalAbort) external.removeEventListener('abort', onExternalAbort)
  }

  const bodyObj = parsed.json && typeof parsed.json === 'object' && !Array.isArray(parsed.json)
    ? parsed.json as Record<string, unknown>
    : null
  const serverTrace = (bodyObj && typeof bodyObj.traceId === 'string' && bodyObj.traceId) || headerTrace(res) || ''
  const status = typeof res.status === 'number' ? res.status : (res.ok ? 200 : 0)

  if (!res.ok) {
    const serverCode = bodyObj && typeof bodyObj.code === 'string' ? bodyObj.code : ''
    const serverMessage = bodyObj && typeof bodyObj.message === 'string' ? bodyObj.message : ''
    const field = bodyObj && typeof bodyObj.field === 'string' ? bodyObj.field : undefined
    if (status === 401) {
      if (!options.suppressUnauthorized) notifyUnauthorized()
      throw new ApiException(ERR.UNAUTHORIZED, serverMessage || 'unauthorized', serverTrace || makeTraceId(), friendly(ERR.UNAUTHORIZED), field, status)
    }
    let code = serverCode && serverCode.indexOf('MPE-') === 0 ? serverCode : ''
    if (!code) {
      if (status === 400 || status === 422) code = ERR.PARAM
      else if (status === 403) code = ERR.FORBIDDEN
      else if (status === 404) code = ERR.NOT_FOUND
      else if (status === 408) code = ERR.TIMEOUT
      else if (status === 429) code = ERR.QUOTA
      else if (status >= 500) code = ERR.DEPENDENCY
      else code = ERR.SYSTEM
    }
    throw new ApiException(code, serverMessage || ('http ' + status), serverTrace || makeTraceId(), friendly(code), field, status)
  }

  if (bodyObj && typeof bodyObj.code === 'string' && bodyObj.code.indexOf('MPE-') === 0 && Object.prototype.hasOwnProperty.call(bodyObj, 'data')) {
    return {
      code: bodyObj.code,
      message: typeof bodyObj.message === 'string' ? bodyObj.message : 'ok',
      traceId: serverTrace,
      data: bodyObj.data as T
    }
  }
  return {
    code: 'MPE-00-000',
    message: 'ok',
    traceId: serverTrace,
    data: (bodyObj || parsed.json) as T
  }
}

export async function httpGet<T>(path: string, params: Record<string, unknown> = {}, options: HttpRequestOptions = {}): Promise<ApiResponse<T>> {
  return request<T>('GET', path, params, undefined, options)
}

export async function httpPost<T>(path: string, body: Record<string, unknown> = {}, options: HttpRequestOptions = {}): Promise<ApiResponse<T>> {
  return request<T>('POST', path, undefined, body, options)
}
