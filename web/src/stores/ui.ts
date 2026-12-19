import { defineStore } from 'pinia'
import { ref } from 'vue'
import type { PageState } from '@/types'
import { setFault, type Fault } from '@/api/client'

// 界面状态：Toast、确认框、演示控制台（状态 / 故障注入）
export interface ToastItem { id: number; text: string; tone: 'default' | 'warn' | 'bad' }

export const useUi = defineStore('ui', function () {
  const toasts = ref<ToastItem[]>([])
  let seq = 1

  const confirmState = ref<{ open: boolean; text: string; action: string; resolve: ((v: boolean) => void) | null }>({
    open: false, text: '', action: '', resolve: null
  })

  // 演示控制台：页面状态与故障注入（开发 / 演示用，不属于产品功能）
  const demoOpen = ref<boolean>(false)
  const state = ref<PageState>('default')
  const fault = ref<Fault>('none')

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
  function setFaultMode(f: Fault) { fault.value = f; setFault(f) }

  return { toasts, toast, confirmState, confirm, confirmResolve, demoOpen, state, fault, setState, setFaultMode }
})
