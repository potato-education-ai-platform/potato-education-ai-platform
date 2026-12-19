<script setup lang="ts">
import { computed, nextTick, onUnmounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useAsync } from '@/composables/useAsync'
import { useUi } from '@/stores/ui'
import { useSession } from '@/stores/session'
import { apiPost, ApiException } from '@/api/client'
import type { SessionItem } from '@/data/teacher'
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
const { data, loading, error, reload } = useAsync<any>('/v1/teacher/messages')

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

const timers = new Set<number>()
let seq = 1

function clone<T>(v: T): T { return JSON.parse(JSON.stringify(v)) }

function fail(e: unknown) {
  const ex = e as ApiException
  ui.toast((ex && ex.userMessage) || '这次操作没能完成，请稍后再试。', 'bad')
}

function todo(name: string) {
  ui.toast('「' + name + '」正在准备中，请先体验其他功能。', 'warn')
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

function send(text?: string) {
  const s = active.value
  if (!s) return
  const t = (text === undefined ? draft.value : text).trim()
  if (!t) { ui.toast('请输入内容', 'warn'); return }
  if (text === undefined) draft.value = ''
  const id = 'me' + seq++
  s.messages.push({ id: id, from: 'me', text: t })
  s.last = t
  s.time = '刚刚'
  typingId.value = s.id
  scrollToBottom()
  later(function () {
    typingId.value = ''
    s.messages.push({ id: 're' + seq++, from: 'parent', text: s.reply })
    s.last = s.reply
    if (activeId.value === s.id) scrollToBottom()
  }, 900)
  apiPost('/v1/teacher/messages/send', { sessionId: s.id, text: t }, 'msg-' + id).then(function () {
    ui.toast('消息已发送')
  }).catch(fail)
}

function openBroadcast() {
  bcError.value = ''
  bcOpen.value = true
}

async function submitBroadcast() {
  const text = bc.value.content.trim()
  if (!text) { bcError.value = '请填写通知内容'; return }
  bcError.value = ''
  bcSubmitting.value = true
  try {
    await apiPost('/v1/teacher/messages/broadcast', { klass: bc.value.klass, content: text }, 'broadcast-' + Date.now())
    const group = sessions.value.find(function (s) { return s.kind === 'group' })
    if (group) {
      const notice = '【班级通知】' + text
      group.messages.push({ id: 'bc' + seq++, from: 'me', text: notice })
      group.last = notice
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

onUnmounted(function () {
  timers.forEach(function (id) { window.clearTimeout(id) })
  timers.clear()
})
</script>

<template>
  <div>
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
            <span class="tag tag-outline">演示数据</span>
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

            <div ref="logRef" class="chat-log">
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
                    <button class="btn btn-sm" type="button" @click="todo('学情反馈详情')">{{ m.card.action }}</button>
                  </div>
                </div>
                <div v-else class="bubble">{{ m.text }}</div>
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
                @click="send(q.text)"
              >{{ q.label }}</button>
            </div>

            <div class="chat-tools">
              <button class="btn-ico" type="button" aria-label="表情" @click="todo('表情')"><Icon name="smile" :size="18" /></button>
              <button class="btn-ico" type="button" aria-label="图片" @click="todo('图片')"><Icon name="image" :size="18" /></button>
              <button class="btn-ico" type="button" aria-label="文件" @click="todo('文件')"><Icon name="paperclip" :size="18" /></button>
              <span class="v-divider" style="height: 20px" />
              <button class="pill-btn" type="button" @click="todo('快捷评语')">
                <Icon name="message" :size="14" />快捷评语
              </button>
            </div>

            <form class="chat-input" @submit.prevent="send()">
              <input v-model="draft" class="input" type="text" placeholder="输入消息…" aria-label="输入消息" />
              <button class="btn btn-primary btn-sm" type="submit">
                <Icon name="send" :size="14" />发送
              </button>
            </form>
          </template>
          <div v-else class="chat-log">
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
            <textarea id="bc-body" v-model="bc.content" class="input" :class="{ 'is-error': bcError }" placeholder="请输入要群发的通知内容…" />
            <p v-if="bcError" class="field-error">{{ bcError }}</p>
          </div>
        </div>
        <p class="hint">通知将发送给所选班级的全部家长。</p>
        <template #foot>
          <button class="btn" type="button" @click="bcOpen = false">取消</button>
          <button class="btn btn-primary" type="button" :disabled="bcSubmitting" @click="submitBroadcast">
            {{ bcSubmitting ? '发送中…' : '发送' }}
          </button>
        </template>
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
</style>
