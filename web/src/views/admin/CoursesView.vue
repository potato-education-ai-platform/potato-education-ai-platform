<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAsync } from '@/composables/useAsync'
import { useUi } from '@/stores/ui'
import { apiGet, apiPost, newIdempotencyKey } from '@/api/client'
import PageHeader from '@/components/common/PageHeader.vue'
import StatCard from '@/components/common/StatCard.vue'
import Tabs from '@/components/common/Tabs.vue'
import Modal from '@/components/common/Modal.vue'
import AlertBar from '@/components/common/AlertBar.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import FilterEmpty from '@/components/common/FilterEmpty.vue'
import Icon from '@/components/common/Icon.vue'
import CoverArt from '@/components/art/CoverArt.vue'
import AdminPager from './components/AdminPager.vue'

const ui = useUi()
const route = useRoute()
const router = useRouter()
const { data, loading, error, reload } = useAsync<any>('/v1/bff/admin/courses')

const rows = ref<any[]>([])
const last = ref<any>(null)
watch(data, function (v) {
  if (!v) return
  last.value = v
  rows.value = (v.list || []).map(function (r: any) { return Object.assign({}, r) })
})
const view = computed(function () { return data.value || last.value })
const showSkeleton = computed(function () { return loading.value && !view.value })
const categories = computed(function () { return (view.value && view.value.categories) || [] })
const stages = computed(function () { return (view.value && view.value.stages) || [] })
const teachers = computed(function () { return (view.value && view.value.teachers) || [] })
const categoryOptions = computed(function () { return (view.value && view.value.categoryOptions) || [] })

function errorText(e: any, fallback: string): string {
  if (e && typeof e.userMessage === 'string' && e.userMessage) return e.userMessage
  if (e && typeof e.message === 'string' && e.message && e.message.indexOf('MPE-') !== 0) return e.message
  return fallback
}

const tab = ref('all')
const category = ref('')
const stage = ref('')
const createdRange = ref('')
const keyword = ref('')
const page = ref(1)
const pageSize = 5

/* ---------- M2：课程详情按 route.query.id 取数（刷新直达可用，未知 id 显示空态） ---------- */
const courseId = computed(function () {
  const raw = route.query.id
  return typeof raw === 'string' ? raw.trim() : ''
})
const detail = ref<any>(null)
const detailLoading = ref(false)
const detailError = ref('')
let detailSeq = 0

async function loadDetail(id: string) {
  if (!id) return
  const seq = ++detailSeq
  detailLoading.value = true
  detailError.value = ''
  try {
    const res = await apiGet<any>('/v1/bff/admin/course-detail', { id: id })
    if (seq !== detailSeq) return
    detail.value = res.data || null
  } catch (e: any) {
    if (seq !== detailSeq) return
    detail.value = null
    detailError.value = errorText(e, '课程详情没能加载出来，请稍后再试一次。')
  } finally {
    if (seq === detailSeq) detailLoading.value = false
  }
}

watch(courseId, function (id) {
  if (!id) {
    detailSeq++
    detail.value = null
    detailError.value = ''
    detailLoading.value = false
    return
  }
  loadDetail(id)
}, { immediate: true })

function goList() {
  router.push({ path: '/admin/courses' })
}

const tabOptions = computed(function () {
  const base = (view.value && view.value.tabs) || []
  return base.map(function (t: any) {
    return {
      key: t.key,
      label: t.label,
      count: t.key === 'all' ? rows.value.length : rows.value.filter(function (r) { return r.status === t.key }).length
    }
  })
})

const filtered = computed(function () {
  const kw = keyword.value.trim()
  return rows.value.filter(function (r) {
    if (tab.value !== 'all' && r.status !== tab.value) return false
    if (category.value && r.category !== category.value) return false
    if (stage.value && r.stage !== stage.value) return false
    if (createdRange.value && r.createdRange !== createdRange.value) return false
    if (kw && (r.title + r.code + r.teacher).indexOf(kw) < 0) return false
    return true
  })
})

const pageRows = computed(function () {
  const start = (page.value - 1) * pageSize
  return filtered.value.slice(start, start + pageSize)
})

watch([tab, category, stage, createdRange, keyword], function () { page.value = 1 })

function statusLabel(status: string): string {
  if (status === 'on') return '已上架'
  if (status === 'review') return '待审核'
  return '已下架'
}

function statusTone(status: string): string {
  if (status === 'on') return 'tag-ok'
  if (status === 'review') return 'tag-warn'
  return 'tag-outline'
}

// 行操作（M0-1）：每行独立 submitting 状态（同步置位 + 禁用），每次用户操作生成新的 Idempotency-Key
const rowBusy = reactive<Record<string, boolean>>({})

async function changeStatus(row: any, next: 'on' | 'off') {
  if (rowBusy[row.id]) return
  rowBusy[row.id] = true
  try {
    const off = next === 'off'
    const ok = await ui.confirm(
      off
        ? '确定下架「' + row.title + '」？已购学员将无法继续学习。'
        : '确定重新上架「' + row.title + '」？上架后全校学生可见并可报名。',
      off ? '下架课程' : '上架课程'
    )
    if (!ok) return
    const res = await apiPost<any>('/v1/bff/admin/courses/status', { id: row.id, status: next }, newIdempotencyKey())
    row.status = res.data && res.data.status ? res.data.status : next
    ui.toast(off ? '已下架「' + row.title + '」' : '已上架「' + row.title + '」')
  } catch (e: any) {
    ui.toast(errorText(e, '这次操作没能完成，请稍后再试一次。'), 'bad')
  } finally {
    rowBusy[row.id] = false
  }
}

async function approve(row: any) {
  if (rowBusy[row.id]) return
  rowBusy[row.id] = true
  try {
    const res = await apiPost<any>('/v1/bff/admin/courses/review', { id: row.id, decision: 'approve' }, newIdempotencyKey())
    row.status = res.data && res.data.status ? res.data.status : 'on'
    ui.toast('「' + row.title + '」审核通过，课程已上架')
  } catch (e: any) {
    ui.toast(errorText(e, '这次操作没能完成，请稍后再试一次。'), 'bad')
  } finally {
    rowBusy[row.id] = false
  }
}

async function rejectReview(row: any) {
  if (rowBusy[row.id]) return
  rowBusy[row.id] = true
  try {
    const ok = await ui.confirm(
      '确定驳回「' + row.title + '」的审核？驳回后课程将退回下架状态，讲师可修改后重新提交。',
      '驳回课程'
    )
    if (!ok) return
    const res = await apiPost<any>('/v1/bff/admin/courses/review', { id: row.id, decision: 'reject' }, newIdempotencyKey())
    row.status = res.data && res.data.status ? res.data.status : 'off'
    ui.toast('已驳回「' + row.title + '」，课程已退回下架状态')
  } catch (e: any) {
    ui.toast(errorText(e, '这次操作没能完成，请稍后再试一次。'), 'bad')
  } finally {
    rowBusy[row.id] = false
  }
}

function viewCourse(row: any) {
  router.push({ path: '/admin/courses', query: { id: row.id } })
}

// 新建课程
const addOpen = ref(false)
const addForm = reactive({ name: '', category: '', teacher: '', desc: '' })
const addErrors = ref<Record<string, string>>({})
const addSubmitting = ref(false)

function openAdd() {
  addForm.name = ''
  addForm.category = categoryOptions.value[0] || ''
  addForm.teacher = teachers.value[0] || ''
  addForm.desc = ''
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
  if (!addForm.name.trim()) e.name = '请输入课程名称'
  if (!addForm.category) e.category = '请选择分类与学段'
  if (!addForm.teacher) e.teacher = '请选择主讲教师'
  addErrors.value = e
  return Object.keys(e).length === 0
}

async function submitAdd() {
  if (addSubmitting.value) return
  if (!validateAdd()) return
  addSubmitting.value = true
  try {
    const res = await apiPost<any>(
      '/v1/bff/admin/courses/create',
      {
        name: addForm.name.trim(),
        category: addForm.category,
        teacher: addForm.teacher,
        desc: addForm.desc.trim()
      },
      newIdempotencyKey()
    )
    const saved = res.data && res.data.course
    if (saved) {
      rows.value.unshift(Object.assign({}, saved))
    } else {
      const parts = addForm.category.split(' · ')
      rows.value.unshift({
        id: 'c-' + Date.now().toString(36),
        code: 'CS' + new Date().getFullYear() + String(rows.value.length + 101).slice(-3),
        title: addForm.name.trim(),
        cover: 'default',
        category: parts[0] || '数学',
        stage: parts[1] || '初中',
        teacher: addForm.teacher,
        learners: '0人',
        status: 'review',
        createdRange: '7d'
      })
    }
    tab.value = 'all'
    page.value = 1
    addOpen.value = false
    ui.toast('课程草稿已创建，完善后提交审核')
  } catch (e: any) {
    ui.toast(errorText(e, '这次操作没能完成，请稍后再试一次。'), 'bad')
  } finally {
    addSubmitting.value = false
  }
}

// 编辑课程（前端可补齐：修改名称 / 分类 / 学段 / 教师并持久化）
const editOpen = ref(false)
const editErrors = ref<Record<string, string>>({})
const editSubmitting = ref(false)
const editForm = reactive({ id: '', title: '', category: '', stage: '', teacher: '' })

function openEdit(row: any) {
  editForm.id = row.id
  editForm.title = row.title || ''
  editForm.category = row.category || categories.value[0] || ''
  editForm.stage = row.stage || stages.value[0] || ''
  editForm.teacher = row.teacher || teachers.value[0] || ''
  editErrors.value = {}
  editOpen.value = true
}

async function submitEdit() {
  if (editSubmitting.value) return
  const e: Record<string, string> = {}
  if (!editForm.title.trim()) e.title = '请输入课程名称'
  if (!editForm.category) e.category = '请选择学科'
  if (!editForm.stage) e.stage = '请选择学段'
  if (!editForm.teacher) e.teacher = '请选择主讲教师'
  editErrors.value = e
  if (Object.keys(e).length) return
  editSubmitting.value = true
  try {
    const res = await apiPost<any>(
      '/v1/bff/admin/courses/update',
      {
        id: editForm.id,
        title: editForm.title.trim(),
        category: editForm.category,
        stage: editForm.stage,
        teacher: editForm.teacher
      },
      newIdempotencyKey()
    )
    const saved = res.data && res.data.course
    if (saved) {
      const idx = rows.value.findIndex(function (r: any) { return r.id === saved.id })
      if (idx >= 0) rows.value.splice(idx, 1, Object.assign({}, rows.value[idx], saved))
      if (detail.value && detail.value.id === saved.id) detail.value = Object.assign({}, detail.value, saved)
    } else {
      const idx = rows.value.findIndex(function (r: any) { return r.id === editForm.id })
      if (idx >= 0) {
        rows.value[idx].title = editForm.title.trim()
        rows.value[idx].category = editForm.category
        rows.value[idx].stage = editForm.stage
        rows.value[idx].teacher = editForm.teacher
      }
    }
    editOpen.value = false
    ui.toast('课程信息已更新')
  } catch (err: any) {
    ui.toast(errorText(err, '这次操作没能完成，请稍后再试一次。'), 'bad')
  } finally {
    editSubmitting.value = false
  }
}

function createdText(range: string): string {
  if (range === '7d') return '最近 7 天'
  if (range === '30d') return '最近 30 天'
  return '更早'
}

defineOptions({ name: 'admin-courses-CoursesView' })
</script>

<template>
  <div>
    <!-- M2：带 ?id= 直达课程详情（数据来自 /v1/admin/course-detail?id=...） -->
    <template v-if="courseId">
      <PageHeader title="课程详情" subtitle="查看课程档案、分类学段与当前上下架状态">
        <template #actions>
          <button class="btn btn-sm" type="button" @click="goList">
            <Icon name="chev-l" :size="14" />返回课程列表
          </button>
        </template>
      </PageHeader>

      <div v-if="detailLoading" class="card">
        <div class="card-body">
          <div class="skeleton" style="height: 180px; margin-bottom: 16px" />
          <div class="skeleton" style="height: 20px; width: 40%; margin-bottom: 8px" />
          <div class="skeleton" style="height: 20px; width: 60%" />
        </div>
      </div>

      <AlertBar v-else-if="detailError" tone="bad" title="课程详情没能加载出来">
        {{ detailError }}
        <template #ops>
          <button class="btn btn-sm" type="button" @click="loadDetail(courseId)">重新加载</button>
        </template>
      </AlertBar>

      <section v-else-if="!detail" class="card">
        <div class="card-body">
          <EmptyState
            title="未找到该课程"
            desc="课程可能已被删除，或链接中的课程编号不存在；可以返回课程列表重新选择。"
          >
            <template #action>
              <div class="row row-wrap" style="gap: 8px; justify-content: center">
                <button class="btn btn-primary" type="button" @click="goList">返回课程列表</button>
                <button class="btn" type="button" @click="loadDetail(courseId)">重新加载</button>
              </div>
            </template>
          </EmptyState>
        </div>
      </section>

      <section v-else class="card">
        <div class="card-body">
          <CoverArt :subject="detail.cover" ratio="16x9" :label="detail.category + ' · ' + detail.stage" />
          <div class="row row-wrap" style="gap: 8px; margin-top: 16px; align-items: center">
            <span class="tag" :class="statusTone(detail.status)">{{ statusLabel(detail.status) }}</span>
            <span class="tag">{{ detail.category }} · {{ detail.stage }}</span>
          </div>
          <h2 style="font-size: calc(20px * var(--font-scale, 1)); font-weight: 600; margin: 8px 0 0">{{ detail.title }}</h2>
          <div class="hint num" style="margin-top: 8px">课程编号 · {{ detail.code }}</div>
          <p v-if="detail.desc" class="hint" style="margin-top: 8px">{{ detail.desc }}</p>
          <dl class="grid grid-2 detail-list">
            <div>
              <dt class="hint">当前状态</dt>
              <dd>{{ statusLabel(detail.status) }}</dd>
            </div>
            <div>
              <dt class="hint">分类</dt>
              <dd>{{ detail.category }}</dd>
            </div>
            <div>
              <dt class="hint">学段</dt>
              <dd>{{ detail.stage }}</dd>
            </div>
            <div>
              <dt class="hint">主讲教师</dt>
              <dd>{{ detail.teacher }}</dd>
            </div>
            <div>
              <dt class="hint">学习人数</dt>
              <dd class="num">{{ detail.learners }}</dd>
            </div>
            <div>
              <dt class="hint">创建时间</dt>
              <dd>{{ createdText(detail.createdRange) }}</dd>
            </div>
          </dl>
          <div class="row row-wrap" style="gap: 8px; margin-top: 16px; justify-content: flex-end">
            <button class="btn" type="button" @click="openEdit(detail)">编辑课程</button>
            <button class="btn btn-primary" type="button" @click="goList">返回课程列表</button>
          </div>
        </div>
      </section>
    </template>

    <template v-else>
      <PageHeader title="课程管理" subtitle="统筹全校课程上架、分类目录与质量巡检">
        <template #actions>
          <button class="btn btn-primary" type="button" @click="openAdd">
            <Icon name="plus" :size="16" />新建课程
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
            <div v-for="i in 5" :key="i" class="skeleton" style="height: 48px; margin-bottom: 8px" />
          </div>
        </section>
      </template>

      <!-- 错误：发生了什么 + 可以怎么做 -->
      <AlertBar v-else-if="error" tone="bad" title="课程列表没能加载出来">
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
            <EmptyState title="还没有课程" desc="新建第一门课程，提交审核通过后即可上架。">
              <template #action>
                <button class="btn btn-primary" type="button" @click="openAdd">新建课程</button>
              </template>
            </EmptyState>
          </div>
        </section>

        <section v-else class="card courses-card" style="margin-top: 16px">
          <div class="tabs-scroll-wrap">
            <Tabs v-model="tab" :tabs="tabOptions" card />
          </div>

          <!-- 筛选 -->
          <div class="card-body card-body-tight">
            <div class="row row-wrap filter-row" style="gap: 8px">
              <select v-model="category" class="select filter-select" aria-label="学科">
                <option value="">学科</option>
                <option v-for="c in categories" :key="c" :value="c">{{ c }}</option>
              </select>
              <select v-model="stage" class="select filter-select" aria-label="学段">
                <option value="">年级</option>
                <option v-for="s in stages" :key="s" :value="s">{{ s }}</option>
              </select>
              <select v-model="createdRange" class="select filter-select" aria-label="创建时间">
                <option value="">创建时间</option>
                <option value="7d">最近 7 天</option>
                <option value="30d">最近 30 天</option>
                <option value="older">更早</option>
              </select>
              <input
                v-model="keyword"
                class="input course-search"
                type="search"
                placeholder="搜索课程名称、编号或教师…"
                aria-label="搜索课程"
              />
            </div>
          </div>

          <!-- 表格 -->
          <div class="table-wrap">
            <table class="table courses-table">
              <thead>
                <tr>
                  <th>课程信息</th>
                  <th>分类</th>
                  <th>学段</th>
                  <th>主讲教师</th>
                  <th class="r">学习人数</th>
                  <th>状态</th>
                  <th class="r">操作</th>
                </tr>
              </thead>
              <tbody v-if="pageRows.length">
                <tr v-for="row in pageRows" :key="row.id">
                  <td>
                    <div class="cell-user">
                      <CoverArt :subject="row.cover" ratio="thumb" :label="row.category" />
                      <div>
                        <div class="cell-main">{{ row.title }}</div>
                        <div class="cell-sub num">{{ row.code }}</div>
                      </div>
                    </div>
                  </td>
                  <td>{{ row.category }}</td>
                  <td>{{ row.stage }}</td>
                  <td>{{ row.teacher }}</td>
                  <td class="r num">{{ row.learners }}</td>
                  <td><span class="tag" :class="statusTone(row.status)">{{ statusLabel(row.status) }}</span></td>
                  <td class="r">
                    <div class="ops" style="justify-content: flex-end">
                      <template v-if="row.status === 'review'">
                        <button
                          type="button"
                          :disabled="!!rowBusy[row.id]"
                          @click="approve(row)"
                        >{{ rowBusy[row.id] ? '处理中…' : '审核通过' }}</button>
                        <button
                          type="button"
                          class="danger"
                          :disabled="!!rowBusy[row.id]"
                          @click="rejectReview(row)"
                        >驳回</button>
                      </template>
                      <button
                        v-if="row.status === 'on'"
                        type="button"
                        class="danger"
                        :disabled="!!rowBusy[row.id]"
                        @click="changeStatus(row, 'off')"
                      >{{ rowBusy[row.id] ? '处理中…' : '下架' }}</button>
                      <button
                        v-if="row.status === 'off'"
                        type="button"
                        :disabled="!!rowBusy[row.id]"
                        @click="changeStatus(row, 'on')"
                      >{{ rowBusy[row.id] ? '处理中…' : '上架' }}</button>
                      <button type="button" @click="openEdit(row)">编辑</button>
                      <button type="button" @click="viewCourse(row)">查看</button>
                    </div>
                  </td>
                </tr>
              </tbody>
              <tbody v-else>
                <tr>
                  <td colspan="7">
                    <FilterEmpty text="该分类下暂无内容，可以切换 Tab 或清空筛选条件。" />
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
              unit="门课程"
            />
          </div>
        </section>
      </template>
    </template>

    <!-- 新建课程 -->
    <Modal :open="addOpen" title="新建课程" @close="addOpen = false">
      <div class="field">
        <label for="ca-name">课程名称</label>
        <div class="field-stack">
          <input
            id="ca-name"
            v-model="addForm.name"
            class="input"
            :class="{ 'is-error': addErrors.name }"
            :aria-invalid="!!addErrors.name"
            :aria-describedby="addErrors.name ? 'ca-name-error' : undefined"
            placeholder="如：初中数学·函数进阶"
            @input="clearAddError('name')"
          />
          <p v-if="addErrors.name" id="ca-name-error" class="field-error" role="alert">{{ addErrors.name }}</p>
        </div>
      </div>
      <div class="field">
        <label for="ca-cat">分类 / 学段</label>
        <div class="field-stack">
          <select
            id="ca-cat"
            v-model="addForm.category"
            class="select"
            :class="{ 'is-error': addErrors.category }"
            :aria-invalid="!!addErrors.category"
            :aria-describedby="addErrors.category ? 'ca-cat-error' : undefined"
            @change="clearAddError('category')"
          >
            <option v-for="c in categoryOptions" :key="c" :value="c">{{ c }}</option>
          </select>
          <p v-if="addErrors.category" id="ca-cat-error" class="field-error" role="alert">{{ addErrors.category }}</p>
        </div>
      </div>
      <div class="field">
        <label for="ca-teacher">主讲教师</label>
        <div class="field-stack">
          <select
            id="ca-teacher"
            v-model="addForm.teacher"
            class="select"
            :class="{ 'is-error': addErrors.teacher }"
            :aria-invalid="!!addErrors.teacher"
            :aria-describedby="addErrors.teacher ? 'ca-teacher-error' : undefined"
            @change="clearAddError('teacher')"
          >
            <option v-for="t in teachers" :key="t" :value="t">{{ t }}</option>
          </select>
          <p v-if="addErrors.teacher" id="ca-teacher-error" class="field-error" role="alert">{{ addErrors.teacher }}</p>
        </div>
      </div>
      <div class="field">
        <label for="ca-desc">课程简介</label>
        <textarea
          id="ca-desc"
          v-model="addForm.desc"
          class="input"
          placeholder="一句话说明课程定位与适合学员"
        />
      </div>
      <p class="hint">新建后进入「待审核」，审核通过自动上架。</p>
      <template #foot>
        <button class="btn" type="button" @click="addOpen = false">取消</button>
        <button class="btn btn-primary" type="button" :disabled="addSubmitting" @click="submitAdd">
          {{ addSubmitting ? '正在创建…' : '创建草稿' }}
        </button>
      </template>
    </Modal>

    <!-- 编辑课程 -->
    <Modal :open="editOpen" title="编辑课程" @close="editOpen = false">
      <div class="field">
        <label for="ce-title">课程名称</label>
        <div class="field-stack">
          <input
            id="ce-title"
            v-model="editForm.title"
            class="input"
            :class="{ 'is-error': editErrors.title }"
            :aria-invalid="!!editErrors.title"
            :aria-describedby="editErrors.title ? 'ce-title-error' : undefined"
            placeholder="请输入课程名称"
            @input="editErrors.title = ''"
          />
          <p v-if="editErrors.title" id="ce-title-error" class="field-error" role="alert">{{ editErrors.title }}</p>
        </div>
      </div>
      <div class="field">
        <label for="ce-category">学科</label>
        <div class="field-stack">
          <select
            id="ce-category"
            v-model="editForm.category"
            class="select"
            :class="{ 'is-error': editErrors.category }"
            :aria-invalid="!!editErrors.category"
            :aria-describedby="editErrors.category ? 'ce-category-error' : undefined"
            @change="editErrors.category = ''"
          >
            <option v-for="c in categories" :key="c" :value="c">{{ c }}</option>
          </select>
          <p v-if="editErrors.category" id="ce-category-error" class="field-error" role="alert">{{ editErrors.category }}</p>
        </div>
      </div>
      <div class="field">
        <label for="ce-stage">学段</label>
        <div class="field-stack">
          <select
            id="ce-stage"
            v-model="editForm.stage"
            class="select"
            :class="{ 'is-error': editErrors.stage }"
            :aria-invalid="!!editErrors.stage"
            :aria-describedby="editErrors.stage ? 'ce-stage-error' : undefined"
            @change="editErrors.stage = ''"
          >
            <option v-for="s in stages" :key="s" :value="s">{{ s }}</option>
          </select>
          <p v-if="editErrors.stage" id="ce-stage-error" class="field-error" role="alert">{{ editErrors.stage }}</p>
        </div>
      </div>
      <div class="field">
        <label for="ce-teacher">主讲教师</label>
        <div class="field-stack">
          <select
            id="ce-teacher"
            v-model="editForm.teacher"
            class="select"
            :class="{ 'is-error': editErrors.teacher }"
            :aria-invalid="!!editErrors.teacher"
            :aria-describedby="editErrors.teacher ? 'ce-teacher-error' : undefined"
            @change="editErrors.teacher = ''"
          >
            <option v-for="t in teachers" :key="t" :value="t">{{ t }}</option>
          </select>
          <p v-if="editErrors.teacher" id="ce-teacher-error" class="field-error" role="alert">{{ editErrors.teacher }}</p>
        </div>
      </div>
      <template #foot>
        <button class="btn" type="button" @click="editOpen = false">取消</button>
        <button class="btn btn-primary" type="button" :disabled="editSubmitting" @click="submitEdit">
          {{ editSubmitting ? '正在保存…' : '保存修改' }}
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
.courses-card { min-width: 0; }
.tabs-scroll-wrap { max-width: 100%; overflow-x: auto; -webkit-overflow-scrolling: touch; }
.tabs-scroll-wrap :deep(.tabs) { flex-wrap: nowrap; }
.filter-row { min-width: 0; }
.filter-select { width: auto; min-width: 120px; }
.course-search { width: auto; min-width: 216px; }
.courses-table { min-width: 900px; }
.courses-table td.num { white-space: nowrap; }
@media (max-width: 768px) {
  .filter-select { flex: 1 1 112px; min-width: 0; }
  .course-search { flex: 1 1 100%; min-width: 0; width: 100%; }
}
</style>
