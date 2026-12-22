<script setup lang="ts">
import { computed, nextTick, reactive, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useAsync } from '@/composables/useAsync'
import { useSession } from '@/stores/session'
import { useUi } from '@/stores/ui'
import { apiPost, newIdempotencyKey } from '@/api/client'
import { todayOffset } from '@/utils/date'
import PageHeader from '@/components/common/PageHeader.vue'
import StatCard from '@/components/common/StatCard.vue'
import Chips from '@/components/common/Chips.vue'
import AlertBar from '@/components/common/AlertBar.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import Modal from '@/components/common/Modal.vue'
import Icon from '@/components/common/Icon.vue'

const router = useRouter()
const session = useSession()
const ui = useUi()

// 接口参数只取已确认孩子的 session.childId（session.child 为空时传空串，接口返回空态负载）
const currentChildId = computed(function () { return session.child ? session.childId : '' })
const childName = computed(function () { return session.child ? session.child.name : '' })

const params = { childId: currentChildId.value }
const { data, loading, error, reload } = useAsync<any>('/v1/bff/parent/schedule', params)

// 切换「当前孩子」后重新取数
watch(currentChildId, function (id) {
  params.childId = id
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

// 孩子切换 chips 只列已确认孩子，与顶栏胶囊共用同一状态源（session.childId）
const childOptions = computed(function () {
  return session.children.map(function (c) {
    return { key: c.id, label: c.name + ' · ' + c.klass }
  })
})
function pickChild(id: string) {
  if (id === currentChildId.value) return
  const ok = session.setChild(id)
  if (ok) ui.toast('已切换为「' + (session.child ? session.child.name : '') + '」的数据')
}
function goChildren() {
  router.push('/parent/children')
}

// ---- 在线请假弹窗 ----
const leaveOpen = ref(false)
const submitting = ref(false)
const leaveForm = reactive({ childId: '', type: '病假', date: '', reason: '' })
const leaveErrors = ref<Record<string, string>>({})
const leaveBtn = ref<HTMLElement | null>(null)
let leaveTrigger: HTMLElement | null = null

function openLeave(e?: Event) {
  if (!currentChildId.value) {
    ui.toast('请先绑定并确认孩子，再提交请假申请')
    goChildren()
    return
  }
  const from = e && e.currentTarget instanceof HTMLElement ? e.currentTarget : null
  leaveTrigger = from && from.isConnected ? from : leaveBtn.value
  leaveForm.childId = currentChildId.value
  leaveForm.type = '病假'
  // 默认请假日期按当天推算（明天），不写死日期
  leaveForm.date = todayOffset(1)
  leaveForm.reason = ''
  leaveErrors.value = {}
  leaveOpen.value = true
}
watch(leaveOpen, function (open) {
  if (open) return
  nextTick(function () {
    if (leaveTrigger && leaveTrigger.isConnected) leaveTrigger.focus()
    leaveTrigger = null
  })
})
watch(currentChildId, function () {
  leaveOpen.value = false
})

function validateLeave(): boolean {
  const e: Record<string, string> = {}
  const confirmed = session.children.some(function (c) { return c.id === leaveForm.childId })
  if (!leaveForm.childId) e.childId = '请选择请假孩子'
  else if (!confirmed) e.childId = '只能为已确认的孩子请假'
  if (!leaveForm.type) e.type = '请选择请假类型'
  if (!leaveForm.date) e.date = '请选择请假日期'
  if (!leaveForm.reason.trim()) e.reason = '请简单说明请假原因'
  leaveErrors.value = e
  return Object.keys(e).length === 0
}

async function submitLeave() {
  if (submitting.value) return
  if (!validateLeave()) return
  submitting.value = true
  try {
    await apiPost('/v1/bff/parent/leave', {
      childId: leaveForm.childId,
      type: leaveForm.type,
      date: leaveForm.date,
      reason: leaveForm.reason.trim()
    }, newIdempotencyKey())
    ui.toast('请假申请已记录，可在申请历史中查看')
    leaveOpen.value = false
    reload()
  } catch (e: any) {
    ui.toast(e.userMessage || '这次提交没能完成，请稍后再试一次。', 'bad')
  } finally {
    submitting.value = false
  }
}

// ---- 申请历史：展示当前孩子已有的请假申请（含提交时间与审批状态）----
const historyOpen = ref(false)
const historyPanel = ref<HTMLElement | null>(null)
let historyTrigger: HTMLElement | null = null

function openHistory(e: Event) {
  if (noChild.value) return
  historyTrigger = e.currentTarget as HTMLElement
  historyOpen.value = true
  nextTick(function () { if (historyPanel.value) historyPanel.value.focus() })
}
function closeHistory() {
  historyOpen.value = false
}
watch(historyOpen, function (open) {
  if (open) return
  nextTick(function () {
    if (historyTrigger && historyTrigger.isConnected) historyTrigger.focus()
    historyTrigger = null
  })
})
watch(currentChildId, function () {
  historyOpen.value = false
})
function leaveFromHistory() {
  historyTrigger = null
  historyOpen.value = false
  openLeave()
}

defineOptions({ name: 'parent-schedule-ScheduleView' })
</script>

<template>
  <div>
    <PageHeader
      title="课表与考勤"
      :subtitle="childName ? '查看' + childName + '的每周课程安排与每日到校、直播考勤记录' : '查看孩子的每周课程安排与每日到校、直播考勤记录'"
      hero
      hero-theme="campus"
    >
      <template #icon>
        <Icon name="calendar" :size="24" style="color: var(--color-primary)" />
      </template>
      <template #actions>
        <button
          ref="leaveBtn"
          class="btn btn-primary"
          type="button"
          :disabled="!session.child"
          :title="!session.child ? '请先绑定并确认孩子' : undefined"
          @click="openLeave"
        >
          <Icon name="plus" :size="16" />在线请假
        </button>
      </template>
    </PageHeader>

    <!-- 未确认孩子：统一空态 -->
    <div v-if="noChild" class="card" style="margin-top: 16px">
      <EmptyState title="还没有已确认的孩子" desc="请先到孩子管理绑定孩子并等待学校确认，确认后这里会显示课表与考勤。">
        <template #action>
          <button class="btn btn-primary" type="button" @click="goChildren">去孩子管理</button>
        </template>
      </EmptyState>
    </div>

    <template v-else>
      <!-- 孩子切换：只列已确认孩子，与顶栏胶囊同一状态源 -->
      <Chips :model-value="currentChildId" :options="childOptions" @update:model-value="pickChild" />

      <!-- 加载：骨架屏 -->
      <div v-if="showSkeleton">
        <section class="stats" style="margin-top: 16px">
          <div v-for="i in 4" :key="i" class="stat">
            <span class="skeleton" style="width: 44px; height: 44px" />
            <div class="grow">
              <div class="skeleton" style="height: 12px; width: 56%" />
              <div class="skeleton" style="height: 24px; width: 40%; margin-top: 8px" />
            </div>
          </div>
        </section>
        <section class="layout-main-side" style="margin-top: 16px">
          <div class="card"><div class="card-body"><div class="skeleton" style="height: 360px" /></div></div>
          <div class="stack">
            <div class="card"><div class="card-body"><div class="skeleton" style="height: 200px" /></div></div>
            <div class="card"><div class="card-body"><div class="skeleton" style="height: 160px" /></div></div>
          </div>
        </section>
      </div>

      <!-- 错误 -->
      <AlertBar v-else-if="error" tone="bad" title="课表与考勤没能加载出来" style="margin-top: 16px">
        {{ error }}
        <template #ops>
          <button class="btn btn-sm" type="button" @click="reload">重新加载</button>
        </template>
      </AlertBar>

      <!-- 空态 -->
      <div v-else-if="isEmpty || !data" class="card" style="margin-top: 16px">
        <EmptyState title="还没有课表与考勤数据" desc="排课与考勤记录同步后，这里会显示每周课表和打卡记录。">
          <template #action>
            <button class="btn btn-primary" type="button" @click="ui.setState('default')">回到默认状态</button>
            <button class="btn" type="button" style="margin-left: 8px" @click="openLeave">在线请假</button>
          </template>
        </EmptyState>
      </div>

      <template v-else>
        <section class="stats" style="margin-top: 16px">
          <StatCard v-for="s in data.stats" :key="s.label" :item="s" />
        </section>

        <section class="layout-main-side" style="margin-top: 16px">
          <!-- 每周课表 -->
          <div class="card">
            <div class="card-head">
              <Icon name="calendar" :size="18" style="color: var(--color-primary)" />
              <h3>{{ data.childName }} · 每周课表</h3>
              <span class="tag tag-outline" style="margin-left: auto">周一至周五</span>
            </div>
            <div class="card-body card-body-flush">
              <div class="table-wrap">
                <table class="table timetable">
                  <thead>
                    <tr>
                      <th>时间</th>
                      <th v-for="d in data.days" :key="d">{{ d }}</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="(row, i) in data.timetable" :key="i">
                      <td>
                        <div class="cell-main num">{{ row.time }}</div>
                        <div class="cell-sub">{{ row.no }}</div>
                      </td>
                      <td v-for="(cell, j) in row.cells" :key="j">
                        <template v-if="cell">
                          <div class="cell-main">{{ cell.subject }}</div>
                          <div class="cell-sub">{{ cell.teacher }}</div>
                        </template>
                        <span v-else class="cell-sub">—</span>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          <div class="stack">
            <!-- 今日考勤打卡 -->
            <div class="card">
              <div class="card-head">
                <Icon name="check-circle" :size="18" style="color: var(--color-primary)" />
                <h3>今日考勤打卡</h3>
                <span class="tag tag-ok" style="margin-left: auto">{{ data.attendance.tag }}</span>
              </div>
              <div class="card-body">
                <div class="timeline">
                  <div
                    v-for="(it, i) in data.attendance.timeline"
                    :key="i"
                    class="tl-item"
                    :class="{ 'is-muted': it.muted }"
                  >
                    <div class="tl-row">
                      <div>
                        <div class="tl-time num">{{ it.time }}</div>
                        <div class="tl-title">{{ it.title }}</div>
                      </div>
                      <span v-if="it.tag" class="tag" :class="it.tag.tone ? 'tag-' + it.tag.tone : ''">{{ it.tag.text }}</span>
                    </div>
                  </div>
                </div>
                <AlertBar tone="ok" style="margin-top: 16px">{{ data.attendance.summary }}</AlertBar>
              </div>
            </div>

            <!-- 请假申请记录 -->
            <div class="card">
              <div class="card-head">
                <Icon name="file-text" :size="18" style="color: var(--color-primary)" />
                <h3>请假申请记录</h3>
                <button class="more more-btn" type="button" @click="openHistory">申请历史</button>
              </div>
              <div class="card-body card-body-flush">
                <div v-if="data.leaveRecords.length === 0">
                  <EmptyState
                    title="暂无请假记录"
                    :desc="data.childName + '本月出勤全勤，如需请假请点击「在线请假」'"
                  >
                    <template #action>
                      <button class="btn btn-sm" type="button" @click="openLeave">在线请假</button>
                    </template>
                  </EmptyState>
                </div>
                <div v-for="r in data.leaveRecords" :key="r.id" class="list-item">
                  <div class="li-main">
                    <div class="li-title text-sm">{{ r.type }} · <span class="num">{{ r.date }}</span></div>
                    <div class="li-sub">{{ r.reason }}</div>
                  </div>
                  <span class="tag tag-info">{{ r.status }}</span>
                </div>
              </div>
            </div>
          </div>
        </section>
      </template>
    </template>

    <!-- 在线请假 -->
    <Modal :open="leaveOpen" title="在线请假" size="sm" @close="leaveOpen = false">
      <div class="field">
        <label for="ps-leave-child">请假孩子</label>
        <div class="field-stack">
          <select id="ps-leave-child" v-model="leaveForm.childId" class="select" :disabled="submitting" :aria-invalid="!!leaveErrors.childId" :aria-describedby="leaveErrors.childId ? 'ps-leave-child-err' : undefined">
            <option v-for="c in session.children" :key="c.id" :value="c.id">{{ c.name }} · {{ c.klass }}</option>
          </select>
          <p v-if="leaveErrors.childId" id="ps-leave-child-err" class="field-error">{{ leaveErrors.childId }}</p>
        </div>
      </div>
      <div class="field">
        <label for="ps-leave-type">请假类型</label>
        <div class="field-stack">
          <select id="ps-leave-type" v-model="leaveForm.type" class="select" :disabled="submitting" :aria-invalid="!!leaveErrors.type" :aria-describedby="leaveErrors.type ? 'ps-leave-type-err' : undefined">
            <option v-for="t in (data && data.leaveTypes && data.leaveTypes.length ? data.leaveTypes : ['病假', '事假', '其他'])" :key="t" :value="t">{{ t }}</option>
          </select>
          <p v-if="leaveErrors.type" id="ps-leave-type-err" class="field-error">{{ leaveErrors.type }}</p>
        </div>
      </div>
      <div class="field">
        <label for="ps-leave-date">请假日期</label>
        <div class="field-stack">
          <input id="ps-leave-date" v-model="leaveForm.date" type="date" class="input" :disabled="submitting" :class="{ 'is-error': leaveErrors.date }" :aria-invalid="!!leaveErrors.date" :aria-describedby="leaveErrors.date ? 'ps-leave-date-err' : undefined" />
          <p v-if="leaveErrors.date" id="ps-leave-date-err" class="field-error">{{ leaveErrors.date }}</p>
        </div>
      </div>
      <div class="field">
        <label for="ps-leave-reason">请假事由</label>
        <div class="field-stack">
          <textarea
            id="ps-leave-reason"
            v-model="leaveForm.reason"
            class="input"
            :disabled="submitting"
            placeholder="请简单说明请假原因"
            :class="{ 'is-error': leaveErrors.reason }"
            :aria-invalid="!!leaveErrors.reason"
            :aria-describedby="leaveErrors.reason ? 'ps-leave-reason-err' : undefined"
          />
          <p v-if="leaveErrors.reason" id="ps-leave-reason-err" class="field-error">{{ leaveErrors.reason }}</p>
        </div>
      </div>
      <p class="hint">提交后会记录在本页的申请历史中，可随时查看。</p>
      <template #foot>
        <button class="btn" type="button" @click="leaveOpen = false">取消</button>
        <button class="btn btn-primary" type="button" :disabled="submitting" @click="submitLeave">
          {{ submitting ? '正在提交…' : '提交申请' }}
        </button>
      </template>
    </Modal>

    <!-- 申请历史 -->
    <Modal :open="historyOpen" title="请假申请历史" size="md" @close="closeHistory">
      <div ref="historyPanel" tabindex="-1" class="history-panel">
        <div class="row row-between row-wrap" style="gap: 8px">
          <span class="hint">当前孩子：<b>{{ data && !data.empty ? data.childName : childName }}</b></span>
          <span class="hint">共 <span class="num">{{ data && data.leaveRecords ? data.leaveRecords.length : 0 }}</span> 条申请</span>
        </div>

        <div v-if="!data || !data.leaveRecords || data.leaveRecords.length === 0" style="margin-top: 8px">
          <EmptyState
            title="暂无请假记录"
            :desc="(data && !data.empty ? data.childName : childName) + '本月出勤全勤，如需请假可点击下方「在线请假」。'"
          >
            <template #action>
              <button class="btn btn-primary btn-sm" type="button" @click="leaveFromHistory">在线请假</button>
            </template>
          </EmptyState>
        </div>

        <div v-else class="list" style="margin-top: 8px">
          <div v-for="r in data.leaveRecords" :key="r.id" class="list-item leave-item">
            <div class="li-main">
              <div class="row row-wrap" style="gap: 8px">
                <b class="text-sm">{{ r.type }}</b>
                <span class="tag tag-info">{{ r.status }}</span>
                <span class="hint num" style="margin-left: auto">{{ r.date }}</span>
              </div>
              <p class="text-sm leave-reason">{{ r.reason }}</p>
              <div class="hint leave-meta">
                请假孩子 {{ r.childName }} · 提交时间 <span class="num">{{ r.createdAt }}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
      <template #foot>
        <button class="btn" type="button" @click="closeHistory">关闭</button>
        <button v-if="data && data.leaveRecords && data.leaveRecords.length" class="btn btn-primary" type="button" @click="leaveFromHistory">
          <Icon name="plus" :size="16" />在线请假
        </button>
      </template>
    </Modal>
  </div>
</template>

<style scoped>
/* 课表列宽下限：窄屏由 .table-wrap 自身横向滚动，不撑破页面 */
.timetable { min-width: 640px; }
/* 卡片头文字入口按钮化：保留 .more 外观并支持键盘聚焦 */
.more-btn { background: none; border: 0; padding: 0; cursor: pointer; }
/* Tailwind 同名的 .list-item 显示工具类会压过 main.css 的组件规则：本页作用域内恢复行布局 */
.list-item { display: flex; }
/* 弹窗容器仅承接初始焦点，去掉整块容器焦点框 */
.history-panel:focus, .history-panel:focus-visible { outline: none; }
/* 申请历史弹窗列表：多行事由不省略，去掉可点悬停 */
.leave-item { align-items: flex-start; gap: 8px; padding: 16px 0; cursor: default; }
.leave-item:hover { background: none; }
.leave-reason { margin: 8px 0 0; line-height: 1.6; white-space: normal; }
.leave-meta { margin-top: 8px; white-space: normal; }
</style>
