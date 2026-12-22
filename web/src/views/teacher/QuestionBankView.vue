<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useAsync } from '@/composables/useAsync'
import { useUi } from '@/stores/ui'
import { apiPost, newIdempotencyKey } from '@/api/client'
import { useTeacherAi } from './useTeacherAi'
import AiResultModal from './components/AiResultModal.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import Chips from '@/components/common/Chips.vue'
import Modal from '@/components/common/Modal.vue'
import AlertBar from '@/components/common/AlertBar.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import FilterEmpty from '@/components/common/FilterEmpty.vue'
import Icon from '@/components/common/Icon.vue'
import CoverArt from '@/components/art/CoverArt.vue'

const ui = useUi()
const { data, loading, error, reload } = useAsync<any>('/v1/bff/teacher/question-bank')
const { aiState, aiBusy, statusTitle, statusUnavailable, runAi, closeAi } = useTeacherAi()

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

const basketBusy = ref(false)

async function addToBasket(q: any) {
  if (basketBusy.value) return
  if (basket.value.some(function (b: any) { return b.id === q.id })) {
    ui.toast('题目 ' + q.id + ' 已在试题篮中')
    return
  }
  const next = basket.value.concat([{ id: q.id, type: basketType(q.type), difficultyValue: q.difficultyValue }])
  basketBusy.value = true
  try {
    const res = await apiPost<any>('/v1/bff/teacher/question-bank/basket', { basket: next }, newIdempotencyKey('basket'))
    basket.value = res.data && Array.isArray(res.data.basket) ? res.data.basket : next
    ui.toast('已加入试题篮')
  } catch (e: any) {
    ui.toast(e.userMessage || '这次操作没能完成，请稍后再试一次。', 'bad')
  } finally {
    basketBusy.value = false
  }
}

async function clearBasket() {
  if (basketBusy.value) return
  const ok = await ui.confirm(
    '清空后将移除试题篮中的全部 ' + basket.value.length + ' 道题，且无法恢复。',
    '清空试题篮'
  )
  if (!ok) return
  basketBusy.value = true
  try {
    const res = await apiPost<any>('/v1/bff/teacher/question-bank/basket', { basket: [] }, newIdempotencyKey('basket'))
    basket.value = res.data && Array.isArray(res.data.basket) ? res.data.basket : []
    ui.toast('试题篮已清空')
  } catch (e: any) {
    ui.toast(e.userMessage || '这次操作没能完成，请稍后再试一次。', 'bad')
  } finally {
    basketBusy.value = false
  }
}

const generating = ref(false)
async function generatePaper() {
  if (generating.value || basketBusy.value) return
  if (!basket.value.length) {
    ui.toast('试题篮还是空的，先加入几道题吧。', 'warn')
    return
  }
  generating.value = true
  try {
    await apiPost('/v1/bff/teacher/question-bank/paper', {
      ids: basket.value.map(function (b: any) { return b.id }),
      difficulty: avgText.value
    }, newIdempotencyKey('paper'))
    ui.toast('题目校验通过并已记录组卷意向；当前尚未接入可下载试卷文件，可在上方「预览」查看试题篮结构')
  } catch (e: any) {
    ui.toast(e.userMessage || '这次操作没能完成，请稍后再试一次。', 'bad')
  } finally {
    generating.value = false
  }
}

// AI 智能组卷：统一走 ai-services 的 aiChat；未配置 / 降级 / 模拟回复都在弹窗内说明
async function aiPaper() {
  const typeText = type.value === '全部' ? '全部题型' : type.value + '题'
  await runAi({
    title: 'AI 智能组卷',
    prompt: '请按「' + version.value + ' · ' + grade.value + ' · ' + typeText + ' · 难度' + difficulty.value + '」生成一份七年级数学组卷草稿，列出题型分布、题量、难度结构与建议的讲评重点。',
    degradedText: 'AI 智能组卷已停用，可继续手动选题加入试题篮并生成试卷。',
    loadingText: 'AI 正在按当前筛选生成组卷草稿…',
    pageDegraded: isDegraded.value
  })
}

/* ---------- 试题篮预览（前端可直接完成：题型分布 + 难度结构） ---------- */
const previewOpen = ref(false)
function levelOf(v: number): string {
  if (v < 0.4) return '基础'
  if (v <= 0.6) return '中等'
  return '压轴'
}
const basketRows = computed(function () {
  return basket.value.map(function (b: any, i: number) {
    const val = Number(b.difficultyValue || 0)
    return { no: i + 1, id: b.id, type: b.type, level: levelOf(val), difficultyValue: val.toFixed(2) }
  })
})

defineOptions({ name: 'teacher-question-bank-QuestionBankView' })
</script>

<template>
  <div>
    <PageHeader title="题库与组卷" subtitle="海量校本与名校真题库，支持 AI 智能一键组卷" hero hero-theme="data">
      <template #actions>
        <button class="btn btn-primary" type="button" :disabled="aiBusy" :aria-busy="aiBusy ? 'true' : 'false'" @click="aiPaper">
          <Icon name="sparkles" :size="16" />{{ aiBusy ? 'AI 组卷中…' : 'AI 智能组卷' }}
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
      <!-- AI 未配置 / 已停用：页内提示条，不报错；手动选题与组卷仍可用 -->
      <AlertBar v-if="statusUnavailable" tone="info" :title="statusTitle" style="margin-bottom: 16px">
        AI 智能组卷当前不可用，可继续手动选题加入试题篮并生成试卷。
      </AlertBar>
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
                <CoverArt v-if="c.q.figure" ratio="list" label="几何题配图" style="flex-shrink: 0" />
              </div>

              <div class="row row-end" style="margin-top: 12px">
                <button class="btn btn-primary btn-sm" type="button" :disabled="basketBusy" @click="addToBasket(c.q)">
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
              :disabled="basketBusy"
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
                  @click="previewOpen = true"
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
              <button class="btn btn-primary btn-block" type="button" :disabled="generating || basketBusy" @click="generatePaper">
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

    <!-- 试题篮预览：题型与难度结构（前端可直接完成） -->
    <Modal :open="previewOpen" title="试题篮预览" @close="previewOpen = false">
      <div class="row row-between row-wrap" style="gap: 8px">
        <span class="hint">当前试题篮共 <b class="num">{{ basket.length }}</b> 题</span>
        <span class="hint">预计难度 <b class="num">{{ avgText }}</b>（{{ levelText }}）</span>
      </div>
      <div class="table-wrap" style="margin-top: 16px">
        <table class="table">
          <thead>
            <tr>
              <th>序号</th>
              <th>题号</th>
              <th>题型</th>
              <th>预估难度</th>
              <th class="r">难度值</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="b in basketRows" :key="b.id">
              <td class="num">{{ b.no }}</td>
              <td class="num">{{ b.id }}</td>
              <td>{{ b.type }}题</td>
              <td>{{ b.level }}</td>
              <td class="r num">{{ b.difficultyValue }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p class="hint" style="margin-top: 16px">预览展示试题篮的题型与难度结构；完整题干与排版在生成试卷后查看。</p>
      <template #foot>
        <button class="btn" type="button" @click="previewOpen = false">关闭</button>
      </template>
    </Modal>

    <AiResultModal
      :open="aiState.open"
      :title="aiState.title"
      :mode="aiState.mode"
      :reply="aiState.reply"
      :simulated="aiState.simulated"
      :message="aiState.message"
      :degraded-text="aiState.degradedText"
      :loading-text="aiState.loadingText"
      @close="closeAi"
    />
  </div>
</template>
