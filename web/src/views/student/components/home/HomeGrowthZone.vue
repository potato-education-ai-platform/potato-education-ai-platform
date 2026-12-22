<script setup lang="ts">
import { useRouter } from 'vue-router'
import Icon from '@/components/common/Icon.vue'
import DonutChart from '@/components/charts/DonutChart.vue'
import BarChart from '@/components/charts/BarChart.vue'
import MascotArt from '@/components/art/MascotArt.vue'

// 学生首页「看见你的成长」区块（从 HomeView 拆出）：AI 洞察 / 近 7 天学习时长 / 班级动态
const props = defineProps<{ data: any }>()
const router = useRouter()

// 班级动态：把「李同学 完成了…」拆成可加粗的姓名与正文，正文允许自然换行，不做省略裁切
function feedName(title: string) {
  const s = String(title || '')
  const cut = s.indexOf(' ')
  if (cut <= 0) return { name: '', rest: s }
  return { name: s.slice(0, cut), rest: s.slice(cut + 1) }
}

defineOptions({ name: 'student-home-HomeGrowthZone' })
</script>

<template>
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


</template>

<style scoped>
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


@media (max-width: 1024px) {
  .insight-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .class-panel { grid-column: 1 / -1; }
}
@media (max-width: 900px) {
  .feed-list { justify-content: flex-start; }
}
@media (max-width: 768px) {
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
  .insight-grid { grid-template-columns: minmax(0, 1fr); gap: 16px; }
  .class-panel { grid-column: auto; }
  .insight-main { gap: 16px; }
  .insight-foot { padding-top: 8px; }
  .week-avg { align-self: flex-start; }
  .feed-title { font-size: 14px; }
}
@media (prefers-reduced-motion: reduce) {
  .feed-row { transition: none !important; }
}
:global(html[data-motion="off"]) .feed-row { transition: none !important; }

</style>
