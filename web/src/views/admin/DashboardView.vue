<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useAsync } from '@/composables/useAsync'
import { useUi } from '@/stores/ui'
import { apiPost, newIdempotencyKey } from '@/api/client'
import { downloadText, safeFilename } from '@/utils/localStore'
import PageHeader from '@/components/common/PageHeader.vue'
import Segmented from '@/components/common/Segmented.vue'
import StatCard from '@/components/common/StatCard.vue'
import AlertBar from '@/components/common/AlertBar.vue'
import Icon from '@/components/common/Icon.vue'
import LineChart from '@/components/charts/LineChart.vue'
import BarChart from '@/components/charts/BarChart.vue'
import MascotArt from '@/components/art/MascotArt.vue'

const router = useRouter()
const ui = useUi()

const ranges = [
  { key: 'today', label: '今日' },
  { key: '7d', label: '近 7 天' },
  { key: 'month', label: '本月' }
]
const range = ref('7d')

// 时间范围切换触发数据重取；切换中保留旧内容，避免布局跳动
// useAsync 实现支持函数式 params（切换时间范围后重取），其类型签名暂未覆盖，这里显式断言
const { data, loading, error, reload } = useAsync<any>('/v1/bff/admin/dashboard', (function () {
  return { range: range.value }
}) as any)

const last = ref<any>(null)
watch(data, function (v) { if (v) last.value = v })
const view = computed(function () { return data.value || last.value })
const showSkeleton = computed(function () { return loading.value && !view.value })
// 待办数量可能是数字，也可能是「3 门」这类字符串：解析失败 / 非正数一律按 0 处理，不展示也不计入
function parseTodoCount(v: unknown): number {
  const n = parseInt(String(v === null || v === undefined ? '' : v), 10)
  return isNaN(n) || n <= 0 ? 0 : n
}
const todoList = computed(function () {
  const list = view.value && view.value.todos
  if (!Array.isArray(list)) return []
  return list.filter(function (t: any) { return parseTodoCount(t && t.count) > 0 })
})
const pendingCount = computed(function () {
  return todoList.value.reduce(function (sum: number, t: any) { return sum + parseTodoCount(t && t.count) }, 0)
})
// 「立即处理」始终指向第一条正数待办；无 route 时由模板禁用
const firstTodo = computed<any>(function () {
  return todoList.value[0] || { title: '', route: '', action: '', tone: '', icon: '', count: 0 }
})

const exporting = ref(false)
function csvCell(v: unknown): string { return '"' + String(v === null || v === undefined ? '' : v).replace(/"/g, '""') + '"' }
function exportDate(): string {
  const d = new Date()
  const p = function (n: number) { return (n < 10 ? '0' : '') + n }
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate())
}
async function exportReport() {
  if (exporting.value || !view.value) return
  const v = view.value
  exporting.value = true
  try {
    const lines: string[] = []
    lines.push(['指标', '数值', '说明'].map(csvCell).join(','))
    ;(v.stats || []).forEach(function (s: any) { lines.push([s.label, String(s.value) + (s.unit || ''), s.trendText || ''].map(csvCell).join(',')) })
    lines.push('')
    lines.push(['趋势项', '数值'].map(csvCell).join(','))
    ;(v.trend || []).forEach(function (t: any) { lines.push([t.label, t.value].map(csvCell).join(',')) })
    lines.push('')
    lines.push(['年级', '完课率'].map(csvCell).join(','))
    ;(v.completion || []).forEach(function (c: any) { lines.push([c.label, c.text].map(csvCell).join(',')) })
    await apiPost<any>('/v1/bff/admin/dashboard/export', { range: range.value }, newIdempotencyKey())
    const ok = downloadText(safeFilename('运营报表-' + exportDate() + '.csv'), '\uFEFF' + lines.join('\r\n'), 'text/csv;charset=utf-8')
    if (ok) ui.toast('运营报表已导出到本机（CSV）')
    else ui.toast('报表生成失败，请稍后再试。', 'bad')
  } catch (e: any) {
    ui.toast((e && e.userMessage) || '导出没有完成，请稍后再试。', 'bad')
  } finally {
    exporting.value = false
  }
}

// 待处理事项全部有明确去向（课程审核 / 内容审核 / 订单财务），不再使用只弹提示的占位逻辑
function openTodo(t: any) {
  if (t && t.route) router.push(t.route)
}

defineOptions({ name: 'admin-dashboard-DashboardView' })
</script>

<template>
  <div>
    <PageHeader title="运营大盘" subtitle="全校教学运营核心指标与实时数据监控">
      <template #icon>
        <Icon name="sparkles" :size="24" class="text-primary" />
      </template>
      <template #actions>
        <span v-if="loading && view" class="tag">更新中…</span>
        <Segmented v-model="range" :options="ranges" />
        <button class="btn btn-primary" type="button" :disabled="exporting" @click="exportReport">
          <Icon name="download" :size="16" />{{ exporting ? '正在创建…' : '导出报表' }}
        </button>
      </template>
    </PageHeader>

    <!-- 加载：骨架屏与真实内容尺寸一致 -->
    <template v-if="showSkeleton">
      <section class="stats">
        <div v-for="i in 4" :key="i" class="stat">
          <span class="stat-ico skeleton" />
          <div class="grow">
            <div class="skeleton" style="height: 12px; width: 56%" />
            <div class="skeleton" style="height: 24px; width: 40%; margin-top: 8px" />
          </div>
        </div>
      </section>
      <section class="grid grid-3 dashboard-grid" style="margin-top: 16px">
        <div v-for="i in 3" :key="i" class="card">
          <div class="card-head"><div class="skeleton" style="height: 14px; width: 40%" /></div>
          <div class="card-body"><div class="skeleton" style="height: 200px" /></div>
        </div>
      </section>
    </template>

    <!-- 错误：发生了什么 + 可以怎么做 -->
    <AlertBar v-else-if="error" tone="bad" title="运营大盘没能加载出来">
      {{ error }}
      <template #ops>
        <button class="btn btn-sm" type="button" @click="reload">重新加载</button>
      </template>
    </AlertBar>

    <template v-else-if="view">
      <section class="stats">
        <StatCard v-for="s in (view.stats || [])" :key="s.label" :item="s" />
      </section>

      <section class="grid grid-3 dashboard-grid" style="margin-top: 16px">
        <!-- 每日活跃趋势 -->
        <div class="card dashboard-card">
          <div class="card-head">
            <Icon name="calendar" :size="18" class="text-primary" />
            <h3>每日活跃趋势</h3>
            <span class="tag" style="margin-left: auto">单位：万人在线</span>
          </div>
          <div class="card-body">
            <LineChart :points="view.trend || []" />
          </div>
        </div>

        <!-- 各年级课程完课率 -->
        <div class="card dashboard-card">
          <div class="card-head">
            <Icon name="chart" :size="18" class="text-primary" />
            <h3>各年级课程完课率</h3>
          </div>
          <div class="card-body">
            <BarChart :items="view.completion || []" />
          </div>
        </div>

        <!-- 待处理事项 -->
        <div class="card dashboard-card">
          <div class="card-head">
            <Icon name="inbox" :size="18" class="text-primary" />
            <h3>待处理事项</h3>
          </div>
          <div class="card-body">
            <div v-if="!todoList.length" class="todo-empty" role="status">
              <MascotArt mood="happy" :size="36" />
              <div>
                <p class="todo-empty-title">暂无待处理事项</p>
                <p class="hint">当前没有需要处理的审核或审批事项，稍后再来看看。</p>
              </div>
            </div>
            <template v-else>
              <div class="col" style="gap: 8px">
                <AlertBar
                  v-for="t in todoList"
                  :key="t.title"
                  :tone="t.tone"
                  :title="t.title"
                  :icon="t.icon"
                >
                  <span class="tag num" :class="'tag-' + t.tone">{{ t.count }}</span>
                  <template #ops>
                    <button
                      class="btn btn-sm"
                      type="button"
                      :disabled="!t.route"
                      @click="openTodo(t)"
                    >
                      {{ t.action }}
                      <Icon name="chev-r" :size="14" />
                    </button>
                  </template>
                </AlertBar>
              </div>
              <div class="todo-foot">
                <span class="row" style="gap: 8px">
                  <MascotArt mood="happy" :size="30" />
                  <span class="hint">共 {{ pendingCount }} 项待处理，建议优先处理{{ firstTodo.title }}</span>
                </span>
                <button
                  class="btn btn-sm"
                  type="button"
                  :disabled="!firstTodo.route"
                  @click="openTodo(firstTodo)"
                >
                  立即处理<Icon name="chev-r" :size="14" />
                </button>
              </div>
            </template>
          </div>
        </div>
      </section>
    </template>
  </div>
</template>

<style scoped>
/* M1：网格子项允许收缩，图表与待办卡片在 390px / 特大字号下不撑宽页面 */
.dashboard-grid { min-width: 0; }
.dashboard-grid > * { min-width: 0; }
.dashboard-card { min-width: 0; }
.card-head { flex-wrap: wrap; row-gap: 8px; }
.todo-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;
  margin-top: 16px;
  padding-top: 14px;
  border-top: 1px solid var(--color-line);
}
.todo-empty {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  padding: 16px 0;
}
.todo-empty-title {
  margin: 0 0 2px;
  color: var(--color-ink);
  font-size: 14px;
  font-weight: 600;
}
.todo-empty .hint { margin: 0; }
</style>
