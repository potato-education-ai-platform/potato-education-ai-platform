<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useAsync } from '@/composables/useAsync'
import { useUi } from '@/stores/ui'
import { apiPost } from '@/api/client'
import PageHeader from '@/components/common/PageHeader.vue'
import Segmented from '@/components/common/Segmented.vue'
import StatCard from '@/components/common/StatCard.vue'
import AlertBar from '@/components/common/AlertBar.vue'
import Icon from '@/components/common/Icon.vue'
import LineChart from '@/components/charts/LineChart.vue'
import BarChart from '@/components/charts/BarChart.vue'
import MascotArt from '@/components/art/MascotArt.vue'

const router = useRouter()
const ui = useUi()

const ranges = [
  { key: 'today', label: '今日' },
  { key: '7d', label: '近 7 天' },
  { key: 'month', label: '本月' }
]
const range = ref('7d')

// 时间范围切换触发数据重取；切换中保留旧内容，避免布局跳动
// useAsync 实现支持函数式 params（切换时间范围后重取），其类型签名暂未覆盖，这里显式断言
const { data, loading, error, reload } = useAsync<any>('/v1/admin/dashboard', (function () {
  return { range: range.value }
}) as any)

const last = ref<any>(null)
watch(data, function (v) { if (v) last.value = v })
const view = computed(function () { return data.value || last.value })
const showSkeleton = computed(function () { return loading.value && !view.value })
const pendingCount = computed(function () {
  const list = (view.value && view.value.todos) || []
  return list.reduce(function (sum: number, x: any) {
    const n = parseInt(String(x.count == null ? '' : x.count), 10)
    return sum + (isNaN(n) ? 0 : n)
  }, 0)
})

const exporting = ref(false)
async function exportReport() {
  if (exporting.value) return
  exporting.value = true
  try {
    await apiPost('/v1/admin/dashboard/export', { range: range.value })
    ui.toast('报表导出任务已创建，完成后站内信通知')
  } catch (e: any) {
    ui.toast(e.userMessage || '导出任务没有创建成功，请稍后再试。', 'bad')
  } finally {
    exporting.value = false
  }
}

function openTodo(t: any) {
  if (t.route) {
    router.push(t.route)
    return
  }
  ui.toast('「' + t.todo + '」正在准备中，请先体验其他功能。', 'warn')
}

defineOptions({ name: 'admin-dashboard-DashboardView' })
</script>

<template>
  <div>
    <PageHeader title="运营大盘" subtitle="全校教学运营核心指标与实时数据监控">
      <template #icon>
        <Icon name="sparkles" :size="24" class="text-primary" />
      </template>
      <template #actions>
        <span v-if="loading && view" class="tag">更新中…</span>
        <span class="tag tag-outline">示例数据</span>
        <Segmented v-model="range" :options="ranges" />
        <button class="btn btn-primary" type="button" :disabled="exporting" @click="exportReport">
          <Icon name="download" :size="16" />{{ exporting ? '正在创建…' : '导出报表' }}
        </button>
      </template>
    </PageHeader>

    <!-- 加载：骨架屏与真实内容尺寸一致 -->
    <template v-if="showSkeleton">
      <section class="stats">
        <div v-for="i in 4" :key="i" class="stat">
          <span class="stat-ico skeleton" />
          <div class="grow">
            <div class="skeleton" style="height: 12px; width: 56%" />
            <div class="skeleton" style="height: 24px; width: 40%; margin-top: 8px" />
          </div>
        </div>
      </section>
      <section class="grid grid-3" style="margin-top: 16px">
        <div v-for="i in 3" :key="i" class="card">
          <div class="card-head"><div class="skeleton" style="height: 14px; width: 40%" /></div>
          <div class="card-body"><div class="skeleton" style="height: 200px" /></div>
        </div>
      </section>
    </template>

    <!-- 错误：发生了什么 + 可以怎么做 -->
    <AlertBar v-else-if="error" tone="bad" title="运营大盘没能加载出来">
      {{ error }}
      <template #ops>
        <button class="btn btn-sm" type="button" @click="reload">重新加载</button>
      </template>
    </AlertBar>

    <template v-else-if="view">
      <section class="stats">
        <StatCard v-for="s in view.stats" :key="s.label" :item="s" />
      </section>

      <section class="grid grid-3" style="margin-top: 16px">
        <!-- 每日活跃趋势 -->
        <div class="card">
          <div class="card-head">
            <Icon name="calendar" :size="18" class="text-primary" />
            <h3>每日活跃趋势</h3>
            <span class="tag" style="margin-left: auto">单位：万人在线</span>
          </div>
          <div class="card-body">
            <LineChart :points="view.trend" />
          </div>
        </div>

        <!-- 各年级课程完课率 -->
        <div class="card">
          <div class="card-head">
            <Icon name="chart" :size="18" class="text-primary" />
            <h3>各年级课程完课率</h3>
          </div>
          <div class="card-body">
            <BarChart :items="view.completion" />
          </div>
        </div>

        <!-- 待处理事项 -->
        <div class="card">
          <div class="card-head">
            <Icon name="inbox" :size="18" class="text-primary" />
            <h3>待处理事项</h3>
          </div>
          <div class="card-body">
            <div class="col" style="gap: 8px">
              <AlertBar
                v-for="t in view.todos"
                :key="t.title"
                :tone="t.tone"
                :title="t.title"
                :icon="t.icon"
              >
                <span class="tag num" :class="'tag-' + t.tone">{{ t.count }}</span>
                <template #ops>
                  <button class="btn btn-sm" type="button" @click="openTodo(t)">
                    {{ t.action }}
                    <Icon name="chev-r" :size="14" />
                  </button>
                </template>
              </AlertBar>
            </div>
            <div
              class="row row-between"
              style="gap: 12px; margin-top: 16px; padding-top: 14px; border-top: 1px solid rgba(16, 23, 40, .06)"
            >
              <span class="row" style="gap: 8px">
                <MascotArt mood="happy" :size="30" />
                <span class="hint">共 {{ pendingCount }} 项待处理，建议优先完成课程审核</span>
              </span>
              <button class="btn btn-sm" type="button" @click="openTodo(view.todos[0])">
                立即处理<Icon name="chev-r" :size="14" />
              </button>
            </div>
          </div>
        </div>
      </section>
    </template>
  </div>
</template>
