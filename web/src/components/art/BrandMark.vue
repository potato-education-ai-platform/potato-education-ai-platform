<script setup lang="ts">
import logoMark from '@/assets/logo-mark.png'

// 品牌标记：公司官方 logo 的透明抠图（橙皮土豆 + 双绿芽，320×320 RGBA，源自 logo-full.png）。
// 图形自带橙绿高明度色块，在深色侧栏与浅色页头都能直接辨认；保持透明、不加底托、不改图形。
withDefaults(defineProps<{ size?: number }>(), { size: 40 })
defineOptions({ name: 'common-art-BrandMark' })
</script>

<template>
  <img
    class="brand-mark-logo"
    :src="logoMark"
    :width="size"
    :height="size"
    :style="{ width: size + 'px', height: size + 'px' }"
    alt="马铃薯教育"
    decoding="async"
    draggable="false"
  />
</template>

<style scoped>
.brand-mark-logo {
  display: block;
  flex-shrink: 0;
  object-fit: contain;
  user-select: none;
  -webkit-user-drag: none;
}
</style>
