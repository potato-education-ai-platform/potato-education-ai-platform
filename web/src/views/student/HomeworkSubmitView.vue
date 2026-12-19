<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAsync } from '@/composables/useAsync'
import { useUi } from '@/stores/ui'
import PageHeader from '@/components/common/PageHeader.vue'
import AlertBar from '@/components/common/AlertBar.vue'
import Icon from '@/components/common/Icon.vue'

// 作业提交流程的落点屏（规格书 Q-13）
// 落点规则：待完成 → 第 1 步；已提交 → 回执；已批改 → 批改结果。练习中心不再承载提交。
const route = useRoute()
const router = useRouter()
const ui = useUi()
const { data, loading, error, reload } = useAsync<any>('/v1/student/homework')

type StepKey = 'upload' | 'scope' | 'receipt' | 'result'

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
const stepIndex = computed(function () {
  const i = steps.findIndex(function (s) { return s.key === step.value })
  return i < 0 ? 0 : i
})

// 地址栏与步骤同源：刷新页面或直接粘贴链接都能回到同一个落点
watch(step, function (v) {
  if (normStep(route.query.step) === v) return
  router.replace({ path: route.path, query: Object.assign({}, route.query, { step: v }) })
})
watch(function () { return route.query.step }, function (v) {
  const n = normStep(v)
  if (n !== step.value) step.value = n
})

// 从列表带过来的作业 id 决定标题；找不到就退回提交流程里的默认作业
const item = computed(function () {
  const d = data.value
  if (!d) return null
  const id = typeof route.query.id === 'string' ? route.query.id : ''
  const pools = [d.todo || [], d.submitted || [], d.graded || []]
  for (let i = 0; i < pools.length; i++) {
    const hit = pools[i].find(function (x: any) { return x.id === id })
    if (hit) return hit
  }
  return (d.todo && d.todo[0]) || null
})
const title = computed(function () {
  if (item.value && item.value.title) return item.value.title
  return flow.value ? flow.value.scope.title : '作业提交'
})

const picked = ref<number[]>([])
const mode = ref('整页提交（推荐）')

watch(flow, function (f) {
  if (!f) return
  picked.value = f.pages.filter(function (p: any) { return p.checked }).map(function (p: any) { return p.no })
  mode.value = f.scope.modes[0]
}, { immediate: true })

function startCamera() { ui.toast('相机拍摄将在接入上传服务后开放') }
function pickFile() { ui.toast('文件选择将在接入上传服务后开放（支持 JPG / PNG / PDF）') }
function retake(p: any) { ui.toast('已重拍「' + p.name + '」') }

function toScope() { step.value = 'scope' }

function submit() {
  if (!picked.value.length) {
    ui.toast('至少勾选 1 页再提交', 'warn')
    return
  }
  step.value = 'receipt'
  ui.toast('作业已提交，回执号 ' + (flow.value ? flow.value.receipt.no : ''))
}

function withdraw() {
  step.value = 'upload'
  ui.toast('已撤回，可重新上传后再次提交')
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

    <template v-else-if="flow">
      <!-- 落点规则：三个入口分别落到哪一步 -->
      <div class="wf-rule">
        <span class="tag tag-info">落点</span>
        <span>本页是作业提交的唯一落点：待完成 → 第 1 步；已提交 → 回执；已批改 → 批改结果。练习中心不再承载提交。</span>
      </div>

      <ol v-if="step !== 'result'" class="wf-steps">
        <li
          v-for="(s, i) in steps"
          :key="s.key"
          class="wf-step"
          :class="{ 'is-active': step === s.key, 'is-done': stepIndex > i }"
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
      <section v-if="step === 'result'" class="stack">
        <div class="card">
          <div class="card-head">
            <h3>批改结果</h3>
            <span class="tag tag-ok" style="margin-left: auto">已批改</span>
          </div>
          <div class="card-body">
            <div class="wf-score">
              <div class="wf-score-main">
                <b class="num">{{ flow.result.score }}</b>
                <small class="num">/ {{ flow.result.full }}</small>
              </div>
              <div class="wf-score-meta">
                <span class="tag tag-ok">{{ flow.result.rank }}</span>
                <div class="hint num">批改于 {{ flow.result.gradedAt }}</div>
              </div>
            </div>
            <div class="section-label" style="margin-top: 16px">需要订正的题</div>
            <div class="wf-wrong">
              <div v-for="w in flow.result.wrong" :key="w.no" class="wf-wrong-row">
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
      <section v-else-if="step === 'upload'" class="stack">
        <div class="card">
          <div class="card-head">
            <h3>第 1 步 · 拍照 / 上传</h3>
            <span class="tag" style="margin-left: auto">最多 {{ flow.scope.maxPages }} 页</span>
          </div>
          <div class="card-body">
            <div class="wf-drop">
              <Icon name="camera" :size="28" style="color: var(--color-primary)" />
              <b>拍下整页作业</b>
              <p class="hint">整页拍全、避免反光；已拍 {{ flow.pages.length }} 页，识别后可在下一步勾选范围。</p>
              <div class="wf-drop-ops">
                <button class="btn btn-primary btn-sm" type="button" @click="startCamera">
                  <Icon name="camera" :size="16" />拍照
                </button>
                <button class="btn btn-sm" type="button" @click="pickFile">
                  <Icon name="upload" :size="16" />上传文件
                </button>
              </div>
            </div>

            <div class="wf-pages">
              <article v-for="p in flow.pages" :key="p.no" class="wf-page">
                <div class="art wf-page-art"><span class="art-label">第 {{ p.no }} 页</span></div>
                <div class="wf-page-meta">
                  <b>{{ p.name }}</b>
                  <span class="tag" :class="'tag-' + p.tone">{{ p.quality }}</span>
                </div>
                <button class="btn btn-sm" type="button" @click="retake(p)">
                  {{ p.tone === 'bad' ? '重拍' : '换一张' }}
                </button>
              </article>
            </div>
          </div>
        </div>
        <div class="row row-end" style="gap: 8px">
          <button class="btn" type="button" @click="backToList">取消</button>
          <button class="btn btn-primary" type="button" @click="toScope">
            下一步：确认范围<Icon name="chev-r" :size="16" />
          </button>
        </div>
      </section>

      <!-- 第 2 步：确认范围 -->
      <section v-else-if="step === 'scope'" class="stack">
        <div class="card">
          <div class="card-head">
            <h3>第 2 步 · 确认范围</h3>
            <span class="tag tag-warn" style="margin-left: auto">截止 {{ flow.scope.deadline }}</span>
          </div>
          <div class="card-body">
            <div class="wf-scope">
              <div>
                <div class="section-label">作业</div>
                <b>{{ flow.scope.subject }} · {{ flow.scope.title }}</b>
                <div class="hint">只上传勾选的页，未勾选的页不计入本次提交。</div>
              </div>
              <div class="field" style="min-width: 180px">
                <label for="wf-mode">提交方式</label>
                <select id="wf-mode" v-model="mode" class="select">
                  <option v-for="m in flow.scope.modes" :key="m" :value="m">{{ m }}</option>
                </select>
              </div>
            </div>

            <div class="wf-pick">
              <label v-for="p in flow.pages" :key="p.no" class="wf-pick-row">
                <input v-model="picked" type="checkbox" :value="p.no" />
                <span class="grow">
                  <b>{{ p.name }}</b>
                  <small class="hint">{{ p.quality }}</small>
                </span>
                <span class="tag" :class="'tag-' + p.tone">{{ p.tone === 'bad' ? '建议重拍' : '可提交' }}</span>
              </label>
            </div>
            <p class="hint wf-note">共勾选 {{ picked.length }} 页 · 提交后可在回执页撤回重交。</p>
          </div>
        </div>
        <div class="row row-between" style="gap: 8px">
          <button class="btn" type="button" @click="step = 'upload'">
            <Icon name="chev-l" :size="16" />上一步
          </button>
          <button class="btn btn-primary" type="button" @click="submit">
            确认提交（{{ picked.length }} 页）<Icon name="check-circle" :size="16" />
          </button>
        </div>
      </section>

      <!-- 落点二：已提交，看回执 -->
      <section v-else class="stack">
        <AlertBar tone="ok" title="作业已提交，等待老师批改">
          {{ flow.receipt.teacherNote }}
        </AlertBar>
        <div class="card">
          <div class="card-head">
            <h3>提交回执</h3>
            <span class="tag tag-ok" style="margin-left: auto">已提交</span>
          </div>
          <div class="card-body">
            <div class="wf-kv">
              <div><span class="hint">回执号</span><b class="num">{{ flow.receipt.no }}</b></div>
              <div><span class="hint">提交时间</span><b class="num">{{ flow.receipt.at }}</b></div>
              <div><span class="hint">提交页数</span><b class="num">2 / {{ flow.pages.length }} 页</b></div>
              <div><span class="hint">提交方式</span><b>{{ mode }}</b></div>
              <div><span class="hint">预计批改</span><b>{{ flow.receipt.expect }}</b></div>
            </div>
          </div>
        </div>
        <div class="row row-end" style="gap: 8px">
          <button class="btn" type="button" @click="withdraw">撤回重交</button>
          <button class="btn" type="button" @click="backToList">返回作业列表</button>
          <button class="btn btn-primary" type="button" @click="step = 'result'">查看批改结果<Icon name="chev-r" :size="16" /></button>
        </div>
      </section>
    </template>
  </div>
</template>

<style scoped>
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
.wf-drop-ops { display: flex; gap: 8px; margin-top: 8px; }
.wf-pages {
  display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; margin-top: 16px;
}
.wf-page {
  display: flex; flex-direction: column; gap: 8px;
  padding: 10px; border: 1px solid var(--color-line); border-radius: var(--radius-card);
}
.wf-page-art { aspect-ratio: 4 / 3; background: var(--color-surface-3); border-radius: var(--radius-ctl); }
.wf-page-meta { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.wf-page-meta b { font-size: 12px; }
.wf-page-meta .tag { align-self: flex-start; }
.wf-scope { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; flex-wrap: wrap; }
.wf-scope b { font-size: 14px; }
.wf-pick { display: flex; flex-direction: column; gap: 8px; margin-top: 16px; }
.wf-pick-row {
  display: flex; align-items: center; gap: 10px;
  padding: 10px 12px; border: 1px solid var(--color-line); border-radius: var(--radius-ctl);
  cursor: pointer;
}
.wf-pick-row:hover { background: var(--color-surface-2); }
.wf-pick-row b { font-size: 13px; }
.wf-pick-row .grow { display: flex; flex-direction: column; }
.wf-note { margin-top: 10px; }
.wf-kv { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px 24px; }
.wf-kv > div { display: flex; flex-direction: column; gap: 2px; }
.wf-kv b { font-size: 14px; }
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
  .wf-steps, .wf-pages, .wf-kv { grid-template-columns: minmax(0, 1fr); }
}
</style>
