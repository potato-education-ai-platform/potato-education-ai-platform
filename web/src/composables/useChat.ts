import { nextTick, ref, type Ref } from 'vue'
import { useUi } from '@/stores/ui'

export interface ChatMsg {
  who: 'me' | 'ai' | 'other'
  name?: string
  avatar?: string
  text: string
  day?: string
  card?: any
  image?: string
}

// 会话：空内容拦截、我方立即上屏、对方「输入中」、约 0.9 秒后回复、自动滚底
export function useChat(initial: ChatMsg[], replies: string[], logRef?: Ref<HTMLElement | null>) {
  const ui = useUi()
  const messages = ref<ChatMsg[]>(initial.slice())
  const typing = ref(false)
  let idx = 0

  function scroll() {
    if (!logRef) return
    nextTick(function () {
      const el = logRef.value
      if (el) el.scrollTop = el.scrollHeight
    })
  }

  function send(text: string) {
    const t = text.trim()
    if (!t) {
      ui.toast('请先输入内容', 'warn')
      return false
    }
    messages.value.push({ who: 'me', avatar: '我', text: t })
    typing.value = true
    scroll()
    window.setTimeout(function () {
      typing.value = false
      messages.value.push({ who: 'ai', avatar: '薯', text: replies[idx % replies.length] })
      idx++
      scroll()
    }, 900)
    return true
  }

  return { messages, typing, send, scroll }
}
