// AI 多模态 / 图片生成 / 视频生成 底层接口适配（2026-12-22 新增）。
// 约定：浏览器只调用本仓库后端 `/v1/ai/*`；不直连 Agnes，不在请求中传 model / provider / baseUrl / apiKey。
// 真实模式走后端（Agnes 模型选型由后端决定）；本模块不 import mockAi、不注册 mock resolver，也不包含任何厂商地址或密钥。
// 本轮只提供底层类型化适配器（无页面调用，未接入 UI）；演示构建因无 resolver 调用这些新端点会返回错误，属预期。
// 后端契约见 docs/api/2026-12-22-ai-media-adapter.md。
import { apiGet, apiPost, getClientMode, newIdempotencyKey, ApiException, ERR } from '@/api/client'
import type { ApiResponse } from '@/types'
import type { AiChatHistoryItem, AiChatMode, AiChatResult } from './aiConfig'

/** 多模态对话默认超时（含图片 / 视频分析时后端可能更慢）。 */
export const AI_CHAT_MEDIA_TIMEOUT_MS = 60_000
/** 图片生成默认超时（前端允许后端最长 120s 完成一次生成）。 */
export const AI_IMAGE_TIMEOUT_MS = 120_000
/** 视频任务创建默认超时。 */
export const AI_VIDEO_CREATE_TIMEOUT_MS = 60_000
/** 单次视频任务查询默认超时。 */
export const AI_VIDEO_QUERY_TIMEOUT_MS = 30_000
/** 视频任务轮询默认间隔（2s）。 */
export const AI_VIDEO_POLL_INTERVAL_MS = 2_000
/** 视频任务轮询整体默认超时（15 分钟；超时不等于任务失败，可用同一 videoId 继续查询）。 */
export const AI_VIDEO_WAIT_TIMEOUT_MS = 15 * 60_000

export const AI_IMAGE_SIZES = ['1K', '2K', '3K', '4K'] as const
export type AiImageSize = (typeof AI_IMAGE_SIZES)[number]
export const AI_IMAGE_RATIOS = ['1:1', '3:4', '4:3', '16:9', '9:16', '2:3', '3:2', '21:9'] as const
export type AiImageRatio = (typeof AI_IMAGE_RATIOS)[number]
export const AI_VIDEO_MODES = ['text', 'keyframe', 'reference'] as const
export type AiVideoMode = (typeof AI_VIDEO_MODES)[number]
export const AI_VIDEO_SIZES = ['720P', '1080P', '1K', '2K'] as const
export type AiVideoSize = (typeof AI_VIDEO_SIZES)[number]
export const AI_VIDEO_SECONDS = ['4', '5', '6', '7', '8', '9', '10', '11', '12'] as const
export type AiVideoSeconds = (typeof AI_VIDEO_SECONDS)[number]
export type AiVideoStatus = 'queued' | 'in_progress' | 'completed' | 'failed'

/* ============================== 多模态 LLM 对话 ============================== */

/** POST /v1/ai/chat 的多模态扩展输入；文本与图片/视频至少提供一项。 */
export interface AiChatWithMediaInput {
  text: string
  /** 图片 URL（公网可达）或 Data URI；后端校验/必要时转存。 */
  images?: string[]
  /** 视频 URL（公网可达）或 Data URI（后端按厂商能力校验）；后端校验/必要时转存。 */
  videos?: string[]
  skill?: string
  history?: AiChatHistoryItem[]
}

export interface AiChatWithMediaOptions {
  idempotencyKey?: string
  timeoutMs?: number
  signal?: AbortSignal
}

/* ============================== 图片生成 ============================== */

export interface AiImageGenerateInput {
  prompt: string
  size: AiImageSize
  ratio?: AiImageRatio
  /** 图生图 / 多图参考（URL 或 Data URI Base64）。 */
  images?: string[]
  /** 为 true 时希望后端返回 b64_json（文生图）。 */
  returnBase64?: boolean
}

export interface AiImageGenerateOptions {
  idempotencyKey?: string
  timeoutMs?: number
  signal?: AbortSignal
}

export interface AiGeneratedImage {
  url?: string
  b64_json?: string
  revisedPrompt?: string
}

export interface AiImageGenerateResult {
  images: AiGeneratedImage[]
  created?: number
  simulated?: boolean
}

/* ============================== 视频生成 ============================== */

export interface AiVideoReferenceInput {
  /** 参考视频公网可达 URL。 */
  url: string
  startSeconds?: number
  requireAudio?: boolean
}

export interface AiVideoCreateInput {
  prompt: string
  mode: AiVideoMode
  /** 字符串秒数，取值 '4'–'12'。 */
  seconds?: AiVideoSeconds | string
  size?: AiVideoSize
  aspectRatio?: string
  seed?: number
  firstFrame?: string
  lastFrame?: string
  /** 参考图片 URL / Data URI（reference 模式）。 */
  images?: string[]
  /** 参考音频 URL / Data URI（reference 模式）。 */
  audios?: string[]
  /** 参考视频（reference 模式；仅传 url / startSeconds / requireAudio）。 */
  videos?: AiVideoReferenceInput[]
}

export interface AiVideoCreateOptions {
  /** 重试同一次创建时请复用同一 Idempotency-Key（例如用 newIdempotencyKey('ai-video') 生成一次后保存）。 */
  idempotencyKey?: string
  timeoutMs?: number
  signal?: AbortSignal
}

export interface AiVideoQueryOptions {
  timeoutMs?: number
  signal?: AbortSignal
}

export interface AiVideoWaitOptions {
  /** 轮询间隔，默认 2000ms。 */
  pollIntervalMs?: number
  /** 整体等待超时，默认 15 分钟；超时不代表任务失败，可继续用同一 videoId 查询。 */
  timeoutMs?: number
  /** 单次查询超时，默认 30s。 */
  requestTimeoutMs?: number
  signal?: AbortSignal
  /** 每次拿到任务状态时回调（含终态）。 */
  onProgress?: (task: AiVideoTask) => void
}

/** 统一视频任务对象（后端归一化后的契约）。 */
export interface AiVideoTask {
  taskId?: string
  videoId: string
  status: AiVideoStatus
  /** 0–100 的进度百分比。 */
  progress: number
  url?: string | null
  error?: string | null
  model?: string
  seconds?: string
  size?: string
  simulated?: boolean
}

/** 视频任务失败（status=failed）时 waitForAiVideoTask 抛出的错误，附带任务快照。 */
export class AiVideoTaskFailedError extends ApiException {
  task: AiVideoTask
  constructor(task: AiVideoTask) {
    const detail = task.error || '视频生成失败，请稍后重试。'
    super(ERR.DEPENDENCY, task.error || 'AI video task failed', '', detail)
    this.name = 'AiVideoTaskFailedError'
    this.task = task
  }
}

/* ============================== 内部工具 ============================== */

function isObject(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v)
}

function finiteNumber(v: unknown): number | null {
  return typeof v === 'number' && isFinite(v) ? v : null
}

function invalid(message: string): ApiException {
  return new ApiException(ERR.PARAM, message, '', message)
}

function trimmedString(v: unknown): string {
  return typeof v === 'string' ? v.trim() : ''
}

function isMockMode(): boolean {
  try { return getClientMode() === 'mock' } catch (e) { return false }
}

// 与 aiConfig.ts 相同的兼容处理：若 resolver 返回 Promise 而 client 未 await，这里补一次 await。
async function unwrapData<T>(res: ApiResponse<T>): Promise<unknown> {
  const d: unknown = res ? (res as ApiResponse<T>).data : null
  if (d && typeof (d as { then?: unknown }).then === 'function') {
    return await (d as unknown as Promise<unknown>)
  }
  return d
}

function resolveIdempotencyKey(given: unknown, prefix: string): string {
  const k = typeof given === 'string' ? given.trim() : ''
  return k || newIdempotencyKey(prefix)
}

function resolveTimeout(given: unknown, fallback: number, field = 'timeoutMs'): number {
  if (given === undefined) return fallback
  if (typeof given === 'number' && isFinite(given) && given > 0) return given
  throw invalid(field + ' 需为大于 0 的毫秒数。')
}

function ensureNotAborted(signal: AbortSignal | undefined, message: string): void {
  if (signal && signal.aborted) throw new ApiException(ERR.CANCELED, 'request canceled', '', message)
}

function postOptions(idempotencyKey: string, timeoutMs: number, signal?: AbortSignal): { idempotencyKey: string; timeoutMs: number; signal?: AbortSignal } {
  const opts: { idempotencyKey: string; timeoutMs: number; signal?: AbortSignal } = { idempotencyKey, timeoutMs }
  if (signal) opts.signal = signal
  return opts
}

// 只接受非空字符串数组；过滤首尾空白，遇到非法项抛出参数错误（不静默丢弃）。
function sanitizeStringList(value: unknown, field: string): string[] {
  if (!Array.isArray(value)) throw invalid(field + ' 需为非空字符串数组。')
  const out: string[] = []
  for (let i = 0; i < value.length; i++) {
    const item = value[i]
    if (typeof item !== 'string' || !item.trim()) throw invalid(field + ' 第 ' + (i + 1) + ' 项需为非空字符串。')
    out.push(item.trim())
  }
  return out
}

/* ============================== 多模态对话实现 ============================== */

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
  if (code === 'MPE-03-002' || /QUOTA/i.test(code)) return { mode: 'quota-exceeded', message: userMessage }
  if (code === 'MPE-05-004' || /NOT_CONFIGURED/i.test(code)) return { mode: 'not-configured', message: userMessage }
  return { mode: 'error', message: userMessage }
}

const CHAT_MODES: readonly AiChatMode[] = ['ok', 'not-configured', 'disabled', 'quota-exceeded', 'timeout', 'canceled', 'error']

function normalizeChatResult(raw: unknown, mock: boolean, signal?: AbortSignal): AiChatResult {
  if (!isObject(raw) || typeof raw.mode !== 'string') {
    return { mode: signal && signal.aborted ? 'canceled' : 'error', simulated: mock, message: signal && signal.aborted ? '已取消本次提问。' : 'AI 服务返回异常，请稍后再试。' }
  }
  const mode = (CHAT_MODES as readonly string[]).includes(raw.mode) ? raw.mode as AiChatMode : 'error'
  const result: AiChatResult = { mode, simulated: raw.simulated === true }
  if (typeof raw.reply === 'string') result.reply = raw.reply
  if (finiteNumber(raw.remaining) !== null) result.remaining = raw.remaining as number
  else if (raw.remaining === null) result.remaining = null
  if (typeof raw.message === 'string' && raw.message) result.message = raw.message
  return result
}

/**
 * 多模态 LLM 对话：POST /v1/ai/chat 的扩展适配。
 * 请求体 `{ role, text, skill?, history?, images?, videos? }`；只按白名单组装，永远不传 model / provider / baseUrl / apiKey。
 * 与 aiChat 一致：不抛未捕获异常；未配置 / 禁用 / 超配额 / 超时 / 取消 / 失败均以 AiChatResult.mode 返回。
 * 图片 / 视频至少与文本提供一项；文本可空（仅媒体提问）。idempotencyKey 仅用于同一次重试复用。
 */
export async function aiChatWithMedia(role: string, input: AiChatWithMediaInput, opts: AiChatWithMediaOptions = {}): Promise<AiChatResult> {
  const mock = isMockMode()
  const src: Record<string, unknown> = isObject(input) ? input as Record<string, unknown> : {}
  const text = trimmedString(src.text)
  let images: string[] = []
  let videos: string[] = []
  try {
    if (src.images !== undefined) images = sanitizeStringList(src.images, 'images')
    if (src.videos !== undefined) videos = sanitizeStringList(src.videos, 'videos')
  } catch (e: any) {
    return { mode: 'error', simulated: mock, message: (e && e.userMessage) || '输入内容有误，请检查后重试。' }
  }
  if (!text && !images.length && !videos.length) {
    return { mode: 'error', simulated: mock, message: '请先输入内容。' }
  }
  let timeoutMs: number
  try { timeoutMs = resolveTimeout(opts.timeoutMs, AI_CHAT_MEDIA_TIMEOUT_MS) }
  catch (e: any) { return { mode: 'error', simulated: mock, message: (e && e.userMessage) || '请求参数有误，请检查后重试。' } }
  const signal = opts.signal
  if (signal && signal.aborted) return { mode: 'canceled', simulated: mock, message: '已取消本次提问。' }
  const body: Record<string, unknown> = { role, text }
  if (typeof src.skill === 'string' && src.skill) body.skill = src.skill
  if (Array.isArray(src.history) && src.history.length) body.history = src.history.slice(-10)
  if (images.length) body.images = images
  if (videos.length) body.videos = videos
  const idem = resolveIdempotencyKey(opts.idempotencyKey, 'ai-chat-media')
  try {
    const res = await apiPost<unknown>('/v1/ai/chat', body, postOptions(idem, timeoutMs, signal))
    return normalizeChatResult(await unwrapData(res), mock, signal)
  } catch (e: any) {
    const kind = classifyError(e, signal)
    if (kind.mode === 'canceled') return { mode: 'canceled', simulated: mock, message: '已取消本次提问。' }
    if (kind.mode === 'timeout') return { mode: 'timeout', simulated: mock, message: 'AI 响应超时了，请稍后重试。' }
    if (kind.mode === 'quota-exceeded') return { mode: 'quota-exceeded', simulated: mock, message: kind.message || '今日 AI 问答次数已用完，明天再来试试吧。' }
    if (kind.mode === 'not-configured') return { mode: 'not-configured', simulated: mock, message: kind.message || 'AI 助手尚未配置，请联系管理员完成设置。' }
    return { mode: 'error', simulated: mock, message: kind.message || 'AI 服务暂时不可用，请稍后再试。' }
  }
}

/* ============================== 图片生成实现 ============================== */

function normalizeGeneratedImage(item: unknown): AiGeneratedImage | null {
  if (!isObject(item)) return null
  const out: AiGeneratedImage = {}
  if (typeof item.url === 'string' && item.url.trim()) out.url = item.url.trim()
  if (typeof item.b64_json === 'string' && item.b64_json) out.b64_json = item.b64_json
  const revised = item.revisedPrompt !== undefined ? item.revisedPrompt : item.revised_prompt
  if (typeof revised === 'string' && revised.trim()) out.revisedPrompt = revised.trim()
  if (!out.url && !out.b64_json) return null
  return out
}

function normalizeImageResult(raw: unknown): AiImageGenerateResult {
  const r: Record<string, unknown> = isObject(raw) ? raw : {}
  let list: unknown[] = []
  if (Array.isArray(r.images)) list = r.images
  else if (Array.isArray(r.data)) list = r.data
  else if (Array.isArray(raw)) list = raw
  const images: AiGeneratedImage[] = []
  for (let i = 0; i < list.length; i++) {
    const img = normalizeGeneratedImage(list[i])
    if (img) images.push(img)
  }
  const out: AiImageGenerateResult = { images }
  const created = finiteNumber(r.created)
  if (created !== null) out.created = created
  if (r.simulated === true) out.simulated = true
  return out
}

/**
 * 图片生成：POST /v1/ai/images。
 * 请求体只包含白名单字段 `{ prompt, size, ratio?, images?, returnBase64? }`，绝不传 model/provider/baseUrl/apiKey。
 * 返回归一化 `{ images: [{ url?, b64_json?, revisedPrompt? }], created?, simulated? }`；
 * 兼容读取后端返回的 Agnes 风格 `data` 数组与 `revised_prompt`，但契约以文档为准。
 * 校验失败 / 请求失败 / 取消均抛出 ApiException（userMessage 可直接展示）。
 */
export async function generateAiImages(input: AiImageGenerateInput, opts: AiImageGenerateOptions = {}): Promise<AiImageGenerateResult> {
  const src: Record<string, unknown> = isObject(input) ? input as Record<string, unknown> : {}
  const prompt = trimmedString(src.prompt)
  if (!prompt) throw invalid('请填写图片描述（prompt）。')
  const size = trimmedString(src.size)
  if (!(AI_IMAGE_SIZES as readonly string[]).includes(size)) throw invalid('size 仅支持 1K / 2K / 3K / 4K。')
  const body: Record<string, unknown> = { prompt, size }
  if (src.ratio !== undefined) {
    const ratio = trimmedString(src.ratio)
    if (!(AI_IMAGE_RATIOS as readonly string[]).includes(ratio)) throw invalid('ratio 仅支持 1:1 / 3:4 / 4:3 / 16:9 / 9:16 / 2:3 / 3:2 / 21:9。')
    body.ratio = ratio
  }
  if (src.images !== undefined) {
    const images = sanitizeStringList(src.images, 'images')
    if (images.length) body.images = images
  }
  if (src.returnBase64 !== undefined) {
    if (typeof src.returnBase64 !== 'boolean') throw invalid('returnBase64 需为布尔值。')
    body.returnBase64 = src.returnBase64
  }
  const timeoutMs = resolveTimeout(opts.timeoutMs, AI_IMAGE_TIMEOUT_MS)
  const signal = opts.signal
  ensureNotAborted(signal, '图片生成已取消。')
  const idem = resolveIdempotencyKey(opts.idempotencyKey, 'ai-image')
  const res = await apiPost<unknown>('/v1/ai/images', body, postOptions(idem, timeoutMs, signal))
  return normalizeImageResult(await unwrapData(res))
}

/* ============================== 视频生成实现 ============================== */

function sanitizeVideoReferences(value: unknown): Array<{ url: string; startSeconds?: number; requireAudio?: boolean }> {
  if (!Array.isArray(value)) throw invalid('videos 需为数组。')
  const out: Array<{ url: string; startSeconds?: number; requireAudio?: boolean }> = []
  for (let i = 0; i < value.length; i++) {
    const item = value[i]
    if (!isObject(item)) throw invalid('videos 第 ' + (i + 1) + ' 项需为对象。')
    const url = trimmedString(item.url)
    if (!url) throw invalid('videos 第 ' + (i + 1) + ' 项 url 需为非空字符串。')
    const ref: { url: string; startSeconds?: number; requireAudio?: boolean } = { url }
    if (item.startSeconds !== undefined) {
      if (typeof item.startSeconds !== 'number' || !isFinite(item.startSeconds) || item.startSeconds < 0) {
        throw invalid('videos 第 ' + (i + 1) + ' 项 startSeconds 需为不小于 0 的数字。')
      }
      ref.startSeconds = item.startSeconds
    }
    if (item.requireAudio !== undefined) {
      if (typeof item.requireAudio !== 'boolean') throw invalid('videos 第 ' + (i + 1) + ' 项 requireAudio 需为布尔值。')
      ref.requireAudio = item.requireAudio
    }
    out.push(ref)
  }
  return out
}

function buildVideoCreateBody(input: AiVideoCreateInput): Record<string, unknown> {
  const src: Record<string, unknown> = isObject(input) ? input as Record<string, unknown> : {}
  const prompt = trimmedString(src.prompt)
  if (!prompt) throw invalid('请填写视频描述（prompt）。')
  const mode = trimmedString(src.mode)
  if (!(AI_VIDEO_MODES as readonly string[]).includes(mode)) throw invalid('mode 仅支持 text / keyframe / reference。')
  const body: Record<string, unknown> = { prompt, mode }
  if (src.seconds !== undefined) {
    const seconds = typeof src.seconds === 'string' ? src.seconds.trim() : ''
    if (!(AI_VIDEO_SECONDS as readonly string[]).includes(seconds)) throw invalid('seconds 需为 4–12 的字符串（如 "8"）。')
    body.seconds = seconds
  }
  if (src.size !== undefined) {
    const size = trimmedString(src.size)
    if (!(AI_VIDEO_SIZES as readonly string[]).includes(size)) throw invalid('size 仅支持 720P / 1080P / 1K / 2K。')
    body.size = size
  }
  if (src.aspectRatio !== undefined) {
    const ratio = trimmedString(src.aspectRatio)
    if (!ratio) throw invalid('aspectRatio 需为非空字符串。')
    body.aspectRatio = ratio
  }
  if (src.seed !== undefined) {
    if (typeof src.seed !== 'number' || !Number.isSafeInteger(src.seed) || src.seed < 0) throw invalid('seed 需为非负整数。')
    body.seed = src.seed
  }
  if (src.firstFrame !== undefined) {
    const firstFrame = trimmedString(src.firstFrame)
    if (!firstFrame) throw invalid('firstFrame 需为非空字符串。')
    body.firstFrame = firstFrame
  }
  if (src.lastFrame !== undefined) {
    const lastFrame = trimmedString(src.lastFrame)
    if (!lastFrame) throw invalid('lastFrame 需为非空字符串。')
    body.lastFrame = lastFrame
  }
  if (src.images !== undefined) {
    const images = sanitizeStringList(src.images, 'images')
    if (images.length) body.images = images
  }
  if (src.audios !== undefined) {
    const audios = sanitizeStringList(src.audios, 'audios')
    if (audios.length) body.audios = audios
  }
  if (src.videos !== undefined) {
    const videos = sanitizeVideoReferences(src.videos)
    if (videos.length) body.videos = videos
  }
  return body
}

function normalizeVideoStatus(rawStatus: unknown, url: string | null, error: string | null): AiVideoStatus {
  const s = typeof rawStatus === 'string' ? rawStatus.trim().toLowerCase() : ''
  if (s === 'queued' || s === 'pending' || s === 'submitted' || s === 'waiting') return 'queued'
  if (s === 'in_progress' || s === 'in-progress' || s === 'processing' || s === 'running') return 'in_progress'
  if (s === 'completed' || s === 'complete' || s === 'succeeded' || s === 'success' || s === 'done') return 'completed'
  if (s === 'failed' || s === 'failure' || s === 'error' || s === 'canceled' || s === 'cancelled') return 'failed'
  if (url) return 'completed'
  if (error) return 'failed'
  return 'queued'
}

function extractTaskError(raw: Record<string, unknown>): string | null {
  if (typeof raw.error === 'string' && raw.error.trim()) return raw.error.trim()
  if (isObject(raw.error) && typeof raw.error.message === 'string' && raw.error.message.trim()) return raw.error.message.trim()
  if (typeof raw.failReason === 'string' && raw.failReason.trim()) return raw.failReason.trim()
  if (typeof raw.message === 'string' && raw.message.trim() && (raw.status === 'failed' || raw.status === 'error')) return raw.message.trim()
  return null
}

function normalizeVideoTask(raw: unknown, fallbackVideoId: string): AiVideoTask {
  const r: Record<string, unknown> = isObject(raw) ? raw : {}
  const candidates = [r.videoId, r.video_id, r.id]
  let videoId = ''
  for (let i = 0; i < candidates.length; i++) {
    const s = trimmedString(candidates[i])
    if (s) { videoId = s; break }
  }
  if (!videoId) videoId = fallbackVideoId
  if (!videoId) throw new ApiException(ERR.DEPENDENCY, 'AI video task response missing videoId', '', 'AI 视频服务返回异常，请稍后重试。')
  const url = typeof r.url === 'string' && r.url.trim() ? r.url.trim() : null
  const error = extractTaskError(r)
  const status = normalizeVideoStatus(r.status, url, error)
  let progress: number
  const p = finiteNumber(r.progress)
  if (p !== null) progress = Math.max(0, Math.min(100, p))
  else progress = status === 'completed' ? 100 : 0
  const task: AiVideoTask = { videoId, status, progress, url, error }
  const taskId = trimmedString(r.taskId !== undefined ? r.taskId : r.task_id)
  if (taskId) task.taskId = taskId
  const model = trimmedString(r.model)
  if (model) task.model = model
  const seconds = typeof r.seconds === 'number' && isFinite(r.seconds) ? String(r.seconds) : trimmedString(r.seconds)
  if (seconds) task.seconds = seconds
  const size = trimmedString(r.size)
  if (size) task.size = size
  if (r.simulated === true) task.simulated = true
  return task
}

/**
 * 创建视频生成任务：POST /v1/ai/videos。
 * 请求体只包含 `{ prompt, mode, seconds?, size?, aspectRatio?, seed?, firstFrame?, lastFrame?, images?, audios?, videos? }`，
 * 不传 model / provider / baseUrl / apiKey；后端负责模型选型、厂商任务创建与 videoId→model 映射。
 * 创建默认超时 60s；需要重试同一次创建时请复用 opts.idempotencyKey，避免重复提交付费任务。
 */
export async function createAiVideo(input: AiVideoCreateInput, opts: AiVideoCreateOptions = {}): Promise<AiVideoTask> {
  const body = buildVideoCreateBody(input)
  const timeoutMs = resolveTimeout(opts.timeoutMs, AI_VIDEO_CREATE_TIMEOUT_MS)
  const signal = opts.signal
  ensureNotAborted(signal, '视频创建已取消。')
  const idem = resolveIdempotencyKey(opts.idempotencyKey, 'ai-video')
  const res = await apiPost<unknown>('/v1/ai/videos', body, postOptions(idem, timeoutMs, signal))
  return normalizeVideoTask(await unwrapData(res), '')
}

/**
 * 查询视频生成任务：GET /v1/ai/videos/{videoId}。
 * 只传 videoId，不传 model（模型由后端保存的映射决定）；单次查询默认超时 30s。
 */
export async function getAiVideoTask(videoId: string, opts: AiVideoQueryOptions = {}): Promise<AiVideoTask> {
  const id = trimmedString(videoId)
  if (!id) throw invalid('videoId 不能为空。')
  const timeoutMs = resolveTimeout(opts.timeoutMs, AI_VIDEO_QUERY_TIMEOUT_MS)
  const signal = opts.signal
  ensureNotAborted(signal, '查询视频任务已取消。')
  const reqOpts: { timeoutMs: number; signal?: AbortSignal } = { timeoutMs }
  if (signal) reqOpts.signal = signal
  const res = await apiGet<unknown>('/v1/ai/videos/' + encodeURIComponent(id), {}, reqOpts)
  return normalizeVideoTask(await unwrapData(res), id)
}

function pollDelay(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise(function (resolve, reject) {
    let settled = false
    let timer: ReturnType<typeof setTimeout> | null = null
    const cleanup = function () {
      if (timer) { clearTimeout(timer); timer = null }
      if (signal) signal.removeEventListener('abort', onAbort)
    }
    const canceled = function () {
      return new ApiException(ERR.CANCELED, 'AI video polling canceled', '', '已取消等待视频生成。')
    }
    const onAbort = function () {
      if (settled) return
      settled = true; cleanup(); reject(canceled())
    }
    if (signal && signal.aborted) { reject(canceled()); return }
    if (signal) signal.addEventListener('abort', onAbort, { once: true })
    timer = setTimeout(function () {
      if (settled) return
      settled = true; cleanup(); resolve()
    }, ms)
  })
}

// 单次查询加上 abort / overall deadline 守卫，避免底层请求悬挂导致等待不结束。
function waitForTaskWithGuards(promise: Promise<AiVideoTask>, budgetMs: number, signal: AbortSignal | undefined, timeoutError: () => ApiException, canceledError: () => ApiException): Promise<AiVideoTask> {
  return new Promise(function (resolve, reject) {
    let settled = false
    let timer: ReturnType<typeof setTimeout> | null = null
    const cleanup = function () {
      if (timer) { clearTimeout(timer); timer = null }
      if (signal) signal.removeEventListener('abort', onAbort)
    }
    const finish = function (fn: () => void) {
      if (settled) return
      settled = true; cleanup(); fn()
    }
    const onAbort = function () { finish(function () { reject(canceledError()) }) }
    if (signal && signal.aborted) { reject(canceledError()); return }
    if (signal) signal.addEventListener('abort', onAbort, { once: true })
    timer = setTimeout(function () { finish(function () { reject(timeoutError()) }) }, Math.max(1, budgetMs))
    promise.then(
      function (task) { finish(function () { resolve(task) }) },
      function (err) { finish(function () { reject(err) }) }
    )
  })
}

/**
 * 轮询视频任务直至完成 / 失败 / 超时 / 取消。
 * - 默认每 2s 查询一次（首次立即查询），单次查询超时 30s，整体等待默认 15 分钟；
 * - completed 立即返回任务；failed 立即抛出 AiVideoTaskFailedError（附带 task），不无限等待；
 * - 整体超时抛出 ApiException(MPE-05-002)，取消抛出 ApiException(MPE-05-003)；
 * - 每次拿到状态都会调用 onProgress（含终态）；只查询 videoId，不传 model。
 * 注意：整体等待超时 != 任务失败；调用方应保留 videoId 稍后再查，不要重复提交创建请求。
 */
export async function waitForAiVideoTask(videoId: string, opts: AiVideoWaitOptions = {}): Promise<AiVideoTask> {
  const id = trimmedString(videoId)
  if (!id) throw invalid('videoId 不能为空。')
  const pollIntervalMs = opts.pollIntervalMs === undefined ? AI_VIDEO_POLL_INTERVAL_MS : opts.pollIntervalMs
  if (typeof pollIntervalMs !== 'number' || !isFinite(pollIntervalMs) || pollIntervalMs <= 0) throw invalid('pollIntervalMs 需为大于 0 的毫秒数。')
  const overallTimeoutMs = resolveTimeout(opts.timeoutMs, AI_VIDEO_WAIT_TIMEOUT_MS)
  const requestTimeoutMs = resolveTimeout(opts.requestTimeoutMs, AI_VIDEO_QUERY_TIMEOUT_MS, 'requestTimeoutMs')
  const signal = opts.signal
  const onProgress = opts.onProgress
  const canceledError = function () { return new ApiException(ERR.CANCELED, 'AI video polling canceled', '', '已取消等待视频生成。') }
  const timeoutError = function () { return new ApiException(ERR.TIMEOUT, 'AI video polling timeout after ' + overallTimeoutMs + 'ms', '', '视频生成等待超时，可稍后继续查询该任务进度。') }
  const startedAt = Date.now()
  if (signal && signal.aborted) throw canceledError()
  while (true) {
    if (signal && signal.aborted) throw canceledError()
    const remaining = overallTimeoutMs - (Date.now() - startedAt)
    if (remaining <= 0) throw timeoutError()
    let task: AiVideoTask
    try {
      const request = getAiVideoTask(id, { timeoutMs: Math.min(requestTimeoutMs, Math.max(1, remaining)), signal })
      task = await waitForTaskWithGuards(request, remaining, signal, timeoutError, canceledError)
    } catch (e) {
      if (signal && signal.aborted) throw canceledError()
      throw e
    }
    if (signal && signal.aborted) throw canceledError()
    if (typeof onProgress === 'function') onProgress(task)
    if (task.status === 'completed') return task
    if (task.status === 'failed') throw new AiVideoTaskFailedError(task)
    const left = overallTimeoutMs - (Date.now() - startedAt)
    if (left <= 0) throw timeoutError()
    await pollDelay(Math.min(pollIntervalMs, left), signal)
  }
}
