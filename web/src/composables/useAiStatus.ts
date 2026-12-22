import { computed, getCurrentInstance, onMounted, ref, unref, watch, type Ref } from 'vue'
import { isAuthRole, type AuthRole } from '@/data/accounts'
import { fetchAiStatus, type AiStatus } from '@/api/aiConfig'

// 各端 AI 入口的可用状态：挂载时查询，失败只在 error 中提示，不抛错、不弹错误 toast。
// status 初值为 null：此时 configured/enabled/available 均为 false，可直接驱动「未配置」提示条。
export function useAiStatus(role: Ref<AuthRole> | AuthRole) {
  const status = ref<AiStatus | null>(null)
  const loading = ref(false)
  const error = ref('')
  let reqSeq = 0

  function currentRole(): AuthRole {
    const r = unref(role)
    return isAuthRole(r) ? r : 'student'
  }

  async function reload(): Promise<AiStatus | null> {
    const mySeq = ++reqSeq
    loading.value = true
    error.value = ''
    try {
      const res = await fetchAiStatus(currentRole())
      if (mySeq !== reqSeq) return status.value
      status.value = res
      return res
    } catch (e: any) {
      if (mySeq !== reqSeq) return status.value
      error.value = (e && (e.userMessage || e.message)) || '没能获取 AI 服务状态，请稍后重试。'
      return null
    } finally {
      if (mySeq === reqSeq) loading.value = false
    }
  }

  const configured = computed(function () { return status.value ? status.value.configured === true : false })
  const enabled = computed(function () { return status.value ? status.value.enabled === true : false })
  const available = computed(function () { return configured.value && enabled.value })
  const simulated = computed(function () { return status.value ? status.value.simulated === true : false })

  if (getCurrentInstance()) {
    onMounted(function () { void reload() })
  }
  if (role && typeof role === 'object' && '__v_isRef' in (role as any)) {
    watch(role as Ref<AuthRole>, function () { void reload() })
  }

  return { status, loading, error, configured, enabled, available, simulated, reload }
}
