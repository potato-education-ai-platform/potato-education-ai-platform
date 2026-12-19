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
const { data, loading, error, reload } = useAsync<any>('/v1/admin/teachers')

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

function todo(label: string) {
  ui.toast('「' + label + '」正在准备中，请先体验其他功能。', 'warn')
}

const exporting = ref(false)
async function exportTeachers() {
  if (exporting.value) return
  exporting.value = true
  try {
    await apiPost('/v1/admin/teachers/export', { subject: chip.value })
    ui.toast('教师名单导出任务已创建')
  } catch (e: any) {
    ui.toast(e.userMessage || '这次操作没能完成，请稍后再试一次。', 'bad')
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

async function submitAdd() {
  if (!validateAdd()) return
  addSubmitting.value = true
  try {
    await apiPost('/v1/admin/teachers/create', {
      name: addForm.name.trim(),
      subject: addForm.subject,
      title: addForm.title,
      phone: addForm.phone.trim()
    })
    const name = addForm.name.trim()
    rows.value.unshift({
      id: 't-' + Date.now(),
      name: name,
      avatar: name.slice(0, 1),
      titles: [{ text: addForm.title }],
      subject: '初中 · ' + addForm.subject,
      classes: '（待排课）',
      subjectKey: SUBJECT_KEY[addForm.subject] || 'math',
      hours: 0,
      score: '—',
      status: '认证中'
    })
    page.value = 1
    addOpen.value = false
    ui.toast('教师账号创建成功，待资质审核')
  } catch (e: any) {
    ui.toast(e.userMessage || '这次操作没能完成，请稍后再试一次。', 'bad')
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

defineOptions({ name: 'admin-teachers-TeachersView' })
</script>

<template>
  <div>
    <PageHeader title="教师管理" subtitle="管理教师资质认证、授课排班与教学绩效考核">
      <template #actions>
        <span class="tag tag-outline">示例数据</span>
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
              class="input"
              type="search"
              style="width: auto; min-width: 216px"
              placeholder="搜索教师、学科或班级…"
              aria-label="搜索教师"
            />
          </div>
        </div>

        <!-- 表格 -->
        <div class="table-wrap">
          <table class="table">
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
              <tr v-for="row in pageRows" :key="row.id">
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
                    <button type="button" @click="todo('教师排课')">排课</button>
                    <button type="button" @click="todo('教师考核')">考核</button>
                    <button type="button" @click="openDetail(row, $event)">详情</button>
                  </div>
                </td>
              </tr>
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
            placeholder="请输入教师姓名"
            @input="clearAddError('name')"
          />
          <p v-if="addErrors.name" class="field-error">{{ addErrors.name }}</p>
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
            @change="clearAddError('subject')"
          >
            <option v-for="s in subjectOptions" :key="s" :value="s">{{ s }}</option>
          </select>
          <p v-if="addErrors.subject" class="field-error">{{ addErrors.subject }}</p>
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
            @change="clearAddError('title')"
          >
            <option v-for="t in titleOptions" :key="t" :value="t">{{ t }}</option>
          </select>
          <p v-if="addErrors.title" class="field-error">{{ addErrors.title }}</p>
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
            inputmode="numeric"
            maxlength="11"
            placeholder="用于登录与通知"
            @input="clearAddError('phone')"
          />
          <p v-if="addErrors.phone" class="field-error">{{ addErrors.phone }}</p>
        </div>
      </div>
      <p class="hint">提交后进入资质认证流程，认证通过前仅可查看演示数据。</p>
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
              <b style="font-size: 20px">{{ detail.name }}</b>
              <span class="tag" :class="statusTone(detail.status)">{{ detail.status }}</span>
              <span class="tag tag-outline" style="margin-left: auto">示例数据</span>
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
  </div>
</template>

<style scoped>
/* 详情字段：沿用 grid-2（≤768 自动单列），这里只补定义项排布 */
.detail-list { margin: 16px 0 0; gap: 16px 24px; }
.detail-list > div { min-width: 0; }
.detail-list dt { margin: 0; }
.detail-list dd { margin: 8px 0 0; font-size: 14px; line-height: 1.6; color: var(--color-ink); overflow-wrap: anywhere; }
</style>
