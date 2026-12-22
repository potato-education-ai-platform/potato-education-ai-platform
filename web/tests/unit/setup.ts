import { beforeEach, afterEach, vi } from 'vitest'

// 单元测试全局桩：浏览器能力在 happy-dom 中缺失或未实现的部分。
function makeMatchMedia() {
  return (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false
  })
}

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
class IntersectionObserverStub {
  root = null
  rootMargin = ''
  thresholds: number[] = []
  observe() {}
  unobserve() {}
  disconnect() {}
  takeRecords() { return [] }
}

if (typeof window !== 'undefined') {
  Object.defineProperty(window, 'matchMedia', { writable: true, configurable: true, value: makeMatchMedia() })
  if (!(window as any).ResizeObserver) (window as any).ResizeObserver = ResizeObserverStub
  if (!(window as any).IntersectionObserver) (window as any).IntersectionObserver = IntersectionObserverStub
  if (!Element.prototype.scrollIntoView) Element.prototype.scrollIntoView = function () {}
  if (!Element.prototype.scrollTo) (Element.prototype as any).scrollTo = function () {}
  window.scrollTo = (() => {}) as any
  if (!window.HTMLElement.prototype.animate) {
    ;(window.HTMLElement.prototype as any).animate = () => ({ cancel() {}, finish() {}, play() {}, pause() {}, addEventListener() {}, removeEventListener() {}, onfinish: null })
  }
  if (!(globalThis as any).crypto?.randomUUID) {
    try {
      Object.defineProperty(globalThis.crypto, 'randomUUID', { configurable: true, value: () => '00000000-0000-4000-8000-' + String(Date.now()).padStart(12, '0').slice(-12) })
    } catch { /* 忽略 */ }
  }
}

// 每个用例前重置本机存储与快速模拟开关，避免相互污染。
beforeEach(() => {
  try { localStorage.clear() } catch {}
  try { sessionStorage.clear() } catch {}
  ;(window as any).__MPE_FAST__ = true
})

afterEach(() => {
  vi.useRealTimers()
  try { localStorage.clear() } catch {}
  try { sessionStorage.clear() } catch {}
})
