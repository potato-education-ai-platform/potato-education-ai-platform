<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, reactive, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useAsync } from '@/composables/useAsync'
import { useUi } from '@/stores/ui'
import { useSession } from '@/stores/session'
import { apiPost, newIdempotencyKey, ApiException } from '@/api/client'
import { validateUpload, UPLOAD_ACCEPT, UPLOAD_HINT } from '@/utils/upload'
import { readLocal, writeLocal } from '@/utils/localStore'
import type { LiveChatMsg, LiveHand, LiveStudent } from '@/data/teacher'
import PageHeader from '@/components/common/PageHeader.vue'
import Tabs from '@/components/common/Tabs.vue'
import Modal from '@/components/common/Modal.vue'
import AlertBar from '@/components/common/AlertBar.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import Icon from '@/components/common/Icon.vue'
import CoverArt from '@/components/art/CoverArt.vue'

defineOptions({ name: 'teacher-live-LiveView' })

type LiveMsg = LiveChatMsg & { mine?: boolean; sim?: boolean }

const router = useRouter()
const ui = useUi()
const session = useSession()
const { data, loading, error, reload } = useAsync<any>('/v1/bff/teacher/live')

// 示例数据：teacher.ts 未提供学生回复语料，互动讨论里的自动回复取自这里
const STUDENT_REPLIES = ['听懂了', '老师这题怎么做？', '打卡了', '谢谢老师']

const isEmpty = computed(function () { return ui.state === 'empty' })
const me = computed(function () { return session.user })

const ended = ref(false)
const ending = ref(false)
const elapsed = ref(0)
const tool = ref('pen')
const pptInput = ref<HTMLInputElement | null>(null)
interface UploadedCourseware { name: string; size: number; at: string }
interface LiveSchedule { id: string; date: string; time: string; topic: string; at: string }
const CW_KEY = 'teacher.live.courseware'
const PLAN_KEY = 'teacher.live.schedule'
const uploaded = ref<UploadedCourseware[]>([])
const schedules = ref<LiveSchedule[]>([])
const planOpen = ref(false)
const planForm = reactive({ date: '', time: '', topic: '' })
const planErrors = ref<Record<string, string>>({})
const planSaving = ref(false)
const sharing = ref(false)
const shareVideo = ref<HTMLVideoElement | null>(null)
let shareStream: MediaStream | null = null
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
const quizError = ref('')

/* ---------- 白板：canvas 覆盖层（画笔 / 荧光笔 / 橡皮），仅保存在本页 ---------- */
const boardCanvas = ref<HTMLCanvasElement | null>(null)
let boardCtx: CanvasRenderingContext2D | null = null
let boardDrawing = false
let boardLast: { x: number; y: number } | null = null
const WB_COLORS: Record<string, string> = { pen: '#1F2A44', highlight: 'rgba(250, 204, 21, 0.55)', eraser: 'rgba(0, 0, 0, 1)' }
function resizeBoard() {
  const c = boardCanvas.value
  if (!c) return
  const rect = c.getBoundingClientRect()
  if (rect.width < 1 || rect.height < 1) return
  const dpr = Math.min(2, (typeof window !== 'undefined' && window.devicePixelRatio) || 1)
  const w = Math.max(1, Math.round(rect.width * dpr))
  const h = Math.max(1, Math.round(rect.height * dpr))
  if (c.width === w && c.height === h) { boardCtx = c.getContext('2d'); return }
  const old = c.width > 1 && c.height > 1 ? c.toDataURL() : ''
  c.width = w
  c.height = h
  boardCtx = c.getContext('2d')
  if (boardCtx) { boardCtx.lineCap = 'round'; boardCtx.lineJoin = 'round' }
  if (old && boardCtx) {
    const img = new Image()
    img.onload = function () { if (boardCtx) { try { boardCtx.drawImage(img, 0, 0, w, h) } catch (err) { /* 忽略 */ } } }
    img.src = old
  }
}
function applyBoardStyle() {
  if (!boardCtx || !boardCanvas.value) return
  const rect = boardCanvas.value.getBoundingClientRect()
  const scale = Math.max(1, boardCanvas.value.width / Math.max(1, rect.width))
  const key = tool.value === 'highlight' || tool.value === 'eraser' ? tool.value : 'pen'
  const isEraser = key === 'eraser'
  boardCtx.globalCompositeOperation = isEraser ? 'destination-out' : 'source-over'
  boardCtx.strokeStyle = WB_COLORS[key] || WB_COLORS.pen
  boardCtx.fillStyle = WB_COLORS[key] || WB_COLORS.pen
  boardCtx.lineWidth = Math.max(1, (key === 'highlight' ? 16 : isEraser ? 18 : 3) * scale)
  boardCtx.lineCap = 'round'
  boardCtx.lineJoin = 'round'
}
function boardPoint(e: PointerEvent): { x: number; y: number } {
  const c = boardCanvas.value as HTMLCanvasElement
  const rect = c.getBoundingClientRect()
  return { x: (e.clientX - rect.left) * (c.width / Math.max(1, rect.width)), y: (e.clientY - rect.top) * (c.height / Math.max(1, rect.height)) }
}
function boardDown(e: PointerEvent) {
  if (!boardCanvas.value || ended.value || sharing.value) return
  if (e.pointerType === 'mouse' && e.button !== 0) return
  resizeBoard()
  if (!boardCtx) return
  boardDrawing = true
  boardLast = boardPoint(e)
  try { boardCanvas.value.setPointerCapture(e.pointerId) } catch (err) { /* 忽略 */ }
  applyBoardStyle()
  boardCtx.beginPath()
  boardCtx.arc(boardLast.x, boardLast.y, Math.max(0.5, boardCtx.lineWidth / 2), 0, Math.PI * 2)
  boardCtx.fill()
  boardCtx.globalCompositeOperation = 'source-over'
  e.preventDefault()
}
function boardMove(e: PointerEvent) {
  if (!boardDrawing || !boardCtx || !boardLast) return
  const p = boardPoint(e)
  applyBoardStyle()
  boardCtx.beginPath()
  boardCtx.moveTo(boardLast.x, boardLast.y)
  boardCtx.lineTo(p.x, p.y)
  boardCtx.stroke()
  boardCtx.globalCompositeOperation = 'source-over'
  boardLast = p
  e.preventDefault()
}
function boardUp(e: PointerEvent) {
  boardDrawing = false
  boardLast = null
  try { (e.currentTarget as HTMLCanvasElement).releasePointerCapture(e.pointerId) } catch (err) { /* 忽略 */ }
}
function clearBoard() {
  const c = boardCanvas.value
  if (c && boardCtx) {
    boardCtx.save()
    boardCtx.globalCompositeOperation = 'source-over'
    boardCtx.clearRect(0, 0, c.width, c.height)
    boardCtx.restore()
  }
}

/* ---------- 屏幕共享：本地预览（getDisplayMedia），可随时停止并清理 ---------- */
async function startShare() {
  if (ended.value) return
  const md = typeof navigator !== 'undefined' ? navigator.mediaDevices : undefined
  if (!md || typeof md.getDisplayMedia !== 'function') {
    ui.toast('当前浏览器不支持屏幕共享，请使用桌面浏览器。', 'warn')
    return
  }
  try {
    const stream = await md.getDisplayMedia({ video: true })
    shareStream = stream
    sharing.value = true
    const track = stream.getVideoTracks()[0]
    if (track) track.addEventListener('ended', function () { stopShare(false) })
    await nextTick()
    if (shareVideo.value) {
      shareVideo.value.srcObject = stream
      try { await shareVideo.value.play() } catch (err) { /* 自动播放被拦截时保持静音预览 */ }
    }
    ui.toast('屏幕共享已开启')
  } catch (err) {
    sharing.value = false
    ui.toast('没有开启屏幕共享（已取消或未授权）', 'warn')
  }
}
function stopShare(notify = true) {
  const had = sharing.value
  if (shareStream) {
    shareStream.getTracks().forEach(function (t) { try { t.stop() } catch (err) { /* 忽略 */ } })
    shareStream = null
  }
  if (shareVideo.value) { try { shareVideo.value.srcObject = null } catch (err) { /* 忽略 */ } }
  sharing.value = false
  if (notify && had) ui.toast('屏幕共享已停止')
}
function toggleShare() {
  if (sharing.value) stopShare()
  else void startShare()
}

/* ---------- 随机点名 / 连麦同意：本机持久化 ---------- */
const CALL_KEY = 'teacher.live.calls'
const HANDS_KEY = 'teacher.live.hands'
interface RollCall { id: string; name: string; at: string }
const calls = ref<RollCall[]>([])
function readCalls(): RollCall[] {
  const raw = readLocal<unknown>(CALL_KEY, [])
  if (!Array.isArray(raw)) return []
  return raw.filter(function (x: any) { return x && typeof x.name === 'string' && typeof x.at === 'string' }).map(function (x: any) {
    return { id: typeof x.id === 'string' ? x.id : ('call-' + x.at), name: x.name, at: x.at }
  })
}
calls.value = readCalls()
let agreedMap: Record<string, boolean> = {}
function readAgreed(): Record<string, boolean> {
  const raw = readLocal<unknown>(HANDS_KEY, {})
  const out: Record<string, boolean> = {}
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    Object.keys(raw as Record<string, unknown>).forEach(function (k) { if ((raw as any)[k] === true) out[k] = true })
  }
  return out
}
agreedMap = readAgreed()

let timer: number | undefined
let replyTimer: number | undefined
let seq = 1

const QUIZ_KEY = 'teacher.live.quiz'
const END_KEY = 'teacher.live.end'
const quizAt = ref('')
const endedAt = ref('')
function restoreLiveState() {
  const q = readLocal<any>(QUIZ_KEY, null)
  if (q && q.submitted === true) {
    quizSubmitted.value = true
    if (typeof q.answer === 'string' && q.answer) picked.value = q.answer
    if (typeof q.at === 'string') quizAt.value = q.at
  }
  const e = readLocal<any>(END_KEY, null)
  if (e && e.ended === true) {
    ended.value = true
    if (typeof e.at === 'string') endedAt.value = e.at
  }
}
restoreLiveState()

function readUploaded(): UploadedCourseware[] {
  const raw = readLocal<unknown>(CW_KEY, [])
  if (!Array.isArray(raw)) return []
  return raw.filter(function (x: any) {
    return x && typeof x.name === 'string' && typeof x.size === 'number' && typeof x.at === 'string'
  }).map(function (x: any) { return { name: x.name, size: x.size, at: x.at } })
}
function readSchedules(): LiveSchedule[] {
  const raw = readLocal<unknown>(PLAN_KEY, [])
  if (!Array.isArray(raw)) return []
  return raw.filter(function (x: any) {
    return x && typeof x.date === 'string' && typeof x.time === 'string' && typeof x.topic === 'string'
  }).map(function (x: any) {
    return { id: typeof x.id === 'string' ? x.id : ('plan-' + x.date + '-' + x.time), date: x.date, time: x.time, topic: x.topic, at: typeof x.at === 'string' ? x.at : '' }
  })
}
uploaded.value = readUploaded()
schedules.value = readSchedules()

function formatSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB'
  if (bytes >= 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1) + ' MB'
  return Math.max(1, Math.round(bytes / 1024)) + ' KB'
}
function formatAt(iso: string): string {
  const d = new Date(iso)
  if (isNaN(d.getTime())) return ''
  const p = function (n: number) { return (n < 10 ? '0' : '') + n }
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes())
}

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
  hands.value.forEach(function (h) { if (agreedMap[h.id]) h.agreed = true })
  students.value = clone(v.students)
  scrollToBottom()
  nextTick(function () { resizeBoard() })
}, { immediate: true })

function scrollToBottom() {
  nextTick(function () {
    const el = logRef.value
    if (el) el.scrollTop = el.scrollHeight
  })
}

function pickTool(t: { key: string; label: string }) {
  if (ended.value) return
  if (t.key === 'upload') { openPptPicker(); return }
  tool.value = t.key
}

// 上传课件：本地选择 PPT / PPTX / PDF，记录文件名、大小与时间并持久化到本机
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
  // 统一走 utils/upload 的校验规则（PPT、PPTX、PDF，≤20MB）
  const err = validateUpload(file, 'ppt')
  if (err) {
    ui.toast(err, 'warn')
    el.value = ''
    return
  }
  const item: UploadedCourseware = { name: file.name, size: file.size, at: new Date().toISOString() }
  const next = [item].concat(uploaded.value.filter(function (x) { return x.name !== item.name || x.size !== item.size })).slice(0, 20)
  if (!writeLocal(CW_KEY, next)) {
    ui.toast('本机存储不可用，课件记录没能保存。', 'bad')
    return
  }
  uploaded.value = next
  ui.toast('课件《' + file.name + '》已记入本机课件记录')
}

function onControl(c: { key: string; label: string }) {
  if (ended.value) return
  if (c.key === 'quiz') { quizError.value = ''; quizOpen.value = true; return }
  if (c.key === 'plan') { openPlan(); return }
  if (c.key === 'roll') { rollCall(); return }
  if (c.key === 'share') { toggleShare(); return }
}

/* ---------- 课程安排：本机排课（日期 / 时间 / 主题） ---------- */
function openPlan() {
  const d = new Date()
  const p = function (n: number) { return (n < 10 ? '0' : '') + n }
  if (!planForm.date) planForm.date = d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate())
  if (!planForm.time) planForm.time = p(d.getHours()) + ':' + p(d.getMinutes())
  planErrors.value = {}
  planOpen.value = true
}

function clearPlanError(key: string) {
  if (!planErrors.value[key]) return
  const next: Record<string, string> = {}
  Object.keys(planErrors.value).forEach(function (k) { if (k !== key) next[k] = planErrors.value[k] })
  planErrors.value = next
}

function submitPlan() {
  if (planSaving.value) return
  const e: Record<string, string> = {}
  if (!/^\d{4}-\d{2}-\d{2}$/.test(planForm.date) || isNaN(new Date(planForm.date + 'T00:00:00').getTime())) e.date = '请选择排课日期'
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(planForm.time)) e.time = '请选择排课时间'
  if (!planForm.topic.trim()) e.topic = '请填写课程主题'
  planErrors.value = e
  if (Object.keys(e).length) return
  planSaving.value = true
  try {
    const item: LiveSchedule = {
      id: 'plan-' + Date.now().toString(36) + '-' + Math.floor(Math.random() * 1000),
      date: planForm.date,
      time: planForm.time,
      topic: planForm.topic.trim().slice(0, 60),
      at: new Date().toISOString()
    }
    const next = [item].concat(schedules.value).sort(function (a, b) {
      return (a.date + ' ' + a.time).localeCompare(b.date + ' ' + b.time)
    })
    if (!writeLocal(PLAN_KEY, next)) {
      ui.toast('本机存储不可用，课程安排没能保存。', 'bad')
      return
    }
    schedules.value = next
    planForm.topic = ''
    planOpen.value = false
    ui.toast('课程安排已保存')
  } finally {
    planSaving.value = false
  }
}

function rollCall() {
  if (ended.value) return
  const list = onlineStudents.value
  if (!list.length) { ui.toast('当前没有在线学生', 'warn'); return }
  const who = list[Math.floor(Math.random() * list.length)]
  const item: RollCall = { id: 'call-' + Date.now().toString(36) + '-' + Math.floor(Math.random() * 1000), name: who.name, at: new Date().toISOString() }
  const next = [item].concat(calls.value).slice(0, 10)
  writeLocal(CALL_KEY, next)
  calls.value = next
  ui.toast('随机点名：' + who.name)
}

function agree(h: LiveHand) {
  if (ended.value || h.agreed) return
  h.agreed = true
  agreedMap[h.id] = true
  writeLocal(HANDS_KEY, agreedMap)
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
      chat.value.push({ id: 're' + seq++, name: who.name, avatar: who.avatar, text: text, sim: true })
    }
    scrollToBottom()
  }, 900)
}

async function submitQuiz() {
  if (quizSubmitted.value || quizSubmitting.value) return
  if (!picked.value) { quizError.value = '请先选择答案'; return }
  quizError.value = ''
  quizSubmitting.value = true
  try {
    await apiPost('/v1/bff/teacher/live/quiz', { title: data.value.quiz.title, answer: picked.value }, newIdempotencyKey('live-quiz'))
    const at = new Date().toISOString()
    writeLocal(QUIZ_KEY, { submitted: true, answer: picked.value, title: data.value.quiz.title, at: at })
    quizAt.value = at
    quizSubmitted.value = true
    ui.toast('随堂答题已发起并记录在本机')
  } catch (e) {
    fail(e)
  } finally {
    quizSubmitting.value = false
  }
}

async function endLive() {
  if (ended.value || ending.value) return
  const ok = await ui.confirm('确定结束本场直播？结束后互动将被关闭，状态会记录在本机。', '结束直播')
  if (!ok) return
  ending.value = true
  try {
    await apiPost('/v1/bff/teacher/live/end', { title: data.value.title }, newIdempotencyKey('live-end'))
    const at = new Date().toISOString()
    writeLocal(END_KEY, { ended: true, title: data.value.title, at: at })
    ended.value = true
    endedAt.value = at
    stopShare(false)
    typing.value = null
    ui.toast('直播已结束，记录已保存在本机')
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
  window.addEventListener('resize', resizeBoard)
  nextTick(function () { resizeBoard() })
})

onUnmounted(function () {
  if (timer) window.clearInterval(timer)
  if (replyTimer) window.clearTimeout(replyTimer)
  window.removeEventListener('resize', resizeBoard)
  stopShare(false)
})
</script>

<template>
  <div>
    <PageHeader title="直播教学" subtitle="七年级2班 · 一次函数专题">
      <template #icon><Icon name="sprout" :size="20" class="text-primary" /></template>
      <template #actions>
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
            <span v-if="ended && endedAt" class="hint num">{{ formatAt(endedAt) }} 结束</span>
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
              :accept="UPLOAD_ACCEPT.ppt"
              hidden
              aria-label="选择 PPT 课件"
              @change="onPptChange"
            />
            <div class="grow" style="padding-left: 12px; min-width: 0">
              <div class="board-stage">
                <CoverArt subject="math" ratio="16x9" label="一次函数专题 · 图形与公式板书" />
                <canvas
                  ref="boardCanvas"
                  class="board-canvas"
                  :class="{ 'is-locked': sharing || ended }"
                  aria-label="白板画布"
                  @pointerdown="boardDown"
                  @pointermove="boardMove"
                  @pointerup="boardUp"
                  @pointercancel="boardUp"
                />
                <video v-if="sharing" ref="shareVideo" class="share-video" autoplay muted playsinline aria-label="屏幕共享预览" />
                <div v-if="sharing" class="board-badge"><span class="tag tag-info">屏幕共享中</span></div>
                <button class="btn btn-sm board-clear" type="button" :disabled="ended || sharing" @click="clearBoard">清除板书</button>
              </div>
              <p class="hint" style="margin-top: 6px">画笔 / 荧光笔 / 橡皮可直接在板书上书写，内容仅保存在本页。</p>
                <div v-if="uploaded.length" class="uploaded-list" aria-label="本机课件记录">
                  <div class="row row-start row-wrap" style="gap: 8px; align-items: center">
                    <span class="tag tag-info">本机课件记录 {{ uploaded.length }}</span>
                    <span class="hint">{{ UPLOAD_HINT.ppt }}</span>
                  </div>
                  <div v-for="u in uploaded" :key="u.name + u.at" class="uploaded-item">
                    <span class="uploaded-ico"><Icon name="file-text" :size="16" /></span>
                    <span class="grow uploaded-main">
                      <b class="uploaded-name">{{ u.name }}</b>
                      <small class="hint num">{{ formatSize(u.size) }} · {{ formatAt(u.at) }}</small>
                    </span>
                  </div>
                </div>
            </div>
          </div>

          <div class="card-foot" style="justify-content: center; flex-wrap: wrap">
            <template v-for="c in data.controls" :key="c.key">
              <button
                class="btn"
                :class="{ 'btn-primary': c.primary || (c.key === 'share' && sharing) }"
                type="button"
                :disabled="ended"
                :aria-pressed="c.key === 'share' ? sharing : undefined"
                @click="onControl(c)"
              >
                <Icon :name="c.icon" :size="16" />{{ c.key === 'share' && sharing ? '停止共享' : c.label }}
              </button>
            </template>
          </div>
          <div v-if="schedules.length || calls.length" class="schedule-note">
            <template v-if="schedules.length">
              <b class="text-sm">课程安排</b>
              <div v-for="p in schedules.slice(0, 3)" :key="p.id" class="hint num">{{ p.date }} {{ p.time }} · {{ p.topic }}</div>
            </template>
            <template v-if="calls.length">
              <b class="text-sm" style="margin-top: 4px">最近点名</b>
              <div v-for="c in calls.slice(0, 5)" :key="c.id" class="hint">{{ c.name }} · {{ formatAt(c.at) }}</div>
            </template>
          </div>
        </div>

        <aside class="card">
          <Tabs v-model="tab" :tabs="tabs" card />
          <div class="card-body" style="padding: 8px 16px 16px">
            <div v-if="tab === 'chat'">
              <div ref="logRef" class="live-log" tabindex="0" role="log" aria-label="直播互动讨论记录">
                <div v-for="m in chat" :key="m.id" class="live-msg" :class="{ 'is-me': m.mine }">
                  <span class="avatar avatar-sm" :class="{ 'avatar-dark': m.mine }">{{ m.avatar }}</span>
                  <div class="grow">
                    <b class="text-sm">{{ m.name }}</b>
                    <div class="bubble">{{ m.text }}</div>
                  </div>
                  <span v-if="m.sim" class="tag tag-outline" style="flex-shrink: 0">本地模拟</span>
                  <span v-else-if="m.tag" class="tag" :class="'tag-' + (m.tag.tone || 'outline')" style="flex-shrink: 0">{{ m.tag.text }}</span>
                </div>
                <div v-if="typing" class="live-msg">
                  <span class="avatar avatar-sm">{{ typing.avatar }}</span>
                  <div class="grow">
                    <b class="text-sm">{{ typing.name }}</b>
                    <div class="bubble"><span class="typing"><i /><i /><i /></span></div>
                  </div>
                </div>
              </div>
              <p class="hint" style="margin: 8px 0 0">同学回复为本地模拟内容。</p>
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
              :aria-pressed="picked === o.key"
              :disabled="quizSubmitted"
              @click="picked = o.key; quizError = ''"
            >{{ o.key }} · {{ o.text }}</button>
          </div>
          <p v-if="quizError" class="field-error" role="alert">{{ quizError }}</p>
          <p v-if="quizSubmitted" class="hint">已提交答案 {{ picked }}<template v-if="quizAt"> · {{ formatAt(quizAt) }} 记录于本机</template>。</p>
        </div>
        <template #foot>
          <button class="btn" type="button" :disabled="quizSubmitting" @click="quizOpen = false">关闭</button>
          <button class="btn btn-primary" type="button" :disabled="quizSubmitted || quizSubmitting" @click="submitQuiz">
            {{ quizSubmitted ? '已提交' : quizSubmitting ? '提交中…' : '提交答案' }}
          </button>
        </template>
      </Modal>

      <Modal :open="planOpen" title="课程安排" @close="planOpen = false">
        <div class="field">
          <label for="live-plan-date">日期</label>
          <div class="field-stack">
            <input
              id="live-plan-date"
              v-model="planForm.date"
              class="input"
              type="date"
              :class="{ 'is-error': planErrors.date }"
              :aria-invalid="planErrors.date ? 'true' : undefined"
              :aria-describedby="planErrors.date ? 'live-plan-date-err' : undefined"
              @input="clearPlanError('date')"
            />
            <p v-if="planErrors.date" id="live-plan-date-err" class="field-error" role="alert">{{ planErrors.date }}</p>
          </div>
        </div>
        <div class="field">
          <label for="live-plan-time">时间</label>
          <div class="field-stack">
            <input
              id="live-plan-time"
              v-model="planForm.time"
              class="input"
              type="time"
              :class="{ 'is-error': planErrors.time }"
              :aria-invalid="planErrors.time ? 'true' : undefined"
              :aria-describedby="planErrors.time ? 'live-plan-time-err' : undefined"
              @input="clearPlanError('time')"
            />
            <p v-if="planErrors.time" id="live-plan-time-err" class="field-error" role="alert">{{ planErrors.time }}</p>
          </div>
        </div>
        <div class="field">
          <label for="live-plan-topic">课程主题</label>
          <div class="field-stack">
            <input
              id="live-plan-topic"
              v-model="planForm.topic"
              class="input"
              type="text"
              maxlength="60"
              placeholder="如：一次函数图像与性质复习"
              :class="{ 'is-error': planErrors.topic }"
              :aria-invalid="planErrors.topic ? 'true' : undefined"
              :aria-describedby="planErrors.topic ? 'live-plan-topic-err' : undefined"
              @input="clearPlanError('topic')"
            />
            <p v-if="planErrors.topic" id="live-plan-topic-err" class="field-error" role="alert">{{ planErrors.topic }}</p>
          </div>
        </div>
        <div v-if="schedules.length" class="plan-list">
          <div class="section-label">已安排的课程</div>
          <div v-for="p in schedules" :key="p.id" class="plan-item">
            <b class="num">{{ p.date }} {{ p.time }}</b>
            <span class="hint grow">{{ p.topic }}</span>
          </div>
        </div>
        <p class="hint">保存后会记录在本机，刷新页面后仍可查看。</p>
        <template #foot>
          <button class="btn" type="button" :disabled="planSaving" @click="planOpen = false">取消</button>
          <button class="btn btn-primary" type="button" :disabled="planSaving" :aria-busy="planSaving" @click="submitPlan">
            {{ planSaving ? '保存中…' : '保存排课' }}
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
.uploaded-list { margin-top: 8px; display: flex; flex-direction: column; gap: 6px; }
.uploaded-item { display: flex; align-items: center; gap: 8px; min-width: 0; padding: 6px 8px; border: 1px solid var(--color-line); border-radius: 8px; background: var(--color-surface-2); }
.uploaded-ico { width: 28px; height: 28px; flex-shrink: 0; display: grid; place-items: center; border-radius: 6px; background: var(--color-primary-50); color: var(--color-primary); }
.uploaded-main { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.uploaded-name { font-size: 13px; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.schedule-note { padding: 0 16px 16px; display: flex; flex-direction: column; gap: 4px; }
.plan-list { margin-top: 16px; display: flex; flex-direction: column; gap: 8px; }
.plan-item { display: flex; align-items: center; gap: 12px; padding: 8px 12px; border: 1px solid var(--color-line); border-radius: 8px; background: var(--color-surface-2); flex-wrap: wrap; }
.board-stage { position: relative; border-radius: 8px; overflow: hidden; }
.board-canvas { position: absolute; inset: 0; width: 100%; height: 100%; touch-action: none; cursor: crosshair; }
.board-canvas.is-locked { pointer-events: none; cursor: default; }
.share-video { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; background: #0b1224; }
.board-badge { position: absolute; left: 8px; top: 8px; z-index: 2; }
.board-clear { position: absolute; right: 8px; top: 8px; z-index: 2; background: rgba(255, 255, 255, .92); }
</style>
