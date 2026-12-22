<script setup lang="ts">
import { ref, useId } from 'vue'
import { useUi } from '@/stores/ui'
import { useFocusTrap } from '@/composables/useFocusTrap'
import Icon from './Icon.vue'

const ui = useUi()
const dialog = ref<HTMLElement | null>(null)
const cancelBtn = ref<HTMLButtonElement | null>(null)
const ids = useId()
const titleId = 'mpe-confirm-title-' + ids
const descId = 'mpe-confirm-desc-' + ids

useFocusTrap(dialog, function () { return ui.confirmState.open }, {
  onEscape: function () { if (ui.confirmState.open) ui.confirmResolve(false) },
  initialFocus: function () { return cancelBtn.value }
})

defineOptions({ name: 'common-ui-ConfirmDialog' })
</script>

<template>
  <Teleport to="body">
    <div v-if="ui.confirmState.open">
      <div class="overlay-backdrop confirm-backdrop" @click="ui.confirmResolve(false)" />
      <div
        ref="dialog"
        class="dialog dialog-sm confirm-dialog"
        role="alertdialog"
        aria-modal="true"
        :aria-labelledby="titleId"
        :aria-describedby="descId"
        tabindex="-1"
      >
        <div class="dialog-head">
          <h3 :id="titleId">确认操作</h3>
          <button class="btn-ico" type="button" aria-label="取消并关闭" @click="ui.confirmResolve(false)">
            <Icon name="x" :size="16" />
          </button>
        </div>
        <div class="dialog-body">
          <p :id="descId">{{ ui.confirmState.text }}</p>
        </div>
        <div class="dialog-foot">
          <button ref="cancelBtn" class="btn" type="button" @click="ui.confirmResolve(false)">取消</button>
          <button class="btn btn-danger-solid" type="button" @click="ui.confirmResolve(true)">确认</button>
        </div>
      </div>
    </div>
  </Teleport>
</template>
