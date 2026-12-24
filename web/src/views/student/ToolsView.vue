<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useAsync } from '@/composables/useAsync'
import { usePomodoro } from '@/composables/usePomodoro'
import PageHeader from '@/components/common/PageHeader.vue'
import AlertBar from '@/components/common/AlertBar.vue'
import Modal from '@/components/common/Modal.vue'
import Icon from '@/components/common/Icon.vue'
import DonutChart from '@/components/charts/DonutChart.vue'
import SceneArt from '@/components/art/SceneArt.vue'
import { readLocal, writeLocal, newLocalId } from '@/utils/localStore'

const { data, loading, error, reload } = useAsync<any>('/v1/bff/student/tools')
const pomo = usePomodoro(1500, 3)

type ToolKey = 'calc' | 'mind' | 'words' | 'poem' | 'formula' | 'plan' | ''
const activeTool = ref<ToolKey>('')
const activeTitle = computed(function () {
  const hit = (data.value && data.value.list ? data.value.list : []).find(function (t: any) { return t.key === activeTool.value })
  return hit ? hit.title : '学习工具'
})
function openTool(key: string) { activeTool.value = (key as ToolKey) || 'calc' }
function closeTool() { activeTool.value = '' }

/* ---------- 科学计算器 ---------- */
const calcExpr = ref('')
const calcResult = ref('')
const calcKeys = ['C', '⌫', '(', ')', '÷', '×', '7', '8', '9', '-', '4', '5', '6', '+', '1', '2', '3', '.', '0']
function calcInput(key: string) {
  if (key === 'C') { calcExpr.value = ''; calcResult.value = ''; return }
  if (key === '⌫') { calcExpr.value = calcExpr.value.slice(0, -1); return }
  if (calcExpr.value.length >= 48) return
  calcExpr.value += key
}
function calcEqual() {
  const raw = calcExpr.value.trim()
  if (!raw) { calcResult.value = '请先输入算式'; return }
  const expr = raw.replace(/×/g, '*').replace(/÷/g, '/')
  if (!/^[0-9+\-*/().\s]+$/.test(expr)) { calcResult.value = '算式里有无法识别的字符'; return }
  try {
    // 仅允许数字与 + - * / ( ) 字符（上方白名单已校验），不执行任意脚本。
    const val = Function('"use strict"; return (' + expr + ')')()
    if (typeof val !== 'number' || !isFinite(val)) { calcResult.value = '无法计算该算式'; return }
    calcResult.value = String(Math.round(val * 1e10) / 1e10)
  } catch (e) { calcResult.value = '算式不完整或括号不匹配' }
}
function useCalcResult() { if (calcResult.value && !/无法|不完整|请先|不认识/.test(calcResult.value)) { calcExpr.value = calcResult.value; calcResult.value = '' } }

/* ---------- 思维导图笔记（大纲树） ---------- */
interface MindState { topic: string; nodes: { id: string; text: string }[] }
const MIND_KEY = 'student.tools.mind'
const mind = ref<MindState>(readLocal<MindState>(MIND_KEY, { topic: '', nodes: [] }))
const mindInput = ref('')
watch(mind, function (v) { writeLocal(MIND_KEY, v) }, { deep: true })
function addMindNode() {
  const text = mindInput.value.trim()
  if (!text) return
  mind.value.nodes.push({ id: newLocalId('node'), text })
  mindInput.value = ''
}
function removeMindNode(id: string) { mind.value.nodes = mind.value.nodes.filter(function (n) { return n.id !== id }) }

/* ---------- 英语单词本 ---------- */
interface WordItem { id: string; word: string; meaning: string; mastered: boolean; at: number }
const WORDS_KEY = 'student.tools.words'
const words = ref<WordItem[]>(readLocal<WordItem[]>(WORDS_KEY, []))
const wordInput = ref('')
const meaningInput = ref('')
const wordError = ref('')
function persistWords() { writeLocal(WORDS_KEY, words.value) }
function addWord() {
  const w = wordInput.value.trim(); const m = meaningInput.value.trim()
  if (!w || !m) { wordError.value = '请同时填写单词与释义。'; return }
  if (words.value.some(function (x) { return x.word.toLowerCase() === w.toLowerCase() })) { wordError.value = '这个单词已经在单词本里了。'; return }
  wordError.value = ''
  words.value = [{ id: newLocalId('word'), word: w, meaning: m, mastered: false, at: Date.now() }].concat(words.value).slice(0, 200)
  persistWords(); wordInput.value = ''; meaningInput.value = ''
}
function toggleMastered(id: string) { const hit = words.value.find(function (x) { return x.id === id }); if (hit) { hit.mastered = !hit.mastered; persistWords() } }
function removeWord(id: string) { words.value = words.value.filter(function (x) { return x.id !== id }); persistWords() }
const masteredCount = computed(function () { return words.value.filter(function (x) { return x.mastered }).length })

/* ---------- 古诗词背诵助手 ---------- */
const POEM_KEY = 'student.tools.poems'
const poems = [
  { id: 'p1', title: '观沧海', author: '曹操', lines: ['东临碣石，以观沧海。', '水何澹澹，山岛竦峙。', '树木丛生，百草丰茂。', '秋风萧瑟，洪波涌起。', '日月之行，若出其中；', '星汉灿烂，若出其里。', '幸甚至哉，歌以咏志。'] },
  { id: 'p2', title: '次北固山下', author: '王湾', lines: ['客路青山外，行舟绿水前。', '潮平两岸阔，风正一帆悬。', '海日生残夜，江春入旧年。', '乡书何处达？归雁洛阳边。'] },
  { id: 'p3', title: '天净沙·秋思', author: '马致远', lines: ['枯藤老树昏鸦，', '小桥流水人家，', '古道西风瘦马。', '夕阳西下，', '断肠人在天涯。'] },
  { id: 'p4', title: '论语十二章（节选）', author: '《论语》', lines: ['学而时习之，不亦说乎？', '有朋自远方来，不亦乐乎？', '人不知而不愠，不亦君子乎？'] }
]
const poemIdx = ref(0)
const poemHidden = ref(true)
const poemDone = ref<string[]>(readLocal<string[]>(POEM_KEY, []))
const currentPoem = computed(function () { return poems[poemIdx.value] || poems[0] })
function pickPoem(i: number) { poemIdx.value = i; poemHidden.value = true }
function togglePoemDone(id: string) {
  poemDone.value = poemDone.value.includes(id) ? poemDone.value.filter(function (x) { return x !== id }) : poemDone.value.concat(id)
  writeLocal(POEM_KEY, poemDone.value)
}
function maskLine(line: string) {
  let out = ''
  for (let i = 0; i < line.length; i++) {
    const ch = line.charAt(i)
    out += /[，。；？！、]/.test(ch) ? ch : (i === 0 ? ch : '＿')
  }
  return out
}

/* ---------- 公式速查手册 ---------- */
const formulas = [
  { cat: '数学', name: '一元二次方程求根公式', text: 'x = (-b ± √(b² - 4ac)) / (2a)', note: '方程 ax² + bx + c = 0（a ≠ 0）的解，判别式 Δ = b² - 4ac。' },
  { cat: '数学', name: '平方差公式', text: '(a + b)(a - b) = a² - b²', note: '整式乘法与因式分解的常用公式。' },
  { cat: '数学', name: '完全平方公式', text: '(a ± b)² = a² ± 2ab + b²', note: '注意中间项的正负号。' },
  { cat: '数学', name: '勾股定理', text: 'a² + b² = c²', note: '直角三角形两条直角边为 a、b，斜边为 c。' },
  { cat: '数学', name: '一次函数', text: 'y = kx + b（k ≠ 0）', note: 'k 决定增减性，b 是图像与 y 轴交点的纵坐标。' },
  { cat: '物理', name: '速度公式', text: 'v = s / t', note: '速度等于路程除以时间，单位需统一。' },
  { cat: '物理', name: '密度公式', text: 'ρ = m / V', note: '密度等于质量除以体积。' },
  { cat: '物理', name: '电功率公式', text: 'P = UI = W / t', note: '电功率等于电压与电流的乘积。' },
  { cat: '化学', name: '质量分数', text: '溶质质量分数 = 溶质质量 / 溶液质量 × 100%', note: '溶液质量 = 溶质质量 + 溶剂质量。' },
  { cat: '化学', name: '相对分子质量', text: 'Σ(各原子相对原子质量 × 原子个数)', note: '按化学式中各元素原子个数求和。' }
]
const formulaQuery = ref('')
const filteredFormulas = computed(function () {
  const q = formulaQuery.value.trim().toLowerCase()
  if (!q) return formulas
  return formulas.filter(function (f) { return (f.name + f.cat + f.text + f.note).toLowerCase().indexOf(q) >= 0 })
})

/* ---------- 学习计划清单 ---------- */
interface PlanItem { id: string; text: string; done: boolean; at: number }
const PLAN_KEY = 'student.tools.plan'
const plan = ref<PlanItem[]>(readLocal<PlanItem[]>(PLAN_KEY, []))
const planInput = ref('')
const planError = ref('')
function persistPlan() { writeLocal(PLAN_KEY, plan.value) }
function addPlan() {
  const text = planInput.value.trim()
  if (!text) { planError.value = '请先写下要完成的任务。'; return }
  planError.value = ''
  plan.value = plan.value.concat({ id: newLocalId('plan'), text, done: false, at: Date.now() })
  planInput.value = ''; persistPlan()
}
function togglePlan(id: string) { const hit = plan.value.find(function (p) { return p.id === id }); if (hit) { hit.done = !hit.done; persistPlan() } }
function removePlan(id: string) { plan.value = plan.value.filter(function (p) { return p.id !== id }); persistPlan() }
const planDoneCount = computed(function () { return plan.value.filter(function (p) { return p.done }).length })

defineOptions({ name: 'student-tools-ToolsView' })
</script>

<template>
  <div>
    <PageHeader title="学习工具" subtitle="高效实用的学习小工具，让学习事半功倍" hero hero-theme="campus" />

    <div v-if="loading" class="card"><div class="card-body"><div class="skeleton" style="height: 200px" /></div></div>

    <AlertBar v-else-if="error" tone="bad" title="学习工具没能加载出来">
      {{ error }}
      <template #ops><button class="btn btn-sm" type="button" @click="reload">重新加载</button></template>
    </AlertBar>

    <template v-else-if="data">
      <div class="card card-tint">
        <div class="card-body">
          <div class="row row-start row-wrap" style="gap: 24px">
            <DonutChart :value="pomo.progress()" :label="pomo.text(pomo.left.value)" size="lg" />
            <div class="grow" style="min-width: 230px">
              <h2 style="font-size: calc(20px * var(--font-scale, 1)); font-weight: 600">番茄专注计时器</h2>
              <div class="row row-wrap" style="gap: 8px; margin-top: 16px">
                <button class="btn btn-primary" type="button" :disabled="pomo.running.value" @click="pomo.start()">
                  <Icon name="play" :size="14" />开始专注
                </button>
                <button class="btn" type="button" :disabled="!pomo.running.value" @click="pomo.pause()">
                  <Icon name="pause" :size="14" />暂停
                </button>
                <button class="btn" type="button" @click="pomo.reset()">
                  <Icon name="rotate" :size="14" />重置
                </button>
              </div>
              <div class="hint" style="margin-top: 16px">今日专注</div>
              <div style="font-size: calc(14px * var(--font-scale, 1)); margin-top: 4px">已完成 <span class="num">{{ pomo.done.value }}</span> 个番茄钟</div>
            </div>
            <SceneArt scene="desk" :size="200" />
          </div>
        </div>
      </div>

      <section class="grid grid-3" style="margin-top: 16px">
        <div v-for="t in data.list" :key="t.key" class="card">
          <div class="card-body">
            <div class="row row-start" style="gap: 16px">
              <span class="tile-ico" style="width: 48px; height: 48px; flex-shrink: 0">
                <Icon :name="t.icon" :size="22" />
              </span>
              <div class="grow">
                <div style="font-weight: 600">{{ t.title }}</div>
                <p class="hint" style="margin-top: 4px">{{ t.desc }}</p>
              </div>
            </div>
            <div class="row row-end" style="margin-top: 16px">
              <button class="btn btn-sm" type="button" @click="openTool(t.key)">打开工具<Icon name="arrow-r" :size="14" /></button>
            </div>
          </div>
        </div>
      </section>
    </template>

    <Modal :open="!!activeTool" :title="activeTitle" size="md" @close="closeTool">
      <!-- 科学计算器 -->
      <div v-if="activeTool === 'calc'" class="tool-panel">
        <div id="tool-calc-display" class="calc-display" aria-live="polite">
          <div class="calc-expr">{{ calcExpr || '0' }}</div>
          <div class="calc-result num">{{ calcResult ? '= ' + calcResult : ' ' }}</div>
        </div>
        <div class="calc-grid" role="group" aria-label="计算器按键">
          <button v-for="k in calcKeys" :key="k" class="calc-key" :class="{ 'is-op': ['C','⌫','(',')','÷','×','-','+'].includes(k) }" type="button" @click="calcInput(k)">{{ k }}</button>
          <button class="calc-key is-op" type="button" @click="useCalcResult">结果</button>
          <button class="calc-key is-eq" type="button" @click="calcEqual">=</button>
        </div>
        <p class="hint" style="margin: 0">支持加、减、乘、除与括号运算，结果可继续参与下一次计算。</p>
      </div>

      <!-- 思维导图笔记 -->
      <div v-else-if="activeTool === 'mind'" class="tool-panel">
        <div class="field">
          <label for="tool-mind-topic">中心主题</label>
          <input id="tool-mind-topic" v-model="mind.topic" class="input" maxlength="40" placeholder="例如：一次函数的图像与性质" />
        </div>
        <div class="row row-wrap" style="gap: 8px">
          <input id="tool-mind-node" v-model="mindInput" class="input grow" maxlength="60" placeholder="添加一个分支要点" aria-label="分支要点" @keydown.enter.prevent="addMindNode" />
          <button class="btn btn-primary" type="button" @click="addMindNode">添加分支</button>
        </div>
        <div v-if="mind.nodes.length" class="mind-tree">
          <div class="mind-root">{{ mind.topic || '未命名主题' }}</div>
          <ul class="mind-branches">
            <li v-for="n in mind.nodes" :key="n.id" class="mind-branch">
              <span class="grow">{{ n.text }}</span>
              <button class="btn-ico" type="button" :aria-label="'删除分支：' + n.text" @click="removeMindNode(n.id)"><Icon name="x" :size="14" /></button>
            </li>
          </ul>
        </div>
        <p v-else class="hint" style="margin: 0">先写下中心主题，再逐条添加分支要点；内容保存在本机。</p>
      </div>

      <!-- 英语单词本 -->
      <div v-else-if="activeTool === 'words'" class="tool-panel">
        <div class="row row-wrap row-start" style="gap: 8px">
          <input id="tool-word-input" v-model="wordInput" class="input grow" maxlength="40" placeholder="单词，如 focus" aria-label="英语单词" />
          <input id="tool-meaning-input" v-model="meaningInput" class="input grow" maxlength="60" placeholder="释义，如 专注" aria-label="单词释义" />
          <button class="btn btn-primary" type="button" @click="addWord">加入单词本</button>
        </div>
        <p v-if="wordError" class="field-error" role="alert">{{ wordError }}</p>
        <div class="row row-between"><span class="hint">共 {{ words.length }} 个单词 · 已掌握 {{ masteredCount }} 个</span></div>
        <div v-if="words.length" class="list">
          <div v-for="w in words" :key="w.id" class="list-item">
            <span class="li-main"><span class="li-title">{{ w.word }} <span class="tag" :class="w.mastered ? 'tag-ok' : 'tag-outline'">{{ w.mastered ? '已掌握' : '学习中' }}</span></span><span class="li-sub">{{ w.meaning }}</span></span>
            <button class="btn btn-sm" type="button" @click="toggleMastered(w.id)">{{ w.mastered ? '标为学习中' : '标记已掌握' }}</button>
            <button class="btn-ico" type="button" :aria-label="'删除单词：' + w.word" @click="removeWord(w.id)"><Icon name="trash" :size="14" /></button>
          </div>
        </div>
        <p v-else class="hint" style="margin: 0">单词本还是空的，添加第一个单词开始记忆吧。</p>
      </div>

      <!-- 古诗词背诵助手 -->
      <div v-else-if="activeTool === 'poem'" class="tool-panel">
        <div class="row row-wrap" style="gap: 8px">
          <button v-for="(p, i) in poems" :key="p.id" class="chip" :class="{ 'is-active': i === poemIdx }" type="button" @click="pickPoem(i)">{{ p.title }}</button>
        </div>
        <div class="poem-card">
          <div class="row row-between row-wrap" style="gap: 8px">
            <b>{{ currentPoem.title }}</b><span class="hint">{{ currentPoem.author }}</span>
          </div>
          <p class="poem-line" v-for="(line, i) in currentPoem.lines" :key="i">{{ poemHidden ? maskLine(line) : line }}</p>
        </div>
        <div class="row row-wrap" style="gap: 8px">
          <button class="btn" type="button" @click="poemHidden = !poemHidden">{{ poemHidden ? '显示原文' : '再遮住背一次' }}</button>
          <button class="btn" :class="poemDone.includes(currentPoem.id) ? 'btn-primary' : ''" type="button" @click="togglePoemDone(currentPoem.id)">{{ poemDone.includes(currentPoem.id) ? '已背诵' : '标记为已背诵' }}</button>
          <span class="hint">已背诵 {{ poemDone.length }} / {{ poems.length }} 首</span>
        </div>
      </div>

      <!-- 公式速查手册 -->
      <div v-else-if="activeTool === 'formula'" class="tool-panel">
        <input v-model="formulaQuery" class="input" type="search" placeholder="搜索公式名称或内容，如 勾股、密度" aria-label="搜索公式" />
        <div v-if="filteredFormulas.length" class="formula-list">
          <div v-for="f in filteredFormulas" :key="f.name" class="formula-item">
            <div class="row row-between row-wrap" style="gap: 8px"><b>{{ f.name }}</b><span class="tag tag-outline">{{ f.cat }}</span></div>
            <div class="formula-text num">{{ f.text }}</div>
            <p class="hint" style="margin: 4px 0 0">{{ f.note }}</p>
          </div>
        </div>
        <p v-else class="hint" style="margin: 0">没有找到匹配的公式，换个关键词试试。</p>
      </div>

      <!-- 学习计划清单 -->
      <div v-else-if="activeTool === 'plan'" class="tool-panel">
        <div class="row row-wrap" style="gap: 8px">
          <input id="tool-plan-input" v-model="planInput" class="input grow" maxlength="80" placeholder="添加今日学习任务" aria-label="学习任务" @keydown.enter.prevent="addPlan" />
          <button class="btn btn-primary" type="button" @click="addPlan">添加任务</button>
        </div>
        <p v-if="planError" class="field-error" role="alert">{{ planError }}</p>
        <div class="row row-between"><span class="hint">已完成 {{ planDoneCount }} / {{ plan.length }} 项</span></div>
        <div v-if="plan.length" class="list">
          <label v-for="p in plan" :key="p.id" class="list-item plan-row">
            <input type="checkbox" :checked="p.done" :aria-label="'标记任务：' + p.text" @change="togglePlan(p.id)" />
            <span class="li-main grow"><span class="li-title" :style="p.done ? 'text-decoration: line-through; opacity: .62' : ''">{{ p.text }}</span></span>
            <button class="btn-ico" type="button" :aria-label="'删除任务：' + p.text" @click.prevent="removePlan(p.id)"><Icon name="trash" :size="14" /></button>
          </label>
        </div>
        <p v-else class="hint" style="margin: 0">还没有学习任务，写下今天想完成的第一件事吧。</p>
      </div>
      <template #foot><button class="btn btn-primary" type="button" @click="closeTool">完成</button></template>
    </Modal>
  </div>
</template>

<style scoped>
.tool-panel { display: flex; flex-direction: column; gap: 16px; }
.calc-display { padding: 16px; border-radius: 16px; border: 1px solid var(--color-line); background: var(--color-canvas); text-align: right; min-height: 84px; }
.calc-expr { font-size: 20px; line-height: 1.4; font-weight: 600; color: var(--color-ink); overflow-wrap: anywhere; }
.calc-result { margin-top: 8px; font-size: 24px; line-height: 1.2; font-weight: 700; color: var(--color-primary-700); min-height: 24px; overflow-wrap: anywhere; }
.calc-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; }
.calc-key { min-height: 48px; border-radius: 12px; border: 1px solid var(--color-line); background: var(--color-surface); color: var(--color-ink); font: inherit; font-size: 14px; font-weight: 600; cursor: pointer; }
.calc-key:hover { border-color: var(--color-primary-200, var(--color-primary)); background: color-mix(in srgb, var(--color-primary) 6%, var(--color-surface)); }
.calc-key.is-op { background: var(--color-primary-50); color: var(--color-primary-700); }
.calc-key.is-eq { background: var(--color-primary); color: #fff; border-color: transparent; }
.calc-key:focus-visible { outline: 3px solid color-mix(in srgb, var(--color-primary) 50%, transparent); outline-offset: 1px; }
.mind-tree { display: flex; flex-direction: column; gap: 8px; }
.mind-root { display: inline-flex; align-self: center; padding: 8px 16px; border-radius: 999px; background: var(--color-primary); color: #fff; font-weight: 600; }
.mind-branches { margin: 0; padding: 0 0 0 24px; list-style: none; display: flex; flex-direction: column; gap: 8px; border-left: 2px solid var(--color-line); }
.mind-branch { display: flex; align-items: center; gap: 8px; min-height: 40px; padding: 8px 12px; border-radius: 12px; border: 1px solid var(--color-line); background: var(--color-surface); }
.poem-card { padding: 16px; border-radius: 16px; border: 1px solid var(--color-line); background: var(--color-canvas); }
.poem-line { margin: 8px 0 0; font-size: 20px; line-height: 1.7; letter-spacing: .04em; color: var(--color-ink); }
.formula-list { display: flex; flex-direction: column; gap: 8px; max-height: 340px; overflow-y: auto; }
.formula-item { padding: 12px 16px; border-radius: 12px; border: 1px solid var(--color-line); background: var(--color-surface); }
.formula-text { margin-top: 8px; font-size: 20px; font-weight: 600; color: var(--color-primary-700); overflow-wrap: anywhere; }
.plan-row { cursor: pointer; gap: 12px; }
.plan-row input[type='checkbox'] { width: 18px; height: 18px; flex: none; accent-color: var(--color-primary); }
@media (max-width: 768px) {
  .calc-key { min-height: 48px; }
  .poem-line { font-size: 20px; }
}
</style>
