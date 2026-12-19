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
        <b class="mt-16">这一屏还在实现中</b>
        <p class="hint">按规格书第 1.3 节，该屏版式为 {{ screen && screen.layout }}，组件与状态见规格书第 2、3 章。</p>
      </div>
    </div>
  </div>
</template>
