<script setup lang="ts">
import { computed } from 'vue'
import { useSession } from '@/stores/session'
import HeroArt from '@/components/art/HeroArt.vue'
import MascotArt from '@/components/art/MascotArt.vue'

const session = useSession()
// 学生 / 家长端用吉祥物做主视觉，教师 / 管理端用抽象插画
const consumer = computed(function () {
  return session.role === 'student' || session.role === 'parent'
})

withDefaults(
  defineProps<{
    title: string
    subtitle?: string
    hero?: boolean
    heroTheme?: 'campus' | 'data' | 'live'
  }>(),
  { subtitle: '', hero: false, heroTheme: 'campus' }
)

defineOptions({ name: 'common-ui-PageHeader' })
</script>

<template>
  <header class="page-head" :class="{ 'has-hero': hero }">
    <div class="ph-text">
      <h1>
        {{ title }}
        <slot name="icon" />
      </h1>
      <p v-if="subtitle" class="sub">{{ subtitle }}</p>
    </div>
    <div v-if="$slots.actions" class="actions">
      <slot name="actions" />
    </div>
    <div v-if="hero" class="hero-art">
      <span class="hero-glow" aria-hidden="true" />
      <MascotArt v-if="consumer" mood="happy" :size="140" />
      <HeroArt v-else :theme="heroTheme" />
    </div>
  </header>
</template>
