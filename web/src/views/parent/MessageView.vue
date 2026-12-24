<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useAsync } from '@/composables/useAsync'
import { useSession } from '@/stores/session'
import { useUi } from '@/stores/ui'
import { apiPost, newIdempotencyKey } from '@/api/client'
import { newLocalId, readLocal, writeLocal } from '@/utils/localStore'
import PageHeader from '@/components/common/PageHeader.vue'
import AlertBar from '@/components/common/AlertBar.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import Icon from '@/components/common/Icon.vue'

const router = useRouter()
const session = useSession()
const ui = useUi()

// 接口参数只取已确认孩子的 session.childId（session.child 为空时传空串，接口返回空态负载）
const currentChildId = computed(function () { return session.child ? session.childId : '' })

// 取数参数用普通对象：useAsync 会把它原样传给接口（Ref 参数不会被解包）
const params = { childId: currentChildId.value }
const { data, loading, error, reload } = useAsync<any>('/v1/bff/parent/messages', params)

const activeId = ref('')
const draft = ref('')
const sending = ref(false)
const typing = ref(false)
const meetingSending = ref('')
const logRef = ref<HTMLElement | null>(null)
const inputRef = ref<HTMLInputElement | null>(null)

// 切换「当前孩子」后重新取数并回到第一个会话
watch(currentChildId, function (id) {
  params.childId = id
  activeId.value = ''
  loadReadState()
  emojiOpen.value = false
  pendingFiles.value = []
  reload()
})

// 未确认孩子 / 接口空态：不展示任何孩子数据
const noChild = computed(function () { return !session.child || !!(data.value && data.value.empty) })
const showSkeleton = computed(function () {
  if (noChild.value || error.value) return false
  if (!data.value) return true
  return data.value.childId !== currentChildId.value
})
const isEmpty = computed(function () { return ui.state === 'empty' })

// 会话已读标记：按孩子持久化到本机（parent.messages.read.<childId>），刷新后保留
const unreadCleared = ref<Record<string, boolean>>({})
function readStateKey(): string { return 'parent.messages.read.' + (currentChildId.value || '') }
function loadReadState() {
  const id = currentChildId.value
  if (!id) { unreadCleared.value = {}; return }
  const raw = readLocal<Record<string, boolean>>(readStateKey(), {})
  unreadCleared.value = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
}
loadReadState()

watch(data, function () {
  scrollBottom()
})

const conversations = computed(function () {
  return data.value && !data.value.empty ? data.value.conversations : []
})
const activeConv = computed(function () {
  const list = conversations.value
  return list.find(function (c: any) { return c.id === activeId.value }) || list[0] || null
})
const messages = computed(function () {
  if (!activeConv.value) return []
  return activeConv.value.messages || []
})
const meetingStatus = computed(function () {
  return data.value && !data.value.empty ? (data.value.meetingStatus || {}) : {}
})

function scrollBottom() {
  nextTick(function () {
    const el = logRef.value
    if (el) el.scrollTop = el.scrollHeight
  })
}

function pickConv(id: string) {
  activeId.value = id
  unreadCleared.value = { ...unreadCleared.value, [id]: true }
  if (currentChildId.value) writeLocal(readStateKey(), unreadCleared.value)
  emojiOpen.value = false
  scrollBottom()
}

// ---- 表情面板 ----
const emojiOpen = ref(false)
const emojiTrigger = ref<HTMLButtonElement | null>(null)
const emojiList = [
  { char: '😀', label: '微笑' }, { char: '😄', label: '开心' }, { char: '😂', label: '笑哭' }, { char: '😊', label: '害羞' },
  { char: '😍', label: '喜欢' }, { char: '🤔', label: '思考' }, { char: '👍', label: '点赞' }, { char: '👏', label: '鼓掌' },
  { char: '🙏', label: '感谢' }, { char: '💪', label: '加油' }, { char: '🎉', label: '庆祝' }, { char: '❤️', label: '爱心' },
  { char: '🌟', label: '星星' }, { char: '📚', label: '书本' }, { char: '✏️', label: '铅笔' }, { char: '⏰', label: '闹钟' }
]
function toggleEmoji() {
  emojiOpen.value = !emojiOpen.value
}
function closeEmoji(restoreFocus?: boolean) {
  if (!emojiOpen.value) return
  emojiOpen.value = false
  if (restoreFocus) nextTick(function () { if (emojiTrigger.value) emojiTrigger.value.focus() })
}
function insertEmoji(char: string) {
  if (sending.value) return
  const el = inputRef.value
  const current = draft.value
  if (current.length + char.length > 500) {
    ui.toast('消息内容请控制在 500 字以内', 'warn')
    return
  }
  if (!el) { draft.value = current + char; return }
  const start = typeof el.selectionStart === 'number' ? el.selectionStart : current.length
  const end = typeof el.selectionEnd === 'number' ? el.selectionEnd : current.length
  const next = current.slice(0, start) + char + current.slice(end)
  draft.value = next
  nextTick(function () {
    el.focus()
    const caret = start + char.length
    try { el.setSelectionRange(caret, caret) } catch (e) { /* 忽略 */ }
  })
}

// ---- 图片 / 文件附件（选择后作为待发送附件；图片 ≤300KB 生成缩略图，其余仅保留文件名）----
interface PendingAttachment {
  id: string
  name: string
  size: number
  kind: 'image' | 'file'
  dataUrl?: string
}
const MAX_ATTACHMENTS = 3
const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024
const INLINE_IMAGE_BYTES = 300 * 1024
const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif']
const pendingFiles = ref<PendingAttachment[]>([])
const imageInput = ref<HTMLInputElement | null>(null)
const fileInput = ref<HTMLInputElement | null>(null)

function formatSize(bytes: number): string {
  const n = Number(bytes) || 0
  if (n >= 1024 * 1024) return (Math.round(n / 1024 / 102.4) / 10) + ' MB'
  return Math.max(1, Math.round(n / 1024)) + ' KB'
}
function triggerImagePick() {
  if (sending.value) return
  if (imageInput.value) { imageInput.value.value = ''; imageInput.value.click() }
}
function triggerFilePick() {
  if (sending.value) return
  if (fileInput.value) { fileInput.value.value = ''; fileInput.value.click() }
}
function handleFile(file: File, mustBeImage: boolean) {
  if (!file) return
  if (pendingFiles.value.length >= MAX_ATTACHMENTS) {
    ui.toast('一次最多添加 ' + MAX_ATTACHMENTS + ' 个附件', 'warn')
    return
  }
  const type = String(file.type || '').toLowerCase()
  if (mustBeImage && IMAGE_TYPES.indexOf(type) < 0) {
    ui.toast('仅支持 JPG、PNG、WebP、GIF 图片', 'warn')
    return
  }
  if (file.size > MAX_ATTACHMENT_BYTES) {
    ui.toast((mustBeImage ? '图片' : '文件') + '不能超过 5MB，请压缩或换一个文件', 'warn')
    return
  }
  const item: PendingAttachment = {
    id: newLocalId('att'),
    name: file.name || (mustBeImage ? '图片' : '文件'),
    size: file.size,
    kind: mustBeImage ? 'image' : 'file'
  }
  const append = function () {
    pendingFiles.value = pendingFiles.value.concat([item])
    ui.toast('已添加附件：' + item.name)
  }
  if (mustBeImage && file.size <= INLINE_IMAGE_BYTES && typeof FileReader !== 'undefined') {
    const reader = new FileReader()
    reader.onload = function () {
      if (typeof reader.result === 'string') item.dataUrl = reader.result
      append()
    }
    reader.onerror = function () { append() }
    reader.readAsDataURL(file)
  } else {
    append()
  }
}
function onPickImage(ev: Event) {
  const input = ev.target as HTMLInputElement
  const file = input.files && input.files[0]
  input.value = ''
  if (file) handleFile(file, true)
}
function onPickFile(ev: Event) {
  const input = ev.target as HTMLInputElement
  const file = input.files && input.files[0]
  input.value = ''
  if (file) handleFile(file, false)
}
function removePending(id: string) {
  pendingFiles.value = pendingFiles.value.filter(function (f) { return f.id !== id })
}

async function send() {
  if (!activeConv.value || sending.value || noChild.value) return
  const text = draft.value.trim()
  const attachments = pendingFiles.value.map(function (f) {
    const item: { name: string; size: number; kind: 'image' | 'file'; dataUrl?: string } = { name: f.name, size: f.size, kind: f.kind }
    if (f.dataUrl) item.dataUrl = f.dataUrl
    return item
  })
  if (!text && attachments.length === 0) {
    ui.toast('请输入内容或添加附件')
    return
  }
  const convId = activeConv.value.id
  sending.value = true
  typing.value = true
  try {
    await apiPost('/v1/bff/parent/messages/send', {
      childId: currentChildId.value,
      convId: convId,
      text: text,
      attachments: attachments
    }, newIdempotencyKey())
    draft.value = ''
    pendingFiles.value = []
    emojiOpen.value = false
    await reload()
    scrollBottom()
  } catch (e: any) {
    ui.toast(e.userMessage || '消息没能发出去，请稍后再试一次。', 'bad')
  } finally {
    sending.value = false
    typing.value = false
  }
}

async function replyMeeting(action: 'join' | 'leave') {
  if (!activeConv.value || meetingSending.value || noChild.value) return
  const convId = activeConv.value.id
  if (meetingStatus.value[convId]) return
  meetingSending.value = convId
  try {
    const res = await apiPost<any>('/v1/bff/parent/messages/meeting', {
      childId: currentChildId.value,
      convId: convId,
      action: action
    }, newIdempotencyKey())
    ui.toast(res.data && res.data.repeated ? '已提交过本次家长会回复' : (action === 'join' ? '已确认参加，回复已记录' : '已记录本次请假说明'))
    await reload()
  } catch (e: any) {
    ui.toast(e.userMessage || '这次回复没能发出，请稍后再试一次。', 'bad')
  } finally {
    meetingSending.value = ''
  }
}
function goChildren() {
  router.push('/parent/children')
}

defineOptions({ name: 'parent-message-MessageView' })
</script>

<template>
  <div @keydown.esc="closeEmoji(true)">
    <PageHeader title="家校沟通" subtitle="与老师保持沟通，及时了解孩子在校情况">
      <template #icon>
        <Icon name="message" :size="24" style="color: var(--color-primary)" />
      </template>
    </PageHeader>

    <!-- 未确认孩子：统一空态，不展示任何孩子数据 -->
    <div v-if="noChild" class="card">
      <EmptyState title="还没有已确认的孩子" desc="请先到孩子管理绑定孩子并等待学校确认，确认后这里会显示与老师的会话。">
        <template #action>
          <button class="btn btn-primary" type="button" @click="goChildren">去孩子管理</button>
        </template>
      </EmptyState>
    </div>

    <template v-else>
    <!-- 加载：骨架屏 -->
    <div v-if="showSkeleton" class="split">
      <div class="split-side" style="padding: 16px">
        <div class="skeleton" style="height: 88px" />
        <div class="skeleton" style="height: 56px; margin-top: 16px" />
        <div class="skeleton" style="height: 56px; margin-top: 8px" />
        <div class="skeleton" style="height: 56px; margin-top: 8px" />
      </div>
      <div class="split-main" style="padding: 16px">
        <div class="skeleton" style="height: 56px" />
        <div class="skeleton" style="height: 280px; margin-top: 16px" />
      </div>
    </div>

    <!-- 错误 -->
    <AlertBar v-else-if="error" tone="bad" title="会话没能加载出来">
      {{ error }}
      <template #ops>
        <button class="btn btn-sm" type="button" @click="reload">重新加载</button>
      </template>
    </AlertBar>

    <!-- 空态 -->
    <div v-else-if="isEmpty || !data || !activeConv" class="card">
      <EmptyState title="还没有会话" desc="老师发起沟通后，这里会显示会话列表与消息记录。">
        <template #action>
          <button class="btn btn-primary" type="button" @click="ui.setState('default')">回到默认状态</button>
        </template>
      </EmptyState>
    </div>

    <div v-else class="split">
      <!-- 左：会话列表 -->
      <div class="split-side">
        <div class="card card-tint notice">
          <div class="card-body" style="padding: 12px 16px">
            <div class="row">
              <Icon name="bell" :size="16" style="color: var(--color-warn)" />
              <b class="text-sm">{{ data.notice.title }}</b>
              <span class="tag tag-warn" style="margin-left: auto">置顶</span>
            </div>
            <p class="hint" style="margin-top: 8px; line-height: 1.6">{{ data.notice.text }}</p>
          </div>
        </div>

        <div class="conv-list">
          <button
            v-for="c in conversations"
            :key="c.id"
            type="button"
            class="list-item conv-btn"
            :class="{ 'is-active': c.id === activeConv.id }"
            :aria-current="c.id === activeConv.id ? 'true' : undefined"
            @click="pickConv(c.id)"
          >
            <span class="avatar" :class="{ 'avatar-dark': c.avatarDark }">{{ c.avatar }}</span>
            <div class="li-main">
              <div class="li-title text-sm">{{ c.name }}</div>
              <div class="li-sub num">{{ c.preview }}</div>
            </div>
            <span v-if="c.unread && !unreadCleared[c.id]" class="badge num">{{ c.unread }}</span>
          </button>
        </div>
      </div>

      <!-- 右：聊天 -->
      <div class="split-main">
        <div class="chat-head">
          <span class="avatar avatar-md" :class="{ 'avatar-dark': activeConv.avatarDark }">{{ activeConv.avatar }}</span>
          <div class="grow">
            <h2>{{ activeConv.name }}</h2>
            <div class="sub">{{ activeConv.sub }}</div>
          </div>
        </div>

        <div ref="logRef" class="chat-log" tabindex="0" role="log" aria-label="聊天记录">
          <div class="msg-day num">{{ data.dayLabel }}</div>

          <template v-for="m in messages" :key="m.id">
            <!-- 对方气泡 -->
            <div v-if="m.from === 'them'" class="msg">
              <span class="avatar avatar-sm" :class="{ 'avatar-dark': activeConv.avatarDark }">{{ activeConv.avatar }}</span>
              <div v-if="m.card" class="msg-card">
                <b>{{ m.card.title }}</b>
                <div class="mc-grid">
                  <template v-for="(row, i) in m.card.rows" :key="i">
                    <span class="muted">{{ row.label }}</span>
                    <span :class="row.num ? 'num' : ''">{{ row.value }}</span>
                  </template>
                </div>
                <div class="mc-actions">
                  <button
                    class="btn btn-primary btn-sm"
                    type="button"
                    :disabled="!!meetingStatus[activeConv.id] || meetingSending === activeConv.id"
                    @click="replyMeeting('join')"
                  >{{ meetingSending === activeConv.id ? '提交中…' : '确认参加' }}</button>
                  <button
                    class="btn btn-ghost btn-sm"
                    type="button"
                    :disabled="!!meetingStatus[activeConv.id] || meetingSending === activeConv.id"
                    @click="replyMeeting('leave')"
                  >请假</button>
                  <span v-if="meetingStatus[activeConv.id]" class="tag tag-ok" style="margin-left: auto">
                    <Icon name="check" :size="12" />{{ meetingStatus[activeConv.id] === 'join' ? '已确认参加' : '已请假' }}
                  </span>
                </div>
              </div>
              <div v-else class="msg-stack">
                <div v-if="m.text" class="bubble">{{ m.text }}</div>
                <div v-if="m.attachments && m.attachments.length" class="msg-atts">
                  <template v-for="(att, ai) in m.attachments" :key="ai">
                    <img v-if="att.kind === 'image' && att.dataUrl" class="msg-att-img" :src="att.dataUrl" :alt="att.name" />
                    <span v-else class="msg-att-file">
                      <Icon :name="att.kind === 'image' ? 'image' : 'paperclip'" :size="14" />
                      <span class="msg-att-name">{{ att.name }}</span>
                      <span class="hint num">{{ formatSize(att.size) }}</span>
                    </span>
                  </template>
                </div>
              </div>
            </div>

            <!-- 我方气泡 -->
            <div v-else class="msg msg-me">
              <span class="avatar avatar-sm">{{ session.user.avatar }}</span>
              <div class="msg-stack msg-stack-me">
                <div v-if="m.text" class="bubble num">{{ m.text }}</div>
                <div v-if="m.attachments && m.attachments.length" class="msg-atts msg-atts-me">
                  <template v-for="(att, ai) in m.attachments" :key="ai">
                    <img v-if="att.kind === 'image' && att.dataUrl" class="msg-att-img" :src="att.dataUrl" :alt="att.name" />
                    <span v-else class="msg-att-file">
                      <Icon :name="att.kind === 'image' ? 'image' : 'paperclip'" :size="14" />
                      <span class="msg-att-name">{{ att.name }}</span>
                      <span class="hint num">{{ formatSize(att.size) }}</span>
                    </span>
                  </template>
                </div>
              </div>
            </div>
          </template>

          <div v-if="typing" class="msg">
            <span class="avatar avatar-sm">{{ activeConv.avatar }}</span>
            <div class="bubble"><span class="typing"><i /><i /><i /></span></div>
          </div>
        </div>

        <div class="chat-tools" @keydown.esc="closeEmoji(true)">
          <button
            ref="emojiTrigger"
            class="btn-ico tool-btn"
            type="button"
            :aria-expanded="emojiOpen ? 'true' : 'false'"
            aria-controls="chat-emoji-panel"
            :aria-label="emojiOpen ? '关闭表情面板' : '打开表情面板'"
            @click="toggleEmoji"
          >
            <Icon name="smile" :size="18" />
          </button>
          <button class="btn-ico tool-btn" type="button" aria-label="选择图片" @click="triggerImagePick">
            <Icon name="image" :size="18" />
          </button>
          <button class="btn-ico tool-btn" type="button" aria-label="选择文件" @click="triggerFilePick">
            <Icon name="paperclip" :size="18" />
          </button>
          <input ref="imageInput" class="hidden-input" type="file" accept="image/*" tabindex="-1" aria-hidden="true" @change="onPickImage" />
          <input ref="fileInput" class="hidden-input" type="file" tabindex="-1" aria-hidden="true" @change="onPickFile" />
          <span class="hint chat-tools-note">表情、图片与文件（单个附件不超过 5MB）</span>
        </div>

        <!-- 表情面板：点选插入输入框，Esc 关闭 -->
        <div
          v-if="emojiOpen"
          id="chat-emoji-panel"
          class="emoji-panel"
          role="group"
          aria-label="表情面板"
          @keydown.esc.stop.prevent="closeEmoji(true)"
        >
          <button
            v-for="emo in emojiList"
            :key="emo.label"
            class="emoji-btn"
            type="button"
            :aria-label="'插入表情：' + emo.label"
            @click="insertEmoji(emo.char)"
          >{{ emo.char }}</button>
        </div>

        <!-- 待发送附件 -->
        <div v-if="pendingFiles.length" class="pending-atts" aria-label="待发送附件">
          <div v-for="f in pendingFiles" :key="f.id" class="pending-att">
            <img v-if="f.dataUrl" :src="f.dataUrl" :alt="f.name" class="pending-thumb" />
            <span v-else class="pending-ico"><Icon :name="f.kind === 'image' ? 'image' : 'paperclip'" :size="16" /></span>
            <span class="pending-meta">
              <b class="text-sm pending-name" :title="f.name">{{ f.name }}</b>
              <span class="hint num">{{ formatSize(f.size) }}{{ f.kind === 'image' && !f.dataUrl ? ' · 仅保留文件名' : '' }}</span>
            </span>
            <button class="btn-ico pending-remove" type="button" :aria-label="'移除附件 ' + f.name" @click="removePending(f.id)">
              <Icon name="x" :size="14" />
            </button>
          </div>
        </div>

        <form class="chat-input" @submit.prevent="send">
          <input
            ref="inputRef"
            v-model="draft"
            class="input"
            type="text"
            placeholder="输入消息，回车发送…"
            aria-label="输入消息"
            maxlength="500"
            :disabled="sending"
          />
          <button class="btn btn-primary" type="submit" :disabled="sending || !activeConv">
            {{ sending ? '发送中…' : '发送' }}<Icon v-if="!sending" name="send" :size="14" />
          </button>
        </form>
      </div>
    </div>
    </template>
  </div>
</template>

<style scoped>
/* 版式 D：整屏会话，高度锁定为视口高减顶栏与上下内边距，再减去本页页头 */
.split { height: calc(100vh - 64px - 48px - 84px); min-height: 480px; }
.notice { margin: 12px; border-radius: 8px; }
.conv-list { padding: 0 12px 12px; }
.conv-list .list-item { border-radius: 8px; border-bottom: 0; }
.conv-list .list-item + .list-item { margin-top: 2px; }
/* Tailwind 同名的 .list-item 显示工具类会压过 main.css 的组件规则：本页作用域内恢复行布局 */
.list-item { display: flex; }
/* 会话条目按钮化：保留 list-item 外观并支持 Tab / 回车切换 */
.conv-btn { width: 100%; text-align: left; border: 0; background: transparent; }
/* 聊天记录区键盘聚焦样式：可 Tab 聚焦后方向键/PageDown 滚动 */
.chat-log:focus-visible { outline: 2px solid var(--color-primary); outline-offset: -2px; border-radius: 8px; }
/* 消息与附件 */
.msg-stack { display: flex; flex-direction: column; gap: 6px; min-width: 0; max-width: 100%; }
.msg-stack-me { align-items: flex-end; }
.msg-atts { display: flex; flex-direction: column; gap: 6px; align-items: flex-start; max-width: 100%; }
.msg-atts-me { align-items: flex-end; }
.msg-att-img { display: block; max-width: min(220px, 100%); max-height: 180px; border-radius: 10px; border: 1px solid var(--color-line); background: var(--color-surface); object-fit: cover; }
.msg-att-file { display: inline-flex; align-items: center; gap: 6px; max-width: 100%; padding: 8px 12px; border: 1px solid var(--color-line); border-radius: 8px; background: var(--color-surface); color: var(--color-ink-2); font-size: 12px; }
.msg-att-name { overflow-wrap: anywhere; min-width: 0; }
/* 工具栏：功能按钮放大到 44px 触控区，说明靠右，窄屏可换行 */
.chat-tools { flex-wrap: wrap; }
.tool-btn { width: 44px; height: 44px; }
.hidden-input { display: none; }
.chat-tools-note { margin-left: auto; display: inline-flex; align-items: center; flex-wrap: wrap; gap: 8px; }
.emoji-panel {
  display: flex; flex-wrap: wrap; gap: 4px; padding: 8px 16px;
  border-top: 1px solid var(--color-line); background: var(--color-surface-2);
  max-height: 180px; overflow: auto;
}
.emoji-btn {
  width: 44px; height: 44px; border: 0; border-radius: 10px; background: transparent;
  font-size: 22px; line-height: 1; cursor: pointer; display: inline-grid; place-items: center;
}
.emoji-btn:hover { background: var(--color-surface-3); }
.pending-atts { display: flex; flex-wrap: wrap; gap: 8px; padding: 8px 16px 0; border-top: 1px solid var(--color-line); }
.pending-att {
  display: flex; align-items: center; gap: 8px; min-width: 0; max-width: 100%;
  padding: 4px 6px 4px 8px; border: 1px solid var(--color-line); border-radius: 10px; background: var(--color-surface);
}
.pending-thumb { width: 36px; height: 36px; border-radius: 6px; object-fit: cover; flex-shrink: 0; }
.pending-ico { width: 36px; height: 36px; display: inline-grid; place-items: center; color: var(--color-muted); flex-shrink: 0; }
.pending-meta { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.pending-name { max-width: 160px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pending-remove { width: 44px; height: 44px; flex-shrink: 0; }
@media (max-width: 1024px) {
  .split { height: auto; min-height: 0; }
}
@media (max-width: 768px) {
  .chat-tools-note { width: 100%; margin-left: 0; }
  .pending-name { max-width: 120px; }
}
</style>
