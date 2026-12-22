<script setup lang="ts">
import Icon from '@/components/common/Icon.vue'
import AiAvatar from '@/components/art/AiAvatar.vue'

defineProps<{
  conclusions: any[]
  downLinks: any[]
  detailOpen: boolean
}>()

const emit = defineEmits<{ (e: 'toggle'): void; (e: 'navigate', route: string): void }>()

// 结论卡图标：仅做视觉识别，不改变结论口径
const conclusionIcons: Record<string, string> = { attend: 'check-circle', homework: 'clipboard', ai: 'sparkles' }

defineOptions({ name: 'parent-home-HomeFold' })
</script>

<template>
  <div class="pf-home-fold">
    <!-- 首屏：只有 3 条核心结论，图表与明细不进首屏 -->
    <section class="pf-fold" aria-label="今日核心结论">
      <div class="pf-sec-head">
        <div class="pf-sec-title-wrap">
          <span class="pf-sec-mark" aria-hidden="true"><Icon name="sparkles" :size="16" /></span>
          <h2 class="pf-sec-title">今天，先看这三件事</h2>
        </div>
        <p class="pf-sec-note">出勤、作业与 AI 简报，一眼了解</p>
      </div>

      <div class="pf-conclusions">
        <article v-for="c in conclusions" :key="c.key" class="card pf-c" :class="['pf-c--' + c.key, 'pf-c--' + c.tone]">
          <div class="card-body pf-c-body">
            <div class="pf-c-top">
              <span class="pf-c-id">
                <span class="pf-c-ico" aria-hidden="true"><Icon :name="conclusionIcons[c.key] || 'check-circle'" :size="20" /></span>
                <span class="pf-c-label">{{ c.label }}</span>
              </span>
              <span class="tag num" :class="'tag-' + c.tone">{{ c.tag }}</span>
            </div>

            <template v-if="c.key === 'ai'">
              <div class="pf-c-brief">
                <AiAvatar :size="48" />
                <p class="pf-c-text pf-c-text--brief num">{{ c.text }}</p>
              </div>
            </template>
            <template v-else>
              <div class="pf-c-figure">
                <b class="num pf-c-value">{{ c.value }}</b>
                <span class="pf-c-rule" aria-hidden="true" />
              </div>
              <p class="pf-c-text num">{{ c.text }}</p>
            </template>

            <button class="pf-c-link" type="button" @click="emit('navigate', c.route)">
              <span>{{ c.action }}</span>
              <Icon name="chev-r" :size="14" />
            </button>
          </div>
        </article>
      </div>
    </section>

    <div class="pf-more">
      <button class="btn pf-toggle" type="button" :aria-expanded="detailOpen" aria-controls="pf-detail" @click="emit('toggle')">
        <Icon :name="detailOpen ? 'chev-u' : 'chev-d'" :size="16" />
        {{ detailOpen ? '收起明细' : '展开全部明细' }}
      </button>
      <p class="pf-more-note">学习时长、今日课表、作业动态与待办提醒，都在这里</p>
    </div>

    <nav class="pf-down" aria-label="更多成长视角">
      <div class="pf-sec-head pf-sec-head--tight">
        <h2 class="pf-sec-title">继续了解</h2>
        <p class="pf-sec-note">成长不只看一页，这些地方也记录着</p>
      </div>
      <button v-for="l in downLinks" :key="l.route" class="pf-down-link" type="button" @click="emit('navigate', l.route)">
        <span class="pf-down-ico" aria-hidden="true"><Icon :name="l.icon" :size="20" /></span>
        <span class="pf-down-text">
          <span class="pf-down-label">{{ l.label }}</span>
          <span class="pf-down-note">{{ l.note }}</span>
        </span>
        <Icon class="pf-down-arrow" name="chev-r" :size="16" />
      </button>
    </nav>
  </div>
</template>

<style scoped>
/* 区块标题 */
.pf-sec-head {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 8px 16px;
  margin-bottom: 16px;
}
.pf-sec-head--tight { margin-bottom: 8px; }
.pf-sec-title-wrap { display: inline-flex; align-items: center; gap: 8px; min-width: 0; }
.pf-sec-mark {
  display: inline-grid;
  place-items: center;
  width: 32px;
  height: 32px;
  border-radius: 50%;
  color: var(--color-accent-700);
  background: color-mix(in srgb, var(--color-accent) 18%, transparent);
  flex-shrink: 0;
}
.pf-sec-title {
  font-size: 20px;
  font-weight: 700;
  line-height: 1.4;
  letter-spacing: -.01em;
  color: var(--color-ink);
}
.pf-sec-note {
  font-size: 12px;
  line-height: 1.6;
  color: var(--color-muted);
}

/* 三条核心结论：三种不同的叙述节奏 */
.pf-conclusions {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 16px;
}
.card.pf-c {
  position: relative;
  overflow: hidden;
  border-radius: 20px;
  border-color: color-mix(in srgb, var(--color-primary) 9%, var(--color-line));
  background:
    linear-gradient(165deg, color-mix(in srgb, var(--color-primary) 5%, var(--color-surface)) 0%, var(--color-surface) 46%);
  box-shadow:
    0 1px 2px color-mix(in srgb, var(--color-primary-900) 4%, transparent),
    0 20px 40px -30px color-mix(in srgb, var(--color-primary-900) 26%, transparent);
  transition: transform var(--dur-2) var(--ease-out), box-shadow var(--dur-2) var(--ease-out);
}
.card.pf-c:hover {
  transform: translateY(-2px);
  box-shadow:
    0 1px 2px color-mix(in srgb, var(--color-primary-900) 5%, transparent),
    0 24px 44px -28px color-mix(in srgb, var(--color-primary-900) 30%, transparent);
}
.card.pf-c::before {
  content: "";
  position: absolute;
  inset: 0 0 auto 0;
  height: 4px;
  background: linear-gradient(90deg, var(--color-primary), color-mix(in srgb, var(--color-primary) 0%, transparent));
  opacity: .8;
}
.card.pf-c--homework {
  border-color: color-mix(in srgb, var(--color-accent) 22%, var(--color-line));
  background:
    linear-gradient(165deg, color-mix(in srgb, var(--color-accent) 8%, var(--color-surface)) 0%, var(--color-surface) 48%);
}
.card.pf-c--homework::before {
  background: linear-gradient(90deg, var(--color-accent), color-mix(in srgb, var(--color-accent) 0%, transparent));
}
.card.pf-c--ai {
  border-color: color-mix(in srgb, var(--color-primary) 16%, var(--color-line));
  background:
    radial-gradient(260px 160px at 100% 0%, color-mix(in srgb, var(--color-accent) 16%, transparent), transparent 72%),
    linear-gradient(140deg, color-mix(in srgb, var(--color-primary-50) 78%, var(--color-surface)) 0%, var(--color-surface) 62%);
}
.card.pf-c--ai::before {
  background: linear-gradient(90deg, var(--color-primary) 0%, var(--color-accent) 100%);
}
.pf-c-body {
  display: flex;
  flex-direction: column;
  gap: 16px;
  height: 100%;
  padding: 24px;
}
.pf-c-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.pf-c-id { display: inline-flex; align-items: center; gap: 8px; min-width: 0; }
.pf-c-ico {
  width: 40px;
  height: 40px;
  border-radius: 14px;
  display: inline-grid;
  place-items: center;
  flex-shrink: 0;
  color: var(--color-primary);
  background: color-mix(in srgb, var(--color-primary) 10%, var(--color-surface));
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--color-primary) 10%, transparent);
}
.pf-c--homework .pf-c-ico {
  color: var(--color-accent-700);
  background: color-mix(in srgb, var(--color-accent) 16%, var(--color-surface));
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--color-accent) 22%, transparent);
}
.pf-c--ai .pf-c-ico {
  color: var(--color-primary-700);
  background: linear-gradient(140deg, var(--color-primary-50), color-mix(in srgb, var(--color-accent) 18%, var(--color-surface)));
}
.pf-c-label {
  font-size: 14px;
  font-weight: 700;
  color: var(--color-ink);
  letter-spacing: .01em;
}
.pf-c-figure { display: flex; align-items: center; gap: 16px; }
.pf-c-value {
  font-size: 24px;
  font-weight: 700;
  line-height: 1.25;
  letter-spacing: -.02em;
  color: var(--color-ink);
  white-space: nowrap;
}
.pf-c-rule {
  flex: 1;
  height: 1px;
  background: linear-gradient(90deg, color-mix(in srgb, var(--color-primary) 20%, transparent), transparent);
}
.pf-c--homework .pf-c-rule {
  background: linear-gradient(90deg, color-mix(in srgb, var(--color-accent) 40%, transparent), transparent);
}
.pf-c-text {
  margin: 0;
  font-size: 14px;
  line-height: 1.7;
  color: var(--color-ink-2);
  flex: 1;
  text-wrap: pretty;
}
.pf-c-brief {
  display: flex;
  align-items: flex-start;
  gap: 16px;
  flex: 1;
}
.pf-c-brief :deep(.ai-avatar) { flex-shrink: 0; }
.pf-c-text--brief { flex: 1; min-width: 0; }
.pf-c-link {
  align-self: flex-start;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 32px;
  padding: 0 8px 0 0;
  border: 0;
  background: transparent;
  color: var(--color-primary);
  font-size: 14px;
  font-weight: 600;
  line-height: 1;
  white-space: nowrap;
  cursor: pointer;
  border-radius: 8px;
  transition: color var(--dur-1);
}
.pf-c-link:hover { color: var(--color-primary-700); }
.pf-c-link .ico { flex-shrink: 0; }

/* 展开明细控制条 */
.pf-more {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 16px;
  margin-top: 24px;
}
.btn.pf-toggle {
  min-height: 40px;
  padding: 0 24px;
  color: var(--color-primary-700);
  background: var(--color-surface);
  border-color: color-mix(in srgb, var(--color-primary) 24%, var(--color-line));
  box-shadow: 0 8px 20px -16px color-mix(in srgb, var(--color-primary-900) 40%, transparent);
}
.btn.pf-toggle:hover {
  background: color-mix(in srgb, var(--color-primary) 6%, var(--color-surface));
  border-color: color-mix(in srgb, var(--color-primary) 40%, transparent);
}
.pf-more-note {
  font-size: 12px;
  line-height: 1.6;
  color: var(--color-muted);
}

/* 继续了解：四个成长入口 */
.pf-down {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 16px;
  margin-top: 24px;
}
.pf-down > .pf-sec-head { grid-column: 1 / -1; margin-bottom: 0; }
.pf-down-link {
  display: flex;
  align-items: center;
  gap: 16px;
  width: 100%;
  padding: 16px;
  text-align: left;
  border: 1px solid color-mix(in srgb, var(--color-primary) 8%, var(--color-line));
  border-radius: 20px;
  background: color-mix(in srgb, var(--color-surface) 92%, transparent);
  color: var(--color-ink);
  cursor: pointer;
  font: inherit;
  transition: transform var(--dur-2) var(--ease-out), border-color var(--dur-1), box-shadow var(--dur-2);
}
.pf-down-link:hover {
  transform: translateY(-2px);
  border-color: color-mix(in srgb, var(--color-primary) 26%, transparent);
  box-shadow: 0 16px 32px -24px color-mix(in srgb, var(--color-primary-900) 36%, transparent);
}
.pf-down-ico {
  width: 40px;
  height: 40px;
  border-radius: 14px;
  display: inline-grid;
  place-items: center;
  flex-shrink: 0;
  color: var(--color-primary);
  background: color-mix(in srgb, var(--color-primary) 9%, var(--color-surface));
}
.pf-down-link:nth-of-type(2n) .pf-down-ico {
  color: var(--color-accent-700);
  background: color-mix(in srgb, var(--color-accent) 15%, var(--color-surface));
}
.pf-down-text { display: flex; flex-direction: column; gap: 8px; min-width: 0; flex: 1; }
.pf-down-label { font-size: 14px; font-weight: 700; line-height: 1.3; color: var(--color-ink); white-space: nowrap; }
.pf-down-note { font-size: 12px; line-height: 1.4; color: var(--color-muted); }
.pf-down-arrow { color: var(--color-faint); flex-shrink: 0; }
.pf-down-link:hover .pf-down-arrow { color: var(--color-primary); }

@media (max-width: 1024px) {
  .pf-down { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (max-width: 768px) {
  .pf-sec-head { gap: 8px; margin-bottom: 16px; }
  .pf-conclusions { grid-template-columns: minmax(0, 1fr); gap: 16px; }
  .pf-c-body { padding: 24px; gap: 16px; }
  .pf-more { margin-top: 24px; gap: 8px; }
  .pf-down { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px 16px; margin-top: 24px; }
  .pf-down-link { padding: 16px; gap: 8px; align-items: flex-start; }
  .pf-down-ico { width: 32px; height: 32px; border-radius: 10px; }
  .pf-down-text { gap: 8px; }
  .pf-down-arrow { display: none; }
}
@media (prefers-reduced-motion: reduce) {
  .pf-home-fold *,
  .pf-home-fold *::before,
  .pf-home-fold *::after { animation: none !important; transition: none !important; }
  .card.pf-c:hover,
  .pf-down-link:hover { transform: none !important; }
}
:global(html[data-motion="off"]) .pf-home-fold *,
:global(html[data-motion="off"]) .pf-home-fold *::before,
:global(html[data-motion="off"]) .pf-home-fold *::after { animation: none !important; transition: none !important; }
:global(html[data-motion="off"]) .card.pf-c:hover,
:global(html[data-motion="off"]) .pf-down-link:hover { transform: none !important; }
</style>
