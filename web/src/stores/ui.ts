import { defineStore } from 'pinia'
import { ref } from 'vue'
import type { PageState } from '@/types'

// 界面状态：Toast、确认框与页面演示状态（状态机 default/empty/error/...）
export interface ToastItem { id: number; text: string; tone: 'default' | 'warn' | 'bad' }

export const useUi = defineStore('ui', function () {
  const toasts = ref<ToastItem[]>([])
  let seq = 1

  const confirmState = ref<{ open: boolean; text: string; action: string; resolve: ((v: boolean) => void) | null }>({
    open: false, text: '', action: '', resolve: null
  })

  // 页面状态（default / empty / error / loading / degraded / paid / locked），由验收钩子或页面自身切换。
  const state = ref<PageState>('default')

  function toast(text: string, tone: ToastItem['tone'] = 'default') {
    const id = seq++
    toasts.value.push({ id: id, text: text, tone: tone })
    setTimeout(function () {
      const i = toasts.value.findIndex(function (t) { return t.id === id })
      if (i >= 0) toasts.value.splice(i, 1)
    }, 2600)
  }

  function confirm(text: string, action: string): Promise<boolean> {
    return new Promise(function (resolve) {
      confirmState.value = { open: true, text: text, action: action, resolve: resolve }
    })
  }
  function confirmResolve(v: boolean) {
    const r = confirmState.value.resolve
    confirmState.value = { open: false, text: '', action: '', resolve: null }
    if (r) r(v)
  }

  function setState(s: PageState) { state.value = s }

  return { toasts, toast, confirmState, confirm, confirmResolve, state, setState }
})
