<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useAsync } from '@/composables/useAsync'
import { useSession } from '@/stores/session'
import { useUi } from '@/stores/ui'
import { apiPost } from '@/api/client'
import PageHeader from '@/components/common/PageHeader.vue'
import StatCard from '@/components/common/StatCard.vue'
import AlertBar from '@/components/common/AlertBar.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import Modal from '@/components/common/Modal.vue'
import Icon from '@/components/common/Icon.vue'
import AiAvatar from '@/components/art/AiAvatar.vue'

const router = useRouter()
const session = useSession()
const ui = useUi()

// 「当前孩子」是本屏数据的唯一口径：切换孩子后重新取数
// 取数参数用普通对象：useAsync 会把它原样传给接口（Ref 参数不会被解包）
const params = { childId: session.childId }
const { data, loading, error, reload } = useAsync<any>('/v1/parent/home', params)

// 切换「当前孩子」后重新取数
watch(function () { return session.childId }, function (id) {
  params.childId = id
  reload()
})

const showSkeleton = computed(function () { return loading.value && !data.value })
const isEmpty = computed(function () { return ui.state === 'empty' })
const degraded = computed(function () { return ui.state === 'degraded' })

// 首屏密度（规格书 Q-19）：首屏只放 3 条核心结论，指标 / 课程 / 作业流 / 待办下沉到可展开的明细区
const detailOpen = ref(false)

const conclusions = computed(function () {
  const d = data.value
  if (!d) return []
  const tl = d.todayTimeline || []
  const signed = tl.filter(function (t: any) { return t.tag && t.tag.text === '已出勤' }).length
  const waiting = tl.filter(function (t: any) { return t.tag && t.tag.text === '待考勤' }).length
  const rateRow = (d.stats || []).find(function (s: any) { return s.label === '作业完成率' })
  const rate = rateRow ? rateRow.value : '—'
  const ungraded = (d.homeworkFeed || []).filter(function (h: any) { return h.tag && h.tag.text === '待批改' }).length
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
      tag: degraded.value ? '已降级' : '已更新',
      tone: degraded.value ? 'warn' : 'info',
      text: degraded.value ? d.aiBrief.fallback : d.aiBrief.text,
      route: d.aiBrief.route,
      action: d.aiBrief.actionLabel
    }
  ]
})

// 结论卡图标：仅做视觉识别，不改变结论口径
const conclusionIcons: Record<string, string> = { attend: 'check-circle', homework: 'clipboard', ai: 'sparkles' }

// 首屏下沉入口：图表 / 长列表都在二级页，首屏不再堆叠
const downLinks = [
  { route: '/parent/report', label: '学情报告', icon: 'chart', note: '成绩趋势与错题' },
  { route: '/parent/schedule', label: '课表与考勤', icon: 'calendar', note: '每日到校记录' },
  { route: '/parent/portfolio', label: '成长档案', icon: 'trophy', note: '荣誉与作品' },
  { route: '/parent/fees', label: '服务与缴费', icon: 'wallet', note: '账单与发票' }
]

// 本次会话提交的请假记录（演示：写入本页待办提醒）
const leaveTodos = ref<any[]>([])

// ---- 请假申请弹窗 ----
const leaveOpen = ref(false)
const submitting = ref(false)
const leaveForm = reactive({ type: '病假', date: '', reason: '' })
const leaveErrors = ref<Record<string, string>>({})

function openLeave() {
  leaveForm.type = '病假'
  leaveForm.date = '2026-12-10'
  leaveForm.reason = ''
  leaveErrors.value = {}
  leaveOpen.value = true
}

function validateLeave(): boolean {
  const e: Record<string, string> = {}
  if (!leaveForm.type) e.type = '请选择请假类型'
  if (!leaveForm.date) e.date = '请选择请假日期'
  if (!leaveForm.reason.trim()) e.reason = '请简单说明请假原因'
  leaveErrors.value = e
  return Object.keys(e).length === 0
}

async function submitLeave() {
  if (!validateLeave()) return
  submitting.value = true
  try {
    await apiPost('/v1/parent/leave', {
      childId: session.childId,
      type: leaveForm.type,
      date: leaveForm.date,
      reason: leaveForm.reason.trim()
    })
    leaveTodos.value.unshift({
      id: 'lv-' + Date.now(),
      label: '请假申请 · ' + leaveForm.type + ' ' + leaveForm.date + '（' + session.child.name + '）',
      tag: { text: '待审批', tone: 'info' },
      route: '/parent/schedule'
    })
    ui.toast('请假申请已提交，等待班主任审批')
    leaveOpen.value = false
  } catch (e: any) {
    ui.toast(e.userMessage || '这次提交没能完成，请稍后再试一次。', 'bad')
  } finally {
    submitting.value = false
  }
}

const todos = computed(function () {
  const base = data.value ? data.value.todos : []
  return leaveTodos.value.concat(base)
})

function goTile(t: any) {
  if (t.kind === 'dialog') openLeave()
  else if (t.route) router.push(t.route)
}

defineOptions({ name: 'parent-home-HomeView' })
</script>

<template>
  <div class="pf-page pf-home">
    <PageHeader
      :title="'您好，' + session.user.name + '！'"
      :subtitle="'随时掌握' + session.child.name + '的学习与成长动态'"
      hero
      hero-theme="campus"
    >
      <template #icon>
        <Icon name="sprout" :size="24" style="color: var(--color-primary)" />
      </template>
    </PageHeader>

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
      <!-- 首屏：只有 3 条核心结论，图表与明细不进首屏 -->
      <section class="pf-fold" aria-label="今日核心结论">
        <div class="pf-sec-head">
          <div class="pf-sec-title-wrap">
            <span class="pf-sec-mark" aria-hidden="true"><Icon name="sparkles" :size="16" /></span>
            <h2 class="pf-sec-title">今天，先看这三件事</h2>
          </div>
          <p class="pf-sec-note">出勤、作业与 AI 简报，一眼了解</p>
        </div>

        <div class="pf-conclusions">
          <article v-for="c in conclusions" :key="c.key" class="card pf-c" :class="['pf-c--' + c.key, 'pf-c--' + c.tone]">
            <div class="card-body pf-c-body">
              <div class="pf-c-top">
                <span class="pf-c-id">
                  <span class="pf-c-ico" aria-hidden="true"><Icon :name="conclusionIcons[c.key] || 'check-circle'" :size="20" /></span>
                  <span class="pf-c-label">{{ c.label }}</span>
                </span>
                <span class="tag num" :class="'tag-' + c.tone">{{ c.tag }}</span>
              </div>

              <template v-if="c.key === 'ai'">
                <div class="pf-c-brief">
                  <AiAvatar :size="48" />
                  <p class="pf-c-text pf-c-text--brief num">{{ c.text }}</p>
                </div>
              </template>
              <template v-else>
                <div class="pf-c-figure">
                  <b class="num pf-c-value">{{ c.value }}</b>
                  <span class="pf-c-rule" aria-hidden="true" />
                </div>
                <p class="pf-c-text num">{{ c.text }}</p>
              </template>

              <button class="pf-c-link" type="button" @click="router.push(c.route)">
                <span>{{ c.action }}</span>
                <Icon name="chev-r" :size="14" />
              </button>
            </div>
          </article>
        </div>
      </section>

      <div class="pf-more">
        <button class="btn pf-toggle" type="button" :aria-expanded="detailOpen" aria-controls="pf-detail" @click="detailOpen = !detailOpen">
          <Icon :name="detailOpen ? 'chev-u' : 'chev-d'" :size="16" />
          {{ detailOpen ? '收起明细' : '展开全部明细' }}
        </button>
        <p class="pf-more-note">学习时长、今日课表、作业动态与待办提醒，都在这里</p>
      </div>

      <nav class="pf-down" aria-label="更多成长视角">
        <div class="pf-sec-head pf-sec-head--tight">
          <h2 class="pf-sec-title">继续了解</h2>
          <p class="pf-sec-note">成长不只看一页，这些地方也记录着</p>
        </div>
        <button v-for="l in downLinks" :key="l.route" class="pf-down-link" type="button" @click="router.push(l.route)">
          <span class="pf-down-ico" aria-hidden="true"><Icon :name="l.icon" :size="20" /></span>
          <span class="pf-down-text">
            <span class="pf-down-label">{{ l.label }}</span>
            <span class="pf-down-note">{{ l.note }}</span>
          </span>
          <Icon class="pf-down-arrow" name="chev-r" :size="16" />
        </button>
      </nav>

      <!-- 展开的明细：指标 / 课程 / 作业 / 待办 / 快捷入口 -->
      <div v-show="detailOpen" id="pf-detail" class="pf-detail">
        <section class="stats pf-stats" aria-label="本周学习概览">
          <StatCard v-for="(s, i) in data.stats" :key="s.label" :item="s" class="num" :class="'pf-stat-' + i" />
        </section>

        <section class="pf-cols">
          <div class="pf-col">
            <!-- 今日课程与考勤 -->
            <div class="card pf-panel">
              <div class="card-head pf-panel-head">
                <span class="pf-panel-ico" aria-hidden="true"><Icon name="calendar" :size="20" /></span>
                <h3>今日课程与考勤</h3>
                <button class="pf-text-link" type="button" @click="router.push('/parent/schedule')">
                  查看详情<Icon name="chev-r" :size="14" />
                </button>
              </div>
              <div class="card-body pf-panel-body">
                <ol class="pf-timeline">
                  <li v-for="(it, i) in data.todayTimeline" :key="i" class="pf-tl" :class="{ 'is-muted': it.muted }">
                    <span class="pf-tl-dot" aria-hidden="true">
                      <Icon v-if="!it.muted" name="check" :size="12" />
                    </span>
                    <div class="pf-tl-main">
                      <div class="pf-tl-top">
                        <span class="pf-tl-time num">{{ it.time }}</span>
                        <span v-if="it.tag" class="tag num" :class="it.tag.tone ? 'tag-' + it.tag.tone : ''">{{ it.tag.text }}</span>
                      </div>
                      <div class="pf-tl-title num">{{ it.title }}</div>
                    </div>
                  </li>
                </ol>
              </div>
            </div>

            <!-- 近期作业与成绩动态 -->
            <div class="card pf-panel">
              <div class="card-head pf-panel-head">
                <span class="pf-panel-ico" aria-hidden="true"><Icon name="clipboard" :size="20" /></span>
                <h3>近期作业与成绩动态</h3>
                <button class="pf-text-link" type="button" @click="router.push('/parent/report')">
                  查看全部<Icon name="chev-r" :size="14" />
                </button>
              </div>
              <div class="pf-feed">
                <button v-for="row in data.homeworkFeed" :key="row.id" class="pf-feed-row" type="button" @click="router.push('/parent/report')">
                  <span class="pf-feed-ico" aria-hidden="true"><Icon name="pen" :size="16" /></span>
                  <span class="pf-feed-main">
                    <span class="pf-feed-title num">{{ row.title }}</span>
                    <span class="pf-feed-sub num">{{ row.sub }}</span>
                  </span>
                  <span v-if="row.tag" class="tag num" :class="row.tag.tone ? 'tag-' + row.tag.tone : ''">{{ row.tag.text }}</span>
                </button>
              </div>
            </div>
          </div>

          <div class="pf-col pf-col--side">
            <!-- 待办提醒 -->
            <div class="card pf-panel">
              <div class="card-head pf-panel-head">
                <span class="pf-panel-ico pf-panel-ico--warm" aria-hidden="true"><Icon name="bell" :size="20" /></span>
                <h3>待办提醒</h3>
                <span class="pf-count num" :aria-label="'共 ' + todos.length + ' 项待办'">{{ todos.length }}</span>
              </div>
              <div class="pf-todos">
                <button v-for="t in todos" :key="t.id" class="pf-todo-row" type="button" @click="router.push(t.route || '/parent/home')">
                  <span class="pf-todo-mark" aria-hidden="true" />
                  <span class="pf-todo-label num">{{ t.label }}</span>
                  <span v-if="t.tag" class="tag num" :class="'tag-' + t.tag.tone">{{ t.tag.text }}</span>
                </button>
              </div>
            </div>

            <!-- 快捷入口 -->
            <div class="card pf-panel">
              <div class="card-head pf-panel-head">
                <span class="pf-panel-ico" aria-hidden="true"><Icon name="grid" :size="20" /></span>
                <h3>快捷入口</h3>
              </div>
              <div class="card-body pf-panel-body">
                <div class="pf-quick">
                  <button v-for="t in data.quickEntries" :key="t.key" class="pf-quick-tile" type="button" @click="goTile(t)">
                    <span class="pf-quick-ico" aria-hidden="true"><Icon :name="t.icon" :size="20" /></span>
                    <b>{{ t.label }}</b>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>
    </template>

    <!-- 请假申请 -->
    <Modal :open="leaveOpen" title="请假申请" size="sm" @close="leaveOpen = false">
      <div class="field">
        <label for="ph-leave-type">请假类型</label>
        <div class="field-stack">
          <select id="ph-leave-type" v-model="leaveForm.type" class="select">
            <option v-for="t in (data && data.leaveTypes) || ['病假', '事假', '其他']" :key="t" :value="t">{{ t }}</option>
          </select>
          <p v-if="leaveErrors.type" class="field-error">{{ leaveErrors.type }}</p>
        </div>
      </div>
      <div class="field">
        <label for="ph-leave-date">请假日期</label>
        <div class="field-stack">
          <input id="ph-leave-date" v-model="leaveForm.date" type="date" class="input" :class="{ 'is-error': leaveErrors.date }" />
          <p v-if="leaveErrors.date" class="field-error">{{ leaveErrors.date }}</p>
        </div>
      </div>
      <div class="field">
        <label for="ph-leave-reason">请假事由</label>
        <div class="field-stack">
          <textarea
            id="ph-leave-reason"
            v-model="leaveForm.reason"
            class="input"
            placeholder="请简单说明请假原因"
            :class="{ 'is-error': leaveErrors.reason }"
          />
          <p v-if="leaveErrors.reason" class="field-error">{{ leaveErrors.reason }}</p>
        </div>
      </div>
      <p class="hint">提交后将同步给班主任审批，并计入考勤记录。</p>
      <template #foot>
        <button class="btn" type="button" @click="leaveOpen = false">取消</button>
        <button class="btn btn-primary" type="button" :disabled="submitting" @click="submitLeave">
          {{ submitting ? '正在提交…' : '提交申请' }}
        </button>
      </template>
    </Modal>
  </div>
</template>

<style scoped>
/* =========================================================
   家长端 · 成长晨报（G-01）
   气质：被理解、可信任、温暖但不焦虑。
   全部颜色来自设计令牌；字号只用 12 / 14 / 20 / 24；间距 8 的倍数。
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

/* ---------- 区块标题 ---------- */
.pf-sec-head {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 8px 16px;
  margin-bottom: 16px;
}
.pf-sec-head--tight { margin-bottom: 8px; }
.pf-sec-title-wrap { display: inline-flex; align-items: center; gap: 8px; min-width: 0; }
.pf-sec-mark {
  display: inline-grid;
  place-items: center;
  width: 32px;
  height: 32px;
  border-radius: 50%;
  color: var(--color-accent-700);
  background: color-mix(in srgb, var(--color-accent) 18%, transparent);
  flex-shrink: 0;
}
.pf-sec-title {
  font-size: 20px;
  font-weight: 700;
  line-height: 1.4;
  letter-spacing: -.01em;
  color: var(--color-ink);
}
.pf-sec-note {
  font-size: 12px;
  line-height: 1.6;
  color: var(--color-muted);
}

/* ---------- 三条核心结论：三种不同的叙述节奏 ---------- */
.pf-conclusions {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 16px;
}
.page .pf-home .pf-c {
  position: relative;
  overflow: hidden;
  border-radius: 20px;
  border-color: color-mix(in srgb, var(--color-primary) 9%, var(--color-line));
  background:
    linear-gradient(165deg, color-mix(in srgb, var(--color-primary) 5%, var(--color-surface)) 0%, var(--color-surface) 46%);
  box-shadow:
    0 1px 2px color-mix(in srgb, var(--color-primary-900) 4%, transparent),
    0 20px 40px -30px color-mix(in srgb, var(--color-primary-900) 26%, transparent);
  transition: transform var(--dur-2) var(--ease-out), box-shadow var(--dur-2) var(--ease-out);
}
.page .pf-home .pf-c:hover {
  transform: translateY(-2px);
  box-shadow:
    0 1px 2px color-mix(in srgb, var(--color-primary-900) 5%, transparent),
    0 24px 44px -28px color-mix(in srgb, var(--color-primary-900) 30%, transparent);
}
.page .pf-home .pf-c::before {
  content: "";
  position: absolute;
  inset: 0 0 auto 0;
  height: 4px;
  background: linear-gradient(90deg, var(--color-primary), color-mix(in srgb, var(--color-primary) 0%, transparent));
  opacity: .8;
}
.page .pf-home .pf-c--homework {
  border-color: color-mix(in srgb, var(--color-accent) 22%, var(--color-line));
  background:
    linear-gradient(165deg, color-mix(in srgb, var(--color-accent) 8%, var(--color-surface)) 0%, var(--color-surface) 48%);
}
.page .pf-home .pf-c--homework::before {
  background: linear-gradient(90deg, var(--color-accent), color-mix(in srgb, var(--color-accent) 0%, transparent));
}
.page .pf-home .pf-c--ai {
  border-color: color-mix(in srgb, var(--color-primary) 16%, var(--color-line));
  background:
    radial-gradient(260px 160px at 100% 0%, color-mix(in srgb, var(--color-accent) 16%, transparent), transparent 72%),
    linear-gradient(140deg, color-mix(in srgb, var(--color-primary-50) 78%, var(--color-surface)) 0%, var(--color-surface) 62%);
}
.page .pf-home .pf-c--ai::before {
  background: linear-gradient(90deg, var(--color-primary) 0%, var(--color-accent) 100%);
}
.pf-c-body {
  display: flex;
  flex-direction: column;
  gap: 16px;
  height: 100%;
  padding: 24px;
}
.pf-c-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.pf-c-id { display: inline-flex; align-items: center; gap: 8px; min-width: 0; }
.pf-c-ico {
  width: 40px;
  height: 40px;
  border-radius: 14px;
  display: inline-grid;
  place-items: center;
  flex-shrink: 0;
  color: var(--color-primary);
  background: color-mix(in srgb, var(--color-primary) 10%, var(--color-surface));
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--color-primary) 10%, transparent);
}
.pf-c--homework .pf-c-ico {
  color: var(--color-accent-700);
  background: color-mix(in srgb, var(--color-accent) 16%, var(--color-surface));
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--color-accent) 22%, transparent);
}
.pf-c--ai .pf-c-ico {
  color: var(--color-primary-700);
  background: linear-gradient(140deg, var(--color-primary-50), color-mix(in srgb, var(--color-accent) 18%, var(--color-surface)));
}
.pf-c-label {
  font-size: 14px;
  font-weight: 700;
  color: var(--color-ink);
  letter-spacing: .01em;
}
.pf-c-figure { display: flex; align-items: center; gap: 16px; }
.pf-c-value {
  font-size: 24px;
  font-weight: 700;
  line-height: 1.25;
  letter-spacing: -.02em;
  color: var(--color-ink);
  white-space: nowrap;
}
.pf-c-rule {
  flex: 1;
  height: 1px;
  background: linear-gradient(90deg, color-mix(in srgb, var(--color-primary) 20%, transparent), transparent);
}
.pf-c--homework .pf-c-rule {
  background: linear-gradient(90deg, color-mix(in srgb, var(--color-accent) 40%, transparent), transparent);
}
.pf-c-text {
  margin: 0;
  font-size: 14px;
  line-height: 1.7;
  color: var(--color-ink-2);
  flex: 1;
  text-wrap: pretty;
}
.pf-c-brief {
  display: flex;
  align-items: flex-start;
  gap: 16px;
  flex: 1;
}
.pf-c-brief :deep(.ai-avatar) { flex-shrink: 0; }
.pf-c-text--brief { flex: 1; min-width: 0; }
.pf-c-link {
  align-self: flex-start;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 32px;
  padding: 0 8px 0 0;
  border: 0;
  background: transparent;
  color: var(--color-primary);
  font-size: 14px;
  font-weight: 600;
  line-height: 1;
  white-space: nowrap;
  cursor: pointer;
  border-radius: 8px;
  transition: color var(--dur-1);
}
.pf-c-link:hover { color: var(--color-primary-700); }
.pf-c-link .ico { flex-shrink: 0; }

/* ---------- 展开明细控制条 ---------- */
.pf-more {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 16px;
  margin-top: 24px;
}
.btn.pf-toggle {
  min-height: 40px;
  padding: 0 24px;
  color: var(--color-primary-700);
  background: var(--color-surface);
  border-color: color-mix(in srgb, var(--color-primary) 24%, var(--color-line));
  box-shadow: 0 8px 20px -16px color-mix(in srgb, var(--color-primary-900) 40%, transparent);
}
.btn.pf-toggle:hover {
  background: color-mix(in srgb, var(--color-primary) 6%, var(--color-surface));
  border-color: color-mix(in srgb, var(--color-primary) 40%, transparent);
}
.pf-more-note {
  font-size: 12px;
  line-height: 1.6;
  color: var(--color-muted);
}

/* ---------- 继续了解：四个成长入口 ---------- */
.pf-down {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 16px;
  margin-top: 24px;
}
.pf-down > .pf-sec-head { grid-column: 1 / -1; margin-bottom: 0; }
.pf-down-link {
  display: flex;
  align-items: center;
  gap: 16px;
  width: 100%;
  padding: 16px;
  text-align: left;
  border: 1px solid color-mix(in srgb, var(--color-primary) 8%, var(--color-line));
  border-radius: 20px;
  background: color-mix(in srgb, var(--color-surface) 92%, transparent);
  color: var(--color-ink);
  cursor: pointer;
  font: inherit;
  transition: transform var(--dur-2) var(--ease-out), border-color var(--dur-1), box-shadow var(--dur-2);
}
.pf-down-link:hover {
  transform: translateY(-2px);
  border-color: color-mix(in srgb, var(--color-primary) 26%, transparent);
  box-shadow: 0 16px 32px -24px color-mix(in srgb, var(--color-primary-900) 36%, transparent);
}
.pf-down-ico {
  width: 40px;
  height: 40px;
  border-radius: 14px;
  display: inline-grid;
  place-items: center;
  flex-shrink: 0;
  color: var(--color-primary);
  background: color-mix(in srgb, var(--color-primary) 9%, var(--color-surface));
}
.pf-down-link:nth-of-type(2n) .pf-down-ico {
  color: var(--color-accent-700);
  background: color-mix(in srgb, var(--color-accent) 15%, var(--color-surface));
}
.pf-down-text { display: flex; flex-direction: column; gap: 8px; min-width: 0; flex: 1; }
.pf-down-label { font-size: 14px; font-weight: 700; line-height: 1.3; color: var(--color-ink); white-space: nowrap; }
.pf-down-note { font-size: 12px; line-height: 1.4; color: var(--color-muted); }
.pf-down-arrow { color: var(--color-faint); flex-shrink: 0; }
.pf-down-link:hover .pf-down-arrow { color: var(--color-primary); }

/* ---------- 展开后的明细 ---------- */
.pf-detail { margin-top: 24px; }
.page .pf-home .pf-stats { gap: 16px; }
.page .pf-home .pf-stats :deep(.stat) {
  align-items: center;
  gap: 16px;
  padding: 16px 24px;
  border-radius: 20px;
  border-color: color-mix(in srgb, var(--color-primary) 8%, var(--color-line));
  background: linear-gradient(160deg, var(--color-surface) 0%, color-mix(in srgb, var(--color-primary) 4%, var(--color-surface)) 100%);
}
.page .pf-home .pf-stats :deep(.stat-ico) {
  width: 48px;
  height: 48px;
  border-radius: 16px;
  color: var(--color-primary);
  background: color-mix(in srgb, var(--color-primary) 10%, var(--color-surface));
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--color-primary) 10%, transparent);
}
.page .pf-home .pf-stats :deep(.pf-stat-1 .stat-ico) {
  color: var(--color-success);
  background: color-mix(in srgb, var(--color-success) 10%, var(--color-surface));
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--color-success) 14%, transparent);
}
.page .pf-home .pf-stats :deep(.pf-stat-2 .stat-ico) {
  color: var(--color-accent-700);
  background: color-mix(in srgb, var(--color-accent) 16%, var(--color-surface));
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--color-accent) 20%, transparent);
}
.page .pf-home .pf-stats :deep(.pf-stat-3 .stat-ico) {
  color: var(--color-info);
  background: color-mix(in srgb, var(--color-info) 10%, var(--color-surface));
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--color-info) 14%, transparent);
}
.page .pf-home .pf-stats :deep(.stat-label) { font-size: 12px; color: var(--color-muted); }
.page .pf-home .pf-stats :deep(.stat-value) {
  font-size: 24px;
  font-weight: 700;
  color: var(--color-ink);
  margin-top: 8px;
  letter-spacing: -.01em;
}
.page .pf-home .pf-stats :deep(.stat-value small) { font-size: 12px; color: var(--color-muted); margin-left: 8px; }

.pf-cols {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 360px;
  gap: 16px;
  align-items: start;
  margin-top: 16px;
}
.pf-col { display: flex; flex-direction: column; gap: 16px; min-width: 0; }
.page .pf-home .pf-panel {
  border-radius: 20px;
  border-color: color-mix(in srgb, var(--color-primary) 8%, var(--color-line));
  background: var(--color-surface);
  box-shadow:
    0 1px 2px color-mix(in srgb, var(--color-primary-900) 4%, transparent),
    0 18px 36px -30px color-mix(in srgb, var(--color-primary-900) 26%, transparent);
  overflow: hidden;
}
.page .pf-home .pf-panel-head {
  display: flex;
  align-items: center;
  flex-wrap: nowrap;
  gap: 8px;
  padding: 16px 24px;
  border-bottom: 1px solid color-mix(in srgb, var(--color-primary) 8%, var(--color-line));
}
.pf-panel-ico {
  width: 32px;
  height: 32px;
  border-radius: 12px;
  display: inline-grid;
  place-items: center;
  flex-shrink: 0;
  color: var(--color-primary);
  background: color-mix(in srgb, var(--color-primary) 9%, var(--color-surface));
}
.pf-panel-ico--warm { color: var(--color-accent-700); background: color-mix(in srgb, var(--color-accent) 16%, var(--color-surface)); }
.page .pf-home .pf-panel-head h3 {
  font-size: 20px;
  font-weight: 700;
  line-height: 1.4;
  letter-spacing: -.01em;
  color: var(--color-ink);
  min-width: 0;
}
.pf-text-link {
  margin-left: auto;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 32px;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--color-muted);
  font-size: 14px;
  font-weight: 500;
  white-space: nowrap;
  cursor: pointer;
  border-radius: 8px;
  transition: color var(--dur-1);
}
.pf-text-link:hover { color: var(--color-primary); }
.page .pf-home .pf-panel-body { padding: 24px; }

/* 今日课程：一条轻盈的成长时间线 */
.pf-timeline { position: relative; display: flex; flex-direction: column; gap: 24px; margin: 0; padding: 0; }
.pf-timeline::before {
  content: "";
  position: absolute;
  left: 15px;
  top: 16px;
  bottom: 16px;
  width: 2px;
  border-radius: 2px;
  background: linear-gradient(180deg, color-mix(in srgb, var(--color-primary) 26%, transparent), color-mix(in srgb, var(--color-line-2) 80%, transparent));
}
.pf-tl { position: relative; display: flex; align-items: flex-start; gap: 16px; min-width: 0; }
.pf-tl-dot {
  position: relative;
  z-index: 1;
  display: inline-grid;
  place-items: center;
  width: 32px;
  height: 32px;
  border-radius: 50%;
  flex-shrink: 0;
  color: var(--color-success);
  background: color-mix(in srgb, var(--color-success-bg) 88%, var(--color-surface));
  box-shadow: 0 0 0 4px var(--color-surface);
}
.pf-tl.is-muted .pf-tl-dot {
  color: var(--color-muted);
  background: var(--color-surface-3);
}
.pf-tl.is-muted .pf-tl-dot::after {
  content: "";
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--color-faint);
  opacity: .55;
}
.pf-tl-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 8px; padding-top: 0; }
.pf-tl-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
.pf-tl-time { font-size: 12px; line-height: 1.5; color: var(--color-muted); letter-spacing: .01em; }
.pf-tl-title {
  font-size: 14px;
  font-weight: 600;
  line-height: 1.55;
  color: var(--color-ink);
}
.pf-tl.is-muted .pf-tl-title { color: var(--color-ink-2); }

/* 作业动态 */
.pf-feed { display: flex; flex-direction: column; padding: 8px; }
.pf-feed-row {
  display: flex;
  align-items: center;
  gap: 16px;
  width: 100%;
  min-height: 64px;
  padding: 16px;
  border: 0;
  border-radius: 16px;
  background: transparent;
  text-align: left;
  font: inherit;
  color: var(--color-ink);
  cursor: pointer;
  transition: background var(--dur-1);
}
.pf-feed-row:hover { background: color-mix(in srgb, var(--color-primary) 5%, var(--color-surface-2)); }
.pf-feed-row + .pf-feed-row { border-top: 1px solid color-mix(in srgb, var(--color-primary) 7%, var(--color-line)); border-top-left-radius: 0; border-top-right-radius: 0; }
.pf-feed-ico {
  width: 36px;
  height: 36px;
  border-radius: 12px;
  display: inline-grid;
  place-items: center;
  flex-shrink: 0;
  color: var(--color-primary);
  background: color-mix(in srgb, var(--color-primary) 8%, var(--color-surface));
}
.pf-feed-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 8px; }
.pf-feed-title { font-size: 14px; font-weight: 600; line-height: 1.45; color: var(--color-ink); overflow-wrap: anywhere; }
.pf-feed-sub { font-size: 12px; line-height: 1.4; color: var(--color-muted); }
.pf-feed-row .tag { flex-shrink: 0; }

/* 待办提醒 */
.pf-count {
  margin-left: auto;
  min-width: 32px;
  height: 32px;
  padding: 0 8px;
  border-radius: 999px;
  display: inline-grid;
  place-items: center;
  font-size: 14px;
  font-weight: 700;
  color: var(--color-accent-700);
  background: color-mix(in srgb, var(--color-accent) 16%, var(--color-surface));
}
.pf-todos { display: flex; flex-direction: column; padding: 8px; }
.pf-todo-row {
  display: grid;
  grid-template-columns: 16px minmax(0, 1fr) auto;
  align-items: start;
  gap: 8px;
  width: 100%;
  padding: 16px;
  border: 0;
  border-radius: 16px;
  background: transparent;
  text-align: left;
  font: inherit;
  color: var(--color-ink);
  cursor: pointer;
  transition: background var(--dur-1);
}
.pf-todo-row:hover { background: color-mix(in srgb, var(--color-accent) 8%, var(--color-surface-2)); }
.pf-todo-mark {
  width: 8px;
  height: 8px;
  margin-top: 8px;
  border-radius: 50%;
  background: var(--color-accent);
  box-shadow: 0 0 0 4px color-mix(in srgb, var(--color-accent) 16%, transparent);
}
.pf-todo-label {
  font-size: 14px;
  line-height: 1.65;
  color: var(--color-ink-2);
  overflow-wrap: anywhere;
}
.pf-todo-row .tag { margin-top: 0; align-self: start; flex-shrink: 0; }

/* 快捷入口 */
.pf-quick { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
.pf-quick-tile {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 104px;
  padding: 16px 8px;
  border: 1px solid color-mix(in srgb, var(--color-primary) 8%, var(--color-line));
  border-radius: 16px;
  background: color-mix(in srgb, var(--color-primary) 3%, var(--color-surface));
  color: var(--color-ink);
  font: inherit;
  cursor: pointer;
  transition: transform var(--dur-2) var(--ease-out), border-color var(--dur-1), background var(--dur-1), box-shadow var(--dur-2);
}
.pf-quick-tile:hover {
  transform: translateY(-2px);
  border-color: color-mix(in srgb, var(--color-primary) 24%, transparent);
  background: var(--color-surface);
  box-shadow: 0 12px 24px -20px color-mix(in srgb, var(--color-primary-900) 40%, transparent);
}
.pf-quick-ico {
  width: 40px;
  height: 40px;
  border-radius: 14px;
  display: inline-grid;
  place-items: center;
  color: var(--color-primary);
  background: color-mix(in srgb, var(--color-primary) 10%, var(--color-surface));
}
.pf-quick-tile:nth-child(2) .pf-quick-ico {
  color: var(--color-accent-700);
  background: color-mix(in srgb, var(--color-accent) 16%, var(--color-surface));
}
.pf-quick-tile:nth-child(3) .pf-quick-ico {
  color: var(--color-success);
  background: color-mix(in srgb, var(--color-success) 10%, var(--color-surface));
}
.pf-quick-tile b { font-size: 14px; font-weight: 600; line-height: 1.3; white-space: nowrap; }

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
  .pf-cols { grid-template-columns: minmax(0, 1fr); }
  .pf-col--side { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); align-items: start; }
  .pf-down { grid-template-columns: repeat(2, minmax(0, 1fr)); }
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
  .pf-sec-head { gap: 8px; margin-bottom: 16px; }
  .pf-conclusions { grid-template-columns: minmax(0, 1fr); gap: 16px; }
  .pf-c-body { padding: 24px; gap: 16px; }
  .pf-more { margin-top: 24px; gap: 8px; }
  .pf-down { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px 16px; margin-top: 24px; }
  .pf-down-link { padding: 16px; gap: 8px; align-items: flex-start; }
  .pf-down-ico { width: 32px; height: 32px; border-radius: 10px; }
  .pf-down-text { gap: 8px; }
  .pf-down-arrow { display: none; }
  .pf-stats.stats { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; }
  .page .pf-home .pf-stats :deep(.stat) { padding: 16px; gap: 8px; align-items: center; }
  .page .pf-home .pf-stats :deep(.stat > div) { min-width: 0; flex: 1; }
  .page .pf-home .pf-stats :deep(.stat-ico) { width: 40px; height: 40px; border-radius: 14px; }
  .page .pf-home .pf-stats :deep(.stat-value) { font-size: 20px; margin-top: 8px; white-space: normal; }
  .page .pf-home .pf-stats :deep(.stat-value small) { margin-left: 8px; }
  .pf-col--side { display: flex; }
  .pf-cols { margin-top: 8px; }
  .page .pf-home .pf-panel-head { padding: 16px; }
  .page .pf-home .pf-panel-body { padding: 16px; }
  .pf-feed { padding: 8px; }
  .pf-feed-row { padding: 16px 8px; gap: 8px; }
  .pf-todos { padding: 8px; }
  .pf-todo-row { padding: 16px 8px; gap: 8px; }
}

/* ---------- 减少动效：全停 ---------- */
@media (prefers-reduced-motion: reduce) {
  .page .pf-home *,
  .page .pf-home *::before,
  .page .pf-home *::after { animation: none !important; transition: none !important; }
  .page .pf-home .pf-c:hover,
  .page .pf-home .pf-down-link:hover,
  .page .pf-home .pf-quick-tile:hover,
  .page .pf-home :deep(.stat:hover) { transform: none !important; }
}
:global(html[data-motion="off"]) .page .pf-home *,
:global(html[data-motion="off"]) .page .pf-home *::before,
:global(html[data-motion="off"]) .page .pf-home *::after { animation: none !important; transition: none !important; }
:global(html[data-motion="off"]) .page .pf-home .pf-c:hover,
:global(html[data-motion="off"]) .page .pf-home .pf-down-link:hover,
:global(html[data-motion="off"]) .page .pf-home .pf-quick-tile:hover,
:global(html[data-motion="off"]) .page .pf-home :deep(.stat:hover) { transform: none !important; }
</style>
