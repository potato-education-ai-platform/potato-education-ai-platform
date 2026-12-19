<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useAsync } from '@/composables/useAsync'
import { useSession } from '@/stores/session'
import { useUi } from '@/stores/ui'
import { apiPost } from '@/api/client'
import PageHeader from '@/components/common/PageHeader.vue'
import StatCard from '@/components/common/StatCard.vue'
import Chips from '@/components/common/Chips.vue'
import Modal from '@/components/common/Modal.vue'
import AlertBar from '@/components/common/AlertBar.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import Icon from '@/components/common/Icon.vue'
import BarChart from '@/components/charts/BarChart.vue'
import MascotArt from '@/components/art/MascotArt.vue'

const session = useSession()
const ui = useUi()
const { data, loading, error, reload } = useAsync<any>('/v1/teacher/analytics')

// 切换班级后接口 resolver 按会话班级返回对应数据，这里只监听 klass 再重取
const last = ref<any>(null)
watch(data, function (v) { if (v) last.value = v })
const view = computed(function () { return data.value || last.value })
const showSkeleton = computed(function () { return loading.value && !view.value })
watch(function () { return session.klass }, function () { reload() })

const isEmpty = computed(function () { return ui.state === 'empty' })
const isDegraded = computed(function () { return ui.state === 'degraded' })

// 成绩分布详情：不新增数据字段，用同一条 distribution 数据展开人数与占比
const distOpen = ref(false)
const distClose = ref<HTMLButtonElement | null>(null)
let distTrigger: HTMLElement | null = null
const distTotal = computed(function () {
  return ((view.value && view.value.distribution) || []).reduce(function (s: number, d: any) {
    return s + Number(d.value || 0)
  }, 0)
})
function share(v: number): number {
  return distTotal.value > 0 ? Math.round(Number(v || 0) * 100 / distTotal.value) : 0
}
function openDist(ev?: Event) {
  const target = ev && ev.currentTarget instanceof HTMLElement ? ev.currentTarget : document.activeElement
  distTrigger = target instanceof HTMLElement ? target : null
  distOpen.value = true
  nextTick(function () { if (distClose.value) distClose.value.focus() })
}
function closeDist() {
  const back = distTrigger
  distTrigger = null
  distOpen.value = false
  nextTick(function () { if (back && back.isConnected) back.focus() })
}
watch(function () { return session.klass }, function () { if (distOpen.value) closeDist() })

const klassOptions = computed(function () {
  return session.classes.map(function (c: string) { return { key: c, label: c } })
})
const klassModel = computed({
  get: function () { return session.klass },
  set: function (v: string) { session.setKlass(v) }
})

const warnings = computed(function () { return (view.value && view.value.warnings) || [] })
const weakest = computed(function () {
  const list = (view.value && view.value.mastery) || []
  if (!list.length) return ''
  let name = ''
  let low = Infinity
  list.forEach(function (m: any) {
    if (m.value < low) { low = m.value; name = m.name }
  })
  return name
})

/* ---------- 导出：数据导出属危险操作，需二次确认 ---------- */
const exporting = ref(false)
async function exportReport() {
  const ok = await ui.confirm(
    '导出将生成含全班成绩的报告文件，包含「' + session.klass + '」学生的姓名、学号与成绩明细，请确认后再导出。',
    '导出分析报告'
  )
  if (!ok) return
  exporting.value = true
  try {
    await apiPost('/v1/teacher/analytics/export', { klass: session.klass })
    ui.toast('已导出学情分析报告')
  } catch (e: any) {
    ui.toast(e.userMessage || '这次操作没能完成，请稍后再试一次。', 'bad')
  } finally {
    exporting.value = false
  }
}

function genPractice() {
  if (isDegraded.value) {
    ui.toast('智能讲解暂不可用，可先按模板建议手动布置巩固练习。', 'warn')
    return
  }
  ui.toast('已生成「' + (weakest.value || '薄弱知识点') + '」巩固练习（演示）')
}

function assign(row: any) {
  ui.toast('已为 ' + row.name + ' 布置' + row.weakPoint + '巩固题（演示）')
}

defineOptions({ name: 'teacher-analytics-AnalyticsView' })
</script>

<template>
  <div>
    <PageHeader title="学情分析" subtitle="精准定位班级薄弱知识点，数据驱动分层教学" hero hero-theme="data">
      <template #actions>
        <span class="tag tag-outline">演示数据</span>
        <Chips v-model="klassModel" :options="klassOptions" />
        <button class="btn btn-primary" type="button" :disabled="exporting" @click="exportReport">
          <Icon name="download" :size="16" />{{ exporting ? '正在导出…' : '导出分析报告' }}
        </button>
      </template>
    </PageHeader>

    <!-- 加载：骨架尺寸与真实内容一致 -->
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
          <div class="card-head"><div class="skeleton" style="height: 20px; width: 50%" /></div>
          <div class="card-body"><div class="skeleton" style="height: 200px" /></div>
        </div>
      </section>
      <section class="card" style="margin-top: 16px">
        <div class="card-head"><div class="skeleton" style="height: 20px; width: 40%" /></div>
        <div class="card-body">
          <div v-for="i in 3" :key="i" class="skeleton" style="height: 44px; margin-bottom: 8px" />
        </div>
      </section>
    </template>

    <AlertBar v-else-if="error" tone="bad" title="学情数据没能加载出来">
      {{ error }}
      <template #ops><button class="btn btn-sm" type="button" @click="reload">重新加载</button></template>
    </AlertBar>

    <template v-else-if="view">
      <!-- 空态 -->
      <div v-if="isEmpty || (!view.mastery.length && !warnings.length)" class="card">
        <EmptyState title="这个班级还没有学情数据" desc="完成一次测评或作业批改后，这里会展示知识点掌握度与预警名单；也可以切换到其他班级查看。">
          <template #action>
            <button class="btn btn-primary" type="button" @click="reload">重新加载</button>
          </template>
        </EmptyState>
      </div>

      <template v-else>
        <section class="stats">
          <StatCard v-for="s in view.stats" :key="s.label" :item="s" />
        </section>

        <section class="grid grid-3" style="margin-top: 16px">
          <!-- 知识点掌握度分析 -->
          <div class="card">
            <div class="card-head">
              <Icon name="chart" :size="18" style="color: var(--color-primary)" />
              <h3>知识点掌握度分析</h3>
            </div>
            <div class="card-body">
              <div
                v-for="m in view.mastery"
                :key="m.name"
                class="prog-row"
                style="margin-bottom: 8px"
              >
                <div class="col" style="gap: 4px">
                  <div class="row row-wrap" style="gap: 8px">
                    <span>{{ m.name }}</span>
                    <span v-if="m.weak" class="tag tag-warn">薄弱</span>
                  </div>
                  <div class="prog" :class="{ 'prog-accent': m.weak }">
                    <i :style="{ '--v': m.value }" />
                  </div>
                </div>
                <span class="val num">{{ m.value }}%</span>
              </div>
            </div>
          </div>

          <!-- 成绩分布区间图 -->
          <div class="card">
            <div class="card-head">
              <Icon name="pie" :size="18" style="color: var(--color-primary)" />
              <h3>成绩分布区间图</h3>
              <button
                class="more"
                type="button"
                style="background: none; border: 0; cursor: pointer"
                aria-haspopup="dialog"
                @click="openDist"
              >
                查看更多<Icon name="chev-r" :size="14" />
              </button>
            </div>
            <div class="card-body">
              <BarChart :items="view.distribution" />
            </div>
          </div>

          <!-- AI 教学诊断建议 -->
          <div class="card card-tint">
            <div class="card-head">
              <Icon name="sparkles" :size="18" style="color: var(--color-accent)" />
              <h3>AI 教学诊断建议</h3>
            </div>
            <div class="card-body">
              <AlertBar v-if="isDegraded" tone="warn" title="智能讲解暂不可用">
                已切换为模板建议，智能服务恢复后会自动更新；巩固练习可先按掌握度手动布置。
              </AlertBar>
              <div class="row row-start" style="gap: 16px; margin-top: 8px">
                <MascotArt mood="think" :size="72" />
                <div class="grow">
                  <div class="bubble">{{ isDegraded ? view.degradedText : view.diagnosis }}</div>
                </div>
              </div>
              <div class="row row-end" style="margin-top: 16px">
                <button class="btn btn-primary btn-sm" type="button" @click="genPractice">生成巩固练习</button>
              </div>
            </div>
          </div>
        </section>

        <!-- 重点关注学生预警名单 -->
        <section class="card" style="margin-top: 16px">
          <div class="card-head">
            <Icon name="alert-triangle" :size="18" style="color: var(--color-accent)" />
            <h3>重点关注学生预警名单</h3>
            <span class="badge num">{{ warnings.length }}</span>
          </div>
          <div v-if="warnings.length" class="card-body card-body-flush">
            <div class="table-wrap">
              <table class="table">
                <thead>
                  <tr>
                    <th>学生姓名</th>
                    <th>学号</th>
                    <th>近期均分</th>
                    <th>薄弱知识点</th>
                    <th>预警等级</th>
                    <th class="r">操作</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="row in warnings" :key="row.id">
                    <td>
                      <div class="cell-user">
                        <span class="avatar avatar-sm">{{ row.avatar }}</span>
                        <b>{{ row.name }}</b>
                      </div>
                    </td>
                    <td class="num">{{ row.studentNo }}</td>
                    <td class="num">{{ row.avg }}</td>
                    <td>{{ row.weakPoint }}</td>
                    <td><span class="tag" :class="'tag-' + row.level.tone">{{ row.level.text }}</span></td>
                    <td class="r">
                      <button class="btn btn-sm" type="button" @click="assign(row)">一键布置巩固题</button>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
          <div v-else class="card-body">
            <EmptyState title="暂无预警学生" desc="该班级近期没有需要重点关注的学生，可以先看看知识点掌握度。">
              <template #action>
                <button class="btn btn-primary btn-sm" type="button" @click="reload">重新加载</button>
              </template>
            </EmptyState>
          </div>
        </section>
      </template>

      <!-- 成绩分布详情：用既有分布数据展开查看 -->
      <Modal :open="distOpen && !isEmpty" title="成绩分布详情" @close="closeDist">
        <div class="row row-between row-wrap" style="gap: 8px">
          <span class="hint">「{{ session.klass }}」成绩分布</span>
          <span class="hint">合计 <b class="num">{{ distTotal }}</b> 人</span>
        </div>
        <div class="table-wrap" style="margin-top: 16px">
          <table class="table">
            <thead>
              <tr>
                <th>成绩区间</th>
                <th class="r">人数</th>
                <th class="r">占比</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="d in view.distribution" :key="d.label">
                <td>
                  <span class="num">{{ d.label }}</span>
                  <span v-if="d.peak" class="tag tag-warn" style="margin-left: 8px">人数最多</span>
                </td>
                <td class="r num">{{ d.value }} 人</td>
                <td class="r num">{{ share(d.value) }}%</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p class="hint" style="margin-top: 16px">占比按区间人数占合计人数的比例四舍五入取整。</p>
        <template #foot>
          <button ref="distClose" class="btn" type="button" @click="closeDist">关闭</button>
        </template>
      </Modal>
    </template>
  </div>
</template>
