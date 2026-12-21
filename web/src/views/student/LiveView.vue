<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useAsync } from '@/composables/useAsync'
import { useChat } from '@/composables/useChat'
import { useUi } from '@/stores/ui'
import AlertBar from '@/components/common/AlertBar.vue'
import Icon from '@/components/common/Icon.vue'
import CoverArt from '@/components/art/CoverArt.vue'

const router = useRouter()
const ui = useUi()
const { data, loading, error, reload } = useAsync<any>('/v1/student/live')

const mic = ref(false)
const cam = ref(false)
const hand = ref(false)
const picked = ref('')
const submitted = ref(false)
const input = ref('')
const logRef = ref<HTMLElement | null>(null)
const chat = useChat([], [], logRef)
const elapsed = ref(754)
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
  ui.toast('已选择答案：' + picked.value + '')
}
function leave() {
  ui.confirm('确定退出课堂？退出后需要重新进入直播。', '退出课堂').then(function (ok) {
    if (ok) router.push('/student/home')
  })
}
function send() { if (chat.send(input.value)) input.value = '' }

onMounted(function () {
  timer = window.setInterval(function () { elapsed.value += 1 }, 1000)
})
onUnmounted(function () { if (timer) window.clearInterval(timer) })

defineOptions({ name: 'student-live-LiveView' })
</script>

<template>
  <div>
    <div v-if="loading" class="card"><div class="card-body"><div class="skeleton" style="height: 420px" /></div></div>

    <AlertBar v-else-if="error" tone="bad" title="直播没能加载出来">
      {{ error }}
      <template #ops><button class="btn btn-sm" type="button" @click="reload">重新加载</button></template>
    </AlertBar>

    <template v-else-if="data">
      <div class="live-bar">
        <span class="live-dot">正在直播</span>
        <b style="font-size: calc(14px * var(--font-scale, 1))">{{ data.title }}</b>
        <span class="tag tag-ok num"><Icon name="users" :size="12" />{{ data.online }} 人在线</span>
        <span class="hint num">已开播 {{ clock }}</span>
        <button class="btn btn-sm" type="button" @click="toggleHand">
          <Icon name="hand" :size="14" />{{ hand ? '等待中…' : '举手连麦' }}
        </button>
        <button class="btn btn-danger btn-sm" style="margin-left: auto" type="button" @click="leave">退出课堂</button>
      </div>

      <section class="layout-main-side" style="margin-top: 16px">
        <div class="player">
          <div class="title-bar">
            <span class="avatar avatar-sm avatar-accent">王</span>
            <span>王老师</span>
          </div>
          <span class="live-tag live-dot">Live</span>
          <div class="screen">
            <div class="player-art">
              <div class="live-center">
                <span class="avatar avatar-lg avatar-accent">王</span>
                <b style="font-size: calc(14px * var(--font-scale, 1)); margin-top: 16px">王老师 · 七年级数学期中冲刺</b>
                <div class="wave" aria-hidden="true">
                  <i /><i /><i /><i /><i /><i /><i />
                </div>
                <span class="hint" style="color: rgba(255, 255, 255, .6)">直播画面加载中</span>
              </div>
            </div>
          </div>
          <div class="controls">
            <div style="display: flex; flex-direction: column; align-items: center; gap: 2px">
              <button class="btn-ico" type="button" aria-label="麦克风" @click="mic = !mic">
                <Icon name="mic" :size="18" :style="{ opacity: mic ? 1 : 0.5 }" />
              </button>
              <small>麦克风</small>
            </div>
            <div style="display: flex; flex-direction: column; align-items: center; gap: 2px">
              <button class="btn-ico" type="button" aria-label="摄像头" @click="cam = !cam">
                <Icon name="video" :size="18" :style="{ opacity: cam ? 1 : 0.5 }" />
              </button>
              <small>摄像头</small>
            </div>
            <div style="display: flex; flex-direction: column; align-items: center; gap: 2px">
              <button class="btn-ico" type="button" aria-label="举手" @click="toggleHand">
                <Icon name="hand" :size="18" :style="{ opacity: hand ? 1 : 0.5 }" />
              </button>
              <small>举手</small>
            </div>
            <div style="display: flex; flex-direction: column; align-items: center; gap: 2px">
              <button class="btn-ico" type="button" aria-label="白板笔" @click="ui.toast('白板笔暂未开放')">
                <Icon name="pen" :size="18" />
              </button>
              <small>白板笔</small>
            </div>
            <div style="display: flex; flex-direction: column; align-items: center; gap: 2px">
              <button class="btn-ico" type="button" aria-label="互动" @click="ui.toast('发送互动表情')">
                <Icon name="smile" :size="18" />
              </button>
              <small>互动</small>
            </div>
            <span style="flex: 1" />
            <button class="btn-ico" type="button" aria-label="小窗" @click="ui.toast('小窗模式')">
              <Icon name="pip" :size="18" />
            </button>
            <button class="btn-ico" type="button" aria-label="全屏" @click="ui.toast('全屏')">
              <Icon name="maximize" :size="18" />
            </button>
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
              <p class="hint num" style="margin-top: 8px">王老师与 {{ data.online - 1 }} 位同学正在上课。</p>
            </div>
          </div>

          <div class="card">
            <div class="card-head">
              <Icon name="message" :size="18" style="color: var(--color-primary)" />
              <h3>实时互动聊天室</h3>
            </div>
            <div style="display: flex; flex-direction: column">
              <div ref="logRef" class="chat-log" style="min-height: 160px; max-height: 220px">
                <div v-for="(m, i) in data.chat" :key="i" class="msg">
                  <span class="avatar avatar-sm">{{ m.avatar }}</span>
                  <div v-if="m.image" style="width: 72px"><CoverArt subject="art" ratio="square" /></div>
                  <div v-else class="bubble">{{ m.text }}</div>
                </div>
                <div v-for="(m, i) in chat.messages.value" :key="'m' + i" class="msg" :class="{ 'msg-me': m.who === 'me' }">
                  <span class="avatar avatar-sm">{{ m.avatar }}</span>
                  <div class="bubble">{{ m.text }}</div>
                </div>
                <div v-if="chat.typing.value" class="msg">
                  <span class="avatar avatar-sm">薯</span>
                  <div class="bubble"><span class="typing"><i /><i /><i /></span></div>
                </div>
              </div>
              <form class="chat-input" @submit.prevent="send">
                <input v-model="input" class="input" type="text" placeholder="跟老师和同学们互动吧…" aria-label="聊天输入" />
                <button class="btn-ico" type="button" aria-label="表情" @click="ui.toast('表情面板暂未开放')">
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
                    :disabled="submitted"
                    @click="picked = o"
                  >{{ o }}</button>
                </div>
                <button class="btn btn-primary" type="button" :disabled="submitted" @click="submitAnswer">
                  {{ submitted ? '已提交' : '提交答案' }}
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>
    </template>
  </div>
</template>
<style scoped>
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
</style>
