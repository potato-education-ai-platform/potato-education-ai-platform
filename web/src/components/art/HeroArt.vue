<script setup lang="ts">
import { computed } from 'vue'
import { toRects, P, type Rect, type Shape } from './pixel'

// 页头像素插画：campus（书与芽）/ data（数据面板）/ live（直播屏）
// 与 CoverArt / MascotArt 同一套语言：整数栅格像素块 + shape-rendering="crispEdges"
// + pixel.ts 的 toRects 并集粗描边 + P 调色板；背景光晕取主题令牌，随 data-theme 变化。
// viewBox 80×32：在 340×128 的页头画框里 1 个栅格 = 4px，260 宽时 ≈3.25px，仍可读。
type HeroTheme = 'campus' | 'data' | 'live'

const props = withDefaults(defineProps<{ theme?: HeroTheme }>(), { theme: 'campus' })
defineOptions({ name: 'common-art-HeroArt' })

type Flat = { x: number; y: number; w: number; h: number; c: string; k: string; o?: number }
type Halo = { x: number; y: number; w: number; h: number; k: string }
type Spot = [number, number, number, number, string]
type ShadowRow = [number, number, number]

/** 像素椭圆（无描边背景层）：逐行 1 单位高的整数矩形叠成，边缘是阶梯状像素弧。 */
function haloRows(cx: number, cy: number, rx: number, ry: number): Halo[] {
  const out: Halo[] = []
  for (let dy = -ry; dy <= ry; dy++) {
    const half = Math.floor(rx * Math.sqrt(1 - (dy / (ry + 0.5)) ** 2))
    if (half <= 0) continue
    out.push({ x: cx - half, y: cy + dy, w: half * 2 + 1, h: 1, k: 'h' + dy })
  }
  return out
}

/** 无描边的点/星芒平铺块，key 前缀 + 序号。 */
function spots(prefix: string, list: Spot[], opacity = 1): Flat[] {
  return list.map(function (s, i) {
    return { x: s[0], y: s[1], w: s[2], h: s[3], c: s[4], k: prefix + i, o: opacity }
  })
}

/** 光晕内的 1×1 整数点阵（与 CoverArt 的点阵语言一致，只在椭圆内铺）。 */
function haloDots(step: number, color: string, opacity = 1): Flat[] {
  const out: Flat[] = []
  for (let y = 5; y <= 29; y += step) {
    for (let x = 12; x <= 68; x += step) {
      if (((x - 40) / 26.5) ** 2 + ((y - 17) / 12) ** 2 > 1) continue
      out.push({ x: x, y: y, w: 1, h: 1, c: color, k: 'd' + x + '_' + y, o: opacity })
    }
  }
  return out
}

/** 主体落地投影：与 CoverArt / MascotArt 的 P.shadow 一致，阶梯状椭圆。 */
function shadowRows(list: ShadowRow[]): Flat[] {
  return list.map(function (s, i) {
    return { x: s[0], y: s[1], w: s[2], h: 1, c: P.shadow, k: 'sh' + i, o: 0.9 }
  })
}

/** campus：翻开的像素书 + 从书脊长出的双叶芽。 */
function campusShapes(): Shape[] {
  const s: Shape[] = []
  // 芽（茎与两片阶梯叶，颜色沿用 MascotArt 的芽叶三色）
  s.push({ x: 39, y: 8, w: 2, h: 8, c: P.greenDk })
  s.push({ x: 32, y: 6, w: 6, h: 1, c: P.greenLt })
  s.push({ x: 30, y: 7, w: 9, h: 1, c: P.greenLt })
  s.push({ x: 28, y: 8, w: 11, h: 1, c: P.green })
  s.push({ x: 29, y: 9, w: 10, h: 1, c: P.green })
  s.push({ x: 32, y: 10, w: 7, h: 1, c: P.green })
  s.push({ x: 36, y: 11, w: 3, h: 1, c: P.greenDk })
  s.push({ x: 33, y: 9, w: 5, h: 1, c: P.greenDk })
  s.push({ x: 41, y: 4, w: 6, h: 1, c: P.greenLt })
  s.push({ x: 41, y: 5, w: 7, h: 1, c: P.green })
  s.push({ x: 41, y: 6, w: 8, h: 1, c: P.green })
  s.push({ x: 43, y: 7, w: 7, h: 1, c: P.green })
  s.push({ x: 45, y: 8, w: 5, h: 1, c: P.greenDk })
  s.push({ x: 47, y: 9, w: 3, h: 1, c: P.greenDk })
  s.push({ x: 44, y: 6, w: 4, h: 1, c: P.greenLt })
  // 封面（深蓝）与受光边（蓝）
  s.push({ x: 25, y: 15, w: 30, h: 1, c: P.blueDk })
  s.push({ x: 22, y: 16, w: 36, h: 1, c: P.blueDk })
  s.push({ x: 19, y: 17, w: 42, h: 8, c: P.blueDk })
  s.push({ x: 21, y: 25, w: 38, h: 1, c: P.blueDk })
  s.push({ x: 24, y: 26, w: 32, h: 1, c: P.navy })
  s.push({ x: 26, y: 15, w: 28, h: 1, c: P.blue })
  s.push({ x: 23, y: 16, w: 34, h: 1, c: P.blue })
  s.push({ x: 22, y: 18, w: 2, h: 5, c: P.blue })
  s.push({ x: 21, y: 20, w: 2, h: 2, c: P.blue })
  s.push({ x: 56, y: 18, w: 2, h: 5, c: P.blue })
  s.push({ x: 57, y: 20, w: 2, h: 2, c: P.blue })
  // 左页：阶梯书页（顶部白高光 → 奶油页 → 底部压暗）
  s.push({ x: 26, y: 17, w: 12, h: 1, c: P.white })
  s.push({ x: 23, y: 18, w: 15, h: 1, c: P.cream })
  s.push({ x: 22, y: 19, w: 16, h: 6, c: P.cream })
  s.push({ x: 24, y: 25, w: 14, h: 1, c: P.cream2 })
  // 右页
  s.push({ x: 42, y: 17, w: 12, h: 1, c: P.white })
  s.push({ x: 42, y: 18, w: 15, h: 1, c: P.cream })
  s.push({ x: 42, y: 19, w: 16, h: 6, c: P.cream })
  s.push({ x: 42, y: 25, w: 14, h: 1, c: P.cream2 })
  // 书脊：蓝底 + 左侧受光条 + 中缝
  s.push({ x: 38, y: 17, w: 4, h: 9, c: P.blue })
  s.push({ x: 39, y: 18, w: 1, h: 7, c: P.blueLt })
  s.push({ x: 40, y: 18, w: 1, h: 7, c: P.navy })
  // 页内文字横线（蓝浅色像素块）
  s.push({ x: 25, y: 19, w: 9, h: 1, c: P.blueLt })
  s.push({ x: 25, y: 21, w: 10, h: 1, c: P.blueLt })
  s.push({ x: 25, y: 23, w: 7, h: 1, c: P.blueLt })
  s.push({ x: 44, y: 19, w: 8, h: 1, c: P.blueLt })
  s.push({ x: 44, y: 21, w: 6, h: 1, c: P.blueLt })
  s.push({ x: 44, y: 23, w: 4, h: 1, c: P.blueLt })
  // 琥珀书签（垂在右页外侧，带燕尾）
  s.push({ x: 54, y: 17, w: 3, h: 7, c: P.amber })
  s.push({ x: 54, y: 17, w: 1, h: 5, c: P.amberLt })
  s.push({ x: 54, y: 24, w: 1, h: 2, c: P.amber })
  s.push({ x: 56, y: 24, w: 1, h: 2, c: P.amber })
  return s
}

/** data：奶油屏数据面板（3 个窗口点 + 5 根阶梯柱 + 琥珀阶梯趋势线 + 峰值星芒）。 */
function dataShapes(): Shape[] {
  const s: Shape[] = []
  // 外框（蓝深）与窗口顶栏（navy）
  s.push({ x: 22, y: 5, w: 38, h: 1, c: P.blueDk })
  s.push({ x: 20, y: 6, w: 42, h: 1, c: P.blueDk })
  s.push({ x: 18, y: 7, w: 46, h: 19, c: P.blueDk })
  s.push({ x: 20, y: 26, w: 42, h: 1, c: P.blueDk })
  s.push({ x: 22, y: 27, w: 38, h: 1, c: P.blueDk })
  s.push({ x: 23, y: 5, w: 36, h: 1, c: P.navy })
  s.push({ x: 21, y: 6, w: 40, h: 1, c: P.navy })
  s.push({ x: 19, y: 7, w: 44, h: 2, c: P.navy })
  // 窗口三色点（复用 CoverArt 的 coding 终端点色）
  s.push({ x: 23, y: 6, w: 2, h: 2, c: P.red })
  s.push({ x: 28, y: 6, w: 2, h: 2, c: P.amber })
  s.push({ x: 33, y: 6, w: 2, h: 2, c: P.green })
  // 奶油屏幕 + 底部内阴影
  s.push({ x: 21, y: 9, w: 40, h: 15, c: P.cream })
  s.push({ x: 21, y: 24, w: 40, h: 1, c: P.cream2 })
  // 基线与 4 根柱（从矮到高，末根为琥珀峰值；右上角留给独立星芒）
  s.push({ x: 24, y: 23, w: 34, h: 1, c: P.sand })
  const bars: Array<[number, number, number, string, string]> = [
    [25, 17, 6, P.blueLt, P.sky],
    [31, 14, 9, P.blue, P.blueLt],
    [37, 16, 7, P.blueLt, P.sky],
    [43, 12, 11, P.amber, P.amberLt]
  ]
  bars.forEach(function (b) {
    s.push({ x: b[0], y: b[1], w: 4, h: b[2], c: b[3] })
    s.push({ x: b[0], y: b[1], w: 4, h: 1, c: b[4] })
  })
  // 琥珀阶梯趋势线（2 单位粗，直角台阶，从柱 1 上方爬到右上星芒）
  s.push({ x: 25, y: 19, w: 7, h: 2, c: P.amber })
  s.push({ x: 29, y: 16, w: 2, h: 4, c: P.amber })
  s.push({ x: 29, y: 15, w: 7, h: 2, c: P.amber })
  s.push({ x: 33, y: 12, w: 2, h: 4, c: P.amber })
  s.push({ x: 33, y: 11, w: 7, h: 2, c: P.amber })
  s.push({ x: 37, y: 9, w: 2, h: 3, c: P.amber })
  s.push({ x: 37, y: 8, w: 12, h: 2, c: P.amber })
  // 峰值星芒（与柱、趋势线端点相接但不重合，越出面板上沿 1 单位）
  s.push({ x: 51, y: 4, w: 2, h: 9, c: P.amber })
  s.push({ x: 47, y: 7, w: 10, h: 2, c: P.amber })
  s.push({ x: 51, y: 7, w: 2, h: 2, c: P.amberLt })
  return s
}

/** live：深蓝直播屏（奶油播放三角 + 红色直播点 + 进度条 + 信号柱）。 */
function liveShapes(): Shape[] {
  const s: Shape[] = []
  s.push({ x: 22, y: 5, w: 38, h: 1, c: P.blueDk })
  s.push({ x: 20, y: 6, w: 42, h: 1, c: P.blueDk })
  s.push({ x: 18, y: 7, w: 46, h: 19, c: P.blueDk })
  s.push({ x: 20, y: 26, w: 42, h: 1, c: P.blueDk })
  s.push({ x: 22, y: 27, w: 38, h: 1, c: P.blueDk })
  s.push({ x: 23, y: 5, w: 36, h: 1, c: P.blue })
  s.push({ x: 21, y: 6, w: 40, h: 1, c: P.blue })
  // 深蓝屏幕（navy 与 CoverArt coding 底色同族）
  s.push({ x: 21, y: 9, w: 40, h: 16, c: P.navy })
  // 左上玻璃反光：三块阶梯蓝深
  s.push({ x: 23, y: 12, w: 2, h: 4, c: P.blueDk })
  s.push({ x: 25, y: 10, w: 2, h: 4, c: P.blueDk })
  s.push({ x: 27, y: 9, w: 2, h: 3, c: P.blueDk })
  // 直播红点
  s.push({ x: 24, y: 10, w: 2, h: 2, c: P.red })
  s.push({ x: 24, y: 10, w: 1, h: 1, c: P.pinkLt })
  // 播放三角：13 行阶梯，底边竖直在左、尖朝右（视觉重心居中）
  const playRows: Array<[number, number]> = [
    [10, 2], [11, 4], [12, 6], [13, 8], [14, 10], [15, 12], [16, 14],
    [17, 12], [18, 10], [19, 8], [20, 6], [21, 4], [22, 2]
  ]
  playRows.forEach(function (r, i) {
    s.push({ x: 35, y: r[0], w: r[1], h: 1, c: i < 9 ? P.cream : P.cream2 })
  })
  // 底部播放条：底轨 + 已播进度 + 奶油滑块 + 两个控制点
  s.push({ x: 23, y: 25, w: 26, h: 2, c: P.blue })
  s.push({ x: 23, y: 25, w: 13, h: 2, c: P.amber })
  s.push({ x: 34, y: 24, w: 4, h: 3, c: P.cream })
  s.push({ x: 52, y: 25, w: 2, h: 2, c: P.blueLt })
  s.push({ x: 56, y: 25, w: 2, h: 2, c: P.blueLt })
  // 面板右侧的三根上升信号柱（琥珀，顶端提亮）
  s.push({ x: 67, y: 14, w: 2, h: 5, c: P.amber })
  s.push({ x: 70, y: 11, w: 2, h: 8, c: P.amber })
  s.push({ x: 73, y: 8, w: 2, h: 11, c: P.amber })
  s.push({ x: 67, y: 14, w: 2, h: 1, c: P.amberLt })
  s.push({ x: 70, y: 11, w: 2, h: 1, c: P.amberLt })
  s.push({ x: 73, y: 8, w: 2, h: 1, c: P.amberLt })
  return s
}

function buildScene(theme: HeroTheme): { halo: Halo[]; back: Flat[]; rects: Rect[] } {
  const shapes = theme === 'data' ? dataShapes() : theme === 'live' ? liveShapes() : campusShapes()
  const back: Flat[] = []
  back.push(...haloDots(4, P.sky, 0.9))
  back.push(...shadowRows([[17, 27, 46], [13, 28, 54], [19, 29, 42]]))
  if (theme === 'campus') {
    back.push(...spots('cs-star-', [[68, 3, 1, 10, P.amber], [64, 7, 9, 1, P.amber], [68, 7, 1, 1, P.amberLt]]))
    back.push(...spots('cs-plus-', [[10, 6, 1, 6, P.amber], [7, 9, 6, 1, P.amber], [10, 9, 1, 1, P.amberLt]]))
    back.push(...spots('cs-dot-', [[71, 18, 2, 2, P.amberLt], [7, 23, 2, 2, P.amber], [62, 3, 2, 2, P.amberLt]]))
  } else if (theme === 'data') {
    back.push(...spots('dt-star-', [[69, 5, 1, 7, P.amber], [66, 8, 7, 1, P.amber], [69, 8, 1, 1, P.amberLt]]))
    back.push(...spots('dt-plus-', [[10, 18, 1, 6, P.amberLt], [7, 21, 6, 1, P.amberLt]]))
    back.push(...spots('dt-dot-', [[69, 18, 2, 2, P.amberLt], [7, 8, 2, 2, P.amber], [64, 3, 2, 2, P.amberLt]]))
  } else {
    back.push(...spots('lv-star-', [[11, 5, 1, 7, P.amber], [8, 8, 7, 1, P.amber], [11, 8, 1, 1, P.amberLt]]))
    back.push(...spots('lv-plus-', [[69, 20, 1, 6, P.amberLt], [66, 23, 6, 1, P.amberLt]]))
    back.push(...spots('lv-dot-', [[7, 19, 2, 2, P.amberLt], [63, 3, 2, 2, P.amber], [14, 25, 2, 2, P.amberLt]]))
  }
  return { halo: haloRows(40, 17, 28, 13), back: back, rects: toRects(shapes) }
}

const view = computed(function () { return buildScene(props.theme) })
</script>

<template>
  <svg viewBox="0 0 80 32" class="hero" shape-rendering="crispEdges" aria-hidden="true">
    <!-- 背景光晕：主题令牌随 data-theme 变化 -->
    <rect
      v-for="h in view.halo"
      :key="h.k"
      :x="h.x"
      :y="h.y"
      :width="h.w"
      :height="h.h"
      fill="var(--color-primary-50)"
    />
    <!-- 点阵 / 投影 / 星芒（无描边装饰） -->
    <rect
      v-for="b in view.back"
      :key="b.k"
      :x="b.x"
      :y="b.y"
      :width="b.w"
      :height="b.h"
      :fill="b.c"
      :opacity="b.o"
    />
    <!-- 主体：toRects 已展开为「先全部描边、再全部填充」 -->
    <rect
      v-for="r in view.rects"
      :key="r.k"
      :x="r.x"
      :y="r.y"
      :width="r.w"
      :height="r.h"
      :fill="r.c"
    />
  </svg>
</template>

<style scoped>
.hero { width: 100%; height: 100%; display: block; }
</style>
