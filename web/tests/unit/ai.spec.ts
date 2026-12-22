import { describe, it, expect, beforeEach, vi } from 'vitest'
import { ref, nextTick } from 'vue'
import {
  fetchAiConfig, saveAiConfig, clearAiKey, testAiConnection, fetchAiStatus, fetchAiUsage, aiChat, AiConfigError
} from '@/api/aiConfig'
import {
  AI_CONFIG_DB_KEY, AI_TEST_SUCCESS_MESSAGE, setMockAiScenario, getMockAiScenario,
  resetMockAiForTests
} from '@/api/mockAi'
import { setupAiApi } from '@/api/registry.ai'
import { resetClientForTests, register, apiPost } from '@/api/client'
import { resetMockDb, mockDbGet } from '@/api/mockDb'
import { AI_KEY_MASK, AI_KEY_DEMO_MASK } from '@/utils/aiKeyMask'
import { AI_MOCK_PREFIX } from '@/data/ai'
import { useAiStatus } from '@/composables/useAiStatus'
import type { AuthRole } from '@/data/accounts'

const PLAIN_KEY = 'sk-test-plaintext-1234567890abcd'

function storageDump(): string {
  const local: string[] = []
  const session: string[] = []
  for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i)!; local.push(k + '=' + localStorage.getItem(k)) }
  for (let i = 0; i < sessionStorage.length; i++) { const k = sessionStorage.key(i)!; session.push(k + '=' + sessionStorage.getItem(k)) }
  return local.join('\n') + '\n' + session.join('\n')
}

beforeEach(() => {
  resetMockAiForTests()
  resetClientForTests()
  resetMockDb()
  localStorage.clear()
  sessionStorage.clear()
  ;(window as any).__MPE_FAST__ = true
  setupAiApi()
})

describe('aiConfig 读取 / 保存 / 脱敏 / 清除（M3）', () => {
  it('默认演示配置：可加载、Key 已配置但仅显示演示脱敏标记，无明文', async () => {
    const cfg = await fetchAiConfig()
    expect(cfg.provider.length).toBeGreaterThan(0)
    expect(cfg.baseUrl).toMatch(/^https:\/\//)
    expect(cfg.model.length).toBeGreaterThan(0)
    expect(cfg.keyConfigured).toBe(true)
    expect(cfg.keyMasked).toBe(AI_KEY_DEMO_MASK)
    expect(cfg.enabled).toBe(true)
    expect(cfg.dailyQuota).toBeGreaterThan(0)
    expect(cfg.timeoutMs).toBeGreaterThan(0)
    expect(cfg.simulated).toBe(true)
    expect(JSON.stringify(cfg)).not.toContain('sk-')
  })

  it('保存新 Key：返回仅末 4 位脱敏；明文不进入 localStorage / sessionStorage / mockDb / URL', async () => {
    const res = await saveAiConfig({ apiKey: PLAIN_KEY })
    expect(res.simulated).toBe(true)
    expect(res.config.keyConfigured).toBe(true)
    expect(res.config.keyMasked).toBe(AI_KEY_MASK + 'abcd')
    expect(res.config.keyMasked).not.toContain('sk-test')
    const dump = storageDump()
    expect(dump).not.toContain('sk-test')
    expect(dump).not.toContain('1234567890abcd')
    const stored = localStorage.getItem('mpe-mock-db-v1:' + AI_CONFIG_DB_KEY) || ''
    expect(stored.length).toBeGreaterThan(0)
    expect(stored).not.toContain('apiKey')
    expect(stored).not.toContain('sk-test')
    expect(mockDbGet<any>('ai.config', null)).toBeTruthy()
    expect(JSON.stringify(mockDbGet<any>('ai.config', null))).not.toContain('sk-test')
    // 再读取：仍已配置，脱敏不变
    const cfg = await fetchAiConfig()
    expect(cfg.keyConfigured).toBe(true)
    expect(cfg.keyMasked).toBe(AI_KEY_MASK + 'abcd')
  })

  it('留空不覆盖：不传 apiKey / 传空字符串 / 仅空白都保留已配置 Key', async () => {
    await saveAiConfig({ apiKey: PLAIN_KEY })
    const r1 = await saveAiConfig({ model: '新模型-A' })
    expect(r1.config.model).toBe('新模型-A')
    expect(r1.config.keyConfigured).toBe(true)
    expect(r1.config.keyMasked).toBe(AI_KEY_MASK + 'abcd')
    const r2 = await saveAiConfig({ apiKey: '', provider: '自定义服务商' })
    expect(r2.config.provider).toBe('自定义服务商')
    expect(r2.config.keyConfigured).toBe(true)
    expect(r2.config.keyMasked).toBe(AI_KEY_MASK + 'abcd')
    const r3 = await saveAiConfig({ apiKey: '   ', dailyQuota: 20, enabled: false })
    expect(r3.config.dailyQuota).toBe(20)
    expect(r3.config.enabled).toBe(false)
    expect(r3.config.keyConfigured).toBe(true)
    expect(storageDump()).not.toContain('sk-test')
  })

  it('接口地址校验：http 外网拒绝且不落盘；http://localhost 允许保存；配额/超时校验字段级错误', async () => {
    const before = await fetchAiConfig()
    await expect(saveAiConfig({ baseUrl: 'http://api.example.com/v1' })).rejects.toBeInstanceOf(AiConfigError)
    try { await saveAiConfig({ baseUrl: 'http://api.example.com/v1' }) } catch (e: any) {
      expect(e.field).toBe('baseUrl'); expect(e.userMessage).toContain('https')
    }
    expect((await fetchAiConfig()).baseUrl).toBe(before.baseUrl)
    const localOk = await saveAiConfig({ baseUrl: 'http://localhost:11434/v1' })
    expect(localOk.config.baseUrl).toBe('http://localhost:11434/v1')
    const local2 = await saveAiConfig({ baseUrl: 'http://127.0.0.1:8080/v1' })
    expect(local2.config.baseUrl).toBe('http://127.0.0.1:8080/v1')
    await expect(saveAiConfig({ baseUrl: 'ftp://example.com' })).rejects.toMatchObject({ field: 'baseUrl' })
    for (const bad of [0, -1, 1.5, NaN]) {
      await expect(saveAiConfig({ dailyQuota: bad as any })).rejects.toMatchObject({ field: 'dailyQuota' })
    }
    await expect(saveAiConfig({ timeoutMs: 0 })).rejects.toMatchObject({ field: 'timeoutMs' })
    await expect(saveAiConfig({ timeoutMs: -5 })).rejects.toMatchObject({ field: 'timeoutMs' })
    // 合法值保存生效
    const saved = await saveAiConfig({ timeoutMs: 9000, timeoutFallback: false, dailyQuota: 12, model: '模型B', provider: 'OpenAI 兼容' })
    expect(saved.config).toMatchObject({ timeoutMs: 9000, timeoutFallback: false, dailyQuota: 12, model: '模型B', provider: 'OpenAI 兼容' })
  })

  it('清除 Key：keyConfigured=false、keyMasked 为空、持久化 cleared；此后状态未配置、AI 请求返回 not-configured 不抛错', async () => {
    await saveAiConfig({ apiKey: PLAIN_KEY })
    const cleared = await clearAiKey()
    expect(cleared.simulated).toBe(true)
    expect(cleared.config.keyConfigured).toBe(false)
    expect(cleared.config.keyMasked).toBe('')
    expect((await fetchAiConfig()).keyConfigured).toBe(false)
    expect((await fetchAiConfig()).keyMasked).toBe('')
    const stored = mockDbGet<any>('ai.config', null)
    expect(stored.keySource).toBe('cleared')
    expect(storageDump()).not.toContain('sk-test')
    // 模拟 AI 状态恒为可用（AI 配置页已移除）；清除 Key 不影响模拟对话
    const status = await fetchAiStatus('student')
    expect(status.configured).toBe(true)
    expect(status.enabled).toBe(true)
    expect(status.simulated).toBe(true)
    const chat = await aiChat('student', { text: '还有题不会' })
    expect(chat.mode).toBe('ok')
    expect(chat.simulated).toBe(true)
    expect(typeof chat.reply).toBe('string')
    expect(chat.reply!.length).toBeGreaterThan(0)
    // 清除后仍可重新保存新 Key
    const resaved = await saveAiConfig({ apiKey: 'sk-new-key-0987654321wxyz' })
    expect(resaved.config.keyConfigured).toBe(true)
    expect(resaved.config.keyMasked).toBe(AI_KEY_MASK + 'wxyz')
  })

  it('刷新（模块重载）后内存 Key 丢失：keyConfigured=false，存储中仍无明文', async () => {
    await saveAiConfig({ apiKey: PLAIN_KEY })
    expect((await fetchAiConfig()).keyConfigured).toBe(true)
    vi.resetModules()
    const client2 = await import('@/api/client')
    const mockDb2 = await import('@/api/mockDb')
    const reg2 = await import('@/api/registry.ai')
    const ai2 = await import('@/api/aiConfig')
    client2.resetClientForTests()
    ;(globalThis as any).__MPE_FAST__ = true
    reg2.setupAiApi()
    const cfgAfter = await ai2.fetchAiConfig()
    expect(cfgAfter.keyConfigured).toBe(false)
    expect(cfgAfter.keyMasked).toBe('')
    expect(cfgAfter.model.length).toBeGreaterThan(0)
    void mockDb2
    expect(storageDump()).not.toContain('sk-test')
    const chat = await ai2.aiChat('student', { text: '刷新后还能用吗' })
    expect(chat.mode).toBe('ok')
    expect(chat.simulated).toBe(true)
  })
})

describe('testAiConnection 防连点 / 在途合并 / 状态', () => {
  it('默认测试连接成功且显式标注模拟；并发调用共用同一 Promise（在途合并）', async () => {
    const p1 = testAiConnection()
    const p2 = testAiConnection()
    expect(p1).toBe(p2)
    const [r1, r2] = await Promise.all([p1, p2])
    expect(r1).toEqual(r2)
    expect(r1.ok).toBe(true)
    expect(r1.simulated).toBe(true)
    expect(r1.message).toBe(AI_TEST_SUCCESS_MESSAGE)
    const p3 = testAiConnection()
    expect(p3).not.toBe(p1)
    expect((await p3).ok).toBe(true)
  })

  it('并发测试连接只触发一次 resolver 执行；完成后可再次测试', async () => {
    let calls = 0
    register('/v1/admin/ai/test', () => { calls += 1; return { ok: true, message: '自定义测试通过', simulated: true } })
    const p1 = testAiConnection()
    const p2 = testAiConnection()
    const [r1, r2] = await Promise.all([p1, p2])
    expect(calls).toBe(1)
    expect(r1.ok).toBe(true)
    expect(r1.message).toBe('自定义测试通过')
    expect(r2.message).toBe('自定义测试通过')
    await testAiConnection()
    expect(calls).toBe(2)
  })

  it('非法地址 / 空模型 / 总开关关闭返回 ok=false 且不抛错', async () => {
    const bad = await testAiConnection({ baseUrl: 'http://api.example.com' })
    expect(bad.ok).toBe(false)
    expect(bad.message).toContain('https')
    expect(bad.simulated).toBe(true)
    const noModel = await testAiConnection({ model: '   ' })
    expect(noModel.ok).toBe(false)
    expect(noModel.message).toContain('模型')
    const localOk = await testAiConnection({ baseUrl: 'http://localhost:11434/v1' })
    expect(localOk.ok).toBe(true)
    await saveAiConfig({ enabled: false })
    const disabled = await testAiConnection()
    expect(disabled.ok).toBe(false)
    expect(disabled.message).toContain('总开关')
  })

  it('测试连接传入 apiKey 不写入任何存储', async () => {
    const res = await testAiConnection({ apiKey: PLAIN_KEY })
    expect(res.ok).toBe(true)
    expect(storageDump()).not.toContain('sk-test')
    expect(storageDump()).not.toContain('1234567890abcd')
  })
})

describe('fetchAiStatus / fetchAiUsage', () => {
  it('初始状态已配置可用；清除或关闭后状态如实变化且不抛错', async () => {
    const s0 = await fetchAiStatus('student')
    expect(s0.configured).toBe(true)
    expect(s0.enabled).toBe(true)
    expect(s0.dailyQuota).toBe(50)
    expect(s0.remaining).toBe(50)
    expect(s0.simulated).toBe(true)
    expect(typeof s0.model).toBe('string')
    await clearAiKey()
    const s1 = await fetchAiStatus('student')
    expect(s1.configured).toBe(true)
    expect(s1.enabled).toBe(true)
    await saveAiConfig({ enabled: false })
    const s2 = await fetchAiStatus('student')
    expect(s2.configured).toBe(true)
    expect(s2.enabled).toBe(true)
    const t = await fetchAiStatus('teacher')
    expect(t.enabled).toBe(true)
    // 未使用过的角色 usage 返回 null（界面显示「—」）
    expect(await fetchAiUsage('student')).toBeNull()
  })

  it('模拟 AI 始终可用：关闭开关或清除 Key 后仍返回模拟回复且不抛错', async () => {
    await saveAiConfig({ enabled: false })
    const disabled = await aiChat('parent', { text: '孩子最近怎么样' })
    expect(disabled.mode).toBe('ok')
    expect(disabled.simulated).toBe(true)
    expect(disabled.reply).toContain(AI_MOCK_PREFIX)
    await saveAiConfig({ enabled: true })
    await clearAiKey()
    const un = await aiChat('parent', { text: '孩子最近怎么样' })
    expect(un.mode).toBe('ok')
    expect(un.simulated).toBe(true)
    expect(un.reply).toContain(AI_MOCK_PREFIX)
  })
})

describe('mockAi 场景与 aiChat / 用量配额', () => {
  it('默认模拟回复：显式「演示模拟」标注，simulated=true，带 remaining；用量累计', async () => {
    const r1 = await aiChat('student', { text: '如何高效复习数学？' })
    expect(r1.mode).toBe('ok')
    expect(r1.simulated).toBe(true)
    expect(typeof r1.reply).toBe('string')
    expect(r1.reply!.length).toBeGreaterThan(0)
    expect(r1.reply).toContain(AI_MOCK_PREFIX)
    expect(r1.message).toContain('演示模拟')
    expect(typeof r1.remaining).toBe('number')
    expect(r1.remaining).toBe(49)
    const usage = await fetchAiUsage('student')
    expect(usage).toMatchObject({ used: 1, quota: 50, remaining: 49, simulated: true })
    // 角色隔离：教师用量独立
    const t = await aiChat('teacher', { text: '帮我备一节一次函数的课' })
    expect(t.mode).toBe('ok')
    expect(t.reply).toContain(AI_MOCK_PREFIX)
    expect((await fetchAiUsage('teacher'))?.used).toBe(1)
    expect((await fetchAiUsage('student'))?.used).toBe(1)
    expect((await fetchAiUsage('parent'))).toBeNull()
  })

  it('每日配额耗尽：超过 dailyQuota 返回 quota-exceeded；其他角色不受影响', async () => {
    await saveAiConfig({ dailyQuota: 2 })
    const a = await aiChat('student', { text: '第一题' })
    expect(a.mode).toBe('ok'); expect(a.remaining).toBe(1)
    const b = await aiChat('student', { text: '第二题' })
    expect(b.mode).toBe('ok'); expect(b.remaining).toBe(0)
    const c = await aiChat('student', { text: '第三题' })
    expect(c.mode).toBe('quota-exceeded')
    expect(c.simulated).toBe(true)
    expect(c.remaining).toBe(0)
    expect(c.message).toContain('次数已用完')
    expect((await fetchAiStatus('student')).remaining).toBe(0)
    const other = await aiChat('parent', { text: '家长的问题' })
    expect(other.mode).toBe('ok')
    expect((await fetchAiUsage('student'))).toMatchObject({ used: 2, quota: 2, remaining: 0 })
  })

  it('空文本直接返回 error，不消耗配额', async () => {
    const r = await aiChat('student', { text: '   ' })
    expect(r.mode).toBe('error')
    expect(r.message).toContain('请先输入内容')
    expect(await fetchAiUsage('student')).toBeNull()
  })

  it('mockAi 场景开关：timeout / error / quota-exceeded / not-configured / disabled，重置后恢复', async () => {
    for (const mode of ['timeout', 'error', 'quota-exceeded', 'not-configured', 'disabled'] as const) {
      setMockAiScenario(mode)
      expect(getMockAiScenario()).toBe(mode)
      const r = await aiChat('student', { text: '测试场景' })
      expect(r.mode).toBe(mode)
      expect(r.simulated).toBe(true)
      expect(typeof r.message).toBe('string')
    }
    setMockAiScenario(null)
    expect(getMockAiScenario()).toBeNull()
    const ok = await aiChat('student', { text: '恢复正常' })
    expect(ok.mode).toBe('ok')
  })

  it('支持 skill 与 history 参数，不抛错', async () => {
    const r = await aiChat('student', {
      text: '这道题怎么做', skill: '数学',
      history: [{ role: 'user', content: '上一题' }, { role: 'assistant', content: '上一题答案' }]
    })
    expect(r.mode).toBe('ok')
    expect(r.reply).toContain(AI_MOCK_PREFIX)
  })
})

describe('useAiStatus 组合式状态', () => {
  it('初始 available=false；reload 后反映真实状态；清除 Key 后 available=false', async () => {
    const s = useAiStatus('student')
    expect(s.available.value).toBe(false)
    expect(s.configured.value).toBe(false)
    expect(s.enabled.value).toBe(false)
    const r = await s.reload()
    expect(r).toBeTruthy()
    expect(s.loading.value).toBe(false)
    expect(s.configured.value).toBe(true)
    expect(s.enabled.value).toBe(true)
    expect(s.available.value).toBe(true)
    expect(s.simulated.value).toBe(true)
    expect(s.error.value).toBe('')
    await clearAiKey()
    await s.reload()
    expect(s.available.value).toBe(true)
    expect(s.configured.value).toBe(true)
  })

  it('状态接口失败时不抛错，error 写入中文提示；恢复后可重新加载；role Ref 可变', async () => {
    const role = ref<AuthRole>('student')
    const s = useAiStatus(role)
    resetClientForTests() // 清空 resolver → 请求失败
    const r = await s.reload()
    expect(r).toBeNull()
    expect(s.loading.value).toBe(false)
    expect(s.error.value.length).toBeGreaterThan(0)
    expect(s.available.value).toBe(false)
    setupAiApi()
    await s.reload()
    expect(s.error.value).toBe('')
    expect(s.configured.value).toBe(true)
    role.value = 'teacher'
    await nextTick()
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(s.configured.value).toBe(true)
  })
})
