import { onUnmounted, ref } from 'vue'

// 倒计时：返回剩余秒数与展示文本；归零后 expired 为 true
export function useCountdown(seconds: number) {
  const left = ref<number>(seconds)
  const expired = ref<boolean>(false)
  let timer: number | undefined

  function fmt(s: number): string {
    const v = Math.max(0, s)
    const h = Math.floor(v / 3600)
    const m = Math.floor((v % 3600) / 60)
    const x = v % 60
    const p = function (n: number) { return (n < 10 ? '0' : '') + n }
    return h > 0 ? p(h) + ':' + p(m) + ':' + p(x) : p(m) + ':' + p(x)
  }

  timer = window.setInterval(function () {
    left.value -= 1
    if (left.value <= 0) {
      left.value = 0
      expired.value = true
      if (timer) window.clearInterval(timer)
    }
  }, 1000)

  onUnmounted(function () { if (timer) window.clearInterval(timer) })

  return { left, expired, text: fmt }
}
