import { computed, onMounted, ref } from 'vue'
import { aiChat, fetchAiStatus } from '@/api/aiConfig'
import type { AiStatus } from '@/api/aiConfig'

// 教师端 AI 入口统一走 ai-services 的 fetchAiStatus / aiChat：
// - 未配置 / 被禁用：不发起请求，页内给出明确提示，不弹错误、不伪造成功；
// - 请求中：按钮 loading + disabled，防连点；
// - 超时 / 取消 / 失败：保留各页原有的降级模板文案；
// - 成功：结果弹窗显式标注「演示模拟回复」（simulated）。

export type TeacherAiMode = 'idle' | 'loading' | 'ready' | 'unconfigured' | 'disabled' | 'quota' | 'degraded'

export interface TeacherAiState {
  open: boolean
  title: string
  mode: TeacherAiMode
  reply: string
  simulated: boolean
  message: string
  degradedText: string
  loadingText: string
}

export interface TeacherAiRequest {
  title: string
  prompt: string
  degradedText: string
  loadingText?: string
  /** 演示控制台切到 degraded 状态时：不再请求，直接展示降级模板文案 */
  pageDegraded?: boolean
  skill?: string
}

function idleState(): TeacherAiState {
  return { open: false, title: '', mode: 'idle', reply: '', simulated: false, message: '', degradedText: '', loadingText: '' }
}

export function useTeacherAi() {
  const aiState = ref<TeacherAiState>(idleState())
  const aiBusy = ref(false)
  const statusLoaded = ref(false)
  const statusKnown = ref(false)
  const statusConfigured = ref(false)
  const statusEnabled = ref(false)
  const statusSimulated = ref(false)
  let activeReq = 0

  async function refreshStatus(): Promise<void> {
    try {
      const s: AiStatus = await fetchAiStatus('teacher')
      statusConfigured.value = !!s.configured
      statusEnabled.value = s.enabled === true
      statusSimulated.value = !!s.simulated
      statusKnown.value = true
    } catch (e) {
      // 状态查询失败不弹错、不阻塞页面；点击 AI 按钮时由 aiChat 返回真实状态
      statusKnown.value = false
    } finally {
      statusLoaded.value = true
    }
  }

  // 非空时表示 AI 不可用：'AI 服务尚未配置' / 'AI 服务已停用'
  const statusTitle = computed(function () {
    if (!statusLoaded.value || !statusKnown.value) return ''
    if (!statusConfigured.value) return 'AI 服务尚未配置'
    if (!statusEnabled.value) return 'AI 服务已停用'
    return ''
  })
  const statusUnavailable = computed(function () { return statusTitle.value !== '' })

  function closeAi() {
    activeReq++
    aiBusy.value = false
    aiState.value = idleState()
  }

  function baseState(title: string, mode: TeacherAiMode, opts: TeacherAiRequest): TeacherAiState {
    return {
      open: true,
      title: title,
      mode: mode,
      reply: '',
      simulated: false,
      message: '',
      degradedText: opts.degradedText,
      loadingText: opts.loadingText || 'AI 正在生成，请稍候…'
    }
  }

  function applyResult(title: string, opts: TeacherAiRequest, res: Awaited<ReturnType<typeof aiChat>>): void {
    const base = baseState(title, 'degraded', opts)
    if (res.mode === 'ok') {
      base.mode = 'ready'
      base.reply = String(res.reply || '')
      base.simulated = !!res.simulated
      base.message = res.message || ''
    } else if (res.mode === 'not-configured') {
      statusLoaded.value = true
      statusKnown.value = true
      statusConfigured.value = false
      base.mode = 'unconfigured'
      base.message = res.message || ''
      base.simulated = !!res.simulated
    } else if (res.mode === 'disabled') {
      statusLoaded.value = true
      statusKnown.value = true
      statusEnabled.value = false
      base.mode = 'disabled'
      base.message = res.message || ''
      base.simulated = !!res.simulated
    } else if (res.mode === 'quota-exceeded') {
      base.mode = 'quota'
      base.message = res.message || ''
      base.simulated = !!res.simulated
    } else {
      // timeout / canceled / error：保留原降级提示文案
      base.mode = 'degraded'
      base.message = res.message || ''
    }
    aiState.value = base
  }

  async function runAi(opts: TeacherAiRequest): Promise<void> {
    if (aiBusy.value) return
    const title = opts.title
    if (opts.pageDegraded) {
      aiState.value = baseState(title, 'degraded', opts)
      return
    }
    // 已确认未配置 / 被禁用：不发起请求，直接展示页内提示
    if (statusLoaded.value && statusKnown.value) {
      if (!statusConfigured.value) {
        aiState.value = baseState(title, 'unconfigured', opts)
        return
      }
      if (!statusEnabled.value) {
        aiState.value = baseState(title, 'disabled', opts)
        return
      }
    }
    const my = ++activeReq
    aiBusy.value = true
    aiState.value = baseState(title, 'loading', opts)
    try {
      const input: { text: string; skill?: string } = { text: opts.prompt }
      if (opts.skill) input.skill = opts.skill
      const res = await aiChat('teacher', input)
      if (my !== activeReq) return
      applyResult(title, opts, res)
    } catch (e) {
      if (my !== activeReq) return
      aiState.value = baseState(title, 'degraded', opts)
    } finally {
      if (my === activeReq) aiBusy.value = false
    }
  }

  onMounted(function () { void refreshStatus() })

  return {
    aiState,
    aiBusy,
    statusLoaded,
    statusKnown,
    statusConfigured,
    statusEnabled,
    statusSimulated,
    statusTitle,
    statusUnavailable,
    refreshStatus,
    runAi,
    closeAi
  }
}
