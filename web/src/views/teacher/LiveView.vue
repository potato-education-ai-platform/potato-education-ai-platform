<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useAsync } from '@/composables/useAsync'
import { useUi } from '@/stores/ui'
import { useSession } from '@/stores/session'
import { apiPost, ApiException } from '@/api/client'
import type { LiveChatMsg, LiveHand, LiveStudent } from '@/data/teacher'
import PageHeader from '@/components/common/PageHeader.vue'
import Tabs from '@/components/common/Tabs.vue'
import Modal from '@/components/common/Modal.vue'
import AlertBar from '@/components/common/AlertBar.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import Icon from '@/components/common/Icon.vue'
import CoverArt from '@/components/art/CoverArt.vue'

defineOptions({ name: 'teacher-live-LiveView' })

type LiveMsg = LiveChatMsg & { mine?: boolean }

const router = useRouter()
const ui = useUi()
const session = useSession()
const { data, loading, error, reload } = useAsync<any>('/v1/teacher/live')

// 示例数据：teacher.ts 未提供学生回复语料，互动讨论里的自动回复取自这里
const STUDENT_REPLIES = ['听懂了', '老师这题怎么做？', '打卡了', '谢谢老师']

const isEmpty = computed(function () { return ui.state === 'empty' })
const me = computed(function () { return session.user })

const ended = ref(false)
const ending = ref(false)
const elapsed = ref(0)
const tool = ref('pen')
const pptInput = ref<HTMLInputElement | null>(null)
const pptName = ref('')
const sharing = ref(false)
const tab = ref('chat')
const draft = ref('')
const typing = ref<{ name: string; avatar: string } | null>(null)
const logRef = ref<HTMLElement | null>(null)
const chat = ref<LiveMsg[]>([])
const hands = ref<LiveHand[]>([])
const students = ref<LiveStudent[]>([])
const quizOpen = ref(false)
const picked = ref('')
const quizSubmitted = ref(false)
const quizSubmitting = ref(false)

let timer: number | undefined
let replyTimer: number | undefined
let seq = 1

function clone<T>(v: T): T { return JSON.parse(JSON.stringify(v)) }

function fail(e: unknown) {
  const ex = e as ApiException
  ui.toast((ex && ex.userMessage) || '这次操作没能完成，请稍后再试。', 'bad')
}

function pad(n: number): string { return (n < 10 ? '0' : '') + n }

const clock = computed(function () {
  const t = elapsed.value
  return pad(Math.floor(t / 3600)) + ':' + pad(Math.floor((t % 3600) / 60)) + ':' + pad(t % 60)
})

const pendingHands = computed(function () {
  return hands.value.filter(function (h) { return !h.agreed }).length
})

const tabs = computed(function () {
  return [
    { key: 'chat', label: '互动讨论' },
    { key: 'hands', label: '举手连麦', count: '(' + pendingHands.value + ')' },
    { key: 'online', label: '在线学生' }
  ]
})

const onlineStudents = computed(function () {
  return students.value.filter(function (s) { return s.online })
})

watch(data, function (v: any) {
  if (!v) return
  elapsed.value = v.startSeconds
  chat.value = clone(v.chat)
  hands.value = clone(v.hands)
  students.value = clone(v.students)
  scrollToBottom()
}, { immediate: true })

function scrollToBottom() {
  nextTick(function () {
    const el = logRef.value
    if (el) el.scrollTop = el.scrollHeight
  })
}

function todo(name: string) {
  ui.toast('「' + name + '」正在准备中，请先体验其他功能。', 'warn')
}

function pickTool(t: { key: string; label: string }) {
  if (ended.value) return
  if (t.key === 'upload') { openPptPicker(); return }
  tool.value = t.key
}

// 上传 PPT：仅在本机选择 .ppt / .pptx 并回显文件名（演示环境没有上传接口）
function openPptPicker() {
  const el = pptInput.value
  if (!el) return
  el.value = ''
  el.click()
}
function onPptChange(e: Event) {
  const el = e.target as HTMLInputElement
  const file = el.files && el.files[0]
  if (!file) return
  if (!/\.(ppt|pptx)$/i.test(file.name)) {
    ui.toast('请选择 .ppt 或 .pptx 格式的课件文件', 'warn')
    el.value = ''
    return
  }
  pptName.value = file.name
  tool.value = 'upload'
  ui.toast('已选择课件《' + file.name + '》')
}

function onControl(c: { key: string; label: string }) {
  if (ended.value) return
  if (c.key === 'plan') { todo('课程安排'); return }
  if (c.key === 'quiz') { quizOpen.value = true; return }
  if (c.key === 'roll') { rollCall(); return }
  if (c.key === 'share') {
    sharing.value = !sharing.value
    ui.toast(sharing.value ? '屏幕共享已开启' : '屏幕共享已关闭')
  }
}

function rollCall() {
  const list = onlineStudents.value
  if (!list.length) { ui.toast('当前没有在线学生', 'warn'); return }
  const who = list[Math.floor(Math.random() * list.length)]
  ui.toast('随机点名：' + who.name)
}

function agree(h: LiveHand) {
  if (ended.value || h.agreed) return
  h.agreed = true
  ui.toast('已同意' + h.name + '连麦')
}

function send() {
  const t = draft.value.trim()
  if (!t) { ui.toast('请输入内容', 'warn'); return }
  if (ended.value) { ui.toast('直播已结束，无法继续发送消息', 'warn'); return }
  const list = onlineStudents.value
  const who = list.length ? list[Math.floor(Math.random() * list.length)] : null
  chat.value.push({ id: 'me' + seq++, name: me.value.name, avatar: me.value.avatar, text: t, mine: true })
  draft.value = ''
  typing.value = who ? { name: who.name, avatar: who.avatar } : { name: '同学', avatar: '学' }
  scrollToBottom()
  if (replyTimer) window.clearTimeout(replyTimer)
  replyTimer = window.setTimeout(function () {
    typing.value = null
    if (who) {
      const text = STUDENT_REPLIES[Math.floor(Math.random() * STUDENT_REPLIES.length)]
      chat.value.push({ id: 're' + seq++, name: who.name, avatar: who.avatar, text: text })
    }
    scrollToBottom()
  }, 900)
}

async function submitQuiz() {
  if (quizSubmitted.value || quizSubmitting.value) return
  if (!picked.value) { ui.toast('请先选择答案', 'warn'); return }
  quizSubmitting.value = true
  try {
    await apiPost('/v1/teacher/live/quiz', { title: data.value.quiz.title, answer: picked.value }, 'live-quiz-' + Date.now())
    quizSubmitted.value = true
    ui.toast('随堂答题已发起')
  } catch (e) {
    fail(e)
  } finally {
    quizSubmitting.value = false
  }
}

async function endLive() {
  if (ended.value || ending.value) return
  const ok = await ui.confirm('确定结束本场直播？学生将被退出直播间。', '结束直播')
  if (!ok) return
  ending.value = true
  try {
    await apiPost('/v1/teacher/live/end', { title: data.value.title })
    ended.value = true
    sharing.value = false
    typing.value = null
    ui.toast('直播已结束，学生已退出直播间')
  } catch (e) {
    fail(e)
  } finally {
    ending.value = false
  }
}

onMounted(function () {
  timer = window.setInterval(function () {
    if (!data.value || ended.value) return
    elapsed.value += 1
  }, 1000)
})

onUnmounted(function () {
  if (timer) window.clearInterval(timer)
  if (replyTimer) window.clearTimeout(replyTimer)
})
</script>

<template>
  <div>
    <PageHeader title="直播教学" subtitle="七年级2班 · 一次函数专题">
      <template #icon><Icon name="sprout" :size="20" class="text-primary" /></template>
      <template #actions>
        <span class="tag tag-outline">演示数据</span>
        <button class="btn btn-danger-solid" type="button" :disabled="ended || ending" @click="endLive">
          {{ ended ? '已结束' : ending ? '结束中…' : '结束直播' }}
        </button>
      </template>
    </PageHeader>

    <section v-if="loading" class="layout-main-side">
      <div class="card">
        <div class="card-body">
          <div class="skeleton" style="height: 48px" />
          <div class="skeleton" style="height: 360px; margin-top: 16px" />
          <div class="skeleton" style="height: 40px; margin-top: 16px" />
        </div>
      </div>
      <div class="card">
        <div class="card-body">
          <div class="skeleton" style="height: 40px" />
          <div class="skeleton" style="height: 380px; margin-top: 16px" />
        </div>
      </div>
    </section>

    <AlertBar v-else-if="error" tone="bad" title="直播没能加载出来">
      {{ error }}
      <template #ops><button class="btn btn-sm" type="button" @click="reload">重新加载</button></template>
    </AlertBar>

    <template v-else-if="data">
      <div v-if="isEmpty" class="card">
        <EmptyState title="本场直播还没有开始" desc="当前没有进行中的直播，先回教学工作台看看今天的授课安排。">
          <template #action>
            <button class="btn btn-primary" type="button" @click="router.push('/teacher/home')">返回教学工作台</button>
          </template>
        </EmptyState>
      </div>

      <section v-else class="layout-main-side">
        <div class="card" style="overflow: hidden">
          <div class="live-bar" style="border: 0; border-radius: 0; box-shadow: none">
            <span v-if="!ended" class="live-dot">直播中</span>
            <span v-else class="tag tag-outline">已结束</span>
            <span class="num text-xl" style="font-weight: 600">{{ clock }}</span>
            <b>{{ data.title }}</b>
            <span class="row" style="margin-left: auto; gap: 8px">
              <Icon name="users" :size="16" />
              <span class="num">{{ data.online }}/{{ data.total }}</span>
              <span class="muted">在线</span>
            </span>
          </div>

          <div class="row row-start" style="gap: 0; padding: 12px">
            <div class="board-tools">
              <button
                v-for="t in data.boardTools"
                :key="t.key"
                type="button"
                :class="{ 'is-active': tool === t.key }"
                :aria-label="t.label"
                :title="t.label"
                :disabled="ended"
                @click="pickTool(t)"
              >
                <Icon :name="t.icon" :size="18" />
              </button>
            </div>
            <input
              ref="pptInput"
              type="file"
              accept=".ppt,.pptx"
              hidden
              aria-label="选择 PPT 课件"
              @change="onPptChange"
            />
            <div class="grow" style="padding-left: 12px">
              <CoverArt subject="math" ratio="16x9" label="白板板书位 · 一次函数专题 图形+公式" />
              <div v-if="pptName" class="row row-start row-wrap" style="gap: 8px; margin-top: 8px">
                <span class="tag tag-info">已选课件</span>
                <span class="hint">{{ pptName }}</span>
              </div>
            </div>
          </div>

          <div class="card-foot" style="justify-content: center; flex-wrap: wrap">
            <button
              v-for="c in data.controls"
              :key="c.key"
              class="btn"
              :class="{ 'btn-primary': c.primary || (c.key === 'share' && sharing) }"
              type="button"
              :disabled="ended"
              :aria-pressed="c.key === 'share' ? sharing : undefined"
              @click="onControl(c)"
            >
              <Icon :name="c.icon" :size="16" />{{ c.key === 'share' && sharing ? '停止共享' : c.label }}
            </button>
          </div>
        </div>

        <aside class="card">
          <Tabs v-model="tab" :tabs="tabs" card />
          <div class="card-body" style="padding: 8px 16px 16px">
            <div v-if="tab === 'chat'">
              <div ref="logRef" class="live-log">
                <div v-for="m in chat" :key="m.id" class="live-msg" :class="{ 'is-me': m.mine }">
                  <span class="avatar avatar-sm" :class="{ 'avatar-dark': m.mine }">{{ m.avatar }}</span>
                  <div class="grow">
                    <b class="text-sm">{{ m.name }}</b>
                    <div class="bubble">{{ m.text }}</div>
                  </div>
                  <span v-if="m.tag" class="tag" :class="'tag-' + (m.tag.tone || 'outline')" style="flex-shrink: 0">{{ m.tag.text }}</span>
                </div>
                <div v-if="typing" class="live-msg">
                  <span class="avatar avatar-sm">{{ typing.avatar }}</span>
                  <div class="grow">
                    <b class="text-sm">{{ typing.name }}</b>
                    <div class="bubble"><span class="typing"><i /><i /><i /></span></div>
                  </div>
                </div>
              </div>
              <form class="chat-input" style="padding: 12px 0 0" @submit.prevent="send">
                <input v-model="draft" class="input" type="text" :placeholder="ended ? '直播已结束' : '输入消息…'" aria-label="输入消息" :disabled="ended" />
                <button class="btn btn-primary btn-sm" type="submit" :disabled="ended">
                  <Icon name="send" :size="14" />发送
                </button>
              </form>
            </div>

            <div v-else-if="tab === 'hands'">
              <div v-for="h in hands" :key="h.id" class="live-msg">
                <span class="avatar avatar-sm">{{ h.avatar }}</span>
                <div class="grow">
                  <b class="text-sm">{{ h.name }}</b>
                  <div class="hint">{{ h.agreed ? '连麦中' : h.status }}</div>
                </div>
                <button v-if="!h.agreed" class="btn btn-sm" type="button" :disabled="ended" @click="agree(h)">同意连麦</button>
                <span v-else class="tag tag-ok">已连麦</span>
              </div>
            </div>

            <div v-else>
              <p class="hint num" style="margin-top: 4px">{{ data.online }}/{{ data.total }} 人在线</p>
              <div v-for="s in students" :key="s.id" class="row row-start" style="gap: 8px; padding: 8px 0">
                <span class="dot" :class="{ 'dot-muted': !s.online }" />
                <span class="avatar avatar-sm">{{ s.avatar }}</span>
                <b class="text-sm grow">{{ s.name }}</b>
                <span v-if="!s.online" class="hint">离线</span>
              </div>
            </div>
          </div>
        </aside>
      </section>

      <Modal :open="quizOpen" title="发起随堂答题" @close="quizOpen = false">
        <div class="col" style="gap: 16px">
          <div>
            <div class="hint">{{ data.quiz.title }}</div>
            <div class="text-sm" style="font-weight: 600; margin-top: 4px">{{ data.quiz.stem }}</div>
          </div>
          <div class="answer-opts">
            <button
              v-for="o in data.quiz.options"
              :key="o.key"
              class="answer-opt num"
              type="button"
              :class="{ 'is-active': picked === o.key }"
              :disabled="quizSubmitted"
              @click="picked = o.key"
            >{{ o.key }} · {{ o.text }}</button>
          </div>
          <p v-if="quizSubmitted" class="hint">已提交答案 {{ picked }}，学生端将同步收到本题。</p>
        </div>
        <template #foot>
          <button class="btn" type="button" @click="quizOpen = false">关闭</button>
          <button class="btn btn-primary" type="button" :disabled="quizSubmitted || quizSubmitting" @click="submitQuiz">
            {{ quizSubmitted ? '已提交' : quizSubmitting ? '提交中…' : '提交答案' }}
          </button>
        </template>
      </Modal>
    </template>
  </div>
</template>

<style scoped>
.live-log { display: flex; flex-direction: column; min-height: 360px; max-height: 420px; overflow: auto; }
.live-msg {
  display: flex; align-items: flex-start; gap: 8px;
  padding: 8px 0; border-bottom: 1px solid var(--color-line);
}
.live-msg:last-child { border-bottom: 0; }
.live-msg .bubble { display: inline-block; margin-top: 4px; }
.live-msg.is-me .bubble { background: var(--color-primary); color: var(--color-surface); }
.board-tools button[disabled] { opacity: .5; cursor: not-allowed; }
</style>
