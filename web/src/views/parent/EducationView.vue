<script setup lang="ts">
import { computed, ref } from 'vue'
import { useAsync } from '@/composables/useAsync'
import { useUi } from '@/stores/ui'
import PageHeader from '@/components/common/PageHeader.vue'
import Chips from '@/components/common/Chips.vue'
import AlertBar from '@/components/common/AlertBar.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import FilterEmpty from '@/components/common/FilterEmpty.vue'
import Icon from '@/components/common/Icon.vue'
import CoverArt from '@/components/art/CoverArt.vue'

const ui = useUi()

// 家庭教育内容与孩子无关：不带 childId 参数
const { data, loading, error, reload } = useAsync<any>('/v1/parent/education')

const showSkeleton = computed(function () { return loading.value && !data.value })
const isEmpty = computed(function () { return ui.state === 'empty' })

const chip = ref('all')
const page = ref(1)
const jump = ref(1)

// chips 计数
const chipOptions = computed(function () {
  const list = data.value ? data.value.chips : []
  const articles = data.value ? data.value.articles : []
  return list.map(function (c: any) {
    const count = c.key === 'all'
      ? articles.length
      : articles.filter(function (a: any) { return a.category === c.key }).length
    return { key: c.key, label: c.label, count: count }
  })
})

// 列表筛选用 computed 过滤；筛选结果为空时渲染 FilterEmpty
const filtered = computed(function () {
  const articles = data.value ? data.value.articles : []
  if (chip.value === 'all') return articles
  return articles.filter(function (a: any) { return a.category === chip.value })
})

const pageSize = computed(function () { return data.value ? data.value.pageSize : 4 })
const pageCount = computed(function () {
  return Math.max(1, Math.ceil(filtered.value.length / pageSize.value))
})
const paged = computed(function () {
  const start = (page.value - 1) * pageSize.value
  return filtered.value.slice(start, start + pageSize.value)
})
const pages = computed(function () {
  const list: number[] = []
  for (let i = 1; i <= pageCount.value; i++) list.push(i)
  return list
})

function pickChip(key: string) {
  chip.value = key
  page.value = 1
  jump.value = 1
}
function setPage(p: number) {
  if (p < 1 || p > pageCount.value) return
  page.value = p
  jump.value = p
}
function goJump() {
  const p = Number(jump.value)
  if (!p || p < 1 || p > pageCount.value) {
    ui.toast('请输入 1 到 ' + pageCount.value + ' 之间的页码', 'warn')
    jump.value = page.value
    return
  }
  setPage(p)
}
function watchVideo() {
  ui.toast('正在打开视频（演示）')
}
function articleDetail() {
  ui.toast('「文章详情」正在准备中，请先体验其他功能。', 'warn')
}

defineOptions({ name: 'parent-education-EducationView' })
</script>

<template>
  <div>
    <PageHeader title="家庭教育" subtitle="科学育儿指南、青春期沟通与亲子共读课堂" hero hero-theme="campus">
      <template #icon>
        <Icon name="book-open" :size="24" style="color: var(--color-primary)" />
      </template>
      <template #actions>
        <span class="tag tag-outline">演示数据</span>
      </template>
    </PageHeader>

    <!-- 加载：骨架屏 -->
    <div v-if="showSkeleton">
      <div class="card"><div class="card-body"><div class="skeleton" style="height: 152px" /></div></div>
      <div class="skeleton" style="height: 32px; width: 420px; margin-top: 16px" />
      <section class="grid grid-4" style="margin-top: 16px">
        <div v-for="i in 4" :key="i" class="card"><div class="card-body"><div class="skeleton" style="height: 248px" /></div></div>
      </section>
    </div>

    <!-- 错误 -->
    <AlertBar v-else-if="error" tone="bad" title="家庭教育内容没能加载出来">
      {{ error }}
      <template #ops>
        <button class="btn btn-sm" type="button" @click="reload">重新加载</button>
      </template>
    </AlertBar>

    <!-- 空态 -->
    <div v-else-if="isEmpty || !data" class="card">
      <EmptyState title="专栏内容还在准备中" desc="名师课堂与育儿专栏上线后，这里会按分类展示文章。">
        <template #action>
          <button class="btn btn-primary" type="button" @click="ui.setState('default')">回到默认状态</button>
        </template>
      </EmptyState>
    </div>

    <template v-else>
      <!-- hero 卡：亲子学习场景位 + 立即观看 -->
      <div class="card card-dark">
        <div class="card-body row row-between hero-body" style="gap: 16px">
          <div class="grow">
            <span class="tag hero-tag">
              <Icon name="video" :size="14" />{{ data.hero.tag }}
            </span>
            <h2 class="text-xl" style="margin-top: 8px; line-height: 1.4">{{ data.hero.title }}</h2>
            <p class="text-xs hero-sub num" style="margin-top: 4px">{{ data.hero.sub }}</p>
            <button class="btn btn-on-dark" type="button" style="margin-top: 16px" @click="watchVideo">
              <Icon name="play" :size="16" />{{ data.hero.actionLabel }}
            </button>
          </div>
          <div class="hero-art">
            <CoverArt :subject="data.hero.art.subject" :label="data.hero.art.label" ratio="4x3" />
          </div>
        </div>
      </div>

      <Chips
        :model-value="chip"
        :options="chipOptions"
        style="margin-top: 16px"
        @update:model-value="pickChip"
      />

      <!-- 文章卡网格 -->
      <section class="grid grid-4" style="margin-top: 16px">
        <div v-for="a in paged" :key="a.id" class="card">
          <div class="card-body">
            <CoverArt :subject="a.cover" :label="a.coverLabel" ratio="16x9" />
            <div class="row row-between" style="margin-top: 16px">
              <span class="tag" :class="'tag-' + a.tag.tone">{{ a.tag.text }}</span>
              <span class="hint">
                <Icon name="eye" :size="14" style="display: inline-block; vertical-align: -2px" />
                <span class="num">{{ a.views }}</span>人已阅
              </span>
            </div>
            <b class="text-sm" style="display: block; margin-top: 8px; line-height: 1.5">{{ a.title }}</b>
            <p class="hint num" style="margin-top: 4px">{{ a.sub }}</p>
            <button
              class="btn btn-sm"
              type="button"
              style="margin-top: 16px"
              :aria-label="'查看详情：' + a.title"
              @click="articleDetail"
            >
              查看详情<Icon name="arrow-r" :size="14" />
            </button>
          </div>
        </div>

        <div v-if="paged.length === 0" class="card filter-empty">
          <FilterEmpty />
        </div>
      </section>

      <!-- 分页 -->
      <div class="pager">
        <span class="hint num">共 {{ filtered.length }} 篇 · 第 {{ page }} / {{ pageCount }} 页</span>
        <div class="pager-pages">
          <button class="pg" type="button" :class="{ 'is-disabled': page === 1 }" aria-label="上一页" @click="setPage(page - 1)">‹</button>
          <button
            v-for="p in pages"
            :key="p"
            class="pg num"
            type="button"
            :class="{ 'is-active': p === page }"
            @click="setPage(p)"
          >{{ p }}</button>
          <button class="pg" type="button" :class="{ 'is-disabled': page === pageCount }" aria-label="下一页" @click="setPage(page + 1)">›</button>
        </div>
        <div class="pager-jump">
          <span class="hint">跳转到</span>
          <input
            v-model.number="jump"
            class="num"
            type="text"
            inputmode="numeric"
            aria-label="跳转页码"
            @change="goJump"
            @keydown.enter="goJump"
          />
          <span class="hint">页</span>
        </div>
      </div>
    </template>
  </div>
</template>

<style scoped>
/* hero 卡：深底上的标签 / 副文 / 按钮（全部取设计令牌，不写色值） */
.hero-tag { background: var(--color-side-line); color: var(--color-surface); }
.hero-sub { color: var(--color-primary-100); }
.btn-on-dark { background: var(--color-surface); border-color: var(--color-surface); color: var(--color-primary-800); }
.btn-on-dark:hover { background: var(--color-primary-50); border-color: var(--color-primary-50); }
.hero-art { width: 200px; flex-shrink: 0; }
.filter-empty { grid-column: 1 / -1; }
@media (max-width: 768px) {
  .hero-body { flex-wrap: wrap; }
  .hero-art { width: 100%; }
}
</style>
