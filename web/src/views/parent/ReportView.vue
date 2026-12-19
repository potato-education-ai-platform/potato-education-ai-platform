<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useAsync } from '@/composables/useAsync'
import { apiGet } from '@/api/client'
import { useSession } from '@/stores/session'
import { useUi } from '@/stores/ui'
import PageHeader from '@/components/common/PageHeader.vue'
import StatCard from '@/components/common/StatCard.vue'
import Segmented from '@/components/common/Segmented.vue'
import AlertBar from '@/components/common/AlertBar.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import Modal from '@/components/common/Modal.vue'
import Icon from '@/components/common/Icon.vue'
import BarChart from '@/components/charts/BarChart.vue'
import RadarChart from '@/components/charts/RadarChart.vue'
import MascotArt from '@/components/art/MascotArt.vue'

const router = useRouter()
const session = useSession()
const ui = useUi()

// 时间范围 + 当前孩子都是取数参数：切换后重新取数，切换中保留旧内容
const range = ref('term')
const rangeOptions = [
  { key: 'week', label: '本周' },
  { key: 'month', label: '本月' },
  { key: 'term', label: '本学期' }
]
// 取数参数用普通对象：useAsync 会把它原样传给接口（Ref 参数不会被解包）
const params = { childId: session.childId, range: range.value }
const { data, loading, error, reload } = useAsync<any>('/v1/parent/report', params)

// 切换「当前孩子」或时间范围后重新取数
watch(function () { return session.childId + ':' + range.value }, function () {
  params.childId = session.childId
  params.range = range.value
  reload()
})

const showSkeleton = computed(function () { return loading.value && !data.value })
const isEmpty = computed(function () { return ui.state === 'empty' })
const degraded = computed(function () { return ui.state === 'degraded' })

function exportReport() {
  ui.toast('报告导出中，完成后可在消息中心下载（演示）')
}

// ---- 全部测评：弹窗内可切换时间范围，查看该范围的全部测评及班均对比 ----
const examsOpen = ref(false)
const examsPanel = ref<HTMLElement | null>(null)
const examsRange = ref('term')
const examsLoading = ref(false)
const examsError = ref('')
const examsList = ref<any[]>([])
let examsSeq = 0
let examsTrigger: HTMLElement | null = null

const examsRangeLabel = computed(function () {
  const hit = rangeOptions.find(function (o) { return o.key === examsRange.value })
  return hit ? hit.label : ''
})
const examRows = computed(function () {
  return (examsList.value || []).map(function (r: any) {
    const score = parseFloat(String(r.score))
    const avg = parseFloat(String(r.avg))
    const delta = isNaN(score) || isNaN(avg) ? 0 : Math.round((score - avg) * 10) / 10
    const deltaText = delta > 0 ? '高于班均 ' + delta + ' 分' : delta < 0 ? '低于班均 ' + Math.abs(delta) + ' 分' : '与班均持平'
    return { id: r.id, name: r.name, date: r.date, score: r.score, avg: r.avg, comment: r.comment, delta: delta, deltaText: deltaText }
  })
})

async function loadExams() {
  const seq = ++examsSeq
  examsLoading.value = true
  examsError.value = ''
  try {
    const res = await apiGet<any>('/v1/parent/report', { childId: session.childId, range: examsRange.value })
    if (seq !== examsSeq) return
    examsList.value = res.data.exams || []
  } catch (e: any) {
    if (seq !== examsSeq) return
    examsList.value = []
    examsError.value = e.userMessage || '测评记录没能加载出来，请稍后再试一次。'
  } finally {
    if (seq === examsSeq) examsLoading.value = false
  }
}

function openExams(e: Event) {
  examsTrigger = e.currentTarget as HTMLElement
  examsRange.value = range.value
  examsOpen.value = true
  loadExams()
  nextTick(function () { if (examsPanel.value) examsPanel.value.focus() })
}
function closeExams() {
  examsOpen.value = false
}
watch(examsOpen, function (open) {
  if (open) return
  examsSeq++
  nextTick(function () {
    if (examsTrigger && examsTrigger.isConnected) examsTrigger.focus()
    examsTrigger = null
  })
})
function pickExamsRange(key: string) {
  if (key === examsRange.value) return
  examsRange.value = key
  loadExams()
}

defineOptions({ name: 'parent-report-ReportView' })
</script>

<template>
  <div>
    <PageHeader
      title="学情报告"
      :subtitle="'全方位洞察' + session.child.name + '的学情掌握与进步趋势'"
      hero
      hero-theme="data"
    >
      <template #icon>
        <Icon name="chart" :size="24" style="color: var(--color-primary)" />
      </template>
      <template #actions>
        <Segmented v-model="range" :options="rangeOptions" />
        <button class="btn" type="button" @click="exportReport">
          <Icon name="download" :size="16" />导出报告
        </button>
      </template>
    </PageHeader>

    <!-- 加载：骨架屏 -->
    <div v-if="showSkeleton">
      <section class="stats">
        <div v-for="i in 4" :key="i" class="stat">
          <span class="skeleton" style="width: 44px; height: 44px" />
          <div class="grow">
            <div class="skeleton" style="height: 12px; width: 56%" />
            <div class="skeleton" style="height: 24px; width: 40%; margin-top: 8px" />
          </div>
        </div>
      </section>
      <section class="grid grid-3" style="margin-top: 16px">
        <div v-for="i in 3" :key="i" class="card"><div class="card-body"><div class="skeleton" style="height: 232px" /></div></div>
      </section>
      <div class="card" style="margin-top: 16px">
        <div class="card-body"><div class="skeleton" style="height: 168px" /></div>
      </div>
    </div>

    <!-- 错误 -->
    <AlertBar v-else-if="error" tone="bad" title="学情报告没能加载出来">
      {{ error }}
      <template #ops>
        <button class="btn btn-sm" type="button" @click="reload">重新加载</button>
      </template>
    </AlertBar>

    <!-- 空态 -->
    <div v-else-if="isEmpty || !data" class="card">
      <EmptyState title="这个时间范围还没有报告" desc="可以换一个时间范围，或回到默认状态查看本学期数据。">
        <template #action>
          <button class="btn btn-primary" type="button" @click="ui.setState('default')">回到默认状态</button>
          <button class="btn" type="button" style="margin-left: 8px" @click="range = 'term'">查看本学期</button>
        </template>
      </EmptyState>
    </div>

    <template v-else>
      <section class="stats">
        <StatCard v-for="s in data.stats" :key="s.label" :item="s" />
      </section>

      <section class="grid grid-3" style="margin-top: 16px">
        <!-- 各科成绩分布 -->
        <div class="card">
          <div class="card-head">
            <Icon name="chart" :size="18" style="color: var(--color-primary)" />
            <h3>各科成绩分布</h3>
            <span class="tag tag-outline num" style="margin-left: auto">{{ data.fullMark }}</span>
          </div>
          <div class="card-body">
            <BarChart :items="data.bars" />
          </div>
        </div>

        <!-- 知识掌握情况 -->
        <div class="card">
          <div class="card-head">
            <Icon name="target" :size="18" style="color: var(--color-primary)" />
            <h3>知识掌握情况</h3>
            <span class="tag tag-outline" style="margin-left: auto">五科雷达</span>
          </div>
          <div class="card-body">
            <RadarChart :axes="data.radar" :max="100" />
          </div>
        </div>

        <!-- AI 家长伴学建议 -->
        <div class="card card-tint">
          <div class="card-head">
            <Icon name="sparkles" :size="18" style="color: var(--color-accent)" />
            <h3>AI 家长伴学建议</h3>
            <span class="tag tag-outline" style="margin-left: auto">演示数据</span>
          </div>
          <div class="card-body">
            <AlertBar v-if="degraded" tone="warn" title="智能讲解暂不可用">
              先用模板文案给出本阶段要点，智能服务恢复后会自动更新。
            </AlertBar>
            <div class="row row-start" style="gap: 16px; margin-top: 8px">
              <MascotArt mood="think" :size="72" />
              <div class="grow">
                <div class="bubble">{{ degraded ? data.adviceFallback : data.advice }}</div>
              </div>
            </div>
            <div class="row row-end" style="margin-top: 16px">
              <button class="btn btn-primary btn-sm" type="button" @click="router.push('/parent/education')">
                查看家庭教育建议<Icon name="arrow-r" :size="14" />
              </button>
            </div>
          </div>
        </div>
      </section>

      <!-- 近期测评详情 -->
      <div class="card" style="margin-top: 16px">
        <div class="card-head">
          <Icon name="clipboard" :size="18" style="color: var(--color-primary)" />
          <h3>近期测评详情</h3>
          <button class="more more-btn" type="button" @click="openExams">
            全部测评<Icon name="chev-r" :size="14" />
          </button>
        </div>
        <div class="card-body card-body-flush">
          <div class="table-wrap">
            <table class="table">
              <thead>
                <tr>
                  <th>测评名称</th>
                  <th>测评时间</th>
                  <th class="c">成绩</th>
                  <th class="c">班级均分</th>
                  <th>教师评语</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="row in data.exams" :key="row.id">
                  <td><div class="cell-main">{{ row.name }}</div></td>
                  <td class="num">{{ row.date }}</td>
                  <td class="c num"><b>{{ row.score }}</b></td>
                  <td class="c num">{{ row.avg }}</td>
                  <td>{{ row.comment }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </template>

    <!-- 全部测评 -->
    <Modal :open="examsOpen" title="全部测评" size="md" @close="closeExams">
      <div ref="examsPanel" tabindex="-1" class="exams-panel">
        <div class="row row-between row-wrap" style="gap: 8px">
          <span class="hint">当前孩子：<b>{{ session.child.name }}</b></span>
          <Segmented :model-value="examsRange" :options="rangeOptions" small @update:model-value="pickExamsRange" />
        </div>

        <div v-if="examsLoading" class="stack" style="gap: 8px; margin-top: 16px" aria-busy="true">
          <div v-for="i in 3" :key="i" class="skeleton" style="height: 88px" />
        </div>

        <AlertBar v-else-if="examsError" tone="bad" title="测评记录没能加载出来" style="margin-top: 16px">
          {{ examsError }}
          <template #ops>
            <button class="btn btn-sm" type="button" @click="loadExams">重新加载</button>
          </template>
        </AlertBar>

        <div v-else-if="examRows.length === 0" style="margin-top: 8px">
          <EmptyState title="这个时间范围还没有测评记录" desc="可以切换其他时间范围，或查看本学期全部测评。">
            <template #action>
              <button v-if="examsRange !== 'term'" class="btn btn-primary btn-sm" type="button" @click="pickExamsRange('term')">查看本学期</button>
              <button v-else class="btn btn-sm" type="button" @click="closeExams">返回学情报告</button>
            </template>
          </EmptyState>
        </div>

        <template v-else>
          <p class="hint" style="margin-top: 16px">
            {{ examsRangeLabel }} · 共 <span class="num">{{ examRows.length }}</span> 条测评，附班级均分对比
          </p>
          <div class="list exams-list">
            <div v-for="row in examRows" :key="row.id" class="list-item exam-row">
              <div class="li-main">
                <div class="row row-wrap" style="gap: 8px">
                  <b class="text-sm">{{ row.name }}</b>
                  <span class="tag num" :class="row.delta > 0 ? 'tag-ok' : row.delta < 0 ? 'tag-warn' : 'tag-outline'">{{ row.deltaText }}</span>
                </div>
                <div class="hint num" style="margin-top: 8px">{{ row.date }} · 班级均分 {{ row.avg }}</div>
                <p class="text-sm exam-comment">教师评语：{{ row.comment }}</p>
              </div>
              <div class="exam-score">
                <span class="hint">成绩</span>
                <b class="num text-xl">{{ row.score }}</b>
              </div>
            </div>
          </div>
        </template>
      </div>
      <template #foot>
        <button class="btn" type="button" @click="closeExams">关闭</button>
      </template>
    </Modal>
  </div>
</template>

<style scoped>
/* 卡片头文字入口按钮化：保留 .more 外观并支持键盘聚焦 */
.more-btn { background: none; border: 0; padding: 0; cursor: pointer; }
/* Tailwind 同名的 .list-item 显示工具类会压过 main.css 的组件规则：本页作用域内恢复行布局 */
.list-item { display: flex; }
/* 弹窗容器仅承接初始焦点，去掉整块容器焦点框 */
.exams-panel:focus, .exams-panel:focus-visible { outline: none; }
/* 全部测评弹窗列表：多行评语与成绩右对齐，窄屏自适应 */
.exams-list { margin-top: 8px; }
.exam-row { align-items: flex-start; gap: 16px; padding: 16px 0; cursor: default; }
.exam-row:hover { background: none; }
.exam-comment { margin: 8px 0 0; line-height: 1.6; white-space: normal; }
.exam-score { display: flex; flex-direction: column; align-items: flex-end; gap: 8px; flex-shrink: 0; }
</style>
