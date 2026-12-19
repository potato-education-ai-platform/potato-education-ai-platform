<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useAsync } from '@/composables/useAsync'
import { useUi } from '@/stores/ui'
import { apiPost } from '@/api/client'
import PageHeader from '@/components/common/PageHeader.vue'
import StatCard from '@/components/common/StatCard.vue'
import Chips from '@/components/common/Chips.vue'
import Modal from '@/components/common/Modal.vue'
import AlertBar from '@/components/common/AlertBar.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import FilterEmpty from '@/components/common/FilterEmpty.vue'
import Icon from '@/components/common/Icon.vue'

const router = useRouter()
const ui = useUi()
const { data, loading, error, reload } = useAsync<any>('/v1/teacher/homework')

// 本地可写副本：布置新作业后直接插到列表最前
const items = ref<any[]>([])
const last = ref<any>(null)
watch(data, function (v) {
  if (!v) return
  last.value = v
  items.value = v.items.map(function (it: any) { return Object.assign({}, it) })
})
const view = computed(function () { return data.value || last.value })
const showSkeleton = computed(function () { return loading.value && !view.value })

const isEmpty = computed(function () { return ui.state === 'empty' })
const isDegraded = computed(function () { return ui.state === 'degraded' })

/* ---------- 工具条：chips / 关键词 / 排序（全部 computed） ---------- */
const chip = ref('all')
const keyword = ref('')
const sort = ref('published')
const page = ref(1)
const pageSize = 2

function parseDeadline(s: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/.exec(String(s || ''))
  if (!m) return NaN
  return new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]).getTime()
}
function rate(it: any): number {
  return it.total > 0 ? Math.round((it.submitted / it.total) * 100) : 0
}

const filtered = computed(function () {
  const kw = keyword.value.trim().toLowerCase()
  const list = items.value.filter(function (it: any) {
    if (chip.value !== 'all' && it.category !== chip.value) return false
    if (kw) {
      const hit = String(it.title).toLowerCase().indexOf(kw) >= 0 || String(it.klass).toLowerCase().indexOf(kw) >= 0
      if (!hit) return false
    }
    return true
  })
  const sorted = list.slice()
  if (sort.value === 'deadline') {
    sorted.sort(function (a: any, b: any) { return parseDeadline(a.deadline) - parseDeadline(b.deadline) })
  } else if (sort.value === 'rate') {
    sorted.sort(function (a: any, b: any) { return rate(b) - rate(a) })
  } else {
    sorted.sort(function (a: any, b: any) { return String(b.publishedAt).localeCompare(String(a.publishedAt)) })
  }
  return sorted
})

const pageCount = computed(function () {
  return Math.max(1, Math.ceil(filtered.value.length / pageSize))
})
const pageItems = computed(function () {
  const start = (page.value - 1) * pageSize
  return filtered.value.slice(start, start + pageSize)
})
watch([chip, keyword, sort], function () { page.value = 1 })
watch(pageCount, function (v) { if (page.value > v) page.value = v })

const jump = ref(1)
function applyJump() {
  const n = Math.floor(Number(jump.value) || 1)
  page.value = Math.min(pageCount.value, Math.max(1, n))
  jump.value = page.value
}

/* ---------- 截止倒计时：最近截止且未截止的那一条 ---------- */
const now = ref<number>(Date.now())
let timer: number | undefined
onMounted(function () {
  timer = window.setInterval(function () { now.value = Date.now() }, 1000)
})
onUnmounted(function () {
  if (timer !== undefined) window.clearInterval(timer)
})

function isClosed(it: any): boolean {
  if (it.category === 'closed') return true
  const ts = parseDeadline(it.deadline)
  return !isNaN(ts) && ts <= now.value
}
const nearestId = computed(function () {
  let id = ''
  let best = Infinity
  items.value.forEach(function (it: any) {
    if (isClosed(it)) return
    const ts = parseDeadline(it.deadline)
    if (isNaN(ts)) return
    if (ts < best) { best = ts; id = it.id }
  })
  return id
})
function pad2(n: number): string { return n < 10 ? '0' + n : '' + n }
const countdownText = computed(function () {
  const id = nearestId.value
  if (!id) return ''
  const it = items.value.find(function (x: any) { return x.id === id })
  if (!it) return ''
  const diff = parseDeadline(it.deadline) - now.value
  if (!(diff > 0)) return '已截止'
  const total = Math.floor(diff / 1000)
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  return pad2(h) + ':' + pad2(m) + ':' + pad2(s)
})

/* ---------- 降级：AI 批改状态换成人工模板文案 ---------- */
const MANUAL_STATUS: Record<string, string> = {
  'AI 自动批改已完成': '待人工批改',
  'AI 批改中': '人工批改中'
}
function statusText(it: any): string {
  const t = it.statusTag && it.statusTag.text
  return isDegraded.value ? (MANUAL_STATUS[t] || t) : t
}

/* ---------- 布置新作业 ---------- */
// 示例数据：teacher.ts 未给出班级人数，布置新作业时用于计算提交进度（与 T-02 班级人数一致）
const CLASS_SIZE: Record<string, number> = { '七年级2班': 45, '七年级1班': 44, '七年级3班': 44 }
const TYPE_TONE: Record<string, string> = { '课后作业': 'warn', '单元测试': 'info', '随堂练习': 'ok', '假期作业': 'outline' }

const modalOpen = ref(false)
const editingId = ref('')
const submitting = ref(false)
const form = reactive({ title: '', klass: '七年级2班', type: '课后作业', deadline: '2026-12-15', note: '' })
const errors = ref<Record<string, string>>({})

function today(): string {
  const d = new Date()
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate())
}

function openModal(it?: any) {
  const row = it && it.action === 'edit' ? it : null
  editingId.value = row ? row.id : ''
  const opts = view.value || {}
  form.title = row ? row.title : ''
  form.klass = (row && row.klass) || (opts.classOptions && opts.classOptions[0]) || '七年级2班'
  form.type = (row && row.typeTag && row.typeTag.text) || (opts.typeOptions && opts.typeOptions[0]) || '课后作业'
  form.deadline = row ? String(row.deadline || '').slice(0, 10) : '2026-12-15'
  form.note = ''
  errors.value = {}
  modalOpen.value = true
}

function closeModal() {
  modalOpen.value = false
  editingId.value = ''
}

function clearError(key: string) {
  if (!errors.value[key]) return
  const next: Record<string, string> = {}
  Object.keys(errors.value).forEach(function (k) { if (k !== key) next[k] = errors.value[k] })
  errors.value = next
}

function validate(): boolean {
  const e: Record<string, string> = {}
  if (!form.title.trim()) e.title = '请输入作业名称'
  if (!form.deadline) e.deadline = '请选择截止日期'
  errors.value = e
  return Object.keys(e).length === 0
}

async function submit() {
  if (!validate()) return
  submitting.value = true
  try {
    const title = form.title.trim()
    const klass = form.klass
    const type = form.type
    const deadline = form.deadline
    const editing = editingId.value
    const body = { title: title, klass: klass, type: type, deadline: deadline, note: form.note.trim() }
    if (editing) {
      // 继续编辑草稿：沿用既有发布接口，成功后把该条转为已发布（不新增接口）
      await apiPost('/v1/teacher/homework/create', body, 'homework-edit-' + editing + '-' + Date.now())
      const target = items.value.find(function (x: any) { return x.id === editing })
      if (target) {
        target.title = title
        target.typeTag = { text: type, tone: TYPE_TONE[type] || 'outline' }
        target.klass = klass
        target.deadline = deadline + ' 18:00'
        target.total = CLASS_SIZE[klass] || target.total
        target.submitted = 0
        target.statusTag = { text: '已发布', tone: 'ok' }
        target.category = 'pending'
        target.action = 'grade'
        target.actionLabel = '进入批改'
        target.publishedAt = today()
      }
      chip.value = 'all'
      page.value = 1
      closeModal()
      ui.toast('作业已修改并发布')
    } else {
      await apiPost('/v1/teacher/homework/create', body)
      items.value.unshift({
        id: 'h-' + Date.now(),
        title: title,
        typeTag: { text: type, tone: TYPE_TONE[type] || 'outline' },
        klass: klass,
        deadline: deadline + ' 18:00',
        submitted: 0,
        total: CLASS_SIZE[klass] || 45,
        statusTag: { text: '已发布', tone: 'ok' },
        category: 'pending',
        action: 'grade',
        actionLabel: '进入批改',
        publishedAt: today()
      })
      page.value = 1
      closeModal()
      ui.toast('作业已布置并发布')
    }
  } catch (e: any) {
    ui.toast(e.userMessage || '这次操作没能完成，请稍后再试一次。', 'bad')
  } finally {
    submitting.value = false
  }
}

defineOptions({ name: 'teacher-homework-HomeworkView' })
</script>

<template>
  <div>
    <PageHeader title="作业与测评" subtitle="布置分层作业、AI 智能批改与发布随堂测评" hero>
      <template #actions>
        <span class="tag tag-outline">演示数据</span>
        <button class="btn btn-primary" type="button" @click="openModal()">
          <Icon name="plus" :size="16" />布置新作业
        </button>
      </template>
    </PageHeader>

    <!-- 加载：骨架尺寸与真实内容一致 -->
    <template v-if="showSkeleton">
      <section class="stats">
        <div v-for="i in 4" :key="i" class="stat">
          <span class="stat-ico skeleton" />
          <div class="grow">
            <div class="skeleton" style="height: 12px; width: 56%" />
            <div class="skeleton" style="height: 24px; width: 40%; margin-top: 8px" />
          </div>
        </div>
      </section>
      <section class="row row-between row-wrap" style="margin-top: 16px; gap: 12px">
        <div class="skeleton" style="height: 32px; width: 280px; max-width: 100%" />
        <div class="skeleton" style="height: 40px; width: 320px; max-width: 100%" />
      </section>
      <div class="stack" style="margin-top: 16px">
        <div v-for="i in 2" :key="i" class="card">
          <div class="card-body"><div class="skeleton" style="height: 88px" /></div>
        </div>
      </div>
      <div class="skeleton" style="height: 32px; margin-top: 16px" />
    </template>

    <AlertBar v-else-if="error" tone="bad" title="作业列表没能加载出来">
      {{ error }}
      <template #ops><button class="btn btn-sm" type="button" @click="reload">重新加载</button></template>
    </AlertBar>

    <template v-else-if="view">
      <section class="stats">
        <StatCard v-for="s in view.stats" :key="s.label" :item="s" />
      </section>

      <AlertBar v-if="isDegraded" tone="warn" title="智能讲解暂不可用" style="margin-top: 16px">
        AI 自动批改已停用，状态标已切换为人工批改提示；布置作业、进入批改与查看报告不受影响。
      </AlertBar>

      <!-- 工具条 -->
      <section class="row row-between row-wrap" style="margin-top: 16px; gap: 12px">
        <Chips v-model="chip" :options="view.chips" />
        <div class="row row-wrap" style="gap: 8px">
          <input
            v-model="keyword"
            class="input"
            type="search"
            placeholder="搜索作业…"
            aria-label="搜索作业"
            style="width: 200px; max-width: 100%"
          />
          <select v-model="sort" class="select" style="width: auto" aria-label="排序">
            <option v-for="s in view.sortOptions" :key="s.key" :value="s.key">{{ s.label }}</option>
          </select>
        </div>
      </section>

      <!-- 空态 -->
      <div v-if="isEmpty || !items.length" class="card" style="margin-top: 16px">
        <EmptyState title="还没有布置作业" desc="先布置一份分层作业，发布后学生就能在作业列表里看到并提交。">
          <template #action>
            <button class="btn btn-primary" type="button" @click="openModal()">布置新作业</button>
          </template>
        </EmptyState>
      </div>

      <template v-else>
        <div v-if="pageItems.length" class="stack" style="margin-top: 16px">
          <article v-for="it in pageItems" :key="it.id" class="card">
            <div class="card-body">
              <div class="row row-wrap row-start" style="gap: 16px 24px">
                <div style="min-width: 220px; flex: 1 1 220px">
                  <b>{{ it.title }}</b>
                  <div class="row row-wrap" style="gap: 8px; margin-top: 8px">
                    <span class="tag" :class="'tag-' + it.typeTag.tone">{{ it.typeTag.text }}</span>
                    <span class="hint">{{ it.klass }}</span>
                  </div>
                  <div class="hint num" style="margin-top: 8px">截止：{{ it.deadline }}</div>
                </div>

                <div class="grow" style="max-width: 320px">
                  <div class="row row-between">
                    <span class="hint">提交</span>
                    <span class="hint num">{{ it.submitted }}/{{ it.total }} 已交</span>
                  </div>
                  <div class="prog" style="margin-top: 8px"><i :style="{ '--v': rate(it) }" /></div>
                </div>

                <div class="col" style="align-items: flex-start">
                  <span class="tag" :class="'tag-' + it.statusTag.tone">{{ statusText(it) }}</span>
                  <span v-if="isClosed(it)" class="tag tag-outline">已截止</span>
                  <span v-else-if="it.id === nearestId" class="tag tag-warn num">
                    <Icon name="clock" :size="12" />距截止 {{ countdownText }}
                  </span>
                </div>

                <button
                  v-if="it.action === 'edit'"
                  class="btn btn-sm"
                  type="button"
                  aria-haspopup="dialog"
                  @click="openModal(it)"
                >
                  {{ it.actionLabel }}
                </button>
                <button
                  v-else
                  class="btn btn-sm"
                  :class="{ 'btn-primary': it.action === 'grade' }"
                  type="button"
                  @click="router.push('/teacher/analytics')"
                >
                  {{ it.actionLabel }}<Icon name="chev-r" :size="14" />
                </button>
              </div>
            </div>
          </article>
        </div>
        <div v-else class="card" style="margin-top: 16px">
          <FilterEmpty text="没有符合筛选条件的作业，可以换个关键词或切回「全部」。" />
        </div>

        <nav v-if="filtered.length" class="pager" aria-label="作业分页" style="margin-top: 16px">
          <span class="num">共 {{ filtered.length }} 个作业</span>
          <div class="pager-pages">
            <button class="pg" type="button" :class="{ 'is-disabled': page === 1 }" aria-label="上一页" @click="page = page - 1">
              <Icon name="chev-l" :size="16" />
            </button>
            <button
              v-for="n in pageCount"
              :key="n"
              class="pg num"
              type="button"
              :class="{ 'is-active': page === n }"
              @click="page = n"
            >{{ n }}</button>
            <button class="pg" type="button" :class="{ 'is-disabled': page === pageCount }" aria-label="下一页" @click="page = page + 1">
              <Icon name="chev-r" :size="16" />
            </button>
          </div>
          <span class="pager-jump">
            跳转至
            <input
              v-model.number="jump"
              class="num"
              type="number"
              min="1"
              :max="pageCount"
              aria-label="页码"
              @change="applyJump"
              @keyup.enter="applyJump"
            />页
          </span>
        </nav>
      </template>
    </template>

    <!-- 布置新作业 -->
    <Modal :open="modalOpen" :title="editingId ? '继续编辑作业' : '布置新作业'" @close="closeModal">
      <div class="field">
        <label for="hw-name">作业名称</label>
        <div class="field-stack">
          <input
            id="hw-name"
            v-model="form.title"
            class="input"
            :class="{ 'is-error': errors.title }"
            placeholder="如：一元一次方程课后练习"
            @input="clearError('title')"
          />
          <p v-if="errors.title" class="field-error">{{ errors.title }}</p>
        </div>
      </div>
      <div class="field">
        <label for="hw-class">班级</label>
        <select id="hw-class" v-model="form.klass" class="select">
          <option v-for="c in (view && view.classOptions) || []" :key="c" :value="c">{{ c }}</option>
        </select>
      </div>
      <div class="field">
        <label for="hw-type">类型</label>
        <select id="hw-type" v-model="form.type" class="select">
          <option v-for="t in (view && view.typeOptions) || []" :key="t" :value="t">{{ t }}</option>
        </select>
      </div>
      <div class="field">
        <label for="hw-deadline">截止日期</label>
        <div class="field-stack">
          <input
            id="hw-deadline"
            v-model="form.deadline"
            class="input num"
            :class="{ 'is-error': errors.deadline }"
            type="date"
            @change="clearError('deadline')"
          />
          <p v-if="errors.deadline" class="field-error">{{ errors.deadline }}</p>
        </div>
      </div>
      <div class="field">
        <label for="hw-note">作业说明</label>
        <textarea
          id="hw-note"
          v-model="form.note"
          class="input"
          placeholder="可说明作业要求、分层建议等"
        />
      </div>
      <p v-if="editingId" class="hint">保存后，这份作业将发布给「{{ form.klass }}」的学生。</p>
      <template #foot>
        <button class="btn" type="button" @click="closeModal">取消</button>
        <button class="btn btn-primary" type="button" :disabled="submitting" @click="submit">
          {{ submitting ? (editingId ? '正在保存…' : '正在布置…') : (editingId ? '保存并发布' : '布置作业') }}
        </button>
      </template>
    </Modal>
  </div>
</template>
