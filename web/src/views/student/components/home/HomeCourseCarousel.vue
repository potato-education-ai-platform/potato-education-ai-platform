<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import Icon from '@/components/common/Icon.vue'
import CoverArt from '@/components/art/CoverArt.vue'

// 学生首页「今日课程」轮播（从 HomeView 拆出）：用当天课表里的课作为可切换项
const props = defineProps<{ data: any }>()
const router = useRouter()
const courseIndex = ref(0)
const courses = computed<Array<any>>(function () {
  if (!props.data || !props.data.todayCourse) return []
  const t = props.data.todayCourse
  const list = (props.data.schedule || []).slice(0, 3)
  if (!list.length) return [t]
  return list.map(function (s: any, i: number) {
    return {
      subject: t.subject,
      title: i === 0 ? t.title : (s.title || t.title),
      estimate: s.time || t.estimate,
      last: i === 0 ? t.last : '未开始',
      cover: t.cover,
      actionRoute: t.actionRoute,
      actionLabel: i === 0 ? t.actionLabel : '开始学习'
    }
  })
})
const currentCourse = computed(function () {
  return courses.value[courseIndex.value] || (props.data && props.data.todayCourse) || null
})
function pickCourse(i: number) { courseIndex.value = i }

defineOptions({ name: 'student-home-HomeCourseCarousel' })
</script>

<template>
  <!-- 01 今日课程：有 todayCourse 时展示可切换轮播；无数据时展示明确的空态与入口 -->
  <article class="course-feature" :class="{ 'is-empty': !currentCourse }" aria-labelledby="home-course-title">
    <svg class="course-doodle" viewBox="0 0 260 160" fill="none" aria-hidden="true" focusable="false">
      <path d="M18 142c40-70 70-24 104-64 20-24 46-22 74-8 18 10 34 8 52-6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-dasharray="2 10" />
      <circle cx="18" cy="142" r="5" fill="currentColor" />
      <circle cx="122" cy="78" r="4" fill="currentColor" opacity=".7" />
      <path d="M224 22l4 10 10 4-10 4-4 10-4-10-10-4 10-4z" fill="currentColor" />
    </svg>

    <template v-if="currentCourse">
      <div class="course-copy">
        <span class="step-tag">
          <b class="num">01</b>
          <span>今日课程 · {{ currentCourse.subject || '学习' }}</span>
        </span>
        <h3 id="home-course-title" class="course-title">{{ currentCourse.title || '今日课程' }}</h3>
        <p class="course-meta">
          <span class="meta-line"><Icon name="clock" :size="16" /><span class="num">{{ currentCourse.estimate }}</span></span>
          <span class="meta-dot" aria-hidden="true" />
          <span class="meta-line"><Icon name="bookmark" :size="16" /><span class="num">{{ currentCourse.last }}</span></span>
        </p>
      </div>
      <div class="course-art">
        <CoverArt :subject="currentCourse.cover || 'default'" ratio="4x3" label="课程封面" />
      </div>
      <div class="course-actions">
        <button class="btn btn-primary course-cta" type="button" @click="router.push(currentCourse.actionRoute || '/student/courses')">
          {{ currentCourse.actionLabel || '开始学习' }}<Icon name="arrow-r" :size="16" />
        </button>
        <div class="course-dots" role="group" aria-label="切换今日课程">
          <button
            v-for="(c, i) in courses"
            :key="i"
            class="course-dot"
            type="button"
            :class="{ 'is-active': i === courseIndex }"
            :aria-label="'第 ' + (i + 1) + ' 节：' + (c.title || '今日课程')"
            :aria-pressed="i === courseIndex"
            @click="pickCourse(i)"
          >
            <span aria-hidden="true" />
          </button>
          <span class="course-count num">今日课程 {{ courseIndex + 1 }}/{{ courses.length }}</span>
        </div>
      </div>
    </template>

    <template v-else>
      <div class="course-empty">
        <span class="step-tag">
          <b class="num">01</b>
          <span>今日课程</span>
        </span>
        <h3 id="home-course-title" class="course-title">今天还没有课程安排</h3>
        <p class="course-empty-note">去课程中心挑一节想学的课，或到课表看看之后的安排，为今天定个小目标。</p>
        <router-link class="btn btn-primary course-cta" to="/student/courses">
          查看全部课程<Icon name="arrow-r" :size="16" />
        </router-link>
      </div>
    </template>
  </article>


</template>

<style scoped>
/* 01 今日课程：一张「黑板蓝 + 奶油纸页」的学习封面 */
.course-feature {
  position: relative;
  isolation: isolate;
  overflow: hidden;
  display: grid;
  grid-template-columns: minmax(0, 1fr) 224px;
  grid-template-areas:
    "copy art"
    "actions art";
  align-content: center;
  align-items: center;
  column-gap: 24px;
  row-gap: 24px;
  min-width: 0;
  padding: 32px;
  border-radius: 32px;
  border: 1px solid color-mix(in srgb, var(--color-primary-300) 28%, transparent);
  color: var(--color-surface);
  background:
    radial-gradient(360px 260px at 100% 0%, color-mix(in srgb, var(--color-accent) 38%, transparent), transparent 68%),
    radial-gradient(420px 280px at 0% 100%, color-mix(in srgb, var(--color-primary-500) 48%, transparent), transparent 70%),
    linear-gradient(135deg, var(--color-primary-800) 0%, var(--color-primary-900) 56%, var(--color-primary-ink) 100%);
  box-shadow: 0 28px 56px -36px color-mix(in srgb, var(--color-primary-900) 82%, transparent);
}
.course-feature::before {
  content: "";
  position: absolute;
  inset: 0;
  z-index: -1;
  pointer-events: none;
  background-image: radial-gradient(color-mix(in srgb, var(--color-surface) 24%, transparent) 1px, transparent 1.5px);
  background-size: 16px 16px;
  opacity: .34;
  -webkit-mask-image: linear-gradient(120deg, transparent 16%, var(--color-ink) 100%);
  mask-image: linear-gradient(120deg, transparent 16%, var(--color-ink) 100%);
}
.course-doodle {
  position: absolute;
  right: 24px;
  bottom: 16px;
  z-index: 0;
  width: 240px;
  height: auto;
  color: var(--color-accent-300);
  opacity: .38;
  pointer-events: none;
}
.course-copy {
  grid-area: copy;
  position: relative;
  z-index: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 16px;
}
.step-tag {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  height: 32px;
  padding: 0 16px 0 8px;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--color-surface) 20%, transparent);
  background: color-mix(in srgb, var(--color-surface) 12%, transparent);
  color: var(--color-accent-100);
  font-size: 12px;
  font-weight: 600;
  letter-spacing: .06em;
  white-space: nowrap;
}
.step-tag b {
  display: inline-grid;
  place-items: center;
  min-width: 24px;
  height: 24px;
  padding: 0 8px;
  border-radius: 999px;
  background: var(--color-accent-300);
  color: var(--color-primary-ink);
  font-size: 12px;
  font-weight: 700;
  letter-spacing: .02em;
}
.course-title {
  font-size: 24px;
  line-height: 1.3;
  font-weight: 700;
  letter-spacing: -.02em;
  color: var(--color-surface);
  text-wrap: balance;
}
.course-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 16px;
  font-size: 14px;
  line-height: 1.5;
  color: color-mix(in srgb, var(--color-surface) 84%, transparent);
}
.meta-line {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.meta-line :deep(.ico) { color: var(--color-accent-300); }
.meta-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: color-mix(in srgb, var(--color-surface) 36%, transparent);
}
.course-art {
  grid-area: art;
  position: relative;
  z-index: 1;
  align-self: center;
  justify-self: end;
  width: 224px;
  padding: 8px 8px 16px;
  border-radius: 24px;
  background: linear-gradient(160deg, color-mix(in srgb, var(--color-accent-50) 86%, var(--color-surface)) 0%, var(--color-surface) 100%);
  transform: rotate(2deg);
  box-shadow: 0 24px 48px -24px color-mix(in srgb, var(--color-primary-ink) 86%, transparent);
}
.course-art::before {
  content: "";
  position: absolute;
  left: 50%;
  top: -8px;
  width: 56px;
  height: 16px;
  margin-left: -28px;
  border-radius: 4px;
  background: color-mix(in srgb, var(--color-accent-300) 82%, transparent);
  transform: rotate(-3deg);
}
.course-art :deep(.cover) {
  border-radius: 16px;
  overflow: hidden;
  border: 1px solid color-mix(in srgb, var(--color-primary) 8%, transparent);
}
.course-actions {
  grid-area: actions;
  position: relative;
  z-index: 1;
  min-width: 0;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 16px 24px;
}
.course-feature .course-cta {
  height: 48px;
  padding: 0 24px;
  gap: 8px;
  border-color: var(--color-surface);
  background: var(--color-surface);
  color: var(--color-primary-700);
  font-size: 14px;
  font-weight: 600;
  text-decoration: none;
  box-shadow: 0 16px 32px -20px color-mix(in srgb, var(--color-primary-ink) 90%, transparent);
}
.course-feature .course-cta:hover {
  border-color: var(--color-accent-50);
  background: var(--color-accent-50);
  color: var(--color-primary-800);
  box-shadow: 0 16px 32px -20px color-mix(in srgb, var(--color-primary-ink) 90%, transparent);
}
.course-dots {
  display: flex;
  align-items: center;
  gap: 0;
  min-width: 0;
}
.course-dot {
  width: 40px;
  height: 40px;
  display: grid;
  place-items: center;
  border: 0;
  background: none;
  padding: 0;
  cursor: pointer;
}
.course-dot span {
  width: 8px;
  height: 8px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--color-surface) 42%, transparent);
}
.course-dot:hover span { background: color-mix(in srgb, var(--color-surface) 72%, transparent); }
.course-dot.is-active span {
  width: 24px;
  background: var(--color-accent-300);
}
.course-dot.is-active:hover span { background: var(--color-accent-200); }
.course-count {
  margin-left: 8px;
  font-size: 12px;
  color: color-mix(in srgb, var(--color-surface) 78%, transparent);
  white-space: nowrap;
}

/* 无今日课程：明确空态 + 「查看全部课程」入口，不渲染空标题 / 空按钮 / 轮播点 */
.course-feature.is-empty {
  grid-template-columns: minmax(0, 1fr);
  grid-template-areas: "copy";
}
.course-empty {
  grid-area: copy;
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 16px;
  min-width: 0;
  max-width: 560px;
}
.course-empty-note {
  font-size: 14px;
  line-height: 1.6;
  color: color-mix(in srgb, var(--color-surface) 84%, transparent);
  text-wrap: pretty;
}


@media (max-width: 1200px) {
  .course-feature { grid-template-columns: minmax(0, 1fr) 192px; padding: 24px; column-gap: 24px; }
  .course-art { width: 192px; padding: 8px 8px 16px; }
}
@media (max-width: 768px) {
  .course-feature {
    grid-template-columns: minmax(0, 1fr) 96px;
    grid-template-areas:
      "copy art"
      "actions actions";
    column-gap: 16px;
    row-gap: 24px;
    padding: 24px;
    border-radius: 28px;
  }
  .course-copy { gap: 16px; }
  .step-tag { height: 32px; padding: 0 8px; gap: 8px; font-size: 12px; }
  .step-tag b { min-width: 24px; height: 24px; padding: 0 8px; }
  .course-title { font-size: 20px; }
  .course-meta { gap: 8px; font-size: 14px; }
  .meta-dot { display: none; }
  .course-art { width: 96px; padding: 8px; border-radius: 16px; }
  .course-art::before { display: none; }
  .course-art :deep(.cover) { border-radius: 12px; }
  .course-doodle { display: none; }
  .course-actions { flex-direction: column; align-items: stretch; gap: 16px; }
  .course-feature .course-cta { width: 100%; justify-content: center; }
  .course-dots { justify-content: flex-start; }
  .course-count { margin-left: 8px; font-size: 12px; }
}

</style>
