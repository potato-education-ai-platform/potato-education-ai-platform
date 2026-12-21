<script setup lang="ts">
import { computed } from 'vue'
import { useSession } from '@/stores/session'
import { useAvatar } from '@/composables/useAvatar'
import { isAuthRole, type AuthRole } from '@/data/accounts'
import '@/styles/avatar.css'

const props = withDefaults(defineProps<{
  role?: AuthRole
  name?: string
  size?: 'sm' | 'md' | 'lg' | 'xl' | number
  alt?: string
  dark?: boolean
}>(), { size: 'md' })

const session = useSession()
const { avatarFor } = useAvatar()

const activeRole = computed<AuthRole>(function () {
  if (props.role && isAuthRole(props.role)) return props.role
  return isAuthRole(session.role) ? session.role : 'student'
})
const src = computed<string | null>(function () { return avatarFor(activeRole.value) })
const displayName = computed<string>(function () {
  return String(props.name || session.users?.[activeRole.value]?.name || session.user?.name || '学').trim()
})
const initial = computed<string>(function () { return displayName.value.slice(0, 1) || '学' })
const sizeClass = computed<string>(function () { return typeof props.size === 'string' ? 'avatar-' + props.size : '' })
const inlineStyle = computed(function () {
  if (typeof props.size !== 'number') return undefined
  return { width: props.size + 'px', height: props.size + 'px', fontSize: Math.max(11, Math.round(props.size * 0.42)) + 'px' }
})
const ariaLabel = computed<string>(function () { return props.alt || displayName.value + '的头像' })

defineOptions({ name: 'common-UserAvatar' })
</script>

<template>
  <span
    class="avatar user-avatar"
    :class="[sizeClass, { 'avatar-dark': dark, 'user-avatar--photo': !!src }]"
    :style="inlineStyle"
    role="img"
    :aria-label="ariaLabel"
  >
    <img v-if="src" :src="src" alt="" draggable="false" />
    <span v-else class="user-avatar__initial" aria-hidden="true">{{ initial }}</span>
  </span>
</template>
