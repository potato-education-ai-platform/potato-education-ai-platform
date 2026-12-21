<script setup lang="ts">
import { computed, onUnmounted, ref } from 'vue'
import { useAsync } from '@/composables/useAsync'
import { useChat } from '@/composables/useChat'
import { useUi } from '@/stores/ui'
import Tabs from '@/components/common/Tabs.vue'
import AlertBar from '@/components/common/AlertBar.vue'
import Icon from '@/components/common/Icon.vue'
import MascotArt from '@/components/art/MascotArt.vue'

const ui = useUi()
const { data, loading, error, reload } = useAsync<any>('/v1/student/classroom')

const tab = ref('ai')
const tabs = [
  { key: 'ai', label: 'AI 课堂总结', icon: 'sparkles' },
  { key: 'notes', label: '课堂笔记', icon: 'edit' },
  { key: 'files', label: '课件下载', icon: 'download' }
]

// 播放器：不得自动全屏、不得默认开声
const playing = ref(false)
const muted = ref(true)
const subtitle = ref(true)
const progress = ref(18)
const note = ref('')
const input = ref('')
const logRef = ref<HTMLElement | null>(null)
let timer: number | undefined

const chat = useChat([], [], logRef)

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
function toggleMute() { muted.value = !muted.value; ui.toast(muted.value ? '已静音' : '声音已开启') }
function toggleSub() { subtitle.value = !subtitle.value; ui.toast(subtitle.value ? '字幕：开' : '字幕：关') }
function fullscreen() { ui.toast('全屏') }
function seek(e: MouseEvent) {
  const el = e.currentTarget as HTMLElement
  const r = el.getBoundingClientRect()
  progress.value = Math.max(0, Math.min(100, ((e.clientX - r.left) / r.width) * 100))
}
function saveNote() { ui.toast('笔记已保存（仅保存在当前页面会话）') }
function send() { if (chat.send(input.value)) input.value = '' }

const timeText = computed(function () {
  if (!data.value) return ''
  const total = 45 * 60
  const cur = Math.round((progress.value / 100) * total)
  const p = function (n: number) { return (n < 10 ? '0' : '') + n }
  return p(Math.floor(cur / 60)) + ':' + p(cur % 60) + ' / ' + data.value.duration
})

onUnmounted(function () { if (timer) window.clearInterval(timer) })

defineOptions({ name: 'student-classroom-ClassroomView' })
</script>

<template>
  <div>
    <div v-if="loading" class="card"><div class="card-body"><div class="skeleton" style="height: 420px" /></div></div>

    <AlertBar v-else-if="error" tone="bad" title="课堂内容没能加载出来">
      {{ error }}
      <template #ops><button class="btn btn-sm" type="button" @click="reload">重新加载</button></template>
    </AlertBar>

    <section v-else-if="data" class="layout-main-side">
      <div class="stack">
        <div class="player">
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
            <button class="btn-ico" type="button" :aria-label="muted ? '取消静音' : '静音'" @click="toggleMute">
              <Icon :name="muted ? 'volume-x' : 'volume'" :size="18" />
            </button>
            <div class="track" @click="seek"><i :style="{ width: progress + '%' }" /></div>
            <span class="num">{{ timeText }}</span>
            <span class="num">{{ data.speed }}</span>
            <button class="btn-ico" type="button" aria-label="字幕" @click="toggleSub">
              <Icon name="subtitles" :size="18" :style="{ opacity: subtitle ? 1 : 0.45 }" />
            </button>
            <button class="btn-ico" type="button" aria-label="全屏" @click="fullscreen">
              <Icon name="maximize" :size="18" />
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
              <textarea v-model="note" class="input" rows="5" aria-label="课堂笔记" placeholder="记录本节课的重点、疑问与心得…" />
              <div class="row row-end" style="margin-top: 8px">
                <button class="btn btn-primary btn-sm" type="submit"><Icon name="check" :size="14" />保存笔记</button>
              </div>
            </form>

            <div v-else>
              <div class="row row-wrap" style="gap: 8px">
                <a
                  v-for="(f, i) in data.files"
                  :key="i"
                  class="list-item"
                  style="border: 1px solid var(--color-line); border-radius: 8px; padding: 8px 12px"
                  @click="ui.toast('已开始下载：' + f.name + '')"
                >
                  <Icon name="download" :size="16" style="color: var(--color-primary)" />
                  <span style="font-size: calc(14px * var(--font-scale, 1))">{{ f.name }}</span>
                  <span class="hint num">{{ f.size }}</span>
                </a>
              </div>
              <p class="hint" style="margin-top: 8px">课件与练习可下载离线查看，配套作业在「作业与考试」中提交。</p>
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
          </div>
          <div style="display: flex; flex-direction: column">
            <div ref="logRef" class="chat-log" style="min-height: 180px; max-height: 240px">
              <div v-for="(m, i) in data.danmaku" :key="'d' + i" class="msg">
                <span class="avatar avatar-sm">{{ m.avatar }}</span>
                <div class="bubble">{{ m.text }}</div>
              </div>
              <div v-for="(m, i) in chat.messages.value" :key="'m' + i" class="msg" :class="{ 'msg-me': m.who === 'me' }">
                <span class="avatar avatar-sm">{{ m.avatar }}</span>
                <div class="bubble">{{ m.text }}</div>
              </div>
              <div v-if="chat.typing.value" class="msg">
                <span class="avatar avatar-sm">薯</span>
                <div class="bubble"><span class="typing"><i /><i /><i /></span></div>
              </div>
              <div class="row row-end"><MascotArt mood="calm" :size="48" /></div>
            </div>
            <form class="chat-input" @submit.prevent="send">
              <input v-model="input" class="input" type="text" placeholder="提问或发条弹幕…" aria-label="弹幕输入" />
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
</style>
