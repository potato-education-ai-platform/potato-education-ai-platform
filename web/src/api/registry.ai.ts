// 演示 / mock 构建专用的 AI 模拟接口注册表：由 core-auth 的 registry.ts 在 mock 分支调用 setupAiApi()。
// 正式构建不会载入本文件与 mockAi.ts（不注册任何模拟 AI 路由）。
import { register } from '@/api/client'
import {
  mockFetchAiConfig,
  mockSaveAiConfig,
  mockClearAiKey,
  mockTestAiConnection,
  mockFetchAiStatus,
  mockFetchAiUsage,
  mockAiChat
} from './mockAi'

type ResolverMeta = { method?: string; idempotencyKey?: string }

const SAVE_FIELDS = ['provider', 'baseUrl', 'model', 'apiKey', 'enabled', 'dailyQuota', 'timeoutFallback', 'timeoutMs']

function isSavePayload(params: Record<string, unknown>): boolean {
  for (const k of SAVE_FIELDS) {
    if (Object.prototype.hasOwnProperty.call(params || {}, k)) return true
  }
  return false
}

function metaMethod(meta: ResolverMeta | string | undefined, params: Record<string, unknown>, expectPost: boolean): string {
  if (typeof meta === 'string') return meta.toUpperCase()
  if (meta && typeof meta.method === 'string') return meta.method.toUpperCase()
  // client 未传 method 时按负载字段推断：/v1/admin/ai/config 同时承载 GET 读取与 POST 保存
  if (expectPost) return isSavePayload(params) ? 'POST' : 'GET'
  return ''
}

export function setupAiApi() {
  // GET 读取脱敏配置；POST 保存配置（apiKey 可缺省=不修改）
  register('/v1/admin/ai/config', function (params: Record<string, unknown>, meta?: ResolverMeta | string) {
    const method = metaMethod(meta, params, true)
    if (method === 'POST') return mockSaveAiConfig(params || {})
    if (method === 'GET' || !method) return mockFetchAiConfig()
    return mockSaveAiConfig(params || {})
  })
  register('/v1/admin/ai/key/clear', function () { return mockClearAiKey() })
  register('/v1/admin/ai/test', function (params: Record<string, unknown>) { return mockTestAiConnection(params || {}) })
  register('/v1/ai/status', function (params: Record<string, unknown>) {
    return mockFetchAiStatus(String((params && params.role) || ''))
  })
  register('/v1/ai/usage', function (params: Record<string, unknown>) {
    return mockFetchAiUsage(String((params && params.role) || ''))
  })
  register('/v1/ai/chat', function (params: Record<string, unknown>) { return mockAiChat(params || {}) })
}
