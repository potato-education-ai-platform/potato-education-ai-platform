<script setup lang="ts">
import Icon from './Icon.vue'

withDefaults(
  defineProps<{ tone?: 'ok' | 'warn' | 'bad' | 'info'; title?: string; icon?: string }>(),
  { tone: 'info', title: '', icon: '' }
)
defineOptions({ name: 'common-ui-AlertBar' })
</script>

<template>
  <div class="alert" :class="'alert-' + tone">
    <Icon
      :name="icon || (tone === 'ok' ? 'check-circle' : tone === 'warn' ? 'alert-triangle' : tone === 'bad' ? 'x-circle' : 'info')"
      :size="18"
      style="margin-top: 2px"
    />
    <div class="grow">
      <b v-if="title">{{ title }}</b>
      <div v-if="$slots.default" :style="title ? 'margin-top: 2px' : ''">
        <slot />
      </div>
    </div>
    <div v-if="$slots.ops" class="ops">
      <slot name="ops" />
    </div>
  </div>
</template>
