<script setup lang="ts">
import { ref } from 'vue'
import { useAsync } from '@/composables/useAsync'
import { useUi } from '@/stores/ui'
import PageHeader from '@/components/common/PageHeader.vue'
import StatCard from '@/components/common/StatCard.vue'
import Modal from '@/components/common/Modal.vue'
import AlertBar from '@/components/common/AlertBar.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import Icon from '@/components/common/Icon.vue'

const ui = useUi()
const { data, loading, error, reload } = useAsync<any>('/v1/student/schedule')

const open = ref(false)
const type = ref('病假')
const date = ref('')
const reason = ref('')
const errors = ref<Record<string, string>>({})
const submitting = ref(false)
const leaves = ref<any[]>([])

function submit() {
  const e: Record<string, string> = {}
  if (!date.value) e.date = '请选择请假日期'
  if (!reason.value.trim()) e.reason = '请填写请假事由'
  errors.value = e
  if (Object.keys(e).length) return
  submitting.value = true
  window.setTimeout(function () {
    submitting.value = false
    leaves.value.push({ type: type.value, date: date.value, reason: reason.value, status: '待审批' })
    open.value = false
    date.value = ''
    reason.value = ''
    ui.toast('已提交请假申请，将同步给班主任审批')
  }, 400)
}

defineOptions({ name: 'student-schedule-ScheduleView' })
</script>

<template>
  <div>
    <PageHeader title="课表与考勤" subtitle="查看每周课程安排与每日到校打卡记录" hero hero-theme="campus">
      <template #actions>
        <button class="btn btn-primary" type="button" @click="open = true">
          <Icon name="plus" :size="16" />在线请假
        </button>
      </template>
    </PageHeader>

    <div v-if="loading">
      <div class="stats"><div v-for="i in 4" :key="i" class="stat"><div class="skeleton" style="height: 44px; width: 100%" /></div></div>
      <div class="card" style="margin-top: 16px"><div class="card-body"><div class="skeleton" style="height: 300px" /></div></div>
    </div>

    <AlertBar v-else-if="error" tone="bad" title="课表没能加载出来">
      {{ error }}
      <template #ops><button class="btn btn-sm" type="button" @click="reload">重新加载</button></template>
    </AlertBar>

    <template v-else-if="data">
      <section class="stats">
        <StatCard v-for="s in data.stats" :key="s.label" :item="s" />
      </section>

      <section class="layout-main-side" style="margin-top: 16px">
        <div class="card">
          <div class="card-head">
            <Icon name="calendar" :size="18" style="color: var(--color-primary)" />
            <h3>每周课表</h3>
            <span class="hint" style="margin-left: auto">周一至周五</span>
          </div>
          <div class="table-wrap">
            <table class="table">
              <thead>
                <tr>
                  <th>时间</th>
                  <th>周一</th><th>周二</th><th>周三</th><th>周四</th><th>周五</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="(p, i) in data.periods" :key="i">
                  <td class="cell-sub num">{{ p }}</td>
                  <td v-for="(c, j) in data.grid[i]" :key="j" style="font-size: calc(14px * var(--font-scale, 1))">{{ c }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <div class="stack">
          <div class="card">
            <div class="card-head">
              <Icon name="check-circle" :size="18" style="color: var(--color-success)" />
              <h3>今日考勤打卡记录</h3>
            </div>
            <div class="card-body">
              <div class="timeline">
                <div v-for="(a, i) in data.attendance" :key="i" class="tl-item">
                  <div class="tl-row">
                    <div>
                      <div class="tl-time num">{{ a.time }}</div>
                      <div class="tl-title">{{ a.title }}</div>
                    </div>
                    <span class="tag tag-ok">{{ a.sub }}</span>
                  </div>
                </div>
              </div>
              <AlertBar tone="ok" style="margin-top: 8px">今日打卡完毕，状态良好</AlertBar>
            </div>
          </div>

          <div class="card">
            <div class="card-head">
              <Icon name="file-text" :size="18" style="color: var(--color-primary)" />
              <h3>请假申请记录</h3>
            </div>
            <div class="card-body">
              <div v-if="leaves.length" class="list">
                <div v-for="(l, i) in leaves" :key="i" class="list-item" style="padding: 8px 0">
                  <div class="li-main">
                    <div class="li-title" style="font-size: calc(14px * var(--font-scale, 1))">{{ l.type }} · {{ l.date }}</div>
                    <div class="li-sub">{{ l.reason }}</div>
                  </div>
                  <span class="tag tag-warn">{{ l.status }}</span>
                </div>
              </div>
              <EmptyState v-else title="还没有请假记录" desc="需要请假时点右上角「在线请假」" />
            </div>
          </div>
        </div>
      </section>
    </template>

    <Modal :open="open" title="在线请假" size="sm" @close="open = false">
      <div class="field">
        <label for="lv-type">请假类型</label>
        <select id="lv-type" v-model="type" class="select">
          <option v-for="t in (data ? data.leaveTypes : ['病假'])" :key="t">{{ t }}</option>
        </select>
      </div>
      <div class="field">
        <label for="lv-date">请假日期</label>
        <div>
          <input id="lv-date" v-model="date" type="date" class="input" :class="{ 'is-error': errors.date }" />
          <p v-if="errors.date" class="field-error">{{ errors.date }}</p>
        </div>
      </div>
      <div class="field">
        <label for="lv-reason">请假事由</label>
        <div>
          <textarea id="lv-reason" v-model="reason" class="input" :class="{ 'is-error': errors.reason }" placeholder="请简单说明请假原因" />
          <p v-if="errors.reason" class="field-error">{{ errors.reason }}</p>
        </div>
      </div>
      <p class="hint">提交后将同步给班主任王老师审批，并通知家长。</p>
      <template #foot>
        <button class="btn" type="button" @click="open = false">取消</button>
        <button class="btn btn-primary" type="button" :disabled="submitting" @click="submit">
          {{ submitting ? '提交中…' : '提交申请' }}
        </button>
      </template>
    </Modal>
  </div>
</template>
