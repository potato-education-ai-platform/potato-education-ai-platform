<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAsync } from '@/composables/useAsync'
import { useUi } from '@/stores/ui'
import PageHeader from '@/components/common/PageHeader.vue'
import MetricGroup from '@/components/common/MetricGroup.vue'
import Tabs from '@/components/common/Tabs.vue'
import AlertBar from '@/components/common/AlertBar.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import { downloadCourseware } from '@/utils/exportDocs'
import Icon from '@/components/common/Icon.vue'
import MascotArt from '@/components/art/MascotArt.vue'

// 课程详情按 route.query.id 取数：/v1/student/course-detail?id=c1
// 未知或缺少 id 时接口返回 empty 负载，页面显示空态，不回退到第一门课程的假数据
const route = useRoute()
const router = useRouter()
const ui = useUi()
const courseId = computed<string>(function () {
  const raw = route.query.id
  return typeof raw === 'string' ? raw.trim() : ''
})
const { data, loading, error, reload } = useAsync<any>('/v1/bff/student/course-detail', function () {
  return { id: courseId.value }
})

const tab = ref('intro')
const tabs = [
  { key: 'intro', label: '课程介绍' },
  { key: 'outline', label: '课程目录' },
  { key: 'files', label: '学习资料' },
  { key: 'reviews', label: '学员评价' }
]
const openMap = ref<Record<number, boolean>>({})

function toggle(i: number, open: boolean) {
  openMap.value[i] = !open
}
function isOpen(i: number, def: boolean) {
  return openMap.value[i] === undefined ? def : openMap.value[i]
}
function lessonIcon(state: string) {
  return state === 'done' ? 'check-circle' : state === 'playing' ? 'play-circle' : 'lock'
}
function lessonTone(state: string) {
  return state === 'done' ? 'var(--color-success)' : state === 'playing' ? 'var(--color-primary)' : 'var(--color-faint)'
}
function goLesson(state: string) {
  if (state === 'locked') { ui.toast('这一节还没解锁，先完成前面的内容吧。', 'warn'); return }
  router.push('/student/classroom')
}
const emptyTitle = computed(function () {
  if (data.value && data.value.reason === 'course-not-found') return '没有找到这门课程'
  if (!courseId.value) return '还没有选择课程'
  return '课程详情暂时看不了'
})
const emptyDesc = computed(function () {
  if (data.value && data.value.reason === 'course-not-found') return '课程可能已下架，或链接里的课程编号不正确，请返回课程中心重新选择。'
  if (!courseId.value) return '请从课程中心选择一门课程查看详情。'
  return '请返回课程中心重新选择课程。'
})
function backToCourses() { router.push('/student/courses') }
function downloadCourseFile(f: any) {
  const d = data.value
  if (!d || d.empty) return
  const outline: { title: string; lines?: string[] }[] = []
  ;(d.chapters || []).forEach(function (ch: any) {
    outline.push({ title: ch.title, lines: (ch.lessons || []).map(function (l: any) { return l.title + (l.duration ? '（' + l.duration + '）' : '') }) })
  })
  ;(d.highlights || []).forEach(function (h: string, i: number) { if (i === 0) outline.unshift({ title: '课程亮点', lines: (d.highlights || []).slice(0) }) })
  const ok = downloadCourseware({ courseTitle: d.title, lessonTitle: f.name ? String(f.name).replace(/\.(pdf|ppt|pptx)$/i, '') : '课程资料', outline: outline, files: d.files, note: '本文件由课程页面根据当前课程内容在本机生成，可离线阅读与打印。' })
  if (ok) ui.toast('已生成并下载「' + String(f.name || '课程资料').replace(/\.(pdf|ppt|pptx)$/i, '') + '」的 HTML 提纲')
  else ui.toast('下载没有完成，请稍后再试。', 'bad')
}

defineOptions({ name: 'student-course-CourseDetailView' })
</script>

<template>
  <div>
    <nav class="breadcrumbs" aria-label="面包屑">
      <button class="crumb-link" type="button" @click="backToCourses">
        <Icon name="arrow-l" :size="14" style="display: inline-block; vertical-align: -2px" /> 返回
      </button>
      <Icon name="chev-r" :size="14" />
      <button class="crumb-link" type="button" @click="backToCourses">课程中心</button>
      <Icon name="chev-r" :size="14" />
      <span class="faint">课程详情</span>
    </nav>

    <h1 v-if="loading || error || !data" style="font-size: calc(24px * var(--font-scale, 1)); font-weight: 600; margin: 12px 0">课程详情</h1>

    <div v-if="loading" class="card"><div class="card-body"><div class="skeleton" style="height: 200px" /></div></div>

    <AlertBar v-else-if="error" tone="bad" title="课程详情没能加载出来">
      {{ error }}
      <template #ops><button class="btn btn-sm" type="button" @click="reload">重新加载</button></template>
    </AlertBar>

    <div v-else-if="data && data.empty" class="card">
      <div class="card-body" style="padding-bottom: 0"><h1 style="font-size: calc(24px * var(--font-scale, 1)); font-weight: 600; margin: 0">课程详情</h1></div>
      <EmptyState :title="emptyTitle" :desc="emptyDesc">
        <template #action>
          <button class="btn btn-primary" type="button" @click="backToCourses">返回课程中心</button>
        </template>
      </EmptyState>
    </div>

    <section v-else-if="data" class="layout-main-side">
      <div class="stack">
        <!-- 课程头卡 -->
        <div class="card">
          <div class="card-body">
            <div class="row row-wrap" style="gap: 8px">
              <span class="tag tag-ok">{{ data.status }}</span>
              <span class="tag tag-soft">{{ data.category }}</span>
              <span class="tag tag-soft">{{ data.grade }}</span>
            </div>
            <h1 style="font-size: calc(24px * var(--font-scale, 1)); font-weight: 600; margin-top: 16px">{{ data.title }}</h1>
            <p class="hint" style="margin-top: 8px">{{ data.desc }}</p>
            <div style="margin-top: 16px"><MetricGroup :items="data.metrics" /></div>
            <div class="row row-wrap" style="margin-top: 16px; gap: 8px">
              <button class="btn btn-primary" type="button" @click="router.push('/student/classroom')">
                继续学习<Icon name="arrow-r" :size="16" />
              </button>
              <button class="btn" type="button" @click="router.push('/student/practice')">开始练习</button>
            </div>
          </div>
        </div>

        <!-- 四个 Tab -->
        <div class="card">
          <Tabs v-model="tab" :tabs="tabs" card />
          <div class="card-body">
            <div v-if="tab === 'intro'">
              <p>{{ data.desc }}</p>
              <ul class="steps hint" style="margin-top: 16px">
                <li v-for="h in data.highlights" :key="h"><b>·</b>{{ h }}</li>
              </ul>
            </div>

            <div v-else-if="tab === 'outline'" class="stack" style="gap: 8px">
              <div v-for="(ch, i) in data.chapters" :key="i" class="acc-item" :class="{ 'is-open': isOpen(i, ch.open) }">
                <button class="acc-head" type="button" :aria-expanded="isOpen(i, ch.open)" @click="toggle(i, ch.open)">
                  <span>{{ ch.title }}</span>
                  <span class="tag" :class="'tag-' + ch.tone" style="margin-left: 8px">{{ ch.meta }}</span>
                  <Icon name="chev-d" :size="16" class="acc-arrow" />
                </button>
                <div v-if="isOpen(i, ch.open)" class="acc-body">
                  <button
                    v-for="(l, j) in ch.lessons"
                    :key="j"
                    class="acc-row"
                    type="button"
                    @click="goLesson(l.state)"
                  >
                    <Icon :name="lessonIcon(l.state)" :size="16" :style="{ color: lessonTone(l.state) }" />
                    <span>{{ l.title }}</span>
                    <span class="acc-meta num">{{ l.duration }}</span>
                  </button>
                </div>
              </div>
            </div>

            <div v-else-if="tab === 'files'" class="stack" style="gap: 8px">
              <div v-for="(f, i) in data.files" :key="i" class="list-item file-row">
                <Icon name="file-text" :size="18" style="color: var(--color-primary)" />
                <div class="li-main">
                  <div class="li-title" style="font-size: calc(14px * var(--font-scale, 1)); font-weight: 500">{{ f.name }}</div>
                  <div class="li-sub num">{{ f.size }}</div>
                </div>
                <button class="btn btn-sm" type="button" :aria-label="'下载资料：' + f.name" @click="downloadCourseFile(f)"><Icon name="download" :size="14" />下载</button>
              </div>
              <p class="hint">资料会根据当前课程内容在本机生成可离线阅读的提纲文件；配套作业可在「作业与考试」中提交。</p>
            </div>

            <div v-else class="stack" style="gap: 16px">
              <div v-for="r in data.reviews" :key="r.id" class="list-item" style="padding: 0; border: 0">
                <span class="avatar avatar-sm">{{ r.name.charAt(0) }}</span>
                <div class="li-main">
                  <div class="row" style="gap: 8px">
                    <b style="font-size: calc(14px * var(--font-scale, 1))">{{ r.name }}</b>
                    <span class="hint">{{ r.time }}</span>
                  </div>
                  <p class="hint" style="margin-top: 4px">{{ r.text }}</p>
                </div>
                <span class="tag tag-ok num">{{ r.score }} 分</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- 侧栏 -->
      <div class="stack">
        <div class="card">
          <div class="card-head"><h3>课程亮点</h3></div>
          <div class="card-body">
            <ul class="steps">
              <li v-for="h in data.highlights" :key="h" class="row" style="gap: 8px">
                <Icon name="check-circle" :size="16" style="color: var(--color-success)" />
                <span>{{ h }}</span>
              </li>
            </ul>
          </div>
        </div>

        <div class="card">
          <div class="card-head"><h3>授课教师简介</h3></div>
          <div class="card-body">
            <div class="row" style="gap: 12px">
              <span class="avatar avatar-lg">{{ data.teacher.avatar }}</span>
              <div>
                <b style="font-size: calc(14px * var(--font-scale, 1))">{{ data.teacher.name }}</b>
                <div class="hint" style="margin-top: 2px">{{ data.teacher.title }}</div>
              </div>
            </div>
            <p class="hint" style="margin-top: 12px">{{ data.teacher.desc }}</p>
          </div>
        </div>

        <div class="card card-tint">
          <div class="card-body">
            <div class="row row-between">
              <div>
                <b style="font-size: calc(14px * var(--font-scale, 1))">配套练习</b>
                <p class="hint" style="margin-top: 4px">学完一节，练一组</p>
              </div>
              <MascotArt mood="happy" :size="56" />
            </div>
            <button class="btn btn-primary btn-block" type="button" style="margin-top: 16px" @click="router.push('/student/practice')">
              开始练习
            </button>
          </div>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.crumb-link {
  border: 0;
  background: none;
  padding: 4px 0;
  font: inherit;
  color: inherit;
  cursor: pointer;
}
.crumb-link:hover { color: var(--color-primary); }
.crumb-link:focus-visible { outline: 2px solid var(--color-primary); outline-offset: 2px; border-radius: 4px; }
.file-row {
  border: 1px solid var(--color-line);
  border-radius: 8px;
}
.acc-item { border: 1px solid var(--color-line); border-radius: 8px; overflow: hidden; }
.acc-head {
  width: 100%; display: flex; align-items: center; gap: 8px;
  padding: 12px 16px; border: 0; background: none; cursor: pointer;
  text-align: left; font-size: 14px; font-weight: 600; color: var(--color-ink);
}
.acc-head:hover { background: var(--color-surface-2); }
.acc-head:focus-visible { outline: 2px solid var(--color-primary); outline-offset: -2px; }
.acc-arrow { margin-left: auto; color: var(--color-muted); transition: transform .2s var(--ease-out); }
.acc-item.is-open .acc-arrow { transform: rotate(180deg); }
.acc-body { padding: 0 16px 12px; display: flex; flex-direction: column; gap: 2px; }
.acc-row {
  display: flex; align-items: center; gap: 8px;
  width: 100%; border: 0; background: transparent; color: inherit;
  padding: 8px; border-radius: 8px; cursor: pointer; font: inherit; font-size: 14px;
  text-align: left;
  transition: background .12s;
}
.acc-row:hover { background: var(--color-surface-3); }
.acc-row:focus-visible { outline: 2px solid var(--color-primary); outline-offset: -2px; }
.acc-meta { margin-left: auto; font-size: 12px; color: var(--color-muted); }
</style>
