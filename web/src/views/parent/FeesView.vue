<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useAsync } from '@/composables/useAsync'
import { useSession } from '@/stores/session'
import { useUi } from '@/stores/ui'
import { apiPost } from '@/api/client'
import PageHeader from '@/components/common/PageHeader.vue'
import StatCard from '@/components/common/StatCard.vue'
import Chips from '@/components/common/Chips.vue'
import AlertBar from '@/components/common/AlertBar.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import Modal from '@/components/common/Modal.vue'
import Icon from '@/components/common/Icon.vue'
import CoverArt from '@/components/art/CoverArt.vue'

const session = useSession()
const ui = useUi()

// 规格书 3.3：G-06 有「默认 / 已缴清」两个状态
// 已缴清态是数据分支：控制台切到「已缴清」时接口不返回待缴账单；
// 缴成功后订单在演示状态里转为已支付，重新取数即切到已缴清态（按孩子各自记账，不串台）
const paid = computed(function () { return ui.state === 'paid' })

// 取数参数用普通对象：useAsync 会把它原样传给接口（Ref 参数不会被解包）
const params = { childId: session.childId, paid: paid.value }
const { data, loading, error, reload } = useAsync<any>('/v1/parent/fees', params)

// 切换「当前孩子」后重新取数
watch(function () { return session.childId }, function (id) {
  params.childId = id
  reload()
})
// 控制台切换「默认 / 已缴清」后重新取数
watch(paid, function (v) {
  params.paid = v
  reload()
})

const showSkeleton = computed(function () { return loading.value && !data.value })
const isEmpty = computed(function () { return ui.state === 'empty' })

const chip = ref('all')
const chipOptions = computed(function () {
  const list = data.value ? data.value.chips : []
  const orders = data.value ? data.value.orders : []
  return list.map(function (c: any) {
    let count: number | undefined
    if (c.key === 'all') count = orders.length
    else if (c.key === 'unpaid') count = orders.filter(function (o: any) { return o.status === 'unpaid' }).length
    else if (c.key === 'paid') count = orders.filter(function (o: any) { return o.status === 'paid' }).length
    else if (c.key === 'service') count = orders.filter(function (o: any) { return o.serviceKey === 'service' }).length
    else if (c.key === 'invoice') count = data.value ? data.value.invoices.length : 0
    return { key: c.key, label: c.label, count: count }
  })
})

// 列表筛选用 computed 过滤
const filteredOrders = computed(function () {
  const orders = data.value ? data.value.orders : []
  if (chip.value === 'unpaid') return orders.filter(function (o: any) { return o.status === 'unpaid' })
  if (chip.value === 'paid') return orders.filter(function (o: any) { return o.status === 'paid' })
  if (chip.value === 'service') return orders.filter(function (o: any) { return o.serviceKey === 'service' })
  return orders
})

// ---- 缴费弹窗 ----
const payOpen = ref(false)
const paying = ref(false)
const payMethod = ref('wechat')
const payError = ref('')
const payOrderId = ref('')
let payTrigger: HTMLElement | null = null

const payOrder = computed(function () {
  const orders = data.value ? data.value.orders : []
  return orders.find(function (o: any) { return o.id === payOrderId.value }) || null
})

function openPay(orderId: string, e?: Event) {
  if (e && e.currentTarget instanceof HTMLElement) payTrigger = e.currentTarget
  payOrderId.value = orderId
  payMethod.value = 'wechat'
  payError.value = ''
  payOpen.value = true
}
watch(payOpen, function (open) {
  if (open) return
  nextTick(function () {
    if (payTrigger && payTrigger.isConnected) payTrigger.focus()
    payTrigger = null
  })
})

async function confirmPay() {
  if (!payMethod.value) {
    payError.value = '请选择支付方式'
    return
  }
  if (!payOrder.value || paying.value) return
  paying.value = true
  payError.value = ''
  try {
    await apiPost('/v1/parent/fees/pay', {
      childId: session.childId,
      orderId: payOrder.value.id,
      method: payMethod.value
    })
    ui.toast('缴费成功，可在订单记录中下载电子发票')
    payOpen.value = false
    reload()
  } catch (e: any) {
    payError.value = e.userMessage || '这次支付没能完成，请稍后再试一次。'
    ui.toast(payError.value, 'bad')
  } finally {
    paying.value = false
  }
}

function todo(label: string) {
  ui.toast('「' + label + '」正在准备中，请先体验其他功能。', 'warn')
}
function downloadInvoice() {
  ui.toast('发票下载中（演示）')
}

// ---- 订单详情弹窗：展示该订单已有字段及匹配到的电子发票 ----
const detailOpen = ref(false)
const detailOrderId = ref('')
const detailPanel = ref<HTMLElement | null>(null)
let detailTrigger: HTMLElement | null = null

const detailOrder = computed(function () {
  const orders = data.value ? data.value.orders : []
  return orders.find(function (o: any) { return o.id === detailOrderId.value }) || null
})
const detailInvoice = computed(function () {
  const o = detailOrder.value
  if (!o) return null
  const invoices = data.value ? data.value.invoices : []
  return invoices.find(function (inv: any) { return inv.title === o.title }) || null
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
      <template #actions>
        <span class="tag tag-outline">演示数据</span>
      </template>
    </PageHeader>

    <!-- 加载：骨架屏 -->
    <div v-if="showSkeleton">
      <section class="stats stats-3">
        <div v-for="i in 3" :key="i" class="stat">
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
      <section class="stats stats-3">
        <StatCard v-for="s in data.stats" :key="s.label" :item="s" />
      </section>

      <Chips v-model="chip" :options="chipOptions" style="margin-top: 16px" />

      <!-- 默认态：待缴账单卡 -->
      <div v-if="data.pending" class="card card-tint" style="margin-top: 16px">
        <div class="card-body row row-between" style="gap: 16px">
          <div class="row" style="gap: 16px">
            <span class="stat-ico"><Icon name="receipt" :size="20" /></span>
            <div>
              <b class="text-sm num">{{ data.pending.title }}</b>
              <div class="hint" style="margin-top: 4px">
                待缴费 · 缴费截止 <span class="num">{{ data.pending.deadline }}</span> · {{ data.pending.school }} · {{ data.childName }}
              </div>
            </div>
          </div>
          <div class="row" style="gap: 16px">
            <div class="stat-value num">{{ data.pending.amount }}</div>
            <button class="btn btn-primary" type="button" @click="openPay(data.pending.id, $event)">
              <Icon name="wallet" :size="16" />立即缴费
            </button>
          </div>
        </div>
      </div>

      <!-- 已缴清态：成功提示条 -->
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
          <div v-if="chip === 'invoice' && data.invoices.length === 0" class="card-body">
            <EmptyState title="暂无可开具的发票" desc="订单支付完成后，可在这里申请并下载电子发票。">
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
                  <tr v-for="inv in data.invoices" :key="inv.id">
                    <td><div class="cell-main">{{ inv.title }}</div></td>
                    <td class="r num">{{ inv.amount }}</td>
                    <td class="num">{{ inv.date }}</td>
                    <td>
                      <div class="ops">
                        <button type="button" @click="downloadInvoice">下载发票</button>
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
                        <button v-if="o.status === 'unpaid'" type="button" @click="openPay(o.id, $event)">立即缴费</button>
                        <template v-else>
                          <button type="button" @click="openOrder(o, $event)">查看详情</button>
                          <button type="button" @click="downloadInvoice">下载发票</button>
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
          <div v-for="s in data.services" :key="s.id" class="card">
            <div class="card-head">
              <Icon :name="s.icon" :size="18" style="color: var(--color-primary)" />
              <h3>{{ s.title }}</h3>
            </div>
            <div class="card-body row" style="gap: 16px">
              <CoverArt :subject="s.art.subject" :label="s.art.label" ratio="list" />
              <div class="grow">
                <div class="hint num">{{ s.desc }}</div>
                <button class="btn btn-sm" type="button" style="margin-top: 8px" @click="todo(s.title)">{{ s.action }}</button>
              </div>
            </div>
          </div>
        </div>
      </section>
    </template>

    <!-- 订单缴费 -->
    <Modal :open="payOpen" title="订单缴费" size="sm" @close="payOpen = false">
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
            <span class="check"><input v-model="payMethod" type="radio" name="fee-pay" :value="m.key" /></span>
            <span>{{ m.label }}</span>
            <span v-if="m.tag" class="tag tag-outline">{{ m.tag }}</span>
          </label>
          <p v-if="payError" class="field-error">{{ payError }}</p>
        </div>
      </div>

      <AlertBar v-if="payError" tone="bad" title="支付没有完成">
        {{ payError }}
      </AlertBar>
      <p class="hint" style="margin-top: 8px">缴费成功后可在订单记录中下载电子发票。</p>

      <template #foot>
        <button class="btn" type="button" @click="payOpen = false">取消</button>
        <button class="btn btn-primary num" type="button" :disabled="paying || !payOrder" @click="confirmPay">
          {{ paying ? '正在支付…' : '确认支付 ' + (payOrder ? payOrder.amount : '') }}
        </button>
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
            <span class="muted">订单名称</span><b>{{ detailOrder.title }}</b>
            <span class="muted">服务类型</span><span>{{ detailOrder.serviceType }}</span>
            <span class="muted">订单金额</span><b class="num">{{ detailOrder.amount }}</b>
            <span class="muted">缴费孩子</span><span>{{ data ? data.childName : '' }}</span>
            <span class="muted">支付时间</span><span class="num">{{ detailOrder.status === 'paid' ? detailOrder.payTime : '待缴费' }}</span>
          </div>
        </div>
        <div v-if="detailInvoice" class="msg-card" style="margin-top: 16px">
          <div class="mc-head"><span>电子发票</span><span class="tag tag-ok">已开具</span></div>
          <div class="mc-grid">
            <span class="muted">发票项目</span><b>{{ detailInvoice.title }}</b>
            <span class="muted">开票金额</span><b class="num">{{ detailInvoice.amount }}</b>
            <span class="muted">开票时间</span><span class="num">{{ detailInvoice.date }}</span>
          </div>
        </div>
        <p v-else-if="detailOrder.status === 'paid'" class="hint" style="margin-top: 16px">这张订单暂未开具电子发票。</p>
      </div>
      <template #foot>
        <button class="btn" type="button" @click="closeDetail">关闭</button>
        <button v-if="detailInvoice" class="btn btn-primary" type="button" @click="downloadInvoice">下载发票</button>
      </template>
    </Modal>
  </div>
</template>

<style scoped>
/* 指标条 3 列：≤1200 / ≤768 与全局 .stats 一致降为 2 列 */
.stats-3 { grid-template-columns: repeat(3, minmax(0, 1fr)); }
/* 订单详情：窄屏信息值可换行，避免撑破弹窗 */
.mc-grid b, .mc-grid span { min-width: 0; overflow-wrap: anywhere; }
/* 弹窗容器仅承接初始焦点，去掉整块容器焦点框 */
.detail-panel:focus, .detail-panel:focus-visible { outline: none; }
.pay-option {
  padding: 8px 12px; border: 1px solid var(--color-line); border-radius: 8px;
  cursor: pointer; transition: border-color .12s, background .12s;
}
.pay-option.is-active { border-color: var(--color-primary); background: var(--color-primary-50); }
@media (max-width: 1200px) {
  .stats-3 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (max-width: 768px) {
  .stats-3 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
</style>
