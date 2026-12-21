<script setup lang="ts">
import { computed, ref } from 'vue'
import { useAsync } from '@/composables/useAsync'
import { useUi } from '@/stores/ui'
import PageHeader from '@/components/common/PageHeader.vue'
import Chips from '@/components/common/Chips.vue'
import AlertBar from '@/components/common/AlertBar.vue'
import FilterEmpty from '@/components/common/FilterEmpty.vue'
import Icon from '@/components/common/Icon.vue'
import CoverArt from '@/components/art/CoverArt.vue'
import SceneArt from '@/components/art/SceneArt.vue'

const ui = useUi()
const { data, loading, error, reload } = useAsync<any>('/v1/student/explore')
const cat = ref('all')

const list = computed(function () {
  if (!data.value) return []
  return data.value.topics.filter(function (t: any) { return cat.value === 'all' || t.cat === cat.value })
})

// 本周专题详情 / 专题详情：规格书 S-10 只定义卡片结构，第 6 章 Q-04 列为无目标页的次级入口；数据也只有标题/分类/封面，保留统一提示
function notOpen(label: string) { ui.toast('「' + label + '」正在准备中，请先体验其他功能。', 'warn') }

defineOptions({ name: 'student-explore-ExploreView' })
</script>

<template>
  <div>
    <PageHeader title="探索发现" subtitle="拓宽知识视野，发现课本之外的奇妙世界" hero hero-theme="campus" />

    <div v-if="loading" class="grid grid-4">
      <div v-for="i in 4" :key="i" class="card"><div class="card-body"><div class="skeleton" style="height: 180px" /></div></div>
    </div>

    <AlertBar v-else-if="error" tone="bad" title="探索发现没能加载出来">
      {{ error }}
      <template #ops><button class="btn btn-sm" type="button" @click="reload">重新加载</button></template>
    </AlertBar>

    <template v-else-if="data">
      <Chips v-model="cat" :options="data.chips" />

      <div class="card card-dark" style="margin-top: 16px">
        <div class="card-body">
          <div class="row row-between row-wrap" style="gap: 24px">
            <div class="grow" style="min-width: 240px">
              <span class="tag" style="background: rgba(255, 255, 255, .14); color: #fff">本周专题</span>
              <h2 style="font-size: calc(24px * var(--font-scale, 1)); font-weight: 600; margin-top: 16px">{{ data.banner.title }}</h2>
              <p class="muted" style="margin-top: 8px">{{ data.banner.desc }}</p>
              <button
                class="btn"
                type="button"
                style="margin-top: 16px; background: var(--color-primary-50); border-color: var(--color-primary-50); color: var(--color-primary-800)"
                @click="notOpen('本周专题详情')"
              >
                立即探索<Icon name="arrow-r" :size="16" />
              </button>
            </div>
            <SceneArt scene="space" :size="180" />
          </div>
        </div>
      </div>

      <div v-if="list.length" class="grid grid-4" style="margin-top: 16px">
        <article v-for="t in list" :key="t.id" class="card card-clickable" v-tilt style="cursor: pointer; overflow: hidden" @click="notOpen('专题详情')">
          <CoverArt :subject="t.cover" ratio="16x9" />
          <div class="card-body">
            <span class="tag tag-soft">{{ t.catLabel }}</span>
            <div style="font-size: calc(14px * var(--font-scale, 1)); font-weight: 600; margin-top: 8px">{{ t.title }}</div>
            <div class="row row-end" style="margin-top: 16px">
              <a href="#" class="hint" style="color: var(--color-primary)" :aria-label="'查看专题详情：' + t.title" @click.stop.prevent="notOpen('专题详情')">查看详情</a>
            </div>
          </div>
        </article>
      </div>
      <div v-else class="card" style="margin-top: 16px"><FilterEmpty text="该分类下暂无专题" /></div>
    </template>
  </div>
</template>
