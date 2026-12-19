<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useAsync } from '@/composables/useAsync'
import { useUi } from '@/stores/ui'
import { apiPost } from '@/api/client'
import PageHeader from '@/components/common/PageHeader.vue'
import Chips from '@/components/common/Chips.vue'
import AlertBar from '@/components/common/AlertBar.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import FilterEmpty from '@/components/common/FilterEmpty.vue'
import Icon from '@/components/common/Icon.vue'
import CoverArt from '@/components/art/CoverArt.vue'

const ui = useUi()
const { data, loading, error, reload } = useAsync<any>('/v1/teacher/question-bank')

// 本地可写副本：加入试题篮 / 清空 / 生成试卷都直接更新它
const questions = ref<any[]>([])
const basket = ref<any[]>([])
const last = ref<any>(null)
watch(data, function (v) {
  if (!v) return
  last.value = v
  questions.value = v.questions.map(function (q: any) { return Object.assign({}, q) })
  basket.value = v.basket.map(function (b: any) { return Object.assign({}, b) })
})
const view = computed(function () { return data.value || last.value })
const showSkeleton = computed(function () { return loading.value && !view.value })

const isEmpty = computed(function () { return ui.state === 'empty' })
const isDegraded = computed(function () { return ui.state === 'degraded' })

/* ---------- 筛选：版本 / 年级 / 题型 / 难度 / 关键词 / 排序（全部 computed） ---------- */
const version = ref('人教版')
const grade = ref('七年级')
const type = ref('全部')
const difficulty = ref('中等')
const sort = ref('used')
const keyword = ref('')

function toOptions(list: string[]) {
  return (list || []).map(function (x: string) { return { key: x, label: x } })
}
const versionOptions = computed(function () { return toOptions(view.value && view.value.versions) })
const gradeOptions = computed(function () { return toOptions(view.value && view.value.grades) })
const typeOptions = computed(function () { return toOptions(view.value && view.value.types) })
const difficultyOptions = computed(function () { return toOptions(view.value && view.value.difficulties) })

// 题型 chips 的「选择」对应 type === '单选'
function typeKey(label: string): string {
  return label === '选择' ? '单选' : label
}

const filtered = computed(function () {
  const kw = keyword.value.trim().toLowerCase()
  const list = questions.value.filter(function (q: any) {
    if (version.value !== '全部' && q.version !== version.value) return false
    if (grade.value !== '全部' && q.grade !== grade.value) return false
    if (type.value !== '全部' && typeKey(type.value) !== q.type) return false
    if (difficulty.value !== '全部' && q.difficulty !== difficulty.value) return false
    if (kw) {
      const hit = String(q.stem).toLowerCase().indexOf(kw) >= 0 ||
        String(q.id).indexOf(kw) >= 0 ||
        (q.tags || []).some(function (t: string) { return String(t).toLowerCase().indexOf(kw) >= 0 })
      if (!hit) return false
    }
    return true
  })
  const sorted = list.slice()
  if (sort.value === 'new') {
    sorted.sort(function (a: any, b: any) { return b.no - a.no })
  } else if (sort.value === 'easy') {
    sorted.sort(function (a: any, b: any) { return a.difficultyValue - b.difficultyValue })
  } else {
    sorted.sort(function (a: any, b: any) { return b.used - a.used })
  }
  return sorted
})

function resetFilters() {
  version.value = (view.value && view.value.versions && view.value.versions[0]) || '人教版'
  grade.value = (view.value && view.value.grades && view.value.grades[0]) || '七年级'
  type.value = '全部'
  difficulty.value = '全部'
  sort.value = (view.value && view.value.sortOptions && view.value.sortOptions[0].key) || 'used'
  keyword.value = ''
  ui.toast('已重置筛选')
}

/* ---------- 题干：按 formulas 片段切分，命中片段包 .formula ---------- */
interface StemSeg { text: string; formula: boolean }
function buildSegments(stem: string, formulas: string[]): StemSeg[] {
  const text = String(stem || '')
  const hits: { start: number; end: number }[] = []
  const list = (formulas || []).filter(Boolean).slice().sort(function (a, b) { return b.length - a.length })
  list.forEach(function (f: string) {
    let from = 0
    while (from < text.length) {
      const i = text.indexOf(f, from)
      if (i < 0) break
      hits.push({ start: i, end: i + f.length })
      from = i + f.length
    }
  })
  hits.sort(function (a, b) { return a.start - b.start || (b.end - b.start) - (a.end - a.start) })
  const segs: StemSeg[] = []
  let pos = 0
  hits.forEach(function (h) {
    if (h.start < pos) return
    if (h.start > pos) segs.push({ text: text.slice(pos, h.start), formula: false })
    segs.push({ text: text.slice(h.start, h.end), formula: true })
    pos = h.end
  })
  if (pos < text.length) segs.push({ text: text.slice(pos), formula: false })
  return segs
}

const cards = computed(function () {
  return filtered.value.map(function (q: any) {
    return { q: q, segs: buildSegments(q.stem, q.formulas) }
  })
})

/* ---------- 试题篮 ---------- */
function basketType(t: string): string {
  return t === '单选' || t === '填空' ? t : '解答'
}
const distribution = computed(function () {
  const order = [
    { type: '单选', cls: '' },
    { type: '填空', cls: 'dot-muted' },
    { type: '解答', cls: 'dot-warn' }
  ]
  return order.map(function (o) {
    return {
      type: o.type,
      cls: o.cls,
      count: basket.value.filter(function (b: any) { return b.type === o.type }).length
    }
  })
})
const avg = computed(function () {
  if (!basket.value.length) return 0
  const sum = basket.value.reduce(function (s: number, b: any) { return s + Number(b.difficultyValue || 0) }, 0)
  return sum / basket.value.length
})
const avgText = computed(function () { return avg.value.toFixed(2) })
const avgPercent = computed(function () { return Math.round(avg.value * 100) })
// 示例数据：难度档位阈值按 difficultyValue 粗分（基础 < 0.4 ≤ 中等 ≤ 0.6 < 压轴）
const levelText = computed(function () {
  if (avg.value < 0.4) return '基础'
  if (avg.value <= 0.6) return '中等'
  return '压轴'
})

function addToBasket(q: any) {
  if (basket.value.some(function (b: any) { return b.id === q.id })) {
    ui.toast('题目 ' + q.id + ' 已在试题篮中')
    return
  }
  basket.value.push({ id: q.id, type: basketType(q.type), difficultyValue: q.difficultyValue })
  ui.toast('已加入试题篮')
}

async function clearBasket() {
  const ok = await ui.confirm(
    '清空后将移除试题篮中的全部 ' + basket.value.length + ' 道题，且无法恢复。',
    '清空试题篮'
  )
  if (!ok) return
  basket.value = []
  ui.toast('试题篮已清空')
}

const generating = ref(false)
async function generatePaper() {
  if (!basket.value.length) {
    ui.toast('试题篮还是空的，先加入几道题吧。', 'warn')
    return
  }
  generating.value = true
  try {
    await apiPost('/v1/teacher/question-bank/paper', {
      ids: basket.value.map(function (b: any) { return b.id }),
      difficulty: avgText.value
    })
    ui.toast('试卷已生成，可进入编辑')
  } catch (e: any) {
    ui.toast(e.userMessage || '这次操作没能完成，请稍后再试一次。', 'bad')
  } finally {
    generating.value = false
  }
}

function aiPaper() {
  if (isDegraded.value) {
    ui.toast('智能讲解暂不可用', 'warn')
    return
  }
  ui.toast('AI 已按当前筛选生成组卷草稿（演示）')
}

function todo(label: string) {
  ui.toast('「' + label + '」正在准备中，请先体验其他功能。', 'warn')
}

defineOptions({ name: 'teacher-question-bank-QuestionBankView' })
</script>

<template>
  <div>
    <PageHeader title="题库与组卷" subtitle="海量校本与名校真题库，支持 AI 智能一键组卷" hero hero-theme="data">
      <template #actions>
        <span class="tag tag-outline">演示数据</span>
        <button class="btn btn-primary" type="button" @click="aiPaper">
          <Icon name="sparkles" :size="16" />AI 智能组卷
        </button>
      </template>
    </PageHeader>

    <!-- 加载：骨架尺寸与真实内容一致 -->
    <template v-if="showSkeleton">
      <section class="card">
        <div class="card-body">
          <div class="skeleton" style="height: 32px" />
          <div class="skeleton" style="height: 32px; margin-top: 12px" />
        </div>
      </section>
      <section class="layout-main-side" style="margin-top: 16px">
        <div class="grid grid-2">
          <div v-for="i in 4" :key="i" class="card">
            <div class="card-body"><div class="skeleton" style="height: 168px" /></div>
          </div>
        </div>
        <div class="card">
          <div class="card-head"><div class="skeleton" style="height: 20px; width: 40%" /></div>
          <div class="card-body"><div class="skeleton" style="height: 200px" /></div>
        </div>
      </section>
    </template>

    <AlertBar v-else-if="error" tone="bad" title="题库没能加载出来">
      {{ error }}
      <template #ops><button class="btn btn-sm" type="button" @click="reload">重新加载</button></template>
    </AlertBar>

    <template v-else-if="view">
      <AlertBar v-if="isDegraded" tone="warn" title="智能讲解暂不可用">
        AI 智能组卷已停用，可继续手动选题加入试题篮并生成试卷。
      </AlertBar>

      <!-- 筛选区 -->
      <section class="card" :style="isDegraded ? 'margin-top: 16px' : ''">
        <div class="card-body">
          <div class="row row-between row-wrap" style="gap: 12px 24px">
            <div class="row row-wrap" style="gap: 8px">
              <span class="section-label" style="width: 64px">教材版本</span>
              <Chips v-model="version" :options="versionOptions" />
            </div>
            <div class="row row-wrap" style="gap: 8px">
              <span class="section-label" style="width: 64px">年级</span>
              <Chips v-model="grade" :options="gradeOptions" />
            </div>
            <div class="row row-wrap" style="gap: 8px; margin-left: auto">
              <select v-model="sort" class="select" style="width: auto" aria-label="排序">
                <option v-for="s in view.sortOptions" :key="s.key" :value="s.key">{{ s.label }}</option>
              </select>
              <input
                v-model="keyword"
                class="input"
                type="search"
                placeholder="搜索题目、知识点…"
                aria-label="搜索题目"
                style="width: 200px; max-width: 100%"
              />
            </div>
          </div>

          <div class="row row-between row-wrap" style="gap: 12px 24px; margin-top: 12px">
            <div class="row row-wrap" style="gap: 8px">
              <span class="section-label" style="width: 64px">题型</span>
              <Chips v-model="type" :options="typeOptions" />
            </div>
            <div class="row row-wrap" style="gap: 8px">
              <span class="section-label" style="width: 64px">难度</span>
              <Chips v-model="difficulty" :options="difficultyOptions" />
            </div>
          </div>
        </div>
      </section>

      <!-- 空态 -->
      <div v-if="isEmpty || !questions.length" class="card" style="margin-top: 16px">
        <EmptyState title="题库里还没有题目" desc="题库同步完成后，试题卡会显示在这里，可以先看看其他班级或教材版本。">
          <template #action>
            <button class="btn btn-primary" type="button" @click="reload">重新加载</button>
          </template>
        </EmptyState>
      </div>

      <section v-else class="layout-main-side" style="margin-top: 16px">
        <!-- 主区：试题卡 -->
        <div v-if="cards.length" class="grid grid-2">
          <article v-for="c in cards" :key="c.q.id" class="card">
            <div class="card-body">
              <div class="row row-between row-wrap" style="gap: 8px">
                <div class="row row-wrap" style="gap: 8px">
                  <span class="hint">题目 ID</span>
                  <b class="num">{{ c.q.id }}</b>
                  <span class="tag">{{ c.q.type }}题</span>
                </div>
                <div class="row row-wrap" style="gap: 8px">
                  <span class="tag tag-warn">难度：{{ c.q.difficulty }}</span>
                  <span class="hint">使用 <span class="num">{{ c.q.used }}</span> 次</span>
                </div>
              </div>

              <div class="row row-start" style="gap: 16px; margin-top: 12px">
                <div class="grow">
                  <p>
                    <span class="num">{{ c.q.no }}. </span>
                    <template v-for="(seg, i) in c.segs" :key="i">
                      <span v-if="seg.formula" class="formula">{{ seg.text }}</span>
                      <template v-else>{{ seg.text }}</template>
                    </template>
                  </p>
                  <div class="row row-wrap" style="gap: 8px; margin-top: 12px">
                    <span v-for="t in c.q.tags" :key="t" class="tag tag-outline">{{ t }}</span>
                  </div>
                </div>
                <CoverArt v-if="c.q.figure" ratio="list" label="几何图位" style="flex-shrink: 0" />
              </div>

              <div class="row row-end" style="margin-top: 12px">
                <button class="btn btn-primary btn-sm" type="button" @click="addToBasket(c.q)">
                  <Icon name="plus" :size="14" />加入试题篮
                </button>
              </div>
            </div>
          </article>
        </div>
        <div v-else class="card">
          <FilterEmpty text="当前筛选条件下没有题目，可以调整版本、年级、题型或难度。" />
          <div class="row row-end" style="padding: 0 16px 16px">
            <button class="btn btn-sm" type="button" @click="resetFilters">重置筛选</button>
          </div>
        </div>

        <!-- 侧栏：试题篮 -->
        <aside class="card">
          <div class="card-head">
            <h3>试题篮</h3>
            <span class="badge num">{{ basket.length }}</span>
            <button
              v-if="basket.length"
              class="more"
              type="button"
              style="background: none; border: 0; cursor: pointer"
              @click="clearBasket"
            >
              <Icon name="trash" :size="14" />清空
            </button>
          </div>

          <template v-if="basket.length">
            <div class="card-body">
              <div class="row row-between">
                <span class="section-label">题型分布</span>
                <button
                  type="button"
                  class="hint"
                  style="background: none; border: 0; cursor: pointer; color: var(--color-primary)"
                  @click="todo('试题篮预览')"
                >预览</button>
              </div>
              <div
                v-for="d in distribution"
                :key="d.type"
                class="row row-between"
                style="margin-top: 8px"
              >
                <span class="row" style="gap: 8px">
                  <span class="dot" :class="d.cls" />{{ d.type }}
                </span>
                <span class="hint num">{{ d.count }} 题</span>
              </div>

              <div class="divider" />

              <div class="row row-between">
                <span class="hint">预计难度</span>
                <b>{{ levelText }}（<span class="num">{{ avgText }}</span>）</b>
              </div>
              <div class="prog prog-thin" style="margin-top: 8px">
                <i :style="{ '--v': avgPercent }" />
              </div>
            </div>
            <div class="card-foot">
              <button class="btn btn-primary btn-block" type="button" :disabled="generating" @click="generatePaper">
                {{ generating ? '正在生成…' : '生成试卷' }}<Icon name="chev-r" :size="14" />
              </button>
            </div>
          </template>

          <div v-else class="card-body">
            <EmptyState title="试题篮是空的" desc="在左侧试题卡点「加入试题篮」开始组卷，或先重置筛选看看全部题目。">
              <template #action>
                <button class="btn btn-sm" type="button" @click="resetFilters">重置筛选</button>
              </template>
            </EmptyState>
          </div>
        </aside>
      </section>
    </template>
  </div>
</template>
