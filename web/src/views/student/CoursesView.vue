<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useAsync } from '@/composables/useAsync'
import { useUi } from '@/stores/ui'
import PageHeader from '@/components/common/PageHeader.vue'
import MetricGroup from '@/components/common/MetricGroup.vue'
import Chips from '@/components/common/Chips.vue'
import AlertBar from '@/components/common/AlertBar.vue'
import FilterEmpty from '@/components/common/FilterEmpty.vue'
import Icon from '@/components/common/Icon.vue'
import CoverArt from '@/components/art/CoverArt.vue'

const router = useRouter()
const ui = useUi()
const { data, loading, error, reload } = useAsync<any>('/v1/bff/student/courses')

const subject = ref('all')
const sort = ref('recommend')
const page = ref(1)
const pageSize = 4

const filtered = computed(function () {
  if (!data.value) return []
  const list = data.value.list.filter(function (c: any) {
    return subject.value === 'all' || c.subjectKey === subject.value
  })
  if (sort.value === 'popular') return list.slice().sort(function (a: any, b: any) { return b.learners - a.learners })
  return list
})

const paged = computed(function () {
  const start = (page.value - 1) * pageSize
  return filtered.value.slice(start, start + pageSize)
})

const pageCount = computed(function () {
  return Math.max(1, Math.ceil(filtered.value.length / pageSize))
})

function setSubject(k: string) { subject.value = k; page.value = 1 }
// 课程卡 / 按钮都携带课程 id 进入详情；详情接口按 ?id= 取对应课程，未知 id 显示空态
function openCourse(id?: string) {
  if (!id) { router.push('/student/courses'); return }
  router.push({ path: '/student/courses/detail', query: { id: id } })
}
function start(c: any) { openCourse(c && c.id) }
// 「立即学习」：优先进入已有学习进度的课程，否则去第一门课；没有课程时留在课程中心
const resumeId = computed<string>(function () {
  const list = (data.value && data.value.list) || []
  const hit = list.find(function (c: any) { return Number(c.progress) > 0 }) || list[0]
  return hit ? hit.id : ''
})
function continueStudy() { if (resumeId.value) openCourse(resumeId.value) }
// 课程卡左上角的册页序号（纯展示，按当前分页与排序推导）
function courseNo(i: number) { return String((page.value - 1) * pageSize + i + 1).padStart(2, '0') }

defineOptions({ name: 'student-courses-CoursesView' })
</script>

<template>
  <div class="view courses-view">
    <PageHeader title="课程中心" subtitle="发现更有趣的课程，开启更高效的学习之旅" hero hero-theme="campus" />

    <div v-if="loading" class="grid grid-4">
      <div v-for="i in 4" :key="i" class="card"><div class="card-body"><div class="skeleton" style="height: 180px" /></div></div>
    </div>

    <AlertBar v-else-if="error" tone="bad" title="课程列表没能加载出来">
      {{ error }}
      <template #ops><button class="btn btn-sm" type="button" @click="reload">重新加载</button></template>
    </AlertBar>

    <template v-else-if="data">
      <!-- 本周学习站：一张夹着手账纸页的「本周学习手册」 -->
      <section class="week" aria-labelledby="courses-week-title">
        <div class="week-art">
          <CoverArt subject="default" ratio="4x3" label="校园插画" />
        </div>
        <div class="week-head">
          <span class="week-kicker"><Icon name="compass" :size="16" />本周学习概览</span>
          <h2 id="courses-week-title" class="week-title">把喜欢的课，<span class="week-title-em">学成自己的节奏</span></h2>
        </div>
        <div class="week-main">
          <div class="week-metrics"><MetricGroup :items="data.heroMetrics" /></div>
          <button class="btn btn-primary week-cta" type="button" @click="continueStudy">
            立即学习<Icon name="arrow-r" :size="16" />
          </button>
        </div>
        <svg class="week-doodle" viewBox="0 0 200 120" fill="none" aria-hidden="true" focusable="false">
          <path d="M6 104c24-48 54-34 68-66 8-18 30-24 52-14 18 8 34 2 54-14" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-dasharray="2 10" />
          <path d="M168 6l4 10 10 4-10 4-4 10-4-10-10-4 10-4z" fill="currentColor" opacity=".8" />
          <circle cx="76" cy="36" r="4" fill="currentColor" opacity=".55" />
        </svg>
      </section>

      <!-- 学科探索条 -->
      <section class="explore" aria-label="课程筛选与排序">
        <span class="explore-label"><Icon name="layers" :size="16" />按学科探索</span>
        <Chips :model-value="subject" :options="data.subjects" @update:model-value="setSubject" />
        <div class="explore-tools">
          <span class="explore-count">共 <b class="num">{{ filtered.length }}</b> 门</span>
          <span class="sort-box">
            <Icon name="filter" :size="16" />
            <select v-model="sort" class="sort-select" aria-label="排序方式">
              <option v-for="s in data.sorts" :key="s.key" :value="s.key">{{ s.label }}</option>
            </select>
            <Icon name="chev-d" :size="16" class="sort-chev" />
          </span>
        </div>
      </section>

      <!-- 课程卡：像一排可以翻开的学习手册 -->
      <section v-if="paged.length" class="course-grid" aria-label="课程列表">
        <article
          v-for="(c, i) in paged"
          :key="c.id"
          class="course-card"
          :class="'subj-' + c.subjectKey"
          @click="start(c)"
        >
          <div class="course-cover">
            <div class="cover-frame">
              <CoverArt :subject="c.cover" ratio="16x9" />
            </div>
            <span class="course-no num" aria-hidden="true">{{ courseNo(i) }}</span>
          </div>
          <div class="course-body">
            <span class="subject-pill"><i aria-hidden="true" />{{ c.subject }}</span>
            <h3 class="course-title">{{ c.title }}</h3>
            <div class="course-meta">
              <span class="meta-item"><Icon name="book-open" :size="16" /><span class="num">{{ c.lessons }}</span></span>
              <span class="meta-item"><Icon name="users" :size="16" /><span><span class="num">{{ c.learners }}</span> 人在学</span></span>
            </div>
            <div v-if="c.progress > 0" class="course-progress">
              <div class="prog-row">
                <span>学习进度</span>
                <b class="num">{{ c.progress }}%</b>
              </div>
              <div class="pbar"><i :style="{ '--v': c.progress }" /></div>
            </div>
            <button
              class="course-cta"
              :class="{ 'is-primary': c.progress > 0 }"
              type="button"
              @click.stop="start(c)"
            >
              <span>{{ c.action }}</span>
              <Icon name="arrow-r" :size="16" />
            </button>
          </div>
        </article>
      </section>
      <div v-else class="card empty-wrap">
        <FilterEmpty text="该学科下暂无课程" />
      </div>

      <!-- 分页 -->
      <nav v-if="pageCount > 1" class="pager shelf-pager" aria-label="课程分页">
        <span class="pager-total">共 <b class="num">{{ filtered.length }}</b> 门课程</span>
        <div class="pager-pages">
          <button class="pg" type="button" :class="{ 'is-disabled': page === 1 }" aria-label="上一页" @click="page = page - 1">
            <Icon name="chev-l" :size="16" />
          </button>
          <button
            v-for="n in pageCount"
            :key="n"
            class="pg num"
            type="button"
            :class="{ 'is-active': page === n }"
            @click="page = n"
          >{{ n }}</button>
          <button class="pg" type="button" :class="{ 'is-disabled': page === pageCount }" aria-label="下一页" @click="page = page + 1">
            <Icon name="chev-r" :size="16" />
          </button>
        </div>
        <span class="pager-jump">
          跳转
          <input v-model.number="page" class="num" type="number" min="1" :max="pageCount" aria-label="页码" />
          页
        </span>
      </nav>
    </template>
  </div>
</template>

<style scoped>
/* ============ 课程中心 · 选课手账 ============
   全部颜色走设计令牌 / color-mix；字号只用 12 / 14 / 20 / 24；间距为 8 的倍数
   ================================================= */
.view {
  display: flex;
  flex-direction: column;
  gap: 24px;
}
.view.view :deep(.page-head.has-hero) { margin-bottom: 0; }

/* ---------- 本周学习站（手账纸页 + 胶带贴图） ---------- */
.week {
  position: relative;
  isolation: isolate;
  overflow: hidden;
  display: grid;
  grid-template-columns: 304px minmax(0, 1fr);
  grid-template-areas:
    "art head"
    "art main";
  column-gap: 40px;
  row-gap: 16px;
  align-items: center;
  padding: 32px 40px 32px 32px;
  border-radius: 32px;
  border: 1px solid color-mix(in srgb, var(--color-accent) 24%, var(--color-line));
  background:
    radial-gradient(520px 280px at 100% 0%, color-mix(in srgb, var(--color-accent) 22%, transparent), transparent 70%),
    radial-gradient(420px 240px at 0% 100%, color-mix(in srgb, var(--color-primary) 10%, transparent), transparent 72%),
    linear-gradient(135deg, color-mix(in srgb, var(--color-accent-50) 72%, var(--color-surface)) 0%, var(--color-surface) 58%);
  box-shadow: 0 24px 48px -36px color-mix(in srgb, var(--color-primary-900) 42%, transparent), var(--shadow-1);
}
/* 纸页上的淡横线，只在右侧文字区透出一点 */
.week::before {
  content: "";
  position: absolute;
  inset: 0;
  z-index: -1;
  pointer-events: none;
  background-image: repeating-linear-gradient(180deg, transparent 0 31px, color-mix(in srgb, var(--color-primary) 6%, transparent) 31px 32px);
  -webkit-mask-image: linear-gradient(90deg, transparent 24%, var(--color-ink) 100%);
  mask-image: linear-gradient(90deg, transparent 24%, var(--color-ink) 100%);
  opacity: .7;
}
/* 右上角一圈淡淡的轨迹线 */
.week::after {
  content: "";
  position: absolute;
  top: -112px;
  right: 16px;
  z-index: -1;
  width: 256px;
  height: 256px;
  border-radius: 50%;
  border: 1px dashed color-mix(in srgb, var(--color-accent) 48%, transparent);
  pointer-events: none;
}
.week-art {
  grid-area: art;
  position: relative;
  align-self: center;
  justify-self: center;
  width: 100%;
  max-width: 288px;
  padding: 16px 16px 32px;
  border-radius: 24px;
  background: var(--color-surface);
  border: 1px solid color-mix(in srgb, var(--color-primary) 8%, transparent);
  box-shadow: var(--shadow-2);
  transform: rotate(-2deg);
}
.week-art::before {
  content: "";
  position: absolute;
  left: 50%;
  top: -16px;
  width: 88px;
  height: 24px;
  margin-left: -44px;
  border-radius: 4px;
  background: color-mix(in srgb, var(--color-accent-300) 72%, transparent);
  box-shadow: 0 1px 2px color-mix(in srgb, var(--color-accent-700) 18%, transparent);
  transform: rotate(-4deg);
}
.week-art :deep(.cover) {
  border-radius: 16px;
  overflow: hidden;
  border: 1px solid color-mix(in srgb, var(--color-primary) 8%, transparent);
}
.week-head {
  grid-area: head;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.week-kicker {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  font-weight: 600;
  letter-spacing: .12em;
  color: var(--color-accent-700);
}
.week-title {
  font-size: 24px;
  line-height: 1.35;
  font-weight: 700;
  letter-spacing: -.02em;
  color: var(--color-ink);
  text-wrap: balance;
}
.week-title-em { color: var(--color-primary-700); }
.week-main {
  grid-area: main;
  min-width: 0;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 16px;
}
.week-metrics {
  width: 100%;
  padding: 8px 0;
  border-top: 1px dashed color-mix(in srgb, var(--color-primary) 18%, transparent);
  border-bottom: 1px dashed color-mix(in srgb, var(--color-primary) 18%, transparent);
}
.week-metrics :deep(.metric) { padding: 8px; }
.week-metrics :deep(.metric + .metric::before) {
  top: 16px;
  bottom: 16px;
  background: color-mix(in srgb, var(--color-primary) 12%, transparent);
}
.week-metrics :deep(.metric-ico) {
  width: 40px;
  height: 40px;
  margin: 0 auto 8px;
  border-radius: 16px;
  background: color-mix(in srgb, var(--color-accent) 18%, var(--color-surface));
  color: var(--color-accent-700);
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--color-accent) 26%, transparent);
}
.week-metrics :deep(.metric-value) {
  font-size: 24px;
  font-weight: 700;
  line-height: 1.2;
  letter-spacing: -.02em;
  color: var(--color-ink);
  font-variant-numeric: tabular-nums;
}
.week-metrics :deep(.metric-value small) {
  margin-left: 8px;
  font-size: 12px;
  font-weight: 500;
  color: var(--color-muted);
}
.week-metrics :deep(.metric-label) {
  margin-top: 8px;
  font-size: 12px;
  color: var(--color-muted);
}
.week-cta {
  height: 48px;
  padding: 0 24px;
  font-size: 14px;
  font-weight: 600;
  gap: 8px;
}
.week-doodle {
  position: absolute;
  right: 24px;
  top: 16px;
  width: 160px;
  height: auto;
  color: var(--color-accent-500);
  opacity: .42;
  pointer-events: none;
  z-index: 0;
}
.week-head, .week-main { position: relative; z-index: 1; }

/* ---------- 学科探索条 ---------- */
.explore {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 16px;
  padding: 16px 24px;
  border-radius: 24px;
  border: 1px solid color-mix(in srgb, var(--color-primary) 8%, var(--color-line));
  background: color-mix(in srgb, var(--color-surface) 88%, transparent);
  box-shadow: 0 16px 32px -30px color-mix(in srgb, var(--color-primary-900) 38%, transparent);
}
.explore-label {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding-right: 16px;
  border-right: 1px solid var(--color-line);
  font-size: 12px;
  font-weight: 600;
  letter-spacing: .08em;
  color: var(--color-muted);
  white-space: nowrap;
}
.explore :deep(.chips) { flex: 1 1 auto; min-width: 0; }
.explore :deep(.chip) {
  height: 32px;
  padding: 0 16px;
  font-size: 14px;
}
.explore-tools {
  display: flex;
  align-items: center;
  gap: 16px;
  margin-left: auto;
}
.explore-count {
  font-size: 14px;
  color: var(--color-muted);
  white-space: nowrap;
}
.explore-count b { color: var(--color-ink); font-weight: 700; }
.sort-box {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  color: var(--color-muted);
}
.sort-select {
  appearance: none;
  -webkit-appearance: none;
  height: 40px;
  padding: 0 32px 0 16px;
  border: 1px solid var(--color-line-2);
  border-radius: 999px;
  background: var(--color-surface);
  color: var(--color-ink-2);
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
}
.sort-select:focus-visible { border-color: var(--color-primary); }
.sort-chev {
  position: absolute;
  right: 8px;
  pointer-events: none;
  color: var(--color-muted);
}

/* ---------- 课程卡 ---------- */
.course-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 16px;
}
.course-card {
  --subj: var(--color-primary);
  --subj-strong: var(--color-primary-700);
  position: relative;
  display: flex;
  flex-direction: column;
  min-width: 0;
  overflow: hidden;
  cursor: pointer;
  border-radius: 24px;
  border: 1px solid color-mix(in srgb, var(--subj) 12%, var(--color-line));
  background:
    radial-gradient(220px 160px at 100% 0%, color-mix(in srgb, var(--subj) 10%, transparent), transparent 72%),
    var(--color-surface);
  box-shadow: 0 1px 2px color-mix(in srgb, var(--color-primary-900) 5%, transparent), 0 18px 36px -30px color-mix(in srgb, var(--color-primary-900) 42%, transparent);
  transition: transform var(--dur-2) var(--ease-out), box-shadow var(--dur-2) var(--ease-out), border-color var(--dur-1);
}
.course-card:hover {
  transform: translateY(-2px);
  border-color: color-mix(in srgb, var(--subj) 38%, transparent);
  box-shadow: 0 2px 4px color-mix(in srgb, var(--color-primary-900) 5%, transparent), 0 26px 44px -28px color-mix(in srgb, var(--color-primary-900) 38%, transparent);
}
.subj-math { --subj: var(--color-primary); --subj-strong: var(--color-primary-700); }
.subj-chinese { --subj: var(--color-accent-600); --subj-strong: var(--color-accent-700); }
.subj-english { --subj: var(--color-info); --subj-strong: var(--color-info); }
.subj-science { --subj: var(--color-success); --subj-strong: var(--color-success); }
.subj-coding { --subj: var(--color-primary-800); --subj-strong: var(--color-primary-800); }
.subj-history { --subj: var(--color-warn); --subj-strong: var(--color-warn); }
.subj-geo { --subj: var(--color-info); --subj-strong: var(--color-info); }
.subj-art { --subj: var(--color-accent-600); --subj-strong: var(--color-accent-700); }

.course-cover {
  position: relative;
  padding: 8px 8px 0;
}
.cover-frame {
  overflow: hidden;
  border-radius: 20px;
  border: 1px solid color-mix(in srgb, var(--subj) 14%, transparent);
  background: var(--color-surface-2);
}
.cover-frame :deep(.cover) { width: 100%; }
.course-no {
  position: absolute;
  top: 16px;
  left: 16px;
  display: inline-grid;
  place-items: center;
  height: 24px;
  padding: 0 8px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: .04em;
  color: var(--subj-strong);
  background: color-mix(in srgb, var(--color-surface) 86%, transparent);
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--subj) 18%, transparent);
}
.course-body {
  display: flex;
  flex-direction: column;
  flex: 1 1 auto;
  gap: 8px;
  padding: 16px;
  min-width: 0;
}
.subject-pill {
  align-self: flex-start;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  height: 24px;
  padding: 0 8px;
  border-radius: 8px;
  font-size: 12px;
  font-weight: 600;
  color: var(--subj-strong);
  background: color-mix(in srgb, var(--subj) 10%, transparent);
}
.subject-pill i {
  display: block;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--subj);
}
.course-title {
  font-size: 20px;
  line-height: 1.4;
  font-weight: 700;
  letter-spacing: -.015em;
  color: var(--color-ink);
  text-wrap: balance;
  min-height: 56px;
}
.course-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 16px;
  font-size: 12px;
  color: var(--color-muted);
}
.meta-item {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  white-space: nowrap;
}
.meta-item :deep(.ico) { color: var(--subj); }
.course-progress { display: flex; flex-direction: column; gap: 8px; }
.prog-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 12px;
  color: var(--color-muted);
}
.prog-row b { font-size: 12px; font-weight: 700; color: var(--subj-strong); }
.pbar {
  height: 8px;
  border-radius: 999px;
  overflow: hidden;
  background: color-mix(in srgb, var(--subj) 12%, transparent);
}
.pbar i {
  display: block;
  height: 100%;
  width: calc(var(--v) * 1%);
  border-radius: inherit;
  background: linear-gradient(90deg, var(--subj) 0%, var(--color-accent-400) 100%);
}
.course-cta {
  margin-top: auto;
  width: 100%;
  height: 40px;
  padding: 0 16px;
  display: inline-flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--subj) 26%, transparent);
  background: color-mix(in srgb, var(--subj) 7%, var(--color-surface));
  color: var(--subj-strong);
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
  transition: background var(--dur-1), border-color var(--dur-1), color var(--dur-1);
}
.course-progress + .course-cta { margin-top: 8px; }
.course-cta:hover {
  background: color-mix(in srgb, var(--subj) 14%, var(--color-surface));
  border-color: color-mix(in srgb, var(--subj) 46%, transparent);
}
.course-cta.is-primary {
  border-color: transparent;
  background: linear-gradient(180deg, var(--color-primary-500) 0%, var(--color-primary-600) 100%);
  color: var(--color-surface);
  box-shadow: 0 10px 20px -14px color-mix(in srgb, var(--color-primary) 72%, transparent);
}
.course-cta.is-primary:hover {
  background: linear-gradient(180deg, var(--color-primary-600) 0%, var(--color-primary-700) 100%);
}

/* ---------- 空态 / 分页 ---------- */
.empty-wrap { border-radius: 24px; }
.shelf-pager {
  margin-top: 0;
  padding: 16px 24px;
  gap: 8px 16px;
  border-radius: 24px;
  border: 1px solid color-mix(in srgb, var(--color-primary) 8%, var(--color-line));
  background: color-mix(in srgb, var(--color-surface) 86%, transparent);
  font-size: 14px;
  color: var(--color-muted);
}
.pager-total b { color: var(--color-ink); font-weight: 700; }
.shelf-pager .pager-pages { gap: 8px; }
.shelf-pager .pg {
  width: 40px;
  height: 40px;
  border-radius: 999px;
  font-size: 14px;
  color: var(--color-ink-2);
}
.shelf-pager .pg:hover { background: color-mix(in srgb, var(--color-primary) 8%, transparent); }
.shelf-pager .pg.is-active {
  background: linear-gradient(180deg, var(--color-primary-500) 0%, var(--color-primary-600) 100%);
  color: var(--color-surface);
  box-shadow: 0 8px 16px -10px color-mix(in srgb, var(--color-primary) 70%, transparent);
}
.shelf-pager .pager-jump { gap: 8px; }
.shelf-pager .pager-jump input {
  width: 56px;
  height: 40px;
  border: 1px solid var(--color-line-2);
  border-radius: 999px;
  background: var(--color-surface);
  color: var(--color-ink);
  font-size: 14px;
  appearance: textfield;
  -moz-appearance: textfield;
}
.shelf-pager .pager-jump input::-webkit-inner-spin-button,
.shelf-pager .pager-jump input::-webkit-outer-spin-button { -webkit-appearance: none; margin: 0; }

/* ---------- 响应式 ---------- */
@media (max-width: 1200px) {
  .week { grid-template-columns: 240px minmax(0, 1fr); column-gap: 24px; padding: 24px 24px 24px 24px; }
  .week-art { padding: 16px 16px 24px; }
  .course-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (max-width: 900px) {
  .week { grid-template-columns: minmax(0, 1fr); grid-template-areas: "head" "main"; row-gap: 24px; padding: 24px; }
  .week-art { grid-area: auto; width: 136px; max-width: 136px; justify-self: start; padding: 8px 8px 8px; transform: rotate(-2deg); }
  .week-art::before { top: -8px; width: 56px; height: 16px; margin-left: -28px; }
  .week-head, .week-main { grid-area: auto; }
}
@media (max-width: 768px) {
  .view { gap: 16px; }
  .week { padding: 16px; row-gap: 16px; border-radius: 24px; }
  .week-title { font-size: 20px; }
  .week-cta { width: 100%; justify-content: center; }
  .week-doodle { display: none; }
  .week-metrics :deep(.metric) { padding: 8px; }
  .week-metrics :deep(.metric:nth-child(3)::before) { display: none; }
  .explore { padding: 16px; border-radius: 24px; }
  .explore-label { width: 100%; padding-right: 0; border-right: 0; }
  .explore-tools { width: 100%; margin-left: 0; justify-content: space-between; }
  .course-grid { gap: 16px; }
  .course-cover { padding: 8px 8px 0; }
  .course-body { padding: 16px 8px 16px; gap: 8px; }
  .course-title { font-size: 14px; line-height: 1.5; min-height: 0; }
  .course-meta { gap: 8px; font-size: 12px; }
  .meta-item { gap: 8px; }
  .course-cta { height: 40px; padding: 0 8px 0 16px; font-size: 14px; }
  .course-no { top: 16px; left: 16px; }
  .course-progress { gap: 8px; }
  .shelf-pager { padding: 16px; justify-content: center; row-gap: 8px; }
  .pager-total { flex: 1 0 100%; text-align: center; }
  .shelf-pager .pager-jump { width: auto; }
}

/* ---------- 减少动效：入场与悬停全停 ---------- */
@media (prefers-reduced-motion: reduce) {
  .view > * { animation: none !important; }
  .course-card { transition: none !important; }
  .course-card:hover { transform: none !important; }
}
:global(html[data-motion="off"]) .view > * { animation: none !important; }
:global(html[data-motion="off"]) .course-card { transition: none !important; }
:global(html[data-motion="off"]) .course-card:hover { transform: none !important; }
</style>
