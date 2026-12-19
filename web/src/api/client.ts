import type { ApiResponse } from '@/types'

// 错误码：MPE-类别-序号（01 参数 / 02 权限 / 03 业务 / 04 依赖 / 05 系统）
export const ERR = {
  PARAM: 'MPE-01-001',
  FORBIDDEN: 'MPE-02-001',
  BUSINESS: 'MPE-03-001',
  DEPENDENCY: 'MPE-04-001',
  SYSTEM: 'MPE-05-001',
  NOT_FOUND: 'MPE-05-404'
} as const

export class ApiException extends Error {
  code: string
  traceId: string
  userMessage: string
  constructor(code: string, message: string, traceId: string, userMessage: string) {
    super(message)
    this.code = code
    this.traceId = traceId
    this.userMessage = userMessage
  }
}

// 面向学生 / 家长的提示：日常中文，不出现术语；两段式「发生了什么 + 可以怎么做」
const FRIENDLY: Record<string, string> = {
  'MPE-01-001': '填写的内容还不完整，请检查后重试。',
  'MPE-02-001': '你暂时没有权限查看这部分内容，如需帮助请联系老师。',
  'MPE-03-001': '这次操作没能完成，请稍后再试一次。',
  'MPE-04-001': '智能服务暂时忙不过来，我们先用普通方式继续，稍后会自动恢复。',
  'MPE-05-001': '网络开小差了，请检查网络后重试。',
  'MPE-05-404': '这部分内容还没有准备好，请稍后再来看看。'
}

export function friendly(code: string): string {
  return FRIENDLY[code] || '这次操作没能完成，请稍后再试。'
}

function traceId(): string {
  const s = Math.random().toString(36).slice(2, 10)
  return 'mpe-' + Date.now().toString(36) + '-' + s
}

// 演示用故障注入：超时 / 失败 / 慢响应
export type Fault = 'none' | 'error' | 'timeout' | 'slow'
let fault: Fault = 'none'
export function setFault(f: Fault) { fault = f }
export function getFault(): Fault { return fault }

const BASE_LATENCY = 160
const JITTER = 140

function sleep(ms: number): Promise<void> {
  return new Promise(function (resolve) { setTimeout(resolve, ms) })
}

type Resolver = (params: Record<string, unknown>) => unknown
const resolvers: Record<string, Resolver> = {}

export function register(path: string, fn: Resolver) { resolvers[path] = fn }

export function hasRoute(path: string): boolean { return path in resolvers }

async function run<T>(method: 'GET' | 'POST', path: string, params: Record<string, unknown>): Promise<ApiResponse<T>> {
  const fast = (window as any).__MPE_FAST__ === true
  const t = BASE_LATENCY + Math.floor(Math.random() * JITTER)
  const wait = fast ? 0 : (fault === 'slow' ? 1400 : t)
  await sleep(wait)
  const id = traceId()
  if (fault === 'timeout') {
    throw new ApiException(ERR.DEPENDENCY, 'upstream timeout', id, friendly(ERR.DEPENDENCY))
  }
  if (fault === 'error') {
    throw new ApiException(ERR.SYSTEM, 'internal error', id, friendly(ERR.SYSTEM))
  }
  const fn = resolvers[path]
  if (!fn) {
    throw new ApiException(ERR.NOT_FOUND, 'no resolver: ' + path, id, friendly(ERR.NOT_FOUND))
  }
  try {
    const data = fn(params) as T
    return { code: 'MPE-00-000', message: 'ok', traceId: id, data: data }
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'resolver error'
    const code = msg.indexOf('MPE-') === 0 ? msg : ERR.BUSINESS
    throw new ApiException(code, msg, id, friendly(code))
  }
}

export function apiGet<T>(path: string, params: Record<string, unknown> = {}): Promise<ApiResponse<T>> {
  return run<T>('GET', path, params)
}

// 写操作：带幂等键（同一键重复提交只生效一次）
const idempotency = new Map<string, unknown>()
export async function apiPost<T>(path: string, body: Record<string, unknown> = {}, key?: string): Promise<ApiResponse<T>> {
  const k = key || path + ':' + JSON.stringify(body)
  if (idempotency.has(k)) {
    await sleep(60)
    return { code: 'MPE-00-000', message: 'ok (idempotent)', traceId: traceId(), data: idempotency.get(k) as T }
  }
  const res = await run<T>('POST', path, body)
  idempotency.set(k, res.data)
  return res
}
