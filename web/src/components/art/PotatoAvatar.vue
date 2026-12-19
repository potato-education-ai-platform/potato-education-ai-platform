<script setup lang="ts">
import { computed } from 'vue'
import { toRects, P, type Shape } from './pixel'

// 像素土豆头像：同一块茎基底 + 不同配饰与表情，作为可替换形象库。
// 变体：plain / scholar / glasses / headset / artist / sport / sleepy / cheer
export type PotatoVariant = 'plain' | 'scholar' | 'glasses' | 'headset' | 'artist' | 'sport' | 'sleepy' | 'cheer'

const props = withDefaults(defineProps<{ variant?: PotatoVariant; size?: number; round?: boolean }>(), {
  variant: 'plain',
  size: 40,
  round: true
})
defineOptions({ name: 'common-art-PotatoAvatar' })

const BODY: Array<[number, number, number]> = [
  [5, 6, 5], [6, 5, 7], [7, 4, 9], [8, 3, 11], [9, 3, 11],
  [10, 2, 13], [11, 2, 13], [12, 2, 13], [13, 3, 11], [14, 3, 11],
  [15, 4, 9], [16, 5, 7], [17, 6, 5]
]

const shapes = computed<Shape[]>(function () {
  const s: Shape[] = []
  BODY.forEach(function (r) { s.push({ x: r[1], y: r[0], w: r[2], h: 1, c: P.orange }) })
  s.push({ x: 4, y: 7, w: 5, h: 1, c: P.orangeLt })
  s.push({ x: 3, y: 8, w: 3, h: 1, c: P.orangeLt })
  s.push({ x: 4, y: 16, w: 7, h: 1, c: P.orangeDk })
  // 奶油腹部
  s.push({ x: 5, y: 9, w: 7, h: 1, c: P.cream })
  s.push({ x: 4, y: 10, w: 9, h: 3, c: P.cream })
  s.push({ x: 5, y: 13, w: 7, h: 1, c: P.cream })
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
  if (props.variant !== 'sleepy') {
    s.push({ x: 3, y: 12, w: 2, h: 1, c: P.pinkLt })
    s.push({ x: 12, y: 12, w: 2, h: 1, c: P.pinkLt })
  }

  // 眼睛与嘴
  if (props.variant === 'sleepy') {
    s.push({ x: 5, y: 11, w: 3, h: 1, c: P.outline })
    s.push({ x: 9, y: 11, w: 3, h: 1, c: P.outline })
    s.push({ x: 7, y: 13, w: 3, h: 1, c: P.outline })
  } else if (props.variant === 'cheer') {
    s.push({ x: 5, y: 10, w: 2, h: 1, c: P.outline })
    s.push({ x: 10, y: 10, w: 2, h: 1, c: P.outline })
    s.push({ x: 7, y: 12, w: 3, h: 2, c: P.outline })
    s.push({ x: 8, y: 13, w: 1, h: 1, c: P.red })
  } else if (props.variant === 'sport') {
    s.push({ x: 5, y: 10, w: 2, h: 2, c: P.outline })
    s.push({ x: 5, y: 10, w: 1, h: 1, c: P.white })
    s.push({ x: 9, y: 11, w: 3, h: 1, c: P.outline })
    s.push({ x: 10, y: 10, w: 1, h: 1, c: P.outline })
    s.push({ x: 7, y: 13, w: 3, h: 1, c: P.outline })
  } else {
    s.push({ x: 5, y: 10, w: 2, h: 2, c: P.outline })
    s.push({ x: 5, y: 10, w: 1, h: 1, c: P.white })
    s.push({ x: 10, y: 10, w: 2, h: 2, c: P.outline })
    s.push({ x: 10, y: 10, w: 1, h: 1, c: P.white })
    s.push({ x: 6, y: 13, w: 1, h: 1, c: P.outline })
    s.push({ x: 7, y: 14, w: 3, h: 1, c: P.outline })
    s.push({ x: 10, y: 13, w: 1, h: 1, c: P.outline })
  }

  // 配饰
  if (props.variant === 'scholar') {
    s.push({ x: 3, y: 4, w: 11, h: 1, c: P.navy })
    s.push({ x: 2, y: 5, w: 13, h: 1, c: P.navy })
    s.push({ x: 7, y: 5, w: 3, h: 1, c: P.blueDk })
    s.push({ x: 13, y: 6, w: 1, h: 2, c: P.amber })
  } else if (props.variant === 'glasses') {
    s.push({ x: 4, y: 10, w: 4, h: 2, c: P.outline })
    s.push({ x: 9, y: 10, w: 4, h: 2, c: P.outline })
    s.push({ x: 5, y: 11, w: 2, h: 0, c: P.white })
    s.push({ x: 10, y: 11, w: 2, h: 0, c: P.white })
    s.push({ x: 10, y: 14, w: 1, h: 1, c: P.outline })
  } else if (props.variant === 'headset') {
    s.push({ x: 2, y: 7, w: 1, h: 4, c: P.blueDk })
    s.push({ x: 14, y: 7, w: 1, h: 4, c: P.blueDk })
    s.push({ x: 2, y: 6, w: 13, h: 1, c: P.blueDk })
    s.push({ x: 14, y: 11, w: 2, h: 1, c: P.amber })
    s.push({ x: 15, y: 10, w: 1, h: 1, c: P.amber })
  } else if (props.variant === 'artist') {
    s.push({ x: 3, y: 4, w: 10, h: 2, c: P.red })
    s.push({ x: 4, y: 3, w: 6, h: 1, c: P.redLt })
    s.push({ x: 12, y: 6, w: 2, h: 1, c: P.red })
  } else if (props.variant === 'sport') {
    s.push({ x: 2, y: 8, w: 13, h: 1, c: P.amber })
    s.push({ x: 3, y: 9, w: 2, h: 1, c: P.amberLt })
  } else if (props.variant === 'sleepy') {
    s.push({ x: 13, y: 4, w: 1, h: 1, c: P.blue })
    s.push({ x: 14, y: 2, w: 2, h: 1, c: P.blueLt })
    s.push({ x: 15, y: 1, w: 1, h: 1, c: P.blueLt })
  } else if (props.variant === 'cheer') {
    s.push({ x: 1, y: 5, w: 1, h: 2, c: P.amber })
    s.push({ x: 0.4, y: 5.7, w: 2, h: 0.7, c: P.amber })
    s.push({ x: 15, y: 8, w: 1, h: 2, c: P.amberLt })
    s.push({ x: 14.4, y: 8.7, w: 2, h: 0.7, c: P.amberLt })
  }

  return s
})

const rects = computed(function () { return toRects(shapes.value) })
</script>

<template>
  <span class="potato-avatar" :class="{ round: round }" :style="{ width: size + 'px', height: size + 'px' }">
    <svg viewBox="-1.4 -1.4 19.8 21.6" shape-rendering="crispEdges" role="img" :aria-label="'像素头像 ' + variant">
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
  </span>
</template>

<style scoped>
.potato-avatar {
  display: inline-grid;
  place-items: center;
  flex-shrink: 0;
  background: radial-gradient(circle at 50% 36%, #FFF8EC 0%, #FFE9C4 74%, #F6DDB4 100%);
}
.potato-avatar.round { border-radius: 50%; overflow: hidden; }
.potato-avatar svg { width: 84%; height: 84%; display: block; }
</style>
