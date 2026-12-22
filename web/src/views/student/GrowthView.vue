<script setup lang="ts">
import { computed, ref } from 'vue'
import { useAsync } from '@/composables/useAsync'
import PageHeader from '@/components/common/PageHeader.vue'
import StatCard from '@/components/common/StatCard.vue'
import AlertBar from '@/components/common/AlertBar.vue'
import Modal from '@/components/common/Modal.vue'
import Icon from '@/components/common/Icon.vue'
import RadarChart from '@/components/charts/RadarChart.vue'
import LineChart from '@/components/charts/LineChart.vue'
import MascotArt from '@/components/art/MascotArt.vue'

const { data, loading, error, reload } = useAsync<any>('/v1/bff/student/growth')

// AI 评语详情（5.4）：用 Modal 直接展示接口已返回的评语、雷达与趋势数据，不新增伪造内容
const detailOpen = ref(false)
const strengths = computed<any[]>(function () {
  return ((data.value && data.value.radar) || []).slice().sort(function (a: any, b: any) { return b.value - a.value }).slice(0, 2)
})
const weaknesses = computed<any[]>(function () {
  return ((data.value && data.value.radar) || []).slice().sort(function (a: any, b: any) { return a.value - b.value }).slice(0, 2)
})
const trendDelta = computed<number>(function () {
  const list = (data.value && data.value.trend) || []
  if (list.length < 2) return 0
  return list[list.length - 1].value - list[0].value
})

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
              <button class="btn btn-sm" type="button" @click="detailOpen = true">查看详情</button>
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

      <Modal :open="detailOpen" title="AI 综合评语与建议" size="md" @close="detailOpen = false">
            <AlertBar tone="info" title="评语说明">当前没有足够的真实学情数据时展示占位说明，不代表 AI 模型生成；可在 AI 学伴中获取个性化建议。</AlertBar>
        <div class="row row-start" style="gap: 16px; margin-top: 16px">
          <MascotArt mood="happy" :size="64" />
          <p style="line-height: 1.75">{{ data.comment }}</p>
        </div>

        <div class="section-label" style="margin-top: 16px">表现较好的学科</div>
        <div class="row row-wrap" style="gap: 8px; margin-top: 8px">
          <span v-for="s in strengths" :key="s.label" class="tag tag-ok">
            <span>{{ s.label }}</span><span class="num">{{ s.value }} 分</span>
          </span>
        </div>

        <div class="section-label" style="margin-top: 16px">建议加强的学科</div>
        <div class="row row-wrap" style="gap: 8px; margin-top: 8px">
          <span v-for="s in weaknesses" :key="s.label" class="tag tag-warn">
            <span>{{ s.label }}</span><span class="num">{{ s.value }} 分</span>
          </span>
        </div>

        <div class="section-label" style="margin-top: 16px">成绩趋势</div>
        <div class="row row-wrap" style="gap: 8px; margin-top: 8px">
          <span v-for="p in data.trend" :key="p.label" class="tag tag-outline">
            <span>{{ p.label }}</span><span class="num">{{ p.value }} 分</span>
          </span>
        </div>
        <p class="hint" style="margin-top: 8px">
          近 <span class="num">{{ data.trend.length }}</span> 个月变化
          <b class="num">{{ trendDelta >= 0 ? '+' : '' }}{{ trendDelta }}</b> 分。
        </p>

        <div class="section-label" style="margin-top: 16px">下一步建议</div>
        <ul class="stack" style="gap: 8px; margin-top: 8px; padding-left: 16px; list-style: disc">
          <li v-for="w in weaknesses" :key="w.label" class="hint">
            每天安排 <span class="num">15</span> 分钟专项练习「{{ w.label }}」，周末回看错题本。
          </li>
          <li class="hint">保持现在的学习节奏，下一次阶段检测前再把薄弱知识点过一遍。</li>
        </ul>

        <template #foot>
          <button class="btn" type="button" @click="detailOpen = false">关闭</button>
        </template>
      </Modal>
    </template>
  </div>
</template>
