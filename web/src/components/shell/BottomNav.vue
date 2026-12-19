<script setup lang="ts">
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useSession } from '@/stores/session'
import { BOTTOM_NAV, navOf } from '@/data/nav'
import Icon from '@/components/common/Icon.vue'

const route = useRoute()
const router = useRouter()
const session = useSession()

const items = computed(function () {
  const keys = BOTTOM_NAV[session.role] || []
  const all = navOf(session.role)
  return keys.map(function (k) { return all.find(function (i) { return i.key === k }) }).filter(Boolean) as any[]
})

defineOptions({ name: 'common-shell-BottomNav' })
</script>

<template>
  <nav class="bottom-nav" aria-label="底部导航">
    <a
      v-for="item in items"
      :key="item.key"
      :class="{ 'is-active': route.path === item.route }"
      @click="router.push(item.route)"
    >
      <Icon :name="item.icon" :size="20" />
      <span>{{ item.label }}</span>
    </a>
  </nav>
</template>
