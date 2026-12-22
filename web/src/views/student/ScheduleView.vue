<script setup lang="ts">
import { computed, ref } from 'vue'
import { useAsync } from '@/composables/useAsync'
import { useUi } from '@/stores/ui'
import { apiPost, newIdempotencyKey, ApiException } from '@/api/client'
import { todayOffset } from '@/utils/date'
import PageHeader from '@/components/common/PageHeader.vue'
import StatCard from '@/components/common/StatCard.vue'
import Modal from '@/components/common/Modal.vue'
import AlertBar from '@/components/common/AlertBar.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import Icon from '@/components/common/Icon.vue'

const ui = useUi()
const { data, loading, error, reload } = useAsync<any>('/v1/bff/student/schedule')

const open = ref(false)
const type = ref('病假')
const date = ref('')
const reason = ref('')
const errors = ref<Record<string, string>>({})
const formError = ref('')
const submitting = ref(false)
// 请假记录来自 /v1/student/schedule（registry 合并 mockDb 中持久化的申请），刷新后仍在
const leaves = computed<any[]>(function () {
  return data.value && Array.isArray(data.value.leaves) ? data.value.leaves : []
})
const minDate = todayOffset(0)

function openForm() {
  errors.value = {}
  formError.value = ''
  open.value = true
}
function closeForm() {
  if (submitting.value) return
  open.value = false
}
function validate(): boolean {
  const e: Record<string, string> = {}
  if (!date.value) e.date = '请选择请假日期'
  else if (!/^\d{4}-\d{2}-\d{2}$/.test(date.value)) e.date = '请选择正确的请假日期'
  if (!reason.value.trim()) e.reason = '请填写请假事由'
  else if (reason.value.trim().length > 200) e.reason = '请假事由最多 200 个字'
  errors.value = e
  return Object.keys(e).length === 0
}

async function submit() {
  if (submitting.value) return
  if (!validate()) return
  // 同步置 submitting，按钮随即 disabled，防止连点重复提交
  submitting.value = true
  formError.value = ''
  const key = newIdempotencyKey('student-leave')
  const payload = { type: type.value, date: date.value, reason: reason.value.trim() }
  try {
    const res = await apiPost<any>('/v1/bff/student/leave', payload, key)
    const leave = res.data && res.data.leave ? res.data.leave : { ...payload, status: '待审批' }
    if (data.value) {
      const prev = Array.isArray(data.value.leaves) ? data.value.leaves : []
      const nextLeaves = [leave, ...prev]
      const nextStats = (data.value.stats || []).map(function (s: any) {
        return s.label === '请假记录' ? { ...s, value: String(nextLeaves.length) } : s
      })
      data.value = { ...data.value, leaves: nextLeaves, stats: nextStats }
    }
    open.value = false
    date.value = ''
    reason.value = ''
    ui.toast('已提交请假申请，当前状态：待审批')
  } catch (e) {
    formError.value = (e as ApiException).userMessage || '请假申请没能提交，请稍后重试。'
  } finally {
    submitting.value = false
  }
}

defineOptions({ name: 'student-schedule-ScheduleView' })
</script>

<template>
  <div>
    <PageHeader title="课表与考勤" subtitle="查看每周课程安排与每日到校打卡记录" hero hero-theme="campus">
      <template #actions>
        <button class="btn btn-primary" type="button" @click="openForm">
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
                <div v-for="(l, i) in leaves" :key="l.id || i" class="list-item" style="padding: 8px 0">
                  <div class="li-main">
                    <div class="li-title" style="font-size: calc(14px * var(--font-scale, 1))">{{ l.type }} · <span class="num">{{ l.date }}</span></div>
                    <div class="li-sub">{{ l.reason }}</div>
                  </div>
                  <span class="tag tag-warn">{{ l.status || '待审批' }}</span>
                </div>
              </div>
              <EmptyState v-else title="还没有请假记录" desc="需要请假时点右上角「在线请假」" />
            </div>
          </div>
        </div>
      </section>
    </template>

    <Modal :open="open" title="在线请假" size="sm" @close="closeForm">
      <div class="field">
        <label for="lv-type">请假类型</label>
        <select id="lv-type" v-model="type" class="select" :disabled="submitting">
          <option v-for="t in (data ? data.leaveTypes : ['病假'])" :key="t">{{ t }}</option>
        </select>
      </div>
      <div class="field">
        <label for="lv-date">请假日期</label>
        <div>
          <input
            id="lv-date"
            v-model="date"
            type="date"
            class="input num"
            :min="minDate"
            :class="{ 'is-error': errors.date }"
            :aria-invalid="errors.date ? 'true' : undefined"
            :aria-describedby="errors.date ? 'lv-date-err' : undefined"
            :disabled="submitting"
          />
          <p v-if="errors.date" id="lv-date-err" class="field-error" role="alert">{{ errors.date }}</p>
        </div>
      </div>
      <div class="field">
        <label for="lv-reason">请假事由</label>
        <div>
          <textarea
            id="lv-reason"
            v-model="reason"
            class="input"
            :class="{ 'is-error': errors.reason }"
            placeholder="请简单说明请假原因"
            :aria-invalid="errors.reason ? 'true' : undefined"
            :aria-describedby="errors.reason ? 'lv-reason-err' : undefined"
            :disabled="submitting"
          />
          <p v-if="errors.reason" id="lv-reason-err" class="field-error" role="alert">{{ errors.reason }}</p>
        </div>
      </div>
      <AlertBar v-if="formError" tone="bad" title="请假申请没能提交" role="alert">{{ formError }}</AlertBar>
      <p class="hint">提交后将记录本机并进入待审批状态，刷新后仍可查看。</p>
      <template #foot>
        <button class="btn" type="button" :disabled="submitting" @click="closeForm">取消</button>
        <button class="btn btn-primary" type="button" :disabled="submitting" :aria-busy="submitting" @click="submit">
          {{ submitting ? '提交中…' : '提交申请' }}
        </button>
      </template>
    </Modal>
  </div>
</template>
