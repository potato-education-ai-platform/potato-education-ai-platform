<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useAsync } from '@/composables/useAsync'
import { useUi } from '@/stores/ui'
import { normalizeHomeworkQuestions } from '@/utils/homework'
import type { StatItem } from '@/types'
import PageHeader from '@/components/common/PageHeader.vue'
import StatCard from '@/components/common/StatCard.vue'
import Chips from '@/components/common/Chips.vue'
import Tabs from '@/components/common/Tabs.vue'
import AlertBar from '@/components/common/AlertBar.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import FilterEmpty from '@/components/common/FilterEmpty.vue'
import Icon from '@/components/common/Icon.vue'

// 学生作业列表：待完成 / 已提交 / 已批改 / 在线考试（诚实边界）。
// 数据读取自 GET /v1/bff/student/homework；提交、回执、结果统一落在 /student/homework/submit。
const router = useRouter()
const ui = useUi()
const { data, loading, error, reload } = useAsync<any>('/v1/bff/student/homework')

const subject = ref('all')
const sort = ref('default')
const tab = ref('todo')
const page = ref(1)
const pageSize = 4
const jump = ref<number | string>(1)

function isObj(v: unknown): v is Record<string, any> {
  return !!v && typeof v === 'object' && !Array.isArray(v)
}
function textOf(v: unknown, fallback = ''): string {
  if (typeof v === 'string') return v.trim() ? v.trim() : fallback
  if (typeof v === 'number' && Number.isFinite(v)) return String(v)
  return fallback
}
function objList(v: unknown): any[] {
  return Array.isArray(v) ? v.filter(isObj) : []
}

/* ---------- 加载失败：接口错误与演示控制台「错误」共用同一套提示 ---------- */
const showError = computed(function () { return !!error.value || ui.state === 'error' })
function retryLoad() {
  if (ui.state === 'error') ui.setState('default')
  reload()
}

/* ---------- 数据源与筛选选项（字段缺失安全兜底） ---------- */
// 演示控制台「空」按数据场景模拟接口返回待完成为空（todo: []），而不是用空态卡盖住列表；
// 空态的唯一判据仍是 todoCount === 0，统计卡、Tab、筛选与分页随之同源变化。
const todoSource = computed<any[]>(function () {
  if (!data.value) return []
  if (ui.state === 'empty') return []
  return objList(data.value.todo)
})
const submittedList = computed<any[]>(function () {
  return data.value ? objList(data.value.submitted) : []
})
const gradedList = computed<any[]>(function () {
  return data.value ? objList(data.value.graded) : []
})
const todoCount = computed(function () { return todoSource.value.length })
const urgentCount = computed(function () {
  return todoSource.value.filter(function (h: any) { return h.urgent === true }).length
})

const subjectOptions = computed(function () {
  const raw = data.value && Array.isArray(data.value.subjects) ? data.value.subjects.filter(isObj) : []
  const list = raw.map(function (s: any) {
    return { key: textOf(s.key, 'all'), label: textOf(s.label, '全部科目') }
  })
  if (!list.some(function (s: any) { return s.key === 'all' })) list.unshift({ key: 'all', label: '全部科目' })
  return list
})
const sortOptions = computed(function () {
  const raw = data.value && Array.isArray(data.value.sorts) ? data.value.sorts.filter(isObj) : []
  const list = raw.map(function (s: any) {
    return { key: textOf(s.key, 'default'), label: textOf(s.label, '综合排序') }
  })
  // sorts 缺 default 时本地补「综合排序」，保持默认排序选项可见且选中
  if (!list.some(function (s: any) { return s.key === 'default' })) list.unshift({ key: 'default', label: '综合排序' })
  return list
})
watch(subjectOptions, function (opts) {
  if (!opts.some(function (o: any) { return o.key === subject.value })) subject.value = 'all'
})
watch(sortOptions, function (opts) {
  if (!opts.some(function (o: any) { return o.key === sort.value })) sort.value = 'default'
})

const stats = computed<StatItem[]>(function () {
  const raw = data.value && Array.isArray(data.value.stats) ? data.value.stats.filter(isObj) : []
  const list: StatItem[] = raw.length
    ? raw.map(function (s: any) {
      const item: StatItem = {
        label: textOf(s.label, '统计'),
        value: textOf(s.value, '0'),
        icon: textOf(s.icon, 'clipboard')
      }
      const unit = textOf(s.unit)
      if (unit) item.unit = unit
      if (s.trend === 'up' || s.trend === 'down' || s.trend === 'flat') item.trend = s.trend
      const trendText = textOf(s.trendText)
      if (trendText) item.trendText = trendText
      if (s.dark === true) item.dark = true
      return item
    })
    : [
      { label: '待完成', value: String(todoCount.value), unit: '份', icon: 'clipboard' },
      { label: '已提交', value: String(submittedList.value.length), unit: '份', icon: 'send' },
      { label: '已批改', value: String(gradedList.value.length), unit: '份', icon: 'check-circle' },
      { label: '即将截止', value: String(urgentCount.value), unit: '份', icon: 'clock' }
    ]
  return list.map(function (s: StatItem) {
    if (s.label === '待完成') return { ...s, value: String(todoCount.value) }
    if (s.label === '即将截止') return { ...s, value: String(urgentCount.value) }
    return s
  })
})
const tabs = computed(function () {
  return [
    { key: 'todo', label: '待完成', count: todoCount.value },
    { key: 'submitted', label: '已提交' },
    { key: 'graded', label: '已批改' },
    { key: 'exam', label: '在线考试' }
  ]
})

/* ---------- 排序：综合排序保持原序；最近发布按发布日期降序；截止时间优先 ---------- */
function parseMonthDay(text: string): number {
  const m = /^(\d{1,2})-(\d{1,2})$/.exec(String(text || '').trim())
  return m ? Number(m[1]) * 100 + Number(m[2]) : NaN
}
// 排序键：[分组, 组内升序值]。限时作业（urgent / countdown>0）最先，其次今天、明天、后天、具体日期；
// 解析失败的排在最后并保持原顺序（同一截止时间也保持原顺序）。
function deadlineOrder(h: any): [number, number] {
  const sec = Number(h.countdown)
  if (h.urgent === true || (Number.isFinite(sec) && sec > 0)) {
    return [0, Number.isFinite(sec) ? Math.max(0, sec) : 0]
  }
  const raw = String(h.deadline || '').trim()
  let m = /^(今天|明天|后天)\s*(\d{1,2})[:：](\d{2})$/.exec(raw)
  if (m) {
    const day = m[1] === '今天' ? 0 : m[1] === '明天' ? 1 : 2
    return [1 + day, Number(m[2]) * 60 + Number(m[3])]
  }
  m = /^(\d{1,2})-(\d{1,2})(?:\s+(\d{1,2})[:：](\d{2}))?$/.exec(raw)
  if (m) {
    const minutes = m[3] !== undefined ? Number(m[3]) * 60 + Number(m[4]) : 23 * 60 + 59
    return [4, (Number(m[1]) * 31 + Number(m[2])) * 1440 + minutes]
  }
  return [5, 0]
}
const sortedTodo = computed<any[]>(function () {
  const list = todoSource.value.filter(function (h: any) {
    return subject.value === 'all' || h.subjectKey === subject.value
  })
  const indexed = list.map(function (h: any, i: number) { return { h: h, i: i } })
  if (sort.value === 'newest') {
    indexed.sort(function (a, b) {
      const ka = parseMonthDay(a.h.publish)
      const kb = parseMonthDay(b.h.publish)
      const va = Number.isNaN(ka) ? -Infinity : ka
      const vb = Number.isNaN(kb) ? -Infinity : kb
      if (va !== vb) return vb - va
      return a.i - b.i
    })
  } else if (sort.value === 'deadline') {
    indexed.sort(function (a, b) {
      const ka = deadlineOrder(a.h)
      const kb = deadlineOrder(b.h)
      return ka[0] - kb[0] || ka[1] - kb[1] || a.i - b.i
    })
  }
  return indexed.map(function (x) { return x.h })
})
const total = computed(function () { return sortedTodo.value.length })
const pages = computed(function () { return Math.max(1, Math.ceil(total.value / pageSize)) })
const pagedTodo = computed<any[]>(function () {
  const start = (page.value - 1) * pageSize
  return sortedTodo.value.slice(start, start + pageSize)
})

/* ---------- 分页：换筛选 / 排序 / Tab 回第 1 页；越界自动收回；跳页 clamp 到 1..pages ---------- */
function resetPaging() { page.value = 1; jump.value = 1 }
watch([subject, sort, tab], resetPaging)
watch(pages, function (n) {
  if (page.value > n) { page.value = n; jump.value = n }
  if (page.value < 1) { page.value = 1; jump.value = 1 }
})
watch(page, function (p) { jump.value = p })
function goPage(n: number) {
  const raw = Math.trunc(Number(n))
  const p = Number.isFinite(raw) ? Math.min(pages.value, Math.max(1, raw)) : 1
  page.value = p
  jump.value = p
}
function applyJump() {
  const text = String(jump.value === null || jump.value === undefined ? '' : jump.value).trim()
  const num = Number(text)
  if (text === '' || !Number.isFinite(num)) { jump.value = page.value; return }
  goPage(Math.trunc(num))
}

/* ---------- 每条限时作业按自己的截止时间 / 剩余秒数独立计时 ---------- */
// 只对限时作业（urgent 或 countdown > 0）计时：截止文案带时刻（如「今天 18:00」）时以该时刻为准，
// 这样倒计时与「今天 18:00」始终一致；无时刻时用本条 countdown 首次落盘的绝对到期时间。
// 绝对到期时间写入 localStorage，刷新 / 重开不重置；已截止的只是到期的那一条。
const now = ref<number>(Date.now())
let clock: number | undefined
onMounted(function () {
  clock = window.setInterval(function () { now.value = Date.now() }, 1000)
})
onUnmounted(function () {
  if (clock !== undefined) window.clearInterval(clock)
})
const DUE_KEY_PREFIX = 'mpe-hw-due-'
const DUE_STALE_MS = 24 * 60 * 60 * 1000
const DEMO_EXPIRED_KEY = 'mpe-hw-demo-expired'
const expiryCache = new Map<string, number>()

function isTimed(h: any): boolean {
  const sec = Number(h.countdown)
  return h.urgent === true || (Number.isFinite(sec) && sec > 0)
}
const hasTimed = computed(function () { return todoSource.value.some(isTimed) })

function parseTimedDeadline(text: string, base: Date): number | null {
  const raw = String(text || '').trim()
  let m = /^(今天|明天|后天)\s*(\d{1,2})[:：](\d{2})$/.exec(raw)
  if (m) {
    const offset = m[1] === '今天' ? 0 : m[1] === '明天' ? 1 : 2
    const hh = Number(m[2])
    const mm = Number(m[3])
    if (hh > 23 || mm > 59) return null
    return new Date(base.getFullYear(), base.getMonth(), base.getDate() + offset, hh, mm, 0, 0).getTime()
  }
  m = /^(\d{1,2})-(\d{1,2})\s+(\d{1,2})[:：](\d{2})$/.exec(raw)
  if (m) {
    const hh = Number(m[3])
    const mm = Number(m[4])
    if (hh > 23 || mm > 59) return null
    const year = base.getFullYear()
    let ts = new Date(year, Number(m[1]) - 1, Number(m[2]), hh, mm, 0, 0).getTime()
    // 无年份的展示文案跨年时（例如 12 月看到 01-06）应指向下一年，而不是今年年初。
    const sixMonths = 183 * 24 * 60 * 60 * 1000
    if (ts < base.getTime() - sixMonths) {
      ts = new Date(year + 1, Number(m[1]) - 1, Number(m[2]), hh, mm, 0, 0).getTime()
    }
    return ts
  }
  return null
}
function expiryOf(h: any): number {
  const id = String(h.id)
  const hit = expiryCache.get(id)
  if (hit !== undefined) return hit
  let ts = NaN
  const exact = Date.parse(String(h.deadlineAt || ''))
  if (Number.isFinite(exact)) ts = exact
  try {
    if (!Number.isFinite(ts)) {
      const raw = Number(localStorage.getItem(DUE_KEY_PREFIX + id))
      if (Number.isFinite(raw) && raw > 0 && raw > Date.now() - DUE_STALE_MS) ts = raw
    }
  } catch (e) { /* 隐私模式忽略 */ }
  if (!Number.isFinite(ts)) {
    const parsed = parseTimedDeadline(String(h.deadline || ''), new Date())
    if (parsed !== null) {
      ts = parsed
    } else {
      const sec = Number(h.countdown)
      ts = Date.now() + (Number.isFinite(sec) && sec > 0 ? sec : 0) * 1000
    }
    try { localStorage.setItem(DUE_KEY_PREFIX + id, String(ts)) } catch (e) { /* 忽略 */ }
  }
  expiryCache.set(id, ts)
  return ts
}
function remainingSeconds(h: any): number {
  const ms = expiryOf(h) - now.value
  return ms > 0 ? Math.ceil(ms / 1000) : 0
}
function fmtLeft(sec: number): string {
  const v = Math.max(0, sec)
  const h = Math.floor(v / 3600)
  const m = Math.floor((v % 3600) / 60)
  const s = v % 60
  const p = function (n: number) { return (n < 10 ? '0' : '') + n }
  return h > 0 ? p(h) + ':' + p(m) + ':' + p(s) : p(m) + ':' + p(s)
}

// 演示入口：把限时作业立即置为已截止 / 恢复计时（只影响限时作业本身，其他作业仍可正常去完成）。
function readDemoExpired(): boolean {
  try { return localStorage.getItem(DEMO_EXPIRED_KEY) === '1' } catch (e) { return false }
}
const demoExpired = ref<boolean>(readDemoExpired())
function toggleDemoExpired() {
  demoExpired.value = !demoExpired.value
  try {
    if (demoExpired.value) localStorage.setItem(DEMO_EXPIRED_KEY, '1')
    else localStorage.removeItem(DEMO_EXPIRED_KEY)
  } catch (e) { /* 忽略 */ }
}
function isExpired(h: any): boolean {
  if (!isTimed(h)) return false
  return demoExpired.value || remainingSeconds(h) <= 0
}
function leftText(h: any): string { return fmtLeft(remainingSeconds(h)) }

/* ---------- 学科色标 / 卡片摘要 / 跳转目标 ---------- */
function subjectTone(key: unknown): string {
  return key === 'math' ? 'tag-warn' : key === 'chinese' ? 'tag-bad' : 'tag-info'
}
function questionCount(h: any): number {
  if (!isObj(h)) return 0
  if (Array.isArray(h.questions)) return normalizeHomeworkQuestions(h.questions).length
  const n = Number(h.questionCount)
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0
}
function subSummary(r: any): string {
  const parts: string[] = []
  const n = questionCount(r)
  if (n > 0) parts.push('共 ' + n + ' 题')
  const sub = textOf(r && r.sub)
  if (sub) parts.push(sub)
  return parts.join(' · ')
}
function tagData(r: any, fallbackText: string, fallbackTone: string): { text: string; tone: string } {
  const t = isObj(r && r.tag) ? r.tag : null
  const tone = textOf(t && t.tone)
  return {
    text: textOf(t && t.text, fallbackText),
    tone: tone === 'ok' || tone === 'warn' || tone === 'bad' || tone === 'info' ? tone : fallbackTone
  }
}
function tagClass(r: any, fallbackText: string, fallbackTone: string): string {
  return 'tag-' + tagData(r, fallbackText, fallbackTone).tone
}
function tagText(r: any, fallbackText: string, fallbackTone: string): string {
  return tagData(r, fallbackText, fallbackTone).text
}
// 跳转目标（契约）：待完成 → step=answer；已提交 → step=receipt；已批改 → step=result
function go(id: string) {
  if (!id) return
  router.push({ path: '/student/homework/submit', query: { id: id, step: 'answer' } })
}
function openReceipt(id: string) {
  if (!id) return
  router.push({ path: '/student/homework/submit', query: { id: id, step: 'receipt' } })
}
function openResult(id: string) {
  if (!id) return
  router.push({ path: '/student/homework/submit', query: { id: id, step: 'result' } })
}

defineOptions({ name: 'student-homework-HomeworkView' })
</script>

<style scoped>
.hw-page { /* 根容器：仅用于本视图的移动端底部避让 */ }
.hw-toolbar { margin-top: 16px; gap: 12px; align-items: center; min-height: 38px; }
.hw-tabs { margin-top: 16px; }
.hw-grid { margin-top: 16px; }
.hw-card-title { font-size: 14px; font-weight: 600; margin-top: 8px; overflow-wrap: anywhere; }
.hw-list-title { display: block; font-size: 14px; overflow-wrap: anywhere; }
.hw-list-sub { display: block; overflow-wrap: anywhere; white-space: normal; }
.hw-empty { margin-top: 16px; }
/* 让骨架卡片网格占满真实 4 卡网格的高度，加载完成时不推动分页 */
.hw-skeleton .hw-grid { min-height: 225px; grid-auto-rows: 1fr; }
.hw-pager { min-height: 56px; }
.hw-pager-skeleton { flex-wrap: nowrap; overflow: hidden; }
.hw-demo-btn { color: var(--color-muted); }
.li-chev { color: var(--color-faint); }

/* 列表项由 <a> 改为原生 <button>：补按钮重置与键盘焦点样式 */
/* Tailwind 会为模板里的 list-item 类名生成 display:list-item 工具类，优先于共享 .list-item 的 flex；
   这里在本视图内把行布局显式声明完整，保证 button 行与卡片列表同形。 */
.list-item-btn {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  border: 0;
  border-bottom: 1px solid var(--color-line);
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: left;
  appearance: none;
  -webkit-appearance: none;
}
.list-item-btn:last-child { border-bottom: 0; }
.list-item-btn:hover { background: var(--color-surface-2); }
.list-item-btn:focus-visible {
  outline: 2px solid var(--color-primary);
  outline-offset: -2px;
  background: var(--color-surface-2);
}
.list-item-btn .li-main { min-width: 0; flex: 1; }

/* 加载骨架：复用真实组件的网格与尺寸类，加载完不跳动 */
.sk-ico { width: 22px; height: 22px; border-radius: 6px; }
.sk-label { width: 52px; height: 20px; border-radius: 6px; }
.sk-value { width: 72px; height: 32px; margin-top: 1px; border-radius: 8px; }
.sk-chip { height: 32px; border-radius: 999px; }
.sk-select { width: 128px; height: 36px; border-radius: 10px; }
.sk-demo { width: 108px; height: 32px; border-radius: 999px; }
.sk-tag { display: block; width: 44px; height: 24px; border-radius: 8px; }
.sk-title { width: 78%; height: 22px; margin-top: 8px; border-radius: 6px; }
.sk-line { height: 12px; margin-top: 8px; border-radius: 6px; }
.sk-count { display: block; width: 104px; height: 24px; margin-top: 8px; border-radius: 8px; }
.sk-btn { width: 84px; height: 32px; border-radius: 999px; }
.sk-pg { width: 32px; height: 32px; border-radius: 9px; flex-shrink: 0; }
.sk-jump { width: 132px; height: 32px; border-radius: 8px; flex-shrink: 0; }
.hw-skeleton .tab { pointer-events: none; }
.hw-skeleton .tab::after { display: none; }

/* 手机端（底部导航显示时）：视图容器自己留出底部滚动避让与留白，避免可点元素被固定导航压住 */
@media (max-width: 768px) {
  .hw-toolbar { min-height: 82px; }
  .hw-skeleton .hw-grid { min-height: 463px; }
  .sk-value { width: 56px; height: 25px; margin-top: 1px; }
  .hw-page { padding-bottom: calc(24px + env(safe-area-inset-bottom)); }
  .hw-page button,
  .hw-page a,
  .hw-page input,
  .hw-page select { scroll-margin-bottom: calc(24px + env(safe-area-inset-bottom)); }
}
</style>

<template>
  <div class="hw-page">
    <PageHeader title="作业与考试" subtitle="按时完成作业，巩固每日所学知识" hero hero-theme="campus" />

    <!-- 加载：与统计卡 / 工具条 / Tabs / 4 卡网格 / 分页同构的骨架 -->
    <div v-if="loading" class="hw-skeleton" role="status" aria-live="polite" aria-label="作业列表加载中">
      <section class="stats" aria-hidden="true">
        <div v-for="i in 4" :key="i" class="stat">
          <span class="stat-ico"><span class="skeleton sk-ico" /></span>
          <div style="min-width: 0; flex: 1">
            <div class="skeleton sk-label" />
            <div class="skeleton sk-value" />
          </div>
        </div>
      </section>
      <section class="row row-between row-wrap hw-toolbar" aria-hidden="true">
        <div class="row row-wrap" style="gap: 8px">
          <span v-for="i in 5" :key="i" class="skeleton sk-chip" :style="{ width: (i === 1 ? 58 : 56) + 'px' }" />
        </div>
        <div class="row" style="gap: 8px">
          <span class="skeleton sk-demo" />
          <span class="skeleton sk-select" />
        </div>
      </section>
      <div class="tabs hw-tabs" aria-hidden="true">
        <span v-for="(w, i) in [56, 44, 44, 60]" :key="i" class="tab"><span class="skeleton" :style="{ width: w + 'px', height: '22px' }" /></span>
      </div>
      <div class="grid grid-4 hw-grid" aria-hidden="true">
        <article v-for="i in 4" :key="i" class="card">
          <div class="card-body">
            <span class="skeleton sk-tag" />
            <div class="skeleton sk-title" />
            <div class="skeleton sk-line" style="width: 62%" />
            <div class="skeleton sk-line" style="width: 74%" />
            <span class="skeleton sk-count" />
            <div class="row row-end" style="margin-top: 16px">
              <span class="skeleton sk-btn" />
            </div>
          </div>
        </article>
      </div>
      <div class="pager hw-pager-skeleton" aria-hidden="true">
        <span class="skeleton" style="width: 112px; height: 22px" />
        <div class="pager-pages">
          <span class="skeleton sk-pg" />
          <span class="skeleton sk-pg" />
          <span class="skeleton sk-pg" />
        </div>
        <span class="skeleton sk-jump" />
      </div>
    </div>

    <!-- 加载失败（接口错误 / 故障注入 / 演示控制台「错误」） -->
    <AlertBar v-else-if="showError" tone="bad" role="alert" title="作业列表加载失败">
      {{ error || '列表暂时没能加载出来，请稍后重新加载。' }}
      <template #ops><button class="btn btn-sm" type="button" @click="retryLoad">重新加载</button></template>
    </AlertBar>

    <AlertBar v-else-if="data && data.unavailable" tone="info" title="作业服务尚未接入">
      {{ data.message || '当前不能查看或提交作业，不会展示假作业或假回执。' }}
    </AlertBar>

    <template v-else-if="data">
      <section v-if="stats.length" class="stats">
        <StatCard v-for="s in stats" :key="s.label" :item="s" />
      </section>

      <!-- 工具条：仅待完成 Tab 且存在待办时出现；空态隐藏筛选与分页 -->
      <section v-if="tab === 'todo' && todoCount > 0" class="row row-between row-wrap hw-toolbar">
        <Chips v-model="subject" :options="subjectOptions" />
        <div class="row row-wrap" style="gap: 8px; align-items: center">
          <button
            v-if="hasTimed"
            class="btn btn-sm hw-demo-btn"
            type="button"
            :aria-pressed="demoExpired"
            title="把限时作业立即置为已截止，再次点击恢复计时"
            @click="toggleDemoExpired"
          >{{ demoExpired ? '恢复计时' : '立即到期' }}</button>
          <select v-model="sort" class="select" style="width: auto" aria-label="排序方式">
            <option v-for="s in sortOptions" :key="s.key" :value="s.key">{{ s.label }}</option>
          </select>
        </div>
      </section>

      <div class="hw-tabs">
        <Tabs v-model="tab" :tabs="tabs" />
      </div>

      <!-- 待完成 -->
      <template v-if="tab === 'todo'">
        <!-- 空态：唯一判据 todoCount === 0（全量待办为空），筛选、分页、空态卡出现条件互斥 -->
        <div v-if="todoCount === 0" class="card hw-empty" data-testid="hw-todo-empty">
          <EmptyState scene="celebrate" title="太棒了，作业都完成啦！" desc="继续保持，去做组练习巩固一下吧～">
            <template #action>
              <button class="btn btn-primary btn-sm" type="button" @click="router.push('/student/practice')">去练习中心</button>
            </template>
          </EmptyState>
        </div>

        <!-- 筛选无结果：有待办但没有命中当前学科 -->
        <div v-else-if="total === 0" class="card hw-empty">
          <FilterEmpty :text="subject === 'all' ? '暂无待完成作业' : '该学科下暂无待完成作业'" />
        </div>

        <template v-else>
          <div class="grid grid-4 hw-grid">
            <article v-for="(h, i) in pagedTodo" :key="h.id || i" class="card" data-testid="hw-todo-card">
              <div class="card-body">
                <span class="tag" :class="subjectTone(h.subjectKey)">{{ textOf(h.subject, '作业') }}</span>
                <div class="hw-card-title">{{ textOf(h.title, '作业') }}</div>
                <div v-if="questionCount(h) > 0" class="hint num" style="margin-top: 6px">共 {{ questionCount(h) }} 题</div>
                <div class="hint num" style="margin-top: 8px">发布：{{ textOf(h.publish, '—') }}</div>
                <div class="hint num" style="margin-top: 2px">截止：{{ textOf(h.deadline, '—') }}</div>
                <div v-if="isTimed(h)" style="margin-top: 8px">
                  <span class="tag num" :class="isExpired(h) ? 'tag-bad' : 'tag-warn'">
                    <Icon name="clock" :size="12" />
                    {{ isExpired(h) ? '已截止' : '倒计时 ' + leftText(h) }}
                  </span>
                </div>
                <div class="row row-end" style="margin-top: 16px">
                  <button class="btn btn-primary btn-sm hw-go" type="button" :disabled="isExpired(h)" @click="go(h.id)">
                    {{ isExpired(h) ? '已截止' : '去完成' }}
                    <Icon v-if="!isExpired(h)" name="chev-r" :size="14" />
                  </button>
                </div>
              </div>
            </article>
          </div>

          <nav class="pager hw-pager" aria-label="作业分页">
            <span class="num">共 {{ total }} 份待完成</span>
            <template v-if="pages > 1">
              <div class="pager-pages">
                <button class="pg" type="button" :disabled="page <= 1" :class="{ 'is-disabled': page <= 1 }" aria-label="上一页" @click="goPage(page - 1)">
                  <Icon name="chev-l" :size="16" />
                </button>
                <button
                  v-for="n in pages"
                  :key="n"
                  class="pg num"
                  type="button"
                  :class="{ 'is-active': page === n }"
                  :aria-current="page === n ? 'page' : undefined"
                  @click="goPage(n)"
                >{{ n }}</button>
                <button class="pg" type="button" :disabled="page >= pages" :class="{ 'is-disabled': page >= pages }" aria-label="下一页" @click="goPage(page + 1)">
                  <Icon name="chev-r" :size="16" />
                </button>
              </div>
              <label class="pager-jump hint">
                跳转
                <input v-model="jump" class="num" type="number" inputmode="numeric" min="1" :max="pages" aria-label="页码" @change="applyJump" @keydown.enter.prevent="applyJump" />
                页
              </label>
            </template>
          </nav>
        </template>
      </template>

      <!-- 已提交 -->
      <template v-else-if="tab === 'submitted'">
        <div v-if="submittedList.length === 0" class="card hw-empty" data-testid="hw-submitted-empty">
          <EmptyState title="还没有已提交的作业" desc="完成待完成的作业并提交后，可以在这里查看提交回执。">
            <template #action>
              <button class="btn btn-primary btn-sm" type="button" @click="tab = 'todo'">去待完成</button>
            </template>
          </EmptyState>
        </div>
        <div v-else class="card hw-empty">
          <div class="card-body card-body-flush">
            <button v-for="(r, i) in submittedList" :key="r.id || i" class="list-item list-item-btn" type="button" data-testid="hw-submitted-row" @click="openReceipt(r.id)">
              <span class="li-main">
                <span class="li-title hw-list-title">{{ textOf(r.title, '作业') }}</span>
                <span class="li-sub num hint hw-list-sub">{{ subSummary(r) }}</span>
              </span>
              <span class="tag" :class="tagClass(r, '待批改', 'info')">{{ tagText(r, '待批改', 'info') }}</span>
              <Icon name="chev-r" :size="14" class="li-chev" />
            </button>
          </div>
        </div>
      </template>

      <!-- 已批改 -->
      <template v-else-if="tab === 'graded'">
        <div v-if="gradedList.length === 0" class="card hw-empty" data-testid="hw-graded-empty">
          <EmptyState title="还没有已批改的作业" desc="老师完成批改后，得分和逐题结果会显示在这里。">
            <template #action>
              <button class="btn btn-primary btn-sm" type="button" @click="tab = 'todo'">去待完成</button>
            </template>
          </EmptyState>
        </div>
        <div v-else class="card hw-empty">
          <div class="card-body card-body-flush">
            <button v-for="(r, i) in gradedList" :key="r.id || i" class="list-item list-item-btn" type="button" data-testid="hw-graded-row" @click="openResult(r.id)">
              <span class="li-main">
                <span class="li-title hw-list-title">{{ textOf(r.title, '作业') }}</span>
                <span class="li-sub num hint hw-list-sub">{{ subSummary(r) }}</span>
              </span>
              <span class="tag num" :class="tagClass(r, '已批改', 'ok')">{{ tagText(r, '已批改', 'ok') }}</span>
              <Icon name="chev-r" :size="14" class="li-chev" />
            </button>
          </div>
        </div>
      </template>

      <!-- 在线考试：诚实边界，不展示假考试 / 假时间 / 假按钮 -->
      <div v-else class="card hw-empty" data-testid="hw-exam-boundary">
        <EmptyState scene="desk" title="在线考试尚未接入" desc="目前作业列表支持逐题文字作答、提交回执与批改结果查看；在线考试安排请以老师的课堂通知为准。">
          <template #action>
            <button class="btn btn-primary btn-sm" type="button" @click="router.push('/student/practice')">去练习中心</button>
          </template>
        </EmptyState>
      </div>
    </template>

    <div v-else class="card hw-empty">
      <EmptyState title="暂时没有拿到作业数据" desc="请重新加载作业列表。">
        <template #action>
          <button class="btn btn-primary btn-sm" type="button" @click="reload()">重新加载</button>
        </template>
      </EmptyState>
    </div>
  </div>
</template>
