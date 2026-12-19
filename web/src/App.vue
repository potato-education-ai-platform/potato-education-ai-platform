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

// 官网首页、登录页与账号初始设置使用独立全屏版式，工作台共用 AppShell
const PUBLIC_PAGES = ['login', 'site-home', 'account-setup']
const useShell = computed(function () { return !PUBLIC_PAGES.includes(String(route.name || '')) })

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
