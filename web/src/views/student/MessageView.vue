<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useAsync } from '@/composables/useAsync'
import { apiPost, newIdempotencyKey, ApiException } from '@/api/client'
import PageHeader from '@/components/common/PageHeader.vue'
import AlertBar from '@/components/common/AlertBar.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import Icon from '@/components/common/Icon.vue'

const { data, loading, error, reload } = useAsync<any>('/v1/bff/student/messages')
const activeId = ref('')
const text = ref('')
const inputError = ref('')
const sending = ref(false)
const logRef = ref<HTMLElement | null>(null)

const contacts = computed<any[]>(() => (data.value && data.value.contacts) || [])
const notices = computed<any[]>(() => (data.value && data.value.notices) || [])
const active = computed<any>(function () {
  return contacts.value.find(function (c) { return c.id === activeId.value }) || contacts.value[0] || null
})
const unconnected = computed(function () {
  return !!(data.value && data.value.message && contacts.value.length === 0)
})
// 会话记录来自接口：每位联系人的历史消息（对方消息 + 本机持久化的已发送消息），刷新后保留
const thread = computed<any[]>(function () {
  const list = data.value && data.value.threads && active.value ? data.value.threads[active.value.id] : null
  return Array.isArray(list) ? list : []
})

function scrollToBottom() {
  nextTick(function () {
    const el = logRef.value
    if (el) el.scrollTop = el.scrollHeight
  })
}
watch(data, function (d) {
  if (!d) return
  if (!d.contacts || !d.contacts.length) return
  const exists = d.contacts.some(function (c: any) { return c.id === activeId.value })
  if (!exists) activeId.value = d.contacts[0].id
  scrollToBottom()
}, { immediate: true })
watch(activeId, function () {
  inputError.value = ''
  scrollToBottom()
})
function pick(id: string) {
  if (id) activeId.value = id
}

async function send(preset?: string) {
  if (sending.value) return
  const content = String(preset !== undefined ? preset : text.value).trim()
  if (!content) { inputError.value = '请先输入消息内容。'; return }
  if (!active.value) return
  inputError.value = ''
  // 同步置 sending，按钮立刻禁用并显示「发送中…」，防止连点重复发送
  sending.value = true
  const contactId = active.value.id
  const key = newIdempotencyKey('student-message')
  try {
    const res = await apiPost<any>('/v1/bff/student/messages/send', { contactId: contactId, text: content }, key)
    const msg = res.data && res.data.message ? res.data.message : { id: 'm' + Date.now(), text: content, time: '刚刚', at: new Date().toISOString() }
    if (data.value) {
      const threads = data.value.threads || {}
      const prev = Array.isArray(threads[contactId]) ? threads[contactId] : []
      const nextThread = [...prev, { id: msg.id, who: 'me', text: content, time: '刚刚', at: msg.at }]
      const nextThreads = { ...threads, [contactId]: nextThread }
      const nextContacts = (data.value.contacts || []).map(function (c: any) {
        return c.id === contactId ? { ...c, last: content, time: '刚刚', unread: 0 } : c
      })
      data.value = { ...data.value, threads: nextThreads, contacts: nextContacts }
    }
    if (preset === undefined) text.value = ''
    scrollToBottom()
  } catch (e) {
    inputError.value = (e as ApiException).userMessage || '消息没能发送，请稍后重试。'
  } finally {
    sending.value = false
  }
}

defineOptions({ name: 'student-message-MessageView' })
</script>

<template>
  <div>
    <PageHeader title="家校沟通" subtitle="与老师随时保持联系，重要通知不漏读" hero hero-theme="campus" />

    <div v-if="loading" class="card"><div class="card-body"><div class="skeleton" style="height: 260px" /></div></div>

    <AlertBar v-else-if="error" tone="bad" title="家校沟通没能加载出来">
      {{ error }}
      <template #ops><button class="btn btn-sm" type="button" @click="reload">重新加载</button></template>
    </AlertBar>

    <AlertBar v-else-if="unconnected" tone="info" title="消息服务尚未接入">
      {{ (data && data.message && data.message.text) || '当前没有真实师生会话数据，消息发送尚未接入。' }}
    </AlertBar>

    <template v-else-if="data">
      <section class="msg-layout">
        <div class="card msg-side">
          <div class="card-head">
            <Icon name="message" :size="18" class="text-primary" />
            <h3>联系人</h3>
            <span class="tag" style="margin-left: auto">{{ contacts.length }}</span>
          </div>
          <div class="card-body card-body-flush">
            <div class="list">
              <button
                v-for="c in contacts"
                :key="c.id"
                class="list-item contact-btn"
                :class="{ 'is-active': c.id === activeId }"
                type="button"
                :aria-current="c.id === activeId ? 'true' : undefined"
                @click="pick(c.id)"
              >
                <span class="avatar avatar-md" aria-hidden="true">{{ c.avatar }}</span>
                <span class="li-main">
                  <span class="li-title">{{ c.name }}</span>
                  <span class="li-sub">{{ c.last }}</span>
                </span>
                <span class="li-meta">
                  <span class="hint num">{{ c.time }}</span>
                  <span v-if="c.unread" class="badge num" :aria-label="c.unread + ' 条未读'">{{ c.unread }}</span>
                </span>
              </button>
            </div>
          </div>
        </div>

        <div class="stack">
          <div class="card">
            <div class="card-head">
              <span class="avatar avatar-md" aria-hidden="true">{{ active && active.avatar }}</span>
              <div class="grow">
                <h3>{{ active && active.name }}</h3>
                <div class="hint">{{ active && active.role }}</div>
              </div>
              <span class="tag" :class="active && active.online ? 'tag-ok' : 'tag-outline'">
                <span class="dot" :class="{ 'dot-muted': !(active && active.online) }" style="margin: 0" />
                {{ active && active.online ? '在线' : '离线' }}
              </span>
            </div>
            <div style="display: flex; flex-direction: column; min-height: 0">
              <div
                ref="logRef"
                class="chat-log msg-log"
                tabindex="0"
                role="log"
                :aria-label="'与 ' + (active ? active.name : '联系人') + ' 的聊天记录，可用方向键滚动'"
              >
                <div v-for="m in thread" :key="m.id" class="msg" :class="{ 'msg-me': m.who === 'me' }">
                  <span class="avatar avatar-sm" aria-hidden="true">{{ m.who === 'me' ? '马' : (active && active.avatar) }}</span>
                  <div class="bubble">
                    <span>{{ m.text }}</span>
                    <span class="msg-time num">{{ m.time }}</span>
                  </div>
                </div>
                <p v-if="!thread.length" class="hint">还没有聊天记录，发一条消息开始交流吧。</p>
              </div>

              <div class="row row-wrap" style="gap: 8px; padding: 0 16px 12px">
                <button
                  v-for="q in data.quickReplies"
                  :key="q"
                  class="chip"
                  type="button"
                  :disabled="sending"
                  @click="send(q)"
                >{{ q }}</button>
              </div>
              <p class="hint" style="padding: 0 16px 8px">消息发送后会保存在本机，刷新后仍可查看。</p>
              <form class="chat-input" @submit.prevent="send()">
                <label for="msg-input" class="sr-only" style="position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0)">输入消息</label>
                <input
                  id="msg-input"
                  v-model="text"
                  class="input"
                  type="text"
                  placeholder="输入消息…"
                  autocomplete="off"
                  :disabled="sending"
                  :aria-invalid="inputError ? 'true' : undefined"
                  :aria-describedby="inputError ? 'msg-input-err' : undefined"
                />
                <button class="btn btn-primary" type="submit" :disabled="sending || !text.trim()" :aria-busy="sending">
                  {{ sending ? '发送中…' : '发送' }}
                </button>
              </form>
              <p v-if="inputError" id="msg-input-err" class="field-error" style="padding: 0 16px 12px" role="alert">{{ inputError }}</p>
            </div>
          </div>

          <div class="card">
            <div class="card-head">
              <Icon name="bell" :size="18" class="text-primary" />
              <h3>通知与公告</h3>
            </div>
            <div class="card-body card-body-flush">
              <div v-if="notices.length" class="list">
                <div v-for="n in notices" :key="n.id" class="list-item" style="cursor: default">
                  <div class="li-main">
                    <div class="row" style="gap: 8px">
                      <span class="li-title">{{ n.title }}</span>
                      <span class="tag" :class="'tag-' + n.tag.tone">{{ n.tag.text }}</span>
                    </div>
                    <div class="li-sub" style="white-space: normal">{{ n.body }}</div>
                  </div>
                  <div class="li-meta">
                    <span class="hint">{{ n.from }}</span>
                    <span class="hint num">{{ n.time }}</span>
                  </div>
                </div>
              </div>
              <EmptyState v-else title="暂无通知" desc="老师的通知与班级公告会出现在这里。" />
            </div>
          </div>
        </div>
      </section>
    </template>
  </div>
</template>

<style scoped>
.msg-layout {
  display: grid;
  gap: 16px;
  grid-template-columns: 320px minmax(0, 1fr);
  align-items: start;
}
@media (max-width: 1024px) {
  .msg-layout { grid-template-columns: minmax(0, 1fr); }
}
/* 联系人改成原生 button：重置按钮默认样式，保持列表项外观并补 keyboard focus */
.contact-btn {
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
.contact-btn:hover { background: var(--color-surface-2); }
.contact-btn:focus-visible { outline: 2px solid var(--color-primary); outline-offset: -2px; }
.contact-btn.is-active { background: var(--color-primary-50); }
.contact-btn .li-main { display: flex; flex-direction: column; min-width: 0; }
.contact-btn .li-title { font-size: calc(14px * var(--font-scale, 1)); font-weight: 500; }
.contact-btn .li-sub { color: var(--color-muted); font-size: 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.msg-log { min-height: 280px; max-height: 420px; overflow-y: auto; }
.msg-log:focus-visible { outline: 2px solid var(--color-primary); outline-offset: -2px; }
.msg-log .bubble { display: flex; flex-direction: column; gap: 2px; }
.msg-time { font-size: 12px; color: var(--color-muted); }
.msg-me .msg-time { color: rgba(255, 255, 255, .78); }
@media (max-width: 768px) {
  .msg-log { min-height: 220px; max-height: 48vh; }
}
</style>
