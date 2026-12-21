<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useAsync } from '@/composables/useAsync'
import { useChat } from '@/composables/useChat'
import { useUi } from '@/stores/ui'
import PageHeader from '@/components/common/PageHeader.vue'
import AlertBar from '@/components/common/AlertBar.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import Icon from '@/components/common/Icon.vue'
import MascotArt from '@/components/art/MascotArt.vue'
import AiAvatar from '@/components/art/AiAvatar.vue'
import CoverArt from '@/components/art/CoverArt.vue'

const ui = useUi()
const { data, loading, error, reload } = useAsync<any>('/v1/student/ai-tutor')

const input = ref('')
const logRef = ref<HTMLElement | null>(null)
// useChat 持有 replies 数组引用：接口数据到达后原地填充，发送后的回复取自 /v1/student/ai-tutor 的 replies
const replies: string[] = []
const chat = useChat([], replies, logRef)

const isDegraded = computed(function () { return ui.state === 'degraded' })
const isLoadingState = computed(function () { return ui.state === 'loading' })
const initial = computed(function () { return data.value ? data.value.messages : [] })

// 历史会话（ChatHistoryList）：当前项高亮、点击切换；接口只为当前会话返回消息记录，其余会话进入只读空态
const pickedHistoryId = ref<string | null>(null)
const historyList = computed<any[]>(function () { return (data.value && data.value.history) || [] })
const currentHistoryId = computed(function () {
  const h = historyList.value.find(function (x: any) { return x.active }) || historyList.value[0]
  return h ? h.id : ''
})
const activeHistoryId = computed(function () { return pickedHistoryId.value === null ? currentHistoryId.value : pickedHistoryId.value })
const activeHistory = computed(function () {
  return historyList.value.find(function (h: any) { return h.id === activeHistoryId.value }) || null
})
const showingCurrent = computed(function () { return !!data.value && activeHistoryId.value === currentHistoryId.value })
const chatIdle = computed(function () { return chat.messages.value.length === 0 && !chat.typing.value && !isLoadingState.value })

watch(data, function (v) {
  if (v && Array.isArray(v.replies)) replies.splice(0, replies.length, ...v.replies)
}, { immediate: true })

function selectHistory(id: string) { if (id) pickedHistoryId.value = id }
function backToCurrent() { pickedHistoryId.value = null }
function send() { if (chat.send(input.value)) input.value = '' }
function quick(q: string) { chat.send(q) }
function skill(title: string) { ui.toast('「' + title + '」正在准备中，请先体验其他功能。', 'warn') }

defineOptions({ name: 'student-ai-tutor-AiTutorView' })
</script>

<template>
  <div>
    <PageHeader title="AI 学伴" subtitle="不会就问，随时都在" />

    <div v-if="loading" class="card"><div class="card-body"><div class="skeleton" style="height: 420px" /></div></div>

    <AlertBar v-else-if="error" tone="bad" title="AI 学伴没能加载出来">
      {{ error }}
      <template #ops><button class="btn btn-sm" type="button" @click="reload">重新加载</button></template>
    </AlertBar>

    <section v-else-if="data" class="layout-side-main">
      <div class="stack">
        <div class="card">
          <div class="card-head">
            <Icon name="message" :size="18" style="color: var(--color-primary)" />
            <h3>对话历史</h3>
          </div>
          <div class="card-body card-body-flush">
            <template v-if="historyList.length">
              <a
                v-for="h in historyList"
                :key="h.id"
                href="#"
                class="list-item"
                :class="{ 'is-active': h.id === activeHistoryId }"
                :aria-current="h.id === activeHistoryId ? 'true' : undefined"
                @click.prevent="selectHistory(h.id)"
              >
                <div class="li-main"><div class="li-title" style="font-size: calc(14px * var(--font-scale, 1)); font-weight: 500">{{ h.title }}</div></div>
                <span class="li-meta">{{ h.meta }}</span>
              </a>
            </template>
            <p v-else class="hint" style="padding: 16px">还没有历史对话，问问小薯开始第一次交流吧。</p>
          </div>
        </div>

        <div class="card">
          <div class="card-head">
            <Icon name="zap" :size="18" style="color: var(--color-accent)" />
            <h3>快捷学习技能</h3>
          </div>
          <div class="card-body">
            <div class="tiles">
              <a v-for="s in data.skills" :key="s.key" href="#" class="tile" @click.prevent="skill(s.title)">
                <span class="tile-ico"><Icon :name="s.icon" :size="20" /></span>
                <b>{{ s.title }}</b>
              </a>
            </div>
          </div>
        </div>
      </div>

      <div class="card" style="display: flex; flex-direction: column">
        <div class="chat-head">
          <AiAvatar :size="48" />
          <div class="grow">
            <h2>小薯 AI 学伴 · 24 小时在线答疑</h2>
            <div class="sub">拍照解题 · 作文润色 · 口语陪练，随时提问</div>
          </div>
          <span class="tag tag-ok"><span class="dot" style="margin: 0" />在线</span>
        </div>

        <div v-if="isDegraded" style="padding: 16px 16px 0">
          <AlertBar tone="warn" title="智能讲解暂时不可用">
            我们先用普通讲解继续，稍后会自动恢复。
          </AlertBar>
        </div>

        <div style="display: flex; flex-direction: column; flex: 1; min-height: 0">
          <div ref="logRef" class="chat-log" style="min-height: 320px; max-height: 560px">
            <template v-if="showingCurrent">
              <template v-for="(m, i) in initial" :key="'i' + i">
                <div v-if="m.day" class="msg-day">{{ m.day }}</div>
                <div v-else class="msg" :class="{ 'msg-me': m.who === 'me' }">
                  <span class="avatar avatar-sm">{{ m.avatar }}</span>
                  <div class="bubble" style="max-width: 640px">
                    <p>{{ m.text }}</p>
                    <div v-if="m.steps" class="row row-start" style="gap: 16px; margin-top: 8px">
                      <ol class="steps grow" style="padding-left: 16px; list-style: decimal">
                        <li v-for="(s, j) in m.steps" :key="j" class="hint">{{ s }}</li>
                      </ol>
                      <div style="width: 132px; flex-shrink: 0"><CoverArt subject="math" ratio="4x3" /></div>
                    </div>
                  </div>
                </div>
              </template>
            </template>

            <div v-for="(m, i) in chat.messages.value" :key="'m' + i" class="msg" :class="{ 'msg-me': m.who === 'me' }">
              <span class="avatar avatar-sm">{{ m.avatar }}</span>
              <div class="bubble">{{ m.text }}</div>
            </div>

            <div v-if="chat.typing.value || isLoadingState" class="msg">
              <span class="avatar avatar-sm">薯</span>
              <div class="bubble"><span class="typing"><i /><i /><i /></span></div>
            </div>

            <EmptyState
              v-if="!showingCurrent && chatIdle"
              :title="activeHistory ? '「' + activeHistory.title + '」暂无对话内容' : '暂无对话内容'"
              desc="当前仅保留这条历史会话的标题与时间，可回到最近的会话继续提问。"
            >
              <template #action>
                <button class="btn btn-primary btn-sm" type="button" @click="backToCurrent">回到最近会话</button>
              </template>
            </EmptyState>
            <EmptyState
              v-else-if="showingCurrent && initial.length === 0 && chatIdle"
              title="还没有对话记录"
              desc="点击下方快捷提问，或在输入框里写下你的问题，小薯会一步步帮你分析。"
            >
              <template v-if="data.quick && data.quick.length" #action>
                <button class="btn btn-primary btn-sm" type="button" @click="quick(data.quick[0])">试试快捷提问</button>
              </template>
            </EmptyState>
          </div>

          <div v-if="showingCurrent" class="quick-replies">
            <button v-for="q in data.quick" :key="q" class="chip" type="button" @click="quick(q)">{{ q }}</button>
          </div>

          <form v-if="showingCurrent" class="chat-input" @submit.prevent="send">
            <button class="btn-ico" type="button" aria-label="发送图片" @click="ui.toast('拍照上传暂未开放')">
              <Icon name="image" :size="18" />
            </button>
            <button class="btn-ico" type="button" aria-label="语音输入" @click="ui.toast('语音输入暂未开放')">
              <Icon name="mic" :size="18" />
            </button>
            <input v-model="input" class="input" type="text" placeholder="问问小薯 AI 学伴吧…" aria-label="输入问题" />
            <button class="btn btn-primary" type="submit">发送</button>
          </form>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
/* Tailwind 也生成了 .list-item 工具类（display: list-item），会盖掉设计系统 .list-item 的 flex 并出现列表圆点；视图内收口，不改共享 main.css */
.list-item { display: flex; list-style: none; }
</style>
