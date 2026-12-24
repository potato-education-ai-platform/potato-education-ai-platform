<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useAsync } from '@/composables/useAsync'
import { useSession } from '@/stores/session'
import { useUi } from '@/stores/ui'
import { useAiStatus } from '@/composables/useAiStatus'
import PageHeader from '@/components/common/PageHeader.vue'
import AlertBar from '@/components/common/AlertBar.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import Icon from '@/components/common/Icon.vue'
import HomeFold from './components/HomeFold.vue'
import HomeDetail from './components/HomeDetail.vue'
import HomeLeaveModal from './components/HomeLeaveModal.vue'

const router = useRouter()
const session = useSession()
const ui = useUi()
const ai = useAiStatus('parent')

// 「当前孩子」是本屏数据的唯一口径：只取已确认孩子的 session.childId（为空时传空串，接口返回空态负载）
const currentChildId = computed(function () { return session.child ? session.childId : '' })
const childName = computed(function () { return session.child ? session.child.name : '' })

// 取数参数用普通对象：useAsync 会把它原样传给接口（Ref 参数不会被解包）
const params = { childId: currentChildId.value }
const { data, loading, error, reload } = useAsync<any>('/v1/bff/parent/home', params)

// 首屏密度（规格书 Q-19）：首屏只放 3 条核心结论，指标 / 课程 / 作业流 / 待办下沉到可展开的明细区
const detailOpen = ref(false)

// 切换「当前孩子」后重新取数并收起明细/弹窗
watch(currentChildId, function (id) {
  params.childId = id
  detailOpen.value = false
  leaveOpen.value = false
  reload()
})

// 未确认孩子 / 接口空态：不展示任何孩子数据
const noChild = computed(function () { return !session.child || !!(data.value && data.value.empty) })
const showSkeleton = computed(function () {
  if (noChild.value || error.value) return false
  if (!data.value) return true
  return data.value.childId !== currentChildId.value
})
const isEmpty = computed(function () { return ui.state === 'empty' })
const degraded = computed(function () { return ui.state === 'degraded' })

// AI 入口状态：未配置 / 关闭时给出提示并使用模板简报，不报错、不弹错误 toast
const aiUnavailable = computed(function () {
  return !!ai.status.value && !ai.available.value
})

const conclusions = computed(function () {
  const d = data.value
  if (!d || d.empty) return []
  const tl = d.todayTimeline || []
  const signed = tl.filter(function (t: any) { return t.tag && t.tag.text === '已出勤' }).length
  const waiting = tl.filter(function (t: any) { return t.tag && t.tag.text === '待考勤' }).length
  const rateRow = (d.stats || []).find(function (s: any) { return s.label === '作业完成率' })
  const rate = rateRow ? rateRow.value : '—'
  const ungraded = (d.homeworkFeed || []).filter(function (h: any) { return h.tag && h.tag.text === '待批改' }).length
  const aiFallback = degraded.value || aiUnavailable.value
  return [
    {
      key: 'attend',
      label: '考勤',
      value: signed + ' / ' + tl.length,
      tag: waiting ? waiting + ' 节待考勤' : '全勤',
      tone: waiting ? 'warn' : 'ok',
      text: waiting
        ? '今日 ' + tl.length + ' 节课，' + signed + ' 节已出勤，' + waiting + ' 节还没打卡。'
        : '今日 ' + tl.length + ' 节课全部按时出勤，没有迟到或请假。',
      route: '/parent/schedule',
      action: '看课表'
    },
    {
      key: 'homework',
      label: '作业',
      value: rate,
      tag: ungraded ? ungraded + ' 份待批改' : '全部已批改',
      tone: ungraded ? 'warn' : 'ok',
      text: '作业完成率 ' + rate + (ungraded ? '，还有 ' + ungraded + ' 份等老师批改，不用催。' : '，最近提交的都已批改完成。'),
      route: '/parent/report',
      action: '看学情报告'
    },
    {
      key: 'ai',
      label: 'AI 结论',
      value: '',
      tag: aiFallback ? '模板简报' : '已更新',
      tone: aiFallback ? 'warn' : 'info',
      text: aiFallback ? d.aiBrief.fallback : d.aiBrief.text,
      route: d.aiBrief.route,
      action: d.aiBrief.actionLabel
    }
  ]
})

// 首屏下沉入口：图表 / 长列表都在二级页，首屏不再堆叠
const downLinks = [
  { route: '/parent/report', label: '学情报告', icon: 'chart', note: '成绩趋势与错题' },
  { route: '/parent/schedule', label: '课表与考勤', icon: 'calendar', note: '每日到校记录' },
  { route: '/parent/portfolio', label: '成长档案', icon: 'trophy', note: '荣誉与作品' },
  { route: '/parent/fees', label: '服务与缴费', icon: 'wallet', note: '账单与发票' }
]

// 待办 = 已持久化的请假申请（来自接口 leaveRecords）+ 接口待办
const todos = computed(function () {
  const d = data.value
  if (!d || d.empty) return []
  const records = (d.leaveRecords || []).map(function (r: any) {
    return {
      id: r.id,
      label: '请假申请 · ' + r.type + ' ' + r.date + '（' + r.childName + '）',
      tag: { text: r.status || '待审批', tone: 'info' },
      route: '/parent/schedule'
    }
  })
  return records.concat(d.todos || [])
})

// ---- 请假申请弹窗 ----
const leaveOpen = ref(false)
function openLeave() {
  if (noChild.value) {
    router.push('/parent/children')
    return
  }
  leaveOpen.value = true
}
function onLeaveSubmitted() {
  reload()
}
function go(route: string) {
  if (route) router.push(route)
}
function goChildren() {
  router.push('/parent/children')
}

defineOptions({ name: 'parent-home-HomeView' })
</script>

<template>
  <div class="pf-page pf-home">
    <PageHeader
      :title="'您好，' + session.user.name + '！'"
      :subtitle="'随时掌握' + (childName || '孩子') + '的学习与成长动态'"
      hero
      hero-theme="campus"
    >
      <template #icon>
        <Icon name="sprout" :size="24" style="color: var(--color-primary)" />
      </template>
    </PageHeader>

    <!-- 未确认孩子 / 接口空态：统一空态，不展示其他孩子数据 -->
    <div v-if="noChild" class="card pf-state-card">
      <EmptyState title="还没有已确认的孩子" desc="请先到孩子管理绑定孩子并等待学校确认，确认后这里会展示每日学习与成长动态。">
        <template #action>
          <div class="pf-state-actions">
            <button class="btn btn-primary" type="button" @click="goChildren">去孩子管理</button>
          </div>
        </template>
      </EmptyState>
    </div>

    <template v-else>
      <!-- 加载：骨架屏保持布局尺寸 -->
      <div v-if="showSkeleton" class="pf-skel" aria-hidden="true">
        <div class="pf-sec-head">
          <span class="skeleton pf-skel-title" />
          <span class="skeleton pf-skel-note" />
        </div>
        <div class="pf-conclusions">
          <div v-for="i in 3" :key="i" class="card pf-c">
            <div class="card-body pf-c-body">
              <div class="pf-c-top">
                <span class="skeleton pf-skel-pill" />
                <span class="skeleton pf-skel-tag" />
              </div>
              <span class="skeleton pf-skel-value" />
              <span class="skeleton pf-skel-line" />
              <span class="skeleton pf-skel-link" />
            </div>
          </div>
        </div>
        <div class="pf-more">
          <span class="skeleton pf-skel-btn" />
          <span class="skeleton pf-skel-note" />
        </div>
      </div>

      <!-- 错误：发生了什么 + 可以怎么做 -->
      <AlertBar v-else-if="error" tone="bad" title="首页内容没能加载出来">
        {{ error }}
        <template #ops>
          <button class="btn btn-sm" type="button" @click="reload">重新加载</button>
        </template>
      </AlertBar>

      <!-- 空态：给下一步行动 -->
      <div v-else-if="isEmpty || !data" class="card pf-state-card">
        <EmptyState title="暂时没有可展示的动态" desc="本周还没有学习与考勤数据，可以先看看学情报告或联系老师。">
          <template #action>
            <div class="pf-state-actions">
              <button class="btn btn-primary" type="button" @click="ui.setState('default')">回到默认状态</button>
              <button class="btn" type="button" @click="router.push('/parent/report')">查看学情报告</button>
            </div>
          </template>
        </EmptyState>
      </div>

      <template v-else>
        <!-- AI 入口未配置/关闭：显式提示并展示模板简报，不报错 -->
        <AlertBar v-if="aiUnavailable" tone="info" title="当前展示模板简报" style="margin-bottom: 16px">
          当前展示的是按已记录数据整理的模板简报，AI 个性化解读暂不可用。
        </AlertBar>

        <HomeFold
          :conclusions="conclusions"
          :down-links="downLinks"
          :detail-open="detailOpen"
          @toggle="detailOpen = !detailOpen"
          @navigate="go"
        />

        <HomeDetail
          v-show="detailOpen"
          :data="data"
          :todos="todos"
          @navigate="go"
          @leave="openLeave"
        />
      </template>
    </template>

    <HomeLeaveModal
      :open="leaveOpen"
      :leave-types="data && data.leaveTypes && data.leaveTypes.length ? data.leaveTypes : ['病假', '事假', '其他']"
      @close="leaveOpen = false"
      @submitted="onLeaveSubmitted"
    />
  </div>
</template>

<style scoped>
/* =========================================================
   家长端 · 成长晨报（G-01）页面外壳：页头 / 状态 / 骨架
   明细区与核心结论已拆到 views/parent/components/Home*.vue
   ========================================================= */

/* ---------- 页头：晨光信笺，吉祥物在右侧陪伴 ---------- */
.page .pf-home :deep(.page-head.has-hero) {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 152px;
  grid-template-areas: "text art";
  align-items: center;
  column-gap: 24px;
  padding: 32px 40px;
  margin-bottom: 24px;
  position: relative;
  overflow: hidden;
  border-radius: 24px;
  border: 1px solid color-mix(in srgb, var(--color-primary) 10%, transparent);
  background:
    radial-gradient(420px 220px at 94% 18%, color-mix(in srgb, var(--color-accent) 26%, transparent), transparent 70%),
    radial-gradient(520px 260px at 0% 0%, color-mix(in srgb, var(--color-primary) 14%, transparent), transparent 68%),
    linear-gradient(135deg, color-mix(in srgb, var(--color-primary-50) 72%, var(--color-surface)) 0%, var(--color-surface) 52%, color-mix(in srgb, var(--color-accent-50) 86%, var(--color-surface)) 100%);
  box-shadow:
    0 1px 2px color-mix(in srgb, var(--color-primary-900) 4%, transparent),
    0 24px 48px -32px color-mix(in srgb, var(--color-primary-900) 22%, transparent);
}
.page .pf-home :deep(.page-head.has-hero::before) { display: none; }
.page .pf-home :deep(.page-head.has-hero::after) {
  content: "";
  position: absolute;
  right: 96px;
  bottom: -120px;
  width: 288px;
  height: 288px;
  border-radius: 50%;
  background: repeating-radial-gradient(circle at center, transparent 0 23px, color-mix(in srgb, var(--color-accent) 16%, transparent) 24px 25px);
  pointer-events: none;
  z-index: 0;
}
.page .pf-home :deep(.page-head .ph-text) { grid-area: text; position: relative; z-index: 1; }
.page .pf-home :deep(.page-head h1) {
  font-size: 24px;
  font-weight: 700;
  line-height: 1.35;
  letter-spacing: -.01em;
  color: var(--color-ink);
  gap: 8px;
}
.page .pf-home :deep(.page-head .sub) {
  font-size: 14px;
  line-height: 1.7;
  color: var(--color-ink-2);
  margin-top: 8px;
  max-width: 32em;
}
.page .pf-home :deep(.page-head .hero-art) {
  grid-area: art;
  position: relative;
  display: grid;
  place-items: center;
  width: 152px;
  height: 160px;
  justify-self: end;
  z-index: 1;
}
.page .pf-home :deep(.page-head .hero-art .mascot) { width: 136px; height: 136px; }
.page .pf-home :deep(.page-head .hero-glow) { opacity: .72; }

/* ---------- 状态与骨架 ---------- */
.page .pf-home .pf-state-card { border-radius: 24px; padding: 24px 0; }
.page .pf-home :deep(.empty b) { font-size: 20px; font-weight: 700; color: var(--color-ink); }
.page .pf-home :deep(.empty .hint) { font-size: 14px; line-height: 1.7; margin-top: 8px; }
.pf-state-actions { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; }
.page .pf-home :deep(.alert) { border-radius: 20px; padding: 16px 24px; }
.page .pf-home :deep(.alert .btn-sm) { font-size: 12px; }
.pf-skel-title { display: block; width: 200px; height: 24px; }
.pf-skel-note { display: block; width: 240px; height: 14px; }
.pf-skel-pill { display: block; width: 96px; height: 24px; }
.pf-skel-tag { display: block; width: 64px; height: 24px; }
.pf-skel-value { display: block; width: 72px; height: 32px; }
.pf-skel-line { display: block; width: 100%; height: 40px; }
.pf-skel-link { display: block; width: 88px; height: 24px; }
.pf-skel-btn { display: block; width: 168px; height: 40px; }
.pf-skel .pf-more { margin-top: 24px; }
/* 骨架布局沿用折叠区的结构类名（组件外骨架，保留最小骨架样式） */
.pf-skel .pf-sec-head { display: flex; flex-wrap: wrap; gap: 8px 16px; align-items: baseline; margin-bottom: 16px; }
.pf-skel .pf-conclusions { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px; }
.pf-skel .pf-c-body { display: flex; flex-direction: column; gap: 16px; height: 100%; padding: 24px; }
.pf-skel .pf-c-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.pf-skel .pf-more { display: flex; align-items: center; flex-wrap: wrap; gap: 8px 16px; margin-top: 24px; }

/* ---------- 响应式 ---------- */
@media (max-width: 1024px) {
  .page .pf-home :deep(.page-head.has-hero) {
    grid-template-columns: minmax(0, 1fr) 120px;
    grid-template-areas: "text art";
    column-gap: 16px;
    padding: 24px 32px;
  }
  .page .pf-home :deep(.page-head .hero-art) { width: 120px; height: 128px; }
  .page .pf-home :deep(.page-head .hero-art .mascot) { width: 112px; height: 112px; }
  .page .pf-home :deep(.page-head.has-hero::after) { right: 48px; bottom: -144px; }
}
@media (max-width: 768px) {
  .page .pf-home :deep(.page-head.has-hero) {
    grid-template-columns: minmax(0, 1fr) 96px;
    grid-template-areas: "text art";
    column-gap: 8px;
    padding: 24px;
    margin-bottom: 24px;
    border-radius: 24px;
  }
  .page .pf-home :deep(.page-head .hero-art) { width: 96px; height: 104px; }
  .page .pf-home :deep(.page-head .hero-art .mascot) { width: 88px; height: 88px; }
  .page .pf-home :deep(.page-head.has-hero::after) { right: -24px; bottom: -152px; width: 240px; height: 240px; }
  .page .pf-home :deep(.page-head h1) { font-size: 24px; }
  .page .pf-home :deep(.page-head .sub) { margin-top: 8px; }
  .pf-skel .pf-conclusions { grid-template-columns: minmax(0, 1fr); }
}

/* ---------- 减少动效：全停 ---------- */
@media (prefers-reduced-motion: reduce) {
  .page .pf-home *,
  .page .pf-home *::before,
  .page .pf-home *::after { animation: none !important; transition: none !important; }
}
:global(html[data-motion="off"]) .page .pf-home *,
:global(html[data-motion="off"]) .page .pf-home *::before,
:global(html[data-motion="off"]) .page .pf-home *::after { animation: none !important; transition: none !important; }
</style>
