<script setup lang="ts">
import { computed, nextTick, reactive, ref, watch } from 'vue'
import { useAsync } from '@/composables/useAsync'
import { useUi } from '@/stores/ui'
import { apiPost, newIdempotencyKey } from '@/api/client'
import { downloadText, safeFilename } from '@/utils/localStore'
import PageHeader from '@/components/common/PageHeader.vue'
import StatCard from '@/components/common/StatCard.vue'
import Tabs from '@/components/common/Tabs.vue'
import Modal from '@/components/common/Modal.vue'
import AlertBar from '@/components/common/AlertBar.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import FilterEmpty from '@/components/common/FilterEmpty.vue'
import Icon from '@/components/common/Icon.vue'
import LineChart from '@/components/charts/LineChart.vue'
import AdminPager from './components/AdminPager.vue'

const ui = useUi()
const { data, loading, error, reload } = useAsync<any>('/v1/bff/admin/finance')

const rows = ref<any[]>([])
const last = ref<any>(null)

function errorText(e: any, fallback: string): string {
  if (e && typeof e.userMessage === 'string' && e.userMessage) return e.userMessage
  if (e && typeof e.message === 'string' && e.message && e.message.indexOf('MPE-') !== 0) return e.message
  return fallback
}

watch(data, function (v) {
  if (!v) return
  last.value = v
  rows.value = (v.list || []).map(function (r: any) { return Object.assign({}, r) })
  syncMonths(v)
})
const view = computed(function () { return data.value || last.value })
const showSkeleton = computed(function () { return loading.value && !view.value })
const months = computed(function () { return (view.value && view.value.months) || [] })

// 营收趋势：月份下拉 + 「筛选」应用（默认取接口返回的第一个区间，不写死月份）
const draftMonth = ref('')
const appliedMonth = ref('')
function syncMonths(v: any) {
  const list = (v && v.months) || []
  if (!list.length) return
  const keys = list.map(function (m: any) { return m.key })
  if (!appliedMonth.value || keys.indexOf(appliedMonth.value) < 0) appliedMonth.value = list[0].key
  if (!draftMonth.value || keys.indexOf(draftMonth.value) < 0) draftMonth.value = appliedMonth.value
}
const trend = computed(function () {
  const map = (view.value && view.value.trendByMonth) || {}
  if (map[appliedMonth.value]) return map[appliedMonth.value]
  const first = months.value[0]
  return (first && map[first.key]) || []
})

const appliedMonthLabel = computed(function () {
  const hit = months.value.filter(function (m: any) { return m.key === appliedMonth.value })[0]
  return hit ? hit.label : ''
})

function applyMonth() {
  if (!draftMonth.value) return
  appliedMonth.value = draftMonth.value
  ui.toast('已切换到 ' + appliedMonthLabel.value)
}

const exporting = ref(false)
function csvCell(v: unknown) { return '"' + String(v === null || v === undefined ? '' : v).replace(/"/g, '""') + '"' }
const STATUS_LABEL: Record<string, string> = { paid: '已支付', pending: '待支付', refund: '退款中', refunded: '已退款' }
function exportDate() {
  const d = new Date()
  const p = function (n: number) { return (n < 10 ? '0' : '') + n }
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate())
}
async function exportStatement() {
  if (exporting.value) return
  exporting.value = true
  try {
    await apiPost<any>('/v1/bff/admin/finance/export', { month: appliedMonth.value }, newIdempotencyKey())
    const lines = []
    lines.push(['对账月份', appliedMonthLabel.value || '全部月份'].map(csvCell).join(','))
    lines.push(['订单号', '用户', '手机号', '课程 / 服务', '类型', '金额', '支付方式', '状态', '时间'].map(csvCell).join(','))
    rows.value.forEach(function (r) {
      lines.push([r.id, r.user, r.phone, r.course, r.service, r.amount, r.pay, STATUS_LABEL[r.status] || r.status, r.time].map(csvCell).join(','))
    })
    const ok = downloadText(safeFilename('对账单-' + exportDate() + '.csv'), '\uFEFF' + lines.join('\r\n'), 'text/csv;charset=utf-8')
    if (ok) ui.toast('对账单已导出到本机（CSV）')
    else ui.toast('对账单生成失败，请稍后再试。', 'bad')
  } catch (e: any) {
    ui.toast(errorText(e, '这次操作没能完成，请稍后再试一次。'), 'bad')
  } finally {
    exporting.value = false
  }
}

// 订单列表：Tab + 关键词 + 支付方式 / 服务类型筛选 + 前端分页（筛选为前端可完成项，直接实现）
const tab = ref('all')
const keyword = ref('')
const payFilter = ref('')
const serviceFilter = ref('')
const page = ref(1)
const pageSize = 6

const payOptions = computed(function () {
  const out: string[] = []
  rows.value.forEach(function (r: any) { if (r.pay && out.indexOf(r.pay) < 0) out.push(r.pay) })
  return out
})
const serviceOptions = computed(function () {
  const out: string[] = []
  rows.value.forEach(function (r: any) { if (r.service && out.indexOf(r.service) < 0) out.push(r.service) })
  return out
})

const tabOptions = computed(function () {
  const base = (view.value && view.value.tabs) || []
  return base.map(function (t: any) {
    return {
      key: t.key,
      label: t.label,
      count: t.key === 'all' ? rows.value.length : rows.value.filter(function (r) { return r.status === t.key }).length
    }
  })
})

const filtered = computed(function () {
  const kw = keyword.value.trim()
  return rows.value.filter(function (r) {
    if (tab.value !== 'all' && r.status !== tab.value) return false
    if (payFilter.value && r.pay !== payFilter.value) return false
    if (serviceFilter.value && r.service !== serviceFilter.value) return false
    if (!kw) return true
    return (r.id + r.user + r.phone + r.course + r.service).indexOf(kw) >= 0
  })
})

const pageRows = computed(function () {
  const start = (page.value - 1) * pageSize
  return filtered.value.slice(start, start + pageSize)
})

watch([tab, keyword, payFilter, serviceFilter], function () { page.value = 1 })

function statusLabel(status: string): string {
  if (status === 'paid') return '已支付'
  if (status === 'pending') return '待支付'
  if (status === 'refund') return '退款中'
  return '已退款'
}

function statusTone(status: string): string {
  if (status === 'paid') return 'tag-ok'
  if (status === 'pending') return 'tag-info'
  if (status === 'refund') return 'tag-warn'
  return 'tag-outline'
}

// 退费审批：每行独立 submitting 状态（同步置位 + 禁用）、二次确认、每次操作新的幂等键
const rowBusy = reactive<Record<string, boolean>>({})
async function approveRefund(row: any) {
  if (rowBusy[row.id]) return
  rowBusy[row.id] = true
  try {
    const ok = await ui.confirm(
      '确定通过「' + row.user + '」的订单 ' + row.id + ' 退费审批？通过后订单状态将更新为已退款并记录在本机，金额 ¥' + row.amount + '。',
      '退费审批'
    )
    if (!ok) return
    const res = await apiPost<any>('/v1/bff/admin/finance/refund', { id: row.id }, newIdempotencyKey())
    row.status = res.data && res.data.status ? res.data.status : 'refunded'
    ui.toast('退费审批已通过，订单状态已更新')
  } catch (e: any) {
    ui.toast(errorText(e, '这次操作没能完成，请稍后再试一次。'), 'bad')
  } finally {
    rowBusy[row.id] = false
  }
}

// 订单详情：只读弹窗，只展示当前订单行已有字段；保留触发按钮以在关闭后归还焦点
const detail = ref<any>(null)
const detailClose = ref<HTMLButtonElement | null>(null)
let detailTrigger: HTMLElement | null = null
function openDetail(row: any, ev?: Event) {
  const target = ev && ev.currentTarget instanceof HTMLElement ? ev.currentTarget : document.activeElement
  detailTrigger = target instanceof HTMLElement ? target : null
  detail.value = row
  nextTick(function () { if (detailClose.value) detailClose.value.focus() })
}
function closeDetail() {
  const back = detailTrigger
  detailTrigger = null
  detail.value = null
  nextTick(function () { if (back && back.isConnected) back.focus() })
}

defineOptions({ name: 'admin-finance-FinanceView' })
</script>

<template>
  <div>
    <PageHeader title="订单与财务" subtitle="全平台课程订单流水、退费审批与财务对账中心">
      <template #actions>
        <button class="btn btn-primary" type="button" :disabled="exporting" @click="exportStatement">
          <Icon name="external" :size="16" />{{ exporting ? '正在创建…' : '导出对账单' }}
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
      <section class="card" style="margin-top: 16px">
        <div class="card-head"><div class="skeleton" style="height: 14px; width: 32%" /></div>
        <div class="card-body"><div class="skeleton" style="height: 200px" /></div>
      </section>
      <section class="card" style="margin-top: 16px">
        <div class="card-body card-body-tight"><div class="skeleton" style="height: 32px" /></div>
        <div class="card-body">
          <div v-for="i in 6" :key="i" class="skeleton" style="height: 40px; margin-bottom: 8px" />
        </div>
      </section>
    </template>

    <!-- 错误：发生了什么 + 可以怎么做 -->
    <AlertBar v-else-if="error" tone="bad" title="订单数据没能加载出来">
      {{ error }}
      <template #ops>
        <button class="btn btn-sm" type="button" @click="reload">重新加载</button>
      </template>
    </AlertBar>

    <template v-else-if="view">
      <section class="stats">
        <StatCard v-for="s in view.stats" :key="s.label" :item="s" />
      </section>

      <!-- 近 30 天营收趋势 -->
      <section class="card" style="margin-top: 16px">
        <div class="card-head trend-head">
          <Icon name="chart" :size="18" class="text-primary" />
          <h3>近 30 天营收趋势图</h3>
          <span class="tag" style="margin-left: auto">单位：万元</span>
          <select
            v-model="draftMonth"
            class="select month-select"
            aria-label="统计月份"
          >
            <option v-for="m in months" :key="m.key" :value="m.key">{{ m.label }}</option>
          </select>
          <button class="btn btn-sm" type="button" @click="applyMonth">
            <Icon name="filter" :size="14" />筛选
          </button>
        </div>
        <div class="card-body">
          <LineChart :points="trend" />
        </div>
      </section>

      <!-- 订单列表 -->
      <section v-if="!rows.length" class="card" style="margin-top: 16px">
        <div class="card-body">
          <EmptyState title="还没有订单" desc="学生或家长完成报名支付后，订单会出现在这里。">
            <template #action>
              <button class="btn btn-sm" type="button" @click="reload">重新加载</button>
            </template>
          </EmptyState>
        </div>
      </section>

      <section v-else class="card finance-card" style="margin-top: 16px">
        <div class="card-body card-body-tight">
          <div class="row row-between row-wrap orders-toolbar" style="gap: 8px">
            <div class="tabs-inline">
              <Tabs v-model="tab" :tabs="tabOptions" small />
            </div>
            <div class="row row-wrap filters-row" style="gap: 8px">
              <input
                v-model="keyword"
                class="input order-search"
                type="search"
                placeholder="输入订单号 / 手机号…"
                aria-label="搜索订单"
              />
              <select v-model="payFilter" class="select filter-select" aria-label="支付方式">
                <option value="">全部支付方式</option>
                <option v-for="p in payOptions" :key="p" :value="p">{{ p }}</option>
              </select>
              <select v-model="serviceFilter" class="select filter-select" aria-label="服务类型">
                <option value="">全部服务类型</option>
                <option v-for="s in serviceOptions" :key="s" :value="s">{{ s }}</option>
              </select>
            </div>
          </div>
        </div>

        <!-- 表格：在 .table-wrap 内横向滚动，不撑宽页面 -->
        <div class="table-wrap">
          <table class="table finance-table">
            <thead>
              <tr>
                <th>订单号</th>
                <th>购买用户</th>
                <th>课程</th>
                <th>服务名称</th>
                <th class="r">实付金额</th>
                <th>支付方式</th>
                <th>交易时间</th>
                <th>状态</th>
                <th class="r">操作</th>
              </tr>
            </thead>
            <tbody v-if="pageRows.length">
              <tr v-for="row in pageRows" :key="row.id">
                <td class="num">{{ row.id }}</td>
                <td>
                  {{ row.user }}
                  <div class="cell-sub num">{{ row.phone }}</div>
                </td>
                <td>{{ row.course }}</td>
                <td>{{ row.service }}</td>
                <td class="r num amount-cell">¥{{ row.amount }}</td>
                <td><span class="tag">{{ row.pay }}</span></td>
                <td class="num">{{ row.time }}</td>
                <td><span class="tag" :class="statusTone(row.status)">{{ statusLabel(row.status) }}</span></td>
                <td class="r">
                  <div class="ops" style="justify-content: flex-end">
                    <button type="button" @click="openDetail(row, $event)">详情</button>
                    <button
                      v-if="row.status === 'refund'"
                      type="button"
                      :disabled="!!rowBusy[row.id]"
                      @click="approveRefund(row)"
                    >{{ rowBusy[row.id] ? '处理中…' : '退费审批' }}</button>
                  </div>
                </td>
              </tr>
            </tbody>
            <tbody v-else>
              <tr>
                <td colspan="9">
                  <FilterEmpty text="该筛选条件下暂无订单，可以切换 Tab、调整筛选或清空搜索词。" />
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <div class="card-foot" style="justify-content: space-between">
          <AdminPager
            v-model:page="page"
            :total="filtered.length"
            :page-size="pageSize"
            unit="条订单"
          />
        </div>
      </section>
    </template>

    <!-- 订单详情：只读弹窗，展示当前订单已有字段 -->
    <Modal :open="!!detail" title="订单详情" @close="closeDetail">
      <template v-if="detail">
        <div class="row row-wrap" style="gap: 8px; align-items: center">
          <span class="tag" :class="statusTone(detail.status)">{{ statusLabel(detail.status) }}</span>
          <span class="tag">{{ detail.service }}</span>
        </div>
        <div class="detail-amount">
          <span class="hint">实付金额</span>
          <b class="num">¥{{ detail.amount }}</b>
        </div>
        <dl class="grid grid-2 detail-list">
          <div>
            <dt class="hint">订单号</dt>
            <dd class="num">{{ detail.id }}</dd>
          </div>
          <div>
            <dt class="hint">交易时间</dt>
            <dd class="num">{{ detail.time }}</dd>
          </div>
          <div>
            <dt class="hint">购买用户</dt>
            <dd>{{ detail.user }}</dd>
          </div>
          <div>
            <dt class="hint">绑定手机号</dt>
            <dd class="num">{{ detail.phone }}</dd>
          </div>
          <div>
            <dt class="hint">课程</dt>
            <dd>{{ detail.course }}</dd>
          </div>
          <div>
            <dt class="hint">支付方式</dt>
            <dd>{{ detail.pay }}</dd>
          </div>
          <div>
            <dt class="hint">服务名称</dt>
            <dd>{{ detail.service }}</dd>
          </div>
          <div>
            <dt class="hint">订单状态</dt>
            <dd>{{ statusLabel(detail.status) }}</dd>
          </div>
        </dl>
        <p class="hint" style="margin-top: 16px">
          以上为订单当前记录的信息。退款中的订单，请在列表中点击「退费审批」处理。
        </p>
      </template>
      <template #foot>
        <button ref="detailClose" class="btn" type="button" @click="closeDetail">关闭</button>
      </template>
    </Modal>
  </div>
</template>

<style scoped>
/* M1-2：工具条 Tabs 放进可横向滚动容器，窄屏 / 特大字号下不撑宽页面 */
.tabs-inline {
  min-width: 0;
  max-width: 100%;
  overflow-x: auto;
  -webkit-overflow-scrolling: touch;
}
.tabs-inline :deep(.tabs) { border-bottom: 0; flex-wrap: nowrap; }
.finance-card { min-width: 0; }
.orders-toolbar { min-width: 0; }
.filters-row { min-width: 0; }
.trend-head { flex-wrap: wrap; row-gap: 8px; min-width: 0; }
.month-select { width: auto; min-width: 168px; max-width: 100%; height: 32px; }
.order-search { width: auto; min-width: 200px; }
.filter-select { width: auto; min-width: 132px; }
/* 表格自身在 .table-wrap 内横向滚动；金额 / 日期 / 订单号不折行（M1-1） */
.finance-table { min-width: 980px; }
.finance-table td.num { white-space: nowrap; }
.amount-cell { white-space: nowrap; }
/* 工具条里的 Tabs 不需要底部分隔线 */
.detail-amount {
  display: flex; align-items: baseline; gap: 8px;
  margin-top: 16px; padding: 16px;
  border: 1px solid var(--color-line);
  border-radius: var(--radius-card);
  background: var(--color-surface-2);
}
.detail-amount b { font-size: 24px; font-weight: 600; line-height: 1.2; color: var(--color-ink); white-space: nowrap; }
/* 详情字段：沿用 grid-2（≤768 自动单列），这里只补定义项排布 */
.detail-list { margin: 16px 0 0; gap: 16px 24px; }
.detail-list > div { min-width: 0; }
.detail-list dt { margin: 0; }
.detail-list dd { margin: 8px 0 0; font-size: 14px; line-height: 1.6; color: var(--color-ink); overflow-wrap: anywhere; }
@media (max-width: 768px) {
  .filters-row { width: 100%; }
  .order-search { flex: 1 1 100%; min-width: 0; width: 100%; }
  .filter-select { flex: 1 1 132px; min-width: 0; }
  .month-select { flex: 1 1 168px; min-width: 0; }
  .detail-amount { flex-wrap: wrap; }
}
</style>
