<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute } from 'vue-router'
import { useAsync } from '@/composables/useAsync'
import { useUi } from '@/stores/ui'
import PageHeader from '@/components/common/PageHeader.vue'
import AlertBar from '@/components/common/AlertBar.vue'
import Icon from '@/components/common/Icon.vue'
import AiAvatar from '@/components/art/AiAvatar.vue'

// 四端共用同一套 AI 助手界面，按路由切换职责与能力
const route = useRoute()
const ui = useUi()
const role = computed(function () {
  if (route.path.indexOf('/teacher/') === 0) return 'teacher'
  if (route.path.indexOf('/parent/') === 0) return 'parent'
  return 'admin'
})
const { data, loading, error, reload } = useAsync<any>('/v1/' + role.value + '/assistant')

const log = ref<Array<{ who: 'ai' | 'me'; text: string }>>([])
const draft = ref('')
const thinking = ref(false)

function seed() {
  log.value = [{ who: 'ai', text: data.value.greeting }]
}
function ask(q: string) {
  if (!q.trim() || !data.value) return
  const text = q.trim()
  log.value.push({ who: 'me', text: text })
  draft.value = ''
  thinking.value = true
  window.setTimeout(function () {
    const hit = data.value.answers[text]
    log.value.push({ who: 'ai', text: hit || '这个问题我需要更多背景：' + text + '。可以补充班级、时间段或具体题目吗？' })
    thinking.value = false
  }, 520)
}
function todo(label: string) { ui.toast('「' + label + '」将在下个版本开放', 'warn') }

defineOptions({ name: 'common-ai-AiAssistantView' })
</script>

<template>
  <div>
    <PageHeader :title="data ? data.title : 'AI 助手'" :subtitle="data ? data.subtitle : ''" hero hero-theme="data" />

    <div v-if="loading" class="card"><div class="card-body"><div class="skeleton" style="height: 260px" /></div></div>

    <AlertBar v-else-if="error" tone="bad" title="AI 助手没能加载出来">
      {{ error }}
      <template #ops><button class="btn btn-sm" type="button" @click="reload">重新加载</button></template>
    </AlertBar>

    <template v-else-if="data">
      <section class="ai-layout">
        <div class="card ai-chat">
          <div class="chat-head">
            <AiAvatar :size="44" />
            <div class="grow">
              <h2>{{ data.title }}</h2>
              <div class="sub">随时提问，按你的角色给出可执行的建议</div>
            </div>
            <span class="tag tag-ok"><span class="dot" style="margin: 0" />在线</span>
          </div>

          <div class="chat-log" style="min-height: 320px">
            <div v-for="(m, i) in log" :key="i" class="msg" :class="{ 'msg-me': m.who === 'me' }">
              <span v-if="m.who === 'ai'" class="avatar avatar-sm"><AiAvatar :size="28" /></span>
              <span v-else class="avatar avatar-sm">{{ '我' }}</span>
              <div class="bubble" style="max-width: 640px">{{ m.text }}</div>
            </div>
            <div v-if="thinking" class="msg"><span class="avatar avatar-sm"><AiAvatar :size="28" /></span><div class="bubble typing"><i /><i /><i /></div></div>
            <div v-if="!log.length" class="row row-wrap" style="gap: 8px">
              <button v-for="p in data.prompts" :key="p" class="chip" type="button" @click="ask(p)">{{ p }}</button>
            </div>
          </div>

          <div class="quick-replies">
            <button v-for="p in data.prompts" :key="p" class="chip" type="button" @click="ask(p)">{{ p }}</button>
            <button class="chip" type="button" @click="seed()">重新开始</button>
          </div>

          <div class="chat-input">
            <input v-model="draft" class="input" type="text" placeholder="输入你的问题…" @keyup.enter="ask(draft)" />
            <button class="btn btn-primary" type="button" :disabled="!draft.trim()" @click="ask(draft)">发送</button>
          </div>
        </div>

        <div class="stack">
          <div class="card">
            <div class="card-head">
              <Icon name="sparkles" :size="18" style="color: var(--color-accent)" />
              <h3>能帮你做什么</h3>
            </div>
            <div class="card-body">
              <div v-for="c in data.capabilities" :key="c.title" class="row row-start" style="gap: 12px; padding: 10px 0">
                <span class="tile-ico" style="width: 36px; height: 36px"><Icon :name="c.icon" :size="18" /></span>
                <div class="grow">
                  <div style="font-weight: 600">{{ c.title }}</div>
                  <div class="hint">{{ c.desc }}</div>
                </div>
              </div>
            </div>
          </div>

          <div class="card card-tint">
            <div class="card-body">
              <div class="row" style="gap: 10px">
                <AiAvatar :size="36" />
                <div class="grow">
                  <div style="font-weight: 600">本周使用</div>
                  <div class="hint">已为你处理 18 次请求</div>
                </div>
                <button class="btn btn-sm" type="button" @click="todo('使用明细')">明细</button>
              </div>
            </div>
          </div>
        </div>
      </section>
    </template>
  </div>
</template>

<style scoped>
.ai-layout {
  display: grid;
  gap: 16px;
  grid-template-columns: minmax(0, 1fr) 336px;
  align-items: start;
}
@media (max-width: 1200px) {
  .ai-layout { grid-template-columns: minmax(0, 1fr); }
}
</style>
