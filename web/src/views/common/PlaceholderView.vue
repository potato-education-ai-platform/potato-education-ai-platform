<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import PageHeader from '@/components/common/PageHeader.vue'
import SceneArt from '@/components/art/SceneArt.vue'

const route = useRoute()
const screen = computed(function () { return route.meta.screen as any })
defineOptions({ name: 'common-view-PlaceholderView' })
</script>

<template>
  <div>
    <PageHeader v-if="screen" :title="screen.title" :subtitle="screen.subtitle" :hero="screen.hero" :hero-theme="screen.heroTheme" />
    <div class="card">
      <div class="empty">
        <SceneArt scene="empty" :size="132" />
        <b class="mt-16">没有找到这个页面</b>
        <p class="hint">请从侧栏重新选择要访问的页面。</p>
      </div>
    </div>
  </div>
</template>
