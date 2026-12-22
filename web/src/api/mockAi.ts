// 【演示 / 模拟构建专用】AI 模拟适配层：只在 mock 分支由 registry.ai.ts 载入。
// 规则：
// - 非敏感配置字段存 mockDb('ai.config')；API Key 只保存在模块内存变量，
//   绝不写入 localStorage / sessionStorage / IndexedDB / 日志 / URL，也绝不回传明文。
// - 所有回复、状态与测试连接结果都显式标注 simulated=true，不调用真实模型服务商。
import { mockDbGet, mockDbSet, mockDbRemove } from '@/api/mockDb'
import { AI_MOCK_PREFIX, getAiAssistant } from '@/data/ai'
import { AI_KEY_DEMO_MASK, maskKey, validateAiBaseUrl } from '@/utils/aiKeyMask'
import type { AiChatResult, AiConfigMasked, AiStatus, AiTestResult, AiUsage } from '@/api/aiConfig'

export const AI_CONFIG_DB_KEY = 'ai.config'
export const AI_TEST_SUCCESS_MESSAGE = '模拟测试通过（未连接真实模型服务商）'

export type MockAiScenario = 'timeout' | 'error' | 'quota-exceeded' | 'not-configured' | 'disabled' | null

type KeySource = 'demo' | 'memory' | 'cleared'

interface StoredAiConfig {
  provider: string
  baseUrl: string
  model: string
  enabled: boolean
  dailyQuota: number
  timeoutFallback: boolean
  timeoutMs: number
  keySource: KeySource
}

const DEFAULT_CONFIG: StoredAiConfig = {
  provider: 'OpenAI 兼容',
  baseUrl: 'https://api.example.com/v1',
  model: '薯宝大模型 · 主力',
  enabled: true,
  dailyQuota: 50,
  timeoutFallback: true,
  timeoutMs: 15000,
  keySource: 'demo'
}

// API Key 只存在这个模块变量里；刷新页面即丢失，不落任何浏览器存储。
let memoryKey: string | null = null
let scenario: MockAiScenario = null

// 模拟用量只保留在内存：按本地自然日与角色计数，仅统计 mock 成功回复；未使用过则无数据（null → 界面显示「—」）。
let usageDay = ''
const usageByRole: Record<string, number> = {}

function isFast(): boolean {
  try { return typeof window !== 'undefined' && (window as any).__MPE_FAST__ === true } catch (e) { return false }
}

function sleep(ms: number): Promise<void> {
  return new Promise(function (resolve) { setTimeout(resolve, ms) })
}

function todayKey(): string {
  const d = new Date()
  const p = function (n: number) { return (n < 10 ? '0' : '') + n }
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate())
}

function rollUsageDay() {
  const today = todayKey()
  if (usageDay !== today) {
    usageDay = today
    for (const k of Object.keys(usageByRole)) delete usageByRole[k]
  }
}

function usedToday(role: string): number {
  rollUsageDay()
  return usageByRole[role] || 0
}

function bumpUsage(role: string): number {
  rollUsageDay()
  usageByRole[role] = (usageByRole[role] || 0) + 1
  return usageByRole[role]
}

function strOr(v: unknown, fallback: string): string {
  return typeof v === 'string' && v.trim() ? v.trim() : fallback
}

function posIntOr(v: unknown, fallback: number): number {
  return typeof v === 'number' && isFinite(v) && v >= 1 ? Math.floor(v) : fallback
}

function readStored(): StoredAiConfig {
  let raw: unknown = null
  try { raw = mockDbGet(AI_CONFIG_DB_KEY, null) } catch (e) { raw = null }
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const keySource = obj.keySource === 'memory' || obj.keySource === 'cleared' || obj.keySource === 'demo'
    ? obj.keySource as KeySource
    : DEFAULT_CONFIG.keySource
  return {
    provider: strOr(obj.provider, DEFAULT_CONFIG.provider),
    baseUrl: strOr(obj.baseUrl, DEFAULT_CONFIG.baseUrl),
    model: strOr(obj.model, DEFAULT_CONFIG.model),
    enabled: typeof obj.enabled === 'boolean' ? obj.enabled : DEFAULT_CONFIG.enabled,
    dailyQuota: posIntOr(obj.dailyQuota, DEFAULT_CONFIG.dailyQuota),
    timeoutFallback: typeof obj.timeoutFallback === 'boolean' ? obj.timeoutFallback : DEFAULT_CONFIG.timeoutFallback,
    timeoutMs: posIntOr(obj.timeoutMs, DEFAULT_CONFIG.timeoutMs),
    keySource
  }
}

// 只持久化白名单内的非敏感字段；任何情况下都不会把 apiKey 写进存储。
function writeStored(cfg: StoredAiConfig) {
  const payload = {
    provider: cfg.provider,
    baseUrl: cfg.baseUrl,
    model: cfg.model,
    enabled: cfg.enabled,
    dailyQuota: cfg.dailyQuota,
    timeoutFallback: cfg.timeoutFallback,
    timeoutMs: cfg.timeoutMs,
    keySource: cfg.keySource
  }
  try { mockDbSet(AI_CONFIG_DB_KEY, payload) } catch (e) { /* 存储不可用时仅保留内存态 */ }
}

function keyView(cfg: StoredAiConfig): { keyConfigured: boolean; keyMasked: string } {
  if (memoryKey) return { keyConfigured: true, keyMasked: maskKey(memoryKey) }
  if (cfg.keySource === 'demo') return { keyConfigured: true, keyMasked: AI_KEY_DEMO_MASK }
  return { keyConfigured: false, keyMasked: '' }
}

function toMasked(cfg: StoredAiConfig): AiConfigMasked {
  const kv = keyView(cfg)
  return {
    provider: cfg.provider,
    baseUrl: cfg.baseUrl,
    model: cfg.model,
    keyConfigured: kv.keyConfigured,
    keyMasked: kv.keyMasked,
    enabled: cfg.enabled,
    dailyQuota: cfg.dailyQuota,
    timeoutFallback: cfg.timeoutFallback,
    timeoutMs: cfg.timeoutMs,
    simulated: true
  }
}

export function mockFetchAiConfig(): AiConfigMasked {
  return toMasked(readStored())
}

export function mockSaveAiConfig(params: Record<string, unknown>): { config: AiConfigMasked; simulated: boolean } {
  const current = readStored()
  const next: StoredAiConfig = {
    provider: params.provider !== undefined ? strOr(params.provider, current.provider) : current.provider,
    baseUrl: params.baseUrl !== undefined ? strOr(params.baseUrl, current.baseUrl) : current.baseUrl,
    model: params.model !== undefined ? strOr(params.model, current.model) : current.model,
    enabled: typeof params.enabled === 'boolean' ? params.enabled : current.enabled,
    dailyQuota: params.dailyQuota !== undefined ? posIntOr(params.dailyQuota, current.dailyQuota) : current.dailyQuota,
    timeoutFallback: typeof params.timeoutFallback === 'boolean' ? params.timeoutFallback : current.timeoutFallback,
    timeoutMs: params.timeoutMs !== undefined ? posIntOr(params.timeoutMs, current.timeoutMs) : current.timeoutMs,
    keySource: current.keySource
  }
  if (params.baseUrl !== undefined && validateAiBaseUrl(String(params.baseUrl)) !== null) {
    throw new Error('MPE-01-001')
  }
  // 留空不覆盖：只有非空 apiKey 才更新内存中的 Key，其余字段原样保留。
  const rawKey = typeof params.apiKey === 'string' ? params.apiKey.trim() : ''
  if (rawKey) {
    memoryKey = rawKey
    next.keySource = 'memory'
  }
  writeStored(next)
  return { config: toMasked(next), simulated: true }
}

export function mockClearAiKey(): { config: AiConfigMasked; simulated: boolean } {
  const current = readStored()
  memoryKey = null
  current.keySource = 'cleared'
  writeStored(current)
  return { config: toMasked(current), simulated: true }
}

export async function mockTestAiConnection(params: Record<string, unknown>): Promise<AiTestResult> {
  const fast = isFast()
  const delay = 600 + Math.floor(Math.random() * 301)
  if (!fast) await sleep(delay)
  const latencyMs = delay
  const fail = function (message: string): AiTestResult {
    return { ok: false, message, simulated: true, latencyMs }
  }
  const cfg = readStored()
  // 显式传入的参数优先（只用于本次测试，不落盘、不保存 apiKey）
  const targetUrl = typeof params.baseUrl === 'string' && params.baseUrl.trim() ? params.baseUrl : cfg.baseUrl
  const urlErr = validateAiBaseUrl(targetUrl)
  if (urlErr) return fail(urlErr)
  if (params.model !== undefined && !String(params.model).trim()) return fail('请输入模型名称')
  if (!cfg.enabled) return fail('AI 总开关已关闭，开启后再测试连接')
  return { ok: true, message: AI_TEST_SUCCESS_MESSAGE, simulated: true, latencyMs }
}

export function mockFetchAiStatus(role: string): AiStatus {
  const cfg = readStored()
  const used = usedToday(role || '')
  const remaining = Math.max(0, cfg.dailyQuota - used)
  return {
    configured: true,
    enabled: true,
    dailyQuota: cfg.dailyQuota,
    remaining,
    simulated: true,
    model: cfg.model
  }
}

export function mockFetchAiUsage(role: string): AiUsage | null {
  const used = usedToday(role || '')
  if (used <= 0) return null
  const cfg = readStored()
  return {
    used,
    quota: cfg.dailyQuota,
    remaining: Math.max(0, cfg.dailyQuota - used),
    simulated: true
  }
}

function clipText(text: string, max: number): string {
  const t = text.replace(/\s+/g, ' ').trim()
  return t.length > max ? t.slice(0, max) + '…' : t
}

function pickBySeed(list: string[], seed: string): string {
  if (!list.length) return ''
  let h = 0
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0
  return list[h % list.length]
}

function buildMockReply(role: string, text: string, skill?: string): string {
  const profile = getAiAssistant(role)
  const q = text.trim()
  if (!profile) {
    return AI_MOCK_PREFIX + '已收到你的问题「' + clipText(q, 28) + '」，当前角色暂无演示素材；这是一条演示模拟消息，未调用真实模型。'
  }
  if (profile.answers[q]) return AI_MOCK_PREFIX + profile.answers[q]
  const s = typeof skill === 'string' ? skill.trim() : ''
  if (s) {
    const bySkill = profile.skillReplies && profile.skillReplies[s]
    if (bySkill) return AI_MOCK_PREFIX + bySkill
    if (profile.answers[s]) return AI_MOCK_PREFIX + profile.answers[s]
  }
  for (const p of profile.prompts) {
    if (q === p || q.includes(p) || (q.length >= 4 && p.includes(q))) {
      const a = profile.answers[p]
      if (a) return AI_MOCK_PREFIX + a
    }
  }
  if (s) {
    return AI_MOCK_PREFIX + '围绕你选择的「' + clipText(s, 16) + '」场景：'
      + pickBySeed(profile.fallbacks, q + '|' + role).replace(/\{q\}/g, clipText(q, 24))
  }
  const tpl = pickBySeed(profile.fallbacks, q + '|' + role)
  return AI_MOCK_PREFIX + tpl.replace(/\{q\}/g, clipText(q, 24))
}

export async function mockAiChat(params: Record<string, unknown>): Promise<AiChatResult> {
  const role = typeof params.role === 'string' && params.role ? params.role : 'student'
  const text = typeof params.text === 'string' ? params.text.trim() : ''
  const skill = typeof params.skill === 'string' ? params.skill : undefined
  if (!isFast()) await sleep(320 + Math.floor(Math.random() * 181))

  if (scenario === 'timeout') {
    return { mode: 'timeout', simulated: true, message: '（演示模拟）AI 响应超时，请稍后重试。' }
  }
  if (scenario === 'error') {
    return { mode: 'error', simulated: true, message: '（演示模拟）AI 服务暂时不可用，请稍后再试。' }
  }
  if (scenario === 'not-configured') {
    return { mode: 'not-configured', simulated: true, message: '（演示模拟）AI 模拟回复当前不可用，请稍后再试。' }
  }
  if (scenario === 'disabled') {
    return { mode: 'disabled', simulated: true, message: '（演示模拟）AI 模拟回复当前不可用，请稍后再试。' }
  }
  if (scenario === 'quota-exceeded') {
    return { mode: 'quota-exceeded', simulated: true, remaining: 0, message: '（演示模拟）今日 AI 问答次数已用完，明天再来试试吧。' }
  }

  if (!text) return { mode: 'error', simulated: true, message: '请先输入内容。' }

  const cfg = readStored()
  const used = usedToday(role)
  if (cfg.dailyQuota > 0 && used >= cfg.dailyQuota) {
    return { mode: 'quota-exceeded', simulated: true, remaining: 0, message: '今日 AI 问答次数已用完，明天再来试试吧。' }
  }
  const reply = buildMockReply(role, text, skill)
  const newUsed = bumpUsage(role)
  return {
    mode: 'ok',
    reply,
    simulated: true,
    remaining: cfg.dailyQuota > 0 ? Math.max(0, cfg.dailyQuota - newUsed) : null,
    message: '演示模拟回复（未调用真实模型服务商）'
  }
}

// ---------- 单元测试辅助 ----------
export function setMockAiScenario(next: MockAiScenario) {
  scenario = next === undefined ? null : next
}

export function getMockAiScenario(): MockAiScenario {
  return scenario
}

export function resetMockAiForTests() {
  memoryKey = null
  scenario = null
  usageDay = ''
  for (const k of Object.keys(usageByRole)) delete usageByRole[k]
  try { mockDbRemove(AI_CONFIG_DB_KEY) } catch (e) { /* 忽略 */ }
}
