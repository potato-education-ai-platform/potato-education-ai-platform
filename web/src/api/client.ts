import type { ApiResponse } from '@/types'
import {
  ERR, ApiException, friendly, httpGet, httpPost, onUnauthorized, resetUnauthorizedHandlers, makeTraceId
} from './http'
import type { HttpRequestOptions } from './http'

export { ERR, ApiException, friendly, onUnauthorized } from './http'

// 演示用故障注入：超时 / 失败 / 慢响应；仅在 __FAULT_INJECTION__ 为真的构建中生效，正式构建被编译为 no-op。
export type Fault = 'none' | 'error' | 'timeout' | 'slow'
let fault: Fault = 'none'

export function setFault(f: Fault) {
  if (__FAULT_INJECTION__) {
    fault = f
  }
}

export function getFault(): Fault {
  if (!__FAULT_INJECTION__) return 'none'
  return fault
}

export function getClientMode(): 'mock' | 'real' {
  return __USE_MOCK__ ? 'mock' : 'real'
}

// 幂等键：每次用户操作调用一次；仅重试时复用同一个键。
export function newIdempotencyKey(prefix?: string): string {
  let raw = ''
  try {
    const c = typeof globalThis !== 'undefined' ? (globalThis as any).crypto : undefined
    if (c && typeof c.randomUUID === 'function') raw = String(c.randomUUID())
  } catch (e) { /* 非安全上下文可能没有 randomUUID */ }
  if (!raw) {
    raw = Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 10)
  }
  const p = typeof prefix === 'string' ? prefix.replace(/[^a-zA-Z0-9_-]/g, '') : ''
  return p ? p + '-' + raw : raw
}

export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    try { return JSON.stringify(value) ?? 'null' } catch (e) { return 'null' }
  }
  if (Array.isArray(value)) {
    return '[' + value.map(function (item) { return stableStringify(item) }).join(',') + ']'
  }
  const obj = value as Record<string, unknown>
  const keys = Object.keys(obj).filter(function (k) { return obj[k] !== undefined }).sort()
  return '{' + keys.map(function (k) { return JSON.stringify(k) + ':' + stableStringify(obj[k]) }).join(',') + '}'
}

const BASE_LATENCY = 160
const JITTER = 140

export interface ResolverContext {
  method: 'GET' | 'POST'
  idempotencyKey: string
}
export type Resolver = (params: Record<string, unknown>, ctx?: ResolverContext) => unknown
const resolvers: Record<string, Resolver> = {}

export function register(path: string, fn: Resolver) {
  if (__USE_MOCK__) resolvers[path] = fn
}

export function hasRoute(path: string): boolean {
  if (!__USE_MOCK__) return false
  return path in resolvers
}

function mockAbortError(): ApiException {
  return new ApiException(ERR.CANCELED, 'request canceled', '', friendly(ERR.CANCELED))
}

// mock 模拟延迟：支持外部取消与超时；window.__MPE_FAST__ === true 时延迟为 0。
function waitMock(ms: number, options: { timeoutMs?: number; signal?: AbortSignal }): Promise<void> {
  return new Promise(function (resolve, reject) {
    const signal = options.signal
    const timeoutMs = options.timeoutMs
    if (signal && signal.aborted) { reject(mockAbortError()); return }
    let done = false
    let delayTimer: ReturnType<typeof setTimeout> | null = null
    let timeoutTimer: ReturnType<typeof setTimeout> | null = null
    function cleanup() {
      if (delayTimer) clearTimeout(delayTimer)
      if (timeoutTimer) clearTimeout(timeoutTimer)
      if (signal) signal.removeEventListener('abort', onAbort)
    }
    function onAbort() {
      if (done) return
      done = true; cleanup(); reject(mockAbortError())
    }
    if (signal) signal.addEventListener('abort', onAbort, { once: true })
    if (typeof timeoutMs === 'number' && timeoutMs > 0) {
      timeoutTimer = setTimeout(function () {
        if (done) return
        done = true; cleanup()
        reject(new ApiException(ERR.TIMEOUT, 'request timeout after ' + timeoutMs + 'ms', '', friendly(ERR.TIMEOUT)))
      }, timeoutMs)
    }
    delayTimer = setTimeout(function () {
      if (done) return
      done = true; cleanup(); resolve()
    }, ms)
  })
}

async function runMock<T>(
  method: 'GET' | 'POST',
  path: string,
  params: Record<string, unknown>,
  options: { timeoutMs?: number; signal?: AbortSignal; idempotencyKey?: string } = {}
): Promise<ApiResponse<T>> {
  const fast = typeof window !== 'undefined' && (window as any).__MPE_FAST__ === true
  const faultMode: Fault = __FAULT_INJECTION__ ? fault : 'none'
  const base = BASE_LATENCY + Math.floor(Math.random() * JITTER)
  let wait = base
  if (faultMode === 'slow') wait = 1400
  if (fast) wait = 0
  await waitMock(wait, options)
  const id = makeTraceId()
  if (__FAULT_INJECTION__) {
    if (faultMode === 'timeout') {
      throw new ApiException(ERR.TIMEOUT, 'upstream timeout', id, friendly(ERR.TIMEOUT))
    }
    if (faultMode === 'error') {
      throw new ApiException(ERR.SYSTEM, 'internal error', id, friendly(ERR.SYSTEM))
    }
  }
  // 生产 BFF 使用 /v1/bff/...；演示模式仍由既有 /v1/... Mock 注册表响应。
  const mockPath = path.startsWith('/v1/bff/') ? '/v1/' + path.slice('/v1/bff/'.length) : path
  const fn = resolvers[mockPath]
  if (!fn) {
    throw new ApiException(ERR.NOT_FOUND, 'no resolver: ' + mockPath, id, friendly(ERR.NOT_FOUND))
  }
  try {
    const ctx: ResolverContext = { method: method, idempotencyKey: options.idempotencyKey || '' }
    const data = (await fn(params, ctx)) as T
    return { code: 'MPE-00-000', message: 'ok', traceId: id, data: data }
  } catch (e) {
    if (e instanceof ApiException) {
      const trace = e.traceId || id
      const msg = e.userMessage || friendly(e.code)
      throw new ApiException(e.code, e.message, trace, msg, e.field)
    }
    const msg = e instanceof Error ? e.message : 'resolver error'
    const code = msg.indexOf('MPE-') === 0 ? msg : ERR.BUSINESS
    throw new ApiException(code, msg, id, friendly(code))
  }
}

const inflightPosts = new Map<string, Promise<ApiResponse<unknown>>>()
const inflightGets = new Map<string, Promise<ApiResponse<unknown>>>()

// GET：不缓存；真实模式下合并在途的同 path+params 请求（不保留结果）。
export function apiGet<T>(
  path: string,
  params: Record<string, unknown> = {},
  options?: { timeoutMs?: number; signal?: AbortSignal }
): Promise<ApiResponse<T>> {
  const opts = options || {}
  if (__USE_MOCK__) {
    return runMock<T>('GET', path, params, opts)
  }
  if (opts.signal) return httpGet<T>(path, params, opts)
  const key = 'get:' + path + ':' + stableStringify(params)
  const existing = inflightGets.get(key)
  if (existing) return existing as Promise<ApiResponse<T>>
  let p: Promise<ApiResponse<T>>
  p = httpGet<T>(path, params, opts).finally(function () {
    if (inflightGets.get(key) === p) inflightGets.delete(key)
  })
  inflightGets.set(key, p)
  return p
}

export interface ApiPostOptions {
  idempotencyKey?: string
  timeoutMs?: number
  signal?: AbortSignal
}

// POST：不永久缓存；只合并在途的相同键请求（连点只执行一次）；完成后立即移出在途表。
// 第三参兼容旧字符串幂等键，也支持 { idempotencyKey, timeoutMs, signal }。
export function apiPost<T>(
  path: string,
  body: Record<string, unknown> = {},
  keyOrOptions?: string | ApiPostOptions
): Promise<ApiResponse<T>> {
  const opts: ApiPostOptions = typeof keyOrOptions === 'string'
    ? { idempotencyKey: keyOrOptions }
    : (keyOrOptions || {})
  const idemKey = typeof opts.idempotencyKey === 'string' ? opts.idempotencyKey.trim() : ''
  const dedupeKey = idemKey ? 'key:' + idemKey : 'auto:' + path + ':' + stableStringify(body)
  const existing = inflightPosts.get(dedupeKey)
  if (existing) return existing as Promise<ApiResponse<T>>
  let p: Promise<ApiResponse<T>>
  const execute = async function (): Promise<ApiResponse<T>> {
    if (__USE_MOCK__) {
      return runMock<T>('POST', path, body, { timeoutMs: opts.timeoutMs, signal: opts.signal, idempotencyKey: idemKey })
    }
    const headerKey = idemKey || newIdempotencyKey('op')
    const reqOpts: HttpRequestOptions = {
      idempotencyKey: headerKey,
      timeoutMs: opts.timeoutMs,
      signal: opts.signal
    }
    return httpPost<T>(path, body, reqOpts)
  }
  p = execute().finally(function () {
    if (inflightPosts.get(dedupeKey) === p) inflightPosts.delete(dedupeKey)
  })
  inflightPosts.set(dedupeKey, p)
  return p
}

// 仅测试用：清空在途表、已注册 resolver、故障状态与 401 回调。
export function resetClientForTests(): void {
  inflightPosts.clear()
  inflightGets.clear()
  for (const k of Object.keys(resolvers)) delete resolvers[k]
  fault = 'none'
  resetUnauthorizedHandlers()
}
