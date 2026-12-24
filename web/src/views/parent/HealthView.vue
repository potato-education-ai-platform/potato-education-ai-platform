<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useAsync } from '@/composables/useAsync'
import { useSession } from '@/stores/session'
import { useUi } from '@/stores/ui'
import { apiPost, newIdempotencyKey } from '@/api/client'
import PageHeader from '@/components/common/PageHeader.vue'
import StatCard from '@/components/common/StatCard.vue'
import AlertBar from '@/components/common/AlertBar.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import Modal from '@/components/common/Modal.vue'
import Icon from '@/components/common/Icon.vue'
import BarChart from '@/components/charts/BarChart.vue'
import DonutChart from '@/components/charts/DonutChart.vue'
import MascotArt from '@/components/art/MascotArt.vue'

const router = useRouter()
const session = useSession()
const ui = useUi()

// 接口参数只取已确认孩子的 session.childId（session.child 为空时传空串，接口返回空态负载）
const currentChildId = computed(function () { return session.child ? session.childId : '' })
const childName = computed(function () { return session.child ? session.child.name : '' })

const params = { childId: currentChildId.value }
const { data, loading, error, reload } = useAsync<any>('/v1/bff/parent/health', params)

// 切换「当前孩子」后重新取数
watch(currentChildId, function (id) {
  params.childId = id
  reload()
  counselOpen.value = false
})

// 未确认孩子 / 接口空态：不展示任何孩子数据
const noChild = computed(function () { return !session.child || !!(data.value && data.value.empty) })
const showSkeleton = computed(function () {
  if (noChild.value || error.value) return false
  if (!data.value) return true
  return data.value.childId !== currentChildId.value
})
const isEmpty = computed(function () { return ui.state === 'empty' })

// 已持久化的预约记录（刷新后仍显示最近一次预约）
const latestBooking = computed(function () {
  if (!data.value || data.value.empty) return null
  const list = data.value.counselBookings || []
  return list.length ? list[0] : null
})

// ---- 预约心理老师弹窗 ----
const counselOpen = ref(false)
const submitting = ref(false)
const counselForm = reactive({ time: '', note: '' })
const counselErrors = ref<Record<string, string>>({})

function openCounsel() {
  if (noChild.value) {
    router.push('/parent/children')
    return
  }
  const times = data.value && data.value.counselTimes ? data.value.counselTimes : []
  counselForm.time = times[0] || ''
  counselForm.note = ''
  counselErrors.value = {}
  counselOpen.value = true
}

async function submitCounsel() {
  if (submitting.value) return
  const e: Record<string, string> = {}
  const times = data.value && data.value.counselTimes ? data.value.counselTimes : []
  if (!counselForm.time) e.time = '请选择预约时间'
  else if (times.indexOf(counselForm.time) < 0) e.time = '请选择有效的预约时间'
  if (counselForm.note.length > 200) e.note = '想说的话请控制在 200 字以内'
  counselErrors.value = e
  if (Object.keys(e).length > 0) return
  submitting.value = true
  try {
    await apiPost('/v1/bff/parent/health/counsel', {
      childId: currentChildId.value,
      time: counselForm.time,
      note: counselForm.note.trim()
    }, newIdempotencyKey())
    counselOpen.value = false
    ui.toast('预约已记录，可在本页查看预约信息')
    reload()
  } catch (err: any) {
    ui.toast(err.userMessage || '这次预约没能完成，请稍后再试一次。', 'bad')
  } finally {
    submitting.value = false
  }
}

defineOptions({ name: 'parent-health-HealthView' })
</script>

<template>
  <div class="pf-page pf-health">
    <PageHeader
      title="身心健康"
      :subtitle="'关注' + (childName || '孩子') + '的体能发展、用眼健康与情绪状态'"
      hero
      hero-theme="campus"
    >
      <template #icon>
        <Icon name="heart" :size="24" style="color: var(--color-primary)" />
      </template>
      <template #actions>
      </template>
    </PageHeader>

    <!-- 未确认孩子：统一空态，不展示任何孩子数据 -->
    <div v-if="noChild" class="card pf-state-card">
      <EmptyState title="还没有已确认的孩子" desc="请先到孩子管理绑定孩子并等待学校确认，确认后这里会显示体测、屏幕时长与情绪状态。">
        <template #action>
          <button class="btn btn-primary" type="button" @click="router.push('/parent/children')">去孩子管理</button>
        </template>
      </EmptyState>
    </div>

    <template v-else>
    <!-- 加载：骨架屏 -->
    <div v-if="showSkeleton" class="pf-skel" aria-hidden="true">
      <section class="pf-stats-skel">
        <div v-for="i in 4" :key="i" class="pf-skel-stat">
          <span class="skeleton pf-skel-ico" />
          <div class="pf-skel-stat-text">
            <span class="skeleton pf-skel-lab" />
            <span class="skeleton pf-skel-val" />
          </div>
        </div>
      </section>
      <div class="pf-health-grid">
        <div class="card pf-panel"><div class="pf-card-body"><div class="skeleton pf-skel-block" /></div></div>
        <div class="card pf-panel"><div class="pf-card-body"><div class="skeleton pf-skel-block" /></div></div>
        <div class="card pf-panel pf-mood"><div class="pf-card-body"><div class="skeleton pf-skel-mood" /></div></div>
      </div>
    </div>

    <!-- 错误 -->
    <AlertBar v-else-if="error" tone="bad" title="身心健康数据没能加载出来">
      {{ error }}
      <template #ops>
        <button class="btn btn-sm" type="button" @click="reload">重新加载</button>
      </template>
    </AlertBar>

    <!-- 空态 -->
    <div v-else-if="isEmpty || !data" class="card pf-state-card">
      <EmptyState title="还没有健康数据" desc="体测、屏幕时长与情绪评估同步后，这里会显示趋势与建议。">
        <template #action>
          <div class="pf-state-actions">
            <button class="btn btn-primary" type="button" @click="ui.setState('default')">回到默认状态</button>
            <button class="btn" type="button" @click="openCounsel">预约心理老师</button>
          </div>
        </template>
      </EmptyState>
    </div>

    <template v-else>
      <!-- 今日健康速览：四张卡片各有颜色语义，但不制造分数焦虑 -->
      <AlertBar tone="warn" style="margin-bottom: 12px">健康档案、体检、屏幕与情绪评估尚未接入；当前不提供医疗或心理诊断建议，页面中的“未接入”不代表健康正常。</AlertBar>
      <section class="stats pf-stats" aria-label="今日健康速览">
        <StatCard v-for="(s, i) in data.stats" :key="s.label" :item="s" class="num" :class="'pf-stat-' + i" />
      </section>

      <div class="pf-health-grid">
        <!-- 体测成绩与趋势 -->
        <section class="card pf-panel pf-fitness" aria-labelledby="pf-fitness-title">
          <div class="pf-panel-head">
            <span class="pf-head-ico pf-head-ico--green" aria-hidden="true"><Icon name="trophy" :size="20" /></span>
            <h3 id="pf-fitness-title">体测成绩与趋势</h3>
            <span class="tag tag-outline pf-head-tag">{{ data.fitness.tag }}</span>
          </div>
          <div class="pf-card-body">
            <div class="pf-chart-well">
              <div class="pf-well-head">
                <span class="pf-well-title">各项目达标率</span>
                <span class="tag" :class="data.fitness.tag === '未接入' ? 'tag-outline' : 'tag-ok num'"><Icon v-if="data.fitness.tag !== '未接入'" name="check" :size="12" />{{ data.fitness.passLine }}</span>
              </div>
              <BarChart :items="data.fitness.bars" class="num" />
            </div>

            <dl class="pf-raw">
              <div v-for="r in data.fitness.raw" :key="r.label" class="pf-raw-item">
                <dt class="num">{{ r.label }}</dt>
                <dd class="num">{{ r.value }}</dd>
              </div>
            </dl>

            <p class="pf-note">
              <Icon name="sprout" :size="16" aria-hidden="true" />
              <span>{{ data.fitness.note }}</span>
            </p>
          </div>
        </section>

        <!-- 用眼护眼与屏幕时长 -->
        <section class="card pf-panel pf-screen" aria-labelledby="pf-screen-title">
          <div class="pf-panel-head">
            <span class="pf-head-ico pf-head-ico--blue" aria-hidden="true"><Icon name="eye" :size="20" /></span>
            <h3 id="pf-screen-title">用眼护眼与屏幕时长</h3>
          </div>
          <div class="pf-card-body">
            <div class="pf-screen-top">
              <div class="pf-donut-wrap">
                <DonutChart
                  :value="data.screen.donut.value"
                  :label="data.screen.donut.label"
                  :sub="data.screen.donut.sub"
                />
              </div>
              <div class="pf-screen-copy">
                <span class="tag" :class="data.screen.tag === '未接入' ? 'tag-outline' : 'tag-ok'"><Icon v-if="data.screen.tag !== '未接入'" name="check" :size="12" />{{ data.screen.tag }}</span>
                <p class="pf-lead num">{{ data.screen.tip }}</p>
                <p class="pf-sub num">{{ data.screen.weekAvg }}</p>
              </div>
            </div>

            <div class="pf-chart-well pf-chart-well--week">
              <div class="pf-well-head">
                <span class="pf-well-title">本周每日屏幕时长</span>
              </div>
              <BarChart :items="data.screen.weekBars" class="num" />
            </div>
          </div>
        </section>

        <!-- 心理健康评估与小贴士：整张暖色卡片收束全页 -->
        <section class="card pf-panel pf-mood" aria-labelledby="pf-mood-title">
          <div class="pf-card-body">
            <div class="pf-mood-head">
              <span class="pf-head-ico pf-head-ico--warm" aria-hidden="true"><Icon name="heart" :size="20" /></span>
              <h3 id="pf-mood-title">心理健康评估与小贴士</h3>
              <span class="tag pf-head-tag" :class="data.mood.tag === '未接入' ? 'tag-outline' : 'tag-ok'">{{ data.mood.tag }}</span>
            </div>

            <div class="pf-mood-main">
              <div class="pf-mood-score">
                <div class="pf-donut-wrap pf-donut-wrap--warm">
                  <DonutChart
                    :value="data.mood.donut.value"
                    :label="data.mood.donut.label"
                    :sub="data.mood.donut.sub"
                    tone="accent"
                  />
                </div>
              </div>
              <div v-if="data.mood.tag !== '未接入'" class="pf-mood-art">
                <MascotArt mood="happy" :size="96" />
              </div>
              <ul class="pf-tips">
                <li v-for="(t, i) in data.mood.tips" :key="i" class="pf-tip">
                  <Icon name="check-circle" :size="16" aria-hidden="true" />
                  <span>{{ t }}</span>
                </li>
              </ul>
              <div class="pf-mood-cta">
                <button class="btn btn-primary pf-mood-btn" type="button" @click="openCounsel">
                  <Icon name="calendar" :size="16" />{{ data.mood.actionLabel }}
                </button>
                <p v-if="latestBooking" class="pf-booked num">
                  已预约：{{ latestBooking.time }}（{{ latestBooking.status }}）
                </p>
              </div>
            </div>
          </div>
        </section>
      </div>
    </template>
    </template>

    <!-- 预约心理老师 -->
    <Modal :open="counselOpen" title="预约心理老师" size="sm" @close="counselOpen = false">
      <div class="field">
        <label for="ph-counsel-time">预约时间</label>
        <div class="field-stack">
          <select id="ph-counsel-time" v-model="counselForm.time" class="select" :disabled="submitting" :aria-invalid="!!counselErrors.time" :aria-describedby="counselErrors.time ? 'ph-counsel-time-err' : undefined">
            <option v-for="t in (data && data.counselTimes) || []" :key="t" :value="t">{{ t }}</option>
          </select>
          <p v-if="counselErrors.time" id="ph-counsel-time-err" class="field-error">{{ counselErrors.time }}</p>
        </div>
      </div>
      <div class="field">
        <label for="ph-counsel-note">想说的话</label>
        <textarea
          id="ph-counsel-note"
          v-model="counselForm.note"
          class="input"
          :disabled="submitting"
          placeholder="可简单描述想聊的话题（选填）"
          :class="{ 'is-error': counselErrors.note }"
          :aria-invalid="!!counselErrors.note"
          :aria-describedby="counselErrors.note ? 'ph-counsel-note-err' : undefined"
        />
        <p v-if="counselErrors.note" id="ph-counsel-note-err" class="field-error">{{ counselErrors.note }}</p>
      </div>
      <p class="hint">{{ data ? data.counselHint : '' }}</p>
      <template #foot>
        <button class="btn" type="button" @click="counselOpen = false">取消</button>
        <button class="btn btn-primary" type="button" :disabled="submitting" @click="submitCounsel">
          {{ submitting ? '正在提交…' : '提交预约' }}
        </button>
      </template>
    </Modal>
  </div>
</template>

<style scoped>
/* =========================================================
   家长端 · 身心健康（G-07）
   气质：安静、松弛、被支持。把「监测」翻译成「今天也在好好长大」。
   颜色只用设计令牌；字号只用 12 / 14 / 20 / 24；间距 8 的倍数。
   ========================================================= */

/* ---------- 页头：与首页同一套晨光信笺 ---------- */
.page .pf-health :deep(.page-head.has-hero) {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto 152px;
  grid-template-areas: "text actions art";
  align-items: center;
  column-gap: 16px;
  row-gap: 8px;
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
.page .pf-health :deep(.page-head.has-hero::before) { display: none; }
.page .pf-health :deep(.page-head.has-hero::after) {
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
.page .pf-health :deep(.page-head .ph-text) { grid-area: text; position: relative; z-index: 1; }
.page .pf-health :deep(.page-head .actions) { grid-area: actions; position: relative; z-index: 1; }
.page .pf-health :deep(.page-head .actions .tag) {
  height: 24px;
  padding: 0 16px;
  border-color: color-mix(in srgb, var(--color-primary) 18%, transparent);
  background: color-mix(in srgb, var(--color-surface) 58%, transparent);
  color: var(--color-muted);
}
.page .pf-health :deep(.page-head h1) {
  font-size: 24px;
  font-weight: 700;
  line-height: 1.35;
  letter-spacing: -.01em;
  color: var(--color-ink);
  gap: 8px;
}
.page .pf-health :deep(.page-head .sub) {
  font-size: 14px;
  line-height: 1.7;
  color: var(--color-ink-2);
  margin-top: 8px;
  max-width: 32em;
}
.page .pf-health :deep(.page-head .hero-art) {
  grid-area: art;
  position: relative;
  display: grid;
  place-items: center;
  width: 152px;
  height: 160px;
  justify-self: end;
  z-index: 1;
}
.page .pf-health :deep(.page-head .hero-art .mascot) { width: 136px; height: 136px; }
.page .pf-health :deep(.page-head .hero-glow) { opacity: .72; }

/* ---------- 健康速览：四张卡片 ---------- */
.page .pf-health .pf-stats { gap: 16px; margin-bottom: 24px; }
.page .pf-health .pf-stats :deep(.stat) {
  align-items: center;
  gap: 16px;
  padding: 16px 24px;
  border-radius: 20px;
  border-color: color-mix(in srgb, var(--color-primary) 8%, var(--color-line));
  background: linear-gradient(160deg, var(--color-surface) 0%, color-mix(in srgb, var(--color-primary) 4%, var(--color-surface)) 100%);
  box-shadow:
    0 1px 2px color-mix(in srgb, var(--color-primary-900) 4%, transparent),
    0 18px 36px -30px color-mix(in srgb, var(--color-primary-900) 24%, transparent);
}
.page .pf-health .pf-stats :deep(.stat-ico) {
  width: 48px;
  height: 48px;
  border-radius: 16px;
  color: var(--color-success);
  background: color-mix(in srgb, var(--color-success) 10%, var(--color-surface));
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--color-success) 14%, transparent);
}
.page .pf-health .pf-stats :deep(.pf-stat-1 .stat-ico) {
  color: var(--color-primary);
  background: color-mix(in srgb, var(--color-primary) 10%, var(--color-surface));
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--color-primary) 10%, transparent);
}
.page .pf-health .pf-stats :deep(.pf-stat-2 .stat-ico) {
  color: var(--color-accent-700);
  background: color-mix(in srgb, var(--color-accent) 16%, var(--color-surface));
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--color-accent) 20%, transparent);
}
.page .pf-health .pf-stats :deep(.pf-stat-3 .stat-ico) {
  color: var(--color-info);
  background: color-mix(in srgb, var(--color-info) 10%, var(--color-surface));
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--color-info) 14%, transparent);
}
.page .pf-health .pf-stats :deep(.stat-label) { font-size: 12px; color: var(--color-muted); }
.page .pf-health .pf-stats :deep(.stat-value) {
  font-size: 24px;
  font-weight: 700;
  color: var(--color-ink);
  margin-top: 8px;
  letter-spacing: -.01em;
}
.page .pf-health .pf-stats :deep(.stat-value small) { font-size: 12px; color: var(--color-muted); margin-left: 8px; }
.page .pf-health .pf-stats :deep(.stat-trend) { font-size: 12px; margin-left: 8px; }

/* ---------- 主体网格 ---------- */
.pf-health-grid {
  display: grid;
  grid-template-columns: minmax(0, 0.86fr) minmax(0, 1.14fr);
  gap: 24px;
  align-items: stretch;
}
.page .pf-health .pf-panel {
  border-radius: 24px;
  border-color: color-mix(in srgb, var(--color-primary) 8%, var(--color-line));
  background: var(--color-surface);
  box-shadow:
    0 1px 2px color-mix(in srgb, var(--color-primary-900) 4%, transparent),
    0 24px 48px -34px color-mix(in srgb, var(--color-primary-900) 26%, transparent);
  overflow: hidden;
  min-width: 0;
}
.pf-panel-head {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 16px;
  padding: 24px;
  border-bottom: 1px solid color-mix(in srgb, var(--color-primary) 8%, var(--color-line));
}
.pf-head-ico {
  width: 40px;
  height: 40px;
  border-radius: 14px;
  display: inline-grid;
  place-items: center;
  flex-shrink: 0;
}
.pf-head-ico--green {
  color: var(--color-success);
  background: color-mix(in srgb, var(--color-success) 11%, var(--color-surface));
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--color-success) 14%, transparent);
}
.pf-head-ico--blue {
  color: var(--color-primary);
  background: color-mix(in srgb, var(--color-primary) 10%, var(--color-surface));
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--color-primary) 12%, transparent);
}
.pf-head-ico--warm {
  color: var(--color-accent-700);
  background: color-mix(in srgb, var(--color-accent) 24%, var(--color-surface));
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--color-accent) 28%, transparent);
}
.pf-panel-head h3,
.pf-mood-head h3 {
  font-size: 20px;
  font-weight: 700;
  line-height: 1.4;
  letter-spacing: -.01em;
  color: var(--color-ink);
  min-width: 0;
}
.pf-head-tag { margin-left: auto; flex-shrink: 0; }
.pf-card-body {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 24px;
  height: 100%;
  min-width: 0;
}

/* ---------- 体测成绩 ---------- */
.pf-fitness {
  background:
    radial-gradient(360px 200px at 100% 0%, color-mix(in srgb, var(--color-success) 8%, transparent), transparent 72%),
    var(--color-surface) !important;
}
.pf-chart-well {
  padding: 16px;
  border-radius: 16px;
  border: 1px solid color-mix(in srgb, var(--color-primary) 7%, var(--color-line));
  background: color-mix(in srgb, var(--color-primary) 3%, var(--color-surface-2));
}
.pf-well-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 8px;
}
.pf-well-title { font-size: 14px; font-weight: 600; color: var(--color-ink-2); line-height: 1.5; }
.pf-chart-well :deep(.bar-chart) { min-height: 184px; }
.pf-chart-well :deep(.bars .bar) { gap: 8px; }
.pf-chart-well :deep(.bars .bar i) {
  width: 56%;
  max-width: 36px;
  border-radius: 8px 8px 4px 4px;
}
.pf-chart-well :deep(.bars .bar b) { font-size: 12px; font-weight: 600; color: var(--color-muted); }
.pf-chart-well :deep(.bar-labels) { margin-top: 8px; padding-top: 0; }
.pf-chart-well :deep(.bar-labels span) { font-size: 12px; color: var(--color-muted); line-height: 1.5; }

.pf-raw {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
  margin: 0;
}
.pf-raw-item {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 16px;
  border-radius: 16px;
  background: color-mix(in srgb, var(--color-primary) 3.5%, var(--color-surface-2));
  min-width: 0;
}
.pf-raw-item dt { font-size: 12px; line-height: 1.4; color: var(--color-muted); }
.pf-raw-item dd {
  margin: 0;
  font-size: 14px;
  font-weight: 700;
  line-height: 1.4;
  color: var(--color-ink);
  white-space: nowrap;
}
.pf-note {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  padding: 16px;
  border-radius: 16px;
  font-size: 14px;
  line-height: 1.7;
  color: var(--color-ink);
  background: color-mix(in srgb, var(--color-success) 8%, var(--color-surface));
  border: 1px solid color-mix(in srgb, var(--color-success) 12%, transparent);
}
.pf-note .ico { color: var(--color-success); flex-shrink: 0; }

/* ---------- 用眼护眼与屏幕时长 ---------- */
.pf-screen {
  background:
    radial-gradient(420px 240px at 100% 0%, color-mix(in srgb, var(--color-primary) 7%, transparent), transparent 72%),
    var(--color-surface) !important;
}
.pf-screen-top { display: flex; align-items: center; gap: 24px; }
.pf-donut-wrap {
  padding: 16px;
  border-radius: 50%;
  flex-shrink: 0;
  background: color-mix(in srgb, var(--color-primary) 4%, var(--color-surface));
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--color-primary) 8%, transparent);
}
.pf-screen-copy { flex: 1; min-width: 0; display: flex; flex-direction: column; align-items: flex-start; gap: 8px; }
.pf-lead {
  margin: 0;
  font-size: 14px;
  line-height: 1.75;
  color: var(--color-ink);
  text-wrap: pretty;
}
.pf-sub { margin: 0; font-size: 12px; line-height: 1.5; color: var(--color-muted); }
.pf-chart-well--week { margin-top: auto; }
.pf-chart-well--week :deep(.bar-chart) { min-height: 160px; }
.pf-chart-well--week :deep(.bars) { gap: 8px; }
.pf-chart-well--week :deep(.bars .bar i) { width: 56%; max-width: 32px; }
.pf-chart-well--week :deep(.bar-labels span) { white-space: nowrap; }

/* ---------- 心理健康评估与小贴士：暖色收束卡 ---------- */
.page .pf-health .pf-mood {
  grid-column: 1 / -1;
  border-color: color-mix(in srgb, var(--color-accent) 24%, var(--color-line));
  background:
    radial-gradient(520px 260px at 96% 0%, color-mix(in srgb, var(--color-accent) 24%, transparent), transparent 72%),
    radial-gradient(420px 260px at 0% 100%, color-mix(in srgb, var(--color-primary) 10%, transparent), transparent 76%),
    linear-gradient(140deg, color-mix(in srgb, var(--color-accent-50) 86%, var(--color-surface)) 0%, var(--color-surface) 56%, color-mix(in srgb, var(--color-primary-50) 64%, var(--color-surface)) 100%);
}
.page .pf-health .pf-mood .pf-card-body { gap: 24px; }
.pf-mood-head { display: flex; align-items: center; flex-wrap: wrap; gap: 8px 16px; }
.pf-mood-main {
  display: grid;
  grid-template-columns: auto auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 24px;
}
.pf-mood-score { display: flex; align-items: center; justify-content: center; }
.pf-donut-wrap--warm {
  background: color-mix(in srgb, var(--color-surface) 78%, transparent);
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--color-accent) 22%, transparent);
}
.pf-mood-art { display: grid; place-items: center; }
.pf-tips {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px 24px;
  align-content: center;
  margin: 0;
  padding: 0;
  list-style: none;
  min-width: 0;
}
.pf-tip {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 14px;
  line-height: 1.65;
  color: var(--color-ink-2);
  text-wrap: pretty;
}
.pf-tip .ico { color: var(--color-success); flex-shrink: 0; }
.pf-mood-cta { display: flex; flex-direction: column; gap: 8px; width: 208px; max-width: 100%; }
.btn.pf-mood-btn {
  width: 100%;
  height: 48px;
  padding: 0 24px;
  font-size: 14px;
  font-weight: 600;
  gap: 8px;
  box-shadow: 0 12px 24px -14px color-mix(in srgb, var(--color-primary) 60%, transparent);
}
.pf-booked {
  margin: 0;
  font-size: 12px;
  line-height: 1.6;
  color: var(--color-ink-2);
  text-align: center;
  overflow-wrap: anywhere;
}

/* ---------- 状态与骨架 ---------- */
.page .pf-health .pf-state-card { border-radius: 24px; padding: 24px 0; }
.page .pf-health :deep(.empty b) { font-size: 20px; font-weight: 700; color: var(--color-ink); }
.page .pf-health :deep(.empty .hint) { font-size: 14px; line-height: 1.7; margin-top: 8px; }
.pf-state-actions { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; }
.page .pf-health :deep(.alert) { border-radius: 20px; padding: 16px 24px; }
.page .pf-health :deep(.alert .btn-sm) { font-size: 12px; }

.pf-stats-skel { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 16px; margin-bottom: 24px; }
.pf-skel-stat {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 16px 24px;
  border: 1px solid color-mix(in srgb, var(--color-primary) 8%, var(--color-line));
  border-radius: 20px;
  background: var(--color-surface);
}
.pf-skel-ico { display: block; width: 48px; height: 48px; border-radius: 16px; flex-shrink: 0; }
.pf-skel-stat-text { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 8px; }
.pf-skel-lab { display: block; width: 56%; height: 12px; }
.pf-skel-val { display: block; width: 72%; height: 24px; }
.pf-skel-block { display: block; width: 100%; height: 336px; border-radius: 16px; }
.pf-skel-mood { display: block; width: 100%; height: 120px; border-radius: 16px; }

/* ---------- 响应式 ---------- */
@media (max-width: 1100px) {
  .pf-health-grid { grid-template-columns: minmax(0, 1fr); }
}
@media (max-width: 1024px) {
  .page .pf-health :deep(.page-head.has-hero) {
    grid-template-columns: minmax(0, 1fr) auto 120px;
    column-gap: 16px;
    padding: 24px 32px;
  }
  .page .pf-health :deep(.page-head .hero-art) { width: 120px; height: 128px; }
  .page .pf-health :deep(.page-head .hero-art .mascot) { width: 112px; height: 112px; }
  .page .pf-health :deep(.page-head.has-hero::after) { right: 48px; bottom: -144px; }
  .pf-stats-skel { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (max-width: 768px) {
  .page .pf-health :deep(.page-head.has-hero) {
    grid-template-columns: minmax(0, 1fr) 96px;
    grid-template-areas: "text art" "actions actions";
    column-gap: 8px;
    row-gap: 16px;
    padding: 24px;
    margin-bottom: 24px;
    border-radius: 24px;
  }
  .page .pf-health :deep(.page-head .hero-art) { width: 96px; height: 104px; align-self: center; }
  .page .pf-health :deep(.page-head .hero-art .mascot) { width: 88px; height: 88px; }
  .page .pf-health :deep(.page-head.has-hero::after) { right: -24px; bottom: -152px; width: 240px; height: 240px; }
  .page .pf-health :deep(.page-head h1) { font-size: 24px; }
  .page .pf-health :deep(.page-head .sub) { margin-top: 8px; }
  .page .pf-health .pf-stats { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; margin-bottom: 16px; }
  .page .pf-health .pf-stats :deep(.stat) { padding: 16px; gap: 8px; }
  .page .pf-health .pf-stats :deep(.stat > div) { min-width: 0; flex: 1; }
  .page .pf-health .pf-stats :deep(.stat-ico) { width: 40px; height: 40px; border-radius: 14px; }
  .page .pf-health .pf-stats :deep(.stat-value) { font-size: 20px; margin-top: 8px; white-space: normal; }
  .page .pf-health .pf-stats :deep(.stat-value small) { margin-left: 8px; }
  .page .pf-health .pf-stats :deep(.stat-trend) { display: flex; margin-left: 0; margin-top: 8px; }
  .pf-health-grid { gap: 16px; }
  .pf-panel-head { padding: 16px; gap: 8px; }
  .pf-panel-head h3, .pf-mood-head h3 { font-size: 20px; }
  .pf-card-body { padding: 16px; gap: 16px; }
  .pf-screen-top { gap: 16px; }
  .pf-donut-wrap { padding: 8px; }
  .pf-screen-copy { gap: 8px; }
  .pf-raw-item { padding: 16px 8px; }
  .pf-mood-main {
    grid-template-columns: minmax(0, 1fr) auto;
    grid-template-areas: "score art" "tips tips" "cta cta";
    gap: 16px;
    align-items: center;
  }
  .pf-mood-score { grid-area: score; justify-self: end; }
  .pf-mood-art { grid-area: art; justify-self: start; }
  .pf-tips { grid-area: tips; grid-template-columns: minmax(0, 1fr); gap: 16px; }
  .pf-mood-cta { grid-area: cta; width: 100%; }
  .pf-skel-stat { padding: 16px; gap: 8px; }
  .pf-skel-ico { width: 40px; height: 40px; border-radius: 14px; }
  .pf-skel-block { height: 288px; }
}

/* ---------- 减少动效：全停 ---------- */
@media (prefers-reduced-motion: reduce) {
  .page .pf-health *,
  .page .pf-health *::before,
  .page .pf-health *::after { animation: none !important; transition: none !important; }
  .page .pf-health :deep(.stat:hover) { transform: none !important; }
}
:global(html[data-motion="off"]) .page .pf-health *,
:global(html[data-motion="off"]) .page .pf-health *::before,
:global(html[data-motion="off"]) .page .pf-health *::after { animation: none !important; transition: none !important; }
:global(html[data-motion="off"]) .page .pf-health :deep(.stat:hover) { transform: none !important; }
</style>
