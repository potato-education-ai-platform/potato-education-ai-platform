<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAsync } from '@/composables/useAsync'
import { useUi } from '@/stores/ui'
import { apiPost, newIdempotencyKey } from '@/api/client'
import {
  normalizeHomeworkQuestions,
  validateHomeworkSubmission,
  submissionFingerprint,
  isReceiptWithdrawable,
  withdrawDisabledReason,
  homeworkErrorMessage
} from '@/utils/homework'
import PageHeader from '@/components/common/PageHeader.vue'
import AlertBar from '@/components/common/AlertBar.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import Icon from '@/components/common/Icon.vue'

// 学生作业逐题文字提交：逐题作答 → 提交回执 → 批改结果。
// 契约：GET /v1/bff/student/homework；POST /v1/bff/student/homework/submit | withdraw（Idempotency-Key）。
type StepKey = 'answer' | 'receipt' | 'result'
interface DraftAttempt { fp: string; key: string }
interface WithdrawAttempt { id: string; key: string }

const route = useRoute()
const router = useRouter()
const ui = useUi()
const { data, loading, error, reload } = useAsync<any>('/v1/bff/student/homework')

const steps: { key: StepKey; label: string; desc: string }[] = [
  { key: 'answer', label: '逐题作答', desc: '按题号填写答案' },
  { key: 'receipt', label: '提交回执', desc: '查看提交记录' },
  { key: 'result', label: '批改结果', desc: '查看得分与评语' }
]

function isObj(v: unknown): v is Record<string, any> {
  return !!v && typeof v === 'object' && !Array.isArray(v)
}
function textOf(v: unknown, fallback = ''): string {
  if (typeof v === 'string') return v.trim() ? v.trim() : fallback
  if (typeof v === 'number' && Number.isFinite(v)) return String(v)
  return fallback
}
function asItemList(v: unknown): any[] {
  if (!Array.isArray(v)) return []
  return v.filter(function (x) { return isObj(x) && textOf(x.id) !== '' })
}
function subjectTone(key: unknown): string {
  return key === 'math' ? 'tag-warn' : key === 'chinese' ? 'tag-bad' : 'tag-info'
}
function normStep(v: unknown): StepKey {
  const s = Array.isArray(v) ? v[0] : v
  if (s === 'receipt' || s === 'result') return s
  return 'answer'
}

/* ---------- 步骤与地址栏同步：旧 upload / scope / 缺失都按 answer ---------- */
const step = ref<StepKey>(normStep(route.query.step))
watch(step, function (v) {
  if (normStep(route.query.step) === v) return
  router.replace({ path: route.path, query: Object.assign({}, route.query, { step: v }) })
})
watch(function () { return route.query.step }, function (v) {
  const n = normStep(v)
  if (n !== step.value) step.value = n
})
function setStep(v: StepKey) {
  if (step.value !== v) step.value = v
}

/* ---------- 作业池与当前作业：显式 id 找不到就空态，不回退到别的作业 ---------- */
const todoList = computed<any[]>(function () { return asItemList(data.value && data.value.todo) })
const submittedList = computed<any[]>(function () { return asItemList(data.value && data.value.submitted) })
const gradedList = computed<any[]>(function () { return asItemList(data.value && data.value.graded) })
const explicitId = computed<string>(function () {
  const raw = Array.isArray(route.query.id) ? route.query.id[0] : route.query.id
  return typeof raw === 'string' ? raw.trim() : ''
})
const item = computed<any>(function () {
  if (!data.value) return null
  if (explicitId.value) {
    const want = explicitId.value
    const pools = [todoList.value, submittedList.value, gradedList.value]
    for (let i = 0; i < pools.length; i++) {
      const hit = pools[i].find(function (x: any) { return String(x.id) === want })
      if (hit) return hit
    }
    return null
  }
  // 无 id：按步骤兜底第一个 todo / submitted / graded
  if (step.value === 'receipt') return submittedList.value[0] || null
  if (step.value === 'result') return gradedList.value[0] || null
  return todoList.value[0] || null
})
const unknownId = computed<boolean>(function () {
  return !!data.value && explicitId.value !== '' && !item.value
})
const inTodo = computed<boolean>(function () {
  if (!item.value) return false
  return todoList.value.some(function (x: any) { return String(x.id) === String(item.value.id) })
})
const receiptsMap = computed<Record<string, any>>(function () {
  return isObj(data.value && data.value.receipts) ? data.value.receipts : {}
})
const resultsMap = computed<Record<string, any>>(function () {
  return isObj(data.value && data.value.results) ? data.value.results : {}
})
const receipt = computed<any>(function () {
  if (!item.value) return null
  const r = receiptsMap.value[String(item.value.id)]
  return isObj(r) ? r : null
})
const resultData = computed<any>(function () {
  if (!item.value) return null
  const r = resultsMap.value[String(item.value.id)]
  return isObj(r) ? r : null
})
const viewStep = computed<StepKey>(function () { return step.value })
const stepIndex = computed<number>(function () {
  const i = steps.findIndex(function (s) { return s.key === viewStep.value })
  return i < 0 ? 0 : i
})
const scope = computed<any>(function () {
  const f = data.value && data.value.submitFlow
  return isObj(f) && isObj(f.scope) ? f.scope : null
})
const submissionAvailable = computed<boolean>(function () {
  return !!data.value && data.value.submissionAvailable === true
})
const questions = computed(function () {
  return normalizeHomeworkQuestions(item.value ? item.value.questions : null)
})
const messageText = computed<string>(function () { return textOf(data.value && data.value.message) })
const subjectLabel = computed<string>(function () { return textOf(item.value && item.value.subject) })
const deadlineText = computed<string>(function () { return textOf(item.value && item.value.deadline) })
const pageSubtitle = computed<string>(function () {
  const it = item.value
  if (it) {
    const subj = textOf(it.subject)
    const title = textOf(it.title)
    const prefix = [subj, title].filter(function (x) { return !!x }).join(' · ')
    return (prefix ? prefix + ' · ' : '') + '逐题文字作答，提交后可查看回执与批改结果'
  }
  return '逐题文字作答，提交后可查看回执与批改结果'
})
const emptyTitle = computed<string>(function () {
  if (unknownId.value) return '没有找到这份作业'
  if (step.value === 'receipt') return '还没有已提交的作业'
  if (step.value === 'result') return '还没有已批改的作业'
  return '当前没有待完成的作业'
})
const emptyDesc = computed<string>(function () {
  if (unknownId.value) return '作业可能已被撤回，或链接里的编号不正确，请返回作业列表重新选择。'
  if (step.value === 'receipt') return '完成并提交作业后，可以在这里查看提交回执。'
  if (step.value === 'result') return '老师完成批改后，批改结果会显示在这里。'
  return '作业都已提交或批改完成，可以到作业列表查看回执与结果，或去练习中心巩固一下。'
})

/* ---------- 回执展示字段 ---------- */
const pageText = computed<string>(function () {
  const rc = receipt.value || {}
  const pages = isObj(rc.pages) ? rc.pages : {}
  const picked = textOf(pages.picked, '—')
  const total = textOf(pages.total, '—')
  const unit = textOf(rc.pageUnit, '题')
  return picked + ' / ' + total + ' ' + unit
})
const expectText = computed<string>(function () {
  const rc = receipt.value
  if (!rc) return '—'
  return textOf(rc.expect, rc.graded === true ? '已完成批改' : '等待老师批改')
})
const studentNoteText = computed<string>(function () {
  return textOf(receipt.value && receipt.value.studentNote, '未填写')
})
const receiptAnswers = computed<any[]>(function () {
  const rc = receipt.value
  return rc && Array.isArray(rc.answers) ? rc.answers.filter(isObj) : []
})
const canWithdraw = computed<boolean>(function () { return isReceiptWithdrawable(receipt.value) })
const withdrawReason = computed<string>(function () {
  return canWithdraw.value ? '' : withdrawDisabledReason(receipt.value)
})

/* ---------- 批改结果展示字段（仅用 results[homeworkId]，不伪造 rank / gradedAt） ---------- */
const resultAnswers = computed<any[]>(function () {
  const r = resultData.value
  return r && Array.isArray(r.answers) ? r.answers.filter(isObj) : []
})
const resultWrong = computed<any[]>(function () {
  const r = resultData.value
  return r && Array.isArray(r.wrong) ? r.wrong.filter(isObj) : []
})
function answerKey(a: any, i: number): string {
  return String((a && (a.questionId || a.id)) || i)
}
function orderOf(a: any, i: number): string {
  return textOf(a && a.order, String(i + 1))
}
function wrongNo(w: any, i: number): string {
  return textOf(w && w.no, '第 ' + (i + 1) + ' 题')
}

/* ---------- 草稿 / 校验 / 聚焦 ---------- */
const submitting = ref(false)
const withdrawing = ref(false)
const submitError = ref('')
const withdrawError = ref('')
const formError = ref('')
const fieldErrors = ref<Record<string, string>>({})
const answers = ref<Record<string, string>>({})
const contentText = ref('')

let submitAttempt: DraftAttempt | null = null
let withdrawAttempt: WithdrawAttempt | null = null

function resetDraft() {
  const next: Record<string, string> = {}
  questions.value.forEach(function (q) { next[q.id] = '' })
  answers.value = next
  contentText.value = ''
  fieldErrors.value = {}
  formError.value = ''
  submitError.value = ''
  withdrawError.value = ''
  submitAttempt = null
  withdrawAttempt = null
}
watch(function () { return item.value ? String(item.value.id) : '' }, function (id, oldId) {
  if (id === oldId) return
  submitting.value = false
  withdrawing.value = false
  resetDraft()
}, { immediate: true })

function clearFieldError(id: string) {
  if (fieldErrors.value[id]) {
    const next = Object.assign({}, fieldErrors.value)
    delete next[id]
    fieldErrors.value = next
  }
  if (formError.value) formError.value = ''
  if (submitError.value) submitError.value = ''
}
function focusById(id: string) {
  if (typeof document === 'undefined') return
  const el = document.getElementById(id) as HTMLElement | null
  if (el && typeof el.focus === 'function') el.focus()
}
function focusFirstError() {
  nextTick(function () {
    const errs = fieldErrors.value
    if (!errs) return
    const hit = questions.value.find(function (q) { return !!errs[q.id] })
    if (hit) { focusById('hw-answer-' + hit.id); return }
    if (errs.contentText) focusById('hw-content-text')
  })
}

/* ---------- 幂等键：同一 payload 失败重试复用；payload 变化或成功后换新 ---------- */
function keyForSubmit(fp: string): string {
  if (!submitAttempt || submitAttempt.fp !== fp) {
    submitAttempt = { fp: fp, key: newIdempotencyKey('student-homework-submit') }
  }
  return submitAttempt.key
}
function keyForWithdraw(id: string): string {
  if (!withdrawAttempt || withdrawAttempt.id !== id) {
    withdrawAttempt = { id: id, key: newIdempotencyKey('student-homework-withdraw') }
  }
  return withdrawAttempt.key
}
function isStateConflict(e: unknown): boolean {
  const ex = (e || {}) as any
  const status = Number(ex.status)
  const code = String(ex.code || '')
  return status === 404 || status === 409 || status === 422 ||
    code === 'MPE-03-409' || code === 'MPE-03-410' || code === 'MPE-03-404' ||
    code === 'MPE-03-001' || code === 'MPE-05-404'
}

/* ---------- 提交：校验 → 幂等 POST → await reload() → 回执 ---------- */
async function submit() {
  if (submitting.value) return
  const it = item.value
  if (!it) return
  if (!submissionAvailable.value) return
  submitting.value = true
  submitError.value = ''
  try {
    const check = validateHomeworkSubmission({
      homeworkId: String(it.id),
      questions: it.questions,
      answers: answers.value,
      contentText: contentText.value,
      scope: scope.value
    })
    fieldErrors.value = check.fieldErrors || {}
    formError.value = check.formError || ''
    if (!check.ok || !check.payload) {
      focusFirstError()
      return
    }
    const payload = check.payload
    const key = keyForSubmit(submissionFingerprint(payload))
    await apiPost<any>('/v1/bff/student/homework/submit', payload as unknown as Record<string, unknown>, key)
    submitAttempt = null
    await reload()
    resetDraft()
    setStep('receipt')
    ui.toast('作业已提交，可在回执中查看', 'default')
  } catch (e) {
    submitError.value = homeworkErrorMessage(e, '作业没能提交，请稍后重试。')
  } finally {
    submitting.value = false
  }
}

/* ---------- 撤回：二次确认 → 幂等 POST → await reload() → 回到逐题作答 ---------- */
async function withdraw() {
  if (withdrawing.value) return
  const it = item.value
  const rc = receipt.value
  if (!it || !rc) return
  if (!isReceiptWithdrawable(rc)) return
  const ok = await ui.confirm('确定撤回这份作业的提交吗？撤回后可以重新作答并再次提交。', '撤回提交')
  if (!ok) return
  if (withdrawing.value) return
  const id = String(it.id)
  withdrawing.value = true
  withdrawError.value = ''
  try {
    const key = keyForWithdraw(id)
    await apiPost<any>('/v1/bff/student/homework/withdraw', { homeworkId: id }, key)
    withdrawAttempt = null
    await reload()
    resetDraft()
    setStep('answer')
    ui.toast('已撤回，可以重新作答后再次提交', 'default')
  } catch (e) {
    withdrawError.value = homeworkErrorMessage(e, '撤回没能完成，请稍后重试。')
    if (isStateConflict(e)) {
      try { await reload() } catch (err) { /* reload 自行接住加载错误 */ }
    }
  } finally {
    withdrawing.value = false
  }
}

function backToList() { router.push('/student/homework') }
function goPractice() { router.push('/student/practice') }

defineOptions({ name: 'student-homework-submit-HomeworkSubmitView' })
</script>

<template>
  <div class="hw-page wf-page">
    <PageHeader title="作业提交" :subtitle="pageSubtitle" hero hero-theme="campus">
      <template #actions>
        <button class="btn" type="button" @click="backToList">
          <Icon name="chev-l" :size="16" />返回作业列表
        </button>
      </template>
    </PageHeader>

    <div v-if="loading" role="status" aria-live="polite" aria-label="作业提交内容加载中">
      <div class="card"><div class="card-body"><div class="skeleton" style="height: 260px" /></div></div>
    </div>

    <AlertBar v-else-if="error" tone="bad" role="alert" title="作业内容没能加载出来">
      {{ error }}
      <template #ops><button class="btn btn-sm" type="button" @click="reload()">重新加载</button></template>
    </AlertBar>

    <div v-else-if="data && !item" class="card">
      <EmptyState :title="emptyTitle" :desc="emptyDesc">
        <template #action>
          <div class="row row-wrap" style="gap: 8px; justify-content: center">
            <button v-if="!explicitId && step !== 'answer' && todoList.length > 0" class="btn" type="button" @click="setStep('answer')">查看待完成</button>
            <button v-if="!explicitId && step !== 'receipt' && submittedList.length > 0" class="btn" type="button" @click="setStep('receipt')">查看已提交</button>
            <button v-if="!explicitId && step !== 'result' && gradedList.length > 0" class="btn" type="button" @click="setStep('result')">查看已批改</button>
            <button v-if="explicitId" class="btn" type="button" @click="reload()">重新加载</button>
            <button class="btn btn-primary" type="button" @click="backToList">返回作业列表</button>
          </div>
        </template>
      </EmptyState>
    </div>

    <template v-else-if="data && item">
      <div class="wf-item">
        <span v-if="subjectLabel" class="tag" :class="subjectTone(item.subjectKey)">{{ subjectLabel }}</span>
        <b class="grow">{{ textOf(item.title, '作业') }}</b>
        <span v-if="deadlineText" class="hint num">截止：{{ deadlineText }}</span>
      </div>

      <ol class="wf-steps" aria-label="作业流程">
        <li
          v-for="(s, i) in steps"
          :key="s.key"
          class="wf-step"
          :class="{ 'is-active': viewStep === s.key, 'is-done': stepIndex > i }"
          :aria-current="viewStep === s.key ? 'step' : undefined"
        >
          <span class="wf-step-no num">
            <Icon v-if="stepIndex > i" name="check-circle" :size="16" />
            <template v-else>{{ i + 1 }}</template>
          </span>
          <span class="wf-step-text">
            <b>{{ s.label }}</b>
            <small>{{ s.desc }}</small>
          </span>
        </li>
      </ol>

      <!-- 第 1 步：逐题文字作答 -->
      <section v-if="viewStep === 'answer'" class="stack" data-testid="hw-answer">
        <AlertBar v-if="submitError || formError" tone="bad" role="alert" :title="submitError ? '作业没能提交' : '还不能提交'">
          {{ submitError || formError }}
        </AlertBar>

        <div v-if="receipt" class="card">
          <EmptyState
            title="这份作业已经提交"
            :desc="'回执号 ' + textOf(receipt.no, '—') + '；如需修改答案，可在老师批改前且未截止时撤回后重新提交。'"
          >
            <template #action>
              <div class="row row-wrap" style="gap: 8px; justify-content: center">
                <button class="btn btn-primary" type="button" @click="setStep('receipt')">查看提交回执</button>
                <button class="btn" type="button" @click="backToList">返回作业列表</button>
              </div>
            </template>
          </EmptyState>
        </div>

        <template v-else>
          <AlertBar v-if="!submissionAvailable" tone="warn" role="status" title="这份作业当前无法在线提交">
            这份作业当前不在可提交状态，请以老师在课堂上的安排为准，或联系老师确认提交方式。
          </AlertBar>

          <template v-else>
            <AlertBar tone="info" title="作答说明">
              <p>仅支持逐题文字作答，文件/图片上传尚未接入。</p>
              <p v-if="messageText" class="hint hw-message">{{ messageText }}</p>
            </AlertBar>

            <div v-if="!questions.length" class="card">
              <EmptyState title="这份作业暂时没有可作答的题目" desc="请返回作业列表，联系老师确认作业内容后再试。">
                <template #action>
                  <button class="btn btn-primary" type="button" @click="backToList">返回作业列表</button>
                </template>
              </EmptyState>
            </div>

            <form v-else class="stack" novalidate @submit.prevent="submit">
              <h2 class="section-label hw-section-title">逐题作答</h2>
              <article v-for="q in questions" :key="q.id" class="card hw-question" :data-question-id="q.id">
                <div class="card-body">
                  <div class="hw-q-head">
                    <h3 class="hw-q-title num">第 {{ q.no }} 题</h3>
                    <span v-if="q.type" class="tag tag-info">{{ q.type }}</span>
                    <span class="tag tag-outline num">{{ q.score === null ? '分值未标注' : q.score + ' 分' }}</span>
                  </div>
                  <p v-if="q.stem" class="hw-q-stem">{{ q.stem }}</p>
                  <p v-else class="hint hw-q-stem">题干没有提供，请按题号作答后提交，老师会在批改时核对。</p>
                  <label class="hw-q-label" :for="'hw-answer-' + q.id">第 {{ q.no }} 题答案</label>
                  <textarea
                    :id="'hw-answer-' + q.id"
                    v-model="answers[q.id]"
                    class="input hw-answer-input"
                    :class="{ 'is-error': !!fieldErrors[q.id] }"
                    rows="3"
                    maxlength="10000"
                    :placeholder="'请填写第 ' + q.no + ' 题的答案'"
                    :disabled="submitting"
                    :aria-invalid="fieldErrors[q.id] ? 'true' : undefined"
                    :aria-describedby="fieldErrors[q.id] ? ('hw-answer-' + q.id + '-err') : ('hw-answer-' + q.id + '-hint')"
                    @input="clearFieldError(q.id)"
                  />
                  <p :id="'hw-answer-' + q.id + '-hint'" class="hint hw-q-hint">最多 10000 字；如果这道题暂时不会，可以留空，其他题目照常填写。</p>
                  <p v-if="fieldErrors[q.id]" :id="'hw-answer-' + q.id + '-err'" class="field-error" role="alert">{{ fieldErrors[q.id] }}</p>
                </div>
              </article>

              <div class="card">
                <div class="card-body">
                  <label class="hw-q-label" for="hw-content-text">提交说明（选填）</label>
                  <textarea
                    id="hw-content-text"
                    v-model="contentText"
                    class="input"
                    :class="{ 'is-error': !!fieldErrors.contentText }"
                    rows="2"
                    maxlength="10000"
                    placeholder="可以补充解题思路，或提醒老师留意的地方"
                    :disabled="submitting"
                    :aria-invalid="fieldErrors.contentText ? 'true' : undefined"
                    :aria-describedby="fieldErrors.contentText ? 'hw-content-text-err' : 'hw-content-text-hint'"
                    @input="clearFieldError('contentText')"
                  />
                  <p id="hw-content-text-hint" class="hint hw-q-hint">选填，最多 10000 字；所有题目都留空时，至少填写一题答案或提交说明才能提交。</p>
                  <p v-if="fieldErrors.contentText" id="hw-content-text-err" class="field-error" role="alert">{{ fieldErrors.contentText }}</p>
                </div>
              </div>

              <div class="row row-between row-wrap" style="gap: 8px">
                <button class="btn" type="button" :disabled="submitting" @click="backToList">返回作业列表</button>
                <button
                  id="hw-submit-btn"
                  class="btn btn-primary"
                  type="button"
                  :disabled="submitting"
                  :aria-busy="submitting ? 'true' : 'false'"
                  @click="submit"
                >
                  {{ submitting ? '提交中…' : '提交作业' }}
                  <Icon v-if="!submitting" name="check-circle" :size="16" />
                </button>
              </div>
            </form>
          </template>
        </template>
      </section>

      <!-- 第 2 步：提交回执 -->
      <section v-else-if="viewStep === 'receipt' && receipt" class="stack" data-testid="hw-receipt">
        <AlertBar v-if="withdrawError" tone="bad" role="alert" title="撤回没能完成">{{ withdrawError }}</AlertBar>
        <AlertBar
          :tone="receipt.graded === true ? 'ok' : 'info'"
          :title="receipt.graded === true ? '老师已完成批改' : '作业已提交，等待老师批改'"
        >
          {{ receipt.graded === true ? '可以在下方查看作答记录，也可以查看批改结果。' : '回执已生成；在老师批改前且未截止时可以撤回重交。' }}
        </AlertBar>

        <div class="card">
          <div class="card-head">
            <h2>提交回执</h2>
            <span class="tag" :class="receipt.graded === true ? 'tag-ok' : 'tag-info'" style="margin-left: auto">{{ receipt.graded === true ? '已批改' : '已提交' }}</span>
          </div>
          <div class="card-body">
            <div class="wf-kv">
              <div><span class="hint">作业</span><b>{{ textOf(item.title, '作业') }}</b></div>
              <div><span class="hint">回执号</span><b class="num">{{ textOf(receipt.no, '—') }}</b></div>
              <div><span class="hint">提交时间</span><b class="num">{{ textOf(receipt.at, '—') }}</b></div>
              <div><span class="hint">提交题数</span><b class="num">{{ pageText }}</b></div>
              <div><span class="hint">提交方式</span><b>{{ textOf(receipt.mode, '逐题在线作答') }}</b></div>
              <div><span class="hint">预计批改</span><b>{{ expectText }}</b></div>
              <div><span class="hint">批改状态</span><b>{{ receipt.graded === true ? '已批改' : '待批改' }}</b></div>
              <div><span class="hint">提交说明</span><b>{{ studentNoteText }}</b></div>
            </div>

            <h3 class="section-label hw-sub-title">逐题作答</h3>
            <div v-if="receiptAnswers.length" class="hw-receipt-answers">
              <article v-for="(a, i) in receiptAnswers" :key="answerKey(a, i)" class="hw-receipt-answer">
                <div class="hw-q-head">
                  <b class="num">第 {{ orderOf(a, i) }} 题</b>
                  <span v-if="textOf(a.type)" class="tag tag-info">{{ a.type }}</span>
                  <span v-if="a.score !== null && a.score !== undefined" class="tag tag-ok num">{{ a.score }} / {{ a.maxScore ?? '—' }} 分</span>
                  <span v-if="a.correct === true" class="tag tag-ok">正确</span>
                  <span v-else-if="a.correct === false" class="tag tag-bad">需订正</span>
                </div>
                <p v-if="textOf(a.stem)" class="hw-receipt-stem">{{ a.stem }}</p>
                <p class="hw-answer-text"><span class="hint">你的答案：</span><span>{{ textOf(a.answerText, '未作答') }}</span></p>
                <p v-if="textOf(a.teacherComment)" class="hint">老师评语：{{ a.teacherComment }}</p>
              </article>
            </div>
            <p v-else class="hint">这份回执没有可展示的作答记录。</p>
          </div>
        </div>

        <div class="row row-between row-wrap" style="gap: 8px">
          <div class="hw-withdraw">
            <button
              id="hw-withdraw-btn"
              class="btn"
              type="button"
              :disabled="!canWithdraw || withdrawing"
              :aria-busy="withdrawing ? 'true' : 'false'"
              @click="withdraw"
            >
              {{ withdrawing ? '撤回中…' : '撤回重交' }}
            </button>
            <span v-if="!canWithdraw && withdrawReason" id="hw-withdraw-reason" class="hint">{{ withdrawReason }}</span>
          </div>
          <div class="row row-wrap" style="gap: 8px">
            <button v-if="resultData" class="btn btn-primary" type="button" @click="setStep('result')">查看批改结果</button>
            <button class="btn" type="button" @click="backToList">返回作业列表</button>
          </div>
        </div>
      </section>

      <!-- 第 3 步：批改结果 -->
      <section v-else-if="viewStep === 'result' && resultData" class="stack" data-testid="hw-result">
        <div class="card">
          <div class="card-head">
            <h2>批改结果 · {{ textOf(item.title, '作业') }}</h2>
            <span class="tag tag-ok" style="margin-left: auto">已批改</span>
          </div>
          <div class="card-body">
            <div class="wf-score">
              <div class="wf-score-main">
                <b class="num">{{ textOf(resultData.score, '—') }}</b>
                <small class="num">/ {{ textOf(resultData.full, '—') }}</small>
              </div>
              <div class="wf-score-meta">
                <span class="tag tag-info num">共 {{ resultAnswers.length }} 题</span>
                <span v-if="resultWrong.length" class="tag tag-bad num">需订正 {{ resultWrong.length }} 题</span>
                <span v-else class="tag tag-ok">没有需要订正的题</span>
              </div>
            </div>

            <h3 class="section-label hw-sub-title">逐题批改</h3>
            <div v-if="resultAnswers.length" class="hw-result-answers">
              <article v-for="(a, i) in resultAnswers" :key="answerKey(a, i)" class="hw-result-answer">
                <div class="hw-q-head">
                  <b class="num">第 {{ orderOf(a, i) }} 题</b>
                  <span v-if="textOf(a.type)" class="tag tag-info">{{ a.type }}</span>
                  <span
                    v-if="a.score !== null && a.score !== undefined"
                    class="tag num"
                    :class="a.correct === false ? 'tag-bad' : 'tag-ok'"
                  >{{ a.score }} / {{ a.maxScore ?? '—' }} 分</span>
                  <span v-if="a.correct === true" class="tag tag-ok">正确</span>
                  <span v-else-if="a.correct === false" class="tag tag-bad">需订正</span>
                </div>
                <p v-if="textOf(a.stem)" class="hw-receipt-stem">{{ a.stem }}</p>
                <p class="hw-answer-text"><span class="hint">你的答案：</span><span>{{ textOf(a.answerText, '未作答') }}</span></p>
                <p v-if="textOf(a.teacherComment)" class="hint">老师评语：{{ a.teacherComment }}</p>
              </article>
            </div>
            <p v-else class="hint">这份结果没有逐题明细。</p>

            <h3 class="section-label hw-sub-title">需要订正的题</h3>
            <div v-if="resultWrong.length" class="wf-wrong">
              <article v-for="(w, i) in resultWrong" :key="answerKey(w, i)" class="wf-wrong-row">
                <div class="hw-wrong-head">
                  <b>{{ wrongNo(w, i) }}</b>
                  <span v-if="textOf(w.point)" class="tag tag-warn">{{ w.point }}</span>
                </div>
                <p v-if="textOf(w.question)" class="hw-wrong-q">{{ w.question }}</p>
                <p class="hint"><span>你的答案：</span>{{ textOf(w.yourAnswer, '未作答') }}</p>
                <p v-if="textOf(w.advice)" class="hint"><span>建议：</span>{{ w.advice }}</p>
              </article>
            </div>
            <p v-else class="hint">这次没有需要订正的题，继续保持。</p>
          </div>
        </div>
        <div class="row row-end row-wrap" style="gap: 8px">
          <button class="btn" type="button" @click="backToList">返回作业列表</button>
          <button class="btn btn-primary" type="button" @click="goPractice">去练习中心<Icon name="chev-r" :size="16" /></button>
        </div>
      </section>

      <!-- 回执缺失：诚实空态 -->
      <section v-else-if="viewStep === 'receipt'" class="stack">
        <div class="card">
          <EmptyState
            title="还没有提交回执"
            :desc="inTodo ? '这份作业还没有提交，完成逐题作答并提交后，回执会显示在这里。' : '没有找到这份作业的提交回执，可能提交记录已经撤回或编号有变化。'"
          >
            <template #action>
              <div class="row row-wrap" style="gap: 8px; justify-content: center">
                <button v-if="inTodo && submissionAvailable" class="btn btn-primary" type="button" @click="setStep('answer')">去作答</button>
                <button class="btn" type="button" @click="backToList">返回作业列表</button>
              </div>
            </template>
          </EmptyState>
        </div>
      </section>

      <!-- 结果缺失：诚实空态，不伪造分数 -->
      <section v-else-if="viewStep === 'result'" class="stack">
        <div class="card">
          <EmptyState title="这份作业还没有批改结果" desc="老师完成批改后，得分和逐题评语会显示在这里。">
            <template #action>
              <div class="row row-wrap" style="gap: 8px; justify-content: center">
                <button v-if="receipt" class="btn btn-primary" type="button" @click="setStep('receipt')">查看提交回执</button>
                <button class="btn" type="button" @click="backToList">返回作业列表</button>
              </div>
            </template>
          </EmptyState>
        </div>
      </section>
    </template>

    <AlertBar v-else tone="bad" role="alert" title="作业内容没能加载出来">
      暂时没有拿到作业数据，请重新加载。
      <template #ops><button class="btn btn-sm" type="button" @click="reload()">重新加载</button></template>
    </AlertBar>
  </div>
</template>

<style scoped>
.hw-page { min-width: 0; }
.wf-page :deep(*) { min-width: 0; }
.wf-item {
  display: flex; align-items: center; gap: 8px; flex-wrap: wrap;
  padding: 10px 12px; margin-bottom: 12px;
  border: 1px solid var(--color-line); border-radius: var(--radius-card);
  background: var(--color-surface-2);
}
.wf-item b { font-size: 14px; overflow-wrap: anywhere; }
.wf-steps {
  display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px;
  list-style: none; padding: 0; margin: 0 0 16px;
}
.wf-step {
  display: flex; align-items: center; gap: 10px;
  padding: 12px; border: 1px solid var(--color-line); border-radius: var(--radius-card);
  background: var(--color-surface);
}
.wf-step-no {
  width: 26px; height: 26px; flex-shrink: 0; display: grid; place-items: center;
  border-radius: 50%; background: var(--color-surface-3); color: var(--color-muted);
  font-size: 13px; font-weight: 600;
}
.wf-step-text { display: flex; flex-direction: column; min-width: 0; }
.wf-step-text b { font-size: 13px; }
.wf-step-text small { color: var(--color-faint); font-size: 11px; }
.wf-step.is-active { border-color: var(--color-primary-200); background: var(--color-primary-50); }
.wf-step.is-active .wf-step-text small { color: var(--color-primary-700); }
.wf-step.is-active .wf-step-no { background: var(--color-primary); color: #fff; }
.wf-step.is-done .wf-step-no { background: var(--color-success-bg); color: var(--color-success); }
.hw-section-title { margin: 0; }
.hw-sub-title { margin: 16px 0 8px; }
.hw-message { margin-top: 4px; }
.hw-question textarea, .hw-page textarea { width: 100%; max-width: 100%; box-sizing: border-box; }
.hw-q-head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-bottom: 8px; }
.hw-q-title { margin: 0; font-size: 15px; font-weight: 600; }
.hw-q-stem {
  margin: 0 0 12px; font-size: 14px; line-height: 1.7;
  white-space: pre-wrap; overflow-wrap: anywhere; word-break: break-word;
}
.hw-q-label { display: block; font-size: 13px; font-weight: 600; margin-bottom: 6px; }
.hw-answer-input { width: 100%; max-width: 100%; }
.hw-q-hint { margin-top: 6px; }
.wf-kv { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px 24px; }
.wf-kv > div { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.wf-kv b { font-size: 14px; overflow-wrap: anywhere; white-space: normal; }
.hw-receipt-answers, .hw-result-answers { display: flex; flex-direction: column; gap: 10px; }
.hw-receipt-answer, .hw-result-answer {
  padding: 12px; border: 1px solid var(--color-line); border-radius: var(--radius-ctl);
  min-width: 0;
}
.hw-receipt-stem {
  margin: 6px 0 8px; font-size: 13px; line-height: 1.65;
  white-space: pre-wrap; overflow-wrap: anywhere; word-break: break-word;
}
.hw-answer-text {
  margin: 6px 0 0; font-size: 14px; line-height: 1.65;
  white-space: pre-wrap; overflow-wrap: anywhere; word-break: break-word;
}
.hw-withdraw { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.wf-score { display: flex; align-items: center; gap: 24px; flex-wrap: wrap; }
.wf-score-main { display: flex; align-items: baseline; gap: 4px; }
.wf-score-main b { font-size: 40px; line-height: 1; color: var(--color-primary); }
.wf-score-main small { color: var(--color-faint); font-size: 14px; }
.wf-score-meta { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.wf-wrong { display: flex; flex-direction: column; gap: 8px; margin-top: 8px; }
.wf-wrong-row {
  display: flex; flex-direction: column; align-items: stretch; gap: 4px;
  padding: 10px 12px; border: 1px solid var(--color-line); border-radius: var(--radius-ctl);
}
.wf-wrong-row b { font-size: 13px; }
.wf-wrong-row p { margin: 0; overflow-wrap: anywhere; }
.hw-wrong-head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.hw-wrong-q { font-size: 13px; line-height: 1.65; white-space: pre-wrap; }
@media (max-width: 768px) {
  .wf-steps, .wf-kv { grid-template-columns: minmax(0, 1fr); }
  .wf-kv > div { flex-direction: row; align-items: baseline; gap: 8px; flex-wrap: wrap; }
  .wf-kv > div > .hint { min-width: 56px; }
  .wf-score { gap: 12px; }
  .wf-score-main b { font-size: 32px; }
}
</style>
