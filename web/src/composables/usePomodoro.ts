import { onUnmounted, ref } from 'vue'
import { useUi } from '@/stores/ui'

// 番茄钟：开始 / 暂停 / 重置；归零后计数 +1 并提示
export function usePomodoro(totalSeconds: number, initialDone: number) {
  const ui = useUi()
  const left = ref(totalSeconds)
  const running = ref(false)
  const done = ref(initialDone)
  let timer: number | undefined

  function fmt(s: number): string {
    const m = Math.floor(s / 60)
    const x = s % 60
    return (m < 10 ? '0' : '') + m + ':' + (x < 10 ? '0' : '') + x
  }

  function stop() {
    running.value = false
    if (timer) { window.clearInterval(timer); timer = undefined }
  }

  function start() {
    if (running.value) return
    if (left.value <= 0) left.value = totalSeconds
    running.value = true
    timer = window.setInterval(function () {
      left.value -= 1
      if (left.value <= 0) {
        left.value = 0
        stop()
        done.value += 1
        ui.toast('番茄钟完成，休息一下吧')
      }
    }, 1000)
  }

  function reset() {
    stop()
    left.value = totalSeconds
  }

  onUnmounted(stop)

  return {
    left, running, done, text: fmt,
    start, pause: stop, reset,
    progress: function () { return Math.round((left.value / totalSeconds) * 100) }
  }
}
