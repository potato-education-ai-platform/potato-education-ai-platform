<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useAsync } from '@/composables/useAsync'
import { useSession } from '@/stores/session'
import { useUi } from '@/stores/ui'
import { apiPost } from '@/api/client'
import PageHeader from '@/components/common/PageHeader.vue'
import AlertBar from '@/components/common/AlertBar.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import Icon from '@/components/common/Icon.vue'

const session = useSession()
const ui = useUi()

// 取数参数用普通对象：useAsync 会把它原样传给接口（Ref 参数不会被解包）
const params = { childId: session.childId }
const { data, loading, error, reload } = useAsync<any>('/v1/parent/messages', params)

// 切换「当前孩子」后重新取数
watch(function () { return session.childId }, function (id) {
  params.childId = id
  reload()
})

const showSkeleton = computed(function () { return loading.value && !data.value })
const isEmpty = computed(function () { return ui.state === 'empty' })

const activeId = ref('m1')
const draft = ref('')
const sending = ref(false)
const typing = ref(false)
const logRef = ref<HTMLElement | null>(null)

// 本次会话内新增的消息 / 家长会回复状态（按会话 id 记录；切换孩子时清空）
const extraMsgs = ref<Record<string, any[]>>({})
const meetingStatus = ref<Record<string, string>>({})
const unreadCleared = ref<Record<string, boolean>>({})

watch(data, function () {
  extraMsgs.value = {}
  meetingStatus.value = {}
  unreadCleared.value = {}
  scrollBottom()
})

const conversations = computed(function () {
  return data.value ? data.value.conversations : []
})
const activeConv = computed(function () {
  const list = conversations.value
  return list.find(function (c: any) { return c.id === activeId.value }) || list[0] || null
})
const messages = computed(function () {
  if (!activeConv.value) return []
  return (activeConv.value.messages || []).concat(extraMsgs.value[activeConv.value.id] || [])
})

function scrollBottom() {
  nextTick(function () {
    const el = logRef.value
    if (el) el.scrollTop = el.scrollHeight
  })
}

function pickConv(id: string) {
  activeId.value = id
  unreadCleared.value[id] = true
  scrollBottom()
}

async function send() {
  const text = draft.value.trim()
  if (!text) {
    ui.toast('请输入内容')
    return
  }
  if (!activeConv.value || sending.value) return
  const convId = activeConv.value.id
  const mine = { id: 'me-' + Date.now(), from: 'me', text: text }
  if (!extraMsgs.value[convId]) extraMsgs.value[convId] = []
  extraMsgs.value[convId].push(mine)
  draft.value = ''
  scrollBottom()
  sending.value = true
  typing.value = true
  try {
    const res = await apiPost<any>('/v1/parent/messages/send', {
      childId: session.childId,
      convId: convId,
      text: text
    })
    setTimeout(function () {
      typing.value = false
      extraMsgs.value[convId].push({ id: 'them-' + Date.now(), from: 'them', text: res.data.reply })
      scrollBottom()
    }, 900)
  } catch (e: any) {
    typing.value = false
    ui.toast(e.userMessage || '消息没能发出去，请稍后再试一次。', 'bad')
  } finally {
    sending.value = false
  }
}

async function replyMeeting(action: 'join' | 'leave') {
  if (!activeConv.value) return
  const convId = activeConv.value.id
  if (meetingStatus.value[convId]) return
  try {
    await apiPost('/v1/parent/messages/meeting', {
      childId: session.childId,
      convId: convId,
      action: action
    })
    meetingStatus.value[convId] = action
    ui.toast(action === 'join' ? '已确认参加，老师会收到通知' : '已向老师发送请假说明')
  } catch (e: any) {
    ui.toast(e.userMessage || '这次回复没能发出，请稍后再试一次。', 'bad')
  }
}

function toolToast(label: string) {
  ui.toast('「' + label + '」正在准备中，请先体验其他功能。', 'warn')
}

defineOptions({ name: 'parent-message-MessageView' })
</script>

<template>
  <div>
    <PageHeader title="家校沟通" subtitle="与老师保持沟通，及时了解孩子在校情况">
      <template #icon>
        <Icon name="message" :size="24" style="color: var(--color-primary)" />
      </template>
    </PageHeader>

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
          <span class="tag tag-outline">演示数据</span>
        </div>

        <div ref="logRef" class="chat-log">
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
                    :disabled="!!meetingStatus[activeConv.id]"
                    @click="replyMeeting('join')"
                  >确认参加</button>
                  <button
                    class="btn btn-ghost btn-sm"
                    type="button"
                    :disabled="!!meetingStatus[activeConv.id]"
                    @click="replyMeeting('leave')"
                  >请假</button>
                  <span v-if="meetingStatus[activeConv.id]" class="tag tag-ok" style="margin-left: auto">
                    <Icon name="check" :size="12" />{{ meetingStatus[activeConv.id] === 'join' ? '已确认参加' : '已请假' }}
                  </span>
                </div>
              </div>
              <div v-else class="bubble">{{ m.text }}</div>
            </div>

            <!-- 我方气泡 -->
            <div v-else class="msg msg-me">
              <span class="avatar avatar-sm">{{ session.user.avatar }}</span>
              <div class="bubble num">{{ m.text }}</div>
            </div>
          </template>

          <div v-if="typing" class="msg">
            <span class="avatar avatar-sm">{{ activeConv.avatar }}</span>
            <div class="bubble"><span class="typing"><i /><i /><i /></span></div>
          </div>
        </div>

        <div class="chat-tools">
          <button class="btn-ico" type="button" aria-label="表情" @click="toolToast('表情选择')">
            <Icon name="smile" :size="18" />
          </button>
          <button class="btn-ico" type="button" aria-label="图片" @click="toolToast('图片发送')">
            <Icon name="image" :size="18" />
          </button>
          <button class="btn-ico" type="button" aria-label="文件" @click="toolToast('文件发送')">
            <Icon name="paperclip" :size="18" />
          </button>
        </div>

        <form class="chat-input" @submit.prevent="send">
          <input
            v-model="draft"
            class="input"
            type="text"
            placeholder="输入消息，回车发送…"
            aria-label="输入消息"
          />
          <button class="btn btn-primary" type="submit" :disabled="sending">
            发送<Icon name="send" :size="14" />
          </button>
        </form>
      </div>
    </div>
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
@media (max-width: 1024px) {
  .split { height: auto; min-height: 0; }
}
</style>
