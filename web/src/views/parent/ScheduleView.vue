<script setup lang="ts">
import { computed, nextTick, reactive, ref, watch } from 'vue'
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

const session = useSession()
const ui = useUi()

// 取数参数用普通对象：useAsync 会把它原样传给接口（Ref 参数不会被解包）
const params = { childId: session.childId }
const { data, loading, error, reload } = useAsync<any>('/v1/parent/schedule', params)

// 切换「当前孩子」后重新取数
watch(function () { return session.childId }, function (id) {
  params.childId = id
  reload()
})

const showSkeleton = computed(function () { return loading.value && !data.value })
const isEmpty = computed(function () { return ui.state === 'empty' })

// 孩子切换 chips 与顶栏胶囊共用同一状态源（session.childId）
const childOptions = computed(function () {
  return session.children.map(function (c) {
    return { key: c.id, label: c.name + ' · ' + c.klass }
  })
})
function pickChild(id: string) {
  if (id === session.childId) return
  session.setChild(id)
  ui.toast('已切换为「' + session.child.name + '」的数据')
}

// ---- 在线请假弹窗 ----
const leaveOpen = ref(false)
const submitting = ref(false)
const leaveForm = reactive({ childId: '', type: '病假', date: '', reason: '' })
const leaveErrors = ref<Record<string, string>>({})
const leaveBtn = ref<HTMLElement | null>(null)
let leaveTrigger: HTMLElement | null = null

function openLeave(e?: Event) {
  const from = e && e.currentTarget instanceof HTMLElement ? e.currentTarget : null
  leaveTrigger = from && from.isConnected ? from : leaveBtn.value
  leaveForm.childId = session.childId
  leaveForm.type = '病假'
  leaveForm.date = '2026-12-10'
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

function validateLeave(): boolean {
  const e: Record<string, string> = {}
  if (!leaveForm.childId) e.childId = '请选择请假孩子'
  if (!leaveForm.type) e.type = '请选择请假类型'
  if (!leaveForm.date) e.date = '请选择请假日期'
  if (!leaveForm.reason.trim()) e.reason = '请简单说明请假原因'
  leaveErrors.value = e
  return Object.keys(e).length === 0
}

async function submitLeave() {
  if (!validateLeave()) return
  submitting.value = true
  try {
    await apiPost('/v1/parent/leave', {
      childId: leaveForm.childId,
      type: leaveForm.type,
      date: leaveForm.date,
      reason: leaveForm.reason.trim()
    })
    ui.toast('请假申请已提交，等待班主任审批')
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
      :subtitle="'查看' + session.child.name + '的每周课程安排与每日到校、直播考勤记录'"
      hero
      hero-theme="campus"
    >
      <template #icon>
        <Icon name="calendar" :size="24" style="color: var(--color-primary)" />
      </template>
      <template #actions>
        <span class="tag tag-outline">演示数据</span>
        <button ref="leaveBtn" class="btn btn-primary" type="button" @click="openLeave">
          <Icon name="plus" :size="16" />在线请假
        </button>
      </template>
    </PageHeader>

    <!-- 孩子切换：与顶栏胶囊同一状态源 -->
    <Chips :model-value="session.childId" :options="childOptions" @update:model-value="pickChild" />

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

    <!-- 在线请假 -->
    <Modal :open="leaveOpen" title="在线请假" size="sm" @close="leaveOpen = false">
      <div class="field">
        <label for="ps-leave-child">请假孩子</label>
        <div class="field-stack">
          <select id="ps-leave-child" v-model="leaveForm.childId" class="select">
            <option v-for="c in session.children" :key="c.id" :value="c.id">{{ c.name }} · {{ c.klass }}</option>
          </select>
          <p v-if="leaveErrors.childId" class="field-error">{{ leaveErrors.childId }}</p>
        </div>
      </div>
      <div class="field">
        <label for="ps-leave-type">请假类型</label>
        <div class="field-stack">
          <select id="ps-leave-type" v-model="leaveForm.type" class="select">
            <option v-for="t in (data && data.leaveTypes) || ['病假', '事假', '其他']" :key="t" :value="t">{{ t }}</option>
          </select>
          <p v-if="leaveErrors.type" class="field-error">{{ leaveErrors.type }}</p>
        </div>
      </div>
      <div class="field">
        <label for="ps-leave-date">请假日期</label>
        <div class="field-stack">
          <input id="ps-leave-date" v-model="leaveForm.date" type="date" class="input" :class="{ 'is-error': leaveErrors.date }" />
          <p v-if="leaveErrors.date" class="field-error">{{ leaveErrors.date }}</p>
        </div>
      </div>
      <div class="field">
        <label for="ps-leave-reason">请假事由</label>
        <div class="field-stack">
          <textarea
            id="ps-leave-reason"
            v-model="leaveForm.reason"
            class="input"
            placeholder="请简单说明请假原因"
            :class="{ 'is-error': leaveErrors.reason }"
          />
          <p v-if="leaveErrors.reason" class="field-error">{{ leaveErrors.reason }}</p>
        </div>
      </div>
      <p class="hint">提交后将同步给班主任审批，并计入考勤记录。</p>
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
          <span class="hint">当前孩子：<b>{{ data ? data.childName : session.child.name }}</b></span>
          <span class="hint">共 <span class="num">{{ data ? data.leaveRecords.length : 0 }}</span> 条申请</span>
        </div>

        <div v-if="!data || data.leaveRecords.length === 0" style="margin-top: 8px">
          <EmptyState
            title="暂无请假记录"
            :desc="(data ? data.childName : session.child.name) + '本月出勤全勤，如需请假可点击下方「在线请假」。'"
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
        <button v-if="data && data.leaveRecords.length" class="btn btn-primary" type="button" @click="leaveFromHistory">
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
