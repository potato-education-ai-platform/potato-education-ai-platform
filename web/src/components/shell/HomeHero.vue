<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import Icon from '@/components/common/Icon.vue'
import CatMascot from '@/components/art/CatMascot.vue'
import PotatoAvatar, { type PotatoVariant } from '@/components/art/PotatoAvatar.vue'

// 首屏全幅轮播：严格两栏网格（文字 / 视觉），发丝分割线，索引编号，
// 单一强调色；自动播放 6s，悬停与聚焦暂停，支持方向键与圆点跳转。
interface Slide {
  kicker: string
  title: string
  sub: string
  cta: string
  route: string
  visual: 'cat' | PotatoVariant
  tone: 'ink' | 'paper'
}

const slides: Slide[] = [
  {
    kicker: 'AI 学伴 · 24 小时在线',
    title: '不会的题，随时问',
    sub: '拍照解题、作文润色、口语陪练。讲到你听懂为止，不催也不跳步。',
    cta: '去问 AI 学伴',
    route: '/student/ai-tutor',
    visual: 'cat',
    tone: 'ink'
  },
  {
    kicker: '本周专题 · 数学',
    title: '一次函数，一次看懂',
    sub: '把 k 与 b 的作用整理成一张表，配合 12 道分层练习，当堂消化。',
    cta: '继续学习',
    route: '/student/courses',
    visual: 'scholar',
    tone: 'paper'
  },
  {
    kicker: '成长报告 · 第 16 周',
    title: '本周完成度 86%',
    sub: '数学正确率连续三周上升，几何证明仍是薄弱环节，建议优先补。',
    cta: '查看完整报告',
    route: '/student/growth',
    visual: 'glasses',
    tone: 'paper'
  },
  {
    kicker: '同伴社区 · 打卡挑战',
    title: '和 1.2 万人一起坚持',
    sub: '每天 30 分钟专注打卡，连续 12 天可解锁「学习之星」徽章。',
    cta: '加入打卡',
    route: '/student/community',
    visual: 'cheer',
    tone: 'ink'
  }
]

const router = useRouter()
const index = ref(0)
const paused = ref(false)
const root = ref<HTMLElement | null>(null)
let timer: number | undefined

const total = slides.length
const current = computed(function () { return slides[index.value] })

function go(i: number) {
  index.value = (i + total) % total
  restart()
}
function next() { go(index.value + 1) }
function prev() { go(index.value - 1) }

function start() {
  stop()
  timer = window.setInterval(function () {
    if (!paused.value) index.value = (index.value + 1) % total
  }, 6000)
}
function stop() { if (timer) { window.clearInterval(timer); timer = undefined } }
function restart() { start() }

function onKey(e: KeyboardEvent) {
  if (!root.value) return
  if (!root.value.contains(document.activeElement) && document.activeElement !== root.value) return
  if (e.key === 'ArrowRight') { e.preventDefault(); next() }
  if (e.key === 'ArrowLeft') { e.preventDefault(); prev() }
}

onMounted(function () {
  start()
  window.addEventListener('keydown', onKey)
})
onBeforeUnmount(function () {
  stop()
  window.removeEventListener('keydown', onKey)
})

defineOptions({ name: 'common-shell-HomeHero' })
</script>

<template>
  <section
    ref="root"
    class="hero-carousel"
    :data-tone="current.tone"
    tabindex="0"
    aria-roledescription="carousel"
    aria-label="首页推荐"
    @mouseenter="paused = true"
    @mouseleave="paused = false"
    @focusin="paused = true"
    @focusout="paused = false"
  >
    <div class="hc-track" :style="{ transform: 'translateX(' + (-index * 100) + '%)' }">
      <article
        v-for="(s, i) in slides"
        :key="i"
        class="hc-slide"
        :class="'tone-' + s.tone"
        :aria-hidden="i !== index"
        :inert="i !== index"
      >
        <div class="hc-inner">
          <div class="hc-text">
            <div class="hc-kicker">
              <span class="hc-index num">{{ String(i + 1).padStart(2, '0') }}</span>
              <span class="hc-rule" aria-hidden="true" />
              <span>{{ s.kicker }}</span>
            </div>
            <h2 class="hc-title">{{ s.title }}</h2>
            <p class="hc-sub">{{ s.sub }}</p>
            <button class="hc-cta" type="button" @click="router.push(s.route)">
              {{ s.cta }}
              <Icon name="arrow-r" :size="18" />
            </button>
          </div>

          <div class="hc-visual" aria-hidden="true">
            <div class="hc-frame">
              <CatMascot v-if="s.visual === 'cat'" :size="248" />
              <PotatoAvatar v-else :variant="s.visual" :size="224" :round="false" />
            </div>
          </div>
        </div>
      </article>
    </div>

    <div class="hc-controls">
      <div class="hc-dots" role="tablist" aria-label="切换推荐">
        <button
          v-for="(s, i) in slides"
          :key="i"
          class="hc-dot"
          type="button"
          role="tab"
          :aria-selected="i === index"
          :aria-label="'第 ' + (i + 1) + ' 张：' + s.title"
          :class="{ 'is-active': i === index }"
          @click="go(i)"
        >
          <span class="hc-dot-fill" />
        </button>
      </div>
      <div class="hc-arrows">
        <button class="hc-arrow" type="button" aria-label="上一张" @click="prev">
          <Icon name="chev-l" :size="18" />
        </button>
        <button class="hc-arrow" type="button" aria-label="下一张" @click="next">
          <Icon name="chev-r" :size="18" />
        </button>
      </div>
    </div>
  </section>
</template>

<style scoped>
/* 全幅：抵消 .page 的内边距，两侧出血 */
.hero-carousel {
  position: relative;
  margin: -24px -24px 28px;
  overflow: hidden;
  outline: none;
}
.hero-carousel:focus-visible { box-shadow: inset 0 0 0 2px var(--color-primary); }

.hc-track {
  display: flex;
  height: 460px;
  transition: transform 640ms cubic-bezier(.22, .75, .24, 1);
  will-change: transform;
}

.hc-slide {
  position: relative;
  flex: 0 0 100%;
  height: 100%;
  display: flex;
  align-items: center;
}
.hc-slide.tone-ink {
  background:
    radial-gradient(900px 420px at 82% 18%, rgba(122, 147, 255, .30), transparent 62%),
    linear-gradient(120deg, #101B47 0%, #1B2A6B 58%, #253B8F 100%);
  color: #FFFFFF;
}
.hc-slide.tone-paper {
  background: linear-gradient(120deg, #FFFFFF 0%, #F5F7FD 62%, #EDF1FB 100%);
  color: var(--color-ink);
}

.hc-inner {
  width: 100%;
  max-width: 1400px;
  margin: 0 auto;
  padding: 0 64px;
  display: grid;
  grid-template-columns: minmax(0, 1.15fr) minmax(0, .85fr);
  align-items: center;
  gap: 48px;
}

.hc-kicker {
  display: flex;
  align-items: center;
  gap: 14px;
  font-size: 12px;
  letter-spacing: .14em;
  text-transform: uppercase;
  font-weight: 500;
  opacity: .72;
}
.hc-index { font-variant-numeric: tabular-nums; letter-spacing: .04em; }
.hc-rule { width: 44px; height: 1px; background: currentColor; opacity: .45; }

.hc-title {
  margin: 22px 0 0;
  font-size: clamp(34px, 4.2vw, 58px);
  line-height: 1.06;
  letter-spacing: -.035em;
  font-weight: 600;
  text-wrap: balance;
}
.hc-sub {
  margin: 20px 0 0;
  max-width: 46ch;
  font-size: 16px;
  line-height: 1.65;
  letter-spacing: -.005em;
  opacity: .78;
  text-wrap: pretty;
}

.hc-cta {
  margin-top: 34px;
  display: inline-flex;
  align-items: center;
  gap: 10px;
  height: 46px;
  padding: 0 22px;
  border-radius: 999px;
  border: 1px solid transparent;
  font-size: 15px;
  font-weight: 500;
  letter-spacing: -.01em;
  cursor: pointer;
  background: var(--color-primary);
  color: #fff;
  transition: background 180ms var(--ease-out), transform 180ms var(--ease-out), box-shadow 220ms;
  box-shadow: 0 10px 24px -14px rgba(52, 87, 224, .9);
}
.hc-cta:hover { background: var(--color-primary-700); transform: translateY(-1px); }
.tone-ink .hc-cta { background: #FFFFFF; color: #101B47; box-shadow: 0 12px 28px -16px rgba(0, 0, 0, .6); }
.tone-ink .hc-cta:hover { background: #EEF2FF; }

.hc-visual {
  display: grid;
  place-items: center;
  height: 100%;
}
/* 素材是白底 JPEG，直接放在深色幕布上会露出浅色方块；
   给它一个奶油色圆角卡框，变成有意为之的「纸卡片」 */
.hc-frame {
  display: grid;
  place-items: center;
  border-radius: 32px;
  /* 隔离混合上下文：卡内图片的 multiply 只与卡框本身混合，
     不会渗到上层的下拉菜单等浮层 */
  isolation: isolate;
  transition: box-shadow 260ms var(--ease-out);
}
.tone-ink .hc-frame {
  background: linear-gradient(160deg, #FFFDF8 0%, #FFF3DE 100%);
  padding: 22px;
  box-shadow: 0 36px 72px -36px rgba(0, 0, 0, .62), inset 0 0 0 1px rgba(255, 255, 255, .6);
}
.tone-paper .hc-frame {
  background: linear-gradient(160deg, #FFFFFF 0%, #F2F5FD 100%);
  padding: 18px;
  box-shadow: 0 30px 60px -34px rgba(16, 23, 40, .30), inset 0 0 0 1px rgba(16, 23, 40, .04);
}
.hc-frame :deep(img) { border-radius: 18px; }

.hc-controls {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 64px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 64px;
  pointer-events: none;
}
.hc-dots, .hc-arrows { display: flex; align-items: center; gap: 10px; pointer-events: auto; }

.hc-dot {
  width: 44px;
  height: 20px;
  padding: 0;
  border: 0;
  background: none;
  cursor: pointer;
  display: grid;
  align-items: center;
}
.hc-dot-fill {
  display: block;
  height: 2px;
  width: 100%;
  background: currentColor;
  opacity: .26;
  transition: opacity 240ms var(--ease-out);
}
.hc-dot.is-active .hc-dot-fill { opacity: .95; }
.hc-dot:hover .hc-dot-fill { opacity: .6; }

.hc-arrow {
  width: 40px;
  height: 40px;
  display: grid;
  place-items: center;
  border-radius: 50%;
  border: 1px solid currentColor;
  background: transparent;
  color: inherit;
  opacity: .55;
  cursor: pointer;
  transition: opacity 180ms var(--ease-out), background 180ms;
}
.hc-arrow:hover { opacity: 1; background: rgba(127, 127, 127, .12); }
/* 桌面端控制条叠在深色推荐上时改用浅色，保证圆点与箭头的可见对比 */
@media (min-width: 769px) {
  .hero-carousel[data-tone="ink"] .hc-controls { color: rgba(255, 255, 255, .84); }
  .hero-carousel[data-tone="ink"] .hc-arrow:hover { background: rgba(255, 255, 255, .14); }
}

@media (max-width: 1024px) {
  .hero-carousel { margin: -16px -16px 24px; }
  .hc-track { height: 400px; }
  .hc-inner { padding: 0 28px; gap: 24px; }
  .hc-visual :deep(img), .hc-visual :deep(svg) { transform: scale(.78); }
  .hc-controls { padding: 0 28px; height: 56px; }
}
@media (max-width: 768px) {
  /* 手机端压低轮播高度（5.2）：插图缩成小卡并收紧纵向间距，把问候与今日任务尽早带入首屏 */
  .hc-track { height: auto; align-items: stretch; }
  .hc-slide { height: auto; align-self: stretch; padding: 16px 0 18px; align-items: flex-start; }
  .hc-inner {
    grid-template-columns: minmax(0, 1fr);
    gap: 8px;
    padding: 0 16px;
  }
  .hc-visual { order: -1; height: auto; }
  .hc-frame {
    padding: 6px;
    border-radius: 16px;
  }
  .tone-ink .hc-frame { padding: 6px; }
  .hc-frame :deep(img) {
    width: 80px !important;
    height: 80px !important;
    transform: none !important;
  }
  .hc-frame :deep(.potato-avatar) {
    width: 76px !important;
    height: 76px !important;
    border-radius: 12px;
  }
  .hc-frame :deep(.potato-avatar svg) {
    width: 84% !important;
    height: 84% !important;
    transform: none !important;
  }
  .hc-kicker { font-size: 11px; gap: 8px; }
  .hc-rule { width: 24px; }
  .hc-title { font-size: 24px; line-height: 1.16; margin-top: 10px; }
  .hc-sub {
    font-size: 14px; line-height: 1.6; margin-top: 8px;
    display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
  }
  .hc-cta { height: auto; min-height: 44px; padding: 8px 18px; margin-top: 14px; }
  .hc-controls { position: static; height: 44px; padding: 0 16px; color: var(--color-muted); }
  .hc-dot { min-height: 44px; width: 40px; }
  .hc-arrow { width: 44px; height: 44px; opacity: .78; }
}
@media (prefers-reduced-motion: reduce) {
  .hc-track { transition: none; }
  .hc-cta:hover { transform: none; }
}
</style>
