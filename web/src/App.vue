<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { RouterView, useRoute } from 'vue-router'
import { useSession } from '@/stores/session'
import AppShell from '@/components/shell/AppShell.vue'
import ToastHost from '@/components/common/ToastHost.vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import { initTheme } from '@/composables/useTheme'

const route = useRoute()
const session = useSession()

// 官网首页与登录页使用独立全屏版式，工作台共用 AppShell
const useShell = computed(function () { return route.name !== 'login' && route.name !== 'site-home' })

onMounted(function () {
  session.applyFont()
  session.applyMotion()
  initTheme()
})
</script>

<template>
  <AppShell v-if="useShell">
    <RouterView />
  </AppShell>
  <RouterView v-else />
  <ToastHost />
  <ConfirmDialog />
</template>
