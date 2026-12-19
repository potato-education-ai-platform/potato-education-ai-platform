<script setup lang="ts">
import { useAsync } from '@/composables/useAsync'
import { useUi } from '@/stores/ui'
import PageHeader from '@/components/common/PageHeader.vue'
import StatCard from '@/components/common/StatCard.vue'
import AlertBar from '@/components/common/AlertBar.vue'
import Icon from '@/components/common/Icon.vue'
import RadarChart from '@/components/charts/RadarChart.vue'
import LineChart from '@/components/charts/LineChart.vue'
import MascotArt from '@/components/art/MascotArt.vue'

const ui = useUi()
const { data, loading, error, reload } = useAsync<any>('/v1/student/growth')

defineOptions({ name: 'student-growth-GrowthView' })
</script>

<template>
  <div>
    <PageHeader title="成长报告" subtitle="记录每一次进步，见证更好的自己" hero hero-theme="data" />

    <div v-if="loading">
      <div class="stats"><div v-for="i in 4" :key="i" class="stat"><div class="skeleton" style="height: 44px; width: 100%" /></div></div>
      <div class="card" style="margin-top: 16px"><div class="card-body"><div class="skeleton" style="height: 260px" /></div></div>
    </div>

    <AlertBar v-else-if="error" tone="bad" title="成长报告没能加载出来">
      {{ error }}
      <template #ops><button class="btn btn-sm" type="button" @click="reload">重新加载</button></template>
    </AlertBar>

    <template v-else-if="data">
      <section class="stats">
        <StatCard v-for="s in data.stats" :key="s.label" :item="s" />
      </section>

      <section class="grid grid-3" style="margin-top: 16px">
        <div class="card">
          <div class="card-head"><h3>学科能力雷达图</h3></div>
          <div class="card-body"><RadarChart :axes="data.radar" /></div>
        </div>

        <div class="card">
          <div class="card-head"><h3>成绩趋势变化</h3></div>
          <div class="card-body"><LineChart :points="data.trend" show-values /></div>
        </div>

        <div class="card card-tint">
          <div class="card-head">
            <Icon name="sparkles" :size="18" style="color: var(--color-accent)" />
            <h3>AI 综合评语与建议</h3>
          </div>
          <div class="card-body">
            <div class="row row-start" style="gap: 16px">
              <MascotArt mood="happy" :size="64" />
              <p class="hint grow">{{ data.comment }}</p>
            </div>
            <div class="row row-end" style="margin-top: 16px">
              <button class="btn btn-sm" type="button" @click="ui.toast('「AI 综合评语详情」正在准备中，请先体验其他功能。', 'warn')">查看详情</button>
            </div>
          </div>
        </div>
      </section>

      <section class="grid grid-2" style="margin-top: 16px">
        <div class="card">
          <div class="card-head">
            <Icon name="medal" :size="18" style="color: var(--color-accent)" />
            <h3>成就勋章墙</h3>
            <span class="tag num" style="margin-left: auto">已解锁 {{ data.unlocked }}/{{ data.medals.length }}</span>
          </div>
          <div class="card-body">
            <div class="tiles tiles-4">
              <div v-for="m in data.medals" :key="m.name" class="tile" :style="m.unlocked ? '' : 'opacity: .45'">
                <span class="tile-ico" :style="m.unlocked ? 'background: var(--color-accent-50); color: var(--color-accent-600)' : ''">
                  <Icon :name="m.unlocked ? 'medal' : 'lock'" :size="20" />
                </span>
                <b>{{ m.name }}</b>
                <small>{{ m.unlocked ? '已解锁' : '未解锁' }}</small>
              </div>
            </div>
          </div>
        </div>

        <div class="card">
          <div class="card-head">
            <Icon name="sprout" :size="18" style="color: var(--color-primary)" />
            <h3>学习里程碑</h3>
          </div>
          <div class="card-body">
            <div class="timeline">
              <div v-for="(m, i) in data.milestones" :key="i" class="tl-item" :class="{ 'is-accent': i === data.milestones.length - 1 }">
                <div class="tl-time">{{ m.time }}</div>
                <div class="tl-title">{{ m.title }}</div>
                <div class="tl-sub">{{ m.sub }}</div>
              </div>
            </div>
          </div>
        </div>
      </section>
    </template>
  </div>
</template>
