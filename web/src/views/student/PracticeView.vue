<script setup lang="ts">
import { computed, ref } from 'vue'
import { useAsync } from '@/composables/useAsync'
import PageHeader from '@/components/common/PageHeader.vue'
import AlertBar from '@/components/common/AlertBar.vue'
import Modal from '@/components/common/Modal.vue'
import Icon from '@/components/common/Icon.vue'
import BarChart from '@/components/charts/BarChart.vue'
import DonutChart from '@/components/charts/DonutChart.vue'
import CoverArt from '@/components/art/CoverArt.vue'
import { readLocal, writeLocal, newLocalId } from '@/utils/localStore'

interface Question { id: string; subject: string; point: string; stem: string; options: string[]; answer: number; explain: string }
interface AttemptRecord { id: string; mode: string; modeTitle: string; score: number; correct: number; total: number; at: number; points: string[]; detail: { id: string; point: string; correct: boolean }[] }
interface Session { key: string; title: string; questions: Question[]; index: number; answers: (number | null)[]; startedAt: number }

const HISTORY_KEY = 'student.practice.history'
const { data, loading, error, reload } = useAsync<any>('/v1/bff/student/practice')

const session = ref<Session | null>(null)
const showReport = ref(false)
const sessionError = ref('')
const lastResult = ref<{ correct: number; total: number; score: number } | null>(null)
const history = ref<AttemptRecord[]>(readLocal<AttemptRecord[]>(HISTORY_KEY, []))

const letters = ['A', 'B', 'C', 'D', 'E', 'F']
const todayText = new Intl.DateTimeFormat('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date())

const bank = computed<Question[]>(function () { return (data.value && Array.isArray(data.value.bank)) ? data.value.bank : [] })
const historyTop = computed(function () { return history.value.slice(0, 6) })
const accuracyValue = computed(function () {
  const list = history.value
  if (!list.length) return data.value ? data.value.accuracy.value : 0
  const total = list.reduce(function (s, a) { return s + a.total }, 0)
  const correct = list.reduce(function (s, a) { return s + a.correct }, 0)
  return total ? Math.round((correct / total) * 100) : 0
})
const accuracyStreak = computed(function () {
  const base = data.value ? data.value.accuracy.streak : 0
  if (!history.value.length) return base
  const today = new Date().toDateString()
  const hasToday = history.value.some(function (a) { return new Date(a.at).toDateString() === today })
  return base + (hasToday ? 1 : 0)
})

function stepNo(i: number) { return String(i + 1).padStart(2, '0') }
function formatTime(ts: number): string {
  try { return new Intl.DateTimeFormat('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(ts)) } catch (e) { return '' }
}

function pickQuestions(mode: string, weakName?: string): Question[] {
  const all = bank.value
  if (mode === 'daily') return all.filter(function (q) { return q.subject === '数学' || q.subject === '英语' }).slice(0, 5)
  if (mode === 'wrong') {
    const wrongIds = new Set<string>()
    history.value.slice(0, 5).forEach(function (a) { a.detail.forEach(function (d) { if (!d.correct) wrongIds.add(d.id) }) })
    const wrong = all.filter(function (q) { return wrongIds.has(q.id) })
    return (wrong.length >= 2 ? wrong : all.slice(0, 4)).slice(0, 5)
  }
  if (mode === 'special') {
    const hit = all.filter(function (q) { return weakName ? q.point === weakName : q.point.indexOf('方程') >= 0 || q.point.indexOf('函数') >= 0 })
    return (hit.length ? hit : all.slice(0, 4)).slice(0, 5)
  }
  return all.slice(0, 8)
}

function startMode(entry: any) {
  if (!data.value) return
  const qs = pickQuestions(entry.key, entry.weakName)
  if (!qs.length) { sessionError.value = '题库暂时为空，请稍后再试。'; return }
  sessionError.value = ''
  showReport.value = false
  lastResult.value = null
  session.value = { key: entry.key, title: entry.title, questions: qs, index: 0, answers: qs.map(function () { return null }), startedAt: Date.now() }
}
function startWeak(w: any) {
  startMode({ key: 'special', title: w.name + ' · 专项练习', weakName: w.name })
}

const q = computed<Question | null>(function () { return session.value ? session.value.questions[session.value.index] : null })
const progress = computed(function () { return session.value ? Math.round(((session.value.index + 1) / session.value.questions.length) * 100) : 0 })
const answeredCount = computed(function () { return session.value ? session.value.answers.filter(function (a) { return a !== null }).length : 0 })

function choose(optIndex: number) {
  if (!session.value) return
  session.value.answers[session.value.index] = optIndex
  sessionError.value = ''
}
function go(delta: number) {
  if (!session.value) return
  const next = session.value.index + delta
  if (next < 0 || next >= session.value.questions.length) return
  session.value.index = next
  sessionError.value = ''
}
function submitSession() {
  if (!session.value) return
  const unanswered = session.value.answers.filter(function (a) { return a === null }).length
  if (unanswered > 0) { sessionError.value = '还有 ' + unanswered + ' 题未作答，请全部完成后再提交。'; return }
  const s = session.value
  let correct = 0
  const detail = s.questions.map(function (qq, i) {
    const ok = s.answers[i] === qq.answer
    if (ok) correct++
    return { id: qq.id, point: qq.point, correct: ok }
  })
  const total = s.questions.length
  const score = Math.round((correct / total) * 100)
  lastResult.value = { correct, total, score }
  const record: AttemptRecord = { id: newLocalId('practice'), mode: s.key, modeTitle: s.title, score, correct, total, at: Date.now(), points: s.questions.filter(function (_, i) { return detail[i].correct }).map(function (x) { return x.point }), detail }
  history.value = [record].concat(history.value).slice(0, 30)
  writeLocal(HISTORY_KEY, history.value)
  showReport.value = true
}
function retrySession() {
  if (!session.value) return
  const key = session.value.key
  const title = session.value.title.replace(/ · 专项练习$/, '')
  const weak = session.value.title.indexOf('专项练习') >= 0 ? title : undefined
  const qs = pickQuestions(key === 'special' ? 'special' : key, weak)
  showReport.value = false
  lastResult.value = null
  sessionError.value = ''
  session.value = { key, title: session.value.title, questions: qs, index: 0, answers: qs.map(function () { return null }), startedAt: Date.now() }
}
function closeSession() { session.value = null; showReport.value = false; sessionError.value = '' }
function clearHistory() { history.value = []; writeLocal(HISTORY_KEY, []) }

defineOptions({ name: 'student-practice-PracticeView' })
</script>

<template>
  <div class="view practice-view">
    <PageHeader title="练习中心" subtitle="精准刷题巩固，攻克每一个薄弱知识点" hero hero-theme="campus" />

    <div v-if="loading" class="grid grid-4">
      <div v-for="i in 4" :key="i" class="card"><div class="card-body"><div class="skeleton" style="height: 120px" /></div></div>
    </div>

    <AlertBar v-else-if="error" tone="bad" title="练习中心没能加载出来">
      {{ error }}
      <template #ops><button class="btn btn-sm" type="button" @click="reload">重新加载</button></template>
    </AlertBar>

    <AlertBar v-else-if="data && data.unavailable" tone="info" title="练习题库尚未接入">
      {{ data.message || '当前不能开始练习，不会生成本地假答题结果。' }}
    </AlertBar>

    <template v-else-if="data">
      <!-- 训练方式：四种练法，四种轻轻的颜色 -->
      <section class="modes" aria-labelledby="practice-modes-title">
        <div class="zone-head">
          <div class="zone-copy">
            <span class="zone-kicker"><Icon name="compass" :size="16" />TODAY'S PRACTICE</span>
            <h2 id="practice-modes-title" class="zone-title">今天，想怎么练？</h2>
          </div>
          <p class="zone-note">选一种适合此刻的练法，小步走也作数。</p>
        </div>
        <div class="mode-grid">
          <button
            v-for="(e, i) in data.entries"
            :key="e.key"
            type="button"
            class="mode-card"
            :class="'mode-' + e.key"
            @click="startMode(e)"
          >
            <span class="mode-top">
              <span class="mode-art"><CoverArt :subject="e.subject" ratio="square" /></span>
              <span class="mode-copy">
                <span class="mode-title-row">
                  <span class="mode-title">{{ e.title }}</span>
                  <span class="mode-no num" aria-hidden="true">{{ stepNo(i) }}</span>
                </span>
                <span class="mode-desc">{{ e.desc }}</span>
              </span>
            </span>
            <span class="mode-go">{{ e.key === 'mock' ? '开始测试' : '开始练习' }}<Icon name="arrow-r" :size="14" /></span>
          </button>
        </div>
      </section>

      <!-- 练习建议与统计 -->
      <section class="coach" aria-labelledby="practice-coach-title">
        <div class="zone-head">
          <div class="zone-copy">
            <span class="zone-kicker"><Icon name="sprout" :size="16" />GROW WITH PRACTICE</span>
            <h2 id="practice-coach-title" class="zone-title">把不会的，练成会的</h2>
          </div>
          <p class="zone-note">先从薄弱点开始，再用练习节奏和正确率看看成果。</p>
        </div>

        <div class="coach-grid">
          <!-- 薄弱知识点 -->
          <article class="coach-panel weak-panel">
            <header class="panel-head">
              <span class="panel-ico"><Icon name="target" :size="20" /></span>
              <div class="panel-title-wrap">
                <h3 class="panel-title">薄弱知识点推荐练习</h3>
                <p class="panel-sub">从最想补上的那一块开始，一次只攻一个。</p>
              </div>
            </header>
            <ol class="weak-list">
              <li v-for="(w, i) in data.weak" :key="w.id" class="weak-item">
                <div class="weak-top">
                  <span class="weak-no num" aria-hidden="true">{{ stepNo(i) }}</span>
                  <div class="weak-name">{{ w.name }}</div>
                  <span class="weak-mastery">掌握度 <b class="num">{{ w.mastery }}%</b></span>
                </div>
                <div class="weak-bottom">
                  <div
                    class="track"
                    role="progressbar"
                    :aria-label="w.name + ' 掌握度'"
                    aria-valuemin="0"
                    aria-valuemax="100"
                    :aria-valuenow="w.mastery"
                  ><i :style="{ '--v': w.mastery }" /></div>
                  <button
                    class="ghost-btn"
                    type="button"
                    :aria-label="'开始练习：' + w.name"
                    @click="startWeak(w)"
                  >开始练习<Icon name="arrow-r" :size="14" /></button>
                </div>
              </li>
            </ol>
          </article>

          <!-- 本周刷题统计 -->
          <article class="coach-panel week-panel">
            <header class="panel-head">
              <span class="panel-ico is-blue"><Icon name="chart" :size="20" /></span>
              <div class="panel-title-wrap">
                <h3 class="panel-title">本周刷题统计</h3>
                <p class="panel-sub">每天的练习时长，都记在成长里。</p>
              </div>
            </header>
            <div class="week-body"><BarChart :items="data.weekBars" /></div>
          </article>

          <!-- 正确率 -->
          <article class="coach-panel accuracy-panel">
            <header class="panel-head">
              <span class="panel-ico is-green"><Icon name="check-circle" :size="20" /></span>
              <div class="panel-title-wrap">
                <h3 class="panel-title">正确率</h3>
                <p class="panel-sub">{{ history.length ? '根据你已完成的本机练习记录汇总。' : '稳稳发挥，就是进步。' }}</p>
              </div>
            </header>
            <div class="accuracy-body">
              <DonutChart :value="accuracyValue" :label="accuracyValue + '%'" sub="本周正确率" />
              <div class="streak">
                <span class="streak-badge"><Icon name="flame" :size="16" />连续练习 <b class="num">{{ accuracyStreak }}</b> 天</span>
                <span class="streak-note">保持每天练一点，手感会越来越稳。</span>
              </div>
            </div>
          </article>
        </div>

        <!-- 最近练习记录（保存在本机） -->
        <article class="coach-panel history-panel">
          <header class="panel-head">
            <span class="panel-ico"><Icon name="list-checks" :size="20" /></span>
            <div class="panel-title-wrap grow">
              <h3 class="panel-title">最近练习记录</h3>
              <p class="panel-sub">记录保存在本机，刷新后仍然保留。</p>
            </div>
            <button v-if="history.length" class="btn btn-sm" type="button" @click="clearHistory">清空记录</button>
          </header>
          <div v-if="historyTop.length" class="history-list">
            <div v-for="a in historyTop" :key="a.id" class="history-row">
              <span class="tag tag-info">{{ a.modeTitle }}</span>
              <b class="grow">{{ a.score }} 分（答对 {{ a.correct }} / {{ a.total }} 题）</b>
              <span class="hint num">{{ formatTime(a.at) }}</span>
            </div>
          </div>
          <p v-else class="hint" style="margin: 0">还没有练习记录，选一种练法开始吧。</p>
        </article>
      </section>
    </template>

    <Modal :open="!!session" :title="session ? session.title : '练习'" size="lg" @close="closeSession">
      <div v-if="session && q" id="practice-session" class="practice-run">
        <template v-if="!showReport">
          <div class="row row-between row-wrap" style="gap: 8px">
            <span class="tag tag-info">{{ session.title }}</span>
            <span class="hint num">第 {{ session.index + 1 }} / {{ session.questions.length }} 题 · 已答 {{ answeredCount }} 题</span>
          </div>
          <div class="practice-bar" aria-hidden="true"><i :style="{ width: progress + '%' }" /></div>
          <p class="hint" style="margin: 0">考查知识点：{{ q.point }} · {{ q.subject }}</p>
          <h3 class="practice-stem">{{ q.stem }}</h3>
          <div class="practice-options" role="radiogroup" :aria-label="'第 ' + (session.index + 1) + ' 题选项'">
            <button
              v-for="(opt, i) in q.options"
              :key="i"
              type="button"
              role="radio"
              :aria-checked="session.answers[session.index] === i"
              class="practice-opt"
              :class="{ 'is-picked': session.answers[session.index] === i }"
              @click="choose(i)"
            >
              <b class="num">{{ letters[i] }}</b><span>{{ opt }}</span>
            </button>
          </div>
          <p v-if="sessionError" class="field-error" role="alert">{{ sessionError }}</p>
        </template>

        <template v-else-if="lastResult">
          <div id="practice-report" class="practice-report">
            <div class="report-head">
              <div class="report-score"><b class="num">{{ lastResult.score }}</b><small> 分</small></div>
              <div>
                <h3 class="practice-stem" style="margin: 0">练习完成</h3>
                <p class="hint" style="margin: 4px 0 0">答对 <b class="num">{{ lastResult.correct }}</b> / {{ lastResult.total }} 题，结果已保存到本机。</p>
              </div>
            </div>
            <div class="review-list">
              <div
                v-for="(qq, i) in session.questions"
                :key="qq.id"
                class="review-item"
                :class="session.answers[i] === qq.answer ? 'is-ok' : 'is-bad'"
              >
                <div class="row row-between row-wrap" style="gap: 8px">
                  <b>第 {{ i + 1 }} 题 · {{ qq.point }}</b>
                  <span class="tag" :class="session.answers[i] === qq.answer ? 'tag-ok' : 'tag-bad'">{{ session.answers[i] === qq.answer ? '回答正确' : '回答错误' }}</span>
                </div>
                <p style="margin: 8px 0 0">{{ qq.stem }}</p>
                <p class="hint" style="margin: 4px 0 0">你的答案：{{ letters[session.answers[i] as number] }}. {{ qq.options[session.answers[i] as number] }}　正确答案：{{ letters[qq.answer] }}. {{ qq.options[qq.answer] }}</p>
                <p class="hint" style="margin: 4px 0 0">解析：{{ qq.explain }}</p>
              </div>
            </div>
          </div>
        </template>
      </div>
      <template #foot>
        <template v-if="session && !showReport">
          <button class="btn" type="button" :disabled="session.index === 0" @click="go(-1)">上一题</button>
          <button v-if="session.index < session.questions.length - 1" class="btn btn-primary" type="button" @click="go(1)">下一题</button>
          <button v-else id="practice-submit-btn" class="btn btn-primary" type="button" @click="submitSession">提交答案</button>
        </template>
        <template v-else>
          <button class="btn" type="button" @click="retrySession">再练一次</button>
          <button class="btn btn-primary" type="button" @click="closeSession">完成</button>
        </template>
      </template>
    </Modal>
  </div>
</template>

<style scoped>
/* ============ 练习中心 · 训练手账 ============
   全部颜色走设计令牌 / color-mix；字号只用 12 / 14 / 20 / 24；间距为 8 的倍数
   ============================================== */
.view {
  display: flex;
  flex-direction: column;
  gap: 24px;
}
.view.view :deep(.page-head.has-hero) { margin-bottom: 0; }

/* ---------- 分区标题 ---------- */
.zone-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px 24px;
  margin-bottom: 16px;
}
.zone-copy {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
}
.zone-kicker {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  font-weight: 600;
  letter-spacing: .12em;
  color: var(--color-primary-700);
}
.zone-title {
  font-size: 24px;
  line-height: 1.3;
  font-weight: 700;
  letter-spacing: -.02em;
  color: var(--color-ink);
  text-wrap: balance;
}
.zone-note {
  font-size: 14px;
  color: var(--color-muted);
  text-wrap: pretty;
}

/* ---------- 四种训练方式 ---------- */
.mode-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 16px;
}
.mode-card {
  --mode: var(--color-primary);
  --mode-strong: var(--color-primary-700);
  --mode-soft: var(--color-primary-50);
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 16px;
  width: 100%;
  min-width: 0;
  padding: 24px;
  text-align: left;
  cursor: default;
  border-radius: 24px;
  border: 1px solid color-mix(in srgb, var(--mode) 14%, var(--color-line));
  background:
    radial-gradient(220px 160px at 100% 0%, color-mix(in srgb, var(--mode) 14%, transparent), transparent 74%),
    linear-gradient(160deg, var(--color-surface) 0%, color-mix(in srgb, var(--mode-soft) 68%, var(--color-surface)) 100%);
  box-shadow: 0 1px 2px color-mix(in srgb, var(--color-primary-900) 5%, transparent), 0 18px 36px -30px color-mix(in srgb, var(--color-primary-900) 42%, transparent);
  transition: transform var(--dur-2) var(--ease-out), box-shadow var(--dur-2) var(--ease-out), border-color var(--dur-1);
}
.mode-card:hover {
  border-color: color-mix(in srgb, var(--mode) 40%, transparent);
  box-shadow: 0 2px 4px color-mix(in srgb, var(--color-primary-900) 5%, transparent), 0 26px 44px -28px color-mix(in srgb, var(--color-primary-900) 38%, transparent);
}
.mode-daily { --mode: var(--color-primary); --mode-strong: var(--color-primary-700); --mode-soft: var(--color-primary-50); }
.mode-wrong { --mode: var(--color-accent-600); --mode-strong: var(--color-accent-700); --mode-soft: var(--color-accent-50); }
.mode-special { --mode: var(--color-info); --mode-strong: var(--color-info); --mode-soft: var(--color-info-bg); }
.mode-mock { --mode: var(--color-success); --mode-strong: var(--color-success); --mode-soft: var(--color-success-bg); }

.mode-top {
  display: flex;
  align-items: flex-start;
  gap: 16px;
  min-width: 0;
}
.mode-art {
  width: 64px;
  height: 64px;
  flex: none;
  overflow: hidden;
  border-radius: 16px;
  border: 1px solid color-mix(in srgb, var(--mode) 18%, transparent);
  box-shadow: 0 8px 16px -12px color-mix(in srgb, var(--mode) 55%, transparent);
}
.mode-art :deep(.cover) {
  width: 100%;
  height: 100%;
  border-radius: 0;
}
.mode-copy {
  display: flex;
  flex-direction: column;
  gap: 8px;
  flex: 1 1 auto;
  min-width: 0;
}
.mode-title-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.mode-title {
  font-size: 20px;
  line-height: 1.3;
  font-weight: 700;
  letter-spacing: -.015em;
  color: var(--color-ink);
}
.mode-no {
  font-size: 12px;
  font-weight: 700;
  letter-spacing: .08em;
  color: var(--mode-strong);
  opacity: .72;
}
.mode-desc {
  font-size: 14px;
  line-height: 1.55;
  color: var(--color-muted);
  text-wrap: pretty;
}
.mode-go {
  margin-top: auto;
  align-self: flex-start;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  height: 32px;
  padding: 0 16px;
  border-radius: 999px;
  font-size: 14px;
  font-weight: 600;
  color: var(--mode-strong);
  background: color-mix(in srgb, var(--color-surface) 78%, transparent);
  border: 1px solid color-mix(in srgb, var(--mode) 22%, transparent);
}

/* ---------- 训练建议与统计 ---------- */
.coach-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr);
  gap: 16px;
  align-items: stretch;
}
.coach-panel {
  position: relative;
  display: flex;
  flex-direction: column;
  min-width: 0;
  padding: 24px;
  border-radius: 28px;
  border: 1px solid color-mix(in srgb, var(--color-primary) 8%, var(--color-line));
  background: var(--color-surface);
  box-shadow: 0 1px 2px color-mix(in srgb, var(--color-primary-900) 5%, transparent), 0 20px 40px -34px color-mix(in srgb, var(--color-primary-900) 42%, transparent);
}
.weak-panel {
  grid-row: 1 / span 2;
  background:
    radial-gradient(360px 220px at 100% 0%, color-mix(in srgb, var(--color-primary) 9%, transparent), transparent 72%),
    linear-gradient(160deg, var(--color-surface) 0%, color-mix(in srgb, var(--color-primary-50) 42%, var(--color-surface)) 100%);
}
.week-panel { background: var(--color-surface); }
.accuracy-panel {
  background:
    radial-gradient(280px 200px at 100% 0%, color-mix(in srgb, var(--color-success) 14%, transparent), transparent 72%),
    linear-gradient(160deg, var(--color-surface) 0%, color-mix(in srgb, var(--color-success-bg) 42%, var(--color-surface)) 100%);
}
.panel-head {
  display: flex;
  align-items: center;
  gap: 16px;
  margin-bottom: 16px;
}
.panel-ico {
  width: 48px;
  height: 48px;
  flex: none;
  display: grid;
  place-items: center;
  border-radius: 16px;
  color: var(--color-primary-700);
  background: color-mix(in srgb, var(--color-primary) 10%, var(--color-surface));
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--color-primary) 14%, transparent);
}
.panel-ico.is-blue {
  color: var(--color-info);
  background: var(--color-info-bg);
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--color-info) 16%, transparent);
}
.panel-ico.is-green {
  color: var(--color-success);
  background: var(--color-success-bg);
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--color-success) 16%, transparent);
}
.panel-title-wrap {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
}
.panel-title {
  font-size: 20px;
  line-height: 1.3;
  font-weight: 700;
  letter-spacing: -.015em;
  color: var(--color-ink);
  text-wrap: balance;
}
.panel-sub {
  font-size: 12px;
  line-height: 1.5;
  color: var(--color-muted);
}

/* 薄弱知识点：像训练清单，一行一个可攻克的关卡 */
.weak-list {
  flex: 1 1 auto;
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.weak-item {
  flex: 1 1 auto;
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 16px;
  padding: 16px;
  border-radius: 20px;
  border: 1px solid color-mix(in srgb, var(--color-primary) 8%, transparent);
  background: color-mix(in srgb, var(--color-surface) 88%, transparent);
  box-shadow: 0 1px 2px color-mix(in srgb, var(--color-primary-900) 4%, transparent);
}
.weak-top {
  display: flex;
  align-items: center;
  gap: 16px;
  min-width: 0;
}
.weak-no {
  width: 32px;
  height: 32px;
  flex: none;
  display: inline-grid;
  place-items: center;
  border-radius: 12px;
  font-size: 12px;
  font-weight: 700;
  color: var(--color-accent-700);
  background: color-mix(in srgb, var(--color-accent) 18%, var(--color-surface));
}
.weak-name {
  flex: 1 1 auto;
  min-width: 0;
  font-size: 20px;
  line-height: 1.35;
  font-weight: 700;
  letter-spacing: -.01em;
  color: var(--color-ink);
  text-wrap: balance;
}
.weak-mastery {
  flex: none;
  font-size: 14px;
  color: var(--color-muted);
  white-space: nowrap;
}
.weak-mastery b {
  margin-left: 8px;
  font-size: 20px;
  line-height: 1;
  font-weight: 700;
  color: var(--color-primary-700);
}
.weak-bottom {
  display: flex;
  align-items: center;
  gap: 16px;
}
.track {
  flex: 1 1 auto;
  height: 8px;
  border-radius: 999px;
  overflow: hidden;
  background: color-mix(in srgb, var(--color-primary) 10%, transparent);
}
.track i {
  display: block;
  height: 100%;
  width: calc(var(--v) * 1%);
  border-radius: inherit;
  background: linear-gradient(90deg, var(--color-accent-400) 0%, var(--color-primary-500) 100%);
}
.ghost-btn {
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  height: 40px;
  padding: 0 16px;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--color-primary) 24%, transparent);
  background: var(--color-surface);
  color: var(--color-primary-700);
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
  transition: background var(--dur-1), border-color var(--dur-1);
}
.ghost-btn:hover {
  background: color-mix(in srgb, var(--color-primary) 8%, var(--color-surface));
  border-color: color-mix(in srgb, var(--color-primary) 44%, transparent);
}

/* 本周刷题统计 */
.week-panel { display: flex; flex-direction: column; }
.week-body {
  flex: 1 1 auto;
  display: flex;
  flex-direction: column;
  min-height: 200px;
}
.week-body :deep(.bar-chart) {
  flex: 1 1 auto;
  min-height: 200px;
}
.week-body :deep(.bars .bar b) { font-size: 12px; }
.week-body :deep(.bar-labels span) { font-size: 12px; }

/* 正确率 */
.accuracy-body {
  flex: 1 1 auto;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-wrap: wrap;
  gap: 16px 24px;
  padding: 8px 0;
}
.streak {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 8px;
  min-width: 0;
}
.streak-badge {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  height: 40px;
  padding: 0 16px;
  border-radius: 999px;
  font-size: 14px;
  font-weight: 600;
  color: var(--color-accent-700);
  background: color-mix(in srgb, var(--color-accent) 18%, var(--color-surface));
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--color-accent) 28%, transparent);
  white-space: nowrap;
}
.streak-badge b { font-size: 20px; line-height: 1; font-weight: 700; }
.streak-note {
  max-width: 200px;
  font-size: 12px;
  line-height: 1.5;
  color: var(--color-muted);
  text-wrap: pretty;
}

/* ---------- 响应式 ---------- */
@media (max-width: 1200px) {
  .mode-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (max-width: 900px) {
  .coach-grid { grid-template-columns: minmax(0, 1fr); }
  .weak-panel { grid-row: auto; }
}
@media (max-width: 768px) {
  .view { gap: 16px; }
  .zone-head { align-items: flex-start; margin-bottom: 16px; gap: 8px; }
  .zone-title { font-size: 24px; }
  .zone-note { font-size: 14px; }
  .mode-card { padding: 16px; gap: 16px; border-radius: 24px; }
  .mode-top { flex-direction: column; gap: 8px; }
  .mode-art { width: 56px; height: 56px; border-radius: 16px; }
  .mode-title { font-size: 20px; }
  .mode-desc { font-size: 12px; }
  .mode-go { height: 32px; padding: 0 16px; font-size: 14px; }
  .coach-panel { padding: 16px; border-radius: 24px; }
  .panel-head { gap: 16px; margin-bottom: 16px; }
  .panel-ico { width: 40px; height: 40px; border-radius: 16px; }
  .panel-title { font-size: 20px; }
  .weak-list { gap: 16px; }
  .weak-item { padding: 16px; gap: 16px; }
  .weak-top { gap: 8px; }
  .weak-name { font-size: 14px; line-height: 1.5; }
  .weak-mastery { font-size: 12px; }
  .weak-mastery b { margin-left: 8px; font-size: 14px; }
  .weak-bottom { gap: 16px; }
  .ghost-btn { padding: 0 16px; }
  .week-body { min-height: 200px; }
  .accuracy-body { justify-content: center; }
  .streak { align-items: center; }
  .streak-note { max-width: 240px; text-align: center; }
}

/* ---------- 减少动效：入场与悬停全停 ---------- */
@media (prefers-reduced-motion: reduce) {
  .view > * { animation: none !important; }
  .mode-card { transition: none !important; }
  .mode-card:hover { transform: none !important; }
}
:global(html[data-motion="off"]) .view > * { animation: none !important; }
:global(html[data-motion="off"]) .mode-card { transition: none !important; }
:global(html[data-motion="off"]) .mode-card:hover { transform: none !important; }
/* ---------- 练习作答弹窗与记录 ---------- */
.mode-card { font: inherit; color: inherit; cursor: pointer; }
.mode-card:focus-visible { outline: 3px solid color-mix(in srgb, var(--color-primary) 55%, transparent); outline-offset: 2px; }
.mode-go .ico { transition: transform var(--dur-1); }
.mode-card:hover .mode-go .ico { transform: translateX(2px); }
.history-panel { margin-top: 16px; }
.history-panel .panel-head { margin-bottom: 8px; }
.history-row { display: flex; align-items: center; flex-wrap: wrap; gap: 8px 12px; padding: 10px 0; border-bottom: 1px solid var(--color-line); }
.history-row:last-child { border-bottom: 0; }
.practice-run { display: flex; flex-direction: column; gap: 16px; }
.practice-bar { height: 8px; border-radius: 999px; background: color-mix(in srgb, var(--color-primary) 12%, transparent); overflow: hidden; }
.practice-bar i { display: block; height: 100%; border-radius: inherit; background: linear-gradient(90deg, var(--color-accent-400), var(--color-primary-500)); transition: width var(--dur-2); }
.practice-stem { margin: 0; font-size: 20px; line-height: 1.5; font-weight: 600; color: var(--color-ink); }
.practice-options { display: flex; flex-direction: column; gap: 8px; }
.practice-opt { display: flex; align-items: center; gap: 8px; width: 100%; min-height: 48px; padding: 10px 16px; border-radius: 12px; border: 1px solid var(--color-line); background: var(--color-surface); color: var(--color-ink); font: inherit; font-size: 14px; text-align: left; cursor: pointer; transition: border-color var(--dur-1), background var(--dur-1); }
.practice-opt:hover { border-color: color-mix(in srgb, var(--color-primary) 40%, var(--color-line)); background: color-mix(in srgb, var(--color-primary) 5%, var(--color-surface)); }
.practice-opt:focus-visible { outline: 3px solid color-mix(in srgb, var(--color-primary) 50%, transparent); outline-offset: 1px; }
.practice-opt.is-picked { border-color: var(--color-primary); background: var(--color-primary-50); font-weight: 600; }
.practice-report { display: flex; flex-direction: column; gap: 16px; }
.report-head { display: flex; align-items: center; gap: 16px; flex-wrap: wrap; }
.report-score { display: inline-flex; align-items: baseline; color: var(--color-primary-700); }
.report-score b { font-size: 24px; font-weight: 700; line-height: 1; }
.report-score small { font-size: 12px; font-weight: 600; }
.review-list { display: flex; flex-direction: column; gap: 8px; }
.review-item { padding: 12px 16px; border-radius: 12px; border: 1px solid var(--color-line); background: var(--color-surface); font-size: 14px; line-height: 1.6; }
.review-item.is-ok { border-left: 3px solid var(--color-success); }
.review-item.is-bad { border-left: 3px solid var(--color-danger); }
.review-item p { overflow-wrap: anywhere; }
</style>
