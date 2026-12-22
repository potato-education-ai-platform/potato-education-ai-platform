<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import logoMark from '@/assets/logo-mark.png'
import { readLocal } from '@/utils/localStore'

// 品牌标记：默认使用官方 logo；管理员在系统设置保存的品牌 Logo（admin.settings.logo）优先显示。
withDefaults(defineProps<{ size?: number }>(), { size: 40 })
defineOptions({ name: 'common-art-BrandMark' })

const customLogo = ref('')
function loadLogo() {
  const saved = readLocal<{ dataUrl?: string } | null>('admin.settings.logo', null)
  customLogo.value = saved && typeof saved.dataUrl === 'string' && saved.dataUrl.indexOf('data:image/') === 0 ? saved.dataUrl : ''
}
function onLogoEvent() { loadLogo() }
onMounted(function () {
  loadLogo()
  window.addEventListener('mpe-logo-change', onLogoEvent)
  window.addEventListener('storage', onLogoEvent)
})
onBeforeUnmount(function () {
  window.removeEventListener('mpe-logo-change', onLogoEvent)
  window.removeEventListener('storage', onLogoEvent)
})
</script>

<template>
  <img
    class="brand-mark-logo"
    :src="customLogo || logoMark"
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
