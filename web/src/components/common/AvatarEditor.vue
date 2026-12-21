<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { useAvatar } from '@/composables/useAvatar'
import { useUi } from '@/stores/ui'
import type { AuthRole } from '@/data/accounts'
import UserAvatar from '@/components/common/UserAvatar.vue'
import Icon from '@/components/common/Icon.vue'

const props = defineProps<{ role: AuthRole; name?: string }>()
const { avatarFor, setAvatar, resetAvatar, processAvatarFile } = useAvatar()
const ui = useUi()

const inputRef = ref<HTMLInputElement | null>(null)
const confirmRef = ref<HTMLButtonElement | null>(null)
const processing = ref(false)
const saving = ref(false)
const dragging = ref(false)
const previewUrl = ref('')
const errorMsg = ref('')
const successMsg = ref('')

const hasCustom = computed(function () { return !!avatarFor(props.role) })
const busy = computed(function () { return processing.value || saving.value })
const statusText = computed(function () {
  if (processing.value) return '正在处理图片…'
  if (previewUrl.value) return '新头像已生成，请确认保存或取消。'
  return hasCustom.value ? '当前使用自定义头像。' : '当前使用默认文字头像。'
})

function chooseFile() {
  if (busy.value) return
  errorMsg.value = ''; successMsg.value = ''
  inputRef.value?.click()
}

async function handleFile(file: File | null | undefined) {
  if (!file || busy.value) return
  errorMsg.value = ''; successMsg.value = ''
  processing.value = true
  try {
    const url = await processAvatarFile(file)
    previewUrl.value = url
    await nextTick()
    confirmRef.value?.focus()
  } catch (e) {
    previewUrl.value = ''
    errorMsg.value = (e instanceof Error && e.message) || '头像处理失败，请换一张图片重试。'
  } finally {
    processing.value = false
    if (inputRef.value) inputRef.value.value = ''
  }
}

function onInputChange(event: Event) {
  const input = event.target as HTMLInputElement
  handleFile(input.files && input.files[0])
}
function onDrop(event: DragEvent) {
  dragging.value = false
  if (busy.value) return
  const file = event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files[0]
  if (file) handleFile(file)
}

function cancelPreview() {
  previewUrl.value = ''
  errorMsg.value = ''
}

function savePreview() {
  if (!previewUrl.value || busy.value) return
  saving.value = true; errorMsg.value = ''; successMsg.value = ''
  try {
    setAvatar(props.role, previewUrl.value)
    previewUrl.value = ''
    successMsg.value = '头像已更新，将同步显示在个人中心与右上角菜单。'
    ui.toast('头像已更新')
  } catch (e) {
    errorMsg.value = (e instanceof Error && e.message) || '头像保存失败，请稍后重试。'
  } finally {
    saving.value = false
  }
}

function restoreDefault() {
  if (busy.value) return
  errorMsg.value = ''; successMsg.value = ''; previewUrl.value = ''
  try {
    resetAvatar(props.role)
    successMsg.value = '已恢复默认文字头像。'
    ui.toast('已恢复默认头像')
  } catch (e) {
    errorMsg.value = '恢复默认头像失败，请稍后重试。'
  }
}

defineOptions({ name: 'common-AvatarEditor' })
</script>

<template>
  <div
    class="avatar-editor"
    :class="{ 'is-dragging': dragging, 'is-busy': busy }"
    @dragover.prevent="dragging = true"
    @dragleave.prevent="dragging = false"
    @drop.prevent="onDrop"
  >
    <div class="avatar-editor-preview">
      <span v-if="previewUrl" class="avatar avatar-xl user-avatar user-avatar--photo" role="img" aria-label="新头像预览">
        <img :src="previewUrl" alt="" draggable="false" />
      </span>
      <UserAvatar v-else :role="role" :name="name" size="xl" />
    </div>
    <div class="avatar-editor-copy">
      <strong>个人头像</strong>
      <small>支持 PNG / JPG / WebP，最大 5MB；会自动居中裁切成方形，仅保存在当前浏览器。也可把图片拖到此处。</small>
      <div class="avatar-editor-actions">
        <button class="btn btn-sm btn-primary" type="button" :disabled="busy" :aria-busy="processing" @click="chooseFile">
          <Icon name="upload" :size="16" />{{ processing ? '处理中…' : previewUrl ? '重新选择' : '更换头像' }}
        </button>
        <button v-if="hasCustom || previewUrl" class="btn btn-sm" type="button" :disabled="busy" @click="restoreDefault">
          <Icon name="trash" :size="16" />恢复默认
        </button>
      </div>
      <input ref="inputRef" class="avatar-file-input" type="file" accept="image/png,image/jpeg,image/webp" aria-label="选择新头像图片" tabindex="-1" @change="onInputChange" />
      <span class="sr-only" role="status" aria-live="polite">{{ statusText }}</span>
      <p v-if="errorMsg" class="avatar-editor-error" role="alert" aria-live="assertive">{{ errorMsg }}</p>
      <p v-else-if="successMsg" class="avatar-editor-success" role="status" aria-live="polite">{{ successMsg }}</p>
    </div>

    <div v-if="previewUrl" class="avatar-preview-dialog" role="group" aria-label="新头像预览">
      <p>确认使用这张新头像吗？保存后会立即同步到当前账号的工作台。</p>
      <div class="avatar-preview-dialog-actions">
        <button class="btn btn-sm" type="button" :disabled="saving" @click="cancelPreview">取消</button>
        <button ref="confirmRef" class="btn btn-sm btn-primary" type="button" :disabled="saving" :aria-busy="saving" @click="savePreview">
          {{ saving ? '保存中…' : '确认保存' }}
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.avatar-editor { border-radius: 16px; transition: background .16s, box-shadow .16s; }
.avatar-editor.is-dragging { background: var(--color-primary-50); box-shadow: 0 0 0 2px var(--color-primary-200); padding: 12px; }
.avatar-editor.is-busy { cursor: progress; }
.avatar-file-input:focus-visible + .sr-only { outline: 2px solid var(--color-primary); }
</style>
