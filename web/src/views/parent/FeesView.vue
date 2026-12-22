<script setup lang="ts">
import { computed, nextTick, reactive, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useAsync } from '@/composables/useAsync'
import { useSession } from '@/stores/session'
import { useUi } from '@/stores/ui'
import { apiPost, newIdempotencyKey } from '@/api/client'
import { readLocal, writeLocal } from '@/utils/localStore'
import { isoDate } from '@/utils/date'
import { downloadInvoice } from '@/utils/exportDocs'
import type { StatItem } from '@/types'
import PageHeader from '@/components/common/PageHeader.vue'
import StatCard from '@/components/common/StatCard.vue'
import Chips from '@/components/common/Chips.vue'
import AlertBar from '@/components/common/AlertBar.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import Modal from '@/components/common/Modal.vue'
import Icon from '@/components/common/Icon.vue'
import CoverArt from '@/components/art/CoverArt.vue'
import { FEES_SERVICES_KEY, isValidMobile, localTimeLabel, maskPhone, mergeChildProfile } from './parentLocal'

const router = useRouter()
const session = useSession()
const ui = useUi()

const currentChildId = computed(function () { return session.child ? session.childId : '' })
const childProfile = computed(function () { return session.child ? mergeChildProfile(session.child) : null })
const childName = computed(function () {
  if (childProfile.value) return childProfile.value.name
  return data.value && !data.value.empty ? data.value.childName : ''
})
const childSchool = computed(function () { return childProfile.value ? childProfile.value.school : '' })
const buyerName = computed(function () { return session.user.name || '家长' })

// 规格书 3.3：G-06 有「默认 / 已缴清」两个状态
// 已缴清态是数据分支：控制台切到「已缴清」时接口不返回待缴账单；
// 缴成功后订单在 mockDb 中转为已支付，重新取数即切到已缴清态（按孩子各自记账，不串台）
const paid = computed(function () { return ui.state === 'paid' })

// 取数参数用普通对象：useAsync 会把它原样传给接口（Ref 参数不会被解包）
const params = { childId: currentChildId.value, paid: paid.value }
const { data, loading, error, reload } = useAsync<any>('/v1/bff/parent/fees', params)

// 切换「当前孩子」后重新取数
watch(currentChildId, function (id) {
  params.childId = id
  reload()
  payOpen.value = false
  detailOpen.value = false
  serviceOpen.value = false
})
// 控制台切换「默认 / 已缴清」后重新取数
watch(paid, function (v) {
  params.paid = v
  reload()
})

// 未确认孩子 / 接口空态：不展示任何孩子数据
const noChild = computed(function () { return !session.child || !!(data.value && data.value.empty) })
const showSkeleton = computed(function () {
  if (noChild.value || error.value) return false
  if (!data.value) return true
  return data.value.childId !== currentChildId.value
})
const isEmpty = computed(function () { return ui.state === 'empty' })

const orders = computed(function () {
  return data.value && !data.value.empty && Array.isArray(data.value.orders) ? data.value.orders : []
})
const invoices = computed(function () {
  return data.value && !data.value.empty && Array.isArray(data.value.invoices) ? data.value.invoices : []
})
const unpaidOrders = computed(function () {
  return orders.value.filter(function (o: any) { return o.status === 'unpaid' })
})

// 校园服务本地办理记录：按孩子 + 服务 id 持久化到 localStore（parent.fees.services）
interface ServiceRecord { status: 'done'; at: string; detail: string; fields?: Record<string, string> }
type ServiceStore = Record<string, Record<string, ServiceRecord>>
function loadServiceStore(): ServiceStore {
  const raw = readLocal<ServiceStore>(FEES_SERVICES_KEY, {})
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
}
const serviceStore = ref<ServiceStore>(loadServiceStore())
const childServiceRecords = computed(function () {
  const all = serviceStore.value
  return all && currentChildId.value && all[currentChildId.value] ? all[currentChildId.value] : {}
})
const services = computed(function () {
  const list = data.value && !data.value.empty && Array.isArray(data.value.services) ? data.value.services : []
  const records = childServiceRecords.value
  return list.map(function (s: any) {
    const rec = records[s.id]
    return {
      ...s,
      done: !!(rec && rec.status === 'done'),
      doneAt: rec ? rec.at : '',
      doneDetail: rec ? rec.detail : ''
    }
  })
})

// 统计从实际订单 / 发票 / 本地办理记录推导，缴费或办理后即时更新
function parseAmount(text: unknown): number {
  const n = parseFloat(String(text === undefined || text === null ? '' : text).replace(/[^\d.]/g, ''))
  return Number.isFinite(n) ? n : 0
}
const paidTotal = computed(function () {
  return orders.value.filter(function (o: any) { return o.status === 'paid' })
    .reduce(function (sum: number, o: any) { return sum + parseAmount(o.amount) }, 0)
})
const doneServiceCount = computed(function () {
  const records = childServiceRecords.value
  return Object.keys(records).filter(function (k) { return records[k] && records[k].status === 'done' }).length
})
const stats = computed<StatItem[]>(function () {
  if (data.value && data.value.noPaymentBackend) {
    return [
      { label: '待缴费账单', value: '未接入', icon: 'receipt' },
      { label: '已缴费金额', value: '未接入', icon: 'wallet' },
      { label: '可开具发票', value: '未接入', icon: 'file-text' },
      { label: '已办理服务', value: '未接入', icon: 'check-circle' }
    ] as StatItem[]
  }
  const first = unpaidOrders.value[0]
  return [
    { label: '待缴费账单', value: String(unpaidOrders.value.length), unit: '笔 · ' + (first ? first.amount : '¥0.00'), icon: 'receipt' },
    { label: '已缴费金额', value: '¥' + paidTotal.value.toFixed(2), icon: 'wallet' },
    { label: '可开具发票', value: String(invoices.value.length), unit: '张', icon: 'file-text' },
    { label: '已办理服务', value: String(doneServiceCount.value), unit: '项', icon: 'check-circle' }
  ] as StatItem[]
})

const chip = ref('all')
const chipOptions = computed(function () {
  const list = data.value ? data.value.chips : []
  if (data.value && data.value.noPaymentBackend) {
    return list.map(function (c: any) { return { key: c.key, label: c.label } })
  }
  const listOrders = orders.value
  return list.map(function (c: any) {
    let count: number | undefined
    if (c.key === 'all') count = listOrders.length
    else if (c.key === 'unpaid') count = listOrders.filter(function (o: any) { return o.status === 'unpaid' }).length
    else if (c.key === 'paid') count = listOrders.filter(function (o: any) { return o.status === 'paid' }).length
    else if (c.key === 'service') count = listOrders.filter(function (o: any) { return o.serviceKey === 'service' }).length
    else if (c.key === 'invoice') count = invoices.value.length
    return { key: c.key, label: c.label, count: count }
  })
})

// 列表筛选用 computed 过滤
const filteredOrders = computed(function () {
  const list = orders.value
  if (chip.value === 'unpaid') return list.filter(function (o: any) { return o.status === 'unpaid' })
  if (chip.value === 'paid') return list.filter(function (o: any) { return o.status === 'paid' })
  if (chip.value === 'service') return list.filter(function (o: any) { return o.serviceKey === 'service' })
  return list
})

// ---- 缴费弹窗 ----
const payOpen = ref(false)
const paying = ref(false)
const confirming = ref(false)
const payMethod = ref('wechat')
const payError = ref('')
const payOrderId = ref('')
let payTrigger: HTMLElement | null = null

const payOrder = computed(function () {
  return orders.value.find(function (o: any) { return o.id === payOrderId.value }) || null
})

function openPay(orderId: string, e?: Event) {
  if (paying.value || confirming.value) return
  if (e && e.currentTarget instanceof HTMLElement) payTrigger = e.currentTarget
  payOrderId.value = orderId
  payMethod.value = 'wechat'
  payError.value = ''
  payOpen.value = true
}
function closePay() {
  if (paying.value) return
  payOpen.value = false
}
watch(payOpen, function (open) {
  if (open) return
  nextTick(function () {
    if (payTrigger && payTrigger.isConnected) payTrigger.focus()
    payTrigger = null
  })
})

async function confirmPay() {
  if (paying.value || confirming.value) return
  if (!payMethod.value) {
    payError.value = '请选择支付方式'
    return
  }
  const order = payOrder.value
  if (!order) return
  if (order.status === 'paid') {
    payError.value = '这笔订单已支付，无需重复缴费'
    return
  }
  // 二次确认，避免误触或重复支付
  confirming.value = true
  let ok = false
  try {
    ok = await ui.confirm('确认支付 ' + order.amount + ' 给「' + order.title + '」？支付后可在订单记录中查看电子发票。', '确认支付')
  } finally {
    confirming.value = false
  }
  if (!ok) return
  if (paying.value) return
  paying.value = true
  payError.value = ''
  try {
    await apiPost('/v1/bff/parent/fees/pay', {
      childId: currentChildId.value,
      orderId: order.id,
      method: payMethod.value
    }, newIdempotencyKey())
    ui.toast('缴费成功，可在订单记录中查看电子发票')
    payOpen.value = false
    reload()
  } catch (e: any) {
    payError.value = e.userMessage || '这次支付没能完成，请稍后再试一次。'
    ui.toast(payError.value, 'bad')
  } finally {
    paying.value = false
  }
}

// ---- 电子发票下载（本地生成可打印 HTML：订单号 / 项目 / 金额 / 状态 / 缴费时间 / 学生 / 家长 / 学校）----
function compactDate(date: string): string {
  const raw = String(date || '').trim()
  return /^\d{4}-\d{2}-\d{2}/.test(raw) ? raw.slice(0, 10).replace(/-/g, '') : isoDate().replace(/-/g, '')
}
function orderNoOf(o: any): string {
  return 'PE-' + String(currentChildId.value || '').toUpperCase() + '-' + String(o.id || '').toUpperCase()
}
function invoiceNoForOrder(o: any, inv: any | null): string {
  const payDate = o.payTime && o.payTime !== '—' ? o.payTime : isoDate()
  return 'FP-' + compactDate(inv ? inv.date : payDate) + '-' + String(currentChildId.value || '').toUpperCase() + '-' +
    String(o.id || '').replace(/^inv-/, '').toUpperCase()
}
function invoiceNoForRecord(inv: any): string {
  return 'FP-' + compactDate(inv.date) + '-' + String(currentChildId.value || '').toUpperCase() + '-' +
    String(inv.id || '').replace(/^inv-/, '').toUpperCase()
}
function runInvoiceDownload(opts: any) {
  const ok = downloadInvoice(opts)
  if (ok) ui.toast('电子发票已生成并下载')
  else ui.toast('没能开始下载，请检查浏览器下载权限', 'bad')
}
function downloadInvoiceRecord(inv: any) {
  const matched = orders.value.find(function (o: any) { return o.title === inv.title && o.status === 'paid' })
  runInvoiceDownload({
    invoiceNo: invoiceNoForRecord(inv),
    title: inv.title,
    amount: inv.amount,
    status: '已开具',
    paidAt: inv.date || (matched ? matched.payTime : ''),
    issuedAt: inv.date || isoDate(),
    buyer: buyerName.value,
    student: childName.value,
    school: childSchool.value,
    items: [{ name: inv.title + (matched ? '（订单号 ' + orderNoOf(matched) + '）' : ''), amount: inv.amount }]
  })
}
function downloadInvoiceForOrder(o: any) {
  const inv = invoices.value.find(function (x: any) { return x.title === o.title }) || null
  const paidAt = o.payTime && o.payTime !== '—' ? o.payTime : isoDate()
  runInvoiceDownload({
    invoiceNo: invoiceNoForOrder(o, inv),
    title: o.title,
    amount: o.amount,
    status: inv ? '已开具' : '已缴费',
    paidAt: paidAt,
    issuedAt: inv ? inv.date : isoDate(),
    buyer: buyerName.value,
    student: childName.value,
    school: childSchool.value,
    items: [{ name: o.title + '（订单号 ' + orderNoOf(o) + '）', amount: o.amount }]
  })
}

// ---- 校园服务本地办理弹窗 ----
const serviceOpen = ref(false)
const serviceTargetId = ref('')
const serviceForm = reactive({ plan: '', line: '', stop: '', contact: '', note: '' })
const serviceErrors = ref<Record<string, string>>({})
let serviceTrigger: HTMLElement | null = null
const SERVICE_PLANS = ['下周整周（周一至周五）', '下周一、三、五', '下周二、周四']
const SERVICE_LINES = ['1 号线', '2 号线', '3 号线']
const serviceTarget = computed(function () {
  return services.value.find(function (s: any) { return s.id === serviceTargetId.value }) || null
})
function defaultLineFor(s: any): string {
  const m = String(s && s.desc ? s.desc : '').match(/线路\s*(\d)/)
  return m ? m[1] + ' 号线' : '1 号线'
}
function openService(s: any, e?: Event) {
  if (e && e.currentTarget instanceof HTMLElement) serviceTrigger = e.currentTarget
  serviceTargetId.value = s.id
  serviceErrors.value = {}
  const rec = childServiceRecords.value[s.id]
  const f = rec && rec.fields ? rec.fields : {}
  serviceForm.plan = f.plan || SERVICE_PLANS[0]
  serviceForm.line = f.line || defaultLineFor(s)
  serviceForm.stop = f.stop || ''
  serviceForm.contact = f.contact || ''
  serviceForm.note = f.note || ''
  serviceOpen.value = true
}
function closeService() { serviceOpen.value = false }
watch(serviceOpen, function (open) {
  if (open) return
  nextTick(function () {
    if (serviceTrigger && serviceTrigger.isConnected) serviceTrigger.focus()
    serviceTrigger = null
  })
})
function submitService() {
  const s = serviceTarget.value
  if (!s) return
  const e: Record<string, string> = {}
  const fields: Record<string, string> = {}
  let detail = ''
  if (s.id === 's1') {
    if (!serviceForm.plan) e.plan = '请选择用餐方案'
    const note = serviceForm.note.trim()
    if (note.length > 80) e.note = '备注请控制在 80 字以内'
    fields.plan = serviceForm.plan
    if (note) fields.note = note
    detail = '用餐方案：' + serviceForm.plan + (note ? '；备注：' + note : '')
  } else if (s.id === 's2') {
    const stop = serviceForm.stop.trim()
    if (!serviceForm.line) e.line = '请选择校车线路'
    if (!stop) e.stop = '请填写上车点'
    else if (stop.length > 40) e.stop = '上车点请控制在 40 字以内'
    fields.line = serviceForm.line
    fields.stop = stop
    detail = '线路：' + serviceForm.line + '；上车点：' + stop
  } else {
    const contact = serviceForm.contact.trim()
    const note = serviceForm.note.trim()
    if (!isValidMobile(contact)) e.contact = '请输入 11 位联系电话（以 1 开头）'
    if (note.length > 80) e.note = '备注请控制在 80 字以内'
    fields.contact = contact
    if (note) fields.note = note
    detail = '活动：' + s.desc + '；联系电话：' + maskPhone(contact) + (note ? '；备注：' + note : '')
  }
  serviceErrors.value = e
  if (Object.keys(e).length > 0) return
  const nextStore: ServiceStore = { ...serviceStore.value }
  const childRecords: Record<string, ServiceRecord> = { ...(nextStore[currentChildId.value] || {}) }
  childRecords[s.id] = { status: 'done', at: localTimeLabel(new Date()), detail: detail, fields: fields }
  nextStore[currentChildId.value] = childRecords
  writeLocal(FEES_SERVICES_KEY, nextStore)
  serviceStore.value = nextStore
  serviceOpen.value = false
  ui.toast('已办理「' + s.title + '」，办理记录已保存到本机')
}

// ---- 订单详情弹窗：展示该订单已有字段及匹配到的电子发票 ----
const detailOpen = ref(false)
const detailOrderId = ref('')
const detailPanel = ref<HTMLElement | null>(null)
let detailTrigger: HTMLElement | null = null

const detailOrder = computed(function () {
  return orders.value.find(function (o: any) { return o.id === detailOrderId.value }) || null
})
const detailInvoice = computed(function () {
  const o = detailOrder.value
  if (!o) return null
  return invoices.value.find(function (inv: any) { return inv.title === o.title }) || null
})

function openOrder(o: any, e: Event) {
  detailTrigger = e.currentTarget as HTMLElement
  detailOrderId.value = o.id
  detailOpen.value = true
  nextTick(function () { if (detailPanel.value) detailPanel.value.focus() })
}
function closeDetail() {
  detailOpen.value = false
}
watch(detailOpen, function (open) {
  if (open) return
  nextTick(function () {
    if (detailTrigger && detailTrigger.isConnected) detailTrigger.focus()
    detailTrigger = null
  })
})
defineOptions({ name: 'parent-fees-FeesView' })
</script>

<template>
  <div>
    <PageHeader
      title="服务与缴费"
      subtitle="便捷管理课程订单、校园服务与电子发票"
      hero
      hero-theme="campus"
    >
      <template #icon>
        <Icon name="wallet" :size="24" style="color: var(--color-primary)" />
      </template>
    </PageHeader>

    <!-- 未确认孩子：统一空态，不展示任何孩子数据 -->
    <div v-if="noChild" class="card">
      <EmptyState title="还没有已确认的孩子" desc="请先到孩子管理绑定孩子并等待学校确认，确认后这里会显示订单、账单与电子发票。">
        <template #action>
          <button class="btn btn-primary" type="button" @click="router.push('/parent/children')">去孩子管理</button>
        </template>
      </EmptyState>
    </div>

    <!-- 加载：骨架屏 -->
    <div v-else-if="showSkeleton">
      <section class="stats">
        <div v-for="i in 4" :key="i" class="stat">
          <span class="skeleton" style="width: 44px; height: 44px" />
          <div class="grow">
            <div class="skeleton" style="height: 12px; width: 56%" />
            <div class="skeleton" style="height: 24px; width: 48%; margin-top: 8px" />
          </div>
        </div>
      </section>
      <div class="skeleton" style="height: 32px; width: 420px; margin-top: 16px" />
      <div class="card" style="margin-top: 16px"><div class="card-body"><div class="skeleton" style="height: 88px" /></div></div>
      <section class="layout-main-side" style="margin-top: 16px">
        <div class="card"><div class="card-body"><div class="skeleton" style="height: 200px" /></div></div>
        <div class="stack">
          <div v-for="i in 3" :key="i" class="card"><div class="card-body"><div class="skeleton" style="height: 72px" /></div></div>
        </div>
      </section>
    </div>

    <!-- 错误 -->
    <AlertBar v-else-if="error" tone="bad" title="账单信息没能加载出来">
      {{ error }}
      <template #ops>
        <button class="btn btn-sm" type="button" @click="reload">重新加载</button>
      </template>
    </AlertBar>

    <!-- 空态 -->
    <div v-else-if="isEmpty || !data" class="card">
      <EmptyState title="还没有订单与账单" desc="报名课程包或校园服务后，这里会显示待缴账单、订单记录与电子发票。">
        <template #action>
          <button class="btn btn-primary" type="button" @click="ui.setState('default')">回到默认状态</button>
          <button class="btn" type="button" style="margin-left: 8px" @click="chip = 'all'">查看全部订单</button>
        </template>
      </EmptyState>
    </div>

    <template v-else>
      <AlertBar tone="warn" style="margin-bottom: 12px">账单、支付与退款服务尚未接入；当前不显示真实账单，也不会发起任何支付。以下为空数据展示。</AlertBar>
      <section class="stats">
        <StatCard v-for="s in stats" :key="s.label" :item="s" />
      </section>

      <Chips v-model="chip" :options="chipOptions" style="margin-top: 16px" />

      <!-- 账单后端未接入：不得显示“已结清/欠费0笔”等真实账单结论 -->
      <AlertBar v-if="data.noPaymentBackend" tone="info" title="暂无真实账单数据" style="margin-top: 16px">
        账单、支付与退款服务尚未接入，未核对任何真实费用，也不代表已结清或欠费。
      </AlertBar>

      <!-- 默认态：待缴账单卡 -->
      <div v-else-if="data.pending" class="card card-tint" style="margin-top: 16px">
        <div class="card-body row row-between pending-body" style="gap: 16px">
          <div class="row pending-info" style="gap: 16px">
            <span class="stat-ico"><Icon name="receipt" :size="20" /></span>
            <div class="grow">
              <b class="text-sm num">{{ data.pending.title }}</b>
              <div class="hint num" style="margin-top: 4px">
                待缴费 · 缴费截止 <span class="num">{{ data.pending.deadline }}</span> · {{ data.pending.school }} · {{ childName }}
              </div>
            </div>
          </div>
          <div class="row pending-ops" style="gap: 16px">
            <div class="stat-value num">{{ data.pending.amount }}</div>
            <button class="btn btn-primary" type="button" :disabled="paying || confirming" @click="openPay(data.pending.id, $event)">
              <Icon name="wallet" :size="16" />立即缴费
            </button>
          </div>
        </div>
      </div>

      <!-- 已缴清态：成功提示条（仅真实有账单后端时使用） -->
      <AlertBar v-else tone="ok" title="所有账单均已结清" style="margin-top: 16px">
        当前无待缴费账单，历史订单与电子发票可在下方订单记录中查看。
      </AlertBar>

      <section class="layout-main-side" style="margin-top: 16px">
        <!-- 订单记录 / 发票管理 -->
        <div class="card">
          <div class="card-head">
            <Icon :name="chip === 'invoice' ? 'file-text' : 'list-checks'" :size="18" style="color: var(--color-primary)" />
            <h3>{{ chip === 'invoice' ? '电子发票' : '订单记录' }}</h3>
            <span class="hint" style="margin-left: auto">近 3 个月</span>
          </div>

          <!-- 发票为空 -->
          <div v-if="chip === 'invoice' && invoices.length === 0" class="card-body">
            <EmptyState title="暂无可开具的发票" desc="订单支付完成后，可在这里下载电子发票。">
              <template #action>
                <button class="btn btn-sm" type="button" @click="chip = 'all'">回到全部订单</button>
              </template>
            </EmptyState>
          </div>

          <div v-else-if="chip === 'invoice'" class="card-body card-body-flush">
            <div class="table-wrap">
              <table class="table">
                <thead>
                  <tr>
                    <th>发票项目</th>
                    <th class="r">金额</th>
                    <th>开票时间</th>
                    <th>操作</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="inv in invoices" :key="inv.id">
                    <td><div class="cell-main">{{ inv.title }}</div></td>
                    <td class="r num">{{ inv.amount }}</td>
                    <td class="num">{{ inv.date }}</td>
                    <td>
                      <div class="ops">
                        <button type="button" @click="downloadInvoiceRecord(inv)">下载发票</button>
                      </div>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <!-- 订单为空 -->
          <div v-else-if="filteredOrders.length === 0" class="card-body">
            <EmptyState title="该分类下暂无订单" desc="可以回到全部订单，或看看校园服务。">
              <template #action>
                <button class="btn btn-sm" type="button" @click="chip = 'all'">回到全部订单</button>
              </template>
            </EmptyState>
          </div>

          <div v-else class="card-body card-body-flush">
            <div class="table-wrap">
              <table class="table">
                <thead>
                  <tr>
                    <th>订单名称</th>
                    <th>服务类型</th>
                    <th class="r">金额</th>
                    <th>支付时间</th>
                    <th>状态</th>
                    <th>操作</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="o in filteredOrders" :key="o.id">
                    <td><div class="cell-main num">{{ o.title }}</div></td>
                    <td>{{ o.serviceType }}</td>
                    <td class="r num">{{ o.amount }}</td>
                    <td class="num">{{ o.payTime }}</td>
                    <td>
                      <span class="tag" :class="o.status === 'paid' ? 'tag-ok' : 'tag-warn'">
                        {{ o.status === 'paid' ? '已支付' : '待缴费' }}
                      </span>
                    </td>
                    <td>
                      <div class="ops">
                        <button v-if="o.status === 'unpaid'" type="button" :disabled="paying || confirming" @click="openPay(o.id, $event)">立即缴费</button>
                        <template v-else>
                          <button type="button" @click="openOrder(o, $event)">查看详情</button>
                          <button type="button" @click="downloadInvoiceForOrder(o)">下载发票</button>
                        </template>
                      </div>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <!-- 校园服务 -->
        <div class="stack">
          <div v-for="s in services" :key="s.id" class="card">
            <div class="card-head">
              <Icon :name="s.icon" :size="18" style="color: var(--color-primary)" />
              <h3>{{ s.title }}</h3>
              <span v-if="s.done" class="tag tag-ok" style="margin-left: auto">已办理</span>
            </div>
            <div class="card-body row" style="gap: 16px">
              <CoverArt :subject="s.art.subject" :label="s.art.label" ratio="list" />
              <div class="grow service-copy">
                <div class="hint num">{{ s.desc }}</div>
                <div v-if="s.done" class="service-done">
                  <div class="hint num">办理时间：{{ s.doneAt }}</div>
                  <div class="hint num service-detail">{{ s.doneDetail }}</div>
                </div>
                <button class="btn btn-sm service-btn" type="button" style="margin-top: 8px" @click="openService(s, $event)">
                  {{ s.done ? '修改办理信息' : s.action }}
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>
    </template>

    <!-- 订单缴费 -->
    <Modal :open="payOpen" title="订单缴费" size="sm" @close="closePay">
      <div v-if="payOrder" class="msg-card">
        <div class="mc-head">
          <span>订单信息</span>
          <span class="tag tag-warn">待缴费</span>
        </div>
        <div class="mc-grid">
          <span class="muted">订单名称</span><b class="num">{{ payOrder.title }}</b>
          <span class="muted">服务类型</span><span>{{ payOrder.serviceType }}</span>
          <span class="muted">应收金额</span><b class="num">{{ payOrder.amount }}</b>
        </div>
      </div>

      <div class="field" style="margin-top: 16px">
        <label>支付方式</label>
        <div class="field-stack">
          <label
            v-for="m in (data && data.payMethods) || []"
            :key="m.key"
            class="row pay-option"
            :class="{ 'is-active': payMethod === m.key }"
          >
            <span class="check"><input v-model="payMethod" type="radio" name="fee-pay" :value="m.key" :disabled="paying || confirming" /></span>
            <span>{{ m.label }}</span>
            <span v-if="m.tag" class="tag tag-outline">{{ m.tag }}</span>
          </label>
          <p v-if="payError" class="field-error">{{ payError }}</p>
        </div>
      </div>

      <AlertBar v-if="payError" tone="bad" title="支付没有完成">
        {{ payError }}
      </AlertBar>
      <p class="hint" style="margin-top: 8px">缴费记录保存在本机，缴费成功后可在订单记录中查看并下载电子发票。</p>

      <template #foot>
        <button class="btn" type="button" :disabled="paying" @click="closePay">取消</button>
        <button class="btn btn-primary num" type="button" :disabled="paying || confirming || !payOrder || payOrder.status === 'paid'" @click="confirmPay">
          {{ paying ? '正在支付…' : confirming ? '请确认支付…' : '确认支付 ' + (payOrder ? payOrder.amount : '') }}
        </button>
      </template>
    </Modal>

    <!-- 校园服务办理 -->
    <Modal :open="serviceOpen" :title="serviceTarget ? serviceTarget.title : '校园服务'" size="sm" @close="closeService">
      <div v-if="serviceTarget" class="service-form">
        <p class="hint service-form-desc">{{ serviceTarget.desc }}</p>
        <div v-if="serviceTarget.id === 's1'" class="field">
          <label for="fee-s1-plan">用餐方案</label>
          <div class="field-stack">
            <select id="fee-s1-plan" v-model="serviceForm.plan" class="select" :class="{ 'is-error': serviceErrors.plan }">
              <option v-for="p in SERVICE_PLANS" :key="p" :value="p">{{ p }}</option>
            </select>
            <p v-if="serviceErrors.plan" class="field-error">{{ serviceErrors.plan }}</p>
          </div>
        </div>
        <template v-else-if="serviceTarget.id === 's2'">
          <div class="field">
            <label for="fee-s2-line">校车线路</label>
            <div class="field-stack">
              <select id="fee-s2-line" v-model="serviceForm.line" class="select" :class="{ 'is-error': serviceErrors.line }">
                <option v-for="l in SERVICE_LINES" :key="l" :value="l">{{ l }}</option>
              </select>
              <p v-if="serviceErrors.line" class="field-error">{{ serviceErrors.line }}</p>
            </div>
          </div>
          <div class="field">
            <label for="fee-s2-stop">上车点</label>
            <div class="field-stack">
              <input
                id="fee-s2-stop"
                v-model="serviceForm.stop"
                class="input"
                type="text"
                maxlength="40"
                placeholder="如：幸福路小区南门"
                :class="{ 'is-error': serviceErrors.stop }"
                :aria-invalid="!!serviceErrors.stop"
                :aria-describedby="serviceErrors.stop ? 'fee-s2-stop-err' : undefined"
                @input="serviceErrors = { ...serviceErrors, stop: '' }"
              />
              <p v-if="serviceErrors.stop" id="fee-s2-stop-err" class="field-error">{{ serviceErrors.stop }}</p>
            </div>
          </div>
        </template>
        <template v-else>
          <div class="field">
            <label for="fee-s3-contact">联系电话</label>
            <div class="field-stack">
              <input
                id="fee-s3-contact"
                v-model="serviceForm.contact"
                class="input num"
                type="tel"
                inputmode="numeric"
                maxlength="11"
                placeholder="请输入 11 位手机号"
                :class="{ 'is-error': serviceErrors.contact }"
                :aria-invalid="!!serviceErrors.contact"
                :aria-describedby="serviceErrors.contact ? 'fee-s3-contact-err' : undefined"
                @input="serviceErrors = { ...serviceErrors, contact: '' }"
              />
              <p v-if="serviceErrors.contact" id="fee-s3-contact-err" class="field-error">{{ serviceErrors.contact }}</p>
            </div>
          </div>
        </template>
        <div class="field">
          <label for="fee-svc-note">备注（选填）</label>
          <div class="field-stack">
            <input
              id="fee-svc-note"
              v-model="serviceForm.note"
              class="input"
              type="text"
              maxlength="80"
              placeholder="补充说明，如饮食禁忌、接送需求等"
              :class="{ 'is-error': serviceErrors.note }"
              :aria-invalid="!!serviceErrors.note"
              :aria-describedby="serviceErrors.note ? 'fee-svc-note-err' : undefined"
              @input="serviceErrors = { ...serviceErrors, note: '' }"
            />
            <p v-if="serviceErrors.note" id="fee-svc-note-err" class="field-error">{{ serviceErrors.note }}</p>
          </div>
        </div>
        <p class="hint">提交后办理状态与时间会记录在本机，可在服务卡片中查看或修改。</p>
      </div>
      <template #foot>
        <button class="btn" type="button" @click="closeService">取消</button>
        <button class="btn btn-primary" type="button" @click="submitService">{{ serviceTarget && serviceTarget.done ? '保存修改' : '确认办理' }}</button>
      </template>
    </Modal>

    <!-- 订单详情 -->
    <Modal :open="detailOpen" title="订单详情" size="md" @close="closeDetail">
      <div v-if="detailOrder" ref="detailPanel" tabindex="-1" class="detail-panel">
        <div class="msg-card">
          <div class="mc-head">
            <span>订单信息</span>
            <span class="tag" :class="detailOrder.status === 'paid' ? 'tag-ok' : 'tag-warn'">
              {{ detailOrder.status === 'paid' ? '已支付' : '待缴费' }}
            </span>
          </div>
          <div class="mc-grid">
            <span class="muted">订单号</span><span class="num">{{ orderNoOf(detailOrder) }}</span>
            <span class="muted">订单名称</span><b>{{ detailOrder.title }}</b>
            <span class="muted">服务类型</span><span>{{ detailOrder.serviceType }}</span>
            <span class="muted">订单金额</span><b class="num">{{ detailOrder.amount }}</b>
            <span class="muted">缴费孩子</span><span>{{ childName }}</span>
            <span class="muted">支付时间</span><span class="num">{{ detailOrder.status === 'paid' ? detailOrder.payTime : '待缴费' }}</span>
          </div>
        </div>
        <div v-if="detailInvoice" class="msg-card" style="margin-top: 16px">
          <div class="mc-head"><span>电子发票</span><span class="tag tag-ok">已开具</span></div>
          <div class="mc-grid">
            <span class="muted">发票编号</span><span class="num">{{ invoiceNoForOrder(detailOrder, detailInvoice) }}</span>
            <span class="muted">发票项目</span><b>{{ detailInvoice.title }}</b>
            <span class="muted">开票金额</span><b class="num">{{ detailInvoice.amount }}</b>
            <span class="muted">开票时间</span><span class="num">{{ detailInvoice.date }}</span>
          </div>
        </div>
        <p v-else-if="detailOrder.status === 'paid'" class="hint" style="margin-top: 16px">可点击下方「下载发票」生成该订单的电子发票。</p>
      </div>
      <template #foot>
        <button class="btn" type="button" @click="closeDetail">关闭</button>
        <button v-if="detailOrder && detailOrder.status === 'paid'" class="btn btn-primary" type="button" @click="downloadInvoiceForOrder(detailOrder)">下载发票</button>
      </template>
    </Modal>
  </div>
</template>

<style scoped>
.stats { grid-template-columns: repeat(4, minmax(0, 1fr)); }
/* 订单详情：窄屏信息值可换行，避免撑破弹窗 */
.mc-grid b, .mc-grid span { min-width: 0; overflow-wrap: anywhere; }
/* 弹窗容器仅承接初始焦点，去掉整块容器焦点框 */
.detail-panel:focus, .detail-panel:focus-visible { outline: none; }
.pay-option {
  padding: 8px 12px; border: 1px solid var(--color-line); border-radius: 8px;
  cursor: pointer; transition: border-color .12s, background .12s;
}
.pay-option.is-active { border-color: var(--color-primary); background: var(--color-primary-50); }
.pending-info { min-width: 0; }
.pending-ops { flex-shrink: 0; }
.pending-ops .btn { min-height: 44px; }
.ops button { min-height: 44px; padding: 0 4px; }
.service-copy { min-width: 0; }
.service-done { margin-top: 8px; display: flex; flex-direction: column; gap: 4px; }
.service-detail { overflow-wrap: anywhere; line-height: 1.6; }
.service-btn { min-height: 44px; }
.service-form-desc { margin-bottom: 12px; line-height: 1.6; overflow-wrap: anywhere; }
.service-form .field + .field { margin-top: 16px; }
/* 窄屏：待缴卡片纵向排布，金额保持整行不拆开 */
@media (max-width: 768px) {
  .pending-body { flex-wrap: wrap; }
  .pending-ops { width: 100%; justify-content: space-between; }
  .pending-body .stat-value { white-space: nowrap; }
}
@media (max-width: 900px) {
  .stats { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
</style>
