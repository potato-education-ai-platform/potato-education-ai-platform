<script setup lang="ts">
import { computed } from 'vue'
import Modal from '@/components/common/Modal.vue'
import AlertBar from '@/components/common/AlertBar.vue'
import Icon from '@/components/common/Icon.vue'
import type { TeacherAiMode } from '../useTeacherAi'

// 教师端 AI 生成结果弹窗：加载 / 模拟回复标注 / 未配置 / 已停用 / 超配额 / 降级模板统一渲染。
const props = withDefaults(defineProps<{
  open: boolean
  title: string
  mode: TeacherAiMode
  reply?: string
  simulated?: boolean
  message?: string
  degradedText?: string
  loadingText?: string
}>(), {
  reply: '',
  simulated: false,
  message: '',
  degradedText: '',
  loadingText: 'AI 正在生成，请稍候…'
})

const emit = defineEmits<{ (e: 'close'): void }>()

const unconfiguredText = computed(function () {
  return props.message || 'AI 辅助当前不可用，你可以手动完成当前操作。'
})
const disabledText = computed(function () {
  return props.message || 'AI 辅助当前已停用，你可以手动完成当前操作。'
})
const quotaText = computed(function () {
  return props.message || '今日 AI 使用次数已用完，明天再来试试；你也可以手动完成当前操作。'
})

function close() { emit('close') }

defineOptions({ name: 'teacher-ai-AiResultModal' })
</script>

<template>
  <Modal :open="open" :title="title" @close="close">
    <div v-if="mode === 'loading'" class="row row-start" role="status" aria-live="polite" style="gap: 12px">
      <Icon name="sparkles" :size="18" style="color: var(--color-accent); flex-shrink: 0; margin-top: 2px" />
      <div class="grow">
        <p class="hint">{{ loadingText }}</p>
        <div class="skeleton" style="height: 14px; width: 92%; margin-top: 12px" />
        <div class="skeleton" style="height: 14px; width: 80%; margin-top: 8px" />
        <div class="skeleton" style="height: 14px; width: 64%; margin-top: 8px" />
      </div>
    </div>

    <AlertBar v-else-if="mode === 'unconfigured'" tone="warn" title="AI 服务尚未配置">
      {{ unconfiguredText }}
    </AlertBar>

    <AlertBar v-else-if="mode === 'disabled'" tone="warn" title="AI 服务已停用">
      {{ disabledText }}
    </AlertBar>

    <AlertBar v-else-if="mode === 'quota'" tone="warn" title="今日 AI 使用次数已用完">
      {{ quotaText }}
    </AlertBar>

    <AlertBar v-else-if="mode === 'degraded'" tone="warn" title="智能讲解暂不可用">
      {{ degradedText }}
    </AlertBar>

    <template v-else-if="mode === 'ready'">
      <div class="row row-wrap" style="gap: 8px; align-items: center; margin-bottom: 12px">
        <span v-if="simulated" class="tag tag-info">AI 模拟</span>
        <span class="hint">{{ simulated ? 'AI 模拟内容，未接入真实模型服务商。' : '内容由 AI 教学助手生成，请结合班级实际情况复核后使用。' }}</span>
      </div>
      <div class="ai-reply" role="status" aria-live="polite">{{ reply }}</div>
    </template>

    <template #foot>
      <button class="btn" type="button" @click="close">关闭</button>
    </template>
  </Modal>
</template>

<style scoped>
.ai-reply {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  font-size: 14px;
  line-height: 1.75;
  color: var(--color-ink);
  padding: 12px 16px;
  border-radius: 8px;
  background: var(--color-surface-2);
  border: 1px solid var(--color-line);
}
</style>
