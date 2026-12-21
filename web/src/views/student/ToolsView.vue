<script setup lang="ts">
import { useAsync } from '@/composables/useAsync'
import { usePomodoro } from '@/composables/usePomodoro'
import { useUi } from '@/stores/ui'
import PageHeader from '@/components/common/PageHeader.vue'
import AlertBar from '@/components/common/AlertBar.vue'
import Icon from '@/components/common/Icon.vue'
import DonutChart from '@/components/charts/DonutChart.vue'
import SceneArt from '@/components/art/SceneArt.vue'

const ui = useUi()
const { data, loading, error, reload } = useAsync<any>('/v1/student/tools')
const pomo = usePomodoro(1500, 3)

// 六个工具详情：规格书 S-12 只定义工具卡与「打开工具」入口，第 6 章 Q-04 明确「工具详情」无目标页；仅番茄钟有规格定义（已可交互）
function open(title: string) { ui.toast('「' + title + '」正在准备中，请先体验其他功能。', 'warn') }

defineOptions({ name: 'student-tools-ToolsView' })
</script>

<template>
  <div>
    <PageHeader title="学习工具" subtitle="高效实用的学习小工具，让学习事半功倍" hero hero-theme="campus" />

    <div v-if="loading" class="card"><div class="card-body"><div class="skeleton" style="height: 200px" /></div></div>

    <AlertBar v-else-if="error" tone="bad" title="学习工具没能加载出来">
      {{ error }}
      <template #ops><button class="btn btn-sm" type="button" @click="reload">重新加载</button></template>
    </AlertBar>

    <template v-else-if="data">
      <div class="card card-tint">
        <div class="card-body">
          <div class="row row-start row-wrap" style="gap: 24px">
            <DonutChart :value="pomo.progress()" :label="pomo.text(pomo.left.value)" size="lg" />
            <div class="grow" style="min-width: 230px">
              <h2 style="font-size: calc(20px * var(--font-scale, 1)); font-weight: 600">番茄专注计时器</h2>
              <div class="row row-wrap" style="gap: 8px; margin-top: 16px">
                <button class="btn btn-primary" type="button" :disabled="pomo.running.value" @click="pomo.start()">
                  <Icon name="play" :size="14" />开始专注
                </button>
                <button class="btn" type="button" :disabled="!pomo.running.value" @click="pomo.pause()">
                  <Icon name="pause" :size="14" />暂停
                </button>
                <button class="btn" type="button" @click="pomo.reset()">
                  <Icon name="rotate" :size="14" />重置
                </button>
              </div>
              <div class="hint" style="margin-top: 16px">今日专注</div>
              <div style="font-size: calc(14px * var(--font-scale, 1)); margin-top: 4px">已完成 <span class="num">{{ pomo.done.value }}</span> 个番茄钟</div>
            </div>
            <SceneArt scene="desk" :size="200" />
          </div>
        </div>
      </div>

      <section class="grid grid-3" style="margin-top: 16px">
        <div v-for="t in data.list" :key="t.key" class="card">
          <div class="card-body">
            <div class="row row-start" style="gap: 16px">
              <span class="tile-ico" style="width: 48px; height: 48px; flex-shrink: 0">
                <Icon :name="t.icon" :size="22" />
              </span>
              <div class="grow">
                <div style="font-weight: 600">{{ t.title }}</div>
                <p class="hint" style="margin-top: 4px">{{ t.desc }}</p>
              </div>
            </div>
            <div class="row row-end" style="margin-top: 16px">
              <a href="#" class="hint" style="color: var(--color-primary)" :aria-label="'打开工具：' + t.title" @click.prevent="open(t.title)">
                打开工具<Icon name="chev-r" :size="12" style="display: inline-block; vertical-align: -1px" />
              </a>
            </div>
          </div>
        </div>
      </section>
    </template>
  </div>
</template>
