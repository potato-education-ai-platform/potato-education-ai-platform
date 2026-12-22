<script setup lang="ts">
import { computed, nextTick, reactive, ref, watch } from 'vue'
import { useAsync } from '@/composables/useAsync'
import { useUi } from '@/stores/ui'
import { apiPost, newIdempotencyKey } from '@/api/client'
import { readLocal, writeLocal } from '@/utils/localStore'
import { useTeacherAi } from './useTeacherAi'
import AiResultModal from './components/AiResultModal.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import Tabs from '@/components/common/Tabs.vue'
import Segmented from '@/components/common/Segmented.vue'
import Modal from '@/components/common/Modal.vue'
import AlertBar from '@/components/common/AlertBar.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import FilterEmpty from '@/components/common/FilterEmpty.vue'
import Icon from '@/components/common/Icon.vue'
import CoverArt from '@/components/art/CoverArt.vue'

const ui = useUi()
const { data, loading, error, reload } = useAsync<any>('/v1/bff/teacher/lessons')
const { aiState, aiBusy, statusTitle, statusUnavailable, runAi, closeAi } = useTeacherAi()

// 空态 / AI 降级：同一骨架只换数据分支
const isEmpty = computed(function () { return ui.state === 'empty' })
const isDegraded = computed(function () { return ui.state === 'degraded' })

// 示例数据：协作成员头像（接口未返回成员列表，按线稿取两位协作教师）
const COLLAB_AVATARS = ['王', '李']
const ALL_GRADE = '全部年级科目'

// 本地可写副本：新建教案直接更新它（接口每次返回同一份演示对象，不能就地改）
const tabs = ref<any[]>([])
const lessons = ref<any[]>([])
const mine = ref<any[]>([])
const school = ref<any[]>([])
const draft = ref<any[]>([])
const gradeOptions = ref<string[]>([])
const sortOptions = ref<any[]>([])
const courseOptions = ref<string[]>([])
const chapterOptions = ref<string[]>([])

// 工具条：年级科目 + 关键词（computed 过滤）+ 排序
const tab = ref('all')
const grade = ref(ALL_GRADE)
const keyword = ref('')
const sort = ref('updated')
const page = ref(1)
const pageSize = 2
watch(data, function (v) {
  if (!v) return
  tabs.value = (v.tabs || []).map(function (t: any) { return Object.assign({}, t) })
  lessons.value = (v.lessons || []).map(function (l: any) { return Object.assign({}, l) })
  mine.value = (v.mine || []).map(function (r: any) { return Object.assign({}, r) })
  school.value = (v.school || []).map(function (r: any) { return Object.assign({}, r) })
  draft.value = (v.draft || []).map(function (r: any) { return Object.assign({}, r) })
  gradeOptions.value = v.gradeOptions || []
  sortOptions.value = v.sortOptions || []
  courseOptions.value = v.courseOptions || []
  chapterOptions.value = v.chapterOptions || []
  grade.value = gradeOptions.value.indexOf(ALL_GRADE) >= 0 ? ALL_GRADE : (gradeOptions.value[0] || '')
  loadPreps()
})

/* ---------- 备课与预览：本机持久化 teacher.lessonPrep.<id> ---------- */
interface LessonLike {
  id: string
  title: string
  subject: string
  coverLabel: string
  kind: string
  status: { text: string; tone?: string }
  collab?: boolean
  shared?: number
  chapters?: string
  duration?: string
  updated: string
  created: string
  grade: string
  subjectName: string
  previewLabel: string
}
interface LessonPrep { objectives: string; keyPoints: string; process: string; updatedAt: string }

const preps = ref<Record<string, LessonPrep>>({})
const previewLesson = ref<LessonLike | null>(null)
const prepOpen = ref(false)
const prepTarget = ref<LessonLike | null>(null)
const prepForm = reactive({ objectives: '', keyPoints: '', process: '' })
const prepErrors = ref<Record<string, string>>({})
const prepSaving = ref(false)

function prepKey(id: string): string { return 'teacher.lessonPrep.' + id }

function defaultPrep(l: LessonLike): LessonPrep {
  const scope = l.chapters ? '章节进度：' + l.chapters : (l.duration ? '时长：' + l.duration : '按课时推进')
  return {
    objectives: '理解「' + l.title + '」的核心知识，能运用所学解决基础与变式问题。',
    keyPoints: '重点：' + l.title + ' 的核心概念与常用方法；难点：知识迁移与综合应用。',
    process: '课堂导入 → 新知探究 → 例题精讲 → 分层练习 → 课堂小结（' + scope + '）',
    updatedAt: ''
  }
}

function loadPreps() {
  const map: Record<string, LessonPrep> = {}
  lessons.value.forEach(function (l: any) {
    const saved = readLocal<LessonPrep | null>(prepKey(l.id), null)
    if (saved && typeof saved.objectives === 'string' && typeof saved.keyPoints === 'string' && typeof saved.process === 'string') {
      map[l.id] = saved
    }
  })
  preps.value = map
}

function prepOf(l: LessonLike): LessonPrep {
  return preps.value[l.id] || defaultPrep(l)
}

function formatPrepTime(iso: string): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (isNaN(d.getTime())) return ''
  const p = function (n: number) { return (n < 10 ? '0' : '') + n }
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes())
}

function openPreview(l: LessonLike) {
  previewLesson.value = l
}

function openPrep(l: LessonLike) {
  const base = prepOf(l)
  prepForm.objectives = base.objectives
  prepForm.keyPoints = base.keyPoints
  prepForm.process = base.process
  prepErrors.value = {}
  prepTarget.value = l
  previewLesson.value = null
  prepOpen.value = true
}

function clearPrepError(key: string) {
  if (!prepErrors.value[key]) return
  const next: Record<string, string> = {}
  Object.keys(prepErrors.value).forEach(function (k) { if (k !== key) next[k] = prepErrors.value[k] })
  prepErrors.value = next
}

function validatePrep(): boolean {
  const e: Record<string, string> = {}
  if (!prepForm.objectives.trim()) e.objectives = '请填写教学目标'
  if (!prepForm.keyPoints.trim()) e.keyPoints = '请填写教学重难点'
  if (!prepForm.process.trim()) e.process = '请填写教学流程'
  prepErrors.value = e
  const order = [
    { key: 'objectives', id: 'tn-prep-objectives' },
    { key: 'keyPoints', id: 'tn-prep-keypoints' },
    { key: 'process', id: 'tn-prep-process' }
  ]
  const first = order.find(function (o) { return !!e[o.key] })
  if (first) {
    const target = first
    nextTick(function () {
      const el = document.getElementById(target.id)
      if (el) el.focus()
    })
    return false
  }
  return true
}

function submitPrep() {
  if (prepSaving.value) return
  const target = prepTarget.value
  if (!target) return
  if (!validatePrep()) return
  prepSaving.value = true
  try {
    const value: LessonPrep = {
      objectives: prepForm.objectives.trim(),
      keyPoints: prepForm.keyPoints.trim(),
      process: prepForm.process.trim(),
      updatedAt: new Date().toISOString()
    }
    const next: Record<string, LessonPrep> = {}
    Object.keys(preps.value).forEach(function (k) { next[k] = preps.value[k] })
    next[target.id] = value
    if (!writeLocal(prepKey(target.id), value)) {
      ui.toast('本机存储不可用，请检查浏览器存储权限后再保存。', 'bad')
      return
    }
    preps.value = next
    prepOpen.value = false
    ui.toast('备课内容已保存')
  } finally {
    prepSaving.value = false
  }
}

function lessonForRow(r: any): LessonLike {
  const found = lessons.value.find(function (l: any) { return l.title === r.title || l.id === r.id })
  if (found) return found as LessonLike
  const isChinese = String(r.title || '').indexOf('语文') >= 0 || String(r.title || '').indexOf('古诗') >= 0
  return {
    id: r.id,
    title: r.title,
    subject: isChinese ? 'chinese' : 'math',
    coverLabel: '教案封面',
    kind: 'course',
    status: r.tag || { text: '' },
    collab: false,
    chapters: '',
    duration: '',
    updated: r.sub || '',
    created: '',
    grade: '七年级',
    subjectName: isChinese ? '语文' : '数学',
    previewLabel: '预览课件'
  }
}

const showSkeleton = computed(function () { return loading.value && !data.value })

const filtered = computed(function () {
  if (isEmpty.value) return []
  const kw = keyword.value.trim().toLowerCase()
  const list = lessons.value.filter(function (l: any) {
    if (grade.value && grade.value !== ALL_GRADE && (l.grade + l.subjectName) !== grade.value) return false
    if (kw && String(l.title || '').toLowerCase().indexOf(kw) < 0) return false
    return true
  })
  const key = sort.value === 'created' ? 'created' : 'updated'
  return list.slice().sort(function (a: any, b: any) {
    return String(b[key]).localeCompare(String(a[key]))
  })
})

const pageCount = computed(function () { return Math.max(1, Math.ceil(filtered.value.length / pageSize)) })
const pageItems = computed(function () {
  const start = (page.value - 1) * pageSize
  return filtered.value.slice(start, start + pageSize)
})

watch([grade, keyword, sort], function () { page.value = 1 })
watch(pageCount, function (n) { if (page.value > n) page.value = n })

// 分页：上一页 / 页码 / 下一页 / 跳至某页，首末页禁用
const jump = ref('1')
watch(page, function (v) { jump.value = String(v) })
function go(p: number) {
  const v = Math.min(pageCount.value, Math.max(1, Math.floor(p) || 1))
  page.value = v
  jump.value = String(v)
}
function onJump() { go(Number(jump.value)) }

// 其余 3 个 Tab 的列表
const LIST_META: Record<string, { label: string; title: string; desc: string; action: string }> = {
  mine: { label: '打开教案', title: '备课本还是空的', desc: '新建一份教案后，会出现在这里。', action: '新建教案' },
  school: { label: '查看校本资源', title: '校本资源库暂无内容', desc: '可以先回到全部课程，看看现有的课件与教案。', action: '回到全部课程' },
  draft: { label: '继续编辑草稿', title: '草稿箱是空的', desc: '没有未完成的教案，新建一份试试吧。', action: '新建教案' }
}
const currentList = computed(function () {
  if (isEmpty.value) return []
  if (tab.value === 'mine') return mine.value
  if (tab.value === 'school') return school.value
  if (tab.value === 'draft') return draft.value
  return []
})
const currentMeta = computed(function () { return LIST_META[tab.value] || LIST_META.mine })

// AI 一键生成课件：统一走 ai-services 的 aiChat；未配置 / 停用 / 降级都在弹窗内说明，不伪造成功
async function aiGenerate() {
  await runAi({
    title: 'AI 一键生成课件',
    prompt: '请根据七年级数学教学进度，为「一次函数图像与性质」生成一份课件大纲，包含情境导入、探究新知、例题精讲、分层练习与课堂小结，并给出板书要点。',
    degradedText: 'AI 一键生成课件已暂停；新建教案、进入备课与预览课件等非智能路径仍可正常使用。',
    loadingText: 'AI 正在根据教学进度生成课件…',
    pageDegraded: isDegraded.value
  })
}

// 新建教案
const createOpen = ref(false)
const createForm = reactive({ course: '', chapter: '', name: '' })
const createErrors = ref<Record<string, string>>({})
const createSubmitting = ref(false)

function openCreate() {
  createForm.course = courseOptions.value[0] || ''
  createForm.chapter = chapterOptions.value[0] || ''
  createForm.name = ''
  createErrors.value = {}
  createOpen.value = true
}

function clearCreateError(key: string) {
  if (!createErrors.value[key]) return
  const next: Record<string, string> = {}
  Object.keys(createErrors.value).forEach(function (k) {
    if (k !== key) next[k] = createErrors.value[k]
  })
  createErrors.value = next
}

// 提交前校验全部；未通过时定位到第一个错误项
function validateCreate(): boolean {
  const e: Record<string, string> = {}
  if (!createForm.course) e.course = '请选择课程'
  if (!createForm.chapter) e.chapter = '请选择章节'
  if (!createForm.name.trim()) e.name = '请输入教案名称'
  createErrors.value = e
  const order = [
    { key: 'course', id: 'tn-lesson-course' },
    { key: 'chapter', id: 'tn-lesson-chapter' },
    { key: 'name', id: 'tn-lesson-name' }
  ]
  const first = order.find(function (o) { return !!e[o.key] })
  if (first) {
    const target = first
    nextTick(function () {
      const el = document.getElementById(target.id)
      if (el) el.focus()
    })
    return false
  }
  return true
}

async function submitCreate() {
  if (createSubmitting.value) return
  if (!validateCreate()) return
  createSubmitting.value = true
  try {
    const name = createForm.name.trim()
    const res = await apiPost<any>('/v1/bff/teacher/lessons/create', {
      course: createForm.course,
      chapter: createForm.chapter,
      name: name
    }, newIdempotencyKey('lesson'))
    const created = res.data || {}
    if (created.lesson) lessons.value.unshift(Object.assign({}, created.lesson))
    if (created.mine) mine.value.unshift(Object.assign({}, created.mine))
    const mineTab = tabs.value.find(function (t: any) { return t.key === 'mine' })
    if (mineTab) mineTab.count = mine.value.length
    page.value = 1
    createOpen.value = false
    ui.toast('教案已创建，可开始备课')
  } catch (e: any) {
    ui.toast(e.userMessage || '这次操作没能完成，请稍后再试一次。', 'bad')
  } finally {
    createSubmitting.value = false
  }
}

defineOptions({ name: 'teacher-lessons-LessonsView' })
</script>

<template>
  <div>
    <PageHeader title="课程与备课" subtitle="一站式管理课程大纲、PPT 课件与 AI 智能备课" hero hero-theme="campus">
      <template #actions>
        <button class="btn btn-primary" type="button" @click="openCreate">
          <Icon name="plus" :size="16" />新建教案
        </button>
        <button class="btn" type="button" :disabled="aiBusy" :aria-busy="aiBusy ? 'true' : 'false'" @click="aiGenerate">
          <Icon name="sparkles" :size="16" />{{ aiBusy ? 'AI 生成中…' : 'AI 一键生成课件' }}
        </button>
      </template>
    </PageHeader>

    <!-- 加载：骨架尺寸与真实内容一致 -->
    <template v-if="showSkeleton">
      <div class="skeleton" style="height: 44px; width: 360px" />
      <div class="row row-between row-wrap" style="margin-top: 16px; gap: 8px">
        <div class="skeleton" style="height: 40px; width: 240px" />
        <div class="skeleton" style="height: 32px; width: 220px" />
      </div>
      <div class="grid grid-2" style="margin-top: 16px">
        <div v-for="i in 2" :key="i" class="card">
          <div class="card-body">
            <div class="row row-start" style="gap: 16px">
              <div class="skeleton" style="width: 200px; height: 150px; flex-shrink: 0" />
              <div class="grow">
                <div class="skeleton" style="height: 16px; width: 70%" />
                <div class="skeleton" style="height: 12px; width: 50%; margin-top: 16px" />
                <div class="skeleton" style="height: 12px; width: 60%; margin-top: 8px" />
                <div class="skeleton" style="height: 32px; width: 160px; margin-top: 16px; margin-left: auto" />
              </div>
            </div>
          </div>
        </div>
      </div>
      <div class="skeleton" style="height: 32px; margin-top: 16px" />
    </template>

    <!-- 错误：发生了什么 + 可以怎么做 -->
    <AlertBar v-else-if="error" tone="bad" title="课程与备课没能加载出来">
      {{ error }}
      <template #ops>
        <button class="btn btn-sm" type="button" @click="reload">重新加载</button>
      </template>
    </AlertBar>

    <template v-else-if="data">
      <!-- AI 未配置 / 已停用：页内提示条，不报错、不伪造生成结果 -->
      <AlertBar v-if="statusUnavailable" tone="info" :title="statusTitle" style="margin-bottom: 16px">
        AI 一键生成课件当前不可用，新建教案、进入备课与预览课件等仍可正常使用。
      </AlertBar>
      <!-- AI 降级：明示能力不可用，保留非智能路径 -->
      <AlertBar v-if="isDegraded" tone="warn" title="智能讲解暂不可用" style="margin-bottom: 16px">
        AI 一键生成课件已暂停；新建教案、进入备课与预览课件等非智能路径仍可正常使用。
      </AlertBar>

      <Tabs v-model="tab" :tabs="tabs" />

      <!-- 全部课程 -->
      <section v-if="tab === 'all'" style="margin-top: 16px">
        <div class="row row-between row-wrap" style="gap: 8px">
          <div class="row row-wrap" style="gap: 8px">
            <select v-model="grade" class="select" style="width: auto; min-width: 144px" aria-label="年级科目">
              <option v-for="g in gradeOptions" :key="g" :value="g">{{ g }}</option>
            </select>
            <input
              v-model="keyword"
              class="input"
              style="width: auto; min-width: 200px"
              placeholder="搜索课件…"
              aria-label="搜索课件"
            />
          </div>
          <Segmented v-model="sort" :options="sortOptions" />
        </div>

        <div v-if="isEmpty" class="card" style="margin-top: 16px">
          <EmptyState title="还没有课程与教案" desc="可以先新建一份教案，再邀请同组老师一起协作。">
            <template #action>
              <button class="btn btn-primary btn-sm" type="button" @click="openCreate">新建教案</button>
            </template>
          </EmptyState>
        </div>

        <div v-else-if="!filtered.length" class="card" style="margin-top: 16px">
          <FilterEmpty text="没有符合筛选条件的课程，换个年级科目或关键词试试。" />
        </div>

        <template v-else>
          <div class="grid grid-2" style="margin-top: 16px">
            <article v-for="l in pageItems" :key="l.id" class="card">
              <div class="card-body">
                <div class="row row-start lesson-row">
                  <div class="lesson-cover">
                    <CoverArt :subject="l.subject" :label="l.coverLabel" ratio="4x3" />
                    <span class="tag lesson-status" :class="l.status.tone ? 'tag-' + l.status.tone : ''">{{ l.status.text }}</span>
                    <span v-if="l.kind === 'video'" class="lesson-play"><Icon name="play" :size="20" /></span>
                    <span v-if="l.collab" class="avatar-group lesson-collab">
                      <span v-for="a in COLLAB_AVATARS" :key="a" class="avatar avatar-sm">{{ a }}</span>
                      <small class="art-label lesson-shared text-xs">
                        共享<span v-if="l.shared" class="num"> {{ l.shared }}</span><template v-if="l.shared"> 人</template>
                      </small>
                    </span>
                  </div>
                  <div class="grow">
                    <b>{{ l.title }}</b>
                    <div class="hint num" style="margin-top: 8px">
                      {{ l.chapters ? '章节：' + l.chapters : '时长：' + l.duration }}
                    </div>
                    <div class="hint num">最后编辑：{{ l.updated }}</div>
                    <div v-if="preps[l.id]" class="hint prep-saved">已备课 · 更新于 {{ formatPrepTime(preps[l.id].updatedAt) }}：{{ preps[l.id].objectives }}</div>
                    <div class="row row-end row-wrap" style="margin-top: 12px; gap: 8px">
                      <button class="btn btn-sm" type="button" @click="openPreview(l)">
                        {{ l.previewLabel }}
                      </button>
                      <button class="btn btn-primary btn-sm" type="button" @click="openPrep(l)">
                        进入备课
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </article>
          </div>

          <!-- 分页：6 条 / 每页 2 条 = 3 页 -->
          <div class="pager">
            <span class="hint num">共 {{ filtered.length }} 条 · 每页 {{ pageSize }} 条</span>
            <div class="pager-pages">
              <button
                class="pg"
                type="button"
                :class="{ 'is-disabled': page <= 1 }"
                aria-label="上一页"
                @click="go(page - 1)"
              >
                <Icon name="chev-l" :size="14" />
              </button>
              <button
                v-for="n in pageCount"
                :key="n"
                class="pg num"
                type="button"
                :class="{ 'is-active': n === page }"
                :aria-label="'第 ' + n + ' 页'"
                @click="go(n)"
              >{{ n }}</button>
              <button
                class="pg"
                type="button"
                :class="{ 'is-disabled': page >= pageCount }"
                aria-label="下一页"
                @click="go(page + 1)"
              >
                <Icon name="chev-r" :size="14" />
              </button>
            </div>
            <label class="pager-jump hint">
              跳至
              <input
                v-model="jump"
                class="num"
                inputmode="numeric"
                aria-label="跳至指定页"
                @keydown.enter.prevent="onJump"
                @blur="onJump"
              />
              页
            </label>
          </div>
        </template>
      </section>

      <!-- 我的备课本 / 校本资源库 / 草稿箱 -->
      <section v-else class="card" style="margin-top: 16px">
        <div v-if="currentList.length" class="card-body card-body-flush">
          <div
            v-for="r in currentList"
            :key="r.id"
            class="list-item prep-row"
          >
            <div class="li-main">
              <div class="li-title">{{ r.title }}</div>
              <div class="li-sub num">{{ r.sub }}</div>
              <div v-if="preps[r.id]" class="li-sub prep-saved">已备课 · 更新于 {{ formatPrepTime(preps[r.id].updatedAt) }}</div>
            </div>
            <span class="tag" :class="r.tag.tone ? 'tag-' + r.tag.tone : ''">{{ r.tag.text }}</span>
            <span class="row row-wrap prep-row-ops" style="gap: 8px">
              <button class="btn btn-sm" type="button" @click="openPreview(lessonForRow(r))">预览</button>
              <button class="btn btn-primary btn-sm" type="button" @click="openPrep(lessonForRow(r))">{{ tab === 'draft' ? '继续备课' : '进入备课' }}</button>
            </span>
          </div>
        </div>
        <div v-else class="card-body">
          <EmptyState :title="currentMeta.title" :desc="currentMeta.desc">
            <template #action>
              <button
                v-if="tab === 'school'"
                class="btn btn-sm"
                type="button"
                @click="tab = 'all'"
              >{{ currentMeta.action }}</button>
              <button
                v-else
                class="btn btn-primary btn-sm"
                type="button"
                @click="openCreate"
              >{{ currentMeta.action }}</button>
            </template>
          </EmptyState>
        </div>
      </section>
    </template>

    <!-- 新建教案 -->
    <Modal :open="createOpen" title="新建教案" @close="createOpen = false">
      <div class="field">
        <label for="tn-lesson-course">课程</label>
        <div class="field-stack">
          <select
            id="tn-lesson-course"
            v-model="createForm.course"
            class="select"
            :class="{ 'is-error': createErrors.course }"
            :aria-invalid="createErrors.course ? 'true' : undefined"
            :aria-describedby="createErrors.course ? 'tn-lesson-course-err' : undefined"
            @change="clearCreateError('course')"
          >
            <option v-for="c in courseOptions" :key="c" :value="c">{{ c }}</option>
          </select>
          <p v-if="createErrors.course" id="tn-lesson-course-err" class="field-error" role="alert">{{ createErrors.course }}</p>
        </div>
      </div>
      <div class="field">
        <label for="tn-lesson-chapter">章节</label>
        <div class="field-stack">
          <select
            id="tn-lesson-chapter"
            v-model="createForm.chapter"
            class="select"
            :class="{ 'is-error': createErrors.chapter }"
            :aria-invalid="createErrors.chapter ? 'true' : undefined"
            :aria-describedby="createErrors.chapter ? 'tn-lesson-chapter-err' : undefined"
            @change="clearCreateError('chapter')"
          >
            <option v-for="c in chapterOptions" :key="c" :value="c">{{ c }}</option>
          </select>
          <p v-if="createErrors.chapter" id="tn-lesson-chapter-err" class="field-error" role="alert">{{ createErrors.chapter }}</p>
        </div>
      </div>
      <div class="field">
        <label for="tn-lesson-name">教案名称</label>
        <div class="field-stack">
          <input
            id="tn-lesson-name"
            v-model="createForm.name"
            class="input"
            :class="{ 'is-error': createErrors.name }"
            :aria-invalid="createErrors.name ? 'true' : undefined"
            :aria-describedby="createErrors.name ? 'tn-lesson-name-err' : undefined"
            placeholder="如：一次函数的应用教案"
            @input="clearCreateError('name')"
          />
          <p v-if="createErrors.name" id="tn-lesson-name-err" class="field-error" role="alert">{{ createErrors.name }}</p>
        </div>
      </div>
      <p class="hint">创建后会加入「我的备课本」，并立即显示在课程列表，可随时进入备课。</p>
      <template #foot>
        <button class="btn" type="button" @click="createOpen = false">取消</button>
        <button class="btn btn-primary" type="button" :disabled="createSubmitting" @click="submitCreate">
          {{ createSubmitting ? '正在创建…' : '创建教案' }}
        </button>
      </template>
    </Modal>

    <AiResultModal
      :open="aiState.open"
      :title="aiState.title"
      :mode="aiState.mode"
      :reply="aiState.reply"
      :simulated="aiState.simulated"
      :message="aiState.message"
      :degraded-text="aiState.degradedText"
      :loading-text="aiState.loadingText"
      @close="closeAi"
    />

    <!-- 预览：展示该教案 / 课件的目标、重难点与教学流程 -->
    <Modal :open="!!previewLesson" :title="previewLesson ? previewLesson.title : '预览'" size="lg" @close="previewLesson = null">
      <template v-if="previewLesson">
        <div class="row row-wrap" style="gap: 8px; align-items: center">
          <span class="tag" :class="previewLesson.status.tone ? 'tag-' + previewLesson.status.tone : ''">{{ previewLesson.status.text }}</span>
          <span class="tag tag-outline">{{ previewLesson.grade }}{{ previewLesson.subjectName }}</span>
          <span class="hint num">{{ previewLesson.chapters ? '章节：' + previewLesson.chapters : '时长：' + (previewLesson.duration || '—') }}</span>
          <span class="hint num">最后编辑：{{ previewLesson.updated }}</span>
        </div>
        <section class="prep-section">
          <h4>教学目标</h4>
          <p>{{ prepOf(previewLesson).objectives }}</p>
        </section>
        <section class="prep-section">
          <h4>教学重难点</h4>
          <p>{{ prepOf(previewLesson).keyPoints }}</p>
        </section>
        <section class="prep-section">
          <h4>教学流程</h4>
          <p class="prep-process">{{ prepOf(previewLesson).process }}</p>
        </section>
        <p v-if="preps[previewLesson.id]" class="hint">备课内容已保存在本机 · 更新于 {{ formatPrepTime(preps[previewLesson.id].updatedAt) }}</p>
        <p v-else class="hint">当前展示的是根据课程信息生成的默认备课提纲，点击「进入备课」可编辑并保存。</p>
      </template>
      <template #foot>
        <button class="btn" type="button" @click="previewLesson = null">关闭</button>
        <button class="btn btn-primary" type="button" @click="previewLesson && openPrep(previewLesson)">进入备课</button>
      </template>
    </Modal>

    <!-- 备课编辑：教学目标 / 重难点 / 教学流程 -->
    <Modal :open="prepOpen" :title="prepTarget ? '备课 · ' + prepTarget.title : '备课'" size="lg" @close="prepOpen = false">
      <div class="field">
        <label for="tn-prep-objectives">教学目标</label>
        <div class="field-stack">
          <textarea
            id="tn-prep-objectives"
            v-model="prepForm.objectives"
            class="input"
            :class="{ 'is-error': prepErrors.objectives }"
            :aria-invalid="prepErrors.objectives ? 'true' : undefined"
            :aria-describedby="prepErrors.objectives ? 'tn-prep-objectives-err' : undefined"
            placeholder="如：理解一次函数的图像与性质，能根据图像解决简单问题"
            @input="clearPrepError('objectives')"
          />
          <p v-if="prepErrors.objectives" id="tn-prep-objectives-err" class="field-error" role="alert">{{ prepErrors.objectives }}</p>
        </div>
      </div>
      <div class="field">
        <label for="tn-prep-keypoints">教学重难点</label>
        <div class="field-stack">
          <textarea
            id="tn-prep-keypoints"
            v-model="prepForm.keyPoints"
            class="input"
            :class="{ 'is-error': prepErrors.keyPoints }"
            :aria-invalid="prepErrors.keyPoints ? 'true' : undefined"
            :aria-describedby="prepErrors.keyPoints ? 'tn-prep-keypoints-err' : undefined"
            placeholder="如：重点是一次函数图像性质；难点是数形结合"
            @input="clearPrepError('keyPoints')"
          />
          <p v-if="prepErrors.keyPoints" id="tn-prep-keypoints-err" class="field-error" role="alert">{{ prepErrors.keyPoints }}</p>
        </div>
      </div>
      <div class="field">
        <label for="tn-prep-process">教学流程</label>
        <div class="field-stack">
          <textarea
            id="tn-prep-process"
            v-model="prepForm.process"
            class="input"
            :class="{ 'is-error': prepErrors.process }"
            :aria-invalid="prepErrors.process ? 'true' : undefined"
            :aria-describedby="prepErrors.process ? 'tn-prep-process-err' : undefined"
            placeholder="如：情境导入 → 新知探究 → 例题精讲 → 分层练习 → 课堂小结"
            @input="clearPrepError('process')"
          />
          <p v-if="prepErrors.process" id="tn-prep-process-err" class="field-error" role="alert">{{ prepErrors.process }}</p>
        </div>
      </div>
      <p class="hint">保存后会写入本机存储，刷新页面后仍可在预览与列表中查看。</p>
      <template #foot>
        <button class="btn" type="button" :disabled="prepSaving" @click="prepOpen = false">取消</button>
        <button class="btn btn-primary" type="button" :disabled="prepSaving" :aria-busy="prepSaving" @click="submitPrep">
          {{ prepSaving ? '保存中…' : '保存备课' }}
        </button>
      </template>
    </Modal>
  </div>
</template>

<style scoped>
/* 备课卡：封面 200×150，状态标 / 协作头像组叠在封面上 */
.lesson-row { gap: 16px; }
.lesson-cover { position: relative; width: 200px; flex-shrink: 0; }
.lesson-status { position: absolute; left: 8px; top: 8px; }
.lesson-play {
  position: absolute; left: 50%; top: 50%; width: 44px; height: 44px;
  margin: -22px 0 0 -22px; border-radius: 50%;
  display: grid; place-items: center;
  background: var(--color-surface); color: var(--color-primary);
  box-shadow: var(--shadow-1);
}
.lesson-collab { position: absolute; right: 8px; bottom: 8px; }
/* 「共享 N 人」复用全局 .art-label 的底色与字色，这里只改位置与间距 */
.lesson-shared { position: static; margin-left: 6px; padding: 2px 6px; }
.prep-saved { color: var(--color-ink-2); overflow: hidden; text-overflow: ellipsis; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
.prep-section { margin-top: 16px; }
.prep-section h4 { margin: 0 0 6px; font-size: 13px; font-weight: 600; color: var(--color-muted); }
.prep-section p { margin: 0; font-size: 14px; line-height: 1.7; color: var(--color-ink); white-space: pre-wrap; overflow-wrap: anywhere; }
.prep-process { padding: 10px 12px; border-radius: 8px; background: var(--color-surface-2); border: 1px solid var(--color-line); }
@media (max-width: 768px) {
  .lesson-row { flex-direction: column; align-items: stretch; }
  .lesson-cover { width: 100%; }
  .prep-row { flex-wrap: wrap; }
  .prep-row .li-main { flex: 1 1 100%; }
  .prep-row-ops { margin-left: auto; }
}
</style>
