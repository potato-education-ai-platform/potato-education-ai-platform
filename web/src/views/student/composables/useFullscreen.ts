import { onBeforeUnmount, onMounted, ref, type Ref } from 'vue'

// 全屏（ClassroomView / LiveView 共用）：优先 Fullscreen API；不可用或被浏览器拒绝时，
// 降级为 CSS 伪全屏类（fixed 铺满视口，Esc 或再次点击退出）。
export function useFullscreen(target: Ref<HTMLElement | null>) {
  const active = ref(false)
  const pseudo = ref(false)
  let fallbackActive = false

  function enterFallback() {
    fallbackActive = true
    pseudo.value = true
    active.value = true
  }
  function exitFallback() {
    fallbackActive = false
    pseudo.value = false
    if (!document.fullscreenElement) active.value = false
  }
  function sync() {
    const el = target.value
    if (document.fullscreenElement && el && document.fullscreenElement === el) {
      fallbackActive = false
      pseudo.value = false
      active.value = true
      return
    }
    if (fallbackActive) return
    active.value = false
  }
  function onKey(e: KeyboardEvent) {
    if (fallbackActive && e.key === 'Escape') {
      e.stopPropagation()
      exitFallback()
    }
  }
  async function toggle() {
    const el = target.value
    if (!el) return
    if (fallbackActive) { exitFallback(); return }
    if (document.fullscreenElement === el) {
      try { await document.exitFullscreen() } catch (e) { /* 忽略退出失败 */ }
      return
    }
    const request = (el as any).requestFullscreen || (el as any).webkitRequestFullscreen
    if (typeof request === 'function') {
      try {
        await request.call(el)
        active.value = true
        pseudo.value = false
        return
      } catch (e) { /* 被拒绝或不支持：降级 */ }
    }
    enterFallback()
  }

  onMounted(function () {
    document.addEventListener('fullscreenchange', sync)
    document.addEventListener('webkitfullscreenchange', sync)
    document.addEventListener('keydown', onKey)
  })
  onBeforeUnmount(function () {
    document.removeEventListener('fullscreenchange', sync)
    document.removeEventListener('webkitfullscreenchange', sync)
    document.removeEventListener('keydown', onKey)
    fallbackActive = false
    const el = target.value
    if (el && document.fullscreenElement === el) {
      document.exitFullscreen().catch(function () { /* 忽略 */ })
    }
  })

  return { active, pseudo, toggle }
}
