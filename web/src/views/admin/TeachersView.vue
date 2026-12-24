<script setup lang="ts">
import { computed, nextTick, reactive, ref, watch } from 'vue'
import { useAsync } from '@/composables/useAsync'
import { useUi } from '@/stores/ui'
import { apiPost, newIdempotencyKey } from '@/api/client'
import { readLocal, writeLocal, downloadText, safeFilename } from '@/utils/localStore'
import PageHeader from '@/components/common/PageHeader.vue'
import StatCard from '@/components/common/StatCard.vue'
import Chips from '@/components/common/Chips.vue'
import Modal from '@/components/common/Modal.vue'
import AlertBar from '@/components/common/AlertBar.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import FilterEmpty from '@/components/common/FilterEmpty.vue'
import Icon from '@/components/common/Icon.vue'
import AdminPager from './components/AdminPager.vue'

const ui = useUi()
const { data, loading, error, reload } = useAsync<any>('/v1/bff/admin/teachers')

const rows = ref<any[]>([])
const last = ref<any>(null)
watch(data, function (v) {
  if (!v) return
  last.value = v
  rows.value = v.list.map(function (r: any) { return Object.assign({}, r) })
})
const view = computed(function () { return data.value || last.value })
const showSkeleton = computed(function () { return loading.value && !view.value })
const subjectOptions = computed(function () { return (view.value && view.value.subjectOptions) || [] })
const titleOptions = computed(function () { return (view.value && view.value.titleOptions) || [] })

function errorText(e: any, fallback: string): string {
  if (e && typeof e.userMessage === 'string' && e.userMessage) return e.userMessage
  if (e && typeof e.message === 'string' && e.message && e.message.indexOf('MPE-') !== 0) return e.message
  return fallback
}

const chip = ref('all')
const keyword = ref('')
const page = ref(1)
const pageSize = 6

const chipOptions = computed(function () {
  const base = (view.value && view.value.subjects) || []
  return base.map(function (s: any) {
    return {
      key: s.key,
      label: s.label,
      count: s.key === 'all' ? rows.value.length : rows.value.filter(function (r) { return r.subjectKey === s.key }).length
    }
  })
})

const filtered = computed(function () {
  const kw = keyword.value.trim()
  return rows.value.filter(function (r) {
    if (chip.value !== 'all' && r.subjectKey !== chip.value) return false
    if (!kw) return true
    const titles = (r.titles || []).map(function (t: any) { return t.text }).join(' ')
    return (r.name + r.subject + r.classes + titles).indexOf(kw) >= 0
  })
})

const pageRows = computed(function () {
  const start = (page.value - 1) * pageSize
  return filtered.value.slice(start, start + pageSize)
})

watch([chip, keyword], function () { page.value = 1 })

// 导出教师名单：同步 guard + loading 文案 + 每次操作新的幂等键
const exporting = ref(false)
function csvCell(v: unknown) { return '"' + String(v === null || v === undefined ? '' : v).replace(/"/g, '""') + '"' }
function exportDate() {
  const d = new Date()
  const p = function (n: number) { return (n < 10 ? '0' : '') + n }
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate())
}
async function exportTeachers() {
  if (exporting.value) return
  exporting.value = true
  try {
    await apiPost<any>('/v1/bff/admin/teachers/export', { subject: chip.value }, newIdempotencyKey())
    const lines = []
    lines.push(['姓名', '职称', '任教学科与班级', '本学期课时', '学生评分', '状态'].map(csvCell).join(','))
    filtered.value.forEach(function (r) {
      lines.push([r.name, titleText(r.titles), r.subject + ' / ' + r.classes, String(r.hours), String(r.score), r.status].map(csvCell).join(','))
    })
    const ok = downloadText(safeFilename('教师名单-' + exportDate() + '.csv'), '\uFEFF' + lines.join('\r\n'), 'text/csv;charset=utf-8')
    if (ok) ui.toast('教师名单已导出到本机（CSV）')
    else ui.toast('教师名单生成失败，请稍后再试。', 'bad')
  } catch (e: any) {
    ui.toast(errorText(e, '这次操作没能完成，请稍后再试一次。'), 'bad')
  } finally {
    exporting.value = false
  }
}

// 添加教师
const SUBJECT_KEY: Record<string, string> = {
  '数学': 'math', '语文': 'chinese', '英语': 'english', '科学': 'science', '艺术': 'art'
}
const addOpen = ref(false)
const addForm = reactive({ name: '', subject: '', title: '', phone: '' })
const addErrors = ref<Record<string, string>>({})
const addSubmitting = ref(false)

function openAdd() {
  addForm.name = ''
  addForm.subject = subjectOptions.value[0] || ''
  addForm.title = titleOptions.value[0] || ''
  addForm.phone = ''
  addErrors.value = {}
  addOpen.value = true
}

function clearAddError(key: string) {
  if (!addErrors.value[key]) return
  const next: Record<string, string> = {}
  Object.keys(addErrors.value).forEach(function (k) { if (k !== key) next[k] = addErrors.value[k] })
  addErrors.value = next
}

function validateAdd(): boolean {
  const e: Record<string, string> = {}
  if (!addForm.name.trim()) e.name = '请输入教师姓名'
  if (!addForm.subject) e.subject = '请选择任教学科'
  if (!addForm.title) e.title = '请选择职称'
  if (!/^1\d{10}$/.test(addForm.phone.trim())) e.phone = '请输入 11 位手机号'
  addErrors.value = e
  return Object.keys(e).length === 0
}

function maskPhone(p: string): string {
  const s = p.trim()
  return s.length >= 11 ? s.slice(0, 3) + '****' + s.slice(-4) : s
}

function downloadCredentialCsv(row: any) {
  if (!row || !row.loginName || !row.initialPassword) return
  const cell = function (v: unknown) {
    let s = String(v == null ? '' : v)
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s
    return '"' + s.replace(/"/g, '""') + '"'
  }
  const lines = ['账号,姓名,角色,初始密码（首次登录须修改）']
  lines.push([row.loginName, row.name, '教师', row.initialPassword].map(cell).join(','))
  downloadText(safeFilename('教师初始凭据-' + Date.now() + '.csv'), '\uFEFF' + lines.join('\r\n'), 'text/csv;charset=utf-8')
}

async function submitAdd() {
  if (addSubmitting.value) return
  if (!validateAdd()) return
  addSubmitting.value = true
  try {
    const res = await apiPost<any>(
      '/v1/bff/admin/teachers/create',
      {
        name: addForm.name.trim(),
        subject: addForm.subject,
        title: addForm.title,
        phone: addForm.phone.trim()
      },
      newIdempotencyKey()
    )
    const name = addForm.name.trim()
    const saved = res.data && res.data.teacher
    const row = saved || {
      id: 't-' + Date.now().toString(36),
      name: name,
      avatar: name.slice(0, 1),
      titles: [{ text: addForm.title }],
      subject: '初中 · ' + addForm.subject,
      classes: '（待排课）',
      subjectKey: SUBJECT_KEY[addForm.subject] || 'math',
      hours: 0,
      score: '—',
      status: '认证中'
    }
    rows.value.unshift(Object.assign({}, row))
    page.value = 1
    addOpen.value = false
    downloadCredentialCsv(row)
    ui.toast(row.loginName && row.initialPassword
      ? '教师账号创建成功：初始凭据已下载，请仅交给本人并尽快删除文件'
      : '教师账号创建成功，待资质审核')
  } catch (e: any) {
    ui.toast(errorText(e, '这次操作没能完成，请稍后再试一次。'), 'bad')
  } finally {
    addSubmitting.value = false
  }
}

function statusTone(status: string): string {
  if (status === '在职') return 'tag-ok'
  if (status === '认证中') return 'tag-warn'
  return 'tag-outline'
}

// 教师详情：只读弹窗，只展示当前教师行已有字段；关闭后把焦点还给触发按钮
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
function cleanClasses(text: string): string {
  return String(text || '').replace(/^[（(]\s*/, '').replace(/\s*[）)]$/, '') || '—'
}
function titleText(titles: any[]): string {
  return (titles || []).map(function (t: any) { return t.text }).join('、') || '—'
}

/* ---------- 排课 / 考核：本机持久化（admin.teachers.schedule / admin.teachers.appraisal） ---------- */
interface TeacherSchedule { id: string; date: string; time: string; klass: string; course: string; at: string }
interface TeacherAppraisal { id: string; period: string; item: string; score: string; comment: string; at: string }
const SCHEDULE_KEY = 'admin.teachers.schedule'
const APPRAISAL_KEY = 'admin.teachers.appraisal'
const schedules = ref<Record<string, TeacherSchedule[]>>({})
const appraisals = ref<Record<string, TeacherAppraisal[]>>({})

function sanitizeMap<T extends { at: string }>(raw: unknown): Record<string, T[]> {
  const out: Record<string, T[]> = {}
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out
  const src = raw as Record<string, unknown>
  Object.keys(src).forEach(function (teacherId) {
    const list = src[teacherId]
    if (Array.isArray(list)) {
      out[teacherId] = list.filter(function (x: any) { return x && typeof x === 'object' }) as T[]
    }
  })
  return out
}

function loadRecords() {
  schedules.value = sanitizeMap<TeacherSchedule>(readLocal<unknown>(SCHEDULE_KEY, {}))
  appraisals.value = sanitizeMap<TeacherAppraisal>(readLocal<unknown>(APPRAISAL_KEY, {}))
}
loadRecords()

function latestSchedule(teacherId: string): TeacherSchedule | null {
  const list = schedules.value[teacherId]
  return list && list.length ? list[0] : null
}
function latestAppraisal(teacherId: string): TeacherAppraisal | null {
  const list = appraisals.value[teacherId]
  return list && list.length ? list[0] : null
}
function formatRecordAt(iso: string): string {
  const d = new Date(iso)
  if (isNaN(d.getTime())) return ''
  const p = function (n: number) { return (n < 10 ? '0' : '') + n }
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes())
}

const scheduleOpen = ref(false)
const scheduleTarget = ref<any>(null)
const scheduleForm = reactive({ date: '', time: '', klass: '', course: '' })
const scheduleErrors = ref<Record<string, string>>({})
const scheduleSaving = ref(false)

const appraisalOpen = ref(false)
const appraisalTarget = ref<any>(null)
const appraisalForm = reactive({ period: '', item: '', score: '', comment: '' })
const appraisalErrors = ref<Record<string, string>>({})
const appraisalSaving = ref(false)

function openSchedule(row: any) {
  const d = new Date()
  const p = function (n: number) { return (n < 10 ? '0' : '') + n }
  scheduleTarget.value = row
  scheduleForm.date = d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate())
  scheduleForm.time = ''
  scheduleForm.klass = ''
  scheduleForm.course = ''
  scheduleErrors.value = {}
  scheduleOpen.value = true
}

function openAppraisal(row: any) {
  appraisalTarget.value = row
  appraisalForm.period = ''
  appraisalForm.item = ''
  appraisalForm.score = ''
  appraisalForm.comment = ''
  appraisalErrors.value = {}
  appraisalOpen.value = true
}

function clearScheduleError(key: string) {
  if (!scheduleErrors.value[key]) return
  const next: Record<string, string> = {}
  Object.keys(scheduleErrors.value).forEach(function (k) { if (k !== key) next[k] = scheduleErrors.value[k] })
  scheduleErrors.value = next
}
function clearAppraisalError(key: string) {
  if (!appraisalErrors.value[key]) return
  const next: Record<string, string> = {}
  Object.keys(appraisalErrors.value).forEach(function (k) { if (k !== key) next[k] = appraisalErrors.value[k] })
  appraisalErrors.value = next
}

function submitSchedule() {
  if (scheduleSaving.value) return
  const target = scheduleTarget.value
  if (!target) return
  const e: Record<string, string> = {}
  if (!/^\d{4}-\d{2}-\d{2}$/.test(scheduleForm.date) || isNaN(new Date(scheduleForm.date + 'T00:00:00').getTime())) e.date = '请选择排课日期'
  if (!scheduleForm.time.trim()) e.time = '请填写时间或节次'
  if (!scheduleForm.klass.trim()) e.klass = '请填写班级'
  if (!scheduleForm.course.trim()) e.course = '请填写课程或备注'
  scheduleErrors.value = e
  if (Object.keys(e).length) return
  scheduleSaving.value = true
  try {
    const item: TeacherSchedule = {
      id: 'sch-' + Date.now().toString(36) + '-' + Math.floor(Math.random() * 1000),
      date: scheduleForm.date,
      time: scheduleForm.time.trim().slice(0, 20),
      klass: scheduleForm.klass.trim().slice(0, 30),
      course: scheduleForm.course.trim().slice(0, 80),
      at: new Date().toISOString()
    }
    const next: Record<string, TeacherSchedule[]> = {}
    Object.keys(schedules.value).forEach(function (k) { next[k] = schedules.value[k] })
    next[target.id] = [item].concat(next[target.id] || []).slice(0, 20)
    if (!writeLocal(SCHEDULE_KEY, next)) {
      ui.toast('本机存储不可用，排课记录没能保存。', 'bad')
      return
    }
    schedules.value = next
    scheduleOpen.value = false
    ui.toast('排课记录已保存')
  } finally {
    scheduleSaving.value = false
  }
}

function submitAppraisal() {
  if (appraisalSaving.value) return
  const target = appraisalTarget.value
  if (!target) return
  const e: Record<string, string> = {}
  if (!appraisalForm.period.trim()) e.period = '请填写考核周期'
  if (!appraisalForm.item.trim()) e.item = '请填写考核项目'
  if (!appraisalForm.score.trim()) e.score = '请填写评分或等级'
  if (!appraisalForm.comment.trim()) e.comment = '请填写评语'
  appraisalErrors.value = e
  if (Object.keys(e).length) return
  appraisalSaving.value = true
  try {
    const item: TeacherAppraisal = {
      id: 'apr-' + Date.now().toString(36) + '-' + Math.floor(Math.random() * 1000),
      period: appraisalForm.period.trim().slice(0, 40),
      item: appraisalForm.item.trim().slice(0, 40),
      score: appraisalForm.score.trim().slice(0, 20),
      comment: appraisalForm.comment.trim().slice(0, 300),
      at: new Date().toISOString()
    }
    const next: Record<string, TeacherAppraisal[]> = {}
    Object.keys(appraisals.value).forEach(function (k) { next[k] = appraisals.value[k] })
    next[target.id] = [item].concat(next[target.id] || []).slice(0, 20)
    if (!writeLocal(APPRAISAL_KEY, next)) {
      ui.toast('本机存储不可用，考核记录没能保存。', 'bad')
      return
    }
    appraisals.value = next
    appraisalOpen.value = false
    ui.toast('考核记录已保存')
  } finally {
    appraisalSaving.value = false
  }
}

defineOptions({ name: 'admin-teachers-TeachersView' })
</script>

<template>
  <div>
    <PageHeader title="教师管理" subtitle="管理教师资质认证、授课排班与教学绩效考核">
      <template #actions>
        <button class="btn" type="button" :disabled="exporting" @click="exportTeachers">
          <Icon name="download" :size="16" />{{ exporting ? '正在创建…' : '导出' }}
        </button>
        <button class="btn btn-primary" type="button" @click="openAdd">
          <Icon name="plus" :size="16" />添加教师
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
        <div class="card-body card-body-tight"><div class="skeleton" style="height: 32px" /></div>
        <div class="card-body">
          <div v-for="i in 6" :key="i" class="skeleton" style="height: 40px; margin-bottom: 8px" />
        </div>
      </section>
    </template>

    <!-- 错误：发生了什么 + 可以怎么做 -->
    <AlertBar v-else-if="error" tone="bad" title="教师列表没能加载出来">
      {{ error }}
      <template #ops>
        <button class="btn btn-sm" type="button" @click="reload">重新加载</button>
      </template>
    </AlertBar>

    <template v-else-if="view">
      <section class="stats">
        <StatCard v-for="s in view.stats" :key="s.label" :item="s" />
      </section>

      <section v-if="!rows.length" class="card" style="margin-top: 16px">
        <div class="card-body">
          <EmptyState title="还没有教师账号" desc="添加第一位教师，提交后进入资质认证流程。">
            <template #action>
              <button class="btn btn-primary" type="button" @click="openAdd">添加教师</button>
            </template>
          </EmptyState>
        </div>
      </section>

      <section v-else class="card" style="margin-top: 16px">
        <!-- 工具条 -->
        <div class="card-body card-body-tight">
          <div class="row row-between row-wrap" style="gap: 8px">
            <Chips v-model="chip" :options="chipOptions" />
            <input
              v-model="keyword"
              class="input search-input"
              type="search"
              placeholder="搜索教师、学科或班级…"
              aria-label="搜索教师"
            />
          </div>
        </div>

        <!-- 表格（手机端在 .table-wrap 内横向滚动） -->
        <div class="table-wrap">
          <table class="table teachers-table">
            <thead>
              <tr>
                <th>教师姓名</th>
                <th>职称标签</th>
                <th>任教学科与班级</th>
                <th class="r">本学期课时</th>
                <th>学生评分</th>
                <th>状态</th>
                <th class="r">操作</th>
              </tr>
            </thead>
            <tbody v-if="pageRows.length">
              <template v-for="row in pageRows" :key="row.id">
              <tr>
                <td>
                  <div class="cell-user">
                    <span class="avatar avatar-sm">{{ row.avatar }}</span>
                    <b>{{ row.name }}</b>
                  </div>
                </td>
                <td>
                  <span class="row row-wrap" style="gap: 8px">
                    <span
                      v-for="t in row.titles"
                      :key="t.text"
                      class="tag"
                      :class="t.tone ? 'tag-' + t.tone : ''"
                    >{{ t.text }}</span>
                  </span>
                </td>
                <td>
                  {{ row.subject }}
                  <div class="cell-sub">{{ row.classes }}</div>
                </td>
                <td class="r num">{{ row.hours }} 课时</td>
                <td>
                  <span class="row" style="gap: 8px">
                    <Icon name="star" :size="14" class="text-accent" />
                    <b class="num">{{ row.score }}</b>
                  </span>
                </td>
                <td><span class="tag" :class="statusTone(row.status)">{{ row.status }}</span></td>
                <td class="r">
                  <div class="ops" style="justify-content: flex-end">
                    <button type="button" @click="openSchedule(row)">排课</button>
                    <button type="button" @click="openAppraisal(row)">考核</button>
                    <button type="button" @click="openDetail(row, $event)">详情</button>
                  </div>
                </td>
              </tr>
              <tr v-if="latestSchedule(row.id) || latestAppraisal(row.id)" class="record-row">
                <td colspan="7">
                  <div class="record-list">
                    <span v-if="latestSchedule(row.id)" class="record-item num">
                      最近排课：{{ latestSchedule(row.id)?.date }} {{ latestSchedule(row.id)?.time }} · {{ latestSchedule(row.id)?.klass }} · {{ latestSchedule(row.id)?.course }}
                      <small class="hint">（记录于 {{ formatRecordAt(latestSchedule(row.id)?.at || '') }}）</small>
                    </span>
                    <span v-if="latestAppraisal(row.id)" class="record-item">
                      最近考核：{{ latestAppraisal(row.id)?.period }} · {{ latestAppraisal(row.id)?.item }} · {{ latestAppraisal(row.id)?.score }}
                      <small class="hint">（记录于 {{ formatRecordAt(latestAppraisal(row.id)?.at || '') }}）</small>
                    </span>
                  </div>
                </td>
              </tr>
              </template>
            </tbody>
            <tbody v-else>
              <tr>
                <td colspan="7">
                  <FilterEmpty text="该筛选条件下没有教师，可以换个学科或清空搜索词。" />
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
            unit="位教师"
          />
        </div>
      </section>
    </template>

    <!-- 添加教师 -->
    <Modal :open="addOpen" title="添加教师" @close="addOpen = false">
      <div class="field">
        <label for="ta-name">姓名</label>
        <div class="field-stack">
          <input
            id="ta-name"
            v-model="addForm.name"
            class="input"
            :class="{ 'is-error': addErrors.name }"
            :aria-invalid="!!addErrors.name"
            :aria-describedby="addErrors.name ? 'ta-name-error' : undefined"
            placeholder="请输入教师姓名"
            @input="clearAddError('name')"
          />
          <p v-if="addErrors.name" id="ta-name-error" class="field-error" role="alert">{{ addErrors.name }}</p>
        </div>
      </div>
      <div class="field">
        <label for="ta-subject">任教学科</label>
        <div class="field-stack">
          <select
            id="ta-subject"
            v-model="addForm.subject"
            class="select"
            :class="{ 'is-error': addErrors.subject }"
            :aria-invalid="!!addErrors.subject"
            :aria-describedby="addErrors.subject ? 'ta-subject-error' : undefined"
            @change="clearAddError('subject')"
          >
            <option v-for="s in subjectOptions" :key="s" :value="s">{{ s }}</option>
          </select>
          <p v-if="addErrors.subject" id="ta-subject-error" class="field-error" role="alert">{{ addErrors.subject }}</p>
        </div>
      </div>
      <div class="field">
        <label for="ta-title">职称</label>
        <div class="field-stack">
          <select
            id="ta-title"
            v-model="addForm.title"
            class="select"
            :class="{ 'is-error': addErrors.title }"
            :aria-invalid="!!addErrors.title"
            :aria-describedby="addErrors.title ? 'ta-title-error' : undefined"
            @change="clearAddError('title')"
          >
            <option v-for="t in titleOptions" :key="t" :value="t">{{ t }}</option>
          </select>
          <p v-if="addErrors.title" id="ta-title-error" class="field-error" role="alert">{{ addErrors.title }}</p>
        </div>
      </div>
      <div class="field">
        <label for="ta-phone">手机号</label>
        <div class="field-stack">
          <input
            id="ta-phone"
            v-model="addForm.phone"
            class="input num"
            :class="{ 'is-error': addErrors.phone }"
            :aria-invalid="!!addErrors.phone"
            :aria-describedby="addErrors.phone ? 'ta-phone-error' : undefined"
            inputmode="numeric"
            maxlength="11"
            placeholder="用于登录与通知"
            @input="clearAddError('phone')"
          />
          <p v-if="addErrors.phone" id="ta-phone-error" class="field-error" role="alert">{{ addErrors.phone }}</p>
        </div>
      </div>
      <p class="hint">提交后进入资质认证流程，认证通过前仅可查看部分信息。</p>
      <template #foot>
        <button class="btn" type="button" @click="addOpen = false">取消</button>
        <button class="btn btn-primary" type="button" :disabled="addSubmitting" @click="submitAdd">
          {{ addSubmitting ? '正在创建…' : '创建账号' }}
        </button>
      </template>
    </Modal>

    <!-- 教师详情：只读弹窗，展示当前教师已有字段 -->
    <Modal :open="!!detail" title="教师详情" @close="closeDetail">
      <template v-if="detail">
        <div class="row row-wrap" style="gap: 16px; align-items: center">
          <span class="avatar avatar-lg">{{ detail.avatar }}</span>
          <div class="grow">
            <div class="row row-wrap" style="gap: 8px; align-items: center">
              <b style="font-size: calc(20px * var(--font-scale, 1))">{{ detail.name }}</b>
              <span class="tag" :class="statusTone(detail.status)">{{ detail.status }}</span>
            </div>
            <div class="row row-wrap" style="gap: 8px; margin-top: 8px">
              <span
                v-for="t in detail.titles"
                :key="t.text"
                class="tag"
                :class="t.tone ? 'tag-' + t.tone : ''"
              >{{ t.text }}</span>
            </div>
          </div>
        </div>
        <dl class="grid grid-2 detail-list">
          <div>
            <dt class="hint">任教学科</dt>
            <dd>{{ detail.subject }}</dd>
          </div>
          <div>
            <dt class="hint">授课班级</dt>
            <dd>{{ cleanClasses(detail.classes) }}</dd>
          </div>
          <div>
            <dt class="hint">本学期课时</dt>
            <dd class="num">{{ detail.hours }} 课时</dd>
          </div>
          <div>
            <dt class="hint">学生评分</dt>
            <dd>
              <span class="row" style="gap: 8px">
                <Icon name="star" :size="14" class="text-accent" />
                <b class="num">{{ detail.score }}</b>
              </span>
            </dd>
          </div>
          <div>
            <dt class="hint">当前状态</dt>
            <dd>{{ detail.status }}</dd>
          </div>
          <div>
            <dt class="hint">职称标签</dt>
            <dd>{{ titleText(detail.titles) }}</dd>
          </div>
        </dl>
        <p class="hint" style="margin-top: 16px">仅展示当前教师档案已记录的信息。</p>
      </template>
      <template #foot>
        <button ref="detailClose" class="btn" type="button" @click="closeDetail">关闭</button>
      </template>
    </Modal>

    <!-- 教师排课 -->
    <Modal :open="scheduleOpen" :title="scheduleTarget ? '排课 · ' + scheduleTarget.name : '排课'" @close="scheduleOpen = false">
      <div class="field">
        <label for="ts-date">日期</label>
        <div class="field-stack">
          <input
            id="ts-date"
            v-model="scheduleForm.date"
            class="input"
            type="date"
            :class="{ 'is-error': scheduleErrors.date }"
            :aria-invalid="scheduleErrors.date ? 'true' : undefined"
            :aria-describedby="scheduleErrors.date ? 'ts-date-err' : undefined"
            @input="clearScheduleError('date')"
          />
          <p v-if="scheduleErrors.date" id="ts-date-err" class="field-error" role="alert">{{ scheduleErrors.date }}</p>
        </div>
      </div>
      <div class="field">
        <label for="ts-time">时间 / 节次</label>
        <div class="field-stack">
          <input
            id="ts-time"
            v-model="scheduleForm.time"
            class="input"
            type="text"
            maxlength="20"
            placeholder="如：14:00 或 第 3 节"
            :class="{ 'is-error': scheduleErrors.time }"
            :aria-invalid="scheduleErrors.time ? 'true' : undefined"
            :aria-describedby="scheduleErrors.time ? 'ts-time-err' : undefined"
            @input="clearScheduleError('time')"
          />
          <p v-if="scheduleErrors.time" id="ts-time-err" class="field-error" role="alert">{{ scheduleErrors.time }}</p>
        </div>
      </div>
      <div class="field">
        <label for="ts-klass">班级</label>
        <div class="field-stack">
          <input
            id="ts-klass"
            v-model="scheduleForm.klass"
            class="input"
            type="text"
            maxlength="30"
            placeholder="如：七年级2班"
            :class="{ 'is-error': scheduleErrors.klass }"
            :aria-invalid="scheduleErrors.klass ? 'true' : undefined"
            :aria-describedby="scheduleErrors.klass ? 'ts-klass-err' : undefined"
            @input="clearScheduleError('klass')"
          />
          <p v-if="scheduleErrors.klass" id="ts-klass-err" class="field-error" role="alert">{{ scheduleErrors.klass }}</p>
        </div>
      </div>
      <div class="field">
        <label for="ts-course">课程 / 备注</label>
        <div class="field-stack">
          <input
            id="ts-course"
            v-model="scheduleForm.course"
            class="input"
            type="text"
            maxlength="80"
            placeholder="如：一次函数图像与性质"
            :class="{ 'is-error': scheduleErrors.course }"
            :aria-invalid="scheduleErrors.course ? 'true' : undefined"
            :aria-describedby="scheduleErrors.course ? 'ts-course-err' : undefined"
            @input="clearScheduleError('course')"
          />
          <p v-if="scheduleErrors.course" id="ts-course-err" class="field-error" role="alert">{{ scheduleErrors.course }}</p>
        </div>
      </div>
      <p class="hint">保存后会记录在本机，并在教师行下方展示最近排课。</p>
      <template #foot>
        <button class="btn" type="button" :disabled="scheduleSaving" @click="scheduleOpen = false">取消</button>
        <button class="btn btn-primary" type="button" :disabled="scheduleSaving" :aria-busy="scheduleSaving" @click="submitSchedule">
          {{ scheduleSaving ? '保存中…' : '保存排课' }}
        </button>
      </template>
    </Modal>

    <!-- 教师考核 -->
    <Modal :open="appraisalOpen" :title="appraisalTarget ? '考核 · ' + appraisalTarget.name : '考核'" @close="appraisalOpen = false">
      <div class="field">
        <label for="ta2-period">考核周期</label>
        <div class="field-stack">
          <input
            id="ta2-period"
            v-model="appraisalForm.period"
            class="input"
            type="text"
            maxlength="40"
            placeholder="如：2026 秋季学期"
            :class="{ 'is-error': appraisalErrors.period }"
            :aria-invalid="appraisalErrors.period ? 'true' : undefined"
            :aria-describedby="appraisalErrors.period ? 'ta2-period-err' : undefined"
            @input="clearAppraisalError('period')"
          />
          <p v-if="appraisalErrors.period" id="ta2-period-err" class="field-error" role="alert">{{ appraisalErrors.period }}</p>
        </div>
      </div>
      <div class="field">
        <label for="ta2-item">考核项目</label>
        <div class="field-stack">
          <input
            id="ta2-item"
            v-model="appraisalForm.item"
            class="input"
            type="text"
            maxlength="40"
            placeholder="如：教学质量 / 班级管理"
            :class="{ 'is-error': appraisalErrors.item }"
            :aria-invalid="appraisalErrors.item ? 'true' : undefined"
            :aria-describedby="appraisalErrors.item ? 'ta2-item-err' : undefined"
            @input="clearAppraisalError('item')"
          />
          <p v-if="appraisalErrors.item" id="ta2-item-err" class="field-error" role="alert">{{ appraisalErrors.item }}</p>
        </div>
      </div>
      <div class="field">
        <label for="ta2-score">评分或等级</label>
        <div class="field-stack">
          <input
            id="ta2-score"
            v-model="appraisalForm.score"
            class="input"
            type="text"
            maxlength="20"
            placeholder="如：95 分 / 优秀"
            :class="{ 'is-error': appraisalErrors.score }"
            :aria-invalid="appraisalErrors.score ? 'true' : undefined"
            :aria-describedby="appraisalErrors.score ? 'ta2-score-err' : undefined"
            @input="clearAppraisalError('score')"
          />
          <p v-if="appraisalErrors.score" id="ta2-score-err" class="field-error" role="alert">{{ appraisalErrors.score }}</p>
        </div>
      </div>
      <div class="field">
        <label for="ta2-comment">评语</label>
        <div class="field-stack">
          <textarea
            id="ta2-comment"
            v-model="appraisalForm.comment"
            class="input"
            maxlength="300"
            placeholder="填写本学期教学表现与改进建议"
            :class="{ 'is-error': appraisalErrors.comment }"
            :aria-invalid="appraisalErrors.comment ? 'true' : undefined"
            :aria-describedby="appraisalErrors.comment ? 'ta2-comment-err' : undefined"
            @input="clearAppraisalError('comment')"
          />
          <p v-if="appraisalErrors.comment" id="ta2-comment-err" class="field-error" role="alert">{{ appraisalErrors.comment }}</p>
        </div>
      </div>
      <p class="hint">保存后会记录在本机，并在教师行下方展示最近考核。</p>
      <template #foot>
        <button class="btn" type="button" :disabled="appraisalSaving" @click="appraisalOpen = false">取消</button>
        <button class="btn btn-primary" type="button" :disabled="appraisalSaving" :aria-busy="appraisalSaving" @click="submitAppraisal">
          {{ appraisalSaving ? '保存中…' : '保存考核' }}
        </button>
      </template>
    </Modal>
  </div>
</template>

<style scoped>
/* 详情字段：沿用 grid-2（≤768 自动单列），这里只补定义项排布 */
.detail-list { margin: 16px 0 0; gap: 16px 24px; }
.detail-list > div { min-width: 0; }
.detail-list dt { margin: 0; }
.detail-list dd { margin: 8px 0 0; font-size: 14px; line-height: 1.6; color: var(--color-ink); overflow-wrap: anywhere; }
.search-input { width: auto; min-width: 216px; }
.teachers-table { min-width: 900px; }
.record-row td { background: var(--color-surface-2); padding-top: 8px; padding-bottom: 8px; }
.record-list { display: flex; flex-direction: column; gap: 4px; font-size: 12px; color: var(--color-ink-2); }
.record-item { line-height: 1.6; overflow-wrap: anywhere; }
@media (max-width: 768px) {
  .search-input { flex: 1 1 100%; min-width: 0; width: 100%; }
}
</style>
