<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { useUi } from '@/stores/ui'
import Icon from '@/components/common/Icon.vue'

const ui = useUi()
const route = useRoute()

const states = [
  { key: 'default', label: '默认' },
  { key: 'empty', label: '空' },
  { key: 'error', label: '错误' },
  { key: 'loading', label: '加载' },
  { key: 'degraded', label: 'AI 降级' },
  { key: 'paid', label: '已缴清' },
  { key: 'locked', label: '锁定' }
]
const faults = [
  { key: 'none', label: '正常' },
  { key: 'error', label: '请求失败' },
  { key: 'timeout', label: '依赖超时' },
  { key: 'slow', label: '慢响应' }
]

const screen = computed(function () { return route.meta.screen as any })
const available = computed(function () {
  const list = (screen.value && screen.value.states) || ['default']
  return states.filter(function (s) { return list.indexOf(s.key) >= 0 })
})

defineOptions({ name: 'common-ui-DemoPanel' })
</script>

<template>
  <div class="menu demo-panel">
    <div class="row row-between" style="margin-bottom: 8px">
      <b>演示控制台</b>
      <span class="hint">开发 / 演示用</span>
    </div>

    <div class="menu-label">页面状态 · {{ screen ? screen.title : '当前屏' }}</div>
    <div class="chips" style="margin: 8px 12px">
      <button
        v-for="s in available"
        :key="s.key"
        class="chip"
        type="button"
        :class="{ 'is-active': ui.state === s.key }"
        @click="ui.setState(s.key as any)"
      >
        {{ s.label }}
      </button>
    </div>
    <p v-if="available.length === 1" class="hint" style="padding: 0 12px 8px">该屏未定义额外状态。</p>

    <div class="menu-sep" />
    <div class="menu-label">接口故障注入</div>
    <div class="chips" style="margin: 8px 12px">
      <button
        v-for="f in faults"
        :key="f.key"
        class="chip"
        type="button"
        :class="{ 'is-active': ui.fault === f.key }"
        @click="ui.setFaultMode(f.key as any)"
      >
        {{ f.label }}
      </button>
    </div>
    <p class="hint" style="padding: 0 12px 4px">注入后切换或重新进入该屏即可看到错误 / 降级表现。</p>
  </div>
</template>

<style scoped>
.demo-panel { width: min(360px, 92vw); padding: 12px; }
.demo-panel .chip { height: 28px; padding: 0 12px; font-size: 12px; }
</style>
