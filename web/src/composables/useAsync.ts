import { ref, watch, onMounted, type Ref } from 'vue'
import { apiGet, ApiException } from '@/api/client'
import { useUi } from '@/stores/ui'

export type AsyncParams =
  | Record<string, unknown>
  | Ref<Record<string, unknown>>
  | (() => Record<string, unknown>)

// 统一的异步数据获取：加载 / 空 / 错误 / 重试
export function useAsync<T>(path: string, params: AsyncParams = {}) {
  const ui = useUi()
  const data = ref<T | null>(null)
  const loading = ref<boolean>(true)
  const error = ref<string>('')
  const traceId = ref<string>('')

  function resolveParams(): Record<string, unknown> {
    const p = params as any
    if (typeof p === 'function') return p() || {}
    if (p && typeof p === 'object' && p.__v_isRef) return p.value || {}
    return (p as Record<string, unknown>) || {}
  }

  async function load() {
    loading.value = true
    error.value = ''
    try {
      const res = await apiGet<T>(path, resolveParams())
      data.value = res.data
      traceId.value = res.traceId
    } catch (e) {
      const ex = e as ApiException
      error.value = ex.userMessage || '这次操作没能完成，请稍后再试。'
      traceId.value = ex.traceId || ''
      data.value = null
    } finally {
      loading.value = false
    }
  }

  onMounted(load)

  const p = params as any
  if (typeof p === 'function') {
    watch(p, load, { deep: true })
  } else if (p && typeof p === 'object' && p.__v_isRef) {
    watch(p as Ref<Record<string, unknown>>, load, { deep: true })
  }

  return { data, loading, error, traceId, reload: load, ui: ui }
}
