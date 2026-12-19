<script setup lang="ts">
import catSrc from '@/assets/mascot-cat.jpg'

// AI 助手头像：学习猫（p2 像素猫素材）。
// 素材为白底，这里放进奶油色圆徽里裁切，因此在浅色与深色卡片上都不露白边。
withDefaults(defineProps<{ size?: number }>(), { size: 48 })
defineOptions({ name: 'common-art-AiAvatar' })
</script>

<template>
  <span class="ai-avatar" :style="{ width: size + 'px', height: size + 'px' }">
    <img :src="catSrc" alt="AI 学伴" :width="size" :height="size" decoding="async" />
  </span>
</template>

<style scoped>
.ai-avatar {
  display: inline-grid;
  place-items: center;
  border-radius: 50%;
  overflow: hidden;
  flex-shrink: 0;
  background: radial-gradient(circle at 50% 34%, #FFF8EC 0%, #FFE9C4 72%, #F6DDB4 100%);
  box-shadow:
    0 0 0 2px var(--color-surface),
    0 0 0 3.5px rgba(52, 87, 224, .26),
    0 8px 16px -8px rgba(16, 23, 40, .4);
}
.ai-avatar img {
  width: 112%;
  height: 112%;
  object-fit: cover;
  object-position: 50% 34%;
  display: block;
  mix-blend-mode: multiply;
}
</style>
