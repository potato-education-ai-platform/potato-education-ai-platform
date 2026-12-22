<script setup lang="ts">
import { computed, nextTick, onUnmounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useAsync } from '@/composables/useAsync'
import { useUi } from '@/stores/ui'
import { useSession } from '@/stores/session'
import { apiPost, newIdempotencyKey, ApiException } from '@/api/client'
import { validateUpload } from '@/utils/upload'
import type { ChatMsg, SessionItem } from '@/data/teacher'
import Modal from '@/components/common/Modal.vue'
import Chips from '@/components/common/Chips.vue'
import AlertBar from '@/components/common/AlertBar.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import FilterEmpty from '@/components/common/FilterEmpty.vue'
import Icon from '@/components/common/Icon.vue'

defineOptions({ name: 'teacher-message-MessageView' })

const router = useRouter()
const ui = useUi()
const session = useSession()
const { data, loading, error, reload } = useAsync<any>('/v1/bff/teacher/messages')

const isEmpty = computed(function () { return ui.state === 'empty' })
const me = computed(function () { return session.user })

const sessions = ref<SessionItem[]>([])
const chip = ref('all')
const activeId = ref('')
const draft = ref('')
const typingId = ref('')
const logRef = ref<HTMLElement | null>(null)
const bcOpen = ref(false)
const bc = ref({ klass: '', content: '' })
const bcError = ref('')
const bcSubmitting = ref(false)
const sending = ref(false)
const feedback = ref<{ card: any; student: string } | null>(null)

// 表情 / 图片 / 文件附件：表情插入输入框，附件暂存待发送区，随消息一起提交并持久化
const EMOJIS = ['😀', '😄', '😊', '🙂', '😉', '😎', '🤔', '😅', '👍', '👏', '🙏', '🎉', '❤️', '🌟', '📚', '✏️', '✅', '💡']
const MAX_FILE_BYTES = 5 * 1024 * 1024
const emojiOpen = ref(false)
const emojiBtn = ref<HTMLButtonElement | null>(null)
const draftInput = ref<HTMLInputElement | null>(null)
const imageInput = ref<HTMLInputElement | null>(null)
const fileInput = ref<HTMLInputElement | null>(null)
const pendingImage = ref('')
const pendingImageName = ref('')
const pendingFile = ref<{ name: string; size: number; type: string } | null>(null)
const imageBusy = ref(false)
const previewImage = ref('')

function formatSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB'
  if (bytes >= 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(bytes >= 10 * 1024 * 1024 ? 0 : 1) + ' MB'
  return Math.max(1, Math.round(bytes / 1024)) + ' KB'
}

function closeEmoji(returnFocus = true) {
  if (!emojiOpen.value) return
  emojiOpen.value = false
  if (returnFocus && emojiBtn.value) emojiBtn.value.focus()
}

function toggleEmoji() {
  if (sending.value) return
  emojiOpen.value = !emojiOpen.value
}

function insertEmoji(emoji: string) {
  const el = draftInput.value
  const cur = draft.value
  if (el && typeof el.selectionStart === 'number') {
    const start = el.selectionStart
    const end = typeof el.selectionEnd === 'number' ? el.selectionEnd : start
    draft.value = cur.slice(0, start) + emoji + cur.slice(end)
    nextTick(function () {
      el.focus()
      try {
        const pos = start + emoji.length
        el.setSelectionRange(pos, pos)
      } catch (e) { /* 输入框可能已卸载 */ }
    })
  } else {
    draft.value = cur + emoji
  }
}

function openImagePicker() {
  if (sending.value || imageBusy.value) return
  const el = imageInput.value
  if (!el) return
  el.value = ''
  el.click()
}

function openFilePicker() {
  if (sending.value) return
  const el = fileInput.value
  if (!el) return
  el.value = ''
  el.click()
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise(function (resolve, reject) {
    const reader = new FileReader()
    reader.onload = function () { resolve(String(reader.result || '')) }
    reader.onerror = function () { reject(new Error('read-failed')) }
    reader.readAsDataURL(file)
  })
}

// 压缩为 JPEG 缩略图（最长边 ≤ 720px，dataURL ≤ 约 350KB），避免撑爆 localStorage
async function compressImage(file: File): Promise<string> {
  const dataUrl = await fileToDataUrl(file)
  const img = new Image()
  await new Promise<void>(function (resolve, reject) {
    img.onload = function () { resolve() }
    img.onerror = function () { reject(new Error('decode-failed')) }
    img.src = dataUrl
  })
  const MAX_EDGE = 720
  let w = img.naturalWidth || img.width || MAX_EDGE
  let h = img.naturalHeight || img.height || MAX_EDGE
  if (w > MAX_EDGE || h > MAX_EDGE) {
    const ratio = Math.min(MAX_EDGE / w, MAX_EDGE / h)
    w = Math.max(1, Math.round(w * ratio))
    h = Math.max(1, Math.round(h * ratio))
  }
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) return dataUrl
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, w, h)
  ctx.drawImage(img, 0, 0, w, h)
  let quality = 0.82
  let out = canvas.toDataURL('image/jpeg', quality)
  while (out.length > 350 * 1024 && quality > 0.3) {
    quality -= 0.12
    out = canvas.toDataURL('image/jpeg', quality)
  }
  return out
}

async function onImageChange(e: Event) {
  const el = e.target as HTMLInputElement
  const file = el.files && el.files[0]
  el.value = ''
  if (!file) return
  const err = validateUpload(file, 'image')
  if (err) { ui.toast(err, 'warn'); return }
  imageBusy.value = true
  try {
    const out = await compressImage(file)
    if (out.length > 700 * 1024) { ui.toast('图片压缩后仍偏大，请换一张更小的图片。', 'warn'); return }
    pendingImage.value = out
    pendingImageName.value = file.name || '图片'
    emojiOpen.value = false
    ui.toast('图片已添加，点击发送即可发出')
  } catch (err) {
    ui.toast('图片处理失败，请换一张 JPG、PNG 或 WebP 图片。', 'bad')
  } finally {
    imageBusy.value = false
  }
}

function onFileChange(e: Event) {
  const el = e.target as HTMLInputElement
  const file = el.files && el.files[0]
  el.value = ''
  if (!file) return
  if (file.size <= 0) { ui.toast('文件内容为空，请重新选择。', 'warn'); return }
  if (file.size > MAX_FILE_BYTES) { ui.toast('文件不能超过 5MB，请换一个更小的文件。', 'warn'); return }
  pendingFile.value = { name: file.name || '未命名文件', size: file.size, type: file.type || '' }
  emojiOpen.value = false
  ui.toast('文件已添加，点击发送即可发出')
}

function removePendingImage() { pendingImage.value = ''; pendingImageName.value = '' }
function removePendingFile() { pendingFile.value = null }

const timers = new Set<number>()
let seq = 1

function clone<T>(v: T): T { return JSON.parse(JSON.stringify(v)) }

function fail(e: unknown) {
  const ex = e as ApiException
  ui.toast((ex && ex.userMessage) || '这次操作没能完成，请稍后再试。', 'bad')
}

function later(fn: () => void, ms: number) {
  const id = window.setTimeout(function () {
    timers.delete(id)
    fn()
  }, ms)
  timers.add(id)
}

function scrollToBottom() {
  nextTick(function () {
    const el = logRef.value
    if (el) el.scrollTop = el.scrollHeight
  })
}

watch(data, function (v: any) {
  if (!v) return
  sessions.value = clone(v.sessions)
  bc.value.klass = (v.classOptions && v.classOptions[0]) || ''
  if (!sessions.value.some(function (s) { return s.id === activeId.value })) {
    activeId.value = sessions.value.length ? sessions.value[0].id : ''
  }
  scrollToBottom()
}, { immediate: true })

const visible = computed(function () {
  if (chip.value === 'unread') return sessions.value.filter(function (s) { return s.unread })
  if (chip.value === 'group') return sessions.value.filter(function (s) { return s.kind === 'group' })
  return sessions.value
})

const active = computed(function () {
  return sessions.value.find(function (s) { return s.id === activeId.value }) || null
})

watch(activeId, function () { scrollToBottom() })

function select(s: SessionItem) {
  activeId.value = s.id
  s.unread = false
  scrollToBottom()
}

// 发送消息：提交中防连点 + 幂等键；成功后才上屏，失败保留输入内容并提示错误
async function send(text?: string) {
  if (sending.value) return
  const s = active.value
  if (!s) return
  const t = (text === undefined ? draft.value : text).trim()
  const img = pendingImage.value
  const file = pendingFile.value
  if (!t && !img && !file) { ui.toast('请输入内容或添加附件', 'warn'); return }
  sending.value = true
  try {
    const body: Record<string, unknown> = { sessionId: s.id, text: t }
    if (img) body.image = img
    if (file) { body.fileName = file.name; body.fileSize = file.size; body.fileType = file.type }
    const res = await apiPost<{ mine: ChatMsg; reply: ChatMsg | null }>(
      '/v1/bff/teacher/messages/send',
      body,
      newIdempotencyKey('message')
    )
    if (text === undefined) draft.value = ''
    pendingImage.value = ''
    pendingImageName.value = ''
    pendingFile.value = null
    emojiOpen.value = false
    const payload = res.data || ({} as any)
    const mine: ChatMsg = payload.mine || {
      id: 'me' + seq++, from: 'me', text: t,
      image: img || undefined,
      fileName: file ? file.name : undefined,
      fileSize: file ? file.size : undefined,
      fileType: file ? file.type : undefined
    }
    const reply: ChatMsg | null = payload.reply || null
    s.messages.push(mine)
    s.last = t || (img ? '[图片]' : (file ? '[文件] ' + file.name : ''))
    s.time = '刚刚'
    s.unread = false
    typingId.value = s.id
    scrollToBottom()
    ui.toast('消息已发送')
    later(function () {
      typingId.value = ''
      if (reply) {
        s.messages.push(reply)
        s.last = reply.text || s.last
      } else {
        s.messages.push({ id: 're' + seq++, from: 'parent', text: s.reply })
        s.last = s.reply
      }
      s.time = '刚刚'
      if (activeId.value === s.id) scrollToBottom()
    }, 900)
  } catch (e) {
    fail(e)
  } finally {
    sending.value = false
  }
}

function openBroadcast() {
  if (bcSubmitting.value) return
  bcError.value = ''
  bcOpen.value = true
}

async function submitBroadcast() {
  if (bcSubmitting.value) return
  const text = bc.value.content.trim()
  if (!text) { bcError.value = '请填写通知内容'; return }
  bcError.value = ''
  bcSubmitting.value = true
  try {
    const res = await apiPost<{ message: ChatMsg }>(
      '/v1/bff/teacher/messages/broadcast',
      { classId: session.getClassId(bc.value.klass), klass: bc.value.klass, content: text },
      newIdempotencyKey('broadcast')
    )
    const group = sessions.value.find(function (s) { return s.kind === 'group' })
    if (group) {
      const notice: ChatMsg = (res.data && res.data.message) || { id: 'bc' + seq++, from: 'me', text: '【班级通知】' + text }
      group.messages.push(notice)
      group.last = notice.text || group.last
      group.time = '刚刚'
      if (activeId.value === group.id) scrollToBottom()
    }
    ui.toast('通知已群发')
    bcOpen.value = false
    bc.value.content = ''
  } catch (e) {
    fail(e)
  } finally {
    bcSubmitting.value = false
  }
}

function openFeedback(m: ChatMsg, s: SessionItem) {
  if (!m.card) return
  feedback.value = { card: m.card, student: s.studentTag ? s.studentTag.split('（')[0] : s.name }
}

onUnmounted(function () {
  timers.forEach(function (id) { window.clearTimeout(id) })
  timers.clear()
})
</script>

<template>
  <div>
    <h1 style="font-size: calc(20px * var(--font-scale, 1)); font-weight: 600; margin: 0 0 12px">家校沟通</h1>
    <div v-if="loading" class="split">
      <div class="split-side" style="padding: 16px">
        <div class="skeleton" style="height: 40px" />
        <div class="skeleton" style="height: 32px; margin-top: 12px" />
        <div class="skeleton" style="height: 56px; margin-top: 16px" />
        <div class="skeleton" style="height: 56px; margin-top: 8px" />
        <div class="skeleton" style="height: 56px; margin-top: 8px" />
        <div class="skeleton" style="height: 56px; margin-top: 8px" />
      </div>
      <div class="split-main" style="padding: 16px">
        <div class="skeleton" style="height: 48px" />
        <div class="skeleton" style="height: 360px; margin-top: 16px" />
        <div class="skeleton" style="height: 40px; margin-top: 16px" />
      </div>
    </div>

    <AlertBar v-else-if="error" tone="bad" title="家校沟通没能加载出来">
      {{ error }}
      <template #ops><button class="btn btn-sm" type="button" @click="reload">重新加载</button></template>
    </AlertBar>

    <template v-else-if="data">
      <div v-if="isEmpty" class="card">
        <EmptyState title="还没有家长会话" desc="暂时没有可回复的家长消息，先回教学工作台看看今天的安排。">
          <template #action>
            <button class="btn btn-primary" type="button" @click="router.push('/teacher/home')">返回教学工作台</button>
          </template>
        </EmptyState>
      </div>

      <section v-else class="split">
        <div class="split-side">
          <div class="row row-between" style="padding: 12px 12px 8px">
            <span class="section-label">家校沟通</span>
          </div>
          <div style="padding: 0 12px 8px">
            <button class="btn btn-primary btn-block" type="button" @click="openBroadcast">
              <Icon name="plus" :size="16" />群发班级通知
            </button>
          </div>
          <div style="padding: 0 12px 8px">
            <Chips v-model="chip" :options="data.chips" />
          </div>

          <div class="list">
            <div
              v-for="s in visible"
              :key="s.id"
              class="list-item"
              :class="{ 'is-active': s.id === activeId }"
              :data-select-one="s.id"
              tabindex="0"
              role="button"
              :aria-pressed="s.id === activeId"
              @click="select(s)"
              @keydown.enter.prevent="select(s)"
              @keydown.space.prevent="select(s)"
            >
              <span class="avatar" :class="{ 'avatar-dark': s.avatarDark }">{{ s.avatar }}</span>
              <span class="li-main">
                <div class="li-title num">{{ s.name }}</div>
                <div class="li-sub">{{ s.last }}</div>
              </span>
              <span class="li-meta num">
                <span>{{ s.time }}</span>
                <span v-if="s.unread" class="dot dot-bad" title="未读" />
              </span>
            </div>
            <FilterEmpty v-if="!visible.length" text="该筛选下暂无会话" />
          </div>
        </div>

        <div class="split-main">
          <template v-if="active">
            <div class="chat-head" style="flex-wrap: wrap">
              <h2 class="num">{{ active.name }}</h2>
              <span v-if="active.studentTag" class="tag tag-lg" style="margin-left: auto">
                <span class="avatar avatar-sm">{{ active.studentAvatar }}</span>{{ active.studentTag }}
              </span>
              <span v-else class="tag tag-lg" style="margin-left: auto">班级群</span>
            </div>

            <div ref="logRef" class="chat-log" tabindex="0" role="log" :aria-label="'与' + active.name + '的聊天记录'">
              <div class="msg-day num">{{ active.day }}</div>
              <div
                v-for="m in active.messages"
                :key="m.id"
                class="msg"
                :class="{ 'msg-me': m.from === 'me' }"
              >
                <span class="avatar avatar-sm">{{ m.from === 'me' ? me.avatar : (active.studentAvatar || active.avatar) }}</span>
                <div v-if="m.card" class="msg-card">
                  <div class="mc-head">
                    <b>{{ m.card.title }}</b>
                    <span>{{ active.studentTag ? active.studentTag.split('（')[0] : '' }} <span class="num">{{ m.card.date }}</span></span>
                  </div>
                  <div class="mc-grid">
                    <template v-for="r in m.card.rows" :key="r.label">
                      <span class="muted">{{ r.label }}</span>
                      <span class="tag" :class="'tag-' + r.tone">{{ r.text }}</span>
                    </template>
                  </div>
                  <div class="mc-actions">
                    <button class="btn btn-sm" type="button" @click="openFeedback(m, active)">{{ m.card.action }}</button>
                  </div>
                </div>
                <div v-else class="msg-stack">
                  <button
                    v-if="m.image"
                    class="msg-image-btn"
                    type="button"
                    aria-label="查看图片消息"
                    @click="previewImage = m.image"
                  >
                    <img class="msg-image" :src="m.image" alt="聊天图片" />
                  </button>
                  <div v-if="m.fileName" class="msg-file">
                    <span class="msg-file-ico"><Icon name="file-text" :size="18" /></span>
                    <span class="msg-file-main">
                      <b class="msg-file-name">{{ m.fileName }}</b>
                      <small class="hint">{{ formatSize(m.fileSize || 0) }}</small>
                    </span>
                  </div>
                  <div v-if="m.text" class="bubble">{{ m.text }}</div>
                </div>
              </div>
              <div v-if="typingId === active.id" class="msg">
                <span class="avatar avatar-sm">{{ active.studentAvatar || active.avatar }}</span>
                <div class="bubble"><span class="typing"><i /><i /><i /></span></div>
              </div>
            </div>

            <div class="quick-replies">
              <button
                v-for="q in data.quickReplies"
                :key="q.label"
                class="pill-btn"
                type="button"
                :disabled="sending"
                @click="send(q.text)"
              >{{ q.label }}</button>
            </div>

            <div v-if="pendingImage || pendingFile" class="pending-attach">
              <div v-if="pendingImage" class="pending-item">
                <img class="pending-thumb" :src="pendingImage" :alt="pendingImageName || '待发送图片'" />
                <span class="hint grow">待发送图片 · {{ pendingImageName }}</span>
                <button class="btn btn-sm" type="button" :disabled="sending" @click="removePendingImage">移除</button>
              </div>
              <div v-if="pendingFile" class="pending-item">
                <span class="msg-file-ico"><Icon name="file-text" :size="18" /></span>
                <span class="grow" style="min-width: 0">
                  <b class="msg-file-name">{{ pendingFile.name }}</b>
                  <small class="hint">待发送文件 · {{ formatSize(pendingFile.size) }}</small>
                </span>
                <button class="btn btn-sm" type="button" :disabled="sending" @click="removePendingFile">移除</button>
              </div>
            </div>

            <div class="chat-tools" style="gap: 4px; flex-wrap: wrap" @keydown.esc.stop.prevent="closeEmoji()">
              <button
                ref="emojiBtn"
                class="chat-tool-btn"
                type="button"
                aria-label="表情"
                title="表情"
                aria-haspopup="true"
                :aria-expanded="emojiOpen ? 'true' : 'false'"
                :disabled="sending"
                @click="toggleEmoji"
              ><Icon name="smile" :size="18" /></button>
              <button
                class="chat-tool-btn"
                type="button"
                aria-label="发送图片"
                title="发送图片"
                :disabled="sending || imageBusy"
                @click="openImagePicker"
              ><Icon name="image" :size="18" /></button>
              <button
                class="chat-tool-btn"
                type="button"
                aria-label="发送文件"
                title="发送文件（不超过 5MB）"
                :disabled="sending"
                @click="openFilePicker"
              ><Icon name="paperclip" :size="18" /></button>
              <span class="hint" style="margin-left: 4px">图片会自动压缩为缩略图；文件不超过 5MB。</span>
              <input ref="imageInput" type="file" accept="image/png,image/jpeg,image/webp" hidden aria-label="选择图片" @change="onImageChange" />
              <input ref="fileInput" type="file" hidden aria-label="选择文件" @change="onFileChange" />
            </div>

            <div v-if="emojiOpen" class="emoji-panel" role="group" aria-label="选择表情">
              <button
                v-for="emoji in EMOJIS"
                :key="emoji"
                class="emoji-btn"
                type="button"
                :aria-label="'表情 ' + emoji"
                @click="insertEmoji(emoji)"
              >{{ emoji }}</button>
              <button class="emoji-close" type="button" @click="closeEmoji()">收起</button>
            </div>

            <form class="chat-input" @submit.prevent="send()">
              <input
                ref="draftInput"
                v-model="draft"
                class="input"
                type="text"
                placeholder="输入消息…"
                aria-label="输入消息"
                :disabled="sending"
                @keydown.esc="closeEmoji()"
              />
              <button class="btn btn-primary btn-sm" type="submit" :disabled="sending">
                <Icon name="send" :size="14" />{{ sending ? '发送中…' : '发送' }}
              </button>
            </form>
          </template>
          <div v-else class="chat-log" tabindex="0" role="log" aria-label="聊天记录">
            <p class="hint">从左侧选择一个会话开始沟通。</p>
          </div>
        </div>
      </section>

      <Modal :open="bcOpen" title="群发班级通知" @close="bcOpen = false">
        <div class="field">
          <label for="bc-class">班级</label>
          <select id="bc-class" v-model="bc.klass" class="select">
            <option v-for="c in data.classOptions" :key="c" :value="c">{{ c }}</option>
          </select>
        </div>
        <div class="field">
          <label for="bc-body">通知内容</label>
          <div>
            <textarea
              id="bc-body"
              v-model="bc.content"
              class="input"
              :class="{ 'is-error': bcError }"
              :aria-invalid="bcError ? 'true' : undefined"
              :aria-describedby="bcError ? 'bc-body-err' : undefined"
              placeholder="请输入要群发的通知内容…"
              @input="bcError = ''"
            />
            <p v-if="bcError" id="bc-body-err" class="field-error" role="alert">{{ bcError }}</p>
          </div>
        </div>
        <p class="hint">通知将记录在班级群会话中，并保存在本机。</p>
        <template #foot>
          <button class="btn" type="button" :disabled="bcSubmitting" @click="bcOpen = false">取消</button>
          <button class="btn btn-primary" type="button" :disabled="bcSubmitting" @click="submitBroadcast">
            {{ bcSubmitting ? '发送中…' : '发送' }}
          </button>
        </template>
      </Modal>

      <!-- 学情反馈详情：展示反馈卡已有的完整字段 -->
      <Modal :open="!!feedback" title="学情反馈详情" @close="feedback = null">
        <template v-if="feedback">
          <div class="row row-between row-wrap" style="gap: 8px">
            <b>{{ feedback.card.title }}</b>
            <span class="hint num">{{ feedback.student }} · {{ feedback.card.date }}</span>
          </div>
          <div class="feedback-grid">
            <template v-for="r in feedback.card.rows" :key="r.label">
              <span class="muted">{{ r.label }}</span>
              <span class="tag" :class="'tag-' + r.tone">{{ r.text }}</span>
            </template>
          </div>
          <p class="hint" style="margin-top: 16px">以上为该次学情反馈卡的完整记录。</p>
        </template>
        <template #foot>
          <button class="btn" type="button" @click="feedback = null">关闭</button>
        </template>
      </Modal>

      <Modal :open="!!previewImage" title="图片预览" size="lg" @close="previewImage = ''">
        <img v-if="previewImage" class="preview-img" :src="previewImage" alt="聊天图片预览" />
      </Modal>
    </template>
  </div>
</template>

<style scoped>
.pill-btn {
  display: inline-flex; align-items: center; gap: 4px;
  height: 28px; padding: 0 12px; border-radius: 999px;
  border: 1px solid var(--color-line-2); background: var(--color-surface);
  font-size: 12px; color: var(--color-ink-2); cursor: pointer;
  transition: border-color .12s, color .12s;
}
.pill-btn:hover { border-color: var(--color-primary-300); color: var(--color-primary); }
.pill-btn:disabled { opacity: .55; cursor: not-allowed; }
.feedback-grid {
  display: grid; grid-template-columns: auto 1fr; gap: 8px 12px;
  align-items: center; margin-top: 16px; font-size: 14px;
}
.msg-stack { display: flex; flex-direction: column; gap: 6px; align-items: flex-start; min-width: 0; }
.msg-me .msg-stack { align-items: flex-end; }
.msg-image-btn { padding: 0; border: 1px solid var(--color-line-2); border-radius: 8px; background: var(--color-surface); overflow: hidden; cursor: zoom-in; max-width: 220px; }
.msg-image { display: block; max-width: 100%; max-height: 220px; object-fit: contain; }
.msg-file {
  display: flex; align-items: center; gap: 8px; padding: 8px 12px; max-width: 260px;
  border: 1px solid var(--color-line); border-radius: 8px; background: var(--color-surface); text-align: left;
}
.msg-file-ico { width: 34px; height: 34px; flex-shrink: 0; display: grid; place-items: center; border-radius: 8px; background: var(--color-primary-50); color: var(--color-primary); }
.msg-file-main { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.msg-file-name { font-size: 13px; font-weight: 600; color: var(--color-ink); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 180px; }
.pending-attach { display: flex; flex-direction: column; gap: 8px; padding: 8px 16px; border-top: 1px solid var(--color-line); background: var(--color-surface-2); }
.pending-item { display: flex; align-items: center; gap: 8px; min-width: 0; }
.pending-thumb { width: 44px; height: 44px; object-fit: cover; border-radius: 8px; border: 1px solid var(--color-line); flex-shrink: 0; }
.chat-tool-btn {
  width: 44px; height: 44px; flex-shrink: 0; display: inline-grid; place-items: center;
  border: 0; border-radius: 8px; background: transparent; color: var(--color-ink-2); cursor: pointer;
  transition: background .12s, color .12s;
}
.chat-tool-btn:hover { background: var(--color-surface-3); color: var(--color-primary); }
.chat-tool-btn[disabled] { opacity: .5; cursor: not-allowed; }
.emoji-panel {
  display: flex; flex-wrap: wrap; align-items: center; gap: 4px;
  padding: 8px 16px; border-top: 1px solid var(--color-line); background: var(--color-surface-2);
}
.emoji-btn {
  width: 44px; height: 44px; border: 0; border-radius: 8px; background: transparent;
  font-size: 22px; line-height: 1; cursor: pointer;
}
.emoji-btn:hover { background: var(--color-surface-3); }
.emoji-close { margin-left: auto; min-height: 44px; padding: 0 12px; border: 0; border-radius: 8px; background: transparent; color: var(--color-muted); font-size: 12px; cursor: pointer; }
.emoji-close:hover { background: var(--color-surface-3); }
.preview-img { display: block; max-width: 100%; max-height: 70vh; margin: 0 auto; border-radius: 8px; }
</style>
