<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAsync } from '@/composables/useAsync'
import { useUi } from '@/stores/ui'
import { apiPost, newIdempotencyKey, ApiException } from '@/api/client'
import { validateUpload, UPLOAD_ACCEPT, UPLOAD_HINT } from '@/utils/upload'
import PageHeader from '@/components/common/PageHeader.vue'
import AlertBar from '@/components/common/AlertBar.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import Icon from '@/components/common/Icon.vue'

// 作业提交流程的落点屏（规格书 Q-13）
// 落点规则：待完成 → 第 1 步；已提交 → 回执；已批改 → 批改结果。练习中心不再承载提交。
const route = useRoute()
const router = useRouter()
const ui = useUi()
const { data, loading, error, reload } = useAsync<any>('/v1/bff/student/homework')

type StepKey = 'upload' | 'scope' | 'receipt' | 'result'
interface UploadedFile { id: string; name: string; size: number; type: string; kind: 'image' | 'pdf' }

const flow = computed(function () { return (data.value && data.value.submitFlow) || null })

const steps = [
  { key: 'upload', label: '拍照 / 上传', desc: '拍整页或上传 PDF' },
  { key: 'scope', label: '确认范围', desc: '勾选本次提交的页' },
  { key: 'receipt', label: '提交回执', desc: '老师批改后出结果' }
]

function normStep(v: unknown): StepKey {
  const s = typeof v === 'string' ? v : 'upload'
  if (s === 'scope' || s === 'receipt' || s === 'result') return s
  return 'upload'
}

const step = ref<StepKey>(normStep(route.query.step))

// 地址栏与步骤同源：刷新页面或直接粘贴链接都能回到同一个落点
watch(step, function (v) {
  if (normStep(route.query.step) === v) return
  router.replace({ path: route.path, query: Object.assign({}, route.query, { step: v }) })
})
watch(function () { return route.query.step }, function (v) {
  const n = normStep(v)
  if (n !== step.value) step.value = n
})

// 列表带过来的作业 id 决定当前作业；显式 id 找不到时显示空态，不回退到其他作业
const item = computed<any>(function () {
  const d = data.value
  if (!d) return null
  const wantId = typeof route.query.id === 'string' ? route.query.id.trim() : ''
  const pools = [d.todo || [], d.submitted || [], d.graded || []]
  if (wantId) {
    for (let i = 0; i < pools.length; i++) {
      const hit = pools[i].find(function (x: any) { return x.id === wantId })
      if (hit) return hit
    }
    return null
  }
  return (d.todo && d.todo[0]) || null
})
const unknownId = computed<boolean>(function () {
  return !!data.value && typeof route.query.id === 'string' && route.query.id.trim() !== '' && !item.value
})
const receipt = computed<any>(function () {
  const d = data.value
  if (!d || !item.value || !d.receipts) return null
  return d.receipts[item.value.id] || null
})
const gradedItem = computed<any>(function () {
  const d = data.value
  if (!d) return null
  const id = item.value ? item.value.id : ''
  const hit = (d.graded || []).find(function (g: any) { return g.id === id })
  if (hit) return hit
  // 直接访问 ?step=result（未带 id）时展示第一条已批改记录的结果
  if (!id && step.value === 'result') return (d.graded || [])[0] || null
  return null
})
const resultData = computed<any>(function () {
  const d = data.value
  if (!d || !gradedItem.value) return null
  return (d.results && d.results[gradedItem.value.id]) || d.submitFlow.result || null
})
const viewStep = computed<StepKey>(function () {
  if (resultData.value) return 'result'
  if (receipt.value) return 'receipt'
  if (step.value === 'scope' && files.value.length > 0) return 'scope'
  return 'upload'
})
const stepIndex = computed(function () {
  const i = steps.findIndex(function (s) { return s.key === viewStep.value })
  return i < 0 ? 0 : i
})
const title = computed(function () {
  if (item.value && item.value.title) return item.value.title
  return '作业提交'
})
const subjectLabel = computed(function () {
  if (item.value && item.value.subject) return item.value.subject
  return ''
})
const deadlineText = computed(function () {
  return (item.value && item.value.deadline) || ''
})

/* ---------- 第 1 步：真实文件选择（图片 / PDF），validateUpload 统一校验 ---------- */
const files = ref<UploadedFile[]>([])
const pickedIds = ref<string[]>([])
const fileErrors = ref<string[]>([])
const fileInput = ref<HTMLInputElement | null>(null)
const cameraInput = ref<HTMLInputElement | null>(null)
let fileSeq = 0
const maxFiles = computed<number>(function () {
  const limit = flow.value && flow.value.scope && Number(flow.value.scope.maxPages) ? Number(flow.value.scope.maxPages) : 6
  const expected = item.value && Array.isArray(item.value.pages) ? item.value.pages.length : 0
  return expected > 0 ? Math.min(limit, expected) : limit
})
const mode = ref('整页提交（推荐）')
const submitting = ref(false)
const withdrawing = ref(false)
const submitError = ref('')

watch([function () { return item.value && item.value.id }, flow], function () {
  files.value = []
  pickedIds.value = []
  fileErrors.value = []
  submitError.value = ''
  const modes = flow.value && flow.value.scope && flow.value.scope.modes
  mode.value = modes && modes.length ? modes[0] : '整页提交（推荐）'
}, { immediate: true })

function sizeText(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB'
  if (bytes >= 1024 * 1024) return (Math.round((bytes / (1024 * 1024)) * 10) / 10) + ' MB'
  return Math.max(1, Math.round(bytes / 1024)) + ' KB'
}
function triggerFile() {
  if (files.value.length >= maxFiles.value) {
    fileErrors.value = ['最多上传 ' + maxFiles.value + ' 页，可先移除已选文件再添加。']
    return
  }
  if (fileInput.value) fileInput.value.click()
}
function triggerCamera() {
  if (files.value.length >= maxFiles.value) {
    fileErrors.value = ['最多上传 ' + maxFiles.value + ' 页，可先移除已选文件再添加。']
    return
  }
  if (cameraInput.value) cameraInput.value.click()
}
function onFilesPicked(e: Event) {
  const input = e.target as HTMLInputElement
  const list = input.files ? Array.from(input.files) : []
  try { input.value = '' } catch (err) { /* 允许再次选择同一文件 */ }
  if (!list.length) return
  const errs: string[] = []
  list.forEach(function (f) {
    if (files.value.length >= maxFiles.value) {
      errs.push('最多上传 ' + maxFiles.value + ' 页，「' + f.name + '」未添加。')
      return
    }
    const msg = validateUpload(f, 'homework')
    if (msg) { errs.push(f.name + '：' + msg); return }
    if (files.value.some(function (x) { return x.name === f.name && x.size === f.size })) return
    const isPdf = f.type === 'application/pdf' || /\.pdf$/i.test(f.name)
    const id = 'f' + (++fileSeq)
    files.value.push({ id: id, name: f.name, size: f.size, type: f.type || '', kind: isPdf ? 'pdf' : 'image' })
    pickedIds.value.push(id)
  })
  fileErrors.value = errs
}
function removeFile(id: string) {
  files.value = files.value.filter(function (f) { return f.id !== id })
  pickedIds.value = pickedIds.value.filter(function (x) { return x !== id })
  fileErrors.value = []
}
function filePageNo(id: string): number {
  return files.value.findIndex(function (f) { return f.id === id }) + 1
}
function fileTypeLabel(f: UploadedFile): string {
  return f.kind === 'pdf' ? 'PDF' : '图片'
}
function toScope() {
  if (!files.value.length) {
    fileErrors.value = ['请先上传至少 1 页作业文件（图片或 PDF）。']
    return
  }
  step.value = 'scope'
}

/* ---------- 第 2 步：确认并提交（幂等键 + submitting 防连点） ---------- */
async function submit() {
  if (submitting.value) return
  if (!item.value) return
  if (!pickedIds.value.length) {
    ui.toast('至少勾选 1 页再提交', 'warn')
    return
  }
  // 同步置 submitting，按钮立即禁用并显示「提交中…」
  submitting.value = true
  submitError.value = ''
  const key = newIdempotencyKey('student-homework-submit')
  const picked = files.value
    .map(function (f, i) { return { f: f, no: i + 1 } })
    .filter(function (x) { return pickedIds.value.indexOf(x.f.id) >= 0 })
  const payload = {
    homeworkId: item.value.id,
    mode: mode.value,
    pages: picked.map(function (x) { return x.no }),
    files: picked.map(function (x) { return { name: x.f.name, size: x.f.size, type: x.f.type } })
  }
  try {
    await apiPost<any>('/v1/bff/student/homework/submit', payload, key)
    await reload()
    step.value = 'receipt'
    files.value = []
    pickedIds.value = []
    ui.toast('作业已提交，可在回执页查看')
  } catch (e) {
    submitError.value = (e as ApiException).userMessage || '作业没能提交，请稍后重试。'
  } finally {
    submitting.value = false
  }
}

/* ---------- 回执：撤回（二次确认，幂等键） ---------- */
async function withdraw() {
  if (withdrawing.value || !item.value) return
  const ok = await ui.confirm('确定撤回这份作业的提交？撤回后可重新上传提交。', '撤回提交')
  if (!ok) return
  if (withdrawing.value) return
  withdrawing.value = true
  submitError.value = ''
  const key = newIdempotencyKey('student-homework-withdraw')
  try {
    await apiPost<any>('/v1/bff/student/homework/withdraw', { homeworkId: item.value.id }, key)
    await reload()
    step.value = 'upload'
    files.value = []
    pickedIds.value = []
    ui.toast('已撤回，可重新上传后再次提交')
  } catch (e) {
    submitError.value = (e as ApiException).userMessage || '撤回没能完成，请稍后重试。'
  } finally {
    withdrawing.value = false
  }
}

function backToList() { router.push('/student/homework') }
function goPractice() { router.push('/student/practice') }

defineOptions({ name: 'student-homework-submit-HomeworkSubmitView' })
</script>

<template>
  <div>
    <PageHeader :title="'提交作业'" :subtitle="title + ' · 拍照 / 上传 → 确认范围 → 提交，3 步完成'" hero hero-theme="campus">
      <template #actions>
        <button class="btn" type="button" @click="backToList">
          <Icon name="chev-l" :size="16" />返回作业列表
        </button>
      </template>
    </PageHeader>

    <div v-if="loading">
      <div class="card"><div class="card-body"><div class="skeleton" style="height: 260px" /></div></div>
    </div>

    <AlertBar v-else-if="error" tone="bad" title="提交流程没能加载出来">
      {{ error }}
      <template #ops><button class="btn btn-sm" type="button" @click="reload">重新加载</button></template>
    </AlertBar>

    <div v-else-if="data && data.unavailable" class="card">
      <EmptyState title="作业服务尚未接入" :desc="data.message || '当前不能选择作业或提交文件，不会生成假回执。'" />
    </div>

    <div v-else-if="data && !item" class="card">
      <EmptyState
        :title="unknownId ? '没有找到这份作业' : '当前没有待完成的作业'"
        :desc="unknownId ? '作业可能已被撤回或链接里的编号不正确，请返回作业列表重新选择。' : '作业都提交或批改完成啦，可以去作业列表查看回执，或去练习中心巩固一下。'"
      >
        <template #action>
          <button class="btn btn-primary" type="button" @click="backToList">返回作业列表</button>
        </template>
      </EmptyState>
    </div>

    <template v-else-if="flow && item">
      <!-- 落点规则：三个入口分别落到哪一步 -->
      <div class="wf-rule">
        <span class="tag tag-info">落点</span>
        <span>本页是作业提交的唯一落点：待完成 → 上传与确认范围；已提交 → 回执；已批改 → 批改结果。练习中心不再承载提交。</span>
      </div>

      <AlertBar v-if="data.submissionUnavailable" tone="warn" title="文件上传与网页提交尚未接入">
        当前仅能查看真实作业信息、已有回执与批改结果；拍摄/上传、提交和撤回按钮不会成功，服务端会明确拒绝，不会生成假回执或改变提交状态。
      </AlertBar>

      <ol v-if="viewStep !== 'result'" class="wf-steps">
        <li
          v-for="(s, i) in steps"
          :key="s.key"
          class="wf-step"
          :class="{ 'is-active': viewStep === s.key, 'is-done': stepIndex > i }"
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

      <!-- 落点三：已批改，直接看结果 -->
      <section v-if="viewStep === 'result' && resultData" class="stack">
        <div class="card">
          <div class="card-head">
            <h3>批改结果 · {{ (gradedItem && gradedItem.title) || title }}</h3>
            <span class="tag tag-ok" style="margin-left: auto">已批改</span>
          </div>
          <div class="card-body">
            <div class="wf-score">
              <div class="wf-score-main">
                <b class="num">{{ resultData.score }}</b>
                <small class="num">/ {{ resultData.full }}</small>
              </div>
              <div class="wf-score-meta">
                <span class="tag tag-ok num">{{ resultData.rank }}</span>
                <div class="hint num">批改于 {{ resultData.gradedAt }}</div>
              </div>
            </div>
            <div class="section-label" style="margin-top: 16px">需要订正的题</div>
            <div class="wf-wrong">
              <div v-for="w in resultData.wrong" :key="w.no" class="wf-wrong-row">
                <b>{{ w.no }}</b>
                <span class="tag tag-warn">{{ w.point }}</span>
                <span class="hint grow">{{ w.advice }}</span>
              </div>
            </div>
          </div>
        </div>
        <div class="row row-end" style="gap: 8px">
          <button class="btn" type="button" @click="backToList">返回作业列表</button>
          <button class="btn btn-primary" type="button" @click="goPractice">去练同类题<Icon name="chev-r" :size="16" /></button>
        </div>
      </section>

      <!-- 第 1 步：拍照 / 上传 -->
      <section v-else-if="viewStep === 'upload'" class="stack">
        <AlertBar v-if="submitError" tone="bad" title="作业没能提交">{{ submitError }}</AlertBar>
        <div class="card">
          <div class="card-head">
            <h3>第 1 步 · 拍照 / 上传</h3>
            <span class="tag" style="margin-left: auto">最多 <span class="num">{{ maxFiles }}</span> 页</span>
          </div>
          <div class="card-body">
            <div class="wf-scope" style="margin-bottom: 16px">
              <div>
                <div class="section-label">当前作业</div>
                <b>{{ subjectLabel }} · {{ title }}</b>
                <div v-if="deadlineText" class="hint num">截止：{{ deadlineText }}</div>
              </div>
            </div>

            <div class="wf-drop">
              <Icon name="camera" :size="28" style="color: var(--color-primary)" />
              <b>拍下整页作业，或上传图片 / PDF</b>
              <p class="hint">{{ UPLOAD_HINT.homework }}；已选 <span class="num">{{ files.length }} / {{ maxFiles }}</span> 页。</p>
              <div class="wf-drop-ops">
                <button class="btn btn-primary btn-sm" type="button" @click="triggerCamera">
                  <Icon name="camera" :size="16" />拍照
                </button>
                <button class="btn btn-sm" type="button" @click="triggerFile">
                  <Icon name="upload" :size="16" />上传文件
                </button>
              </div>
              <input
                ref="fileInput"
                class="visually-hidden"
                type="file"
                tabindex="-1"
                aria-hidden="true"
                multiple
                :accept="UPLOAD_ACCEPT.homework"
                @change="onFilesPicked"
              />
              <input
                ref="cameraInput"
                class="visually-hidden"
                type="file"
                tabindex="-1"
                aria-hidden="true"
                accept="image/*"
                capture="environment"
                @change="onFilesPicked"
              />
            </div>

            <ul v-if="fileErrors.length" class="field-error wf-file-errors" role="alert">
              <li v-for="(m, i) in fileErrors" :key="i">{{ m }}</li>
            </ul>

            <div v-if="files.length" class="wf-files">
              <article v-for="f in files" :key="f.id" class="wf-file">
                <span class="wf-file-ico" aria-hidden="true"><Icon :name="f.kind === 'pdf' ? 'file-text' : 'image'" :size="20" /></span>
                <div class="wf-file-meta">
                  <b>第 <span class="num">{{ filePageNo(f.id) }}</span> 页 · {{ f.name }}</b>
                  <span class="hint num">{{ fileTypeLabel(f) }} · {{ sizeText(f.size) }}</span>
                </div>
                <button class="btn btn-sm" type="button" :aria-label="'移除第 ' + filePageNo(f.id) + ' 页：' + f.name" @click="removeFile(f.id)">移除</button>
              </article>
            </div>
            <p v-else class="hint" style="margin-top: 16px">还没有选择文件。点击「拍照」或「上传文件」添加作业图片或 PDF。</p>
            <p class="hint" style="margin-top: 8px">提交后会记录文件名、页数与提交时间，并保存在本机。</p>
          </div>
        </div>
        <div class="row row-end" style="gap: 8px">
          <button class="btn" type="button" @click="backToList">取消</button>
          <button class="btn btn-primary" type="button" :disabled="files.length === 0" @click="toScope">
            下一步：确认范围<Icon name="chev-r" :size="16" />
          </button>
        </div>
      </section>

      <!-- 第 2 步：确认范围 -->
      <section v-else-if="viewStep === 'scope'" class="stack">
        <AlertBar v-if="submitError" tone="bad" title="作业没能提交">{{ submitError }}</AlertBar>
        <div class="card">
          <div class="card-head">
            <h3>第 2 步 · 确认范围</h3>
            <span v-if="deadlineText" class="tag tag-warn num" style="margin-left: auto">截止 {{ deadlineText }}</span>
          </div>
          <div class="card-body">
            <div class="wf-scope">
              <div>
                <div class="section-label">作业</div>
                <b>{{ subjectLabel }} · {{ title }}</b>
                <div class="hint">只上传勾选的页，未勾选的页不计入本次提交。</div>
              </div>
              <div class="field" style="min-width: 180px">
                <label for="wf-mode">提交方式</label>
                <select id="wf-mode" v-model="mode" class="select" :disabled="submitting">
                  <option v-for="m in flow.scope.modes" :key="m" :value="m">{{ m }}</option>
                </select>
              </div>
            </div>

            <div class="wf-pick">
              <label v-for="f in files" :key="f.id" class="wf-pick-row">
                <input v-model="pickedIds" type="checkbox" :value="f.id" :disabled="submitting" />
                <span class="grow">
                  <b>第 <span class="num">{{ filePageNo(f.id) }}</span> 页 · {{ f.name }}</b>
                  <small class="hint num">{{ fileTypeLabel(f) }} · {{ sizeText(f.size) }}</small>
                </span>
                <span class="tag tag-ok">可提交</span>
              </label>
            </div>
            <p class="hint wf-note">共勾选 <span class="num">{{ pickedIds.length }}</span> 页 · 提交后可在回执页撤回重交。</p>
          </div>
        </div>
        <div class="row row-between" style="gap: 8px">
          <button class="btn" type="button" :disabled="submitting" @click="step = 'upload'">
            <Icon name="chev-l" :size="16" />上一步
          </button>
          <button class="btn btn-primary" type="button" :disabled="submitting || pickedIds.length === 0" :aria-busy="submitting" @click="submit">
            {{ submitting ? '提交中…' : '确认提交（' + pickedIds.length + ' 页）' }}<Icon v-if="!submitting" name="check-circle" :size="16" />
          </button>
        </div>
      </section>

      <!-- 落点二：已提交，看回执 -->
      <section v-else-if="viewStep === 'receipt' && receipt" class="stack">
        <AlertBar v-if="submitError" tone="bad" title="撤回没能完成">{{ submitError }}</AlertBar>
        <AlertBar tone="ok" title="作业已提交，等待老师批改">
          {{ receipt.studentNote ? '我的提交说明：' + receipt.studentNote : '教师尚未批改，本页为学校作业记录中的真实提交回执。' }}
        </AlertBar>
        <div class="card">
          <div class="card-head">
            <h3>提交回执</h3>
            <span class="tag tag-ok" style="margin-left: auto">已提交</span>
          </div>
          <div class="card-body">
            <div class="wf-kv">
              <div><span class="hint">作业</span><b>{{ (item && item.title) || title }}</b></div>
              <div><span class="hint">回执号</span><b class="num">{{ receipt.no }}</b></div>
              <div><span class="hint">提交时间</span><b class="num">{{ receipt.at }}</b></div>
        <div><span class="hint">提交内容</span><b class="num">{{ receipt.pages.picked }} / {{ receipt.pages.total }} {{ receipt.pageUnit || '页' }}</b></div>
              <div><span class="hint">提交方式</span><b>{{ receipt.mode }}</b></div>
              <div><span class="hint">预计批改</span><b>{{ receipt.expect }}</b></div>
            </div>
            <template v-if="receipt.files && receipt.files.length">
              <div class="section-label" style="margin-top: 16px">本次提交的文件</div>
              <div class="list">
                <div v-for="(f, i) in receipt.files" :key="i" class="list-item" style="padding: 8px 0">
                  <Icon name="file-text" :size="16" style="color: var(--color-primary)" />
                  <div class="li-main"><div class="li-title" style="font-size: 14px">{{ f.name }}</div></div>
                  <span class="hint num">{{ sizeText(Number(f.size) || 0) }}</span>
                </div>
              </div>
            </template>
            <p class="hint" style="margin-top: 12px">回执读取自学校作业记录，最终以老师批改结果为准。</p>
          </div>
        </div>
        <div class="row row-end" style="gap: 8px">
          <button class="btn" type="button" :disabled="withdrawing || data.submissionUnavailable" :aria-busy="withdrawing" @click="withdraw" :title="data.submissionUnavailable ? '网页撤回尚未接入' : undefined">
            {{ withdrawing ? '撤回中…' : '撤回重交（未接入）' }}
          </button>
          <button class="btn" type="button" @click="backToList">返回作业列表</button>
          <button class="btn btn-primary" type="button" @click="backToList">查看作业列表<Icon name="chev-r" :size="16" /></button>
        </div>
      </section>
    </template>
  </div>
</template>

<style scoped>
.visually-hidden {
  position: absolute !important;
  width: 1px; height: 1px; padding: 0; margin: -1px;
  overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0;
}
.wf-rule {
  display: flex; align-items: flex-start; gap: 8px;
  padding: 10px 12px; margin-bottom: 16px;
  border: 1px solid var(--color-line); border-radius: var(--radius-card);
  background: var(--color-surface-2);
  font-size: 12px; color: var(--color-muted); line-height: 1.6;
}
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
.wf-step.is-active .wf-step-no { background: var(--color-primary); color: #fff; }
.wf-step.is-done .wf-step-no { background: var(--color-success-bg); color: var(--color-success); }
.wf-drop {
  display: flex; flex-direction: column; align-items: center; gap: 6px; text-align: center;
  padding: 24px 16px; border: 1px dashed var(--color-line-2); border-radius: var(--radius-card);
  background: var(--color-surface-2);
}
.wf-drop b { font-size: 14px; }
.wf-drop-ops { display: flex; gap: 8px; margin-top: 8px; flex-wrap: wrap; justify-content: center; }
.wf-file-errors { margin-top: 12px; padding-left: 16px; list-style: disc; }
.wf-files { display: flex; flex-direction: column; gap: 8px; margin-top: 16px; }
.wf-file {
  display: flex; align-items: center; gap: 12px;
  padding: 10px 12px; border: 1px solid var(--color-line); border-radius: var(--radius-card);
}
.wf-file-ico {
  width: 40px; height: 40px; flex-shrink: 0; display: grid; place-items: center;
  border-radius: var(--radius-ctl); background: var(--color-primary-50); color: var(--color-primary-700);
}
.wf-file-meta { display: flex; flex-direction: column; gap: 2px; min-width: 0; flex: 1; }
.wf-file-meta b { font-size: 14px; overflow-wrap: anywhere; }
.wf-scope { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; flex-wrap: wrap; }
.wf-scope b { font-size: 14px; }
.wf-pick { display: flex; flex-direction: column; gap: 8px; margin-top: 16px; }
.wf-pick-row {
  display: flex; align-items: center; gap: 10px;
  padding: 10px 12px; border: 1px solid var(--color-line); border-radius: var(--radius-ctl);
  cursor: pointer;
}
.wf-pick-row:hover { background: var(--color-surface-2); }
.wf-pick-row b { font-size: 13px; overflow-wrap: anywhere; }
.wf-pick-row .grow { display: flex; flex-direction: column; min-width: 0; }
.wf-note { margin-top: 10px; }
.wf-kv { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px 24px; }
.wf-kv > div { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.wf-kv b { font-size: 14px; overflow-wrap: anywhere; }
.wf-score { display: flex; align-items: center; gap: 24px; }
.wf-score-main { display: flex; align-items: baseline; gap: 4px; }
.wf-score-main b { font-size: 40px; line-height: 1; color: var(--color-primary); }
.wf-score-main small { color: var(--color-faint); font-size: 14px; }
.wf-score-meta { display: flex; flex-direction: column; gap: 6px; }
.wf-wrong { display: flex; flex-direction: column; gap: 8px; margin-top: 8px; }
.wf-wrong-row {
  display: flex; align-items: center; gap: 10px; flex-wrap: wrap;
  padding: 10px 12px; border: 1px solid var(--color-line); border-radius: var(--radius-ctl);
}
.wf-wrong-row b { font-size: 13px; }
@media (max-width: 768px) {
  .wf-steps, .wf-kv { grid-template-columns: minmax(0, 1fr); }
  .wf-file { flex-wrap: wrap; }
}
</style>
