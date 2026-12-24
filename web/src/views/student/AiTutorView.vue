<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useAsync } from '@/composables/useAsync'
import { useChat } from '@/composables/useChat'
import { useAiStatus } from '@/composables/useAiStatus'
import { useUi } from '@/stores/ui'
import PageHeader from '@/components/common/PageHeader.vue'
import AlertBar from '@/components/common/AlertBar.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import Modal from '@/components/common/Modal.vue'
import { validateUpload } from '@/utils/upload'
import { readLocal, writeLocal } from '@/utils/localStore'
import Icon from '@/components/common/Icon.vue'
import MascotArt from '@/components/art/MascotArt.vue'
import AiAvatar from '@/components/art/AiAvatar.vue'
import CoverArt from '@/components/art/CoverArt.vue'

const ui = useUi()
const { data, loading, error, reload } = useAsync<any>('/v1/student/ai-tutor')

const input = ref('')
const inputError = ref('')
const inputRef = ref<HTMLInputElement | null>(null)
const logRef = ref<HTMLElement | null>(null)
const photoInput = ref<HTMLInputElement | null>(null)
const photoPreview = ref('')
const voiceListening = ref(false)
let voiceRec: any = null
// Web Speech API：浏览器支持时可语音转文字填入输入框；不支持时界面不显示语音按钮
const SpeechRecognitionCtor: any = typeof window !== 'undefined' ? ((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition || null) : null
const voiceSupported = computed(function () { return typeof SpeechRecognitionCtor === 'function' })

function pickPhoto() {
  if (photoInput.value) {
    photoInput.value.value = ''
    photoInput.value.click()
  }
}
function onPhotoPick(e: Event) {
  const inputEl = e.target as HTMLInputElement
  const file = inputEl.files && inputEl.files[0]
  if (!file) return
  const err = validateUpload(file, 'image')
  if (err) { ui.toast(err, 'warn'); return }
  const reader = new FileReader()
  reader.onload = function () {
    photoPreview.value = typeof reader.result === 'string' ? reader.result : ''
    if (!input.value.trim()) input.value = '请帮我解答这道题，并写出解题步骤。'
    nextTick(function () { if (inputRef.value) inputRef.value.focus() })
  }
  reader.onerror = function () { ui.toast('图片读取失败，请换一张图片再试。', 'bad') }
  reader.readAsDataURL(file)
}
function clearPhoto() {
  photoPreview.value = ''
  if (photoInput.value) photoInput.value.value = ''
}
function toggleVoice() {
  if (!voiceSupported.value) return
  if (voiceListening.value && voiceRec) {
    try { voiceRec.stop() } catch (e) { /* 忽略 */ }
    return
  }
  try {
    const rec = new SpeechRecognitionCtor()
    rec.lang = 'zh-CN'
    rec.interimResults = false
    rec.maxAlternatives = 1
    rec.onstart = function () { voiceListening.value = true }
    rec.onresult = function (ev: any) {
      let text = ''
      for (let i = ev.resultIndex || 0; i < ev.results.length; i++) text += ev.results[i][0].transcript
      text = String(text || '').trim()
      if (text) {
        input.value = (input.value ? input.value + ' ' : '') + text
        inputError.value = ''
        nextTick(function () { if (inputRef.value) inputRef.value.focus() })
      }
    }
    rec.onerror = function () {
      voiceListening.value = false
      ui.toast('语音没有识别成功，请检查麦克风权限后再试。', 'warn')
    }
    rec.onend = function () { voiceListening.value = false; voiceRec = null }
    voiceRec = rec
    rec.start()
  } catch (e) {
    voiceListening.value = false
    voiceRec = null
    ui.toast('当前浏览器无法使用语音输入，请直接键入文字。', 'warn')
  }
}

// 对话统一走 ai-services 的 useChat（内部经 aiChat 适配 mock / 真实接口，模拟回复标注 simulated）
const {
  messages: chatMessages,
  typing: chatTyping,
  error: chatError,
  status: chatStatus,
  send: chatSend,
  retryLast: chatRetry,
  cancel: chatCancel
} = useChat({ role: 'student', initial: [], replies: [], logRef })

// 未配置 / 被禁用时只显示提示条，不抛错、不弹错误 toast
const {
  status: aiStatus,
  loading: aiLoading,
  error: aiError,
  available: aiAvailable,
  simulated: aiSimulated,
  reload: reloadAi
} = useAiStatus('student')

/* ---------- 历史会话：手机上收进可键盘关闭的弹窗，桌面保留侧栏 ---------- */
const pickedHistoryId = ref<string | null>(null)
const historyOpen = ref(false)
const historyList = computed<any[]>(function () { return (data.value && data.value.history) || [] })
const currentHistoryId = computed(function () {
  const h = historyList.value.find(function (x: any) { return x.active }) || historyList.value[0]
  return h ? h.id : ''
})
const activeHistoryId = computed(function () { return pickedHistoryId.value === null ? currentHistoryId.value : pickedHistoryId.value })
const activeHistory = computed(function () {
  return historyList.value.find(function (h: any) { return h.id === activeHistoryId.value }) || null
})
const showingCurrent = computed(function () { return !!data.value && activeHistoryId.value === currentHistoryId.value })
const initialMessages = computed<any[]>(function () { return (data.value && data.value.messages) || [] })
const historyMessages = computed<any[]>(function () {
  if (showingCurrent.value) return initialMessages.value
  const h: any = activeHistory.value
  return h && Array.isArray(h.messages) ? h.messages : []
})
const CHAT_STORE_KEY = 'student.aiTutor.chat.'
let restoredStore = false
function restoreChat() {
  if (restoredStore) return
  if (!data.value) return
  restoredStore = true
  const id = currentHistoryId.value
  if (!id) return
  const stored = readLocal<any[]>(CHAT_STORE_KEY + id, [])
  if (!Array.isArray(stored)) return
  stored.forEach(function (m) {
    if (m && (m.who === 'me' || m.who === 'ai') && typeof m.text === 'string') {
      chatMessages.value.push({
        id: typeof m.id === 'string' ? m.id : undefined,
        who: m.who,
        avatar: m.avatar || (m.who === 'me' ? '我' : '薯'),
        text: m.text,
        image: typeof m.image === 'string' ? m.image : undefined,
        simulated: m.simulated === true
      })
    }
  })
}
watch(data, function () { restoreChat() }, { immediate: true })
watch(chatMessages, function (list) {
  if (!restoredStore) return
  const id = currentHistoryId.value
  if (!id) return
  const saved = (Array.isArray(list) ? list : []).filter(function (m: any) {
    return m && (m.who === 'me' || m.who === 'ai') && typeof m.text === 'string' && !m.failed
  }).map(function (m: any) {
    return { id: m.id, who: m.who, avatar: m.avatar, text: m.text, image: m.image, simulated: m.simulated === true }
  })
  writeLocal(CHAT_STORE_KEY + id, saved)
}, { deep: true })

function selectHistory(id: string) {
  if (id) pickedHistoryId.value = id
  historyOpen.value = false
  inputError.value = ''
  nextTick(function () {
    const el = logRef.value
    if (!el) return
    if (showingCurrent.value) el.scrollTop = el.scrollHeight
    else el.scrollTop = 0
  })
}
function backToCurrent() {
  pickedHistoryId.value = null
  inputError.value = ''
  nextTick(function () {
    const el = logRef.value
    if (el) el.scrollTop = el.scrollHeight
  })
}

/* ---------- 发送 / 快捷提问 / 技能回填 ---------- */
const chatIdle = computed(function () { return chatMessages.value.length === 0 && !chatTyping.value && !loading.value })
const aiReady = computed(function () { return aiAvailable.value && showingCurrent.value })
const sendDisabled = computed(function () { return chatTyping.value || !aiAvailable.value || !showingCurrent.value })
const inputPlaceholder = computed(function () {
  if (aiLoading.value) return '正在检查 AI 服务状态…'
  if (!aiAvailable.value) return 'AI 学伴未配置，暂时无法提问'
  if (!showingCurrent.value) return '回到最近会话后可继续提问'
  return '问问小薯 AI 学伴吧…'
})
const aiBannerTitle = computed(function () {
  if (aiError.value) return '没能确认 AI 服务状态'
  if (aiStatus.value && aiStatus.value.configured && !aiAvailable.value) return 'AI 学伴已关闭'
  return 'AI 学伴还没有配置'
})
const aiBannerText = computed(function () {
  if (aiError.value) return aiError.value
  if (aiStatus.value && aiStatus.value.configured && !aiAvailable.value) return 'AI 学伴当前已被管理员关闭，暂时无法提问；可以先查看历史会话。'
  return 'AI 学伴当前不可用，可以先查看历史会话。'
})

const CHAT_STATUS_TEXT: Record<string, string> = {
  'not-configured': 'AI 学伴还没有配置',
  disabled: 'AI 学伴已关闭',
  'quota-exceeded': '今日提问次数已用完',
  timeout: 'AI 响应超时',
  error: 'AI 服务暂时不可用',
  canceled: '已取消本次提问'
}
const showChatAlert = computed<boolean>(function () {
  return !!chatError.value && !!CHAT_STATUS_TEXT[chatStatus.value]
})
const chatAlertTitle = computed<string>(function () { return CHAT_STATUS_TEXT[chatStatus.value] || '' })
const chatAlertTone = computed<'warn' | 'bad'>(function () { return chatStatus.value === 'error' || chatStatus.value === 'timeout' ? 'bad' : 'warn' })
const canRetry = computed<boolean>(function () {
  return !chatTyping.value && chatMessages.value.some(function (m) { return m.failed })
})

async function send() {
  if (chatTyping.value) return
  const t = input.value.trim()
  if (!t) { inputError.value = '请先输入你的问题。'; return }
  if (!aiAvailable.value) { ui.toast('AI 学伴还没有配置，暂时无法提问。', 'warn'); return }
  if (!showingCurrent.value) { ui.toast('先回到最近会话再提问吧。', 'warn'); return }
  inputError.value = ''
  input.value = ''
  const pendingImage = photoPreview.value
  const p = chatSend(t, pendingImage ? { images: [pendingImage] } : undefined)
  if (pendingImage) {
    const last = chatMessages.value[chatMessages.value.length - 1]
    if (last && last.who === 'me') last.image = pendingImage
    clearPhoto()
  }
  await p
}
async function quick(q: string) {
  if (chatTyping.value) return
  if (!aiAvailable.value) { ui.toast('AI 学伴还没有配置，暂时无法提问。', 'warn'); return }
  if (!showingCurrent.value) return
  inputError.value = ''
  await chatSend(q)
}
// 点击技能把提示语填入输入框（不自动发送）；「拍照解题」打开图片选择/拍照并随下一条消息发送
function applySkill(s: any) {
  if (!s) return
  if (s.key === 'photo') { pickPhoto(); return }
  input.value = s.prompt || ('请帮我：' + s.title)
  inputError.value = ''
  nextTick(function () { if (inputRef.value) inputRef.value.focus() })
}

defineOptions({ name: 'student-ai-tutor-AiTutorView' })
</script>

<template>
  <div>
    <PageHeader title="AI 学伴" subtitle="不会就问，随时都在" />

    <div v-if="loading" class="card"><div class="card-body"><div class="skeleton" style="height: 420px" /></div></div>

    <AlertBar v-else-if="error" tone="bad" title="AI 学伴没能加载出来">
      {{ error }}
      <template #ops><button class="btn btn-sm" type="button" @click="reload">重新加载</button></template>
    </AlertBar>

    <section v-else-if="data" class="layout-side-main ai-layout">
      <!-- 桌面侧栏：历史会话 + 使用提示；手机上隐藏，历史收进弹窗 -->
      <aside class="stack ai-side">
        <div class="card">
          <div class="card-head">
            <Icon name="message" :size="18" style="color: var(--color-primary)" />
            <h3>对话历史</h3>
          </div>
          <div class="card-body card-body-flush">
            <div v-if="historyList.length" class="list">
              <button
                v-for="h in historyList"
                :key="h.id"
                type="button"
                class="list-item hist-item"
                :class="{ 'is-active': h.id === activeHistoryId }"
                :aria-current="h.id === activeHistoryId ? 'true' : undefined"
                @click="selectHistory(h.id)"
              >
                <span class="li-main"><span class="li-title" style="font-size: calc(14px * var(--font-scale, 1)); font-weight: 500">{{ h.title }}</span></span>
                <span class="li-meta hint">{{ h.meta }}</span>
              </button>
            </div>
            <p v-else class="hint" style="padding: 16px">还没有历史对话，问问小薯开始第一次交流吧。</p>
          </div>
        </div>

        <div class="card">
          <div class="card-head">
            <Icon name="zap" :size="18" style="color: var(--color-accent)" />
            <h3>使用提示</h3>
          </div>
          <div class="card-body">
            <ul class="stack" style="gap: 8px; padding-left: 16px; list-style: disc">
              <li class="hint">点击输入框上方的技能，会把提示语填进输入框，不会自动发送。</li>
              <li class="hint">回答过程中可以随时取消，未成功的提问可以重试。</li>
              <li class="hint">AI 回复为模拟内容时会标注「演示模拟回复」；可以发送图片或使用语音输入。</li>
            </ul>
          </div>
        </div>
      </aside>

      <!-- 聊天区：手机端置顶（侧栏隐藏），对话历史通过弹窗查看 -->
      <div class="card ai-chat">
        <div class="chat-head">
          <AiAvatar :size="48" />
          <div class="grow" style="min-width: 0">
            <h2>小薯 AI 学伴 · 24 小时在线答疑</h2>
            <div class="sub">作文润色 · 复习计划 · 随时提问</div>
          </div>
          <span v-if="aiAvailable && aiSimulated" class="tag tag-outline">演示模拟</span>
          <span v-else-if="aiAvailable" class="tag tag-ok"><span class="dot" style="margin: 0" />在线</span>
          <button class="btn btn-sm ai-history-btn" type="button" aria-label="打开对话历史" @click="historyOpen = true">
            <Icon name="list-checks" :size="14" />历史
          </button>
        </div>

        <div v-if="aiLoading" class="ai-banner">
          <p class="hint">正在检查 AI 服务状态…</p>
        </div>
        <div v-else-if="!aiAvailable" class="ai-banner">
          <AlertBar tone="warn" :title="aiBannerTitle">
            {{ aiBannerText }}
            <template #ops><button class="btn btn-sm" type="button" @click="reloadAi">重新检查</button></template>
          </AlertBar>
        </div>

        <div class="ai-chat-body">
          <div
            ref="logRef"
            class="chat-log ai-log"
            tabindex="0"
            role="log"
            aria-label="与小薯 AI 学伴的对话记录，可用方向键滚动"
          >
            <template v-for="(m, i) in historyMessages" :key="'i' + i">
                <div v-if="m.day" class="msg-day">{{ m.day }} <span class="tag tag-outline">历史消息</span></div>
                <div v-else class="msg" :class="{ 'msg-me': m.who === 'me' }">
                  <span class="avatar avatar-sm">{{ m.avatar }}</span>
                  <div class="bubble" style="max-width: 640px">
                    <p>{{ m.text }}</p>
                    <div v-if="m.steps" class="row row-start" style="gap: 16px; margin-top: 8px">
                      <ol class="steps grow" style="padding-left: 16px; list-style: decimal">
                        <li v-for="(s, j) in m.steps" :key="j" class="hint">{{ s }}</li>
                      </ol>
                      <div style="width: 132px; flex-shrink: 0"><CoverArt subject="math" ratio="4x3" /></div>
                    </div>
                  </div>
                </div>
              </template>

            <template v-if="showingCurrent">
              <div v-for="m in chatMessages" :key="m.id || m.text" class="msg" :class="{ 'msg-me': m.who === 'me' }">
                <span class="avatar avatar-sm">{{ m.avatar || (m.who === 'me' ? '我' : '薯') }}</span>
                <div class="bubble msg-bubble">
                  <img v-if="m.image" :src="m.image" class="msg-image" alt="随消息发送的图片" />
                  <span>{{ m.text }}</span>
                  <span v-if="m.who === 'ai' && m.simulated" class="tag tag-outline msg-sim">演示模拟回复</span>
                  <span v-if="m.failed" class="tag tag-warn msg-sim">未成功，可重试</span>
                </div>
              </div>

              <div v-if="chatTyping" class="msg">
                <span class="avatar avatar-sm">薯</span>
                <div class="bubble"><span class="typing"><i /><i /><i /></span></div>
              </div>
            </template>

            <EmptyState
              v-if="!showingCurrent && historyMessages.length === 0"
              title="这条历史会话没有更多内容"
              desc="可以回到最近的会话继续提问。"
            >
              <template #action>
                <button class="btn btn-primary btn-sm" type="button" @click="backToCurrent">回到最近会话</button>
              </template>
            </EmptyState>
            <EmptyState
              v-else-if="showingCurrent && initialMessages.length === 0 && chatMessages.length === 0 && chatIdle"
              title="还没有对话记录"
              desc="点击上方的快捷提问，或在输入框里写下你的问题，小薯会一步步帮你分析。"
            >
              <template v-if="data.quick && data.quick.length" #action>
                <button class="btn btn-primary btn-sm" type="button" :disabled="!aiReady" @click="quick(data.quick[0])">试试快捷提问</button>
              </template>
            </EmptyState>
          </div>

          <div v-if="showChatAlert" class="ai-chat-alert">
            <AlertBar :tone="chatAlertTone" :title="chatAlertTitle">
              {{ chatError }}
              <template v-if="canRetry" #ops>
                <button class="btn btn-sm" type="button" :disabled="chatTyping" @click="chatRetry()">重试</button>
              </template>
            </AlertBar>
          </div>

          <template v-if="showingCurrent">
            <div v-if="data.quick && data.quick.length" class="ai-chip-row" aria-label="快捷提问">
              <span class="ai-chip-label">试试</span>
              <button
                v-for="q in data.quick"
                :key="q"
                class="chip ai-chip"
                type="button"
                :disabled="!aiReady || chatTyping"
                @click="quick(q)"
              >{{ q }}</button>
            </div>
            <div class="ai-chip-row" aria-label="快捷学习技能">
              <span class="ai-chip-label">技能</span>
              <button
                v-for="s in data.skills"
                :key="s.key"
                class="chip ai-chip"
                type="button"
                :disabled="!aiReady || chatTyping"
                :title="s.key === 'photo' ? '拍照或选择图片，随下一条消息发送' : '点击把提示语填入输入框（不会自动发送）'"
                @click="applySkill(s)"
              >
                <Icon :name="s.icon" :size="14" />{{ s.title }}
              </button>
            </div>

            <div v-if="photoPreview" class="ai-photo-preview">
              <img :src="photoPreview" alt="待发送的图片预览" />
              <span class="hint grow">图片已就绪，发送后会随消息一起提交给 AI 学伴。</span>
              <button class="btn btn-sm" type="button" @click="clearPhoto">移除图片</button>
            </div>
            <form class="chat-input" @submit.prevent="send">
              <input ref="photoInput" class="ai-file-input" type="file" tabindex="-1" accept="image/*" capture="environment" aria-label="选择或拍摄题目图片" @change="onPhotoPick" />
              <button class="btn-ico" type="button" aria-label="拍照或选择图片" title="拍照或选择图片" :disabled="!aiReady" @click="pickPhoto">
                <Icon name="image" :size="18" />
              </button>
              <button v-if="voiceSupported" class="btn-ico" type="button" :aria-label="voiceListening ? '停止语音输入' : '语音输入'" :aria-pressed="voiceListening" :title="voiceListening ? '正在听，点击停止' : '语音输入'" :class="{ 'is-listening': voiceListening }" :disabled="!aiReady" @click="toggleVoice">
                <Icon name="mic" :size="18" />
              </button>
              <input
                ref="inputRef"
                v-model="input"
                class="input"
                type="text"
                :placeholder="inputPlaceholder"
                aria-label="输入问题"
                autocomplete="off"
                :disabled="!aiReady"
                :aria-invalid="inputError ? 'true' : undefined"
                :aria-describedby="inputError ? 'ai-input-err' : undefined"
              />
              <button v-if="chatTyping" class="btn btn-sm" type="button" @click="chatCancel()">取消</button>
              <button class="btn btn-primary" type="submit" :disabled="sendDisabled || !input.trim()" :aria-busy="chatTyping">
                {{ chatTyping ? '回答中…' : '发送' }}
              </button>
            </form>
            <p v-if="inputError" id="ai-input-err" class="field-error" style="padding: 0 16px 12px" role="alert">{{ inputError }}</p>
            <p class="hint ai-soon-hint">点击技能只会把提示语填入输入框，不会自动发送；图片与语音识别结果请确认后再发送。</p>
          </template>
          <div v-else class="ai-history-foot">
            <span class="hint">正在查看较早的会话记录，提问请回到最近会话。</span>
            <button class="btn btn-sm" type="button" @click="backToCurrent">回到最近会话</button>
          </div>
        </div>
      </div>
    </section>

    <Modal :open="historyOpen" title="对话历史" size="sm" @close="historyOpen = false">
      <div v-if="historyList.length" class="list">
        <button
          v-for="h in historyList"
          :key="h.id"
          type="button"
          class="list-item hist-item"
          :class="{ 'is-active': h.id === activeHistoryId }"
          :aria-current="h.id === activeHistoryId ? 'true' : undefined"
          @click="selectHistory(h.id)"
        >
          <span class="li-main">
            <span class="li-title" style="display: block; font-size: 14px">{{ h.title }}</span>
            <span class="li-sub" style="display: block">{{ h.meta }}</span>
          </span>
          <Icon v-if="h.id === activeHistoryId" name="check" :size="16" style="color: var(--color-primary)" />
        </button>
      </div>
      <p v-else class="hint">还没有历史对话。</p>
      <p class="hint" style="margin-top: 12px">点击任一会话即可查看对应的历史消息。</p>
      <template #foot>
        <button class="btn" type="button" @click="historyOpen = false">关闭</button>
      </template>
    </Modal>
  </div>
</template>

<style scoped>
/* Tailwind 也生成了 .list-item 工具类（display: list-item），会盖掉设计系统 .list-item 的 flex 并出现列表圆点；视图内收口，不改共享 main.css */
.list-item { display: flex; list-style: none; }
.ai-side { min-width: 0; }
.ai-chat { display: flex; flex-direction: column; min-width: 0; }
.ai-history-btn { display: none; flex-shrink: 0; }
.ai-banner { padding: 16px 16px 0; }
.ai-chat-body { display: flex; flex-direction: column; flex: 1; min-height: 0; }
.ai-log { min-height: 320px; max-height: 520px; overflow-y: auto; }
.ai-log:focus-visible { outline: 2px solid var(--color-primary); outline-offset: -2px; }
.ai-chat-alert { padding: 0 16px 8px; }
.msg-bubble { display: flex; flex-direction: column; gap: 4px; align-items: flex-start; white-space: pre-wrap; }
.msg-sim { font-size: 12px; }
.ai-chip-row {
  display: flex; align-items: center; gap: 8px;
  padding: 0 16px 8px;
  overflow-x: auto;
  flex-wrap: nowrap;
  scrollbar-width: thin;
}
.ai-chip-label { flex: none; font-size: 12px; color: var(--color-muted); }
.ai-chip { flex: none; max-width: none; white-space: nowrap; gap: 4px; }
.ai-soon-hint { padding: 0 16px 12px; }
.ai-history-foot { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px; padding: 8px 16px 12px; border-top: 1px solid var(--color-line); }
.ai-file-input { position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0; }
.ai-photo-preview { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; padding: 8px 16px; border-top: 1px solid var(--color-line); background: var(--color-canvas); }
.ai-photo-preview img { width: 56px; height: 56px; object-fit: cover; border-radius: 8px; border: 1px solid var(--color-line); }
.msg-image { display: block; max-width: 220px; max-height: 220px; border-radius: 12px; margin-bottom: 8px; object-fit: contain; border: 1px solid var(--color-line); }
.btn-ico.is-listening { color: var(--color-danger); background: var(--color-danger-bg); }
.hist-item {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.hist-item:hover { background: var(--color-surface-2); }
.hist-item:focus-visible { outline: 2px solid var(--color-primary); outline-offset: -2px; }
.hist-item.is-active { background: var(--color-primary-50); }
.hist-item .li-main { display: flex; flex-direction: column; min-width: 0; flex: 1; }
.hist-item .li-title { font-size: calc(14px * var(--font-scale, 1)); font-weight: 500; }
@media (max-width: 1024px) {
  .ai-side { display: none; }
  .ai-history-btn { display: inline-flex; }
  /* 手机：聊天区置顶，尽量占满首屏 */
  .ai-log { min-height: 300px; max-height: 46vh; }
  .chat-head h2 { font-size: 20px; }
}
@media (max-width: 768px) {
  .ai-chip-row .chip { min-height: 44px; }
  .ai-chat .chat-input .btn-ico { min-width: 44px; min-height: 44px; }
  .ai-chat .chat-head { flex-wrap: wrap; row-gap: 8px; }
  .ai-chat .chat-head > .grow { flex: 1 1 200px; min-width: 200px; }
  .ai-chat .chat-head h2 { font-size: 18px; line-height: 1.35; }
}
</style>
