import { nextTick, onBeforeUnmount, watch, type Ref } from 'vue'

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

export interface FocusTrapOptions {
  onEscape?: () => void
  initialFocus?: () => HTMLElement | null | undefined
  restoreFocus?: boolean
  lockScroll?: boolean
}

interface TrapEntry { id: number; onKey: (event: KeyboardEvent) => void }
const stack: TrapEntry[] = []
let trapSeq = 0
let scrollLocks = 0
let savedOverflow = ''
let savedPaddingRight = ''

function lockPageScroll() {
  if (typeof document === 'undefined') return
  if (scrollLocks === 0) {
    const html = document.documentElement
    savedOverflow = html.style.overflow
    savedPaddingRight = html.style.paddingRight
    const scrollbar = window.innerWidth - html.clientWidth
    html.style.overflow = 'hidden'
    if (scrollbar > 0) html.style.paddingRight = scrollbar + 'px'
  }
  scrollLocks++
}
function unlockPageScroll() {
  if (typeof document === 'undefined') return
  scrollLocks = Math.max(0, scrollLocks - 1)
  if (scrollLocks === 0) {
    const html = document.documentElement
    html.style.overflow = savedOverflow
    html.style.paddingRight = savedPaddingRight
  }
}

// 统一的焦点陷阱：打开记录触发元素并聚焦、Tab 循环、Esc 只交给最上层陷阱、关闭归还焦点与滚动。
export function useFocusTrap(container: Ref<HTMLElement | null>, active: () => boolean, options: FocusTrapOptions = {}) {
  const id = ++trapSeq
  let isActive = false
  let restoreEl: HTMLElement | null = null
  let bodyLocked = false

  function focusables(): HTMLElement[] {
    const root = container.value
    if (!root) return []
    return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(function (el) {
      return el.getClientRects().length > 0 && el.tabIndex !== -1 && getComputedStyle(el).visibility !== 'hidden'
    })
  }

  function onKey(e: KeyboardEvent) {
    if (stack[stack.length - 1]?.id !== id) return
    if (e.key === 'Escape') {
      if (!options.onEscape) return
      e.preventDefault(); e.stopPropagation()
      options.onEscape()
      return
    }
    if (e.key !== 'Tab') return
    const list = focusables()
    if (!list.length) { e.preventDefault(); container.value?.focus(); return }
    const first = list[0]; const last = list[list.length - 1]
    const current = document.activeElement
    if (e.shiftKey) {
      if (current === first || !container.value?.contains(current)) { e.preventDefault(); last.focus() }
    } else if (current === last || !container.value?.contains(current)) {
      e.preventDefault(); first.focus()
    }
  }

  function activate() {
    if (isActive) return
    isActive = true
    restoreEl = document.activeElement instanceof HTMLElement ? document.activeElement : null
    if (options.lockScroll !== false) { lockPageScroll(); bodyLocked = true }
    stack.push({ id: id, onKey: onKey })
    document.addEventListener('keydown', onKey, true)
    nextTick(function () {
      requestAnimationFrame(function () {
        if (!isActive) return
        const initial = options.initialFocus ? options.initialFocus() : null
        const list = focusables()
        const target = initial || list[0] || container.value
        if (target && typeof target.focus === 'function') target.focus()
      })
    })
  }

  function deactivate() {
    if (!isActive) return
    isActive = false
    document.removeEventListener('keydown', onKey, true)
    const idx = stack.findIndex(function (entry) { return entry.id === id })
    if (idx >= 0) stack.splice(idx, 1)
    if (bodyLocked) { unlockPageScroll(); bodyLocked = false }
    if (options.restoreFocus !== false) {
      const prev = restoreEl
      restoreEl = null
      nextTick(function () {
        if (prev && document.contains(prev) && typeof prev.focus === 'function') prev.focus()
      })
    }
  }

  watch(active, function (value) { if (value) activate(); else deactivate() }, { immediate: true, flush: 'post' })
  onBeforeUnmount(deactivate)
  return { focusables, activate, deactivate }
}
