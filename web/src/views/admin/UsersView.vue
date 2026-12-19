<script setup lang="ts">
import { computed, nextTick, reactive, ref, watch } from 'vue'
import { useAsync } from '@/composables/useAsync'
import { useUi } from '@/stores/ui'
import { apiPost } from '@/api/client'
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
const { data, loading, error, reload } = useAsync<any>('/v1/admin/users')

// 本地可写副本：行操作（禁用 / 启用、新增）直接更新它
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

function todo(label: string) {
  ui.toast('「' + label + '」正在准备中，请先体验其他功能。', 'warn')
}

// 行操作：禁用 / 启用（危险操作二次确认，文案含对象名）
const busyId = ref('')
async function toggleStatus(row: any) {
  const disable = row.status !== 'disabled'
  const ok = await ui.confirm(
    disable
      ? '确定禁用「' + row.name + '」的账号？禁用后该账号将无法登录，可随时恢复。'
      : '确定启用「' + row.name + '」的账号？启用后该账号可正常登录。',
    disable ? '禁用账号' : '启用账号'
  )
  if (!ok) return
  busyId.value = row.id
  try {
    await apiPost('/v1/admin/users/status', { id: row.id, status: disable ? 'disabled' : 'ok' })
    row.status = disable ? 'disabled' : 'ok'
    ui.toast(disable ? '已禁用「' + row.name + '」的账号' : '已启用「' + row.name + '」的账号')
  } catch (e: any) {
    ui.toast(e.userMessage || '这次操作没能完成，请稍后再试一次。', 'bad')
  } finally {
    busyId.value = ''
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

async function submitAdd() {
  if (!validateAdd()) return
  addSubmitting.value = true
  try {
    await apiPost('/v1/admin/users/create', {
      role: addForm.role,
      name: addForm.name.trim(),
      grade: addForm.grade,
      phone: addForm.phone.trim()
    })
    const meta = ROLE_META[addForm.role] || ROLE_META['学生']
    const name = addForm.name.trim()
    rows.value.unshift({
      id: 'u-' + Date.now(),
      name: name,
      avatar: name.slice(0, 1),
      role: meta.role,
      roleLabel: addForm.role,
      roleTone: meta.tone,
      grade: addForm.grade,
      className: addForm.grade,
      phone: maskPhone(addForm.phone),
      status: 'ok',
      lastLogin: '—'
    })
    page.value = 1
    addOpen.value = false
    ui.toast('用户创建成功，初始密码已通过短信发送')
  } catch (e: any) {
    ui.toast(e.userMessage || '这次操作没能完成，请稍后再试一次。', 'bad')
  } finally {
    addSubmitting.value = false
  }
}

// 批量导入
const importOpen = ref(false)
const importFile = ref('')
const importError = ref('')
const importSubmitting = ref(false)

function openImport() {
  importFile.value = ''
  importError.value = ''
  importOpen.value = true
}

function pickFile(f: File | null | undefined) {
  if (!f) return
  importFile.value = f.name
  importError.value = ''
}

function onFileChange(e: Event) {
  const input = e.target as HTMLInputElement
  pickFile(input.files && input.files[0])
}

function onDrop(e: DragEvent) {
  pickFile(e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0])
}

async function submitImport() {
  if (!importFile.value) {
    importError.value = '请先选择要导入的 Excel / CSV 文件'
    return
  }
  importSubmitting.value = true
  try {
    await apiPost('/v1/admin/users/import', { file: importFile.value })
    importOpen.value = false
    ui.toast('导入任务已提交，结果将以站内信通知')
  } catch (e: any) {
    ui.toast(e.userMessage || '这次操作没能完成，请稍后再试一次。', 'bad')
  } finally {
    importSubmitting.value = false
  }
}

defineOptions({ name: 'admin-users-UsersView' })
</script>

<template>
  <div>
    <PageHeader title="用户管理" subtitle="统一管理全校学生、家长账号与角色权限">
      <template #actions>
        <span class="tag tag-outline">示例数据</span>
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
              <select v-model="draftGrade" class="select" style="width: auto; min-width: 144px" aria-label="年级班级">
                <option value="">年级班级</option>
                <option v-for="g in grades" :key="g" :value="g">{{ g }}</option>
              </select>
              <select v-model="draftStatus" class="select" style="width: auto; min-width: 120px" aria-label="账号状态">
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

        <!-- 表格 -->
        <div class="table-wrap">
          <table class="table">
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
                  <span class="row" style="gap: 8px">
                    <span class="dot" :class="row.status === 'disabled' ? 'dot-bad' : ''" />
                    {{ row.status === 'disabled' ? '已禁用' : '正常' }}
                  </span>
                </td>
                <td class="num">{{ row.lastLogin }}</td>
                <td class="r">
                  <div class="ops" style="justify-content: flex-end">
                    <button type="button" @click="todo('编辑用户')">编辑</button>
                    <button type="button" @click="openDetail(row, $event)">详情</button>
                    <button
                      type="button"
                      :class="{ danger: row.status !== 'disabled' }"
                      :disabled="busyId === row.id"
                      @click="toggleStatus(row)"
                    >{{ row.status === 'disabled' ? '启用' : '禁用' }}</button>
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
            placeholder="请输入真实姓名"
            @input="clearAddError('name')"
          />
          <p v-if="addErrors.name" class="field-error">{{ addErrors.name }}</p>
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
            @change="clearAddError('grade')"
          >
            <option v-for="g in grades" :key="g" :value="g">{{ g }}</option>
          </select>
          <p v-if="addErrors.grade" class="field-error">{{ addErrors.grade }}</p>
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
            inputmode="numeric"
            maxlength="11"
            placeholder="用于登录与消息通知"
            @input="clearAddError('phone')"
          />
          <p v-if="addErrors.phone" class="field-error">{{ addErrors.phone }}</p>
        </div>
      </div>
      <p class="hint">初始密码将通过短信发送给用户，首次登录需修改。</p>
      <template #foot>
        <button class="btn" type="button" @click="addOpen = false">取消</button>
        <button class="btn btn-primary" type="button" :disabled="addSubmitting" @click="submitAdd">
          {{ addSubmitting ? '正在创建…' : '创建账号' }}
        </button>
      </template>
    </Modal>

    <!-- 批量导入 -->
    <Modal :open="importOpen" title="批量导入用户" @close="importOpen = false">
      <label class="upload-zone" @dragover.prevent @drop.prevent="onDrop">
        <input type="file" class="file-input" accept=".xlsx,.xls,.csv" @change="onFileChange" />
        <Icon name="upload" :size="24" class="text-primary" />
        <b>拖拽或点击上传 Excel / CSV 文件</b>
        <span class="hint">{{ importFile || '尚未选择文件' }}</span>
      </label>
      <p v-if="importError" class="field-error">{{ importError }}</p>
      <div class="row row-between" style="margin-top: 8px">
        <button class="btn btn-ghost btn-sm" type="button" @click="todo('导入模板下载')">下载导入模板</button>
        <span class="hint num">单次最多 5,000 行</span>
      </div>
      <AlertBar tone="info" style="margin-top: 16px">
        导入前系统会先校验字段与重复账号，失败行将生成报告，不会落半成品数据。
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
              <b style="font-size: 20px">{{ detail.name }}</b>
              <span class="tag" :class="detail.roleTone ? 'tag-' + detail.roleTone : ''">{{ detail.roleLabel }}</span>
              <span class="tag tag-outline" style="margin-left: auto">示例数据</span>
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
</style>
