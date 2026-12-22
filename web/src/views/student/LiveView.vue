<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useAsync } from '@/composables/useAsync'
import { useUi } from '@/stores/ui'
import { useFullscreen } from './composables/useFullscreen'
import AlertBar from '@/components/common/AlertBar.vue'
import Icon from '@/components/common/Icon.vue'
import CoverArt from '@/components/art/CoverArt.vue'
import { readLocal, writeLocal } from '@/utils/localStore'

const router = useRouter()
const ui = useUi()
const { data, loading, error, reload } = useAsync<any>('/v1/bff/student/live')
const teacherName = computed(function () { return (data.value && data.value.teacherName) || '授课老师' })
const teacherAvatar = computed(function () { return (data.value && data.value.teacherAvatar) || teacherName.value.slice(0, 1) })

const mic = ref(false)
const cam = ref(false)
const hand = ref(false)
const picked = ref('')
const submitted = ref(false)
const input = ref('')
const logRef = ref<HTMLElement | null>(null)
const playerRef = ref<HTMLElement | null>(null)
const { active: fullscreenActive, pseudo: fullscreenPseudo, toggle: toggleFullscreen } = useFullscreen(playerRef)
const elapsed = ref(754)
const mediaSupported = typeof navigator !== 'undefined' && !!(navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === 'function')
const camVideo = ref<HTMLVideoElement | null>(null)
let micStream: MediaStream | null = null
let camStream: MediaStream | null = null
async function toggleMic() {
  if (mic.value) { stopMic(); return }
  if (!mediaSupported) return
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    micStream = stream
    mic.value = true
    const track = stream.getAudioTracks()[0]
    if (track) track.addEventListener('ended', function () { stopMic(false) })
    ui.toast('麦克风已开启')
  } catch (err) {
    ui.toast('无法开启麦克风，请检查浏览器权限与设备。', 'warn')
  }
}
function stopMic(notify = true) {
  const had = mic.value
  if (micStream) {
    micStream.getTracks().forEach(function (t) { try { t.stop() } catch (err) { /* 忽略 */ } })
    micStream = null
  }
  mic.value = false
  if (notify && had) ui.toast('麦克风已关闭')
}
async function toggleCam() {
  if (cam.value) { stopCam(); return }
  if (!mediaSupported) return
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: true })
    camStream = stream
    cam.value = true
    const track = stream.getVideoTracks()[0]
    if (track) track.addEventListener('ended', function () { stopCam(false) })
    await nextTick()
    if (camVideo.value) {
      camVideo.value.srcObject = stream
      try { await camVideo.value.play() } catch (err) { /* 忽略自动播放限制 */ }
    }
    ui.toast('摄像头已开启')
  } catch (err) {
    ui.toast('无法开启摄像头，请检查浏览器权限与设备。', 'warn')
  }
}
function stopCam(notify = true) {
  const had = cam.value
  if (camStream) {
    camStream.getTracks().forEach(function (t) { try { t.stop() } catch (err) { /* 忽略 */ } })
    camStream = null
  }
  if (camVideo.value) { try { camVideo.value.srcObject = null } catch (err) { /* 忽略 */ } }
  cam.value = false
  if (notify && had) ui.toast('摄像头已关闭')
}
function stopAllMedia() { stopMic(false); stopCam(false) }

/* ---------- 白板笔：canvas 覆盖层，指针 / 触摸绘制，可清除与关闭 ---------- */
const whiteboardOn = ref(false)
const wbCanvas = ref<HTMLCanvasElement | null>(null)
let wbCtx: CanvasRenderingContext2D | null = null
let wbDrawing = false
let wbLast: { x: number; y: number } | null = null

function resizeWhiteboard() {
  const c = wbCanvas.value
  if (!c) return
  const rect = c.getBoundingClientRect()
  const dpr = Math.min(2, (typeof window !== 'undefined' && window.devicePixelRatio) || 1)
  const w = Math.max(1, Math.round(rect.width * dpr))
  const h = Math.max(1, Math.round(rect.height * dpr))
  if (c.width !== w || c.height !== h) { c.width = w; c.height = h }
  wbCtx = c.getContext('2d')
  if (wbCtx) {
    wbCtx.lineCap = 'round'
    wbCtx.lineJoin = 'round'
    wbCtx.lineWidth = Math.max(3, Math.round(4 * dpr))
    wbCtx.strokeStyle = '#FACC15'
  }
}
function openWhiteboard() {
  whiteboardOn.value = true
  nextTick(function () { resizeWhiteboard() })
}
function closeWhiteboard() {
  whiteboardOn.value = false
  wbDrawing = false
  wbLast = null
}
function toggleWhiteboard() {
  if (whiteboardOn.value) closeWhiteboard()
  else openWhiteboard()
}
function clearWhiteboard() {
  const c = wbCanvas.value
  if (c && wbCtx) wbCtx.clearRect(0, 0, c.width, c.height)
}
function wbPoint(e: PointerEvent): { x: number; y: number } {
  const c = wbCanvas.value as HTMLCanvasElement
  const rect = c.getBoundingClientRect()
  return { x: (e.clientX - rect.left) * (c.width / Math.max(1, rect.width)), y: (e.clientY - rect.top) * (c.height / Math.max(1, rect.height)) }
}
function wbDown(e: PointerEvent) {
  if (!wbCtx || !wbCanvas.value) return
  if (e.pointerType === 'mouse' && e.button !== 0) return
  wbDrawing = true
  wbLast = wbPoint(e)
  try { wbCanvas.value.setPointerCapture(e.pointerId) } catch (err) { /* 忽略 */ }
  // 点一下也留下圆点
  wbCtx.beginPath(); wbCtx.arc(wbLast.x, wbLast.y, wbCtx.lineWidth / 2, 0, Math.PI * 2); wbCtx.fillStyle = '#FACC15'; wbCtx.fill()
  e.preventDefault()
}
function wbMove(e: PointerEvent) {
  if (!wbDrawing || !wbCtx || !wbLast) return
  const p = wbPoint(e)
  wbCtx.beginPath(); wbCtx.moveTo(wbLast.x, wbLast.y); wbCtx.lineTo(p.x, p.y); wbCtx.stroke()
  wbLast = p
  e.preventDefault()
}
function wbUp(e: PointerEvent) {
  wbDrawing = false
  wbLast = null
  try { (e.currentTarget as HTMLCanvasElement).releasePointerCapture(e.pointerId) } catch (err) { /* 忽略 */ }
}

/* ---------- 小窗 / 迷你模式：缩小播放器并停靠，可随时还原 ---------- */
const miniMode = ref(false)
function toggleMini() {
  miniMode.value = !miniMode.value
  ui.toast(miniMode.value ? '已切换到小窗模式，可继续边看边聊' : '已还原为并排布局')
}

/* ---------- 随堂答题：本机记录（刷新保留） ---------- */
const QUIZ_KEY = 'student.live.quiz'
function quizKey(): string { return data.value && data.value.question ? 'q' + data.value.question.index + ':' + data.value.question.text : 'live-quiz' }
function restoreQuiz() {
  const saved = readLocal<any>(QUIZ_KEY, null)
  if (!saved || !data.value || !data.value.question) return
  if (saved.key === quizKey() && typeof saved.picked === 'string' && (data.value.question.options || []).indexOf(saved.picked) >= 0) {
    picked.value = saved.picked
    submitted.value = true
  }
}
watch(data, restoreQuiz, { immediate: true })
function pickAnswer(o: string) { if (!submitted.value) picked.value = o }

let timer: number | undefined

const clock = computed(function () {
  const m = Math.floor(elapsed.value / 60)
  const s = elapsed.value % 60
  return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s
})

function toggleHand() {
  hand.value = !hand.value
  ui.toast(hand.value ? '已举手，等待老师允许连麦' : '已取消举手')
}
function submitAnswer() {
  if (!picked.value) { ui.toast('先选一个答案吧', 'warn'); return }
  submitted.value = true
  writeLocal(QUIZ_KEY, { key: quizKey(), picked: picked.value, at: Date.now() })
  ui.toast('答案已记录到本机，等待老师公布结果')
}
function leave() {
  ui.confirm('确定退出课堂？退出后需要重新进入直播。', '退出课堂').then(function (ok) {
    if (ok) {
      stopAllMedia()
      router.push('/student/home')
    }
  })
}

/* ---------- 实时互动聊天室：本地模拟回复（界面标注 AI 模拟） ---------- */
interface LiveMsg { id: number; who: 'me' | 'other'; avatar: string; text: string }
const liveMessages = ref<LiveMsg[]>([])
const chatTyping = ref(false)
let chatSeq = 0
let replyIdx = 0
let replyTimer: number | undefined

function scrollLog() {
  nextTick(function () {
    const el = logRef.value
    if (el) el.scrollTop = el.scrollHeight
  })
}
function send() {
  const t = input.value.trim()
  if (!t) { ui.toast('请先输入内容', 'warn'); return }
  liveMessages.value.push({ id: ++chatSeq, who: 'me', avatar: '我', text: t })
  input.value = ''
  emojiOpen.value = false
  scrollLog()
  if (replyTimer !== undefined) window.clearTimeout(replyTimer)
  chatTyping.value = true
  replyTimer = window.setTimeout(function () {
    const replies = (data.value && data.value.replies) || []
    const pick = replies.length ? replies[replyIdx % replies.length] : '收到，我们继续看下一题。'
    replyIdx++
    liveMessages.value.push({ id: ++chatSeq, who: 'other', avatar: '薯', text: pick })
    chatTyping.value = false
    replyTimer = undefined
    scrollLog()
  }, 900)
}

/* ---------- 表情面板（5.4 直接实现）：可键盘选择，插入输入框；Esc 关闭并归还焦点 ---------- */
const EMOJIS = ['😀', '😂', '😊', '😅', '🤔', '👍', '👏', '🎉', '❤️', '🙏', '😢', '😮', '💪', '🔥', '✨', '📚']
const emojiOpen = ref(false)
const emojiPanel = ref<HTMLElement | null>(null)
const emojiBtn = ref<HTMLButtonElement | null>(null)
const chatInputEl = ref<HTMLInputElement | null>(null)
function openEmoji() {
  emojiOpen.value = true
  nextTick(function () {
    const first = emojiPanel.value ? emojiPanel.value.querySelector<HTMLElement>('button') : null
    if (first) first.focus()
  })
}
function closeEmoji(restoreFocus: boolean) {
  if (!emojiOpen.value) return
  emojiOpen.value = false
  if (restoreFocus) {
    nextTick(function () {
      if (emojiBtn.value) emojiBtn.value.focus()
    })
  }
}
function toggleEmoji(force?: boolean) {
  const next = typeof force === 'boolean' ? force : !emojiOpen.value
  if (next) openEmoji()
  else closeEmoji(false)
}
function insertEmoji(e: string) {
  input.value = (input.value || '') + e
  emojiOpen.value = false
  nextTick(function () {
    if (chatInputEl.value) chatInputEl.value.focus()
  })
}

onMounted(function () {
  timer = window.setInterval(function () { elapsed.value += 1 }, 1000)
})
onUnmounted(function () {
  if (timer) window.clearInterval(timer)
  if (replyTimer !== undefined) window.clearTimeout(replyTimer)
  stopAllMedia()
})

defineOptions({ name: 'student-live-LiveView' })
</script>

<template>
  <div>
    <h1 style="font-size: calc(20px * var(--font-scale, 1)); font-weight: 600; margin: 0 0 12px">直播课堂</h1>
    <div v-if="loading" class="card"><div class="card-body"><div class="skeleton" style="height: 420px" /></div></div>

    <AlertBar v-else-if="error" tone="bad" title="直播没能加载出来">
      {{ error }}
      <template #ops><button class="btn btn-sm" type="button" @click="reload">重新加载</button></template>
    </AlertBar>

    <AlertBar v-else-if="data && data.empty" tone="info" title="直播课堂尚未接入">
      当前没有真实直播服务或直播课堂，未接入推流、连麦、实时聊天与答题；不会显示为正在直播。
    </AlertBar>

    <template v-else-if="data">
      <div class="live-bar">
        <span class="live-dot">正在直播</span>
        <b style="font-size: calc(14px * var(--font-scale, 1))">{{ data.title }}</b>
        <span class="tag tag-ok num"><Icon name="users" :size="12" />{{ data.online }} 人在线</span>
        <span class="hint num">已开播 {{ clock }}</span>
        <button class="btn btn-sm" type="button" :aria-pressed="hand" @click="toggleHand">
          <Icon name="hand" :size="14" />{{ hand ? '等待中…' : '举手连麦' }}
        </button>
        <button class="btn btn-danger btn-sm" style="margin-left: auto" type="button" @click="leave">退出课堂</button>
      </div>

      <section class="layout-main-side" :class="{ 'is-live-mini': miniMode }" style="margin-top: 16px">
        <div ref="playerRef" class="player" :class="{ 'is-pseudo-fullscreen': fullscreenPseudo, 'is-mini': miniMode }">
          <div class="title-bar">
            <span class="avatar avatar-sm avatar-accent">{{ teacherAvatar }}</span>
            <span>{{ teacherName }}</span>
          </div>
          <span class="live-tag live-dot">Live</span>
          <div class="screen">
            <div class="player-art">
              <div class="live-center">
                <span class="avatar avatar-lg avatar-accent">{{ teacherAvatar }}</span>
                <b style="font-size: calc(14px * var(--font-scale, 1)); margin-top: 16px">{{ teacherName }} · {{ data.title }}</b>
                <div class="wave" aria-hidden="true">
                  <i /><i /><i /><i /><i /><i /><i />
                </div>
                <span class="hint" style="color: rgba(255, 255, 255, .6)">直播画面加载中</span>
              </div>
            </div>
          </div>
          <div v-if="whiteboardOn" class="wb-layer">
            <canvas
              ref="wbCanvas"
              class="wb-canvas"
              aria-label="白板画布，按住拖动书写"
              @pointerdown="wbDown"
              @pointermove="wbMove"
              @pointerup="wbUp"
              @pointercancel="wbUp"
              @pointerleave="wbDrawing = false"
            />
            <div class="wb-tools">
              <span class="wb-tip">白板笔开启 · 拖动书写</span>
              <button class="btn btn-sm" type="button" @click="clearWhiteboard">清除</button>
              <button class="btn btn-sm" type="button" @click="closeWhiteboard">关闭白板</button>
            </div>
          </div>
          <video v-if="cam" ref="camVideo" class="local-cam" autoplay muted playsinline aria-label="本地摄像头预览" />
          <div class="controls">
            <div v-if="mediaSupported" class="ctrl-item">
              <button class="btn-ico" type="button" :aria-label="mic ? '关闭麦克风' : '打开麦克风'" :aria-pressed="mic" @click="toggleMic">
                <Icon name="mic" :size="18" :style="{ opacity: mic ? 1 : 0.5 }" />
              </button>
              <small>{{ mic ? '关闭麦克风' : '麦克风' }}</small>
            </div>
            <div v-if="mediaSupported" class="ctrl-item">
              <button class="btn-ico" type="button" :aria-label="cam ? '关闭摄像头' : '打开摄像头'" :aria-pressed="cam" @click="toggleCam">
                <Icon name="video" :size="18" :style="{ opacity: cam ? 1 : 0.5 }" />
              </button>
              <small>{{ cam ? '关闭摄像头' : '摄像头' }}</small>
            </div>
            <div class="ctrl-item">
              <button class="btn-ico" type="button" aria-label="举手" :aria-pressed="hand" @click="toggleHand">
                <Icon name="hand" :size="18" :style="{ opacity: hand ? 1 : 0.5 }" />
              </button>
              <small>举手</small>
            </div>
            <div class="ctrl-item">
              <button class="btn-ico" type="button" aria-label="白板笔" :aria-pressed="whiteboardOn" title="在白板上书写、标记重点" @click="toggleWhiteboard">
                <Icon name="pen" :size="18" :style="{ opacity: whiteboardOn ? 1 : 0.7 }" />
              </button>
              <small>白板笔</small>
            </div>
            <div class="ctrl-item">
              <button class="btn-ico" type="button" aria-label="互动表情" :aria-expanded="emojiOpen" aria-controls="live-emoji-panel" @click="toggleEmoji(true)">
                <Icon name="smile" :size="18" />
              </button>
              <small>互动</small>
            </div>
            <span style="flex: 1" />
            <div class="ctrl-item">
              <button class="btn-ico" type="button" :aria-label="miniMode ? '退出小窗模式' : '小窗模式'" :aria-pressed="miniMode" title="缩小播放器，边看边聊" @click="toggleMini">
                <Icon name="pip" :size="18" :style="{ opacity: miniMode ? 1 : 0.7 }" />
              </button>
              <small>{{ miniMode ? '还原' : '小窗' }}</small>
            </div>
            <div class="ctrl-item">
              <button
                class="btn-ico"
                type="button"
                :aria-label="fullscreenActive ? '退出全屏' : '全屏'"
                :aria-pressed="fullscreenActive"
                @click="toggleFullscreen"
              >
                <Icon :name="fullscreenActive ? 'minimize' : 'maximize'" :size="18" />
              </button>
              <small>全屏</small>
            </div>
          </div>
        </div>

        <div class="stack">
          <div class="card">
            <div class="card-head">
              <Icon name="users" :size="18" style="color: var(--color-primary)" />
              <h3>在线师生（{{ data.online }}）</h3>
            </div>
            <div class="card-body">
              <div class="avatar-group">
                <span v-for="(a, i) in data.attendees" :key="i" class="avatar" :class="{ 'avatar-accent': a.role === '老师' }">{{ a.name }}</span>
                <span class="more-count num">+{{ data.moreCount }}</span>
              </div>
              <p class="hint num" style="margin-top: 8px">{{ teacherName }}与 {{ data.online - 1 }} 位同学正在上课。</p>
            </div>
          </div>

          <div class="card">
            <div class="card-head">
              <Icon name="message" :size="18" style="color: var(--color-primary)" />
              <h3>实时互动聊天室</h3>
              <span class="tag tag-outline" style="margin-left: auto" title="回复为模拟内容，未接入真实服务">AI 模拟</span>
            </div>
            <div style="display: flex; flex-direction: column">
              <div
                ref="logRef"
                class="chat-log"
                tabindex="0"
                role="log"
                aria-label="直播互动聊天记录，可用方向键滚动"
                style="min-height: 160px; max-height: 220px"
              >
                <div v-for="(m, i) in data.chat" :key="i" class="msg">
                  <span class="avatar avatar-sm">{{ m.avatar }}</span>
                  <div v-if="m.image" style="width: 72px"><CoverArt subject="art" ratio="square" /></div>
                  <div v-else class="bubble">{{ m.text }}</div>
                </div>
                <div v-for="m in liveMessages" :key="m.id" class="msg" :class="{ 'msg-me': m.who === 'me' }">
                  <span class="avatar avatar-sm">{{ m.avatar }}</span>
                  <div class="bubble">{{ m.text }}</div>
                </div>
                <div v-if="chatTyping" class="msg">
                  <span class="avatar avatar-sm">薯</span>
                  <div class="bubble"><span class="typing"><i /><i /><i /></span></div>
                </div>
              </div>
              <div
                v-if="emojiOpen"
                id="live-emoji-panel"
                ref="emojiPanel"
                class="emoji-panel"
                role="group"
                aria-label="表情面板，选择后插入聊天输入框，按 Esc 关闭"
                @keydown.esc.stop.prevent="closeEmoji(true)"
              >
                <button
                  v-for="e in EMOJIS"
                  :key="e"
                  class="emoji-btn"
                  type="button"
                  :aria-label="'插入表情 ' + e"
                  @click="insertEmoji(e)"
                >{{ e }}</button>
              </div>
              <form class="chat-input" @submit.prevent="send">
                <input
                  id="live-chat-input"
                  ref="chatInputEl"
                  v-model="input"
                  class="input"
                  type="text"
                  placeholder="跟老师和同学们互动吧…"
                  aria-label="聊天输入"
                  autocomplete="off"
                />
                <button
                  ref="emojiBtn"
                  class="btn-ico"
                  type="button"
                  aria-label="表情面板"
                  :aria-expanded="emojiOpen"
                  aria-controls="live-emoji-panel"
                  @click="toggleEmoji()"
                >
                  <Icon name="smile" :size="18" />
                </button>
                <button class="btn btn-primary btn-sm" type="submit">发送</button>
              </form>
            </div>
          </div>

          <div class="card">
            <div class="card-head">
              <Icon name="clipboard" :size="18" style="color: var(--color-primary)" />
              <h3>随堂答题卡</h3>
              <span class="tag tag-warn num" style="margin-left: auto">第 {{ data.question.index }} 题 · {{ submitted ? '已提交' : '正在作答' }}</span>
            </div>
            <div class="card-body">
              <div class="stack" style="gap: 16px">
                <div style="font-size: calc(14px * var(--font-scale, 1)); font-weight: 600">{{ data.question.text }}</div>
                <div class="answer-opts">
                  <button
                    v-for="o in data.question.options"
                    :key="o"
                    class="answer-opt num"
                    type="button"
                    :class="{ 'is-active': picked === o }"
                    :aria-pressed="picked === o"
                    :disabled="submitted"
                    @click="pickAnswer(o)"
                  >{{ o }}</button>
                </div>
                <button class="btn btn-primary" type="button" :disabled="submitted" @click="submitAnswer">
                  {{ submitted ? '已提交' : '提交答案' }}
                </button>
                <p class="hint">答案保存在本机，刷新页面后仍会保留。</p>
              </div>
            </div>
          </div>
        </div>
      </section>
    </template>
  </div>
</template>

<style scoped>
.ctrl-item { display: flex; flex-direction: column; align-items: center; gap: 2px; }
.local-cam {
  position: absolute; right: 12px; bottom: 72px; z-index: 8;
  width: 112px; aspect-ratio: 4 / 3; object-fit: cover;
  border-radius: 8px; border: 1px solid rgba(255, 255, 255, .4); background: #0b1224;
}
.ctrl-item small { white-space: nowrap; }
.chat-log:focus-visible { outline: 2px solid var(--color-primary); outline-offset: -2px; }
/* 直播画面占位与波形：只保留轻量状态反馈；禁用无限缩放，减少动效时全停 */
.player-art {
  width: 100%; height: 100%; position: relative;
  display: grid; place-items: center;
  background: radial-gradient(circle at 50% 42%, var(--color-primary-700) 0%, var(--color-primary-900) 72%);
}
.live-center { display: flex; flex-direction: column; align-items: center; }
.wave { display: flex; align-items: flex-end; gap: 4px; height: 28px; margin: 16px 0 12px; }
.wave i { width: 4px; border-radius: 2px; background: var(--color-accent-200); opacity: .85; }
.wave i:nth-child(1) { height: 10px; }
.wave i:nth-child(2) { height: 18px; }
.wave i:nth-child(3) { height: 26px; }
.wave i:nth-child(4) { height: 14px; }
.wave i:nth-child(5) { height: 22px; }
.wave i:nth-child(6) { height: 12px; }
.wave i:nth-child(7) { height: 20px; }
/* 表情面板：键盘可选，按钮 ≥44px 热区 */
.emoji-panel {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(44px, 1fr));
  gap: 4px;
  padding: 8px 12px;
  border-top: 1px solid var(--color-line);
  background: var(--color-surface-2);
  max-height: 168px;
  overflow-y: auto;
}
.emoji-btn {
  width: 44px; height: 44px;
  display: grid; place-items: center;
  border: 1px solid transparent; border-radius: 8px;
  background: transparent; font-size: 20px; line-height: 1; cursor: pointer;
}
.emoji-btn:hover { background: var(--color-surface-3); }
.emoji-btn:focus-visible { outline: 2px solid var(--color-primary); outline-offset: -2px; }
/* 全屏：真实 Fullscreen API 与降级伪全屏共用铺满样式 */
.player:fullscreen {
  width: 100vw; height: 100vh; border-radius: 0;
  display: flex; flex-direction: column;
  background: var(--color-primary-900);
}
.player:fullscreen .screen { flex: 1; min-height: 0; aspect-ratio: auto; }
.player:fullscreen .controls { flex-wrap: wrap; row-gap: 8px; }
.player.is-pseudo-fullscreen {
  position: fixed; inset: 0; z-index: 80;
  width: 100vw; height: 100vh; border-radius: 0;
  display: flex; flex-direction: column;
  background: var(--color-primary-900);
}
.player.is-pseudo-fullscreen .screen { flex: 1; min-height: 0; aspect-ratio: auto; }
.player.is-pseudo-fullscreen .controls { flex-wrap: wrap; row-gap: 8px; }
.player .controls { flex-wrap: wrap; row-gap: 8px; }
/* 白板覆盖层 */
.wb-layer { position: absolute; inset: 0; z-index: 6; }
.wb-canvas { position: absolute; inset: 0; width: 100%; height: 100%; touch-action: none; cursor: crosshair; background: rgba(8, 15, 35, .18); }
.wb-tools { position: absolute; top: 8px; right: 8px; display: flex; align-items: center; flex-wrap: wrap; gap: 8px; z-index: 7; }
.wb-tip { padding: 4px 8px; border-radius: 999px; background: rgba(8, 15, 35, .72); color: #fff; font-size: 12px; }
/* 小窗模式：播放器缩小并停靠，聊天与答题仍可使用 */
.layout-main-side.is-live-mini { display: flex; flex-direction: column; }
.layout-main-side.is-live-mini .player { order: 2; position: sticky; bottom: 12px; z-index: 20; width: min(340px, 100%); margin-left: auto; border-radius: 16px; overflow: hidden; box-shadow: 0 18px 40px -20px rgba(8, 15, 35, .55); }
.layout-main-side.is-live-mini .player .screen { aspect-ratio: 16 / 9; }
.layout-main-side.is-live-mini .player .controls { padding: 8px; }
.layout-main-side.is-live-mini > .stack { order: 1; }
@media (max-width: 768px) {
  .layout-main-side.is-live-mini .player { width: 100%; }
  .wb-tools { gap: 4px; }
  .wb-tip { display: none; }
}
</style>
