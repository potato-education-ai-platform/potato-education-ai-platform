<script setup lang="ts">
import catSrc from '@/assets/mascot-cat.jpg'

// 副角色「学习猫」：p2 像素猫素材。素材为白底，用 multiply 混合去掉白底，
// 在浅色卡片上自然融合；深色背景处不要使用。
withDefaults(defineProps<{ size?: number; float?: boolean }>(), { size: 96, float: false })
defineOptions({ name: 'common-art-CatMascot' })
</script>

<template>
  <img
    class="cat-mascot"
    :class="{ 'is-float': float }"
    :src="catSrc"
    :style="{ width: size + 'px', height: size + 'px' }"
    alt="学习猫"
    decoding="async"
  />
</template>

<style scoped>
.cat-mascot {
  display: block;
  object-fit: contain;
  flex-shrink: 0;
  mix-blend-mode: multiply;
  user-select: none;
  -webkit-user-drag: none;
}
.cat-mascot.is-float { animation: cat-float 4.2s var(--ease-out) infinite; }
@keyframes cat-float {
  0%, 100% { transform: translateY(0); }
  50% { transform: translateY(-4px); }
}
@media (prefers-reduced-motion: reduce) {
  .cat-mascot.is-float { animation: none; }
}
</style>
