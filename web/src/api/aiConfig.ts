// AI 能力统一接口适配层（真实模式走 /v1 后端，mock 模式由 registry.ai.ts 的模拟 resolver 承接）。
// 浏览器绝不直连模型厂商；本文件不 import mockAi，正式构建不会打包任何模拟数据。
import { apiGet, apiPost, getClientMode, newIdempotencyKey, ERR } from '@/api/client'
import type { ApiResponse } from '@/types'
import { maskKey, validateAiBaseUrl } from '@/utils/aiKeyMask'

export { maskKey, validateAiBaseUrl }

export interface AiConfigMasked {
  provider: string
  baseUrl: string
  model: string
  imageModel?: string
  videoModel?: string
  keyConfigured: boolean
  keyMasked: string
  enabled: boolean
  dailyQuota: number
  timeoutFallback: boolean
  timeoutMs: number
  simulated?: boolean
}

export interface AiConfigPatch {
  provider?: string
  baseUrl?: string
  model?: string
  imageModel?: string
  videoModel?: string
  /** 仅非空时提交；留空表示不修改已保存的 Key */
  apiKey?: string
  enabled?: boolean
  dailyQuota?: number
  timeoutFallback?: boolean
  timeoutMs?: number
}

export interface AiConfigSaveResult {
  config: AiConfigMasked
  simulated: boolean
}

export interface AiTestPatch {
  baseUrl?: string
  model?: string
  apiKey?: string
  provider?: string
}

export interface AiTestResult {
  ok: boolean
  message: string
  latencyMs?: number
  simulated: boolean
}

export interface AiStatus {
  configured: boolean
  enabled: boolean
  dailyQuota: number | null
  remaining: number | null
  simulated: boolean
  model?: string
}

export interface AiUsage {
  used: number | null
  quota: number | null
  remaining: number | null
  simulated?: boolean
}

export type AiChatMode = 'ok' | 'not-configured' | 'disabled' | 'quota-exceeded' | 'timeout' | 'canceled' | 'error'

export interface AiChatHistoryItem {
  role: 'user' | 'assistant'
  content: string
}

export interface AiChatInput {
  text: string
  skill?: string
  history?: AiChatHistoryItem[]
}

export interface AiChatOptions {
  idempotencyKey?: string
  timeoutMs?: number
  signal?: AbortSignal
}

export interface AiChatResult {
  mode: AiChatMode
  reply?: string
  simulated: boolean
  remaining?: number | null
  message?: string
}

/** 字段级配置错误：userMessage 可直接展示在对应输入框下方，field 标明字段。 */
export class AiConfigError extends Error {
  code: string
  userMessage: string
  field?: 'baseUrl' | 'dailyQuota' | 'timeoutMs'
  constructor(message: string, field?: 'baseUrl' | 'dailyQuota' | 'timeoutMs') {
    super(message)
    this.name = 'AiConfigError'
    this.code = ERR.PARAM
    this.userMessage = message
    this.field = field
  }
}

function isMockMode(): boolean {
  try { return getClientMode() === 'mock' } catch (e) { return false }
}

function isObject(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v)
}

function finiteNumber(v: unknown): number | null {
  return typeof v === 'number' && isFinite(v) ? v : null
}

// 兼容两种 client 实现：若 resolver 返回 Promise 而 client 未 await，这里补一次 await。
async function unwrapData<T>(res: ApiResponse<T>): Promise<unknown> {
  const d: unknown = res ? (res as ApiResponse<T>).data : null
  if (d && typeof (d as { then?: unknown }).then === 'function') {
    return await (d as unknown as Promise<unknown>)
  }
  return d
}

function normalizeConfig(raw: unknown): AiConfigMasked {
  const r = isObject(raw) ? raw : {}
  return {
    provider: typeof r.provider === 'string' ? r.provider : '',
    baseUrl: typeof r.baseUrl === 'string' ? r.baseUrl : '',
    model: typeof r.model === 'string' ? r.model : '',
    imageModel: typeof r.imageModel === 'string' ? r.imageModel : '',
    videoModel: typeof r.videoModel === 'string' ? r.videoModel : '',
    keyConfigured: r.keyConfigured === true,
    keyMasked: typeof r.keyMasked === 'string' ? r.keyMasked : '',
    enabled: r.enabled === true,
    dailyQuota: finiteNumber(r.dailyQuota) ?? 0,
    timeoutFallback: r.timeoutFallback !== false,
    timeoutMs: finiteNumber(r.timeoutMs) ?? 15000,
    simulated: r.simulated === true
  }
}

function unwrapConfigPayload(raw: unknown): AiConfigSaveResult {
  const obj = isObject(raw) ? raw : {}
  const hasWrapped = isObject(obj.config)
  const config = normalizeConfig(hasWrapped ? obj.config : raw)
  const simulated = obj.simulated === true || config.simulated === true
  return { config, simulated }
}

function normalizeStatus(raw: unknown): AiStatus {
  const r = isObject(raw) ? raw : {}
  const model = typeof r.model === 'string' && r.model ? r.model : undefined
  const status: AiStatus = {
    configured: r.configured === true,
    enabled: r.enabled === true,
    dailyQuota: finiteNumber(r.dailyQuota),
    remaining: finiteNumber(r.remaining),
    simulated: r.simulated === true
  }
  if (model) status.model = model
  return status
}

/** 读取脱敏后的 AI 配置（永不包含明文 Key）。 */
export async function fetchAiConfig(): Promise<AiConfigMasked> {
  const res = await apiGet<unknown>('/v1/admin/ai/config')
  return normalizeConfig(await unwrapData(res))
}

/** 保存 AI 配置：apiKey 仅非空时提交，留空不覆盖；返回最新脱敏配置与 simulated 标志。 */
export async function saveAiConfig(patch: AiConfigPatch = {}): Promise<AiConfigSaveResult> {
  const body: Record<string, unknown> = {}
  if (patch.provider !== undefined) body.provider = String(patch.provider).trim()
  if (patch.baseUrl !== undefined) {
    const urlError = validateAiBaseUrl(String(patch.baseUrl))
    if (urlError) throw new AiConfigError(urlError, 'baseUrl')
    body.baseUrl = String(patch.baseUrl).trim()
  }
  if (patch.model !== undefined) body.model = String(patch.model).trim()
  if (patch.imageModel !== undefined) body.imageModel = String(patch.imageModel).trim()
  if (patch.videoModel !== undefined) body.videoModel = String(patch.videoModel).trim()
  if (patch.enabled !== undefined) body.enabled = !!patch.enabled
  if (patch.dailyQuota !== undefined) {
    const quota = Number(patch.dailyQuota)
    if (!isFinite(quota) || quota < 1 || Math.floor(quota) !== quota) {
      throw new AiConfigError('每日配额需为大于 0 的整数', 'dailyQuota')
    }
    body.dailyQuota = quota
  }
  if (patch.timeoutFallback !== undefined) body.timeoutFallback = !!patch.timeoutFallback
  if (patch.timeoutMs !== undefined) {
    const ms = Number(patch.timeoutMs)
    if (!isFinite(ms) || ms <= 0) throw new AiConfigError('超时时间需为大于 0 的毫秒数', 'timeoutMs')
    body.timeoutMs = Math.floor(ms)
  }
  // 明文 Key 只随本次请求体提交给后端，不进入任何浏览器存储或日志。
  const trimmedKey = typeof patch.apiKey === 'string' ? patch.apiKey.trim() : ''
  if (trimmedKey) body.apiKey = trimmedKey
  const res = await apiPost<unknown>('/v1/admin/ai/config', body, { idempotencyKey: newIdempotencyKey('ai-config') })
  return unwrapConfigPayload(await unwrapData(res))
}

/** 清除已保存的 API Key（调用前界面需完成单独二次确认）。 */
export async function clearAiKey(): Promise<AiConfigSaveResult> {
  const res = await apiPost<unknown>('/v1/admin/ai/key/clear', {}, { idempotencyKey: newIdempotencyKey('ai-key-clear') })
  return unwrapConfigPayload(await unwrapData(res))
}

// 测试连接在途合并：连点或重复触发共用同一个请求，只执行一次。
let testInflight: Promise<AiTestResult> | null = null

export function testAiConnection(patch: AiTestPatch = {}): Promise<AiTestResult> {
  if (testInflight) return testInflight
  const wrapped = doTestAiConnection(patch)
    .catch(function (e: any): AiTestResult {
      return { ok: false, message: (e && (e.userMessage || e.message)) || '测试连接没能完成，请稍后再试。', simulated: isMockMode() }
    })
    .finally(function () { testInflight = null })
  testInflight = wrapped
  return wrapped
}

async function doTestAiConnection(patch: AiTestPatch): Promise<AiTestResult> {
  const body: Record<string, unknown> = {}
  if (patch.baseUrl !== undefined) {
    const urlError = validateAiBaseUrl(String(patch.baseUrl))
    if (urlError) return { ok: false, message: urlError, simulated: isMockMode() }
    body.baseUrl = String(patch.baseUrl).trim()
  }
  if (patch.provider !== undefined) body.provider = String(patch.provider).trim()
  if (patch.model !== undefined) {
    const model = String(patch.model).trim()
    if (!model) return { ok: false, message: '请输入模型名称', simulated: isMockMode() }
    body.model = model
  }
  const trimmedKey = typeof patch.apiKey === 'string' ? patch.apiKey.trim() : ''
  if (trimmedKey) body.apiKey = trimmedKey
  const res = await apiPost<unknown>('/v1/admin/ai/test', body, { idempotencyKey: newIdempotencyKey('ai-test') })
  const data = await unwrapData(res)
  const d = isObject(data) ? data : {}
  const result: AiTestResult = {
    ok: d.ok === true,
    message: typeof d.message === 'string' && d.message ? d.message : (d.ok === true ? '连接成功' : '测试连接失败，请检查配置后重试。'),
    simulated: d.simulated === true
  }
  const latency = finiteNumber(d.latencyMs)
  if (latency !== null) result.latencyMs = latency
  return result
}

/** 读取某角色的 AI 可用状态（未配置 / 已禁用属于正常状态，不抛错）。 */
export async function fetchAiStatus(role: string): Promise<AiStatus> {
  const res = await apiGet<unknown>('/v1/ai/status', { role })
  return normalizeStatus(await unwrapData(res))
}

/** 读取某角色的用量；无数据返回 null（界面显示「—」）。 */
export async function fetchAiUsage(role: string): Promise<AiUsage | null> {
  const res = await apiGet<unknown>('/v1/ai/usage', { role })
  const data = await unwrapData(res)
  if (!isObject(data)) return null
  const used = finiteNumber(data.used)
  const quota = finiteNumber(data.quota)
  const remaining = finiteNumber(data.remaining)
  if (used === null && quota === null && remaining === null) return null
  return { used, quota, remaining, simulated: data.simulated === true }
}

function classifyError(e: any, signal?: AbortSignal): { mode: AiChatMode; message?: string } {
  const code = String((e && e.code) || '')
  const name = String((e && e.name) || '')
  const message = String((e && e.message) || '')
  const userMessage = typeof (e && e.userMessage) === 'string' && e.userMessage ? e.userMessage as string : undefined
  if (signal && signal.aborted) return { mode: 'canceled' }
  if (code === 'MPE-05-003' || /CANCEL/i.test(code)) return { mode: 'canceled' }
  if (code === 'MPE-05-002' || name === 'TimeoutError' || /TIMEOUT/i.test(code)) return { mode: 'timeout' }
  if (/timeout/i.test(message)) return { mode: 'timeout' }
  if (name === 'AbortError') return { mode: 'timeout' }
  if (/cancel/i.test(message)) return { mode: 'canceled' }
  // core-auth 错误码：MPE-03-002 配额用尽、MPE-05-004 未配置（见 api/http.ts ERR.QUOTA / ERR.NOT_CONFIGURED）
  if (code === 'MPE-03-002' || /QUOTA/i.test(code)) return { mode: 'quota-exceeded', message: userMessage }
  if (code === 'MPE-05-004' || /NOT_CONFIGURED/i.test(code)) return { mode: 'not-configured', message: userMessage }
  return { mode: 'error', message: userMessage }
}

function normalizeChatResult(raw: unknown, mock: boolean, signal?: AbortSignal): AiChatResult {
  if (!isObject(raw) || typeof raw.mode !== 'string') {
    return { mode: signal && signal.aborted ? 'canceled' : 'error', simulated: mock, message: signal && signal.aborted ? '已取消本次提问。' : 'AI 服务返回异常，请稍后再试。' }
  }
  const allowed: AiChatMode[] = ['ok', 'not-configured', 'disabled', 'quota-exceeded', 'timeout', 'canceled', 'error']
  const mode = (allowed as string[]).includes(raw.mode) ? raw.mode as AiChatMode : 'error'
  const result: AiChatResult = { mode, simulated: raw.simulated === true }
  if (typeof raw.reply === 'string') result.reply = raw.reply
  if (finiteNumber(raw.remaining) !== null) result.remaining = raw.remaining as number
  else if (raw.remaining === null) result.remaining = null
  if (typeof raw.message === 'string' && raw.message) result.message = raw.message
  return result
}

/**
 * 向 AI 发起一次提问。真实模式 POST /v1/ai/chat（由后端转发模型厂商）；
 * mock 模式由 registry.ai.ts 的模拟 resolver 生成显式标注的演示回复。
 * 不抛未捕获异常：未配置 / 禁用 / 超配额 / 超时 / 取消 / 失败均以 mode 返回。
 */
export async function aiChat(role: string, input: AiChatInput, opts: AiChatOptions = {}): Promise<AiChatResult> {
  const mock = isMockMode()
  const text = input && typeof input.text === 'string' ? input.text.trim() : ''
  if (!text) return { mode: 'error', simulated: mock, message: '请先输入内容。' }
  const body: Record<string, unknown> = { role, text }
  if (input.skill) body.skill = input.skill
  if (Array.isArray(input.history) && input.history.length) body.history = input.history.slice(-10)
  const headers: { idempotencyKey: string; timeoutMs?: number; signal?: AbortSignal } = {
    idempotencyKey: opts.idempotencyKey || newIdempotencyKey('ai-chat')
  }
  if (opts.timeoutMs !== undefined) headers.timeoutMs = opts.timeoutMs
  if (opts.signal) headers.signal = opts.signal
  try {
    const res = await apiPost<unknown>('/v1/ai/chat', body, headers)
    const data = await unwrapData(res)
    return normalizeChatResult(data, mock, opts.signal)
  } catch (e: any) {
    const kind = classifyError(e, opts.signal)
    if (kind.mode === 'canceled') return { mode: 'canceled', simulated: mock, message: '已取消本次提问。' }
    if (kind.mode === 'timeout') return { mode: 'timeout', simulated: mock, message: 'AI 响应超时了，请稍后重试。' }
    if (kind.mode === 'quota-exceeded') return { mode: 'quota-exceeded', simulated: mock, message: kind.message || '今日 AI 问答次数已用完，明天再来试试吧。' }
    if (kind.mode === 'not-configured') return { mode: 'not-configured', simulated: mock, message: kind.message || 'AI 助手尚未配置，请联系管理员完成设置。' }
    return { mode: 'error', simulated: mock, message: kind.message || 'AI 服务暂时不可用，请稍后再试。' }
  }
}
