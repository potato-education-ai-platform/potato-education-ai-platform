<script setup lang="ts">
import { computed, nextTick, reactive, ref, watch } from 'vue'
import { useAsync } from '@/composables/useAsync'
import { useUi } from '@/stores/ui'
import { apiPost } from '@/api/client'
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
const { data, loading, error, reload } = useAsync<any>('/v1/teacher/lessons')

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
})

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

function todo(label: string) {
  ui.toast('「' + label + '」正在准备中，请先体验其他功能。', 'warn')
}

function aiGenerate() {
  if (isDegraded.value) {
    ui.toast('智能讲解暂不可用', 'warn')
    return
  }
  ui.toast('AI 正在根据教学进度生成课件（演示）')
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

function todayDots(): string {
  const d = new Date()
  const p = function (n: number) { return (n < 10 ? '0' : '') + n }
  return d.getFullYear() + '.' + p(d.getMonth() + 1) + '.' + p(d.getDate())
}

async function submitCreate() {
  if (!validateCreate()) return
  createSubmitting.value = true
  try {
    const name = createForm.name.trim()
    await apiPost('/v1/teacher/lessons/create', {
      course: createForm.course,
      chapter: createForm.chapter,
      name: name
    })
    const today = todayDots()
    const isChinese = createForm.course.indexOf('语文') >= 0
    lessons.value.unshift({
      id: 'l-' + Date.now(),
      title: name,
      subject: isChinese ? 'chinese' : 'math',
      coverLabel: '教案位',
      kind: 'course',
      status: { text: '备课中', tone: 'warn' },
      collab: false,
      chapters: '0 节',
      updated: today,
      created: today,
      grade: createForm.course.slice(0, 3),
      subjectName: isChinese ? '语文' : '数学',
      previewLabel: '预览课件'
    })
    mine.value.unshift({
      id: 'm-' + Date.now(),
      title: name,
      sub: '最近编辑 ' + today,
      tag: { text: '备课中', tone: 'warn' }
    })
    const mineTab = tabs.value.find(function (t: any) { return t.key === 'mine' })
    if (mineTab && typeof mineTab.count === 'number') mineTab.count += 1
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
        <span class="tag tag-outline">演示数据</span>
        <button class="btn btn-primary" type="button" @click="openCreate">
          <Icon name="plus" :size="16" />新建教案
        </button>
        <button class="btn" type="button" @click="aiGenerate">
          <Icon name="sparkles" :size="16" />AI 一键生成课件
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
                    <div class="row row-end row-wrap" style="margin-top: 12px; gap: 8px">
                      <button class="btn btn-sm" type="button" @click="todo(l.previewLabel)">{{ l.previewLabel }}</button>
                      <button class="btn btn-primary btn-sm" type="button" @click="todo('进入备课')">
                        进入备课<Icon name="chev-r" :size="14" />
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
          <a
            v-for="r in currentList"
            :key="r.id"
            class="list-item"
            @click="todo(currentMeta.label)"
          >
            <div class="li-main">
              <div class="li-title">{{ r.title }}</div>
              <div class="li-sub num">{{ r.sub }}</div>
            </div>
            <span class="tag" :class="r.tag.tone ? 'tag-' + r.tag.tone : ''">{{ r.tag.text }}</span>
          </a>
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
            @change="clearCreateError('course')"
          >
            <option v-for="c in courseOptions" :key="c" :value="c">{{ c }}</option>
          </select>
          <p v-if="createErrors.course" class="field-error">{{ createErrors.course }}</p>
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
            @change="clearCreateError('chapter')"
          >
            <option v-for="c in chapterOptions" :key="c" :value="c">{{ c }}</option>
          </select>
          <p v-if="createErrors.chapter" class="field-error">{{ createErrors.chapter }}</p>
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
            placeholder="如：一次函数的应用教案"
            @input="clearCreateError('name')"
          />
          <p v-if="createErrors.name" class="field-error">{{ createErrors.name }}</p>
        </div>
      </div>
      <p class="hint">创建后进入备课编辑器，可使用 AI 一键生成课件。</p>
      <template #foot>
        <button class="btn" type="button" @click="createOpen = false">取消</button>
        <button class="btn btn-primary" type="button" :disabled="createSubmitting" @click="submitCreate">
          {{ createSubmitting ? '正在创建…' : '创建教案' }}
        </button>
      </template>
    </Modal>
  </div>
</template>

<style scoped>
/* 备课卡：封面位 200×150，状态标 / 协作头像组叠在封面上 */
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
@media (max-width: 768px) {
  .lesson-row { flex-direction: column; align-items: stretch; }
  .lesson-cover { width: 100%; }
}
</style>
