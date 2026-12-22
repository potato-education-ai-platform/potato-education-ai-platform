<script setup lang="ts">
import { computed, nextTick, reactive, ref, watch } from 'vue'
import { useAsync } from '@/composables/useAsync'
import { useUi } from '@/stores/ui'
import { apiPost, newIdempotencyKey } from '@/api/client'
import { downloadText, safeFilename } from '@/utils/localStore'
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
const { data, loading, error, reload } = useAsync<any>('/v1/bff/admin/users')

// 本地可写副本：行操作（禁用 / 启用、新增、编辑）成功后用服务端返回值同步
const rows = ref<any[]>([])
const last = ref<any>(null)
watch(data, function (v) {
  if (!v) return
  last.value = v
  rows.value = v.list.map(function (r: any) { return Object.assign({}, r) })
})
const view = computed(function () { return data.value || last.value })
const showSkeleton = computed(function () { return loading.value && !view.value })
const grades = computed(function () { return (view.value && view.value.grades) || [] })
const roleOptions = computed(function () { return (view.value && view.value.roleOptions) || ['学生', '家长'] })

function errorText(e: any, fallback: string): string {
  if (e && typeof e.userMessage === 'string' && e.userMessage) return e.userMessage
  if (e && typeof e.message === 'string' && e.message && e.message.indexOf('MPE-') !== 0) return e.message
  return fallback
}

// 筛选：chips 立即生效；下拉点「查询」后生效，「重置」清空
const chip = ref('all')
const draftGrade = ref('')
const draftStatus = ref('')
const appliedGrade = ref('')
const appliedStatus = ref('')
const page = ref(1)
const pageSize = 6

const chipOptions = computed(function () {
  const list = rows.value
  const count = function (fn: (r: any) => boolean) { return list.filter(fn).length }
  return [
    { key: 'all', label: '全部用户', count: list.length },
    { key: 'student', label: '学生', count: count(function (r) { return r.role === 'student' }) },
    { key: 'parent', label: '家长', count: count(function (r) { return r.role === 'parent' }) },
    { key: 'disabled', label: '已禁用', count: count(function (r) { return r.status === 'disabled' }) }
  ]
})

const filtered = computed(function () {
  return rows.value.filter(function (r) {
    if (chip.value === 'student' && r.role !== 'student') return false
    if (chip.value === 'parent' && r.role !== 'parent') return false
    if (chip.value === 'disabled' && r.status !== 'disabled') return false
    if (appliedGrade.value && r.grade !== appliedGrade.value) return false
    if (appliedStatus.value && r.status !== appliedStatus.value) return false
    return true
  })
})

const pageRows = computed(function () {
  const start = (page.value - 1) * pageSize
  return filtered.value.slice(start, start + pageSize)
})

watch([chip, appliedGrade, appliedStatus], function () { page.value = 1 })

function applyFilters() {
  appliedGrade.value = draftGrade.value
  appliedStatus.value = draftStatus.value
  ui.toast('查询条件已应用')
}

function resetFilters() {
  draftGrade.value = ''
  draftStatus.value = ''
  appliedGrade.value = ''
  appliedStatus.value = ''
  chip.value = 'all'
  page.value = 1
  ui.toast('已重置筛选')
}

// 行操作（M0-1）：每行独立 submitting 状态，同步置位 + 禁用；每次用户操作生成新的 Idempotency-Key
const rowBusy = reactive<Record<string, boolean>>({})

async function toggleStatus(row: any) {
  if (rowBusy[row.id]) return
  rowBusy[row.id] = true
  try {
    const disable = row.status !== 'disabled'
    const ok = await ui.confirm(
      disable
        ? '确定禁用「' + row.name + '」的账号？禁用后该账号将无法登录，可随时恢复。'
        : '确定启用「' + row.name + '」的账号？启用后该账号可正常登录。',
      disable ? '禁用账号' : '启用账号'
    )
    if (!ok) return
    const res = await apiPost<any>(
      '/v1/bff/admin/users/status',
      { id: row.id, status: disable ? 'disabled' : 'ok' },
      newIdempotencyKey()
    )
    const next = res.data && res.data.status ? res.data.status : (disable ? 'disabled' : 'ok')
    row.status = next
    ui.toast(next === 'disabled' ? '已禁用「' + row.name + '」的账号' : '已启用「' + row.name + '」的账号')
  } catch (e: any) {
    ui.toast(errorText(e, '这次操作没能完成，请稍后再试一次。'), 'bad')
  } finally {
    rowBusy[row.id] = false
  }
}

// 用户详情：只读弹窗，只展示当前账号行已有字段；关闭后把焦点还给触发按钮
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

// 新增用户
const ROLE_META: Record<string, { role: string; tone: string }> = {
  '学生': { role: 'student', tone: 'ok' },
  '家长': { role: 'parent', tone: 'warn' },
  '教师': { role: 'teacher', tone: 'info' },
  '管理员': { role: 'admin', tone: 'outline' }
}
const addOpen = ref(false)
const addForm = reactive({ role: '学生', name: '', grade: '', phone: '' })
const addErrors = ref<Record<string, string>>({})
const addSubmitting = ref(false)

function openAdd() {
  addForm.role = '学生'
  addForm.name = ''
  addForm.grade = grades.value[1] || grades.value[0] || ''
  addForm.phone = ''
  addErrors.value = {}
  addOpen.value = true
}

function clearAddError(key: string) {
  if (addErrors.value[key]) {
    const next: Record<string, string> = {}
    Object.keys(addErrors.value).forEach(function (k) { if (k !== key) next[k] = addErrors.value[k] })
    addErrors.value = next
  }
}

function validateAdd(): boolean {
  const e: Record<string, string> = {}
  if (!addForm.name.trim()) e.name = '请输入真实姓名'
  if (!addForm.grade) e.grade = '请选择年级班级'
  if (!/^1\d{10}$/.test(addForm.phone.trim())) e.phone = '请输入 11 位手机号'
  addErrors.value = e
  return Object.keys(e).length === 0
}

function maskPhone(p: string): string {
  const s = p.trim()
  return s.length >= 11 ? s.slice(0, 3) + '****' + s.slice(-4) : s
}

// 初始凭据只下载为本地 CSV，不放进页面 toast/DOM；文本单元格防 CSV 公式注入。
function downloadCredentialCsv(rows: any[]) {
  const valid = rows.filter(function (u: any) { return u && u.loginName && u.initialPassword })
  if (!valid.length) return
  const cell = function (v: unknown) {
    let s = String(v == null ? '' : v)
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s
    return '"' + s.replace(/"/g, '""') + '"'
  }
  const lines = ['账号,姓名,角色,初始密码（首次登录须修改）']
  valid.forEach(function (u: any) {
    lines.push([u.loginName, u.name, u.roleLabel, u.initialPassword].map(cell).join(','))
  })
  downloadText(safeFilename('用户初始凭据-' + Date.now() + '.csv'), '\uFEFF' + lines.join('\r\n'), 'text/csv;charset=utf-8')
}

async function submitAdd() {
  if (addSubmitting.value) return
  if (!validateAdd()) return
  addSubmitting.value = true
  try {
    const res = await apiPost<any>(
      '/v1/bff/admin/users/create',
      {
        role: addForm.role,
        name: addForm.name.trim(),
        grade: addForm.grade,
        phone: addForm.phone.trim()
      },
      newIdempotencyKey()
    )
    const name = addForm.name.trim()
    const saved = res.data && res.data.user
    const row = saved || {
      id: 'u-' + Date.now().toString(36),
      name: name,
      avatar: name.slice(0, 1),
      role: (ROLE_META[addForm.role] || ROLE_META['学生']).role,
      roleLabel: addForm.role,
      roleTone: (ROLE_META[addForm.role] || ROLE_META['学生']).tone,
      grade: addForm.grade,
      className: addForm.grade,
      phone: maskPhone(addForm.phone),
      status: 'ok',
      lastLogin: '—'
    }
    rows.value.unshift(Object.assign({}, row))
    page.value = 1
    addOpen.value = false
    downloadCredentialCsv([row])
    ui.toast(row.loginName && row.initialPassword
      ? '用户创建成功：初始凭据已下载，请仅交给本人并尽快删除文件'
      : '用户创建成功，请线下告知用户登录信息')
  } catch (e: any) {
    ui.toast(errorText(e, '这次操作没能完成，请稍后再试一次。'), 'bad')
  } finally {
    addSubmitting.value = false
  }
}

// 编辑用户（前端可补齐：修改姓名与年级班级并持久化）
const editOpen = ref(false)
const editTarget = ref<any>(null)
const editForm = reactive({ name: '', grade: '' })
const editErrors = ref<Record<string, string>>({})
const editSubmitting = ref(false)

function openEdit(row: any) {
  editTarget.value = row
  editForm.name = row.name || ''
  editForm.grade = row.grade || grades.value[0] || ''
  editErrors.value = {}
  editOpen.value = true
}

async function submitEdit() {
  const target = editTarget.value
  if (!target || editSubmitting.value) return
  const e: Record<string, string> = {}
  if (!editForm.name.trim()) e.name = '请输入真实姓名'
  if (!editForm.grade) e.grade = '请选择年级班级'
  editErrors.value = e
  if (Object.keys(e).length) return
  editSubmitting.value = true
  try {
    const res = await apiPost<any>(
      '/v1/bff/admin/users/update',
      { id: target.id, name: editForm.name.trim(), grade: editForm.grade },
      newIdempotencyKey()
    )
    const saved = res.data && res.data.user
    if (saved) Object.assign(target, saved)
    else {
      target.name = editForm.name.trim()
      target.avatar = target.name.slice(0, 1)
      target.grade = editForm.grade
      target.className = editForm.grade
    }
    editOpen.value = false
    ui.toast('用户信息已更新')
  } catch (err: any) {
    ui.toast(errorText(err, '这次操作没能完成，请稍后再试一次。'), 'bad')
  } finally {
    editSubmitting.value = false
  }
}

// 批量导入
const importOpen = ref(false)
const importFile = ref('')
const importRawFile = ref<File | null>(null)
const importError = ref('')
const importSubmitting = ref(false)

function openImport() {
  importFile.value = ''
  importRawFile.value = null
  importError.value = ''
  importOpen.value = true
}

const MAX_IMPORT_FILE = 2 * 1024 * 1024
function pickFile(f: File | null | undefined) {
  if (!f) return
  const name = String(f.name || '')
  if (!/\.csv$/i.test(name)) {
    importError.value = '仅支持 CSV 文件（UTF-8 编码），Excel 请另存为 CSV 后上传'
    importFile.value = ''
    importRawFile.value = null
    return
  }
  if (f.size > MAX_IMPORT_FILE) {
    importError.value = 'CSV 文件不能超过 2MB，请拆分后再上传'
    importFile.value = ''
    importRawFile.value = null
    return
  }
  importFile.value = name
  importRawFile.value = f
  importError.value = ''
}

function onFileChange(e: Event) {
  const input = e.target as HTMLInputElement
  pickFile(input.files && input.files[0])
}

function onDrop(e: DragEvent) {
  pickFile(e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0])
}

function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cur = ''
  let inQuote = false
  const src = String(text || '').replace(/^\uFEFF/, '')
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]
    if (inQuote) {
      if (ch === '"') {
        if (src[i + 1] === '"') { cur += '"'; i++ }
        else inQuote = false
      } else cur += ch
    } else if (ch === '"') {
      inQuote = true
    } else if (ch === ',') {
      row.push(cur); cur = ''
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++
      row.push(cur); cur = ''
      if (row.some(function (c) { return c.trim() !== '' })) rows.push(row)
      row = []
    } else cur += ch
  }
  row.push(cur)
  if (row.some(function (c) { return c.trim() !== '' })) rows.push(row)
  return rows
}

async function submitImport() {
  if (importSubmitting.value) return
  if (!importRawFile.value) {
    importError.value = '请先选择要导入的 CSV 文件'
    return
  }
  importSubmitting.value = true
  try {
    let text = ''
    try {
      text = await importRawFile.value.text()
    } catch (err) {
      importError.value = '文件读取失败，请重新选择后再试'
      return
    }
    const table = parseCsv(text)
    if (table.length < 2) {
      importError.value = '文件里没有可导入的数据行，请参考导入模板填写'
      return
    }
    const header = table[0].map(function (c) { return c.trim() })
    const idx = function (name: string) { return header.indexOf(name) }
    const iName = idx('姓名')
    const iRole = idx('角色')
    const iGrade = idx('年级班级')
    const iPhone = idx('手机号')
    if (iName < 0 || iRole < 0 || iGrade < 0 || iPhone < 0) {
      importError.value = '表头需包含：姓名、角色、年级班级、手机号'
      return
    }
    const gradeSet = new Set(grades.value)
    const validRoles = ['学生', '家长', '教师', '管理员']
    const parsed: { name: string; role: string; grade: string; phone: string }[] = []
    const bad: string[] = []
    for (let r = 1; r < table.length; r++) {
      const cols = table[r]
      const name = String(cols[iName] || '').trim()
      const role = String(cols[iRole] || '').trim()
      const grade = String(cols[iGrade] || '').trim()
      const phone = String(cols[iPhone] || '').trim()
      if (!name || validRoles.indexOf(role) < 0 || !gradeSet.has(grade) || !/^1[3-9]\d{9}$/.test(phone)) {
        bad.push('第 ' + (r + 1) + ' 行')
        continue
      }
      if (rows.value.some(function (u: any) { return u.name === name && u.grade === grade })) {
        bad.push('第 ' + (r + 1) + ' 行（已存在）')
        continue
      }
      parsed.push({ name: name, role: role, grade: grade, phone: phone })
      if (parsed.length >= 5000) break
    }
    if (!parsed.length) {
      importError.value = '没有校验通过的数据行' + (bad.length ? '：' + bad.slice(0, 5).join('、') + (bad.length > 5 ? ' 等' : '') : '')
      return
    }
    const res = await apiPost<any>('/v1/bff/admin/users/import', { rows: parsed }, newIdempotencyKey())
    const imported: any[] = res.data && Array.isArray(res.data.users) ? res.data.users : []
    imported.forEach(function (u: any) { rows.value.unshift(Object.assign({}, u)) })
    downloadCredentialCsv(imported)
    page.value = 1
    importOpen.value = false
    ui.toast('已导入 ' + imported.length + ' 位用户' + (bad.length ? '，' + bad.length + ' 行未通过校验' : ''))
  } catch (e: any) {
    ui.toast(errorText(e, '这次操作没能完成，请稍后再试一次。'), 'bad')
  } finally {
    importSubmitting.value = false
  }
}

// 下载导入模板：前端直接生成 CSV 模板（真实下载，不是提示假成功）
function downloadTemplate() {
  const csv = '\uFEFF姓名,角色,年级班级,手机号\n张同学,学生,七年级 2 班,13800001234\n张妈妈,家长,七年级 2 班,13900005678\n'
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = '用户导入模板.csv'
  a.style.display = 'none'
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  window.setTimeout(function () { URL.revokeObjectURL(url) }, 1000)
  ui.toast('导入模板已开始下载')
}

defineOptions({ name: 'admin-users-UsersView' })
</script>

<template>
  <div>
    <PageHeader title="用户管理" subtitle="统一管理全校学生、家长账号与角色权限">
      <template #actions>
        <button class="btn btn-primary" type="button" @click="openAdd">
          <Icon name="plus" :size="16" />新增用户
        </button>
        <button class="btn" type="button" @click="openImport">
          <Icon name="upload" :size="16" />批量导入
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
    <AlertBar v-else-if="error" tone="bad" title="用户列表没能加载出来">
      {{ error }}
      <template #ops>
        <button class="btn btn-sm" type="button" @click="reload">重新加载</button>
      </template>
    </AlertBar>

    <template v-else-if="view">
      <section class="stats">
        <StatCard v-for="s in view.stats" :key="s.label" :item="s" />
      </section>

      <!-- 空数据：给下一步行动 -->
      <section v-if="!rows.length" class="card" style="margin-top: 16px">
        <div class="card-body">
          <EmptyState title="还没有用户账号" desc="可以先新增一个学生或家长账号，也可以用表格批量导入。">
            <template #action>
              <div class="row" style="gap: 8px; justify-content: center">
                <button class="btn btn-primary" type="button" @click="openAdd">新增用户</button>
                <button class="btn" type="button" @click="openImport">批量导入</button>
              </div>
            </template>
          </EmptyState>
        </div>
      </section>

      <section v-else class="card" style="margin-top: 16px">
        <!-- 工具条 -->
        <div class="card-body card-body-tight">
          <div class="row row-between row-wrap" style="gap: 8px">
            <Chips v-model="chip" :options="chipOptions" />
            <div class="row row-wrap" style="gap: 8px">
              <select v-model="draftGrade" class="select filter-select" aria-label="年级班级">
                <option value="">年级班级</option>
                <option v-for="g in grades" :key="g" :value="g">{{ g }}</option>
              </select>
              <select v-model="draftStatus" class="select filter-select" aria-label="账号状态">
                <option value="">账号状态</option>
                <option value="ok">正常</option>
                <option value="disabled">已禁用</option>
              </select>
              <button class="btn btn-primary btn-sm" type="button" @click="applyFilters">查询</button>
              <button class="btn btn-ghost btn-sm" type="button" @click="resetFilters">
                <Icon name="refresh" :size="14" />重置
              </button>
            </div>
          </div>
        </div>

        <!-- 表格（手机端在 .table-wrap 内横向滚动，不撑宽页面） -->
        <div class="table-wrap">
          <table class="table users-table">
            <thead>
              <tr>
                <th>用户头像与姓名</th>
                <th>角色标签</th>
                <th>所属年级班级</th>
                <th>绑定手机号</th>
                <th>账号状态</th>
                <th>最近登录时间</th>
                <th class="r">操作</th>
              </tr>
            </thead>
            <tbody v-if="pageRows.length">
              <tr v-for="row in pageRows" :key="row.id">
                <td>
                  <div class="cell-user">
                    <span class="avatar avatar-sm">{{ row.avatar }}</span>
                    <b>{{ row.name }}</b>
                  </div>
                </td>
                <td><span class="tag" :class="row.roleTone ? 'tag-' + row.roleTone : ''">{{ row.roleLabel }}</span></td>
                <td>{{ row.className }}</td>
                <td class="num">{{ row.phone }}</td>
                <td>
                  <span class="row" style="gap: 8px; white-space: nowrap">
                    <span class="dot" :class="row.status === 'disabled' ? 'dot-bad' : ''" />
                    {{ row.status === 'disabled' ? '已禁用' : '正常' }}
                  </span>
                </td>
                <td class="num">{{ row.lastLogin }}</td>
                <td class="r">
                  <div class="ops" style="justify-content: flex-end">
                    <button type="button" :disabled="!!rowBusy[row.id]" @click="openEdit(row)">编辑</button>
                    <button type="button" @click="openDetail(row, $event)">详情</button>
                    <button
                      type="button"
                      :class="{ danger: row.status !== 'disabled' }"
                      :disabled="!!rowBusy[row.id]"
                      @click="toggleStatus(row)"
                    >{{ rowBusy[row.id] ? '处理中…' : (row.status === 'disabled' ? '启用' : '禁用') }}</button>
                  </div>
                </td>
              </tr>
            </tbody>
            <tbody v-else>
              <tr>
                <td colspan="7">
                  <FilterEmpty text="当前筛选条件下没有用户，可以重置筛选再看全部。" />
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <!-- 分页 -->
        <div class="card-foot" style="justify-content: space-between">
          <AdminPager
            v-model:page="page"
            :total="filtered.length"
            :page-size="pageSize"
            unit="人"
          />
        </div>
      </section>
    </template>

    <!-- 新增用户 -->
    <Modal :open="addOpen" title="新增用户" @close="addOpen = false">
      <div class="field">
        <label for="ua-role">角色</label>
        <select id="ua-role" v-model="addForm.role" class="select">
          <option v-for="r in roleOptions" :key="r" :value="r">{{ r }}</option>
        </select>
      </div>
      <div class="field">
        <label for="ua-name">姓名</label>
        <div class="field-stack">
          <input
            id="ua-name"
            v-model="addForm.name"
            class="input"
            :class="{ 'is-error': addErrors.name }"
            :aria-invalid="!!addErrors.name"
            :aria-describedby="addErrors.name ? 'ua-name-error' : undefined"
            placeholder="请输入真实姓名"
            @input="clearAddError('name')"
          />
          <p v-if="addErrors.name" id="ua-name-error" class="field-error" role="alert">{{ addErrors.name }}</p>
        </div>
      </div>
      <div class="field">
        <label for="ua-grade">年级班级</label>
        <div class="field-stack">
          <select
            id="ua-grade"
            v-model="addForm.grade"
            class="select"
            :class="{ 'is-error': addErrors.grade }"
            :aria-invalid="!!addErrors.grade"
            :aria-describedby="addErrors.grade ? 'ua-grade-error' : undefined"
            @change="clearAddError('grade')"
          >
            <option v-for="g in grades" :key="g" :value="g">{{ g }}</option>
          </select>
          <p v-if="addErrors.grade" id="ua-grade-error" class="field-error" role="alert">{{ addErrors.grade }}</p>
        </div>
      </div>
      <div class="field">
        <label for="ua-phone">绑定手机号</label>
        <div class="field-stack">
          <input
            id="ua-phone"
            v-model="addForm.phone"
            class="input num"
            :class="{ 'is-error': addErrors.phone }"
            :aria-invalid="!!addErrors.phone"
            :aria-describedby="addErrors.phone ? 'ua-phone-error' : undefined"
            inputmode="numeric"
            maxlength="11"
            placeholder="用于登录与消息通知"
            @input="clearAddError('phone')"
          />
          <p v-if="addErrors.phone" id="ua-phone-error" class="field-error" role="alert">{{ addErrors.phone }}</p>
        </div>
      </div>
      <p class="hint">初始密码已保存，请线下告知用户，首次登录需修改。</p>
      <template #foot>
        <button class="btn" type="button" @click="addOpen = false">取消</button>
        <button class="btn btn-primary" type="button" :disabled="addSubmitting" @click="submitAdd">
          {{ addSubmitting ? '正在创建…' : '创建账号' }}
        </button>
      </template>
    </Modal>

    <!-- 编辑用户：姓名与年级班级（mock 层持久化到 admin.users） -->
    <Modal :open="editOpen" title="编辑用户" size="sm" @close="editOpen = false">
      <template v-if="editTarget">
        <p class="hint">账号：<b>{{ editTarget.name }}</b>（{{ editTarget.roleLabel }} · <span class="num">{{ editTarget.phone }}</span>）</p>
        <div class="field field-no-label" style="margin-top: 16px">
          <div class="field-stack">
            <label for="ue-name">姓名</label>
            <input
              id="ue-name"
              v-model="editForm.name"
              class="input"
              :class="{ 'is-error': editErrors.name }"
              :aria-invalid="!!editErrors.name"
              :aria-describedby="editErrors.name ? 'ue-name-error' : undefined"
              placeholder="请输入真实姓名"
              @input="editErrors.name = ''"
            />
            <p v-if="editErrors.name" id="ue-name-error" class="field-error" role="alert">{{ editErrors.name }}</p>
          </div>
        </div>
        <div class="field field-no-label">
          <div class="field-stack">
            <label for="ue-grade">年级班级</label>
            <select
              id="ue-grade"
              v-model="editForm.grade"
              class="select"
              :class="{ 'is-error': editErrors.grade }"
              :aria-invalid="!!editErrors.grade"
              :aria-describedby="editErrors.grade ? 'ue-grade-error' : undefined"
              @change="editErrors.grade = ''"
            >
              <option v-for="g in grades" :key="g" :value="g">{{ g }}</option>
            </select>
            <p v-if="editErrors.grade" id="ue-grade-error" class="field-error" role="alert">{{ editErrors.grade }}</p>
          </div>
        </div>
      </template>
      <template #foot>
        <button class="btn" type="button" @click="editOpen = false">取消</button>
        <button class="btn btn-primary" type="button" :disabled="editSubmitting" @click="submitEdit">
          {{ editSubmitting ? '正在保存…' : '保存修改' }}
        </button>
      </template>
    </Modal>

    <!-- 批量导入 -->
    <Modal :open="importOpen" title="批量导入用户" @close="importOpen = false">
      <label class="upload-zone" @dragover.prevent @drop.prevent="onDrop">
        <input type="file" class="file-input" tabindex="-1" accept=".csv" aria-label="选择 CSV 文件" @change="onFileChange" />
        <Icon name="upload" :size="24" class="text-primary" />
        <b>拖拽或点击上传 CSV 文件</b>
        <span class="hint">{{ importFile || '尚未选择文件' }}</span>
      </label>
      <p v-if="importError" class="field-error" role="alert">{{ importError }}</p>
      <div class="row row-between" style="margin-top: 8px">
        <button class="btn btn-ghost btn-sm" type="button" @click="downloadTemplate">下载导入模板</button>
        <span class="hint num">单次最多 5,000 行</span>
      </div>
      <AlertBar tone="info" style="margin-top: 16px">
        导入前会校验表头、角色与手机号格式；未通过校验的行不会导入，并会提示原因。
      </AlertBar>
      <template #foot>
        <button class="btn" type="button" @click="importOpen = false">取消</button>
        <button class="btn btn-primary" type="button" :disabled="importSubmitting" @click="submitImport">
          {{ importSubmitting ? '正在提交…' : '开始导入' }}
        </button>
      </template>
    </Modal>

    <!-- 用户详情：只读弹窗，展示当前账号已有字段；手机号保持脱敏 -->
    <Modal :open="!!detail" title="用户详情" @close="closeDetail">
      <template v-if="detail">
        <div class="row row-wrap" style="gap: 16px; align-items: center">
          <span class="avatar avatar-lg">{{ detail.avatar }}</span>
          <div class="grow">
            <div class="row row-wrap" style="gap: 8px; align-items: center">
              <b style="font-size: calc(20px * var(--font-scale, 1))">{{ detail.name }}</b>
              <span class="tag" :class="detail.roleTone ? 'tag-' + detail.roleTone : ''">{{ detail.roleLabel }}</span>
            </div>
            <div class="row" style="gap: 8px; margin-top: 8px">
              <span class="dot" :class="detail.status === 'disabled' ? 'dot-bad' : ''" />
              <span class="hint">{{ detail.status === 'disabled' ? '已禁用' : '正常' }}</span>
            </div>
          </div>
        </div>
        <dl class="grid grid-2 detail-list">
          <div>
            <dt class="hint">姓名</dt>
            <dd>{{ detail.name }}</dd>
          </div>
          <div>
            <dt class="hint">角色标签</dt>
            <dd>{{ detail.roleLabel }}</dd>
          </div>
          <div>
            <dt class="hint">所属年级班级</dt>
            <dd>{{ detail.className }}</dd>
          </div>
          <div>
            <dt class="hint">绑定手机号</dt>
            <dd class="num">{{ detail.phone }}</dd>
          </div>
          <div>
            <dt class="hint">账号状态</dt>
            <dd>{{ detail.status === 'disabled' ? '已禁用' : '正常' }}</dd>
          </div>
          <div>
            <dt class="hint">最近登录时间</dt>
            <dd class="num">{{ detail.lastLogin }}</dd>
          </div>
        </dl>
        <p class="hint" style="margin-top: 16px">仅展示当前账号已登记的信息，手机号已脱敏处理。</p>
      </template>
      <template #foot>
        <button ref="detailClose" class="btn" type="button" @click="closeDetail">关闭</button>
      </template>
    </Modal>
  </div>
</template>

<style scoped>
.upload-zone {
  position: relative;
  display: flex; flex-direction: column; align-items: center; gap: 8px;
  padding: 24px 16px; text-align: center; cursor: pointer;
  border: 1px dashed var(--color-line-2); border-radius: var(--radius-card);
  background: var(--color-surface-2);
  transition: border-color .12s, background .12s;
}
.upload-zone:hover { border-color: var(--color-primary-300); background: var(--color-primary-50); }
.file-input { position: absolute; width: 1px; height: 1px; opacity: 0; pointer-events: none; }
/* 详情字段：沿用 grid-2（≤768 自动单列），这里只补定义项排布 */
.detail-list { margin: 16px 0 0; gap: 16px 24px; }
.detail-list > div { min-width: 0; }
.detail-list dt { margin: 0; }
.detail-list dd { margin: 8px 0 0; font-size: 14px; line-height: 1.6; color: var(--color-ink); overflow-wrap: anywhere; }
/* 工具条下拉与表格：窄屏自适应宽度，表格在 .table-wrap 内横向滚动 */
.filter-select { width: auto; min-width: 132px; }
.users-table { min-width: 860px; }
.users-table td.num { white-space: nowrap; }
@media (max-width: 768px) {
  .filter-select { flex: 1 1 132px; min-width: 0; }
  .upload-zone { padding: 24px 12px; }
}
</style>
