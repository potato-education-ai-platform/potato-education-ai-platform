<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useAsync } from '@/composables/useAsync'
import { useSession } from '@/stores/session'
import { useUi } from '@/stores/ui'
import { readLocal, writeLocal } from '@/utils/localStore'
import PageHeader from '@/components/common/PageHeader.vue'
import Chips from '@/components/common/Chips.vue'
import AlertBar from '@/components/common/AlertBar.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import FilterEmpty from '@/components/common/FilterEmpty.vue'
import Modal from '@/components/common/Modal.vue'
import Icon from '@/components/common/Icon.vue'
import CoverArt from '@/components/art/CoverArt.vue'
import { educationArticles as fallbackArticles, educationChips as fallbackChips, educationHero as fallbackHero } from './educationContent'
import { EDUCATION_READ_KEY } from './parentLocal'

const router = useRouter()
const session = useSession()
const ui = useUi()

// 家庭教育内容与具体孩子无关，不带 childId 参数；但仍需家长账号下至少有一个已确认孩子才展示
const { data, loading, error, reload } = useAsync<any>('/v1/bff/parent/education')

const noChild = computed(function () { return !session.child })
const showSkeleton = computed(function () { return !noChild.value && !error.value && loading.value && !data.value })

// 接口内容为空或不可用时使用内置完整专栏内容，保证始终有可读文章
const fallbackData = { hero: fallbackHero, chips: fallbackChips, articles: fallbackArticles, pageSize: 4 }
const viewData = computed(function () {
  const d = data.value
  if (d && !d.empty && Array.isArray(d.articles) && d.articles.length) {
    return {
      hero: d.hero || fallbackHero,
      chips: Array.isArray(d.chips) && d.chips.length ? d.chips : fallbackChips,
      articles: d.articles,
      pageSize: typeof d.pageSize === 'number' && d.pageSize > 0 ? d.pageSize : 4
    }
  }
  return fallbackData
})

const contentEmpty = computed(function () {
  const d = data.value
  return !!(d && d.empty && d.reason === 'education-content-not-connected')
})

const chip = ref('all')
const page = ref(1)
const jump = ref(1)

// 已读记录：本地持久化，卡片与详情显示已读状态
const storedRead = readLocal<string[]>(EDUCATION_READ_KEY, [])
const readIds = ref<string[]>(Array.isArray(storedRead) ? storedRead.filter(function (x) { return typeof x === 'string' }) : [])
const readSet = computed(function () { return new Set(readIds.value) })
function isRead(id: string): boolean { return readSet.value.has(id) }
function recordRead(id: string) {
  if (!id || readSet.value.has(id)) return
  const next = readIds.value.concat([id])
  readIds.value = next
  writeLocal(EDUCATION_READ_KEY, next)
}

// chips 计数
const chipOptions = computed(function () {
  const list = viewData.value.chips || []
  const articles = viewData.value.articles || []
  return list.map(function (c: any) {
    const count = c.key === 'all'
      ? articles.length
      : articles.filter(function (a: any) { return a.category === c.key }).length
    return { key: c.key, label: c.label, count: count }
  })
})

// 列表筛选用 computed 过滤；筛选结果为空时渲染 FilterEmpty
const filtered = computed(function () {
  const articles = viewData.value.articles || []
  if (chip.value === 'all') return articles
  return articles.filter(function (a: any) { return a.category === chip.value })
})

const pageSize = computed(function () { return viewData.value.pageSize || 4 })
const pageCount = computed(function () {
  return Math.max(1, Math.ceil(filtered.value.length / pageSize.value))
})
const paged = computed(function () {
  const size = pageSize.value
  const maxPage = pageCount.value
  const safePage = Math.min(Math.max(1, page.value), maxPage)
  const start = (safePage - 1) * size
  return filtered.value.slice(start, start + size)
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

// ---- 文章详情弹窗（展示标题、封面、分类、作者来源、阅读时长与正文；可 Esc/关闭并归还焦点）----
const articleOpen = ref(false)
const activeArticle = ref<any | null>(null)
let articleTrigger: HTMLElement | null = null

function openArticle(a: any, e?: Event) {
  if (e && e.currentTarget instanceof HTMLElement) articleTrigger = e.currentTarget
  recordRead(a.id)
  activeArticle.value = a
  articleOpen.value = true
}
function openRecommended(e?: Event) {
  const hero: any = viewData.value.hero || fallbackHero
  const articles = viewData.value.articles || []
  const target = articles.find(function (a: any) { return a.id === (hero && hero.articleId) }) || articles[0]
  if (target) openArticle(target, e)
}
function closeArticle() {
  articleOpen.value = false
}
watch(articleOpen, function (open) {
  if (open) return
  nextTick(function () {
    if (articleTrigger && articleTrigger.isConnected) articleTrigger.focus()
    articleTrigger = null
  })
})
function goChildren() {
  router.push('/parent/children')
}
const articleParagraphs = computed(function () {
  const a = activeArticle.value
  if (!a) return []
  if (Array.isArray(a.content) && a.content.length) return a.content
  return [a.sub].filter(Boolean)
})

defineOptions({ name: 'parent-education-EducationView' })
</script>

<template>
  <div>
    <PageHeader title="家庭教育" subtitle="科学育儿指南、青春期沟通与亲子共读课堂" hero hero-theme="campus">
      <template #icon>
        <Icon name="book-open" :size="24" style="color: var(--color-primary)" />
      </template>
      <template #actions>
      </template>
    </PageHeader>

    <!-- 未确认孩子：统一空态，不展示内容 -->
    <div v-if="noChild" class="card">
      <EmptyState title="还没有已确认的孩子" desc="请先到孩子管理绑定孩子并等待学校确认，确认后可以查看家庭教育内容。">
        <template #action>
          <button class="btn btn-primary" type="button" @click="goChildren">去孩子管理</button>
        </template>
      </EmptyState>
    </div>

    <template v-else>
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

    <div v-else-if="contentEmpty" class="card">
      <EmptyState title="家庭教育内容尚未接入" desc="当前没有真实的运营文章数据源；未展示内置演示文章、虚构作者或阅读量。后续接入内容运营后可在这里查看真实专栏。" />
    </div>

    <template v-else>
      <!-- hero 卡：本期推荐 + 开始阅读 -->
      <div class="card card-dark">
        <div class="card-body row row-between hero-body" style="gap: 16px">
          <div class="grow hero-copy">
            <span class="tag hero-tag">
              <Icon name="book-open" :size="14" />{{ viewData.hero.tag }}
            </span>
            <h2 class="text-xl" style="margin-top: 8px; line-height: 1.4">{{ viewData.hero.title }}</h2>
            <p class="text-xs hero-sub" style="margin-top: 4px; white-space: normal; overflow-wrap: anywhere">{{ viewData.hero.sub }}</p>
            <button class="btn btn-on-dark" type="button" style="margin-top: 16px" @click="openRecommended($event)">
              <Icon name="book-open" :size="16" />{{ viewData.hero.actionLabel }}
            </button>
          </div>
          <div class="hero-art">
            <CoverArt :subject="viewData.hero.art.subject" :label="viewData.hero.art.label" ratio="4x3" />
          </div>
        </div>
      </div>

      <div class="row row-between row-wrap" style="margin-top: 16px; gap: 8px">
        <Chips
          :model-value="chip"
          :options="chipOptions"
          @update:model-value="pickChip"
        />
        <span class="hint num edu-read-count">已读 {{ readIds.length }} / {{ viewData.articles.length }} 篇</span>
      </div>

      <!-- 文章卡网格 -->
      <section class="grid grid-4" style="margin-top: 16px">
        <div v-for="a in paged" :key="a.id" class="card article-card">
          <div class="card-body">
            <CoverArt :subject="a.cover" :label="a.coverLabel" ratio="16x9" />
            <div class="row row-between" style="margin-top: 16px">
              <span class="row row-wrap" style="gap: 8px">
                <span class="tag" :class="'tag-' + a.tag.tone">{{ a.tag.text }}</span>
                <span v-if="isRead(a.id)" class="tag tag-ok">已读</span>
              </span>
              <span class="hint">
                <Icon name="eye" :size="14" style="display: inline-block; vertical-align: -2px" />
                <span class="num">{{ a.views }}</span>人已阅
              </span>
            </div>
            <b class="text-sm article-title" style="display: block; margin-top: 8px; line-height: 1.5">{{ a.title }}</b>
            <p class="hint" style="margin-top: 4px; white-space: normal; overflow-wrap: anywhere">{{ a.sub }}</p>
            <p class="hint article-meta">{{ a.readMinutes ? '阅读约 ' + a.readMinutes + ' 分钟' : '家庭教育专栏' }}<span v-if="a.author"> · {{ a.author }}</span></p>
            <button
              class="btn btn-sm article-open"
              type="button"
              style="margin-top: 12px"
              :aria-label="'查看详情：' + a.title"
              @click="openArticle(a, $event)"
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
            :aria-current="p === page ? 'page' : undefined"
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
    </template>

    <!-- 文章详情弹窗：支持键盘关闭并归还焦点 -->
    <Modal :open="articleOpen" :title="activeArticle ? activeArticle.title : '文章详情'" size="md" @close="closeArticle">
      <article v-if="activeArticle" class="article-detail">
        <div class="article-cover">
          <CoverArt :subject="activeArticle.cover" :label="activeArticle.coverLabel" ratio="16x9" />
        </div>
        <div class="row row-wrap" style="gap: 8px; margin-top: 16px">
          <span class="tag" :class="'tag-' + activeArticle.tag.tone">{{ activeArticle.tag.text }}</span>
          <span class="hint">家庭教育专栏</span>
          <span v-if="isRead(activeArticle.id)" class="tag tag-ok">已读</span>
          <span class="hint num" style="margin-left: auto">
            <Icon name="eye" :size="14" style="display: inline-block; vertical-align: -2px" />
            {{ activeArticle.views }} 人已阅
          </span>
        </div>
        <p class="article-sub">{{ activeArticle.sub }}</p>
        <p class="hint article-byline num">
          <span v-if="activeArticle.author">{{ activeArticle.author }}</span>
          <span v-if="activeArticle.author && activeArticle.source"> · </span>
          <span v-if="activeArticle.source">{{ activeArticle.source }}</span>
          <span v-if="activeArticle.readMinutes"> · 阅读约 {{ activeArticle.readMinutes }} 分钟</span>
        </p>
        <div class="article-body">
          <p v-for="(para, i) in articleParagraphs" :key="i" class="num">{{ para }}</p>
        </div>
      </article>
      <template #foot>
        <button class="btn btn-primary" type="button" @click="closeArticle">关闭</button>
      </template>
    </Modal>
  </div>
</template>

<style scoped>
/* hero 卡：深底上的标签 / 副文 / 按钮（全部取设计令牌，不写色值） */
.hero-tag { background: var(--color-side-line); color: var(--color-surface); }
.hero-sub { color: var(--color-primary-100); white-space: normal; overflow-wrap: anywhere; }
.hero-copy { min-width: 0; }
.btn-on-dark { background: var(--color-surface); border-color: var(--color-surface); color: var(--color-primary-800); min-height: 44px; }
.btn-on-dark:hover { background: var(--color-primary-50); border-color: var(--color-primary-50); }
.hero-art { width: 200px; flex-shrink: 0; }
.filter-empty { grid-column: 1 / -1; }
.edu-read-count { white-space: nowrap; }
.article-card .card-body { display: flex; flex-direction: column; min-width: 0; }
.article-title { overflow-wrap: anywhere; }
.article-meta { margin-top: 6px; overflow-wrap: anywhere; }
.article-open { min-height: 44px; align-self: flex-start; }
.article-cover { border-radius: 12px; overflow: hidden; }
.article-sub { margin: 16px 0 0; font-size: 14px; line-height: 1.7; color: var(--color-ink-2); overflow-wrap: anywhere; }
.article-byline { margin-top: 8px; overflow-wrap: anywhere; }
.article-body { margin-top: 16px; display: flex; flex-direction: column; gap: 16px; }
.article-body p { margin: 0; font-size: 14px; line-height: 1.8; color: var(--color-ink); white-space: normal; overflow-wrap: anywhere; }
@media (max-width: 768px) {
  .hero-body { flex-wrap: wrap; }
  .hero-art { width: 100%; }
  .edu-read-count { width: 100%; }
}
</style>
