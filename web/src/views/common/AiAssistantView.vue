<script setup lang="ts">
import { computed, isRef, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useAsync } from '@/composables/useAsync'
import { useSession } from '@/stores/session'
import { useChat } from '@/composables/useChat'
import { useAiStatus } from '@/composables/useAiStatus'
import type { AuthRole } from '@/data/accounts'
import PageHeader from '@/components/common/PageHeader.vue'
import AlertBar from '@/components/common/AlertBar.vue'
import Modal from '@/components/common/Modal.vue'
import Icon from '@/components/common/Icon.vue'
import AiAvatar from '@/components/art/AiAvatar.vue'
import AdminAiConfigPanel from '@/views/admin/AdminAiConfigPanel.vue'

// 教师 / 家长 / 管理端共用同一套 AI 助手界面：按当前登录角色（路由屏定义的 role 优先）取数
const route = useRoute()
const session = useSession()
const screenRole = route.meta && (route.meta as any).screen ? (route.meta as any).screen.role : ''
const role = String(screenRole || session.role) as AuthRole

const { data, loading, error, reload } = useAsync<any>('/v1/' + role + '/assistant')

// useChat / useAiStatus 返回的字段可能是 ref 也可能是普通值，这里做兼容读取
function uv(v: any): any {
  return isRef(v) ? v.value : v
}

const logRef = ref<HTMLElement | null>(null)
const chat: any = useChat({ role, initial: [], logRef })
const ai: any = useAiStatus(role)

const messages = computed<any[]>(function () {
  const m = uv(chat.messages)
  return Array.isArray(m) ? m : []
})
const localBusy = ref(false)
const busy = computed(function () { return !!uv(chat.typing) || localBusy.value })
const chatErrorText = computed(function () { return String(uv(chat.error) || '') })
const chatStatusText = computed(function () { return String(uv(chat.status) || 'idle') })
const simulatedNow = computed(function () { return !!uv(chat.simulated) })
const canRetry = computed(function () { return typeof chat.retryLast === 'function' })

const aiStatusLoading = computed(function () { return !!uv(ai.loading) })
const aiStatusLoaded = computed(function () {
  const st = uv(ai.status)
  return st !== null && st !== undefined
})
const aiChecking = computed(function () {
  return aiStatusLoading.value || (!aiStatusLoaded.value && !aiStatusError.value)
})
const aiConfigured = computed(function () { return !!uv(ai.configured) })
const aiEnabled = computed(function () { return !!uv(ai.enabled) })
const aiAvailable = computed(function () { return !!uv(ai.available) })
const aiSimulated = computed(function () { return !!uv(ai.simulated) })
const aiStatusError = computed(function () { return String(uv(ai.error) || '') })

// 未配置 / 被禁用 / 状态未知：给出说明性提示条，不抛错、不弹错误 toast
const unavailableText = computed(function () {
  if (aiChecking.value) return ''
  if (aiStatusError.value) return '暂时无法确认 AI 服务状态，仍可尝试提问；若持续失败请稍后再试。'
  if (!aiConfigured.value) {
    return 'AI 助手当前不可用，暂时无法发起新的提问；你仍可以浏览其他内容。'
  }
  if (!aiEnabled.value) {
    return 'AI 助手当前已停用，暂时无法发起新的提问。'
  }
  return ''
})
const unavailableTone = computed(function () {
  return aiConfigured.value && aiEnabled.value ? 'info' : 'warn'
})
// 聊天错误提示（未配置 / 禁用时由上方的状态提示条说明，避免重复）
const chatErrorVisible = computed(function () {
  if (!chatErrorText.value) return false
  if (chatStatusText.value === 'not-configured' || chatStatusText.value === 'disabled') return false
  return true
})

const draft = ref('')

function seedGreeting() {
  const greeting = data.value && data.value.greeting
  if (greeting && !messages.value.length) {
    messages.value.push({ who: 'ai', avatar: '薯', text: greeting })
  }
}

watch(
  [function () { return data.value }, function () { return messages.value.length }],
  function () { seedGreeting() },
  { immediate: true }
)

async function ask(text?: string) {
  const raw = text === undefined ? draft.value : text
  const content = String(raw || '').trim()
  if (!content || busy.value) return
  localBusy.value = true
  try {
    if (text === undefined) draft.value = ''
    const ok = await chat.send(content)
    if (!ok && text === undefined && !draft.value) draft.value = content
  } catch (e) {
    // useChat 自身应返回中文错误提示；异常时恢复输入，不伪造成功
    if (text === undefined && !draft.value) draft.value = content
  } finally {
    localBusy.value = false
  }
}

async function retryChat() {
  if (busy.value || typeof chat.retryLast !== 'function') return
  localBusy.value = true
  try {
    await chat.retryLast()
  } catch (e) {
    /* 错误状态由 useChat 的 error 展示 */
  } finally {
    localBusy.value = false
  }
}

function stopChat() {
  if (typeof chat.cancel === 'function') chat.cancel()
}

function resetChat() {
  if (busy.value && typeof chat.cancel === 'function') chat.cancel()
  const list = uv(chat.messages)
  if (Array.isArray(list)) list.splice(0, list.length)
  seedGreeting()
  if (!messages.value.length && data.value && data.value.greeting) {
    messages.value.push({ who: 'ai', avatar: '薯', text: data.value.greeting })
  }
}

function isSimulatedMsg(m: any): boolean {
  if (!m || m.who !== 'ai') return false
  return m.simulated === true || simulatedNow.value
}

/* ---------- 使用明细：基于当前页面本次对话的本地真实统计 ---------- */
const usageOpen = ref(false)
const chatStats = computed(function () {
  const list = messages.value
  const userCount = list.filter(function (m) { return m && m.who === 'me' }).length
  const aiCount = list.filter(function (m) { return m && m.who === 'ai' }).length
  const simCount = list.filter(function (m) { return isSimulatedMsg(m) }).length
  return { userCount: userCount, aiCount: aiCount, simCount: simCount }
})
const usageSummary = computed(function () {
  return '本次对话已发送 ' + chatStats.value.userCount + ' 条 · 收到回复 ' + chatStats.value.aiCount + ' 条'
})

function openUsage() {
  usageOpen.value = true
}

defineOptions({ name: 'common-ai-AiAssistantView' })
</script>

<template>
  <div>
    <PageHeader :title="data ? data.title : 'AI 助手'" :subtitle="data ? data.subtitle : ''" hero hero-theme="data" />

    <AdminAiConfigPanel v-if="role === 'admin'" />

    <div v-if="loading" class="card"><div class="card-body"><div class="skeleton" style="height: 260px" /></div></div>

    <AlertBar v-else-if="error" tone="bad" title="AI 助手没能加载出来">
      {{ error }}
      <template #ops><button class="btn btn-sm" type="button" @click="reload">重新加载</button></template>
    </AlertBar>

    <template v-else-if="data">
      <AlertBar v-if="unavailableText" :tone="unavailableTone" style="margin-bottom: 16px">
        {{ unavailableText }}
      </AlertBar>

      <section class="ai-layout">
        <div class="card ai-chat">
          <div class="chat-head">
            <AiAvatar :size="44" />
            <div class="grow">
              <h2>{{ data.title }}</h2>
              <div class="sub">随时提问，按你的角色给出可执行的建议</div>
            </div>
            <div class="row row-wrap" style="gap: 8px">
              <span v-if="aiChecking" class="tag">检查中…</span>
              <span v-else-if="!aiConfigured" class="tag tag-warn">未配置</span>
              <span v-else-if="!aiEnabled" class="tag tag-warn">已停用</span>
              <span v-else class="tag tag-ok"><span class="dot" style="margin: 0" />在线</span>
              <span v-if="simulatedNow || (aiSimulated && aiAvailable)" class="tag tag-outline">演示模拟</span>
            </div>
          </div>

          <div
            ref="logRef"
            class="chat-log"
            style="min-height: 320px"
            tabindex="0"
            role="log"
            aria-label="对话记录"
            aria-live="polite"
          >
            <div v-for="(m, i) in messages" :key="i" class="msg" :class="{ 'msg-me': m.who === 'me' }">
              <span v-if="m.who === 'ai'" class="avatar avatar-sm"><AiAvatar :size="28" /></span>
              <span v-else class="avatar avatar-sm">我</span>
              <div class="bubble-wrap">
                <div class="bubble" style="max-width: 640px">{{ m.text }}</div>
                <span v-if="isSimulatedMsg(m)" class="tag tag-outline sim-tag">演示模拟</span>
              </div>
            </div>
            <div v-if="busy" class="msg">
              <span class="avatar avatar-sm"><AiAvatar :size="28" /></span>
              <div class="bubble typing" role="status" aria-label="AI 正在回复"><i /><i /><i /></div>
            </div>
          </div>

          <AlertBar v-if="chatErrorVisible" tone="warn" style="margin: 0 16px 12px">
            {{ chatErrorText }}
            <template #ops>
              <button v-if="canRetry" class="btn btn-sm" type="button" :disabled="busy" @click="retryChat">重试</button>
            </template>
          </AlertBar>

          <div class="quick-replies">
            <button
              v-for="p in data.prompts"
              :key="p"
              class="chip"
              type="button"
              :disabled="busy"
              @click="ask(p)"
            >{{ p }}</button>
            <button class="chip" type="button" :disabled="busy" @click="resetChat">重新开始</button>
          </div>

          <form class="chat-input" @submit.prevent="ask()">
            <input
              v-model="draft"
              class="input"
              type="text"
              placeholder="输入你的问题…"
              aria-label="输入你的问题"
              autocomplete="off"
              enterkeyhint="send"
            />
            <button v-if="busy" class="btn" type="button" @click="stopChat">停止</button>
            <button class="btn btn-primary" type="submit" :disabled="busy || !draft.trim()">
              {{ busy ? '发送中…' : '发送' }}
            </button>
          </form>
        </div>

        <div class="stack">
          <div class="card">
            <div class="card-head">
              <Icon name="sparkles" :size="18" style="color: var(--color-accent)" />
              <h3>能帮你做什么</h3>
            </div>
            <div class="card-body">
              <div v-for="c in data.capabilities" :key="c.title" class="row row-start" style="gap: 12px; padding: 10px 0">
                <span class="tile-ico" style="width: 36px; height: 36px"><Icon :name="c.icon" :size="18" /></span>
                <div class="grow">
                  <div style="font-weight: 600">{{ c.title }}</div>
                  <div class="hint">{{ c.desc }}</div>
                </div>
              </div>
            </div>
          </div>

          <div class="card card-tint">
            <div class="card-body">
              <div class="row" style="gap: 10px">
                <AiAvatar :size="36" />
                <div class="grow">
                  <div style="font-weight: 600">使用明细</div>
                  <div class="hint">{{ usageSummary }}</div>
                </div>
                <button class="btn btn-sm" type="button" @click="openUsage">明细</button>
              </div>
            </div>
          </div>
        </div>
      </section>
    </template>

    <!-- 使用明细弹窗：基于本次对话的本地记录统计 -->
    <Modal :open="usageOpen" title="使用明细" size="sm" @close="usageOpen = false">
      <dl class="usage-list">
        <div>
          <dt class="hint">本次对话已发送</dt>
          <dd class="num">{{ chatStats.userCount }} 条</dd>
        </div>
        <div>
          <dt class="hint">收到 AI 回复</dt>
          <dd class="num">{{ chatStats.aiCount }} 条</dd>
        </div>
        <div>
          <dt class="hint">其中模拟回复</dt>
          <dd class="num">{{ chatStats.simCount }} 条</dd>
        </div>
      </dl>
      <p class="hint" style="margin-top: 12px">统计来自当前页面本次对话的本地记录；点击「重新开始」或刷新页面后会重新计数。</p>
      <template #foot>
        <button class="btn" type="button" @click="usageOpen = false">关闭</button>
      </template>
    </Modal>
  </div>
</template>

<style scoped>
.ai-layout {
  display: grid;
  gap: 16px;
  grid-template-columns: minmax(0, 1fr) 336px;
  align-items: start;
}
@media (max-width: 1200px) {
  .ai-layout { grid-template-columns: minmax(0, 1fr); }
}
.bubble-wrap {
  display: flex;
  flex-direction: column;
  gap: 4px;
  align-items: flex-start;
  min-width: 0;
  max-width: 86%;
}
.msg-me .bubble-wrap { align-items: flex-end; }
.msg { max-width: 100%; }
.bubble { max-width: 100%; overflow-wrap: anywhere; }
.sim-tag { align-self: flex-start; }
.msg-me .sim-tag { align-self: flex-end; }
.chat-log:focus-visible { outline: 2px solid var(--color-primary); outline-offset: -2px; }
.chat-input .input { min-width: 0; }
.chip[disabled] { opacity: .5; cursor: not-allowed; }
.chat-head { flex-wrap: wrap; }
.usage-list { display: grid; gap: 12px; margin: 0; }
.usage-list > div {
  display: flex; align-items: center; justify-content: space-between; gap: 12px;
  padding: 12px 16px;
  border: 1px solid var(--color-line);
  border-radius: var(--radius-card);
  background: var(--color-surface-2);
}
.usage-list dt { margin: 0; }
.usage-list dd { margin: 0; font-size: 20px; font-weight: 600; color: var(--color-ink); white-space: nowrap; }
</style>
