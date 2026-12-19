<script setup lang="ts">
import { computed } from 'vue'
import { toRects, P, type Shape } from './pixel'

// 吉祥物「小薯」像素版：参考 p2 的像素质感——粗描边、暖橙块茎、奶油腹部、
// 方块高光眼与腮红；所有图形落在整数像素栅格上，shape-rendering= crispEdges。
const props = withDefaults(defineProps<{ mood?: 'calm' | 'happy' | 'think' | 'wave'; size?: number }>(), {
  mood: 'calm',
  size: 112
})
defineOptions({ name: 'common-art-MascotArt' })

const shapeList = computed<Shape[]>(function () {
  const s: Shape[] = []

  // 块茎轮廓：逐行堆叠出像素圆润感
  const body: Array<[number, number, number]> = [
    [5, 6, 5], [6, 5, 7], [7, 4, 9], [8, 3, 11], [9, 3, 11],
    [10, 2, 13], [11, 2, 13], [12, 2, 13], [13, 3, 11], [14, 3, 11],
    [15, 4, 9], [16, 5, 7], [17, 6, 5]
  ]
  body.forEach(function (r) { s.push({ x: r[1], y: r[0], w: r[2], h: 1, c: P.orange }) })

  // 顶部受光 / 底部暗部
  s.push({ x: 4, y: 7, w: 5, h: 1, c: P.orangeLt })
  s.push({ x: 3, y: 8, w: 3, h: 1, c: P.orangeLt })
  s.push({ x: 4, y: 16, w: 7, h: 1, c: P.orangeDk })
  s.push({ x: 5, y: 17, w: 5, h: 1, c: P.orangeDk })

  // 奶油腹部
  s.push({ x: 5, y: 9, w: 7, h: 1, c: P.cream })
  s.push({ x: 4, y: 10, w: 9, h: 3, c: P.cream })
  s.push({ x: 5, y: 13, w: 7, h: 1, c: P.cream })
  s.push({ x: 6, y: 14, w: 5, h: 1, c: P.cream2 })

  // 芽
  s.push({ x: 8, y: 2, w: 1, h: 3, c: P.greenDk })
  s.push({ x: 5, y: 1, w: 3, h: 1, c: P.green })
  s.push({ x: 4, y: 2, w: 4, h: 1, c: P.green })
  s.push({ x: 9, y: 0, w: 3, h: 1, c: P.green })
  s.push({ x: 9, y: 1, w: 4, h: 1, c: P.green })
  s.push({ x: 10, y: 2, w: 3, h: 1, c: P.greenLt })

  // 芽眼
  s.push({ x: 4, y: 10, w: 1, h: 1, c: P.orangeDeep })
  s.push({ x: 12, y: 13, w: 1, h: 1, c: P.orangeDeep })

  // 腮红
  if (props.mood !== 'think') {
    s.push({ x: 3, y: 12, w: 2, h: 1, c: P.pinkLt })
    s.push({ x: 12, y: 12, w: 2, h: 1, c: P.pinkLt })
  }

  // 表情
  if (props.mood === 'happy') {
    // 左眼：方块高光眼；右眼：弯眼（眨眼）
    s.push({ x: 5, y: 10, w: 2, h: 2, c: P.outline })
    s.push({ x: 5, y: 10, w: 1, h: 1, c: P.white })
    s.push({ x: 9, y: 11, w: 3, h: 1, c: P.outline })
    s.push({ x: 10, y: 10, w: 1, h: 1, c: P.outline })
    // 张口笑
    s.push({ x: 7, y: 13, w: 3, h: 1, c: P.outline })
    s.push({ x: 8, y: 14, w: 1, h: 1, c: P.red })
  } else if (props.mood === 'think') {
    s.push({ x: 6, y: 10, w: 2, h: 2, c: P.outline })
    s.push({ x: 6, y: 10, w: 1, h: 1, c: P.white })
    s.push({ x: 10, y: 10, w: 2, h: 2, c: P.outline })
    s.push({ x: 10, y: 10, w: 1, h: 1, c: P.white })
    s.push({ x: 8, y: 13, w: 2, h: 1, c: P.outline })
  } else {
    s.push({ x: 5, y: 10, w: 2, h: 2, c: P.outline })
    s.push({ x: 5, y: 10, w: 1, h: 1, c: P.white })
    s.push({ x: 10, y: 10, w: 2, h: 2, c: P.outline })
    s.push({ x: 10, y: 10, w: 1, h: 1, c: P.white })
    s.push({ x: 6, y: 13, w: 1, h: 1, c: P.outline })
    s.push({ x: 7, y: 14, w: 3, h: 1, c: P.outline })
    s.push({ x: 10, y: 13, w: 1, h: 1, c: P.outline })
  }

  // 挥手
  if (props.mood === 'wave') {
    s.push({ x: 14, y: 9, w: 2, h: 1, c: P.orange })
    s.push({ x: 15, y: 8, w: 1, h: 1, c: P.orangeLt })
    s.push({ x: 15, y: 10, w: 1, h: 1, c: P.orangeDk })
  }

  return s
})

const rects = computed(function () { return toRects(shapeList.value) })
</script>

<template>
  <svg
    class="mascot"
    :style="{ width: size + 'px', height: size + 'px', maxWidth: '100%', maxHeight: '100%' }"
    viewBox="-1.2 -1.2 19.4 21.4"
    shape-rendering="crispEdges"
    role="img"
    aria-label="吉祥物小薯"
  >
    <ellipse class="mascot-shadow" cx="8.5" cy="18.7" rx="5.2" ry="0.75" fill="#2A3550" opacity=".13" />
    <rect
      v-for="r in rects"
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
.mascot { display: block; flex-shrink: 0; }
</style>
