<script setup lang="ts">
import { useUi } from '@/stores/ui'
import Icon from './Icon.vue'

const ui = useUi()
defineOptions({ name: 'common-ui-ConfirmDialog' })
</script>

<template>
  <Teleport to="body">
    <div v-if="ui.confirmState.open">
      <div class="overlay-backdrop" @click="ui.confirmResolve(false)" />
      <div class="dialog dialog-sm" role="alertdialog" aria-modal="true">
        <div class="dialog-head">
          <h3>确认操作</h3>
          <button class="btn-ico" type="button" aria-label="关闭" @click="ui.confirmResolve(false)">
            <Icon name="x" :size="16" />
          </button>
        </div>
        <div class="dialog-body">
          <p>{{ ui.confirmState.text }}</p>
        </div>
        <div class="dialog-foot">
          <button class="btn" type="button" @click="ui.confirmResolve(false)">取消</button>
          <button class="btn btn-danger-solid" type="button" @click="ui.confirmResolve(true)">确认</button>
        </div>
      </div>
    </div>
  </Teleport>
</template>
