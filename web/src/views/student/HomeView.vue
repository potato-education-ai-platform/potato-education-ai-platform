<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useAsync } from '@/composables/useAsync'
import PageHeader from '@/components/common/PageHeader.vue'
import HomeHero from '@/components/shell/HomeHero.vue'
import MetricGroup from '@/components/common/MetricGroup.vue'
import AlertBar from '@/components/common/AlertBar.vue'
import Icon from '@/components/common/Icon.vue'
import DonutChart from '@/components/charts/DonutChart.vue'
import BarChart from '@/components/charts/BarChart.vue'
import CoverArt from '@/components/art/CoverArt.vue'
import MascotArt from '@/components/art/MascotArt.vue'
import aiRoom from '@/assets/ai-room.jpg'
import aiCat from '@/assets/ai-cat.jpg'

const router = useRouter()
const { data, loading, error, reload } = useAsync<any>('/v1/student/home')

// 今日课程轮播：用当天课表里的课作为可切换项，第一项沿用 todayCourse 的文案
const courseIndex = ref(0)
const courses = computed<Array<any>>(function () {
  if (!data.value || !data.value.todayCourse) return []
  const t = data.value.todayCourse
  const list = (data.value.schedule || []).slice(0, 3)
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
  return courses.value[courseIndex.value] || (data.value && data.value.todayCourse) || null
})
function pickCourse(i: number) { courseIndex.value = i }

function toggleTask(t: any) {
  t.done = !t.done
}

// 今日任务进度：由现有 tasks 的 done 状态推导，勾选后即时更新（不改数据源）
const taskTotal = computed(function () {
  return (data.value && data.value.tasks && data.value.tasks.length) || 0
})
const taskDone = computed(function () {
  return ((data.value && data.value.tasks) || []).filter(function (t: any) { return t.done }).length
})
const taskPercent = computed(function () {
  return taskTotal.value > 0 ? Math.round((taskDone.value / taskTotal.value) * 100) : 0
})

// 班级动态：把「李同学 完成了…」拆成可加粗的姓名与正文，正文允许自然换行，不做省略裁切
function feedName(title: string) {
  const s = String(title || '')
  const cut = s.indexOf(' ')
  if (cut <= 0) return { name: '', rest: s }
  return { name: s.slice(0, cut), rest: s.slice(cut + 1) }
}

defineOptions({ name: 'student-home-HomeView' })
</script>

<template>
  <div class="view home-view">
    <HomeHero />
    <PageHeader title="你好，马小薯！" subtitle="今天也要加油学习哦～" hero hero-theme="campus">
      <template #icon>
        <Icon name="sprout" :size="24" style="color: var(--color-primary)" />
      </template>
      <template #actions>
        <span class="tag tag-warn streak-tag">
          <Icon name="flame" :size="16" /><span>连续学习 <b class="num">12</b> 天</span>
        </span>
      </template>
    </PageHeader>

    <!-- 加载：骨架屏保持布局稳定 -->
    <div v-if="loading" class="grid grid-2">
      <div class="card"><div class="card-body"><div class="skeleton" style="height: 148px" /></div></div>
      <div class="card"><div class="card-body"><div class="skeleton" style="height: 148px" /></div></div>
    </div>

    <!-- 错误：发生了什么 + 可以怎么做 -->
    <AlertBar v-else-if="error" tone="bad" title="内容没能加载出来">
      {{ error }}
      <template #ops>
        <button class="btn btn-sm" type="button" @click="reload">重新加载</button>
      </template>
    </AlertBar>

    <template v-else-if="data">
      <!-- ① 今天的学习旅程：今日课程 → 今日课表 → 今日任务 → 成长足迹 -->
      <section class="journey" aria-labelledby="home-journey-title">
        <div class="zone-head">
          <div class="zone-copy">
            <span class="zone-kicker"><Icon name="compass" :size="16" />TODAY'S JOURNEY</span>
            <h2 id="home-journey-title" class="zone-title">今天的学习旅程</h2>
            <p class="zone-note">一步一课，把今天的知识慢慢收进口袋。</p>
          </div>
          <svg class="zone-trail" viewBox="0 0 240 48" fill="none" aria-hidden="true" focusable="false">
            <path d="M4 38c30 0 34-26 66-26s36 22 68 22 34-24 62-24 26 8 34 10" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-dasharray="2 8" />
            <circle cx="4" cy="38" r="4" fill="currentColor" />
            <circle cx="138" cy="34" r="3" fill="currentColor" opacity=".55" />
            <path d="M228 12l3 8 8 3-8 3-3 8-3-8-8-3 8-3z" fill="currentColor" />
          </svg>
        </div>

        <div class="journey-grid">
          <!-- 01 今日课程 -->
          <article class="course-feature" aria-labelledby="home-course-title">
            <svg class="course-doodle" viewBox="0 0 260 160" fill="none" aria-hidden="true" focusable="false">
              <path d="M18 142c40-70 70-24 104-64 20-24 46-22 74-8 18 10 34 8 52-6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-dasharray="2 10" />
              <circle cx="18" cy="142" r="5" fill="currentColor" />
              <circle cx="122" cy="78" r="4" fill="currentColor" opacity=".7" />
              <path d="M224 22l4 10 10 4-10 4-4 10-4-10-10-4 10-4z" fill="currentColor" />
            </svg>
            <div class="course-copy">
              <span class="step-tag">
                <b class="num">01</b>
                <span>今日课程 · {{ currentCourse && currentCourse.subject }}</span>
              </span>
              <h3 id="home-course-title" class="course-title">{{ currentCourse && currentCourse.title }}</h3>
              <p class="course-meta">
                <span class="meta-line"><Icon name="clock" :size="16" /><span class="num">{{ currentCourse && currentCourse.estimate }}</span></span>
                <span class="meta-dot" aria-hidden="true" />
                <span class="meta-line"><Icon name="bookmark" :size="16" /><span class="num">{{ currentCourse && currentCourse.last }}</span></span>
              </p>
            </div>
            <div class="course-art">
              <CoverArt :subject="(currentCourse && currentCourse.cover) || 'default'" ratio="4x3" label="课程封面" />
            </div>
            <div class="course-actions">
              <button class="btn btn-primary course-cta" type="button" @click="router.push(currentCourse ? currentCourse.actionRoute : '/student/courses')">
                {{ currentCourse && currentCourse.actionLabel }}<Icon name="arrow-r" :size="16" />
              </button>
              <div class="course-dots" role="group" aria-label="切换今日课程">
                <button
                  v-for="(c, i) in courses"
                  :key="i"
                  class="course-dot"
                  type="button"
                  :class="{ 'is-active': i === courseIndex }"
                  :aria-label="'第 ' + (i + 1) + ' 节：' + c.title"
                  :aria-pressed="i === courseIndex"
                  @click="pickCourse(i)"
                >
                  <span aria-hidden="true" />
                </button>
                <span class="course-count num">今日课程 {{ courseIndex + 1 }}/{{ courses.length }}</span>
              </div>
            </div>
          </article>

          <!-- 02 今日课表 -->
          <aside class="panel day-plan" aria-labelledby="home-plan-title">
            <header class="panel-head">
              <span class="panel-ico"><Icon name="calendar" :size="20" /></span>
              <div class="panel-title-wrap">
                <h3 id="home-plan-title" class="panel-title">今日课表</h3>
                <p class="panel-sub">跟着节奏走，今天有 <b class="num">{{ (data.schedule || []).length }}</b> 节课</p>
              </div>
              <button class="panel-link" type="button" @click="router.push('/student/schedule')">查看全部<Icon name="chev-r" :size="16" /></button>
            </header>
            <ol class="plan-list">
              <li
                v-for="(it, i) in data.schedule || []"
                :key="i"
                class="plan-item"
                :class="{ 'is-now': it.tag && it.tag.tone === 'ok', 'is-muted': it.muted }"
              >
                <span class="plan-marker" aria-hidden="true"><i /></span>
                <div class="plan-body">
                  <div class="plan-meta">
                    <span class="plan-time num">{{ it.time }}</span>
                    <span v-if="it.tag" class="tag" :class="it.tag.tone ? 'tag-' + it.tag.tone : ''">{{ it.tag.text }}</span>
                  </div>
                  <p class="plan-title">{{ it.title }}</p>
                </div>
              </li>
            </ol>
          </aside>
        </div>

        <div class="today-row">
          <!-- 03 今日任务 -->
          <article class="panel task-panel" aria-labelledby="home-task-title">
            <header class="panel-head">
              <span class="panel-ico is-amber"><Icon name="list-checks" :size="20" /></span>
              <div class="panel-title-wrap">
                <h3 id="home-task-title" class="panel-title">今日任务</h3>
                <p class="panel-sub">勾掉一项，就离目标更近一步。</p>
              </div>
              <button class="panel-link" type="button" @click="router.push('/student/homework')">查看全部<Icon name="chev-r" :size="16" /></button>
            </header>
            <div class="task-summary">
              <span class="task-summary-label">今日进度</span>
              <div
                class="task-track"
                role="progressbar"
                aria-label="今日任务完成度"
                aria-valuemin="0"
                aria-valuemax="100"
                :aria-valuenow="taskPercent"
              ><i :style="{ '--v': taskPercent }" /></div>
              <span class="task-summary-num num">已完成 <b>{{ taskDone }}</b> / {{ taskTotal }}</span>
            </div>
            <div class="task-list">
              <label v-for="t in data.tasks || []" :key="t.id" class="task-row" :class="{ 'is-done': t.done }">
                <input class="task-input" type="checkbox" :checked="t.done" @change="toggleTask(t)" />
                <span class="task-text">{{ t.label }}</span>
                <span class="tag" :class="'tag-' + t.tag.tone">{{ t.tag.text }}</span>
              </label>
            </div>
          </article>

          <!-- 成长足迹：沿用共享 MetricGroup 的指标数据 -->
          <article class="panel growth-panel" aria-labelledby="home-growth-title">
            <header class="panel-head">
              <span class="panel-ico is-green"><Icon name="sprout" :size="20" /></span>
              <div class="panel-title-wrap">
                <h3 id="home-growth-title" class="panel-title">成长足迹</h3>
                <p class="panel-sub">每一小步都算数，你的努力都在这里。</p>
              </div>
            </header>
            <div class="growth-metrics"><MetricGroup :items="data.metrics" /></div>
          </article>
        </div>
      </section>

      <!-- ② 看见你的成长：AI 洞察 / 学习时长 / 班级动态 -->
      <section class="growth-zone" aria-labelledby="home-grow-title">
        <div class="zone-head">
          <div class="zone-copy">
            <span class="zone-kicker"><Icon name="sprout" :size="16" />GROW &amp; SHINE</span>
            <h2 id="home-grow-title" class="zone-title">看见你的成长</h2>
            <p class="zone-note">从学习节奏、AI 洞察和班级动态里，找到下一步的方向。</p>
          </div>
        </div>
        <div class="insight-grid">
          <!-- AI 学习洞察 -->
          <article class="panel insight-panel" aria-labelledby="home-insight-title">
            <header class="panel-head">
              <span class="panel-ico is-amber"><Icon name="sparkles" :size="20" /></span>
              <div class="panel-title-wrap">
                <h3 id="home-insight-title" class="panel-title">AI 学习洞察</h3>
                <p class="panel-sub">看见已经稳住的，也看见还能再练的。</p>
              </div>
              <button class="panel-link" type="button" @click="router.push('/student/growth')">查看详情<Icon name="chev-r" :size="16" /></button>
            </header>
            <div class="insight-main">
              <DonutChart :value="data.insight.value" :label="data.insight.value + '%'" :sub="data.insight.label" />
              <div class="insight-copy">
                <span class="trend-label">较上周提升</span>
                <div class="trend-value num">{{ data.insight.trend }}<Icon name="arrow-up" :size="16" /></div>
                <p class="insight-text">{{ data.insight.text }}</p>
              </div>
            </div>
            <div class="insight-foot">
              <MascotArt mood="happy" :size="72" />
            </div>
          </article>

          <!-- 近 7 天学习时长 -->
          <article class="panel week-panel" aria-labelledby="home-week-title">
            <header class="panel-head">
              <span class="panel-ico"><Icon name="chart" :size="20" /></span>
              <div class="panel-title-wrap">
                <h3 id="home-week-title" class="panel-title">近 7 天学习时长</h3>
                <p class="panel-sub">每天的坚持，都在悄悄积累。</p>
              </div>
              <span class="tag tag-warn week-avg num">{{ data.weekAvg }}</span>
            </header>
            <div class="week-body"><BarChart :items="data.weekBars" /></div>
          </article>

          <!-- 班级动态 -->
          <article class="panel class-panel" aria-labelledby="home-class-title">
            <header class="panel-head">
              <span class="panel-ico is-blue"><Icon name="users" :size="20" /></span>
              <div class="panel-title-wrap">
                <h3 id="home-class-title" class="panel-title">班级动态</h3>
                <p class="panel-sub">看看小伙伴们今天的新鲜事。</p>
              </div>
              <button class="panel-link" type="button" @click="router.push('/student/community')">查看更多<Icon name="chev-r" :size="16" /></button>
            </header>
            <div class="feed-list">
              <button
                v-for="(row, i) in data.classFeed || []"
                :key="row.id"
                type="button"
                class="feed-row"
                @click="router.push(row.route || '/student/community')"
              >
                <span class="feed-avatar" :class="'feed-avatar-' + (i % 3)" aria-hidden="true">{{ row.avatar }}</span>
                <span class="feed-main">
                  <span class="feed-title"><b v-if="feedName(row.title).name">{{ feedName(row.title).name }} </b>{{ feedName(row.title).rest }}</span>
                  <span class="feed-sub num">{{ row.sub }}</span>
                </span>
                <Icon name="chev-r" :size="16" class="feed-go" />
              </button>
            </div>
          </article>
        </div>
      </section>

      <!-- ③ AI 学习助手：沿用 ai-room 场景与 ai-cat 像素猫素材 -->
      <section class="assistant" aria-labelledby="home-assistant-title">
        <div class="assistant-copy">
          <header class="assistant-head">
            <span class="assistant-badge" aria-hidden="true"><Icon name="sparkles" :size="20" /></span>
            <h2 id="home-assistant-title" class="assistant-title">AI 学习助手</h2>
            <span class="assistant-online"><i aria-hidden="true" />在线</span>
          </header>
          <p class="assistant-bubble">{{ data.aiAssistant.text }}</p>
          <button class="btn btn-primary assistant-cta" type="button" @click="router.push(data.aiAssistant.actionRoute)">
            {{ data.aiAssistant.actionLabel }}<Icon name="arrow-r" :size="16" />
          </button>
        </div>
        <div class="assistant-art" aria-hidden="true" :style="{ backgroundImage: 'url(' + aiRoom + ')' }">
          <img class="assistant-cat" :src="aiCat" alt="" />
        </div>
      </section>
    </template>
  </div>
</template>

<style scoped>
/* ============ 学生首页 · 学习手账 ============
   全部颜色走设计令牌 / color-mix；字号只用 12 / 14 / 20 / 24；间距为 8 的倍数
   ================================================ */
.view {
  display: flex;
  flex-direction: column;
  gap: 24px;
}
.view.view :deep(.hero-carousel) { margin-bottom: 0; }
.view.view :deep(.page-head.has-hero) { margin-bottom: 0; }

/* ---------- 通用分区标题 / 面板 ---------- */
.zone-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px 24px;
}
.zone-copy {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
}
.zone-kicker {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  font-weight: 600;
  letter-spacing: .12em;
  color: var(--color-primary-700);
}
.zone-title {
  font-size: 24px;
  line-height: 1.3;
  font-weight: 700;
  letter-spacing: -.02em;
  color: var(--color-ink);
  text-wrap: balance;
}
.zone-note {
  font-size: 14px;
  color: var(--color-muted);
  text-wrap: pretty;
}
.zone-trail {
  width: 200px;
  height: auto;
  margin-bottom: 8px;
  color: var(--color-primary-300);
}
.panel {
  position: relative;
  display: flex;
  flex-direction: column;
  min-width: 0;
  padding: 24px;
  border-radius: 28px;
  border: 1px solid color-mix(in srgb, var(--color-primary) 8%, var(--color-line));
  background: var(--color-surface);
  box-shadow: 0 1px 2px color-mix(in srgb, var(--color-primary-900) 5%, transparent), 0 20px 40px -34px color-mix(in srgb, var(--color-primary-900) 42%, transparent);
}
.panel-head {
  display: flex;
  align-items: center;
  gap: 16px;
  margin-bottom: 16px;
}
.panel-ico {
  width: 48px;
  height: 48px;
  flex: none;
  display: grid;
  place-items: center;
  border-radius: 16px;
  color: var(--color-primary-700);
  background: color-mix(in srgb, var(--color-primary) 10%, var(--color-surface));
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--color-primary) 14%, transparent);
}
.panel-ico.is-amber {
  color: var(--color-accent-700);
  background: color-mix(in srgb, var(--color-accent) 20%, var(--color-surface));
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--color-accent) 28%, transparent);
}
.panel-ico.is-green {
  color: var(--color-success);
  background: var(--color-success-bg);
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--color-success) 16%, transparent);
}
.panel-ico.is-blue {
  color: var(--color-info);
  background: var(--color-info-bg);
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--color-info) 16%, transparent);
}
.panel-title-wrap {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.panel-title {
  font-size: 20px;
  line-height: 1.3;
  font-weight: 700;
  letter-spacing: -.015em;
  color: var(--color-ink);
  text-wrap: balance;
}
.panel-sub {
  font-size: 12px;
  line-height: 1.5;
  color: var(--color-muted);
  text-wrap: pretty;
}
.panel-sub b { font-weight: 700; color: var(--color-ink-2); }
.panel-link {
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 8px 0;
  border: 0;
  background: none;
  font-size: 12px;
  font-weight: 600;
  color: var(--color-primary-700);
  cursor: pointer;
  white-space: nowrap;
  transition: color var(--dur-1);
}
.panel-link:hover { color: var(--color-primary); }

/* ---------- ① 今天的学习旅程 ---------- */
.journey {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.journey-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.6fr) minmax(0, 1fr);
  gap: 16px;
  align-items: stretch;
}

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

/* 02 今日课表：一天里的一串学习站点 */
.day-plan {
  background:
    radial-gradient(320px 200px at 100% 0%, color-mix(in srgb, var(--color-primary) 8%, transparent), transparent 72%),
    linear-gradient(165deg, var(--color-surface) 0%, color-mix(in srgb, var(--color-primary-50) 46%, var(--color-surface)) 100%);
}
.plan-list {
  flex: 1 1 auto;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.plan-item {
  position: relative;
  display: flex;
  align-items: flex-start;
  gap: 16px;
  padding: 8px;
  border-radius: 16px;
  min-width: 0;
}
.plan-item:not(:last-child)::before {
  content: "";
  position: absolute;
  left: 23px;
  top: 40px;
  bottom: -24px;
  width: 2px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--color-primary) 16%, transparent);
  pointer-events: none;
}
.plan-marker {
  flex: none;
  width: 16px;
  height: 16px;
  margin-top: 8px;
  display: grid;
  place-items: center;
  border-radius: 50%;
  border: 2px solid color-mix(in srgb, var(--color-primary) 26%, transparent);
  background: var(--color-surface);
  box-sizing: border-box;
}
.plan-marker i {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--color-primary);
}
.plan-body { flex: 1 1 auto; min-width: 0; }
.plan-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-height: 32px;
}
.plan-time {
  font-size: 12px;
  line-height: 1.5;
  font-weight: 600;
  letter-spacing: .02em;
  color: var(--color-primary-700);
  white-space: nowrap;
}
.plan-title {
  margin-top: 8px;
  font-size: 14px;
  line-height: 1.5;
  font-weight: 600;
  color: var(--color-ink);
  text-wrap: pretty;
}
.plan-item.is-muted .plan-time { color: var(--color-muted); font-weight: 500; }
.plan-item.is-muted .plan-title { color: var(--color-ink-2); font-weight: 500; }
.plan-item.is-muted .plan-marker { border-color: color-mix(in srgb, var(--color-primary) 16%, transparent); }
.plan-item.is-muted .plan-marker i { background: color-mix(in srgb, var(--color-primary) 32%, transparent); }
.plan-item.is-now {
  background: linear-gradient(90deg, color-mix(in srgb, var(--color-accent) 16%, transparent) 0%, transparent 100%);
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--color-accent) 26%, transparent);
}
.plan-item.is-now .plan-marker {
  border-color: var(--color-accent);
  background: var(--color-accent-300);
}
.plan-item.is-now .plan-marker i { background: var(--color-surface); }
.plan-item.is-now .plan-time { color: var(--color-accent-700); }
.plan-item.is-now .plan-title { color: var(--color-ink); font-weight: 700; }

/* 03 今日任务 + 成长足迹 */
.today-row {
  display: grid;
  grid-template-columns: minmax(0, 5fr) minmax(0, 7fr);
  gap: 16px;
  align-items: stretch;
}
.task-panel { background: var(--color-surface); }
.task-summary {
  display: flex;
  align-items: center;
  gap: 16px;
  margin-bottom: 16px;
}
.task-summary-label {
  font-size: 12px;
  color: var(--color-muted);
  white-space: nowrap;
}
.task-track {
  flex: 1 1 auto;
  min-width: 48px;
  height: 8px;
  border-radius: 999px;
  overflow: hidden;
  background: color-mix(in srgb, var(--color-primary) 10%, transparent);
}
.task-track i {
  display: block;
  height: 100%;
  width: calc(var(--v) * 1%);
  border-radius: inherit;
  background: linear-gradient(90deg, var(--color-accent-400) 0%, var(--color-primary-500) 100%);
}
.task-summary-num {
  flex: none;
  font-size: 12px;
  color: var(--color-muted);
  white-space: nowrap;
}
.task-summary-num b {
  font-size: 14px;
  font-weight: 700;
  color: var(--color-primary-700);
}
.task-list {
  flex: 1 1 auto;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.task-row {
  flex: 1 1 auto;
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 16px;
  border-radius: 16px;
  border: 1px solid transparent;
  background: var(--color-surface-2);
  cursor: pointer;
  transition: background var(--dur-1), border-color var(--dur-1);
}
.task-row:hover {
  background: color-mix(in srgb, var(--color-primary) 6%, var(--color-surface));
  border-color: color-mix(in srgb, var(--color-primary) 14%, transparent);
}
.task-row.is-done { background: color-mix(in srgb, var(--color-surface-2) 55%, var(--color-surface)); }
.task-input {
  appearance: none;
  -webkit-appearance: none;
  flex: none;
  width: 24px;
  height: 24px;
  margin: 0;
  display: grid;
  place-items: center;
  border-radius: 8px;
  border: 2px solid color-mix(in srgb, var(--color-primary) 34%, transparent);
  background: var(--color-surface);
  cursor: pointer;
}
.task-input:checked {
  border-color: var(--color-primary);
  background: var(--color-primary);
}
.task-input:checked::after {
  content: "";
  width: 8px;
  height: 12px;
  border-right: 2px solid var(--color-surface);
  border-bottom: 2px solid var(--color-surface);
  transform: rotate(45deg) translate(-1px, -1px);
}
.task-text {
  flex: 1 1 auto;
  min-width: 0;
  font-size: 14px;
  line-height: 1.5;
  color: var(--color-ink);
  overflow-wrap: anywhere;
  text-wrap: pretty;
}
.task-row.is-done .task-text {
  color: var(--color-muted);
  text-decoration: line-through;
  text-decoration-color: color-mix(in srgb, var(--color-muted) 42%, transparent);
}
.task-row .tag { flex: none; }

.growth-panel {
  overflow: hidden;
  border-color: color-mix(in srgb, var(--color-accent) 24%, var(--color-line));
  background:
    radial-gradient(360px 220px at 100% 0%, color-mix(in srgb, var(--color-accent) 24%, transparent), transparent 70%),
    linear-gradient(150deg, color-mix(in srgb, var(--color-accent-50) 78%, var(--color-surface)) 0%, var(--color-surface) 62%);
}
.growth-panel::after {
  content: "";
  position: absolute;
  top: -64px;
  right: 16px;
  width: 160px;
  height: 160px;
  border-radius: 50%;
  border: 1px dashed color-mix(in srgb, var(--color-accent) 44%, transparent);
  pointer-events: none;
}
.growth-metrics {
  flex: 1 1 auto;
  display: flex;
  align-items: center;
  position: relative;
  z-index: 1;
}
.growth-metrics :deep(.metrics) { width: 100%; }
.growth-metrics :deep(.metric) {
  display: grid;
  grid-template-columns: 40px minmax(0, 1fr);
  grid-template-areas:
    "ico value"
    "ico label";
  align-items: center;
  align-content: center;
  column-gap: 8px;
  padding: 8px 16px;
  text-align: left;
}
.growth-metrics :deep(.metric + .metric::before) {
  top: 8px;
  bottom: 8px;
  background: color-mix(in srgb, var(--color-accent-600) 18%, transparent);
}
.growth-metrics :deep(.metric-ico) {
  grid-area: ico;
  width: 40px;
  height: 40px;
  margin: 0;
  border-radius: 16px;
  color: var(--color-primary-700);
  background: var(--color-surface);
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--color-primary) 12%, transparent);
}
.growth-metrics :deep(.metric:nth-child(2) .metric-ico) {
  color: var(--color-accent-700);
  background: color-mix(in srgb, var(--color-accent) 20%, var(--color-surface));
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--color-accent) 28%, transparent);
}
.growth-metrics :deep(.metric:nth-child(3) .metric-ico) {
  color: var(--color-info);
  background: var(--color-info-bg);
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--color-info) 16%, transparent);
}
.growth-metrics :deep(.metric:nth-child(4) .metric-ico) {
  color: var(--color-success);
  background: var(--color-success-bg);
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--color-success) 16%, transparent);
}
.growth-metrics :deep(.metric-value) {
  grid-area: value;
  font-size: 24px;
  font-weight: 700;
  line-height: 1.2;
  letter-spacing: -.02em;
  color: var(--color-ink);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.growth-metrics :deep(.metric-value small) {
  margin-left: 8px;
  font-size: 12px;
  font-weight: 500;
  color: var(--color-muted);
}
.growth-metrics :deep(.metric-label) {
  grid-area: label;
  margin-top: 8px;
  font-size: 12px;
  line-height: 1.4;
  color: var(--color-muted);
  text-align: left;
}

/* ---------- ② 看见你的成长 ---------- */
.growth-zone {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.insight-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 16px;
  align-items: stretch;
}
.insight-panel {
  border-color: color-mix(in srgb, var(--color-accent) 22%, var(--color-line));
  background:
    radial-gradient(300px 200px at 100% 0%, color-mix(in srgb, var(--color-accent) 22%, transparent), transparent 72%),
    linear-gradient(160deg, var(--color-surface) 0%, color-mix(in srgb, var(--color-accent-50) 70%, var(--color-surface)) 100%);
}
.insight-main {
  display: flex;
  align-items: center;
  gap: 16px;
  min-width: 0;
}
.insight-copy {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.trend-label {
  font-size: 12px;
  line-height: 1.4;
  color: var(--color-muted);
}
.trend-value {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 24px;
  line-height: 1.2;
  font-weight: 700;
  letter-spacing: -.02em;
  color: var(--color-success);
}
.insight-text {
  font-size: 14px;
  line-height: 1.6;
  color: var(--color-ink-2);
  text-wrap: pretty;
}
.insight-foot {
  display: flex;
  justify-content: flex-end;
  margin-top: auto;
  padding-top: 8px;
}

.week-panel { background: var(--color-surface); }
.week-avg { flex: none; align-self: center; white-space: nowrap; font-weight: 700; }
.week-body {
  flex: 1 1 auto;
  display: flex;
  flex-direction: column;
  min-height: 200px;
}
.week-body :deep(.bar-chart) {
  flex: 1 1 auto;
  min-height: 200px;
}
.week-body :deep(.bars .bar b) { font-size: 12px; }
.week-body :deep(.bar-labels span) { font-size: 12px; }

.class-panel { display: flex; flex-direction: column; }
.feed-list {
  flex: 1 1 auto;
  display: flex;
  flex-direction: column;
  justify-content: center;
  margin: 0 -8px;
}
.feed-row {
  display: flex;
  align-items: flex-start;
  gap: 16px;
  width: 100%;
  min-width: 0;
  padding: 16px 8px;
  border: 0;
  border-bottom: 1px dashed color-mix(in srgb, var(--color-primary) 14%, transparent);
  border-radius: 0;
  background: none;
  text-align: left;
  cursor: pointer;
  transition: background var(--dur-1);
}
.feed-row:last-child { border-bottom: 0; }
.feed-row:hover { background: color-mix(in srgb, var(--color-primary) 5%, transparent); }
.feed-avatar {
  flex: none;
  width: 40px;
  height: 40px;
  display: grid;
  place-items: center;
  border-radius: 16px;
  font-size: 14px;
  font-weight: 700;
  color: var(--color-primary-700);
  background: linear-gradient(140deg, var(--color-primary-50) 0%, var(--color-primary-100) 100%);
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--color-primary) 12%, transparent);
}
.feed-avatar-1 {
  color: var(--color-accent-700);
  background: linear-gradient(140deg, var(--color-accent-50) 0%, var(--color-accent-100) 100%);
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--color-accent) 20%, transparent);
}
.feed-avatar-2 {
  color: var(--color-info);
  background: linear-gradient(140deg, var(--color-info-bg) 0%, color-mix(in srgb, var(--color-info-bg) 55%, var(--color-surface)) 100%);
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--color-info) 14%, transparent);
}
.feed-main {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.feed-title {
  display: block;
  font-size: 14px;
  line-height: 1.55;
  color: var(--color-ink);
  white-space: normal;
  overflow-wrap: anywhere;
  text-wrap: pretty;
}
.feed-title b { font-weight: 700; color: var(--color-ink); }
.feed-sub {
  display: block;
  font-size: 12px;
  line-height: 1.5;
  color: var(--color-muted);
}
.feed-go {
  flex: none;
  margin-top: 8px;
  color: var(--color-faint);
}

/* ---------- ③ AI 学习助手 ---------- */
.assistant {
  position: relative;
  display: grid;
  grid-template-columns: minmax(0, 1.05fr) minmax(0, .95fr);
  gap: 24px;
  align-items: stretch;
  padding: 24px;
  border-radius: 32px;
  overflow: hidden;
  border: 1px solid color-mix(in srgb, var(--color-primary) 14%, var(--color-line));
  background:
    radial-gradient(520px 260px at 100% 100%, color-mix(in srgb, var(--color-accent) 20%, transparent), transparent 70%),
    linear-gradient(120deg, color-mix(in srgb, var(--color-primary-50) 94%, var(--color-surface)) 0%, var(--color-surface) 52%, color-mix(in srgb, var(--color-primary-50) 72%, var(--color-surface)) 100%);
  box-shadow: 0 24px 48px -36px color-mix(in srgb, var(--color-primary-900) 42%, transparent), var(--shadow-1);
}
.assistant-copy {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 16px;
  min-width: 0;
  padding: 16px 8px 16px 16px;
}
.assistant-head {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 16px;
}
.assistant-badge {
  flex: none;
  width: 48px;
  height: 48px;
  display: grid;
  place-items: center;
  border-radius: 16px;
  color: var(--color-accent-700);
  background: color-mix(in srgb, var(--color-accent) 22%, var(--color-surface));
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--color-accent) 30%, transparent);
}
.assistant-title {
  font-size: 24px;
  line-height: 1.3;
  font-weight: 700;
  letter-spacing: -.02em;
  color: var(--color-primary-900);
  text-wrap: balance;
}
.assistant-online {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  height: 24px;
  padding: 0 8px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 600;
  color: var(--color-success);
  background: var(--color-success-bg);
}
.assistant-online i {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--color-success);
}
.assistant-bubble {
  max-width: 480px;
  padding: 16px 24px;
  border-radius: 24px 24px 24px 8px;
  background: color-mix(in srgb, var(--color-surface) 92%, transparent);
  border: 1px solid color-mix(in srgb, var(--color-primary) 10%, transparent);
  font-size: 14px;
  line-height: 1.7;
  color: var(--color-ink-2);
  box-shadow: 0 16px 32px -28px color-mix(in srgb, var(--color-primary-900) 48%, transparent);
  text-wrap: pretty;
}
.assistant-cta {
  height: 48px;
  padding: 0 24px;
  gap: 8px;
  font-size: 14px;
  font-weight: 600;
}
.assistant-art {
  position: relative;
  min-height: 240px;
  overflow: hidden;
  border-radius: 24px;
  background-color: var(--color-primary-100);
  background-size: cover;
  background-position: center bottom;
  background-repeat: no-repeat;
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--color-surface) 70%, transparent);
}
.assistant-cat {
  position: absolute;
  right: 16px;
  bottom: 8px;
  width: 160px;
  height: 160px;
  object-fit: cover;
  border-radius: 50%;
  border: 4px solid var(--color-surface);
  background: var(--color-accent-50);
  box-shadow: 0 16px 32px -16px color-mix(in srgb, var(--color-primary-900) 65%, transparent);
}

/* ---------- 响应式 ---------- */
@media (max-width: 1200px) {
  .course-feature { grid-template-columns: minmax(0, 1fr) 192px; padding: 24px; column-gap: 24px; }
  .course-art { width: 192px; padding: 8px 8px 16px; }
}
@media (max-width: 1024px) {
  .today-row { grid-template-columns: minmax(0, 1fr); }
  .insight-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .class-panel { grid-column: 1 / -1; }
}
@media (max-width: 900px) {
  .journey-grid { grid-template-columns: minmax(0, 1fr); }
  .zone-trail { display: none; }
  .feed-list { justify-content: flex-start; }
}
@media (max-width: 768px) {
  .view { gap: 16px; }
  .zone-head { align-items: flex-start; gap: 8px; }
  .zone-title { font-size: 24px; }
  .zone-note { font-size: 14px; }
  .panel { padding: 16px; border-radius: 24px; }
  .panel-head { gap: 16px; margin-bottom: 16px; }
  .panel-ico { width: 40px; height: 40px; border-radius: 16px; }
  .panel-title-wrap { gap: 8px; }
  .panel-title { font-size: 20px; }
  .panel-sub { font-size: 12px; }
  .panel-link { padding: 8px 0; font-size: 12px; }

  .journey { gap: 16px; }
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

  .day-plan { padding: 16px; border-radius: 24px; }
  .plan-item { padding: 8px; gap: 16px; }
  .plan-time { font-size: 12px; }
  .plan-title { font-size: 14px; }

  .today-row { gap: 16px; }
  .task-panel { padding: 16px; border-radius: 24px; }
  .task-summary { gap: 8px; }
  .task-row { padding: 16px; gap: 16px; }
  .task-text { font-size: 14px; }
  .growth-panel { padding: 16px; }
  .growth-metrics :deep(.metric) { padding: 8px; column-gap: 8px; }
  .growth-metrics :deep(.metric-ico) { width: 40px; height: 40px; }
  .growth-metrics :deep(.metric-value) { font-size: 24px; }
  .growth-metrics :deep(.metric-value small) { margin-left: 8px; }

  .insight-grid { grid-template-columns: minmax(0, 1fr); gap: 16px; }
  .class-panel { grid-column: auto; }
  .insight-main { gap: 16px; }
  .insight-foot { padding-top: 8px; }
  .week-avg { align-self: flex-start; }
  .feed-title { font-size: 14px; }

  .assistant { grid-template-columns: minmax(0, 1fr); gap: 16px; padding: 16px; border-radius: 28px; }
  .assistant-copy { padding: 8px 8px 0; gap: 16px; }
  .assistant-title { font-size: 24px; }
  .assistant-bubble { max-width: none; padding: 16px; font-size: 14px; }
  .assistant-cta { height: 48px; padding: 0 24px; }
  .assistant-art { min-height: 176px; }
  .assistant-cat { right: 8px; bottom: 8px; width: 112px; height: 112px; }
}

/* ---------- 减少动效：入场与悬停全停 ---------- */
@media (prefers-reduced-motion: reduce) {
  .view > * { animation: none !important; }
  .task-row, .feed-row, .panel-link { transition: none !important; }
}
:global(html[data-motion="off"]) .view > * { animation: none !important; }
:global(html[data-motion="off"]) .task-row,
:global(html[data-motion="off"]) .feed-row,
:global(html[data-motion="off"]) .panel-link { transition: none !important; }
</style>
