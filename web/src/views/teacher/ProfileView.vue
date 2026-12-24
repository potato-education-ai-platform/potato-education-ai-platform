<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useAsync } from '@/composables/useAsync'
import { useUi } from '@/stores/ui'
import { useSession } from '@/stores/session'
import { apiPost, newIdempotencyKey, ApiException } from '@/api/client'
import type { Profile } from '@/data/teacher'
import { useTeacherAi } from './useTeacherAi'
import PageHeader from '@/components/common/PageHeader.vue'
import VerticalTabs from '@/components/common/VerticalTabs.vue'
import MetricGroup from '@/components/common/MetricGroup.vue'
import AlertBar from '@/components/common/AlertBar.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import Icon from '@/components/common/Icon.vue'
import MascotArt from '@/components/art/MascotArt.vue'
import AvatarEditor from '@/components/common/AvatarEditor.vue'

defineOptions({ name: 'teacher-profile-ProfileView' })

const ui = useUi()
const session = useSession()
const { data, loading, error, reload } = useAsync<any>('/v1/bff/teacher/profile')
const { statusTitle, statusUnavailable } = useTeacherAi()

// teacher.ts 的 Profile 未提供这两项：页签与降级模板文案（示例数据）
const TABS = [
  { key: 'basic', label: '基本信息' },
  { key: 'classes', label: '任教班级' },
  { key: 'honors', label: '教学荣誉' },
  { key: 'account', label: '账号设置' }
]
const ASSISTANT_TEMPLATE = '小助手暂时无法生成个性化提醒，先按教学计划推进今天的课程。'

const isEmpty = computed(function () { return ui.state === 'empty' })
const isDegraded = computed(function () { return ui.state === 'degraded' })

const profile = ref<Profile | null>(null)
const tab = ref('basic')
const form = ref({ name: '', subject: '' })
const errors = ref({ name: '', subject: '' })
const liveRemind = ref(true)
const saving = ref(false)

// 电子签名：点击进入手写，canvas + pointer 事件
const signing = ref(false)
const hasInk = ref(false)
const padRef = ref<HTMLCanvasElement | null>(null)
let drawing = false

function clone<T>(v: T): T { return JSON.parse(JSON.stringify(v)) }

function fail(e: unknown) {
  const ex = e as ApiException
  ui.toast((ex && ex.userMessage) || '这次操作没能完成，请稍后再试。', 'bad')
}

// 标签里的数字（如「教龄 10 年」）单独用 .num
function segs(text: string): { t: string; num: boolean }[] {
  return text.split(/(\d+)/).filter(function (s) { return s !== '' }).map(function (s) {
    return { t: s, num: /^\d+$/.test(s) }
  })
}

const assistantText = computed(function () {
  if (!profile.value) return ''
  return isDegraded.value ? ASSISTANT_TEMPLATE : profile.value.assistant
})
const assistantNotice = computed(function () { return isDegraded.value || statusUnavailable.value })

watch(data, function (v: any) {
  if (!v) return
  profile.value = clone(v)
  form.value.name = v.realName
  form.value.subject = v.subject
  liveRemind.value = v.liveRemind
}, { immediate: true })

function inkColor(el: HTMLElement): string {
  const token = getComputedStyle(document.documentElement).getPropertyValue('--color-ink').trim()
  return token || getComputedStyle(el).color
}

function setupPad() {
  const el = padRef.value
  if (!el) return
  const ratio = window.devicePixelRatio || 1
  const w = el.clientWidth || 320
  const h = el.clientHeight || 120
  el.width = Math.round(w * ratio)
  el.height = Math.round(h * ratio)
  const ctx = el.getContext('2d')
  if (!ctx) return
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
  ctx.lineWidth = 2
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.strokeStyle = inkColor(el)
  hasInk.value = false
}

function startSign() {
  signing.value = true
  nextTick(setupPad)
}

function clearPad() {
  setupPad()
}

function redoPad() {
  signing.value = false
  hasInk.value = false
}

function padPoint(e: PointerEvent): { x: number; y: number } {
  const el = padRef.value
  if (!el) return { x: 0, y: 0 }
  const r = el.getBoundingClientRect()
  return { x: e.clientX - r.left, y: e.clientY - r.top }
}

function onDown(e: PointerEvent) {
  const el = padRef.value
  const ctx = el && el.getContext('2d')
  if (!el || !ctx) return
  drawing = true
  if (el.setPointerCapture) el.setPointerCapture(e.pointerId)
  const p = padPoint(e)
  ctx.beginPath()
  ctx.moveTo(p.x, p.y)
  ctx.lineTo(p.x + 0.5, p.y + 0.5)
  ctx.stroke()
  hasInk.value = true
}

function onMove(e: PointerEvent) {
  if (!drawing) return
  const ctx = padRef.value && padRef.value.getContext('2d')
  if (!ctx) return
  const p = padPoint(e)
  ctx.lineTo(p.x, p.y)
  ctx.stroke()
  hasInk.value = true
}

function onUp() {
  drawing = false
}

function onRemind() {
  ui.toast(liveRemind.value ? '直播提醒已开启，保存后生效' : '直播提醒已关闭，保存后生效')
}

// 编辑资料：切到本屏已定义的「基本信息」面板并聚焦姓名，不新增弹窗 / 字段
function editProfile() {
  tab.value = 'basic'
  nextTick(function () {
    const el = document.getElementById('pf-name') as HTMLInputElement | null
    if (el) el.focus()
  })
}

function cancel() {
  if (!profile.value) return
  form.value.name = profile.value.realName
  form.value.subject = profile.value.subject
  liveRemind.value = profile.value.liveRemind
  errors.value = { name: '', subject: '' }
  redoPad()
  ui.toast('已取消修改')
}

async function save() {
  if (saving.value) return
  const e = { name: '', subject: '' }
  if (!form.value.name.trim()) e.name = '请填写姓名'
  if (!form.value.subject.trim()) e.subject = '请填写任教学科'
  errors.value = e
  if (e.name || e.subject) return
  saving.value = true
  try {
    const name = form.value.name.trim()
    const subject = form.value.subject.trim()
    const res = await apiPost<any>('/v1/bff/teacher/profile/save', {
      name: name,
      subject: subject,
      liveRemind: liveRemind.value,
      signature: hasInk.value ? 'handwritten' : ''
    }, newIdempotencyKey('profile'))
    // 保存成功后再同步右上角显示名：优先采用服务端回传的姓名，回退到本次提交的姓名
    const saved = res && res.data
    const savedName = saved && typeof saved.realName === 'string' && saved.realName.trim() ? saved.realName.trim() : name
    if (profile.value) {
      profile.value.realName = savedName
      // 右上角显示名与资料卡主标题/头像保持同一份姓名，避免保存后同屏出现两个名字
      profile.value.name = savedName
      profile.value.subject = subject
      profile.value.liveRemind = liveRemind.value
    }
    session.setDisplayName('teacher', savedName)
    ui.toast('资料已保存')
  } catch (err) {
    fail(err)
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div>
    <PageHeader title="个人中心">
      <template #actions>
      </template>
    </PageHeader>

    <template v-if="loading">
      <div class="card"><div class="card-body"><div class="skeleton" style="height: 96px" /></div></div>
      <section class="layout-side-main profile-layout" style="margin-top: 16px">
        <div class="card"><div class="card-body"><div class="skeleton" style="height: 320px" /></div></div>
        <div class="stack">
          <div class="card"><div class="card-body"><div class="skeleton" style="height: 120px" /></div></div>
          <div class="card"><div class="card-body"><div class="skeleton" style="height: 160px" /></div></div>
        </div>
      </section>
    </template>

    <AlertBar v-else-if="error" tone="bad" title="个人中心没能加载出来">
      {{ error }}
      <template #ops><button class="btn btn-sm" type="button" @click="reload">重新加载</button></template>
    </AlertBar>

    <template v-else-if="profile">
      <div v-if="isEmpty" class="card">
        <EmptyState title="还没有教师资料" desc="资料暂时没有加载出来，可以重新加载再试一次。">
          <template #action>
            <button class="btn btn-primary" type="button" @click="reload">重新加载</button>
          </template>
        </EmptyState>
      </div>

      <template v-else>
        <section class="card card-tint">
          <div style="padding: 24px">
            <AvatarEditor role="teacher" :name="profile.name" />
          </div>
          <div class="row row-start row-wrap" style="gap: 24px; padding: 20px 24px 24px; border-top: 1px solid var(--color-line)">
            <div class="grow" style="min-width: 200px">
              <h2 class="text-2xl" style="font-weight: 600">{{ profile.name }}</h2>
              <div class="row row-wrap" style="gap: 8px; margin-top: 8px">
                <span v-for="t in profile.tags" :key="t" class="tag">
                  <template v-for="(seg, i) in segs(t)" :key="i"><span :class="{ num: seg.num }">{{ seg.t }}</span></template>
                </span>
              </div>
            </div>
            <button class="btn btn-primary" type="button" @click="editProfile">
              <Icon name="edit" :size="16" />编辑资料
            </button>
          </div>
        </section>

        <section class="layout-side-main profile-layout" style="margin-top: 16px">
          <div class="card">
            <div class="profile-panes">
              <VerticalTabs v-model="tab" :tabs="TABS" />
              <div class="profile-pane">
                <div v-if="tab === 'basic'">
                  <div class="field">
                    <label for="pf-name">姓名</label>
                    <div>
                      <input
                        id="pf-name"
                        v-model="form.name"
                        class="input"
                        :class="{ 'is-error': errors.name }"
                        :aria-invalid="errors.name ? 'true' : undefined"
                        :aria-describedby="errors.name ? 'pf-name-err' : undefined"
                        placeholder="请输入姓名"
                        @input="errors.name = ''"
                      />
                      <p v-if="errors.name" id="pf-name-err" class="field-error" role="alert">{{ errors.name }}</p>
                    </div>
                  </div>
                  <div class="field">
                    <label for="pf-subject">任教学科</label>
                    <div>
                      <input
                        id="pf-subject"
                        v-model="form.subject"
                        class="input"
                        :class="{ 'is-error': errors.subject }"
                        :aria-invalid="errors.subject ? 'true' : undefined"
                        :aria-describedby="errors.subject ? 'pf-subject-err' : undefined"
                        placeholder="请输入任教学科"
                        @input="errors.subject = ''"
                      />
                      <p v-if="errors.subject" id="pf-subject-err" class="field-error" role="alert">{{ errors.subject }}</p>
                    </div>
                  </div>
                  <div class="field">
                    <label>电子签名</label>
                    <div>
                      <button v-if="!signing" type="button" class="signature" @click="startSign">
                        <span class="text-2xl">{{ profile.realName }}</span>
                        <span class="hint">点击进入手写</span>
                      </button>
                      <div v-else class="signature-pad">
                        <canvas
                          ref="padRef"
                          class="signature-canvas"
                          aria-label="手写签名区"
                          @pointerdown="onDown"
                          @pointermove="onMove"
                          @pointerup="onUp"
                          @pointercancel="onUp"
                          @pointerleave="onUp"
                        />
                        <div class="row" style="gap: 8px; margin-top: 8px">
                          <button class="btn btn-sm" type="button" @click="clearPad">清除</button>
                          <button class="btn btn-sm" type="button" @click="redoPad">重做</button>
                          <span class="hint grow">{{ hasInk ? '已手写签名' : '请在框内手写签名' }}</span>
                        </div>
                      </div>
                    </div>
                  </div>
                  <div class="field">
                    <label>直播提醒</label>
                    <div class="row row-between">
                      <span class="col" style="gap: 2px">
                        <b>开启直播提醒</b>
                        <span class="hint">{{ profile.liveRemindDesc }}</span>
                      </span>
                      <label class="toggle">
                        <input v-model="liveRemind" type="checkbox" aria-label="开启直播提醒" @change="onRemind" />
                        <i />
                      </label>
                    </div>
                  </div>
                  <div class="row row-end" style="gap: 8px">
                    <button class="btn" type="button" @click="cancel">取消</button>
                    <button class="btn btn-primary" type="button" :disabled="saving" @click="save">
                      {{ saving ? '保存中…' : '保存' }}
                    </button>
                  </div>
                </div>

                <div v-else-if="tab === 'classes'">
                  <div v-for="(c, i) in profile.classes" :key="c.label" class="field">
                    <label :for="'pf-class-' + i">{{ c.label }}</label>
                    <input :id="'pf-class-' + i" class="input num" readonly :value="c.value" />
                  </div>
                                  </div>

                <div v-else-if="tab === 'honors'">
                  <div v-for="(h, i) in profile.honors" :key="h.label" class="field">
                    <label :for="'pf-honor-' + i">{{ h.label }}</label>
                    <input :id="'pf-honor-' + i" class="input num" readonly :value="h.value" />
                  </div>
                                  </div>

                <div v-else>
                  <div v-for="(a, i) in profile.account" :key="a.label" class="field">
                    <label :for="'pf-account-' + i">{{ a.label }}</label>
                    <input :id="'pf-account-' + i" class="input num" readonly :value="a.value" />
                  </div>
                                  </div>
              </div>
            </div>
          </div>

          <div class="stack">
            <div class="card">
              <div class="card-head">
                <Icon name="chart" :size="18" class="text-primary" />
                <h3>本学期教学数据概览</h3>
              </div>
              <div class="card-body">
                <MetricGroup :items="profile.metrics" style="grid-template-columns: repeat(3, minmax(0, 1fr))" />
              </div>
            </div>

            <div class="card card-tint">
              <div class="card-head">
                <Icon name="sparkles" :size="18" class="text-primary" />
                <h3>我的小助手</h3>
              </div>
              <div class="card-body">
                <AlertBar v-if="isDegraded" tone="warn" title="智能讲解暂不可用">
                  小助手文案已切换为模板，资料保存等非智能功能仍可使用。
                </AlertBar>
                <AlertBar v-if="statusUnavailable" tone="info" :title="statusTitle" :style="isDegraded ? 'margin-top: 8px' : ''">
                  当前小助手文案为模板内容；AI 个性化提醒当前不可用，可继续使用模板内容。
                </AlertBar>
                <div class="bubble" :style="assistantNotice ? 'margin-top: 8px' : ''">{{ assistantText }}</div>
                <div class="row row-end" style="margin-top: 12px">
                  <MascotArt mood="wave" :size="72" />
                </div>
              </div>
            </div>
          </div>
        </section>
      </template>
    </template>
  </div>
</template>

<style scoped>
/* 规格书把「纵向页签 + 面板」放进 layout-side-main 的 280px 列，280px 放不下表单；
   这里只改列宽（结构不变），≤1200 回落为单列 */
.profile-layout { grid-template-columns: minmax(0, 1fr) 336px; }
@media (max-width: 1200px) {
  .profile-layout { grid-template-columns: minmax(0, 1fr); }
}
.profile-panes { display: flex; align-items: stretch; }
.profile-pane { flex: 1; min-width: 0; padding: 16px 24px 24px; }
@media (max-width: 768px) {
  .profile-panes { flex-direction: column; }
  .profile-pane { padding: 16px; }
}
.signature {
  width: 200px; height: 88px; border: 1px dashed var(--color-line-2); border-radius: 8px;
  display: grid; place-items: center; gap: 2px; cursor: pointer;
  background: var(--color-surface-2); color: var(--color-ink);
  font-family: "Segoe Script", "Brush Script MT", cursive;
  transition: border-color .12s;
}
.signature:hover { border-color: var(--color-primary-300); }
.signature-pad { max-width: 320px; }
.signature-canvas {
  width: 100%; height: 120px; display: block; touch-action: none; cursor: crosshair;
  border: 1px dashed var(--color-line-2); border-radius: 8px;
  background: var(--color-surface);
}
</style>
