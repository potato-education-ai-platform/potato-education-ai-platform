<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useAsync } from '@/composables/useAsync'
import { useUi } from '@/stores/ui'
import { apiPost, newIdempotencyKey, ApiException } from '@/api/client'
import { useFullscreen } from './composables/useFullscreen'
import Tabs from '@/components/common/Tabs.vue'
import AlertBar from '@/components/common/AlertBar.vue'
import { downloadCourseware } from '@/utils/exportDocs'
import Icon from '@/components/common/Icon.vue'
import MascotArt from '@/components/art/MascotArt.vue'

const ui = useUi()
const { data, loading, error, reload } = useAsync<any>('/v1/bff/student/classroom')

const tab = ref('ai')
const tabs = [
  { key: 'ai', label: 'AI 课堂总结', icon: 'sparkles' },
  { key: 'notes', label: '课堂笔记', icon: 'edit' },
  { key: 'files', label: '课件下载', icon: 'download' }
]

/* ---------- 播放器：不得自动全屏、不得默认开声；全屏优先 Fullscreen API，失败降级 CSS 伪全屏 ---------- */
const playing = ref(false)
const progress = ref(18)
const playerRef = ref<HTMLElement | null>(null)
const { active: fullscreenActive, pseudo: fullscreenPseudo, toggle: toggleFullscreen } = useFullscreen(playerRef)
function downloadCoursewareFile(f: any) {
  const d = data.value
  if (!d) return
  const outline: { title: string; lines?: string[] }[] = []
  ;(d.chapters || []).forEach(function (c: any) { outline.push({ title: c.title, lines: c.sub ? [c.sub.replace(/^正在学习 · /, '学习进度：')] : [] }) })
  ;(d.summary || []).forEach(function (s: any) {
    const lines: string[] = []
    if (s.text) lines.push(s.text)
    ;(s.points || []).forEach(function (p: any) { if (p && p.text) lines.push(p.text) })
    outline.push({ title: (s.no ? s.no + '. ' : '') + (s.title || '课堂要点'), lines: lines })
  })
  const ok = downloadCourseware({ courseTitle: d.courseTitle, lessonNo: d.lessonNo, lessonTitle: d.lessonTitle, duration: d.duration, outline: outline, files: d.files, note: '本文件由课程页面根据当前学习内容在本机生成，可离线阅读与打印。' })
  if (ok) ui.toast('已生成并下载「' + String(f.name || '课件提纲').replace(/\.pdf$/i, '') + '」的 HTML 提纲')
  else ui.toast('下载没有完成，请稍后再试。', 'bad')
}
let timer: number | undefined

function togglePlay() {
  playing.value = !playing.value
  if (playing.value) {
    timer = window.setInterval(function () {
      progress.value = progress.value >= 100 ? 0 : progress.value + 0.4
    }, 1000)
  } else if (timer) {
    window.clearInterval(timer)
    timer = undefined
  }
}
function onSeekInput(e: Event) {
  const el = e.target as HTMLInputElement
  const n = Number(el.value)
  if (Number.isFinite(n)) progress.value = Math.max(0, Math.min(100, n))
}

const timeText = computed(function () {
  if (!data.value) return ''
  const total = 45 * 60
  const cur = Math.round((progress.value / 100) * total)
  const p = function (n: number) { return (n < 10 ? '0' : '') + n }
  return p(Math.floor(cur / 60)) + ':' + p(cur % 60) + ' / ' + data.value.duration
})

/* ---------- 课堂笔记：按课程 / 课次保存到 mockDb，输入停顿 800ms 自动保存 + 手动保存 ---------- */
type NoteStatus = 'idle' | 'dirty' | 'saving' | 'saved' | 'error'
const note = ref('')
const lastSaved = ref('')
const noteSavedAt = ref('')
const noteStatus = ref<NoteStatus>('idle')
const noteSaving = ref(false)
const noteHydrated = ref(false)
let autoTimer: number | undefined

function hhmm(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const p = function (n: number) { return (n < 10 ? '0' : '') + n }
  return p(d.getHours()) + ':' + p(d.getMinutes())
}
const noteStatusText = computed(function () {
  if (noteStatus.value === 'saving') return '保存中…'
  if (noteStatus.value === 'error') return '保存失败，请点击「保存笔记」重试'
  if (noteStatus.value === 'dirty') return '草稿有修改，稍后自动保存'
  if (noteStatus.value === 'saved') {
    const at = hhmm(noteSavedAt.value)
    return '草稿已保存' + (at ? ' ' + at : '') + '（保存在本机，刷新后恢复）'
  }
  return '输入内容后会自动保存草稿（保存在本机，刷新后恢复）'
})

function clearAutoTimer() {
  if (autoTimer !== undefined) {
    window.clearTimeout(autoTimer)
    autoTimer = undefined
  }
}
function scheduleAutoSave() {
  clearAutoTimer()
  autoTimer = window.setTimeout(function () {
    autoTimer = undefined
    void persistNote(true)
  }, 800)
}

async function persistNote(isAuto: boolean) {
  const d = data.value
  if (!d) return
  if (noteSaving.value) {
    if (isAuto) scheduleAutoSave()
    return
  }
  if (note.value === lastSaved.value) {
    noteStatus.value = lastSaved.value ? 'saved' : 'idle'
    return
  }
  // 同步置 saving：保存按钮立即禁用并显示「保存中…」
  noteSaving.value = true
  noteStatus.value = 'saving'
  const text = note.value
  const key = newIdempotencyKey('student-classroom-note')
  try {
    const res = await apiPost<any>('/v1/bff/student/classroom/notes', {
      courseId: d.courseId,
      lessonId: d.lessonId,
      courseTitle: d.courseTitle,
      lessonNo: d.lessonNo,
      text: text
    }, key)
    lastSaved.value = text
    noteSavedAt.value = res.data && res.data.updatedAt ? res.data.updatedAt : new Date().toISOString()
    if (note.value === text) {
      noteStatus.value = text ? 'saved' : 'idle'
      if (!isAuto) ui.toast('笔记已保存')
    } else {
      noteStatus.value = 'dirty'
      if (isAuto) scheduleAutoSave()
    }
  } catch (e) {
    noteStatus.value = 'error'
    if (!isAuto) ui.toast((e as ApiException).userMessage || '笔记没能保存，请稍后重试。', 'bad')
  } finally {
    noteSaving.value = false
  }
}
function saveNote() {
  if (noteSaving.value) return
  clearAutoTimer()
  void persistNote(false)
}

watch(data, function (d) {
  if (!d) return
  note.value = typeof d.note === 'string' ? d.note : ''
  lastSaved.value = note.value
  noteSavedAt.value = d.noteUpdatedAt || ''
  noteStatus.value = note.value ? 'saved' : 'idle'
  noteHydrated.value = true
}, { immediate: true })
watch(note, function (v) {
  if (!noteHydrated.value || !data.value) return
  if (v === lastSaved.value) {
    if (noteStatus.value !== 'saving') noteStatus.value = v ? 'saved' : 'idle'
    clearAutoTimer()
    return
  }
  noteStatus.value = 'dirty'
  scheduleAutoSave()
})
onBeforeUnmount(function () {
  clearAutoTimer()
  if (timer) { window.clearInterval(timer); timer = undefined }
  if (replyTimer !== undefined) { window.clearTimeout(replyTimer); replyTimer = undefined }
  if (noteHydrated.value && data.value && note.value !== lastSaved.value) void persistNote(true)
})

/* ---------- 随堂提问 / 弹幕：本地模拟回复（界面标注 AI 模拟） ---------- */
interface ClassMsg { id: number; who: 'me' | 'other'; avatar: string; text: string }
const input = ref('')
const logRef = ref<HTMLElement | null>(null)
const chatMessages = ref<ClassMsg[]>([])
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
  chatMessages.value.push({ id: ++chatSeq, who: 'me', avatar: '我', text: t })
  input.value = ''
  scrollLog()
  if (replyTimer !== undefined) window.clearTimeout(replyTimer)
  chatTyping.value = true
  replyTimer = window.setTimeout(function () {
    const replies = (data.value && data.value.replies) || []
    const pick = replies.length ? replies[replyIdx % replies.length] : '这个问题很有意思，我们课上一起讨论。'
    replyIdx++
    chatMessages.value.push({ id: ++chatSeq, who: 'other', avatar: '薯', text: pick })
    chatTyping.value = false
    replyTimer = undefined
    scrollLog()
  }, 900)
}



defineOptions({ name: 'student-classroom-ClassroomView' })
</script>

<template>
  <div>
    <h1 style="font-size: calc(20px * var(--font-scale, 1)); font-weight: 600; margin: 0 0 12px">在线课堂</h1>
    <div v-if="loading" class="card"><div class="card-body"><div class="skeleton" style="height: 420px" /></div></div>

    <AlertBar v-else-if="error" tone="bad" title="课堂内容没能加载出来">
      {{ error }}
      <template #ops><button class="btn btn-sm" type="button" @click="reload">重新加载</button></template>
    </AlertBar>

    <section v-else-if="data" class="layout-main-side">
      <div class="stack">
        <div ref="playerRef" class="player" :class="{ 'is-pseudo-fullscreen': fullscreenPseudo }">
          <div class="title-bar">
            <span>{{ data.courseTitle }} – 第 {{ data.lessonNo }} 节 {{ data.lessonTitle }}</span>
          </div>
          <div class="screen">
            <div class="player-art">
              <button class="play-fab" type="button" :aria-label="playing ? '暂停' : '播放'" @click="togglePlay">
                <Icon :name="playing ? 'pause' : 'play'" :size="28" />
              </button>
              <div class="player-hint">{{ data.courseTitle }} · 第 {{ data.lessonNo }} 节 {{ data.lessonTitle }}</div>
            </div>
          </div>
          <div class="controls">
            <button class="btn-ico" type="button" :aria-label="playing ? '暂停' : '播放'" @click="togglePlay">
              <Icon :name="playing ? 'pause' : 'play'" :size="18" />
            </button>
            <input
              class="seek-range"
              type="range"
              min="0"
              max="100"
              step="1"
              :value="progress"
              :aria-valuetext="timeText"
              aria-label="播放进度"
              @input="onSeekInput"
            />
            <span class="num">{{ timeText }}</span>
            <span class="num">{{ data.speed }}</span>
            <button
              class="btn-ico"
              type="button"
              :aria-label="fullscreenActive ? '退出全屏' : '全屏'"
              :aria-pressed="fullscreenActive"
              @click="toggleFullscreen"
            >
              <Icon :name="fullscreenActive ? 'minimize' : 'maximize'" :size="18" />
            </button>
          </div>
        </div>

        <div class="card">
          <Tabs v-model="tab" :tabs="tabs" card />
          <div class="card-body">
            <div v-if="tab === 'ai'" class="stack" style="gap: 16px">
              <div v-for="s in data.summary" :key="s.no" class="row row-start" style="gap: 12px">
                <Icon name="sparkles" :size="18" style="color: var(--color-accent); margin-top: 2px" />
                <div class="grow">
                  <div style="font-weight: 600"><span class="num">{{ s.no }}.</span> {{ s.title }}</div>
                  <p v-if="s.text" class="hint" style="margin-top: 4px">{{ s.text }}</p>
                  <div v-if="s.points" class="stack" style="gap: 8px; margin-top: 8px">
                    <div v-for="(p, i) in s.points" :key="i" class="row" style="gap: 8px">
                      <span
                        class="dot"
                        :class="p.tone === 'warn' ? 'dot-warn' : ''"
                        :style="p.tone === 'info' ? 'background: var(--color-info)' : ''"
                        style="margin: 0"
                      />
                      <span class="hint">{{ p.text }}</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <form v-else-if="tab === 'notes'" @submit.prevent="saveNote">
              <label for="cls-note" class="section-label" style="display: block; margin-bottom: 8px">课堂笔记</label>
              <textarea
                id="cls-note"
                v-model="note"
                class="input"
                rows="5"
                maxlength="5000"
                placeholder="记录本节课的重点、疑问与心得…"
                aria-describedby="cls-note-status"
              />
              <div class="row row-between row-wrap" style="gap: 8px; margin-top: 8px">
                <p id="cls-note-status" class="hint" aria-live="polite" :style="noteStatus === 'error' ? 'color: var(--color-danger)' : ''">
                  {{ noteStatusText }}
                </p>
                <button class="btn btn-primary btn-sm" type="submit" :disabled="noteSaving || note === lastSaved" :aria-busy="noteSaving">
                  <Icon v-if="!noteSaving" name="check" :size="14" />{{ noteSaving ? '保存中…' : '保存笔记' }}
                </button>
              </div>
            </form>

            <div v-else>
              <div class="row row-wrap" style="gap: 8px">
                <div
                  v-for="(f, i) in data.files"
                  :key="i"
                  class="list-item file-row"
                >
                  <Icon name="file-text" :size="16" style="color: var(--color-primary)" />
                  <span class="grow" style="font-size: calc(14px * var(--font-scale, 1))">{{ f.name }}</span>
                  <span class="hint num">{{ f.size }}</span>
                  <button class="btn btn-sm" type="button" :aria-label="'下载课件：' + f.name" @click="downloadCoursewareFile(f)"><Icon name="download" :size="14" />下载</button>
                </div>
              </div>
              <p class="hint" style="margin-top: 8px">课件会根据当前课程内容在本机生成可离线阅读的提纲文件；配套作业在「作业与考试」中提交。</p>
            </div>
          </div>
        </div>
      </div>

      <div class="stack">
        <div class="card">
          <div class="card-head">
            <Icon name="book-open" :size="18" style="color: var(--color-primary)" />
            <h3>课程目录</h3>
          </div>
          <div class="card-body">
            <div class="timeline">
              <div
                v-for="(c, i) in data.chapters"
                :key="i"
                class="tl-item"
                :class="{ 'is-muted': c.muted, 'is-accent': c.state === 'playing' }"
              >
                <div class="tl-row">
                  <div>
                    <div class="tl-title" style="font-size: calc(14px * var(--font-scale, 1))">{{ c.title }}</div>
                    <div v-if="c.sub" class="tl-sub num">{{ c.sub }}</div>
                  </div>
                  <Icon v-if="c.state === 'done'" name="check-circle" :size="18" style="color: var(--color-success)" />
                  <span v-else-if="c.state === 'playing'" class="tag tag-info">播放中</span>
                  <Icon v-else name="lock" :size="16" style="color: var(--color-faint)" />
                </div>
              </div>
            </div>
          </div>
        </div>

        <div class="card">
          <div class="card-head">
            <Icon name="message" :size="18" style="color: var(--color-primary)" />
            <h3>随堂提问 / 弹幕互动</h3>
            <span class="tag tag-outline" style="margin-left: auto" title="回复为模拟内容，未接入真实服务">AI 模拟</span>
          </div>
          <div style="display: flex; flex-direction: column">
            <div
              ref="logRef"
              class="chat-log"
              tabindex="0"
              role="log"
              aria-label="随堂提问与弹幕互动记录，可用方向键滚动"
              style="min-height: 180px; max-height: 240px"
            >
              <div v-for="(m, i) in data.danmaku" :key="'d' + i" class="msg">
                <span class="avatar avatar-sm">{{ m.avatar }}</span>
                <div class="bubble">{{ m.text }}</div>
              </div>
              <div v-for="m in chatMessages" :key="m.id" class="msg" :class="{ 'msg-me': m.who === 'me' }">
                <span class="avatar avatar-sm">{{ m.avatar }}</span>
                <div class="bubble">{{ m.text }}</div>
              </div>
              <div v-if="chatTyping" class="msg">
                <span class="avatar avatar-sm">薯</span>
                <div class="bubble"><span class="typing"><i /><i /><i /></span></div>
              </div>
              <div class="row row-end"><MascotArt mood="calm" :size="48" /></div>
            </div>
            <form class="chat-input" @submit.prevent="send">
              <input v-model="input" class="input" type="text" placeholder="提问或发条弹幕…" aria-label="弹幕输入" autocomplete="off" />
              <button class="btn btn-primary btn-sm" type="submit">发送</button>
            </form>
          </div>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
/* Tailwind 也生成了 .list-item 工具类（display: list-item），视图内恢复设计系统的 flex 布局并去掉圆点 */
.list-item { display: flex; list-style: none; }
.file-row {
  align-items: center;
  gap: 8px;
  border: 1px solid var(--color-line);
  border-radius: 8px;
  padding: 8px 12px;
  flex-wrap: wrap;
}
.chat-log:focus-visible { outline: 2px solid var(--color-primary); outline-offset: -2px; }
.player-art {
  width: 100%; height: 100%; position: relative;
  display: grid; place-items: center;
  background: radial-gradient(circle at 50% 42%, var(--color-primary-700) 0%, var(--color-primary-900) 72%);
}
.play-fab {
  width: 72px; height: 72px; border-radius: 50%;
  border: 1px solid color-mix(in srgb, var(--color-surface) 22%, transparent);
  background: color-mix(in srgb, var(--color-surface) 10%, transparent);
  color: var(--color-surface); display: grid; place-items: center; cursor: pointer;
  transition: transform .2s var(--ease-out), background .2s;
}
.play-fab:hover { transform: translateY(-2px); background: color-mix(in srgb, var(--color-surface) 18%, transparent); }
.player-hint {
  position: absolute; left: 16px; bottom: 16px;
  font-size: 12px; color: color-mix(in srgb, var(--color-surface) 72%, transparent);
}
/* 全屏：真实 Fullscreen API 与降级伪全屏共用铺满样式 */
.player:fullscreen {
  width: 100vw; height: 100vh; border-radius: 0;
  display: flex; flex-direction: column;
  background: var(--color-primary-900);
}
.player:fullscreen .screen { flex: 1; min-height: 0; aspect-ratio: auto; }
.player.is-pseudo-fullscreen {
  position: fixed; inset: 0; z-index: 80;
  width: 100vw; height: 100vh; border-radius: 0;
  display: flex; flex-direction: column;
  background: var(--color-primary-900);
}
.player.is-pseudo-fullscreen .screen { flex: 1; min-height: 0; aspect-ratio: auto; }
.seek-range { flex: 1; min-width: 80px; height: 28px; accent-color: var(--color-primary); cursor: pointer; }
</style>
