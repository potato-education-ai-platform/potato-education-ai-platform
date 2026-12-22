<script setup lang="ts">
import Icon from '@/components/common/Icon.vue'
import StatCard from '@/components/common/StatCard.vue'

defineProps<{
  data: any
  todos: any[]
}>()

const emit = defineEmits<{
  (e: 'navigate', route: string): void
  (e: 'leave'): void
}>()

function quickClick(t: any) {
  if (t.kind === 'dialog') emit('leave')
  else if (t.route) emit('navigate', t.route)
}

defineOptions({ name: 'parent-home-HomeDetail' })
</script>

<template>
  <div id="pf-detail" class="pf-detail pf-home-detail">
    <section class="stats pf-stats" aria-label="本周学习概览">
      <StatCard v-for="(s, i) in data.stats" :key="s.label" :item="s" class="num" :class="'pf-stat-' + i" />
    </section>

    <section class="pf-cols">
      <div class="pf-col">
        <!-- 今日课程与考勤 -->
        <div class="card pf-panel">
          <div class="card-head pf-panel-head">
            <span class="pf-panel-ico" aria-hidden="true"><Icon name="calendar" :size="20" /></span>
            <h3>今日课程与考勤</h3>
            <button class="pf-text-link" type="button" @click="emit('navigate', '/parent/schedule')">
              查看详情<Icon name="chev-r" :size="14" />
            </button>
          </div>
          <div class="card-body pf-panel-body">
            <ol class="pf-timeline">
              <li v-for="(it, i) in data.todayTimeline" :key="i" class="pf-tl" :class="{ 'is-muted': it.muted }">
                <span class="pf-tl-dot" aria-hidden="true">
                  <Icon v-if="!it.muted" name="check" :size="12" />
                </span>
                <div class="pf-tl-main">
                  <div class="pf-tl-top">
                    <span class="pf-tl-time num">{{ it.time }}</span>
                    <span v-if="it.tag" class="tag num" :class="it.tag.tone ? 'tag-' + it.tag.tone : ''">{{ it.tag.text }}</span>
                  </div>
                  <div class="pf-tl-title num">{{ it.title }}</div>
                </div>
              </li>
            </ol>
          </div>
        </div>

        <!-- 近期作业与成绩动态 -->
        <div class="card pf-panel">
          <div class="card-head pf-panel-head">
            <span class="pf-panel-ico" aria-hidden="true"><Icon name="clipboard" :size="20" /></span>
            <h3>近期作业与成绩动态</h3>
            <button class="pf-text-link" type="button" @click="emit('navigate', '/parent/report')">
              查看全部<Icon name="chev-r" :size="14" />
            </button>
          </div>
          <div class="pf-feed">
            <button v-for="row in data.homeworkFeed" :key="row.id" class="pf-feed-row" type="button" @click="emit('navigate', '/parent/report')">
              <span class="pf-feed-ico" aria-hidden="true"><Icon name="pen" :size="16" /></span>
              <span class="pf-feed-main">
                <span class="pf-feed-title num">{{ row.title }}</span>
                <span class="pf-feed-sub num">{{ row.sub }}</span>
              </span>
              <span v-if="row.tag" class="tag num" :class="row.tag.tone ? 'tag-' + row.tag.tone : ''">{{ row.tag.text }}</span>
            </button>
          </div>
        </div>
      </div>

      <div class="pf-col pf-col--side">
        <!-- 待办提醒 -->
        <div class="card pf-panel">
          <div class="card-head pf-panel-head">
            <span class="pf-panel-ico pf-panel-ico--warm" aria-hidden="true"><Icon name="bell" :size="20" /></span>
            <h3>待办提醒</h3>
            <span class="pf-count num" :aria-label="'共 ' + todos.length + ' 项待办'">{{ todos.length }}</span>
          </div>
          <div class="pf-todos">
            <button v-for="t in todos" :key="t.id" class="pf-todo-row" type="button" @click="t.route ? emit('navigate', t.route) : undefined">
              <span class="pf-todo-mark" aria-hidden="true" />
              <span class="pf-todo-label num">{{ t.label }}</span>
              <span v-if="t.tag" class="tag num" :class="'tag-' + t.tag.tone">{{ t.tag.text }}</span>
            </button>
          </div>
        </div>

        <!-- 快捷入口 -->
        <div class="card pf-panel">
          <div class="card-head pf-panel-head">
            <span class="pf-panel-ico" aria-hidden="true"><Icon name="grid" :size="20" /></span>
            <h3>快捷入口</h3>
          </div>
          <div class="card-body pf-panel-body">
            <div class="pf-quick">
              <button v-for="t in data.quickEntries" :key="t.key" class="pf-quick-tile" type="button" @click="quickClick(t)">
                <span class="pf-quick-ico" aria-hidden="true"><Icon :name="t.icon" :size="20" /></span>
                <b>{{ t.label }}</b>
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
/* ---------- 展开后的明细 ---------- */
.pf-detail { margin-top: 24px; }
.pf-home-detail .pf-stats { gap: 16px; }
.pf-home-detail .pf-stats :deep(.stat) {
  align-items: center;
  gap: 16px;
  padding: 16px 24px;
  border-radius: 20px;
  border-color: color-mix(in srgb, var(--color-primary) 8%, var(--color-line));
  background: linear-gradient(160deg, var(--color-surface) 0%, color-mix(in srgb, var(--color-primary) 4%, var(--color-surface)) 100%);
}
.pf-home-detail .pf-stats :deep(.stat-ico) {
  width: 48px;
  height: 48px;
  border-radius: 16px;
  color: var(--color-primary);
  background: color-mix(in srgb, var(--color-primary) 10%, var(--color-surface));
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--color-primary) 10%, transparent);
}
.pf-home-detail .pf-stats :deep(.pf-stat-1 .stat-ico) {
  color: var(--color-success);
  background: color-mix(in srgb, var(--color-success) 10%, var(--color-surface));
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--color-success) 14%, transparent);
}
.pf-home-detail .pf-stats :deep(.pf-stat-2 .stat-ico) {
  color: var(--color-accent-700);
  background: color-mix(in srgb, var(--color-accent) 16%, var(--color-surface));
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--color-accent) 20%, transparent);
}
.pf-home-detail .pf-stats :deep(.pf-stat-3 .stat-ico) {
  color: var(--color-info);
  background: color-mix(in srgb, var(--color-info) 10%, var(--color-surface));
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--color-info) 14%, transparent);
}
.pf-home-detail .pf-stats :deep(.stat-label) { font-size: 12px; color: var(--color-muted); }
.pf-home-detail .pf-stats :deep(.stat-value) {
  font-size: 24px;
  font-weight: 700;
  color: var(--color-ink);
  margin-top: 8px;
  letter-spacing: -.01em;
}
.pf-home-detail .pf-stats :deep(.stat-value small) { font-size: 12px; color: var(--color-muted); margin-left: 8px; }

.pf-cols {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 360px;
  gap: 16px;
  align-items: start;
  margin-top: 16px;
}
.pf-col { display: flex; flex-direction: column; gap: 16px; min-width: 0; }
.card.pf-panel {
  border-radius: 20px;
  border-color: color-mix(in srgb, var(--color-primary) 8%, var(--color-line));
  background: var(--color-surface);
  box-shadow:
    0 1px 2px color-mix(in srgb, var(--color-primary-900) 4%, transparent),
    0 18px 36px -30px color-mix(in srgb, var(--color-primary-900) 26%, transparent);
  overflow: hidden;
}
.card.pf-panel .pf-panel-head {
  display: flex;
  align-items: center;
  flex-wrap: nowrap;
  gap: 8px;
  padding: 16px 24px;
  border-bottom: 1px solid color-mix(in srgb, var(--color-primary) 8%, var(--color-line));
}
.pf-panel-ico {
  width: 32px;
  height: 32px;
  border-radius: 12px;
  display: inline-grid;
  place-items: center;
  flex-shrink: 0;
  color: var(--color-primary);
  background: color-mix(in srgb, var(--color-primary) 9%, var(--color-surface));
}
.pf-panel-ico--warm { color: var(--color-accent-700); background: color-mix(in srgb, var(--color-accent) 16%, var(--color-surface)); }
.pf-panel-head h3 {
  font-size: 20px;
  font-weight: 700;
  line-height: 1.4;
  letter-spacing: -.01em;
  color: var(--color-ink);
  min-width: 0;
}
.pf-text-link {
  margin-left: auto;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 32px;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--color-muted);
  font-size: 14px;
  font-weight: 500;
  white-space: nowrap;
  cursor: pointer;
  border-radius: 8px;
  transition: color var(--dur-1);
}
.pf-text-link:hover { color: var(--color-primary); }
.pf-home-detail .pf-panel-body { padding: 24px; }

/* 今日课程：一条轻盈的成长时间线 */
.pf-timeline { position: relative; display: flex; flex-direction: column; gap: 24px; margin: 0; padding: 0; }
.pf-timeline::before {
  content: "";
  position: absolute;
  left: 15px;
  top: 16px;
  bottom: 16px;
  width: 2px;
  border-radius: 2px;
  background: linear-gradient(180deg, color-mix(in srgb, var(--color-primary) 26%, transparent), color-mix(in srgb, var(--color-line-2) 80%, transparent));
}
.pf-tl { position: relative; display: flex; align-items: flex-start; gap: 16px; min-width: 0; }
.pf-tl-dot {
  position: relative;
  z-index: 1;
  display: inline-grid;
  place-items: center;
  width: 32px;
  height: 32px;
  border-radius: 50%;
  flex-shrink: 0;
  color: var(--color-success);
  background: color-mix(in srgb, var(--color-success-bg) 88%, var(--color-surface));
  box-shadow: 0 0 0 4px var(--color-surface);
}
.pf-tl.is-muted .pf-tl-dot {
  color: var(--color-muted);
  background: var(--color-surface-3);
}
.pf-tl.is-muted .pf-tl-dot::after {
  content: "";
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--color-faint);
  opacity: .55;
}
.pf-tl-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 8px; padding-top: 0; }
.pf-tl-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
.pf-tl-time { font-size: 12px; line-height: 1.5; color: var(--color-muted); letter-spacing: .01em; }
.pf-tl-title {
  font-size: 14px;
  font-weight: 600;
  line-height: 1.55;
  color: var(--color-ink);
}
.pf-tl.is-muted .pf-tl-title { color: var(--color-ink-2); }

/* 作业动态 */
.pf-feed { display: flex; flex-direction: column; padding: 8px; }
.pf-feed-row {
  display: flex;
  align-items: center;
  gap: 16px;
  width: 100%;
  min-height: 64px;
  padding: 16px;
  border: 0;
  border-radius: 16px;
  background: transparent;
  text-align: left;
  font: inherit;
  color: var(--color-ink);
  cursor: pointer;
  transition: background var(--dur-1);
}
.pf-feed-row:hover { background: color-mix(in srgb, var(--color-primary) 5%, var(--color-surface-2)); }
.pf-feed-row + .pf-feed-row { border-top: 1px solid color-mix(in srgb, var(--color-primary) 7%, var(--color-line)); border-top-left-radius: 0; border-top-right-radius: 0; }
.pf-feed-ico {
  width: 36px;
  height: 36px;
  border-radius: 12px;
  display: inline-grid;
  place-items: center;
  flex-shrink: 0;
  color: var(--color-primary);
  background: color-mix(in srgb, var(--color-primary) 8%, var(--color-surface));
}
.pf-feed-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 8px; }
.pf-feed-title { font-size: 14px; font-weight: 600; line-height: 1.45; color: var(--color-ink); overflow-wrap: anywhere; }
.pf-feed-sub { font-size: 12px; line-height: 1.4; color: var(--color-muted); }
.pf-feed-row .tag { flex-shrink: 0; }

/* 待办提醒 */
.pf-count {
  margin-left: auto;
  min-width: 32px;
  height: 32px;
  padding: 0 8px;
  border-radius: 999px;
  display: inline-grid;
  place-items: center;
  font-size: 14px;
  font-weight: 700;
  color: var(--color-accent-700);
  background: color-mix(in srgb, var(--color-accent) 16%, var(--color-surface));
}
.pf-todos { display: flex; flex-direction: column; padding: 8px; }
.pf-todo-row {
  display: grid;
  grid-template-columns: 16px minmax(0, 1fr) auto;
  align-items: start;
  gap: 8px;
  width: 100%;
  padding: 16px;
  border: 0;
  border-radius: 16px;
  background: transparent;
  text-align: left;
  font: inherit;
  color: var(--color-ink);
  cursor: pointer;
  transition: background var(--dur-1);
}
.pf-todo-row:hover { background: color-mix(in srgb, var(--color-accent) 8%, var(--color-surface-2)); }
.pf-todo-mark {
  width: 8px;
  height: 8px;
  margin-top: 8px;
  border-radius: 50%;
  background: var(--color-accent);
  box-shadow: 0 0 0 4px color-mix(in srgb, var(--color-accent) 16%, transparent);
}
.pf-todo-label {
  font-size: 14px;
  line-height: 1.65;
  color: var(--color-ink-2);
  overflow-wrap: anywhere;
}
.pf-todo-row .tag { margin-top: 0; align-self: start; flex-shrink: 0; }

/* 快捷入口 */
.pf-quick { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
.pf-quick-tile {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 104px;
  padding: 16px 8px;
  border: 1px solid color-mix(in srgb, var(--color-primary) 8%, var(--color-line));
  border-radius: 16px;
  background: color-mix(in srgb, var(--color-primary) 3%, var(--color-surface));
  color: var(--color-ink);
  font: inherit;
  cursor: pointer;
  transition: transform var(--dur-2) var(--ease-out), border-color var(--dur-1), background var(--dur-1), box-shadow var(--dur-2);
}
.pf-quick-tile:hover {
  transform: translateY(-2px);
  border-color: color-mix(in srgb, var(--color-primary) 24%, transparent);
  background: var(--color-surface);
  box-shadow: 0 12px 24px -20px color-mix(in srgb, var(--color-primary-900) 40%, transparent);
}
.pf-quick-ico {
  width: 40px;
  height: 40px;
  border-radius: 14px;
  display: inline-grid;
  place-items: center;
  color: var(--color-primary);
  background: color-mix(in srgb, var(--color-primary) 10%, var(--color-surface));
}
.pf-quick-tile:nth-child(2) .pf-quick-ico {
  color: var(--color-accent-700);
  background: color-mix(in srgb, var(--color-accent) 16%, var(--color-surface));
}
.pf-quick-tile:nth-child(3) .pf-quick-ico {
  color: var(--color-success);
  background: color-mix(in srgb, var(--color-success) 10%, var(--color-surface));
}
.pf-quick-tile b { font-size: 14px; font-weight: 600; line-height: 1.3; white-space: nowrap; }

@media (max-width: 1024px) {
  .pf-cols { grid-template-columns: minmax(0, 1fr); }
  .pf-col--side { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); align-items: start; }
}
@media (max-width: 768px) {
  .pf-stats.stats { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; }
  .pf-home-detail .pf-stats :deep(.stat) { padding: 16px; gap: 8px; align-items: center; }
  .pf-home-detail .pf-stats :deep(.stat > div) { min-width: 0; flex: 1; }
  .pf-home-detail .pf-stats :deep(.stat-ico) { width: 40px; height: 40px; border-radius: 14px; }
  .pf-home-detail .pf-stats :deep(.stat-value) { font-size: 20px; margin-top: 8px; white-space: normal; }
  .pf-home-detail .pf-stats :deep(.stat-value small) { margin-left: 8px; }
  .pf-col--side { display: flex; }
  .pf-cols { margin-top: 8px; }
  .card.pf-panel .pf-panel-head { padding: 16px; }
  .pf-home-detail .pf-panel-body { padding: 16px; }
  .pf-feed { padding: 8px; }
  .pf-feed-row { padding: 16px 8px; gap: 8px; }
  .pf-todos { padding: 8px; }
  .pf-todo-row { padding: 16px 8px; gap: 8px; }
}
@media (prefers-reduced-motion: reduce) {
  .pf-home-detail *,
  .pf-home-detail *::before,
  .pf-home-detail *::after { animation: none !important; transition: none !important; }
  .pf-quick-tile:hover { transform: none !important; }
}
:global(html[data-motion="off"]) .pf-home-detail *,
:global(html[data-motion="off"]) .pf-home-detail *::before,
:global(html[data-motion="off"]) .pf-home-detail *::after { animation: none !important; transition: none !important; }
:global(html[data-motion="off"]) .pf-quick-tile:hover { transform: none !important; }
</style>
