<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useAsync } from '@/composables/useAsync'
import { useSession } from '@/stores/session'
import { useUi } from '@/stores/ui'
import { downloadPortfolio } from '@/utils/exportDocs'
import PageHeader from '@/components/common/PageHeader.vue'
import Chips from '@/components/common/Chips.vue'
import AlertBar from '@/components/common/AlertBar.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import FilterEmpty from '@/components/common/FilterEmpty.vue'
import Icon from '@/components/common/Icon.vue'
import CoverArt from '@/components/art/CoverArt.vue'
import { mergeChildProfile } from './parentLocal'

const router = useRouter()
const session = useSession()
const ui = useUi()

// 接口参数只取已确认孩子的 session.childId（session.child 为空时传空串，接口返回空态负载）
const currentChildId = computed(function () { return session.child ? session.childId : '' })
const childName = computed(function () { return session.child ? mergeChildProfile(session.child).name : '' })

const params = { childId: currentChildId.value }
const { data, loading, error, reload } = useAsync<any>('/v1/bff/parent/portfolio', params)

// 切换「当前孩子」后重新取数
watch(currentChildId, function (id) {
  params.childId = id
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

const chip = ref('all')

// chips 计数：按分类统计记录数
const chipOptions = computed(function () {
  const list = data.value ? data.value.chips : []
  const records = data.value ? data.value.records : []
  return list.map(function (c: any) {
    const count = c.key === 'all'
      ? records.length
      : records.filter(function (r: any) { return r.category === c.key }).length
    return { key: c.key, label: c.label, count: count }
  })
})

// 列表筛选用 computed 过滤；筛选结果为空时渲染 FilterEmpty
const filtered = computed(function () {
  const records = data.value ? data.value.records : []
  if (chip.value === 'all') return records
  return records.filter(function (r: any) { return r.category === chip.value })
})

// 电子档案导出：把当前档案数据（综合素质评价 + 全部成长记录）生成本机可打印 HTML 并下载
const canDownload = computed(function () {
  const d = data.value
  if (!d || d.empty || noChild.value) return false
  const evaluation = Array.isArray(d.evaluation) ? d.evaluation : []
  const records = Array.isArray(d.records) ? d.records : []
  return evaluation.length > 0 || records.length > 0
})
function downloadArchive() {
  const d = data.value
  if (!d || d.empty) return
  const metrics = (Array.isArray(d.evaluation) ? d.evaluation : []).map(function (it: any) {
    return { label: it.label, value: it.stars + ' 星' }
  })
  const records = (Array.isArray(d.records) ? d.records : []).map(function (r: any) {
    const isWord = r.category === 'word'
    const title = r.title || (r.teacher ? r.teacher.name : '成长记录')
    const desc = isWord
      ? ((r.teacher ? r.teacher.name + (r.teacher.sub ? ' · ' + r.teacher.sub : '') + '：' : '') + (r.text || ''))
      : (r.meta || '')
    return { catLabel: r.catLabel || '记录', title: title, time: r.date || '', desc: desc }
  })
  const ok = downloadPortfolio({
    owner: childName.value || '孩子',
    term: '本学期',
    metrics: metrics,
    records: records
  })
  if (ok) ui.toast('成长档案已生成并下载')
  else ui.toast('没能开始下载，请检查浏览器下载权限', 'bad')
}

function stars(n: number): number[] {
  const list: number[] = []
  for (let i = 1; i <= 5; i++) list.push(i <= n ? 1 : 0)
  return list
}

defineOptions({ name: 'parent-portfolio-PortfolioView' })
</script>

<template>
  <div class="pf-page pf-portfolio">
    <PageHeader
      title="成长档案"
      :subtitle="'珍藏' + (childName || '孩子') + '的荣誉证书、优秀作品与成长瞬间'"
      hero
      hero-theme="campus"
    >
      <template #icon>
        <Icon name="award" :size="24" style="color: var(--color-primary)" />
      </template>
      <template #actions>
        <button v-if="canDownload" class="btn btn-primary pf-download" type="button" @click="downloadArchive">
          <Icon name="download" :size="16" />下载电子档案
        </button>
      </template>
    </PageHeader>

    <!-- 未确认孩子：统一空态，不展示任何孩子数据 -->
    <div v-if="noChild" class="card pf-state-card">
      <EmptyState title="还没有已确认的孩子" desc="请先到孩子管理绑定孩子并等待学校确认，确认后这里会展示成长档案。">
        <template #action>
          <div class="pf-state-actions">
            <button class="btn btn-primary" type="button" @click="router.push('/parent/children')">去孩子管理</button>
          </div>
        </template>
      </EmptyState>
    </div>

    <template v-else>
    <!-- 加载：骨架屏 -->
    <div v-if="showSkeleton" class="pf-skel" aria-hidden="true">
      <div class="pf-filter pf-filter--skel">
        <span v-for="i in 5" :key="i" class="skeleton pf-skel-chip" />
      </div>
      <div class="card pf-eval">
        <div class="pf-eval-inner"><span class="skeleton pf-skel-eval" /></div>
      </div>
      <div class="pf-records">
        <div v-for="i in 3" :key="i" class="card pf-record">
          <div class="pf-record-inner">
            <span class="skeleton pf-skel-cat" />
            <span class="skeleton pf-skel-cover" />
            <span class="skeleton pf-skel-title" />
            <span class="skeleton pf-skel-meta" />
          </div>
        </div>
      </div>
    </div>

    <!-- 错误 -->
    <AlertBar v-else-if="error" tone="bad" title="成长档案没能加载出来">
      {{ error }}
      <template #ops>
        <button class="btn btn-sm" type="button" @click="reload">重新加载</button>
      </template>
    </AlertBar>

    <!-- 空态 -->
    <div v-else-if="isEmpty || !data" class="card pf-state-card">
      <EmptyState title="档案里还没有记录" desc="老师上传荣誉证书、优秀作品与实践活动后，这里会按分类展示。">
        <template #action>
          <div class="pf-state-actions">
            <button class="btn btn-primary" type="button" @click="ui.setState('default')">回到默认状态</button>
            <button v-if="canDownload" class="btn" type="button" @click="downloadArchive">下载电子档案</button>
          </div>
        </template>
      </EmptyState>
    </div>

    <template v-else>
      <!-- 分类筛选：一条安静的胶囊工具条 -->
      <div class="pf-filter" role="group" aria-label="按分类查看成长记录">
        <Chips v-model="chip" :options="chipOptions" class="pf-chips" />
      </div>

      <!-- 学期综合素质评价 -->
      <section class="card pf-eval" aria-labelledby="pf-eval-title">
        <div class="pf-eval-inner">
          <div class="pf-eval-head">
            <span class="pf-head-ico" aria-hidden="true"><Icon name="medal" :size="20" /></span>
            <h3 id="pf-eval-title">学期综合素质评价</h3>
            <div class="pf-overall">
              <span class="pf-overall-label">{{ data.overall.label }}</span>
              <span class="pf-overall-stars" role="img" :aria-label="'整合评价 ' + data.overall.stars + ' 星，满分 5 星'">
                <Icon
                  v-for="(on, i) in stars(data.overall.stars)"
                  :key="i"
                  name="star"
                  :size="16"
                  :class="on ? 'star-on' : 'star-off'"
                />
              </span>
              <span class="pf-overall-num num">{{ data.overall.stars }} / 5</span>
            </div>
          </div>

          <ul class="pf-eval-grid">
            <li v-for="it in data.evaluation" :key="it.label" class="pf-eval-item">
              <span class="pf-eval-ico" aria-hidden="true"><Icon :name="it.icon" :size="18" /></span>
              <span class="pf-eval-name">{{ it.label }}</span>
              <span class="pf-eval-stars" role="img" :aria-label="it.label + ' ' + it.stars + ' 星，满分 5 星'">
                <Icon
                  v-for="(on, i) in stars(it.stars)"
                  :key="i"
                  name="star"
                  :size="16"
                  :class="on ? 'star-on' : 'star-off'"
                />
              </span>
              <span class="pf-meter" :style="{ '--v': it.stars * 20 }" aria-hidden="true"><i /></span>
            </li>
          </ul>
        </div>
      </section>

      <!-- 记录卡网格：按当前结果数自适应，不让最后一张卡片落单 -->
      <section
        class="pf-records"
        :class="{ 'is-single': filtered.length === 1, 'is-double': filtered.length === 2 }"
        aria-label="成长记录"
      >
        <template v-for="r in filtered" :key="r.id">
          <!-- 教师寄语 -->
          <article v-if="r.category === 'word'" class="card pf-record pf-record--word">
            <div class="pf-record-inner">
              <div class="pf-record-head">
                <span class="pf-record-cat">
                  <span class="pf-record-cat-ico" aria-hidden="true"><Icon :name="r.icon" :size="16" /></span>
                  {{ r.catLabel }}
                </span>
              </div>
              <div class="pf-quote">
                <div class="pf-teacher">
                  <span class="avatar pf-teacher-avatar" aria-hidden="true">{{ r.teacher.avatar }}</span>
                  <div class="pf-teacher-info">
                    <b class="pf-teacher-name">{{ r.teacher.name }}</b>
                    <span class="pf-teacher-sub">{{ r.teacher.sub }}</span>
                  </div>
                </div>
                <div class="pf-word-tags">
                  <span v-for="t in r.tags" :key="t" class="tag tag-outline">{{ t }}</span>
                </div>
                <p class="pf-word-text">{{ r.text }}</p>
              </div>
            </div>
          </article>

          <!-- 实践活动：宽幅故事卡，两张照片位并排呼吸 -->
          <article v-else-if="r.category === 'practice'" class="card pf-record pf-record--wide pf-record--practice">
            <div class="pf-record-inner">
              <div class="pf-record-head">
                <span class="pf-record-cat">
                  <span class="pf-record-cat-ico" aria-hidden="true"><Icon :name="r.icon" :size="16" /></span>
                  {{ r.catLabel }}
                </span>
                <span v-if="r.tag" class="tag" :class="'tag-' + r.tag.tone">{{ r.tag.text }}</span>
              </div>
              <div class="pf-practice-grid">
                <div class="pf-practice-media">
                  <div class="pf-cover"><CoverArt :subject="r.art.subject" :label="r.art.label" ratio="4x3" class="num" /></div>
                  <div class="pf-cover"><CoverArt :subject="r.art2.subject" :label="r.art2.label" ratio="4x3" class="num" /></div>
                </div>
                <div class="pf-practice-copy">
                  <h3 class="pf-record-title">{{ r.title }}</h3>
                  <p class="pf-record-meta">
                    <Icon name="calendar" :size="14" />
                    <span class="num">{{ r.date }}</span>
                    <span class="pf-meta-dot" aria-hidden="true">·</span>
                    <span>{{ r.meta }}</span>
                  </p>
                </div>
              </div>
            </div>
          </article>

          <!-- 荣誉 / 作品 -->
          <article v-else class="card pf-record">
            <div class="pf-record-inner">
              <div class="pf-record-head">
                <span class="pf-record-cat">
                  <span class="pf-record-cat-ico" aria-hidden="true"><Icon :name="r.icon" :size="16" /></span>
                  {{ r.catLabel }}
                </span>
                <span v-if="r.tag" class="tag" :class="'tag-' + r.tag.tone">{{ r.tag.text }}</span>
              </div>
              <div class="pf-cover">
                <CoverArt :subject="r.art.subject" :label="r.art.label" ratio="16x9" class="num" />
              </div>
              <div class="pf-record-copy">
                <h3 class="pf-record-title">{{ r.title }}</h3>
                <p class="pf-record-meta">
                  <Icon :name="r.category === 'award' ? 'calendar' : 'star'" :size="14" />
                  <span class="num">{{ r.date }}</span>
                  <span class="pf-meta-dot" aria-hidden="true">·</span>
                  <span>{{ r.meta }}</span>
                </p>
              </div>
            </div>
          </article>
        </template>

        <!-- 筛选无结果：保持网格结构 -->
        <div v-if="filtered.length === 0" class="card filter-empty pf-empty-filter">
          <FilterEmpty />
        </div>
      </section>
    </template>
    </template>
  </div>
</template>

<style scoped>
/* =========================================================
   家长端 · 成长档案（G-04）
   气质：一本被认真装帧的成长纪念册。让荣誉被珍藏，让评语被听见。
   颜色只用设计令牌；字号只用 12 / 14 / 20 / 24；间距 8 的倍数。
   ========================================================= */

/* ---------- 页头 ---------- */
.page .pf-portfolio :deep(.page-head.has-hero) {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto 152px;
  grid-template-areas: "text actions art";
  align-items: center;
  column-gap: 24px;
  row-gap: 16px;
  padding: 32px 40px;
  margin-bottom: 24px;
  position: relative;
  overflow: hidden;
  border-radius: 24px;
  border: 1px solid color-mix(in srgb, var(--color-primary) 10%, transparent);
  background:
    radial-gradient(420px 220px at 94% 18%, color-mix(in srgb, var(--color-accent) 28%, transparent), transparent 70%),
    radial-gradient(520px 260px at 0% 0%, color-mix(in srgb, var(--color-primary) 14%, transparent), transparent 68%),
    linear-gradient(135deg, color-mix(in srgb, var(--color-primary-50) 72%, var(--color-surface)) 0%, var(--color-surface) 52%, color-mix(in srgb, var(--color-accent-50) 88%, var(--color-surface)) 100%);
  box-shadow:
    0 1px 2px color-mix(in srgb, var(--color-primary-900) 4%, transparent),
    0 24px 48px -32px color-mix(in srgb, var(--color-primary-900) 22%, transparent);
}
.page .pf-portfolio :deep(.page-head.has-hero::before) { display: none; }
.page .pf-portfolio :deep(.page-head.has-hero::after) {
  content: "";
  position: absolute;
  right: 96px;
  bottom: -120px;
  width: 288px;
  height: 288px;
  border-radius: 50%;
  background: repeating-radial-gradient(circle at center, transparent 0 23px, color-mix(in srgb, var(--color-accent) 18%, transparent) 24px 25px);
  pointer-events: none;
  z-index: 0;
}
.page .pf-portfolio :deep(.page-head .ph-text) { grid-area: text; position: relative; z-index: 1; }
.page .pf-portfolio :deep(.page-head .actions) { grid-area: actions; position: relative; z-index: 1; align-items: center; }
.page .pf-portfolio :deep(.page-head .actions .tag) {
  height: 24px;
  padding: 0 16px;
  border-color: color-mix(in srgb, var(--color-primary) 18%, transparent);
  background: color-mix(in srgb, var(--color-surface) 58%, transparent);
  color: var(--color-muted);
}
.page .pf-portfolio :deep(.page-head h1) {
  font-size: 24px;
  font-weight: 700;
  line-height: 1.35;
  letter-spacing: -.01em;
  color: var(--color-ink);
  gap: 8px;
}
.page .pf-portfolio :deep(.page-head .sub) {
  font-size: 14px;
  line-height: 1.7;
  color: var(--color-ink-2);
  margin-top: 8px;
  max-width: 32em;
}
.page .pf-portfolio :deep(.page-head .hero-art) {
  grid-area: art;
  position: relative;
  display: grid;
  place-items: center;
  width: 152px;
  height: 160px;
  justify-self: end;
  z-index: 1;
}
.page .pf-portfolio :deep(.page-head .hero-art .mascot) { width: 136px; height: 136px; }
.page .pf-portfolio :deep(.page-head .hero-glow) { opacity: .72; }
.btn.pf-download {
  height: 40px;
  padding: 0 24px;
  font-size: 14px;
  font-weight: 600;
  gap: 8px;
  box-shadow: 0 12px 24px -14px color-mix(in srgb, var(--color-primary) 60%, transparent);
}

/* ---------- 分类筛选工具条 ---------- */
.pf-filter {
  display: flex;
  align-items: center;
  width: fit-content;
  max-width: 100%;
  padding: 8px;
  margin-bottom: 24px;
  border-radius: 24px;
  border: 1px solid color-mix(in srgb, var(--color-primary) 9%, var(--color-line));
  background: color-mix(in srgb, var(--color-primary) 4%, var(--color-surface));
  box-shadow: inset 0 1px 0 var(--color-surface);
}
.page .pf-portfolio .pf-filter :deep(.chips) { gap: 8px; flex-wrap: wrap; }
.page .pf-portfolio .pf-filter :deep(.chip) {
  height: 40px;
  padding: 0 16px;
  gap: 8px;
  border: 1px solid transparent;
  border-radius: 999px;
  background: transparent;
  color: var(--color-ink-2);
  font-size: 14px;
  font-weight: 500;
  transition: background var(--dur-1), color var(--dur-1), border-color var(--dur-1), box-shadow var(--dur-2) var(--ease-out), transform var(--dur-2) var(--ease-out);
}
.page .pf-portfolio .pf-filter :deep(.chip:hover) {
  background: color-mix(in srgb, var(--color-primary) 8%, transparent);
  border-color: transparent;
  color: var(--color-primary);
  transform: translateY(-1px);
}
.page .pf-portfolio .pf-filter :deep(.chip:active) { transform: none; }
.page .pf-portfolio .pf-filter :deep(.chip.is-active) {
  background: var(--color-surface);
  color: var(--color-primary);
  border-color: color-mix(in srgb, var(--color-primary) 20%, transparent);
  font-weight: 700;
  box-shadow: 0 8px 18px -14px color-mix(in srgb, var(--color-primary-900) 50%, transparent);
}
.page .pf-portfolio .pf-filter :deep(.chip .num) { font-size: 12px; font-weight: 600; opacity: .72; }

/* ---------- 学期综合素质评价：五维成长光谱 ---------- */
.page .pf-portfolio .pf-eval {
  margin-bottom: 24px;
  border-radius: 24px;
  border-color: color-mix(in srgb, var(--color-primary) 8%, var(--color-line));
  background:
    radial-gradient(520px 220px at 100% 0%, color-mix(in srgb, var(--color-accent) 16%, transparent), transparent 72%),
    linear-gradient(160deg, var(--color-surface) 0%, color-mix(in srgb, var(--color-primary) 3.5%, var(--color-surface)) 100%);
  box-shadow:
    0 1px 2px color-mix(in srgb, var(--color-primary-900) 4%, transparent),
    0 24px 48px -34px color-mix(in srgb, var(--color-primary-900) 24%, transparent);
  overflow: hidden;
}
.pf-eval-inner { display: flex; flex-direction: column; gap: 24px; padding: 24px; }
.pf-eval-head { display: flex; align-items: center; flex-wrap: wrap; gap: 8px 16px; }
.pf-head-ico {
  width: 40px;
  height: 40px;
  border-radius: 14px;
  display: inline-grid;
  place-items: center;
  flex-shrink: 0;
  color: var(--color-accent-700);
  background: color-mix(in srgb, var(--color-accent) 20%, var(--color-surface));
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--color-accent) 26%, transparent);
}
.pf-eval-head h3 {
  font-size: 20px;
  font-weight: 700;
  line-height: 1.4;
  letter-spacing: -.01em;
  color: var(--color-ink);
  min-width: 0;
}
.pf-overall {
  margin-left: auto;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 8px 16px;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--color-accent) 28%, transparent);
  background: color-mix(in srgb, var(--color-accent) 16%, var(--color-surface));
  white-space: nowrap;
}
.pf-overall-label { font-size: 12px; font-weight: 600; color: var(--color-ink-2); }
.pf-overall-stars, .pf-eval-stars { display: inline-flex; align-items: center; gap: 0; }
.star-on { color: var(--color-accent); fill: var(--color-accent); }
.star-off { color: var(--color-faint); fill: transparent; opacity: .45; }
.pf-overall-num { font-size: 12px; font-weight: 700; color: var(--color-accent-700); }
.pf-eval-grid {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 16px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.pf-eval-item {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 16px;
  min-width: 0;
  border-radius: 16px;
  border: 1px solid color-mix(in srgb, var(--color-primary) 7%, transparent);
  background: color-mix(in srgb, var(--color-surface) 76%, transparent);
  text-align: center;
}
.pf-eval-ico {
  width: 40px;
  height: 40px;
  border-radius: 50%;
  display: inline-grid;
  place-items: center;
  color: var(--color-primary);
  background: color-mix(in srgb, var(--color-primary) 9%, var(--color-surface));
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--color-primary) 10%, transparent);
}
.pf-eval-item:nth-child(2n) .pf-eval-ico {
  color: var(--color-accent-700);
  background: color-mix(in srgb, var(--color-accent) 16%, var(--color-surface));
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--color-accent) 20%, transparent);
}
.pf-eval-name { font-size: 14px; font-weight: 600; line-height: 1.4; color: var(--color-ink); }
.pf-meter {
  position: relative;
  display: block;
  width: 100%;
  max-width: 128px;
  height: 8px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--color-primary) 9%, var(--color-surface-3));
  overflow: hidden;
}
.pf-meter > i {
  display: block;
  height: 100%;
  width: calc(var(--v, 0) * 1%);
  border-radius: inherit;
  background: linear-gradient(90deg, var(--color-primary-300), var(--color-primary));
}

/* ---------- 成长记录：像装帧过的纪念册卡片 ---------- */
.pf-records {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 24px;
  align-items: stretch;
}
.page .pf-portfolio .pf-record {
  border-radius: 24px;
  border-color: color-mix(in srgb, var(--color-primary) 8%, var(--color-line));
  background: var(--color-surface);
  box-shadow:
    0 1px 2px color-mix(in srgb, var(--color-primary-900) 4%, transparent),
    0 24px 48px -36px color-mix(in srgb, var(--color-primary-900) 28%, transparent);
  overflow: hidden;
  min-width: 0;
  transition: transform var(--dur-2) var(--ease-out), border-color var(--dur-1), box-shadow var(--dur-2) var(--ease-out);
}
.page .pf-portfolio .pf-record:hover {
  transform: translateY(-2px);
  border-color: color-mix(in srgb, var(--color-primary) 20%, var(--color-line));
  box-shadow:
    0 1px 2px color-mix(in srgb, var(--color-primary-900) 5%, transparent),
    0 28px 52px -34px color-mix(in srgb, var(--color-primary-900) 32%, transparent);
}
.pf-record-inner {
  display: flex;
  flex-direction: column;
  gap: 16px;
  height: 100%;
  padding: 24px;
  min-width: 0;
}
.pf-record-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-height: 32px; }
.pf-record-cat {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  font-size: 14px;
  font-weight: 700;
  line-height: 1.4;
  color: var(--color-ink-2);
  letter-spacing: .01em;
}
.pf-record-cat-ico {
  width: 32px;
  height: 32px;
  border-radius: 12px;
  display: inline-grid;
  place-items: center;
  flex-shrink: 0;
  color: var(--color-primary);
  background: color-mix(in srgb, var(--color-primary) 9%, var(--color-surface));
}
.pf-record--word .pf-record-cat-ico {
  color: var(--color-accent-700);
  background: color-mix(in srgb, var(--color-accent) 20%, var(--color-surface));
}
.pf-record--practice .pf-record-cat-ico {
  color: var(--color-success);
  background: color-mix(in srgb, var(--color-success) 10%, var(--color-surface));
}
.pf-record-head .tag { flex-shrink: 0; }

.pf-cover {
  padding: 8px;
  border-radius: 20px;
  border: 1px solid color-mix(in srgb, var(--color-primary) 7%, var(--color-line));
  background: color-mix(in srgb, var(--color-primary) 3.5%, var(--color-surface-2));
}
.page .pf-portfolio .pf-cover :deep(.cover) { border-radius: 14px; }
.pf-record-copy { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
.pf-record-title {
  margin: 0;
  font-size: 20px;
  font-weight: 700;
  line-height: 1.4;
  letter-spacing: -.01em;
  color: var(--color-ink);
  text-wrap: balance;
}
.pf-record-meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin: 0;
  font-size: 12px;
  line-height: 1.6;
  color: var(--color-muted);
}
.pf-record-meta .ico { color: var(--color-faint); flex-shrink: 0; }
.pf-meta-dot { color: var(--color-faint); }

/* 教师寄语：一张暖色信笺 */
.page .pf-portfolio .pf-record--word {
  border-color: color-mix(in srgb, var(--color-accent) 26%, var(--color-line));
  background:
    radial-gradient(300px 200px at 100% 0%, color-mix(in srgb, var(--color-accent) 22%, transparent), transparent 72%),
    linear-gradient(160deg, color-mix(in srgb, var(--color-accent-50) 86%, var(--color-surface)) 0%, var(--color-surface) 70%);
}
.page .pf-portfolio .pf-record--word:hover { border-color: color-mix(in srgb, var(--color-accent) 40%, var(--color-line)); }
.pf-quote { display: flex; flex-direction: column; gap: 16px; flex: 1; min-width: 0; }
.pf-teacher { display: flex; align-items: center; gap: 16px; min-width: 0; }
.page .pf-portfolio .pf-teacher-avatar {
  width: 48px;
  height: 48px;
  font-size: 20px;
  font-weight: 700;
  color: var(--color-accent-700);
  background: color-mix(in srgb, var(--color-accent) 26%, var(--color-surface));
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--color-accent) 34%, transparent);
}
.pf-teacher-info { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
.pf-teacher-name { font-size: 14px; font-weight: 700; line-height: 1.35; color: var(--color-ink); }
.pf-teacher-sub { font-size: 12px; line-height: 1.45; color: var(--color-muted); }
.pf-word-tags { display: flex; flex-wrap: wrap; gap: 8px; }
.pf-word-tags .tag {
  background: color-mix(in srgb, var(--color-accent) 12%, var(--color-surface));
  border-color: color-mix(in srgb, var(--color-accent) 30%, transparent);
  color: var(--color-accent-700);
  border-radius: 999px;
  padding: 0 16px;
}
.pf-word-text {
  margin: 0;
  padding-top: 16px;
  border-top: 1px dashed color-mix(in srgb, var(--color-accent) 38%, transparent);
  font-size: 14px;
  line-height: 1.85;
  color: var(--color-ink-2);
  text-wrap: pretty;
}

/* 实践活动：宽幅故事卡 */
.pf-record--wide { grid-column: 1 / -1; }
.pf-record--practice .pf-record-inner { gap: 24px; }
.pf-practice-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.75fr) minmax(0, 1fr);
  align-items: center;
  gap: 24px;
}
.pf-practice-media {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
  min-width: 0;
}
.pf-practice-copy { display: flex; flex-direction: column; gap: 16px; min-width: 0; }
.pf-practice-copy .pf-record-title { font-size: 24px; line-height: 1.4; }

/* 筛选后卡片数量的自适应布局 */
.pf-records.is-single { grid-template-columns: minmax(0, 1fr); }
.pf-records.is-single .pf-record:not(.pf-record--wide) { width: 100%; max-width: 640px; justify-self: center; }
.pf-records.is-double { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.pf-empty-filter { grid-column: 1 / -1; border-radius: 24px; }
.page .pf-portfolio .pf-empty-filter :deep(.empty) { padding: 48px 16px; }
.page .pf-portfolio .pf-empty-filter :deep(.hint) { font-size: 14px; }

/* ---------- 状态与骨架 ---------- */
.page .pf-portfolio .pf-state-card { border-radius: 24px; padding: 24px 0; }
.page .pf-portfolio :deep(.empty b) { font-size: 20px; font-weight: 700; color: var(--color-ink); }
.page .pf-portfolio :deep(.empty .hint) { font-size: 14px; line-height: 1.7; margin-top: 8px; }
.pf-state-actions { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; }
.page .pf-portfolio :deep(.alert) { border-radius: 20px; padding: 16px 24px; }
.page .pf-portfolio :deep(.alert .btn-sm) { font-size: 12px; }
.pf-filter--skel { gap: 8px; padding: 8px 16px; height: 58px; width: 100%; }
.pf-skel-chip { display: block; width: 104px; height: 32px; border-radius: 999px; }
.pf-skel-eval { display: block; width: 100%; height: 152px; border-radius: 16px; }
.pf-skel-cat { display: block; width: 112px; height: 32px; border-radius: 12px; }
.pf-skel-cover { display: block; width: 100%; height: 168px; border-radius: 16px; }
.pf-skel-title { display: block; width: 64%; height: 24px; }
.pf-skel-meta { display: block; width: 48%; height: 14px; }

/* ---------- 响应式 ---------- */
@media (max-width: 1024px) {
  .page .pf-portfolio :deep(.page-head.has-hero) {
    grid-template-columns: minmax(0, 1fr) auto 120px;
    column-gap: 16px;
    padding: 24px 32px;
  }
  .page .pf-portfolio :deep(.page-head .hero-art) { width: 120px; height: 128px; }
  .page .pf-portfolio :deep(.page-head .hero-art .mascot) { width: 112px; height: 112px; }
  .page .pf-portfolio :deep(.page-head.has-hero::after) { right: 48px; bottom: -144px; }
  .pf-eval-grid { grid-template-columns: minmax(0, 1fr); gap: 8px; }
  .pf-eval-item {
    display: grid;
    grid-template-columns: 40px minmax(0, 1fr) auto;
    grid-template-areas: "ico name stars" "ico meter stars";
    align-items: center;
    text-align: left;
    column-gap: 16px;
    row-gap: 8px;
  }
  .pf-eval-ico { grid-area: ico; }
  .pf-eval-name { grid-area: name; }
  .pf-eval-stars { grid-area: stars; }
  .pf-meter { grid-area: meter; max-width: none; }
  .pf-records { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; }
  .pf-record--wide { grid-column: auto; }
  .pf-practice-grid { grid-template-columns: minmax(0, 1fr); gap: 16px; }
  .pf-practice-copy .pf-record-title { font-size: 20px; }
  .pf-records.is-double { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (max-width: 768px) {
  .page .pf-portfolio :deep(.page-head.has-hero) {
    grid-template-columns: minmax(0, 1fr) 96px;
    grid-template-areas: "text art" "actions actions";
    column-gap: 8px;
    row-gap: 16px;
    padding: 24px;
    margin-bottom: 24px;
    border-radius: 24px;
  }
  .page .pf-portfolio :deep(.page-head .hero-art) { width: 96px; height: 104px; align-self: center; }
  .page .pf-portfolio :deep(.page-head .hero-art .mascot) { width: 88px; height: 88px; }
  .page .pf-portfolio :deep(.page-head.has-hero::after) { right: -24px; bottom: -152px; width: 240px; height: 240px; }
  .page .pf-portfolio :deep(.page-head h1) { font-size: 24px; }
  .page .pf-portfolio :deep(.page-head .sub) { margin-top: 8px; }
  .btn.pf-download { height: 40px; padding: 0 24px; }
  .pf-filter { width: 100%; padding: 8px; margin-bottom: 24px; border-radius: 24px; }
  .page .pf-portfolio .pf-filter :deep(.chip) { height: 40px; padding: 0 16px; }
  .pf-eval-inner { padding: 16px; gap: 16px; }
  .pf-overall { margin-left: 0; width: 100%; justify-content: space-between; }
  .pf-eval-ico { width: 40px; height: 40px; }
  .pf-records, .pf-records.is-double { grid-template-columns: minmax(0, 1fr); gap: 16px; }
  .pf-records.is-single .pf-record:not(.pf-record--wide) { max-width: none; }
  .pf-record-inner { padding: 16px; gap: 16px; }
  .pf-record--practice .pf-record-inner { gap: 16px; }
  .pf-practice-media { gap: 8px; }
  .pf-practice-copy { gap: 8px; }
  .pf-cover { border-radius: 16px; padding: 8px; }
  .pf-skel-cover { height: 152px; }
}

/* ---------- 减少动效：全停 ---------- */
@media (prefers-reduced-motion: reduce) {
  .page .pf-portfolio *,
  .page .pf-portfolio *::before,
  .page .pf-portfolio *::after { animation: none !important; transition: none !important; }
  .page .pf-portfolio .pf-record:hover,
  .page .pf-portfolio .pf-filter :deep(.chip:hover) { transform: none !important; }
}
:global(html[data-motion="off"]) .page .pf-portfolio *,
:global(html[data-motion="off"]) .page .pf-portfolio *::before,
:global(html[data-motion="off"]) .page .pf-portfolio *::after { animation: none !important; transition: none !important; }
:global(html[data-motion="off"]) .page .pf-portfolio .pf-record:hover,
:global(html[data-motion="off"]) .page .pf-portfolio .pf-filter :deep(.chip:hover) { transform: none !important; }
</style>
