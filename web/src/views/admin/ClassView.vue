<script setup lang="ts">
import { computed, nextTick, reactive, ref } from 'vue'
import { useAsync } from '@/composables/useAsync'
import { useUi } from '@/stores/ui'
import { apiPost, newIdempotencyKey } from '@/api/client'
import PageHeader from '@/components/common/PageHeader.vue'
import AlertBar from '@/components/common/AlertBar.vue'
import FilterEmpty from '@/components/common/FilterEmpty.vue'
import Modal from '@/components/common/Modal.vue'
import Icon from '@/components/common/Icon.vue'

const ui = useUi()
const { data, loading, error, reload } = useAsync<any>('/v1/bff/admin/classes')

const grade = ref('全部年级')
const keyword = ref('')
const page = ref(1)
const PAGE_SIZE = 5

function errorText(e: any, fallback: string): string {
  if (e && typeof e.userMessage === 'string' && e.userMessage) return e.userMessage
  if (e && typeof e.message === 'string' && e.message && e.message.indexOf('MPE-') !== 0) return e.message
  return fallback
}

const showSkeleton = computed(() => loading.value && !data.value)
const grades = computed(() => (data.value && data.value.grades) || [])
const all = computed(() => (data.value && data.value.classes) || [])
const teachers = computed(() => (data.value && data.value.teachers) || [])
const gradeOptions = computed(function () {
  return grades.value.filter(function (g: string) { return g !== '全部年级' })
})
const headOptions = computed(function () {
  return ['—'].concat(teachers.value)
})
const filtered = computed(function () {
  return all.value.filter(function (c: any) {
    const g = grade.value === '全部年级' || c.grade === grade.value
    const kw = !keyword.value.trim() || (c.name + c.head).indexOf(keyword.value.trim()) >= 0
    return g && kw
  })
})
const totalPages = computed(() => Math.max(1, Math.ceil(filtered.value.length / PAGE_SIZE)))
const pageRows = computed(function () {
  const start = (page.value - 1) * PAGE_SIZE
  return filtered.value.slice(start, start + PAGE_SIZE)
})

function setGrade(g: string) { grade.value = g; page.value = 1 }
function go(p: number) { if (p < 1 || p > totalPages.value) return; page.value = p }

// 写操作成功后用服务端返回的最新班级数据刷新视图（mock 读接口反映持久化）
function applyClasses(res: any) {
  if (res && res.data && res.data.classes) data.value = res.data.classes
}

/* ---------- 查看班级（前端可补齐：详情弹窗） ---------- */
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
function headText(head: string): string {
  return !head || head === '—' ? '未配置' : head
}
function attendanceText(v: any): string {
  return v ? v + '%' : '—'
}
function avgText(v: any): string {
  return v ? String(v) : '—'
}

/* ---------- 编辑班级（前端可补齐：班主任 / 状态 / 人数，持久化到 admin.classes） ---------- */
const editOpen = ref(false)
const editErrors = ref<Record<string, string>>({})
const editSubmitting = ref(false)
const editForm = reactive({ id: '', name: '', head: '—', statusText: '正常', students: 0 as number | string })

function openEdit(row: any) {
  editForm.id = row.id
  editForm.name = row.name
  editForm.head = row.head || '—'
  editForm.statusText = row.status ? row.status.text : '正常'
  editForm.students = typeof row.students === 'number' ? row.students : 0
  editErrors.value = {}
  editOpen.value = true
}

function validateStudentsField(): string {
  const raw = editForm.students
  if (raw === '' || raw === null || raw === undefined) return ''
  const n = Number(raw)
  if (!Number.isInteger(n) || n < 0 || n > 200) return '在班人数需为 0–200 的整数'
  return ''
}

async function submitEdit() {
  if (editSubmitting.value) return
  const e: Record<string, string> = {}
  if (!editForm.head) e.head = '请选择班主任'
  if (!editForm.statusText) e.statusText = '请选择班级状态'
  const stuErr = validateStudentsField()
  if (stuErr) e.students = stuErr
  editErrors.value = e
  if (Object.keys(e).length) return
  editSubmitting.value = true
  try {
    const res = await apiPost<any>(
      '/v1/bff/admin/classes/update',
      {
        id: editForm.id,
        head: editForm.head,
        statusText: editForm.statusText,
        students: editForm.students === '' ? 0 : Number(editForm.students)
      },
      newIdempotencyKey()
    )
    applyClasses(res)
    editOpen.value = false
    ui.toast('「' + editForm.name + '」班级信息已更新')
  } catch (err: any) {
    ui.toast(errorText(err, '这次操作没能完成，请稍后再试一次。'), 'bad')
  } finally {
    editSubmitting.value = false
  }
}

/* ---------- 新建班级（前端可补齐：创建后进入列表并持久化） ---------- */
const addOpen = ref(false)
const addErrors = ref<Record<string, string>>({})
const addSubmitting = ref(false)
const addForm = reactive({ name: '', grade: '', head: '—', students: '' as number | string })

function openAdd() {
  addForm.name = ''
  addForm.grade = gradeOptions.value[0] || ''
  addForm.head = '—'
  addForm.students = ''
  addErrors.value = {}
  addOpen.value = true
}

function validateAdd(): boolean {
  const e: Record<string, string> = {}
  const name = addForm.name.trim()
  if (!name) e.name = '请输入班级名称'
  else if (all.value.some(function (c: any) { return c.name === name })) e.name = '已存在同名班级'
  if (!addForm.grade) e.grade = '请选择年级'
  if (addForm.students !== '' && addForm.students !== null && addForm.students !== undefined) {
    const n = Number(addForm.students)
    if (!Number.isInteger(n) || n < 0 || n > 200) e.students = '在班人数需为 0–200 的整数'
  }
  addErrors.value = e
  return Object.keys(e).length === 0
}

async function submitAdd() {
  if (addSubmitting.value) return
  if (!validateAdd()) return
  addSubmitting.value = true
  try {
    const res = await apiPost<any>(
      '/v1/bff/admin/classes/create',
      {
        name: addForm.name.trim(),
        grade: addForm.grade,
        head: addForm.head || '—',
        students: addForm.students === '' ? 0 : Number(addForm.students)
      },
      newIdempotencyKey()
    )
    applyClasses(res)
    addOpen.value = false
    // 创建后切回全部年级并用新班级名定位，确保新班级立即出现在第一页
    grade.value = '全部年级'
    keyword.value = addForm.name.trim()
    page.value = 1
    ui.toast('班级「' + addForm.name.trim() + '」创建成功')
  } catch (err: any) {
    ui.toast(errorText(err, '这次操作没能完成，请稍后再试一次。'), 'bad')
  } finally {
    addSubmitting.value = false
  }
}

defineOptions({ name: 'admin-class-ClassView' })
</script>

<template>
  <div>
    <PageHeader title="班级管理" subtitle="统一维护班级建制、班主任配置与考勤概览">
      <template #actions>
        <button class="btn btn-primary" type="button" @click="openAdd">
          <Icon name="grid" :size="16" />新建班级
        </button>
      </template>
    </PageHeader>

    <div v-if="showSkeleton" class="card"><div class="card-body"><div class="skeleton" style="height: 220px" /></div></div>

    <AlertBar v-else-if="error" tone="bad" title="班级管理没能加载出来">
      {{ error }}
      <template #ops><button class="btn btn-sm" type="button" @click="reload">重新加载</button></template>
    </AlertBar>

    <template v-else-if="data">
      <section class="stats">
        <div v-for="s in data.stats" :key="s.label" class="stat">
          <span class="stat-ico"><Icon :name="s.icon" :size="20" /></span>
          <div>
            <div class="stat-label">{{ s.label }}</div>
            <div class="stat-value num">{{ s.value }}<small>{{ s.unit }}</small></div>
          </div>
        </div>
      </section>

      <div class="card class-card" style="margin-top: 16px">
        <div class="card-head class-head">
          <Icon name="grid" :size="18" class="text-primary" />
          <h3>班级列表</h3>
          <span class="tag" style="margin-left: auto">共 {{ filtered.length }} 个</span>
          <input v-model="keyword" class="input class-search" type="search" placeholder="搜索班级 / 班主任" aria-label="搜索班级" />
        </div>
        <div class="card-body card-body-tight">
          <div class="chips">
            <button
              v-for="g in grades"
              :key="g"
              class="chip"
              :class="{ 'is-active': grade === g }"
              type="button"
              @click="setGrade(g)"
            >{{ g }}</button>
          </div>
        </div>

        <template v-if="pageRows.length">
          <div class="table-wrap">
            <table class="table classes-table">
              <thead>
                <tr>
                  <th>班级</th>
                  <th>班主任</th>
                  <th class="r">在班人数</th>
                  <th class="r">出勤率</th>
                  <th class="r">平均分</th>
                  <th>状态</th>
                  <th class="r">操作</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="c in pageRows" :key="c.id">
                  <td class="cell-main">{{ c.name }}</td>
                  <td>
                    <span v-if="c.head === '—'" class="hint">未配置</span>
                    <span v-else>{{ c.head }}</span>
                  </td>
                  <td class="r num">{{ c.students }}</td>
                  <td class="r num">{{ attendanceText(c.attendance) }}</td>
                  <td class="r num">{{ avgText(c.avg) }}</td>
                  <td><span class="tag" :class="'tag-' + c.status.tone">{{ c.status.text }}</span></td>
                  <td class="r">
                    <div class="ops" style="justify-content: flex-end">
                      <button type="button" @click="openDetail(c, $event)">查看</button>
                      <button type="button" @click="openEdit(c)">编辑</button>
                    </div>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <div class="pager" style="padding: 12px 18px">
            <span class="hint num">第 {{ page }} / {{ totalPages }} 页 · 每页 {{ PAGE_SIZE }} 条</span>
            <div class="pager-pages">
              <button class="pg" type="button" :class="{ 'is-disabled': page === 1 }" :disabled="page === 1" @click="go(page - 1)">上一页</button>
              <button
                v-for="p in totalPages"
                :key="p"
                class="pg num"
                type="button"
                :class="{ 'is-active': p === page }"
                :aria-current="p === page ? 'page' : undefined"
                @click="go(p)"
              >{{ p }}</button>
              <button class="pg" type="button" :class="{ 'is-disabled': page === totalPages }" :disabled="page === totalPages" @click="go(page + 1)">下一页</button>
            </div>
          </div>
        </template>
        <div v-else class="card-body">
          <FilterEmpty text="没有符合条件的班级，试试切换年级或清空搜索。" />
        </div>
      </div>
    </template>

    <!-- 查看班级 -->
    <Modal :open="!!detail" title="班级详情" @close="closeDetail">
      <template v-if="detail">
        <div class="row row-wrap" style="gap: 12px; align-items: center">
          <span class="avatar avatar-lg">{{ detail.name.slice(0, 1) }}</span>
          <div class="grow">
            <div class="row row-wrap" style="gap: 8px; align-items: center">
              <b style="font-size: calc(20px * var(--font-scale, 1))">{{ detail.name }}</b>
              <span class="tag" :class="'tag-' + detail.status.tone">{{ detail.status.text }}</span>
            </div>
            <div class="hint" style="margin-top: 8px">{{ detail.grade }} · 班主任：{{ headText(detail.head) }}</div>
          </div>
        </div>
        <dl class="grid grid-2 detail-list">
          <div>
            <dt class="hint">年级</dt>
            <dd>{{ detail.grade }}</dd>
          </div>
          <div>
            <dt class="hint">班主任</dt>
            <dd>{{ headText(detail.head) }}</dd>
          </div>
          <div>
            <dt class="hint">在班人数</dt>
            <dd class="num">{{ detail.students }} 人</dd>
          </div>
          <div>
            <dt class="hint">出勤率</dt>
            <dd class="num">{{ attendanceText(detail.attendance) }}</dd>
          </div>
          <div>
            <dt class="hint">平均分</dt>
            <dd class="num">{{ avgText(detail.avg) }}</dd>
          </div>
          <div>
            <dt class="hint">状态</dt>
            <dd>{{ detail.status.text }}</dd>
          </div>
        </dl>
        <p class="hint" style="margin-top: 16px">仅展示当前班级档案已记录的信息。</p>
      </template>
      <template #foot>
        <button ref="detailClose" class="btn" type="button" @click="closeDetail">关闭</button>
      </template>
    </Modal>

    <!-- 编辑班级 -->
    <Modal :open="editOpen" title="编辑班级" size="sm" @close="editOpen = false">
      <p class="hint">班级：<b>{{ editForm.name }}</b></p>
      <div class="field field-no-label" style="margin-top: 16px">
        <div class="field-stack">
          <label for="ce-head">班主任</label>
          <select
            id="ce-head"
            v-model="editForm.head"
            class="select"
            :class="{ 'is-error': editErrors.head }"
            :aria-invalid="!!editErrors.head"
            :aria-describedby="editErrors.head ? 'ce-head-error' : undefined"
            @change="editErrors.head = ''"
          >
            <option v-for="h in headOptions" :key="h" :value="h">{{ h === '—' ? '未配置（待分配）' : h }}</option>
          </select>
          <p v-if="editErrors.head" id="ce-head-error" class="field-error" role="alert">{{ editErrors.head }}</p>
        </div>
      </div>
      <div class="field field-no-label">
        <div class="field-stack">
          <label for="ce-status">班级状态</label>
          <select
            id="ce-status"
            v-model="editForm.statusText"
            class="select"
            :class="{ 'is-error': editErrors.statusText }"
            :aria-invalid="!!editErrors.statusText"
            :aria-describedby="editErrors.statusText ? 'ce-status-error' : undefined"
            @change="editErrors.statusText = ''"
          >
            <option value="正常">正常</option>
            <option value="考勤偏低">考勤偏低</option>
            <option value="待配班主任">待配班主任</option>
          </select>
          <p v-if="editErrors.statusText" id="ce-status-error" class="field-error" role="alert">{{ editErrors.statusText }}</p>
        </div>
      </div>
      <div class="field field-no-label">
        <div class="field-stack">
          <label for="ce-students">在班人数</label>
          <input
            id="ce-students"
            v-model.number="editForm.students"
            class="input num"
            type="number"
            min="0"
            max="200"
            step="1"
            inputmode="numeric"
            :class="{ 'is-error': editErrors.students }"
            :aria-invalid="!!editErrors.students"
            :aria-describedby="editErrors.students ? 'ce-students-error' : undefined"
            @input="editErrors.students = ''"
          />
          <p v-if="editErrors.students" id="ce-students-error" class="field-error" role="alert">{{ editErrors.students }}</p>
        </div>
      </div>
      <template #foot>
        <button class="btn" type="button" @click="editOpen = false">取消</button>
        <button class="btn btn-primary" type="button" :disabled="editSubmitting" @click="submitEdit">
          {{ editSubmitting ? '正在保存…' : '保存修改' }}
        </button>
      </template>
    </Modal>

    <!-- 新建班级 -->
    <Modal :open="addOpen" title="新建班级" size="sm" @close="addOpen = false">
      <div class="field field-no-label">
        <div class="field-stack">
          <label for="cn-name">班级名称</label>
          <input
            id="cn-name"
            v-model="addForm.name"
            class="input"
            :class="{ 'is-error': addErrors.name }"
            :aria-invalid="!!addErrors.name"
            :aria-describedby="addErrors.name ? 'cn-name-error' : undefined"
            placeholder="如：七年级 5 班"
            @input="addErrors.name = ''"
          />
          <p v-if="addErrors.name" id="cn-name-error" class="field-error" role="alert">{{ addErrors.name }}</p>
        </div>
      </div>
      <div class="field field-no-label">
        <div class="field-stack">
          <label for="cn-grade">年级</label>
          <select
            id="cn-grade"
            v-model="addForm.grade"
            class="select"
            :class="{ 'is-error': addErrors.grade }"
            :aria-invalid="!!addErrors.grade"
            :aria-describedby="addErrors.grade ? 'cn-grade-error' : undefined"
            @change="addErrors.grade = ''"
          >
            <option v-for="g in gradeOptions" :key="g" :value="g">{{ g }}</option>
          </select>
          <p v-if="addErrors.grade" id="cn-grade-error" class="field-error" role="alert">{{ addErrors.grade }}</p>
        </div>
      </div>
      <div class="field field-no-label">
        <div class="field-stack">
          <label for="cn-head">班主任</label>
          <select
            id="cn-head"
            v-model="addForm.head"
            class="select"
            :aria-invalid="false"
          >
            <option v-for="h in headOptions" :key="h" :value="h">{{ h === '—' ? '暂不配置（待分配）' : h }}</option>
          </select>
        </div>
      </div>
      <div class="field field-no-label">
        <div class="field-stack">
          <label for="cn-students">在班人数（选填）</label>
          <input
            id="cn-students"
            v-model.number="addForm.students"
            class="input num"
            type="number"
            min="0"
            max="200"
            step="1"
            inputmode="numeric"
            :class="{ 'is-error': addErrors.students }"
            :aria-invalid="!!addErrors.students"
            :aria-describedby="addErrors.students ? 'cn-students-error' : undefined"
            placeholder="如：45"
            @input="addErrors.students = ''"
          />
          <p v-if="addErrors.students" id="cn-students-error" class="field-error" role="alert">{{ addErrors.students }}</p>
        </div>
      </div>
      <template #foot>
        <button class="btn" type="button" @click="addOpen = false">取消</button>
        <button class="btn btn-primary" type="button" :disabled="addSubmitting" @click="submitAdd">
          {{ addSubmitting ? '正在创建…' : '创建班级' }}
        </button>
      </template>
    </Modal>
  </div>
</template>

<style scoped>
.class-card { min-width: 0; }
.class-head { flex-wrap: wrap; row-gap: 8px; }
.class-search { width: 200px; max-width: 100%; }
.classes-table { min-width: 720px; }
.classes-table td.num { white-space: nowrap; }
.detail-list { margin: 16px 0 0; gap: 16px 24px; }
.detail-list > div { min-width: 0; }
.detail-list dt { margin: 0; }
.detail-list dd { margin: 8px 0 0; font-size: 14px; line-height: 1.6; color: var(--color-ink); overflow-wrap: anywhere; }
@media (max-width: 768px) {
  .class-search { flex: 1 1 100%; width: 100%; }
}
</style>
