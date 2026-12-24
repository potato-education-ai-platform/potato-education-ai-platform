<script setup lang="ts">
import { computed, nextTick, reactive, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useAsync } from '@/composables/useAsync'
import { useUi } from '@/stores/ui'
import { useSession } from '@/stores/session'
import { apiPost, newIdempotencyKey } from '@/api/client'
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
const session = useSession()
const { data, loading, error, reload } = useAsync<any>('/v1/bff/teacher/classes', (function () {
  return { classId: session.getClassId() }
}) as any)

// 班级切换（ClassSwitcher）：切换后重取；接口按会话里的当前班级返回数据
watch(function () { return session.klass }, function () { reload() })

const isEmpty = computed(function () { return ui.state === 'empty' })

// 切换班级时保留旧内容，直到新数据返回，避免布局跳动
const last = ref<any>(null)
const rows = ref<any[]>([])
const notices = ref<any[]>([])
watch(data, function (v) {
  if (!v) return
  last.value = v
  rows.value = (v.roster || []).map(function (r: any) { return Object.assign({}, r) })
  notices.value = (v.notices || []).map(function (n: any) { return Object.assign({}, n) })
})
const view = computed(function () { return data.value || last.value })
const showSkeleton = computed(function () { return loading.value && !view.value })

// 学生档案：用花名册既有字段展示，不新增数据字段；切换班级时关闭，避免串班
const studentRow = ref<any | null>(null)
const studentClose = ref<HTMLButtonElement | null>(null)
let studentTrigger: HTMLElement | null = null
function openStudent(row: any, ev?: Event) {
  const target = ev && ev.currentTarget instanceof HTMLElement ? ev.currentTarget : document.activeElement
  studentTrigger = target instanceof HTMLElement ? target : null
  studentRow.value = row
  nextTick(function () { if (studentClose.value) studentClose.value.focus() })
}
function closeStudent() {
  const back = studentTrigger
  studentTrigger = null
  studentRow.value = null
  nextTick(function () { if (back && back.isConnected) back.focus() })
}
function messageStudent() {
  studentTrigger = null
  studentRow.value = null
  router.push('/teacher/messages')
}
watch(function () { return session.klass }, function () { studentTrigger = null; studentRow.value = null })

const klassOptions = computed(function () {
  return session.classes.map(function (c: string) { return { key: c, label: c } })
})
function onKlass(k: string) { session.setKlass(k) }

const stats = computed(function () { return (view.value && view.value.stats) || [] })
const roster = computed(function () { return isEmpty.value ? [] : rows.value })
const duty = computed(function () { return (view.value && view.value.duty) || null })
const dutyToday = computed(function () { return isEmpty.value ? '' : (duty.value && duty.value.today) || '' })
const dutyGroups = computed(function () { return isEmpty.value ? [] : (duty.value && duty.value.groups) || [] })
const dutyNote = computed(function () { return isEmpty.value ? '' : (duty.value && duty.value.note) || '' })
const noticeList = computed(function () { return isEmpty.value ? [] : notices.value })

// 出勤筛选（chips）：computed 过滤，结果为空渲染 FilterEmpty
const chip = ref('all')
const chipOptions = computed(function () {
  const list = roster.value
  const count = function (k: string) {
    return list.filter(function (r: any) { return r.attendance === k }).length
  }
  return [
    { key: 'all', label: '全部', count: list.length },
    { key: 'present', label: '已到', count: count('present') },
    { key: 'late', label: '迟到', count: count('late') },
    { key: 'leave', label: '请假', count: count('leave') }
  ]
})
const filtered = computed(function () {
  if (chip.value === 'all') return roster.value
  return roster.value.filter(function (r: any) { return r.attendance === chip.value })
})

// 发布班级公告
const noticeOpen = ref(false)
const noticeForm = reactive({ title: '', body: '' })
const noticeErrors = ref<Record<string, string>>({})
const noticeSubmitting = ref(false)

function openNotice() {
  noticeForm.title = ''
  noticeForm.body = ''
  noticeErrors.value = {}
  noticeOpen.value = true
}

function clearNoticeError(key: string) {
  if (!noticeErrors.value[key]) return
  const next: Record<string, string> = {}
  Object.keys(noticeErrors.value).forEach(function (k) {
    if (k !== key) next[k] = noticeErrors.value[k]
  })
  noticeErrors.value = next
}

// 提交前校验全部；未通过时定位到第一个错误项
function validateNotice(): boolean {
  const e: Record<string, string> = {}
  if (!noticeForm.title.trim()) e.title = '请输入公告标题'
  if (!noticeForm.body.trim()) e.body = '请输入公告正文'
  noticeErrors.value = e
  const order = [{ key: 'title', id: 'tn-notice-title' }, { key: 'body', id: 'tn-notice-body' }]
  const first = order.find(function (o) { return !!e[o.key] })
  if (first) {
    const target = first
    nextTick(function () {
      const el = document.getElementById(target.id)
      if (el) el.focus()
    })
    return false
  }
  return true
}

async function submitNotice() {
  if (noticeSubmitting.value) return
  if (!validateNotice()) return
  noticeSubmitting.value = true
  try {
    const title = noticeForm.title.trim()
    const res = await apiPost<any>('/v1/bff/teacher/classes/notice', {
      classId: session.getClassId(),
      klass: session.klass,
      title: title,
      body: noticeForm.body.trim()
    }, newIdempotencyKey('notice'))
    const saved = res.data
    if (saved && saved.id) notices.value.unshift({ id: saved.id, title: saved.title || title, time: saved.time || '' })
    noticeOpen.value = false
    ui.toast('班级公告已发布')
  } catch (e: any) {
    ui.toast(e.userMessage || '这次操作没能完成，请稍后再试一次。', 'bad')
  } finally {
    noticeSubmitting.value = false
  }
}

defineOptions({ name: 'teacher-class-ClassView' })
</script>

<template>
  <div>
    <PageHeader title="班级管理" subtitle="管理所带班级花名册、考勤纪律与班风建设" hero hero-theme="campus">
      <template #actions>
        <button class="btn btn-primary" type="button" @click="openNotice">
          <Icon name="plus" :size="16" />发布班级公告
        </button>
      </template>
    </PageHeader>

    <!-- 加载：骨架尺寸与真实内容一致 -->
    <template v-if="showSkeleton">
      <div class="row row-wrap" style="gap: 8px">
        <div v-for="i in 3" :key="i" class="skeleton" style="height: 32px; width: 136px" />
      </div>
      <section class="stats" style="margin-top: 16px">
        <div v-for="i in 4" :key="i" class="stat">
          <span class="stat-ico skeleton" />
          <div class="grow">
            <div class="skeleton" style="height: 12px; width: 56%" />
            <div class="skeleton" style="height: 24px; width: 40%; margin-top: 8px" />
          </div>
        </div>
      </section>
      <section class="layout-main-side" style="margin-top: 16px">
        <div class="card">
          <div class="card-head"><div class="skeleton" style="height: 20px; width: 120px" /></div>
          <div class="card-body">
            <div v-for="i in 4" :key="i" class="skeleton" style="height: 44px; margin-bottom: 8px" />
          </div>
        </div>
        <div class="stack">
          <div class="card"><div class="card-body"><div class="skeleton" style="height: 168px" /></div></div>
          <div class="card"><div class="card-body"><div class="skeleton" style="height: 120px" /></div></div>
        </div>
      </section>
    </template>

    <!-- 错误：发生了什么 + 可以怎么做 -->
    <AlertBar v-else-if="error" tone="bad" title="班级数据没能加载出来">
      {{ error }}
      <template #ops>
        <button class="btn btn-sm" type="button" @click="reload">重新加载</button>
      </template>
    </AlertBar>

    <template v-else-if="view">
      <!-- 班级切换 -->
      <div class="row row-wrap" style="gap: 8px">
        <Chips :model-value="session.klass" :options="klassOptions" @update:model-value="onKlass" />
      </div>

      <section class="stats" style="margin-top: 16px">
        <StatCard v-for="s in stats" :key="s.label" :item="s" />
      </section>

      <section class="layout-main-side" style="margin-top: 16px">
        <!-- 学生花名册 -->
        <div class="card">
          <div class="card-head roster-head">
            <Icon name="users" :size="18" style="color: var(--color-primary)" />
            <h3>学生花名册</h3>
            <div class="roster-filter">
              <Chips v-model="chip" :options="chipOptions" />
            </div>
          </div>

          <div v-if="!roster.length" class="card-body">
            <EmptyState title="这个班级还没有学生" desc="可以先发布一条班级公告，或切换到其他班级看看。">
              <template #action>
                <button class="btn btn-primary btn-sm" type="button" @click="openNotice">发布班级公告</button>
              </template>
            </EmptyState>
          </div>

          <div v-else class="card-body card-body-flush">
            <div class="table-wrap">
              <table class="table">
                <thead>
                  <tr>
                    <th>学生姓名</th>
                    <th>学号</th>
                    <th>近期成绩</th>
                    <th>出勤状态</th>
                    <th>作业提交率</th>
                    <th class="r">操作</th>
                  </tr>
                </thead>
                <tbody v-if="filtered.length">
                  <tr v-for="row in filtered" :key="row.id">
                    <td>
                      <div class="cell-user">
                        <span class="avatar avatar-sm">{{ row.avatar }}</span>
                        <b>{{ row.name }}</b>
                      </div>
                    </td>
                    <td class="num">{{ row.studentNo }}</td>
                    <td>{{ row.scoreText }}（<span class="num">{{ row.score }}</span>）</td>
                    <td><span class="tag" :class="row.attendanceTone ? 'tag-' + row.attendanceTone : ''">{{ row.attendanceText }}</span></td>
                    <td class="num">{{ row.submitRate }}%</td>
                    <td class="r">
                      <div class="ops" style="justify-content: flex-end">
                        <button
                          type="button"
                          :aria-label="'查看 ' + row.name + ' 的学生档案'"
                          aria-haspopup="dialog"
                          @click="openStudent(row, $event)"
                        >查看档案</button>
                        <button type="button" @click="router.push('/teacher/messages')">发消息</button>
                      </div>
                    </td>
                  </tr>
                </tbody>
                <tbody v-else>
                  <tr>
                    <td colspan="6">
                      <FilterEmpty text="该出勤状态下暂无学生，可切换其他状态查看。" />
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <div class="stack">
          <!-- 班级值日与分组 -->
          <div class="card">
            <div class="card-head">
              <Icon name="calendar" :size="18" style="color: var(--color-primary)" />
              <h3>班级值日与分组</h3>
            </div>
            <div class="card-body">
              <div class="row row-between">
                <span class="hint">今日值日生</span>
                <b>{{ dutyToday || '暂无安排' }}</b>
              </div>
              <div class="divider" />
              <div class="section-label">小组竞赛</div>
              <div v-if="dutyGroups.length" style="margin-top: 8px">
                <div v-for="g in dutyGroups" :key="g.name" class="rank-row">
                  <span class="rank-no text-xs num" :class="{ 'is-first': g.rank === 1 }">{{ g.rank }}</span>
                  <b class="grow">{{ g.name }}</b>
                  <span v-if="g.tag" class="tag" :class="g.tag.tone ? 'tag-' + g.tag.tone : ''">{{ g.tag.text }}</span>
                </div>
              </div>
              <p v-else class="hint" style="margin-top: 8px">暂无小组竞赛数据</p>
              <p v-if="dutyNote" class="hint" style="margin-top: 8px">{{ dutyNote }}</p>
            </div>
          </div>

          <!-- 班级公告 -->
          <div class="card">
            <div class="card-head">
              <Icon name="bell" :size="18" style="color: var(--color-primary)" />
              <h3>班级公告</h3>
              <span class="tag tag-outline num" style="margin-left: auto">{{ noticeList.length }}</span>
            </div>
            <div v-if="noticeList.length" class="card-body card-body-flush">
              <div v-for="n in noticeList" :key="n.id" class="list-item" style="cursor: default">
                <div class="li-main">
                  <div class="li-title" style="font-weight: 500">{{ n.title }}</div>
                  <div class="li-sub num">{{ n.time }}</div>
                </div>
              </div>
            </div>
            <div v-else class="card-body">
              <FilterEmpty text="该班级暂无公告" />
            </div>
          </div>
        </div>
      </section>
    </template>

    <!-- 发布班级公告 -->
    <Modal :open="noticeOpen" title="发布班级公告" @close="noticeOpen = false">
      <div class="field">
        <label for="tn-notice-title">公告标题</label>
        <div class="field-stack">
          <input
            id="tn-notice-title"
            v-model="noticeForm.title"
            class="input"
            :class="{ 'is-error': noticeErrors.title }"
            :aria-invalid="noticeErrors.title ? 'true' : undefined"
            :aria-describedby="noticeErrors.title ? 'tn-notice-title-err' : undefined"
            placeholder="如：本周五家长会通知"
            @input="clearNoticeError('title')"
          />
          <p v-if="noticeErrors.title" id="tn-notice-title-err" class="field-error" role="alert">{{ noticeErrors.title }}</p>
        </div>
      </div>
      <div class="field">
        <label for="tn-notice-body">公告正文</label>
        <div class="field-stack">
          <textarea
            id="tn-notice-body"
            v-model="noticeForm.body"
            class="input"
            :class="{ 'is-error': noticeErrors.body }"
            :aria-invalid="noticeErrors.body ? 'true' : undefined"
            :aria-describedby="noticeErrors.body ? 'tn-notice-body-err' : undefined"
            placeholder="请输入公告内容…"
            @input="clearNoticeError('body')"
          />
          <p v-if="noticeErrors.body" id="tn-notice-body-err" class="field-error" role="alert">{{ noticeErrors.body }}</p>
        </div>
      </div>
      <p class="hint">发布后将显示在「{{ session.klass }}」的班级公告中，并保存在本机。</p>
      <template #foot>
        <button class="btn" type="button" :disabled="noticeSubmitting" @click="noticeOpen = false">取消</button>
        <button class="btn btn-primary" type="button" :disabled="noticeSubmitting" @click="submitNotice">
          {{ noticeSubmitting ? '正在发布…' : '发布' }}
        </button>
      </template>
    </Modal>

    <!-- 学生档案：仅展示花名册已登记字段 -->
    <Modal :open="!!studentRow && !isEmpty" title="学生档案" @close="closeStudent">
      <template v-if="studentRow">
        <div class="row row-start row-wrap" style="gap: 16px; align-items: center">
          <span class="avatar avatar-lg">{{ studentRow.avatar }}</span>
          <div class="grow" style="min-width: 160px">
            <div class="text-xl" style="font-weight: 600">{{ studentRow.name }}</div>
            <div class="hint">{{ session.klass }}</div>
          </div>
          <span class="tag" :class="studentRow.attendanceTone ? 'tag-' + studentRow.attendanceTone : ''">{{ studentRow.attendanceText }}</span>
        </div>
        <div class="divider" />
        <dl class="grid grid-2 detail-list">
          <div>
            <dt class="hint">学号</dt>
            <dd class="num">{{ studentRow.studentNo }}</dd>
          </div>
          <div>
            <dt class="hint">近期成绩</dt>
            <dd>{{ studentRow.scoreText }}（<span class="num">{{ studentRow.score }}</span>）</dd>
          </div>
          <div>
            <dt class="hint">出勤状态</dt>
            <dd>{{ studentRow.attendanceText }}</dd>
          </div>
          <div>
            <dt class="hint">作业提交率</dt>
            <dd class="num">{{ studentRow.submitRate }}%</dd>
          </div>
        </dl>
        <div class="prog prog-thin" style="margin-top: 16px"><i :style="{ '--v': studentRow.submitRate }" /></div>
        <p class="hint" style="margin-top: 16px">档案内容来自本班花名册，仅展示已登记的学情字段。</p>
      </template>
      <template #foot>
        <button ref="studentClose" class="btn" type="button" @click="closeStudent">关闭</button>
        <button class="btn btn-primary" type="button" @click="messageStudent">发消息</button>
      </template>
    </Modal>
  </div>
</template>

<style scoped>
/* 卡片头右侧的出勤筛选：窄屏允许换行，避免横向溢出 */
.roster-head { flex-wrap: wrap; }
.roster-filter { margin-left: auto; max-width: 100%; }

/* 小组竞赛排名行（线稿 rank-item，组件库未提供） */
.rank-row { display: flex; align-items: center; gap: 8px; padding: 8px 0; }
.rank-no {
  width: 24px; height: 24px; border-radius: 50%; flex-shrink: 0;
  display: inline-grid; place-items: center; font-weight: 600;
  background: var(--color-surface-3); color: var(--color-muted);
}
.rank-no.is-first { background: var(--color-accent-100); color: var(--color-accent-700); }

/* 学生档案详情：沿用 grid-2（≤768 自动单列），这里只补定义项排布 */
.detail-list { margin: 16px 0 0; gap: 16px 24px; }
.detail-list > div { min-width: 0; }
.detail-list dt { margin: 0; }
.detail-list dd { margin: 8px 0 0; font-size: 14px; line-height: 1.6; color: var(--color-ink); overflow-wrap: anywhere; }
</style>
