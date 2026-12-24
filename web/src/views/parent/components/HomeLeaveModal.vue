<script setup lang="ts">
import { reactive, ref, watch } from 'vue'
import { useSession } from '@/stores/session'
import { useUi } from '@/stores/ui'
import { apiPost, newIdempotencyKey } from '@/api/client'
import { todayOffset } from '@/utils/date'
import Modal from '@/components/common/Modal.vue'

const props = withDefaults(defineProps<{ open: boolean; leaveTypes?: string[] }>(), {
  leaveTypes: function () { return ['病假', '事假', '其他'] }
})
const emit = defineEmits<{ (e: 'close'): void; (e: 'submitted'): void }>()

const session = useSession()
const ui = useUi()

const leaveForm = reactive({ type: '病假', date: '', reason: '' })
const leaveErrors = ref<Record<string, string>>({})
const submitting = ref(false)

function resetForm() {
  const types = props.leaveTypes && props.leaveTypes.length ? props.leaveTypes : ['病假', '事假', '其他']
  leaveForm.type = types[0]
  // 默认请假日期按当天推算（明天），不写死日期
  leaveForm.date = todayOffset(1)
  leaveForm.reason = ''
  leaveErrors.value = {}
}
watch(function () { return props.open }, function (open) {
  if (open) resetForm()
}, { immediate: true })

function close() {
  if (submitting.value) return
  emit('close')
}

function validate(): boolean {
  const e: Record<string, string> = {}
  if (!leaveForm.type) e.type = '请选择请假类型'
  if (!leaveForm.date) e.date = '请选择请假日期'
  if (!leaveForm.reason.trim()) e.reason = '请简单说明请假原因'
  leaveErrors.value = e
  return Object.keys(e).length === 0
}

async function submitLeave() {
  if (submitting.value) return
  const childId = session.child ? session.childId : ''
  if (!childId) {
    ui.toast('请先绑定并确认孩子，再提交请假申请', 'warn')
    emit('close')
    return
  }
  if (!validate()) return
  submitting.value = true
  try {
    await apiPost('/v1/bff/parent/leave', {
      childId: childId,
      type: leaveForm.type,
      date: leaveForm.date,
      reason: leaveForm.reason.trim()
    }, newIdempotencyKey())
    ui.toast('请假申请已记录，可在课表页的申请历史中查看')
    emit('submitted')
    emit('close')
  } catch (e: any) {
    ui.toast(e.userMessage || '这次提交没能完成，请稍后再试一次。', 'bad')
  } finally {
    submitting.value = false
  }
}

defineOptions({ name: 'parent-home-HomeLeaveModal' })
</script>

<template>
  <Modal :open="open" title="请假申请" size="sm" @close="close">
    <div class="field">
      <label for="ph-leave-type">请假类型</label>
      <div class="field-stack">
        <select id="ph-leave-type" v-model="leaveForm.type" class="select" :disabled="submitting" :aria-invalid="!!leaveErrors.type" :aria-describedby="leaveErrors.type ? 'ph-leave-type-err' : undefined">
          <option v-for="t in (leaveTypes && leaveTypes.length ? leaveTypes : ['病假', '事假', '其他'])" :key="t" :value="t">{{ t }}</option>
        </select>
        <p v-if="leaveErrors.type" id="ph-leave-type-err" class="field-error">{{ leaveErrors.type }}</p>
      </div>
    </div>
    <div class="field">
      <label for="ph-leave-date">请假日期</label>
      <div class="field-stack">
        <input id="ph-leave-date" v-model="leaveForm.date" type="date" class="input" :disabled="submitting" :class="{ 'is-error': leaveErrors.date }" :aria-invalid="!!leaveErrors.date" :aria-describedby="leaveErrors.date ? 'ph-leave-date-err' : undefined" />
        <p v-if="leaveErrors.date" id="ph-leave-date-err" class="field-error">{{ leaveErrors.date }}</p>
      </div>
    </div>
    <div class="field">
      <label for="ph-leave-reason">请假事由</label>
      <div class="field-stack">
        <textarea
          id="ph-leave-reason"
          v-model="leaveForm.reason"
          class="input"
          :disabled="submitting"
          placeholder="请简单说明请假原因"
          :class="{ 'is-error': leaveErrors.reason }"
          :aria-invalid="!!leaveErrors.reason"
          :aria-describedby="leaveErrors.reason ? 'ph-leave-reason-err' : undefined"
        />
        <p v-if="leaveErrors.reason" id="ph-leave-reason-err" class="field-error">{{ leaveErrors.reason }}</p>
      </div>
    </div>
    <p class="hint">提交后会记录在申请历史中，可在课表与考勤页查看。</p>
    <template #foot>
      <button class="btn" type="button" :disabled="submitting" @click="close">取消</button>
      <button class="btn btn-primary" type="button" :disabled="submitting" @click="submitLeave">
        {{ submitting ? '正在提交…' : '提交申请' }}
      </button>
    </template>
  </Modal>
</template>
