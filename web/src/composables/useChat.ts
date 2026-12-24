import { nextTick, ref, unref, type Ref } from 'vue'
import { isAuthRole, type AuthRole } from '@/data/accounts'
import { aiChat, type AiChatHistoryItem, type AiChatResult } from '@/api/aiConfig'
import { aiChatWithMedia } from '@/api/aiMedia'
import { newIdempotencyKey } from '@/api/client'
import { useUi } from '@/stores/ui'

export interface ChatMsg {
  id?: string
  who: 'me' | 'ai' | 'other'
  name?: string
  avatar?: string
  text: string
  day?: string
  card?: any
  image?: string
  steps?: string[]
  /** 该条回复是否为演示模拟（mock）内容，界面据此展示「演示模拟回复」标签 */
  simulated?: boolean
  /** 该条用户消息本轮未得到回复（失败 / 超时 / 取消），可调用 retryLast 重试 */
  failed?: boolean
}

export type ChatStatus = 'idle' | 'loading' | 'ready' | 'not-configured' | 'disabled' | 'quota-exceeded' | 'timeout' | 'error' | 'canceled'

export interface SendExtra {
  skill?: string
  signal?: AbortSignal
  /** 拍照解题等图片输入：真实模式经 /v1/ai/chat 的多模态契约发送；演示模式不发送照片。 */
  images?: string[]
}

export interface UseChatOptions {
  role: AuthRole | Ref<AuthRole>
  initial: ChatMsg[]
  replies?: string[]
  logRef?: Ref<HTMLElement | null>
}

interface Attempt {
  text: string
  skill?: string
  history: AiChatHistoryItem[]
  key: string
  msg: ChatMsg
  signal?: AbortSignal
  images: string[]
  succeeded: boolean
}

const MAX_MESSAGES = 200

function makeId(prefix: string): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return prefix + '-' + crypto.randomUUID()
  } catch (e) { /* 回退到时间戳 + 随机数 */ }
  return prefix + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10)
}

// 会话状态机：空内容拦截、同步 typing 防连点、统一走 aiChat（真实 / 模拟分流）、
// 处理加载 / 超时 / 取消 / 配额 / 未配置 / 禁用，自动滚底；不保留旧的 900ms 写死假回复。
export function useChat(options: UseChatOptions) {
  const role = options.role
  const logRef = options.logRef
  const replies = options.replies
  const messages = ref<ChatMsg[]>((options.initial || []).slice())
  const typing = ref(false)
  const error = ref('')
  const status = ref<ChatStatus>('idle')
  const simulated = ref(false)

  let replyIdx = 0
  let seqCounter = 0
  let activeController: AbortController | null = null
  let lastAttempt: Attempt | null = null

  function roleValue(): AuthRole {
    const r = unref(role)
    return isAuthRole(r) ? r : 'student'
  }

  function scroll() {
    if (!logRef) return
    nextTick(function () {
      const el = logRef.value
      if (el) el.scrollTop = el.scrollHeight
    })
  }

  function trimMessages() {
    if (messages.value.length > MAX_MESSAGES) {
      messages.value.splice(0, messages.value.length - MAX_MESSAGES)
    }
  }

  function snapshotHistory(): AiChatHistoryItem[] {
    return messages.value
      .filter(function (m) { return (m.who === 'me' || m.who === 'ai') && typeof m.text === 'string' && m.text.trim() !== '' })
      .slice(-10)
      .map(function (m) { return { role: m.who === 'me' ? 'user' as const : 'assistant' as const, content: m.text.trim() } })
  }

  function warnEmpty() {
    try { useUi().toast('请先输入内容', 'warn') } catch (e) { /* 无 Pinia 环境（如单测）时忽略提示 */ }
  }

  function applyResult(res: AiChatResult, attempt: Attempt): boolean {
    if (res.mode === 'ok') {
      let reply = typeof res.reply === 'string' ? res.reply.trim() : ''
      let isSim = res.simulated === true
      if (!reply && replies && replies.length) {
        const pick = replies[replyIdx % replies.length]
        replyIdx++
        reply = typeof pick === 'string' ? pick.trim() : ''
        if (reply) isSim = true
      }
      if (!reply) {
        status.value = 'error'
        error.value = 'AI 没有返回内容，请稍后重试。'
        simulated.value = false
        attempt.succeeded = false
        attempt.msg.failed = true
        return false
      }
      messages.value.push({ id: makeId('msg'), who: 'ai', avatar: '薯', text: reply, simulated: isSim })
      trimMessages()
      simulated.value = isSim
      status.value = 'ready'
      error.value = ''
      attempt.succeeded = true
      delete attempt.msg.failed
      scroll()
      return true
    }
    attempt.succeeded = false
    simulated.value = false
    if (res.mode === 'not-configured') {
      status.value = 'not-configured'
      error.value = res.message || 'AI 助手还没有配置，请联系管理员完成设置。'
    } else if (res.mode === 'disabled') {
      status.value = 'disabled'
      error.value = res.message || 'AI 助手已关闭，暂时无法提问。'
    } else if (res.mode === 'quota-exceeded') {
      status.value = 'quota-exceeded'
      error.value = res.message || '今日 AI 问答次数已用完，明天再来试试吧。'
    } else if (res.mode === 'timeout') {
      status.value = 'timeout'
      error.value = res.message || 'AI 响应超时了，请稍后重试。'
      attempt.msg.failed = true
    } else if (res.mode === 'canceled') {
      status.value = 'canceled'
      error.value = res.message || '已取消本次提问。'
      attempt.msg.failed = true
    } else {
      status.value = 'error'
      error.value = res.message || 'AI 服务暂时不可用，请稍后再试。'
      attempt.msg.failed = true
    }
    scroll()
    return false
  }

  async function runAttempt(attempt: Attempt): Promise<boolean> {
    if (typing.value) return false
    const mySeq = ++seqCounter
    typing.value = true
    status.value = 'loading'
    error.value = ''
    simulated.value = false
    const controller = new AbortController()
    activeController = controller
    const ext = attempt.signal
    const onExtAbort = function () { controller.abort() }
    if (ext) {
      if (ext.aborted) controller.abort()
      else { try { ext.addEventListener('abort', onExtAbort, { once: true }) } catch (e) { /* 忽略 */ } }
    }
    scroll()
    try {
      const opts = { idempotencyKey: attempt.key, signal: controller.signal }
      const res = !__USE_MOCK__ && attempt.images.length > 0
        ? await aiChatWithMedia(
          roleValue(),
          { text: attempt.text, skill: attempt.skill, history: attempt.history, images: attempt.images },
          opts
        )
        : await aiChat(
          roleValue(),
          { text: attempt.text, skill: attempt.skill, history: attempt.history },
          opts
        )
      if (mySeq !== seqCounter) return false
      return applyResult(res, attempt)
    } catch (e: any) {
      if (mySeq !== seqCounter) return false
      const canceled = controller.signal.aborted || (ext ? ext.aborted : false)
      const res: AiChatResult = canceled
        ? { mode: 'canceled', simulated: false, message: '已取消本次提问。' }
        : { mode: 'error', simulated: false, message: (e && (e.userMessage || e.message)) || 'AI 服务暂时不可用，请稍后再试。' }
      return applyResult(res, attempt)
    } finally {
      if (ext) { try { ext.removeEventListener('abort', onExtAbort) } catch (e) { /* 忽略 */ } }
      if (mySeq === seqCounter) {
        typing.value = false
        activeController = null
        scroll()
      }
    }
  }

  /** 发送一条消息；返回是否成功收到回复。空内容或正在发送时返回 false（防连点）。 */
  async function send(text: string, extra?: SendExtra): Promise<boolean> {
    const t = typeof text === 'string' ? text.trim() : ''
    if (!t) { warnEmpty(); return false }
    if (typing.value) return false
    const history = snapshotHistory()
    const msg: ChatMsg = { id: makeId('msg'), who: 'me', avatar: '我', text: t }
    messages.value.push(msg)
    trimMessages()
    const attempt: Attempt = {
      text: t,
      skill: extra && extra.skill ? String(extra.skill) : undefined,
      history,
      key: newIdempotencyKey('ai-chat'),
      msg,
      signal: extra ? extra.signal : undefined,
      images: extra && Array.isArray(extra.images) ? extra.images.slice() : [],
      succeeded: false
    }
    lastAttempt = attempt
    scroll()
    return await runAttempt(attempt)
  }

  /** 重试最近一次未成功（失败 / 超时 / 取消等）的提问：不重复添加用户消息，复用同一 Idempotency-Key。 */
  async function retryLast(): Promise<boolean> {
    if (typing.value) return false
    const a = lastAttempt
    if (!a || a.succeeded) return false
    return await runAttempt(a)
  }

  /** 取消正在进行的提问：立即回到可发送状态，并在最近一条用户消息上标记可重试。 */
  function cancel() {
    if (!typing.value) return
    const ctrl = activeController
    seqCounter++
    activeController = null
    typing.value = false
    status.value = 'canceled'
    error.value = '已取消本次提问。'
    simulated.value = false
    if (lastAttempt && !lastAttempt.succeeded) lastAttempt.msg.failed = true
    if (ctrl) { try { ctrl.abort() } catch (e) { /* 忽略 */ } }
    scroll()
  }

  return { messages, typing, error, status, simulated, send, retryLast, cancel, scroll }
}
