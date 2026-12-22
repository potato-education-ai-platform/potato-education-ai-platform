<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import Icon from '@/components/common/Icon.vue'

// 管理后台表格屏共用分页：总数 + 上一页 / 页码 / 下一页 + 跳至指定页（前端分页）
const props = withDefaults(
  defineProps<{ total: number; page: number; pageSize: number; unit?: string }>(),
  { unit: '条' }
)
const emit = defineEmits<{ (e: 'update:page', v: number): void }>()

const pageCount = computed(function () {
  return Math.max(1, Math.ceil(props.total / props.pageSize))
})

const cells = computed(function () {
  const n = pageCount.value
  const cur = props.page
  const out: { k: string; n: number }[] = []
  if (n <= 7) {
    for (let i = 1; i <= n; i++) out.push({ k: 'p' + i, n: i })
    return out
  }
  out.push({ k: 'p1', n: 1 })
  const left = Math.max(2, cur - 1)
  const right = Math.min(n - 1, cur + 1)
  if (left > 2) out.push({ k: 'gap-l', n: -1 })
  for (let i = left; i <= right; i++) out.push({ k: 'p' + i, n: i })
  if (right < n - 1) out.push({ k: 'gap-r', n: -1 })
  out.push({ k: 'p' + n, n: n })
  return out
})

const jump = ref(String(props.page))
watch(function () { return props.page }, function (v) { jump.value = String(v) })

function go(p: number) {
  const v = Math.min(pageCount.value, Math.max(1, Math.floor(p) || 1))
  if (v !== props.page) emit('update:page', v)
}

function onJump() {
  go(Number(jump.value))
  jump.value = String(props.page)
}

defineOptions({ name: 'admin-common-Pager' })
</script>

<template>
  <div class="row row-between row-wrap" style="gap: 8px; width: 100%">
    <span class="hint num">共 {{ total }} {{ unit }}</span>
    <div class="row row-wrap" style="gap: 8px">
      <div class="pager-pages">
        <button
          class="pg"
          type="button"
          :class="{ 'is-disabled': page <= 1 }"
          :disabled="page <= 1"
          aria-label="上一页"
          @click="go(page - 1)"
        >
          <Icon name="chev-l" :size="14" />
        </button>
        <template v-for="c in cells" :key="c.k">
          <span v-if="c.n < 0" class="pg is-disabled" aria-hidden="true">…</span>
          <button
            v-else
            class="pg num"
            type="button"
            :class="{ 'is-active': c.n === page }"
            :aria-current="c.n === page ? 'page' : undefined"
            :aria-label="'第 ' + c.n + ' 页'"
            @click="go(c.n)"
          >{{ c.n }}</button>
        </template>
        <button
          class="pg"
          type="button"
          :class="{ 'is-disabled': page >= pageCount }"
          :disabled="page >= pageCount"
          aria-label="下一页"
          @click="go(page + 1)"
        >
          <Icon name="chev-r" :size="14" />
        </button>
      </div>
      <label class="pager-jump hint">
        跳至
        <input
          v-model="jump"
          class="num"
          inputmode="numeric"
          aria-label="跳至指定页"
          @keydown.enter.prevent="onJump"
          @blur="onJump"
        />
        页
      </label>
    </div>
  </div>
</template>
<style scoped>
.pager-pages { flex-wrap: wrap; max-width: 100%; }
@media (max-width: 480px) {
  .pager-pages .pg { min-width: 32px; }
}
</style>
