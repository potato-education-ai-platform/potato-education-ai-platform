<script setup lang="ts">
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { useAsync } from '@/composables/useAsync'
import { useSession } from '@/stores/session'
import { deriveStreakDays } from '@/utils/homeData'
import PageHeader from '@/components/common/PageHeader.vue'
import HomeHero from '@/components/shell/HomeHero.vue'
import MetricGroup from '@/components/common/MetricGroup.vue'
import AlertBar from '@/components/common/AlertBar.vue'
import Icon from '@/components/common/Icon.vue'
import HomeCourseCarousel from './components/home/HomeCourseCarousel.vue'
import HomeGrowthZone from './components/home/HomeGrowthZone.vue'
import HomeAssistant from './components/home/HomeAssistant.vue'

const router = useRouter()
const session = useSession()
const { data, loading, error, reload } = useAsync<any>('/v1/bff/student/home')

function toggleTask(t: any) {
  t.done = !t.done
}

// 连续学习：取接口 metrics 中「连续学习」的数值（兼容 data.streak 兜底）；无有效值时不渲染徽章
const streakDays = computed<number | null>(function () {
  return deriveStreakDays(data.value)
})
const scheduleItems = computed<any[]>(function () {
  const list = data.value && data.value.schedule
  return Array.isArray(list) ? list : []
})
const taskItems = computed<any[]>(function () {
  const list = data.value && data.value.tasks
  return Array.isArray(list) ? list : []
})

// 今日任务进度：由现有 tasks 的 done 状态推导，勾选后即时更新（不改数据源）
const taskTotal = computed(function () {
  return taskItems.value.length
})
const taskDone = computed(function () {
  return taskItems.value.filter(function (t: any) { return t && t.done }).length
})
const taskPercent = computed(function () {
  return taskTotal.value > 0 ? Math.round((taskDone.value / taskTotal.value) * 100) : 0
})

defineOptions({ name: 'student-home-HomeView' })
</script>

<template>
  <div class="view home-view">
    <HomeHero />
    <PageHeader :title="'你好，' + session.user.name + '！'" subtitle="今天也要加油学习哦～" hero hero-theme="campus">
      <template #icon>
        <Icon name="sprout" :size="24" style="color: var(--color-primary)" />
      </template>
      <template #actions>
        <span v-if="streakDays !== null" class="tag tag-warn streak-tag">
          <Icon name="flame" :size="16" /><span>连续学习 <b class="num">{{ streakDays }}</b> 天</span>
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
          <HomeCourseCarousel :data="data" />

          <!-- 02 今日课表 -->
          <aside class="panel day-plan" aria-labelledby="home-plan-title">
            <header class="panel-head">
              <span class="panel-ico"><Icon name="calendar" :size="20" /></span>
              <div class="panel-title-wrap">
                <h3 id="home-plan-title" class="panel-title">今日课表</h3>
                <p v-if="scheduleItems.length" class="panel-sub">跟着节奏走，今天有 <b class="num">{{ scheduleItems.length }}</b> 节课</p>
                <p v-else class="panel-sub">今天没有课程安排，先看看之后的课表吧。</p>
              </div>
              <button class="panel-link" type="button" @click="router.push('/student/schedule')">查看全部<Icon name="chev-r" :size="16" /></button>
            </header>
            <ol v-if="scheduleItems.length" class="plan-list">
              <li
                v-for="(it, i) in scheduleItems"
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
            <p v-else class="panel-empty">今天没有课表安排，可以先预习或复习一下。</p>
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
            <div v-if="taskItems.length" class="task-list">
              <label v-for="t in taskItems" :key="t.id" class="task-row" :class="{ 'is-done': t.done }">
                <input class="task-input" type="checkbox" :checked="t.done" @change="toggleTask(t)" />
                <span class="task-text">{{ t.label }}</span>
                <span class="tag" :class="'tag-' + t.tag.tone">{{ t.tag.text }}</span>
              </label>
            </div>
            <p v-else class="panel-empty">今天没有待办任务，可以复习一下今天学过的内容。</p>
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

      <HomeGrowthZone :data="data" />

      <HomeAssistant :data="data" />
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
.panel-empty {
  flex: 1 1 auto;
  display: flex;
  align-items: center;
  justify-content: center;
  margin: 0;
  padding: 24px 16px;
  border-radius: 16px;
  border: 1px dashed color-mix(in srgb, var(--color-primary) 22%, transparent);
  background: color-mix(in srgb, var(--color-primary) 3%, var(--color-surface));
  font-size: 14px;
  line-height: 1.6;
  color: var(--color-muted);
  text-align: center;
  text-wrap: pretty;
}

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

/* ---------- 响应式 ---------- */
@media (max-width: 1024px) {
  .today-row { grid-template-columns: minmax(0, 1fr); }
}
@media (max-width: 900px) {
  .journey-grid { grid-template-columns: minmax(0, 1fr); }
  .zone-trail { display: none; }
}
@media (max-width: 768px) {
  /* 5.2 手机端：问候置顶 → 压低后的轮播 → 今日任务上移 → 今日课程 / 课表 */
  .home-view { gap: 16px; }
  .home-view > :deep(.page-head) { order: 1; margin-bottom: 0; }
  .home-view > :deep(.hero-carousel) { order: 2; }
  .home-view > * { order: 3; }
  /* 轮播压低：隐藏插图与副标题，保留标题、CTA 与切换控件 */
  .home-view > :deep(.hero-carousel .hc-visual) { display: none; }
  .home-view > :deep(.hero-carousel .hc-sub) { display: none; }
  .home-view > :deep(.hero-carousel .hc-slide) { padding: 16px 0 12px; }
  .home-view > :deep(.hero-carousel .hc-inner) { gap: 8px; grid-template-columns: minmax(0, 1fr); }
  .home-view > :deep(.hero-carousel .hc-title) { font-size: 20px; line-height: 1.25; margin-top: 8px; }
  .home-view > :deep(.hero-carousel .hc-cta) { height: 40px; margin-top: 12px; }
  .home-view > :deep(.hero-carousel .hc-controls) { height: 44px; }
  /* 今日任务上移到今日课程 / 课表之前：把两层栅格容器打平为纵向流，用 order 重排 */
  .journey-grid, .today-row { display: contents; }
  .journey > .zone-head { order: 1; }
  .journey .task-panel { order: 2; }
  .journey .course-feature { order: 3; }
  .journey .day-plan { order: 4; }
  .journey .growth-panel { order: 5; }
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

}

/* ---------- 减少动效：入场与悬停全停 ---------- */
@media (prefers-reduced-motion: reduce) {
  .view > * { animation: none !important; }
  .task-row, .panel-link { transition: none !important; }
}
:global(html[data-motion="off"]) .view > * { animation: none !important; }
:global(html[data-motion="off"]) .task-row,
:global(html[data-motion="off"]) .panel-link { transition: none !important; }
</style>
