<script setup lang="ts">
import { computed, nextTick, reactive, ref, watch } from 'vue'
import { useAsync } from '@/composables/useAsync'
import { useUi } from '@/stores/ui'
import { apiPost } from '@/api/client'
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
const { data, loading, error, reload } = useAsync<any>('/v1/admin/courses')

const rows = ref<any[]>([])
const last = ref<any>(null)
watch(data, function (v) {
  if (!v) return
  last.value = v
  rows.value = v.list.map(function (r: any) { return Object.assign({}, r) })
})
const view = computed(function () { return data.value || last.value })
const showSkeleton = computed(function () { return loading.value && !view.value })
const categories = computed(function () { return (view.value && view.value.categories) || [] })
const stages = computed(function () { return (view.value && view.value.stages) || [] })
const teachers = computed(function () { return (view.value && view.value.teachers) || [] })
const categoryOptions = computed(function () { return (view.value && view.value.categoryOptions) || [] })

const tab = ref('all')
const category = ref('')
const stage = ref('')
const createdRange = ref('')
const keyword = ref('')
const page = ref(1)
const pageSize = 5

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

function todo(label: string) {
  ui.toast('「' + label + '」正在准备中，请先体验其他功能。', 'warn')
}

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

// 行操作：下架 / 上架（危险操作二次确认，文案含对象名）、审核通过
const busyId = ref('')
async function changeStatus(row: any, next: 'on' | 'off') {
  const off = next === 'off'
  const ok = await ui.confirm(
    off
      ? '确定下架「' + row.title + '」？已购学员将无法继续学习。'
      : '确定重新上架「' + row.title + '」？上架后全校学生可见并可报名。',
    off ? '下架课程' : '上架课程'
  )
  if (!ok) return
  busyId.value = row.id
  try {
    await apiPost('/v1/admin/courses/status', { id: row.id, status: next })
    row.status = next
    ui.toast(off ? '已下架「' + row.title + '」' : '已上架「' + row.title + '」')
  } catch (e: any) {
    ui.toast(e.userMessage || '这次操作没能完成，请稍后再试一次。', 'bad')
  } finally {
    busyId.value = ''
  }
}

async function approve(row: any) {
  busyId.value = row.id
  try {
    await apiPost('/v1/admin/courses/review', { id: row.id, decision: 'approve' })
    row.status = 'on'
    ui.toast('「' + row.title + '」审核通过，课程已上架')
  } catch (e: any) {
    ui.toast(e.userMessage || '这次操作没能完成，请稍后再试一次。', 'bad')
  } finally {
    busyId.value = ''
  }
}

// 新建课程
const COVER_MAP: Record<string, string> = {
  '数学': 'math', '语文': 'chinese', '英语': 'english', '科学': 'science',
  '历史': 'history', '编程': 'coding', '艺术': 'art', '地理': 'geo'
}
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
  if (!validateAdd()) return
  addSubmitting.value = true
  try {
    await apiPost('/v1/admin/courses/create', {
      name: addForm.name.trim(),
      category: addForm.category,
      teacher: addForm.teacher,
      desc: addForm.desc.trim()
    })
    const parts = addForm.category.split(' · ')
    const cat = parts[0] || '数学'
    const stg = parts[1] || '初中'
    const code = 'CS2026' + String(rows.value.length + 101).slice(-3)
    rows.value.unshift({
      id: 'c-' + Date.now(),
      code: code,
      title: addForm.name.trim(),
      cover: COVER_MAP[cat] || 'default',
      category: cat,
      stage: stg,
      teacher: addForm.teacher,
      learners: '0人',
      status: 'review',
      createdRange: '7d'
    })
    tab.value = 'all'
    page.value = 1
    addOpen.value = false
    ui.toast('课程草稿已创建，完善后提交审核')
  } catch (e: any) {
    ui.toast(e.userMessage || '这次操作没能完成，请稍后再试一次。', 'bad')
  } finally {
    addSubmitting.value = false
  }
}

// 课程预览：只读弹窗，只展示当前课程行已有字段（学生端课程详情为固定演示数据、不按课程 id 取数，故不跳转）
const preview = ref<any>(null)
const previewClose = ref<HTMLButtonElement | null>(null)
let previewTrigger: HTMLElement | null = null
function openPreview(row: any, ev?: Event) {
  const target = ev && ev.currentTarget instanceof HTMLElement ? ev.currentTarget : document.activeElement
  previewTrigger = target instanceof HTMLElement ? target : null
  preview.value = row
  nextTick(function () { if (previewClose.value) previewClose.value.focus() })
}
function closePreview() {
  const back = previewTrigger
  previewTrigger = null
  preview.value = null
  nextTick(function () { if (back && back.isConnected) back.focus() })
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
    <PageHeader title="课程管理" subtitle="统筹全校课程上架、分类目录与质量巡检">
      <template #actions>
        <span class="tag tag-outline">示例数据</span>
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

      <section v-else class="card" style="margin-top: 16px">
        <Tabs v-model="tab" :tabs="tabOptions" card />

        <!-- 筛选 -->
        <div class="card-body card-body-tight">
          <div class="row row-wrap" style="gap: 8px">
            <select v-model="category" class="select" style="width: auto; min-width: 120px" aria-label="学科">
              <option value="">学科</option>
              <option v-for="c in categories" :key="c" :value="c">{{ c }}</option>
            </select>
            <select v-model="stage" class="select" style="width: auto; min-width: 120px" aria-label="学段">
              <option value="">年级</option>
              <option v-for="s in stages" :key="s" :value="s">{{ s }}</option>
            </select>
            <select v-model="createdRange" class="select" style="width: auto; min-width: 144px" aria-label="创建时间">
              <option value="">创建时间</option>
              <option value="7d">最近 7 天</option>
              <option value="30d">最近 30 天</option>
              <option value="older">更早</option>
            </select>
            <input
              v-model="keyword"
              class="input"
              type="search"
              style="width: auto; min-width: 216px"
              placeholder="搜索课程名称、编号或教师…"
              aria-label="搜索课程"
            />
          </div>
        </div>

        <!-- 表格 -->
        <div class="table-wrap">
          <table class="table">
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
                    <button
                      v-if="row.status === 'review'"
                      type="button"
                      :disabled="busyId === row.id"
                      @click="approve(row)"
                    >审核</button>
                    <button
                      v-if="row.status === 'on'"
                      type="button"
                      class="danger"
                      :disabled="busyId === row.id"
                      @click="changeStatus(row, 'off')"
                    >下架</button>
                    <button
                      v-if="row.status === 'off'"
                      type="button"
                      :disabled="busyId === row.id"
                      @click="changeStatus(row, 'on')"
                    >上架</button>
                    <button type="button" @click="todo('编辑课程')">编辑</button>
                    <button type="button" @click="openPreview(row, $event)">预览</button>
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
            placeholder="如：初中数学·函数进阶"
            @input="clearAddError('name')"
          />
          <p v-if="addErrors.name" class="field-error">{{ addErrors.name }}</p>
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
            @change="clearAddError('category')"
          >
            <option v-for="c in categoryOptions" :key="c" :value="c">{{ c }}</option>
          </select>
          <p v-if="addErrors.category" class="field-error">{{ addErrors.category }}</p>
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
            @change="clearAddError('teacher')"
          >
            <option v-for="t in teachers" :key="t" :value="t">{{ t }}</option>
          </select>
          <p v-if="addErrors.teacher" class="field-error">{{ addErrors.teacher }}</p>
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

    <!-- 课程预览：只读弹窗，展示当前课程档案已有字段 -->
    <Modal :open="!!preview" title="课程预览" @close="closePreview">
      <template v-if="preview">
        <CoverArt :subject="preview.cover" ratio="16x9" :label="preview.category + ' · ' + preview.stage" />
        <div class="row row-wrap" style="gap: 8px; margin-top: 16px; align-items: center">
          <span class="tag" :class="statusTone(preview.status)">{{ statusLabel(preview.status) }}</span>
          <span class="tag">{{ preview.category }} · {{ preview.stage }}</span>
          <span class="tag tag-outline" style="margin-left: auto">示例数据</span>
        </div>
        <h4 style="font-size: 20px; font-weight: 600; margin: 8px 0 0">{{ preview.title }}</h4>
        <div class="hint num" style="margin-top: 8px">课程编号 · {{ preview.code }}</div>
        <dl class="grid grid-2 detail-list">
          <div>
            <dt class="hint">当前状态</dt>
            <dd>{{ statusLabel(preview.status) }}</dd>
          </div>
          <div>
            <dt class="hint">分类</dt>
            <dd>{{ preview.category }}</dd>
          </div>
          <div>
            <dt class="hint">学段</dt>
            <dd>{{ preview.stage }}</dd>
          </div>
          <div>
            <dt class="hint">主讲教师</dt>
            <dd>{{ preview.teacher }}</dd>
          </div>
          <div>
            <dt class="hint">学习人数</dt>
            <dd class="num">{{ preview.learners }}</dd>
          </div>
          <div>
            <dt class="hint">创建时间</dt>
            <dd>{{ createdText(preview.createdRange) }}</dd>
          </div>
        </dl>
        <p class="hint" style="margin-top: 16px">仅展示当前课程档案已有信息；上下架与审核状态以课程列表为准。</p>
      </template>
      <template #foot>
        <button ref="previewClose" class="btn" type="button" @click="closePreview">关闭</button>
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
