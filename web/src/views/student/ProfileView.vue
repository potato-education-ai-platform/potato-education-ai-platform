<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useAsync } from '@/composables/useAsync'
import { useUi } from '@/stores/ui'
import { useSession } from '@/stores/session'
import { apiPost, newIdempotencyKey, ApiException } from '@/api/client'
import VerticalTabs from '@/components/common/VerticalTabs.vue'
import AlertBar from '@/components/common/AlertBar.vue'
import Modal from '@/components/common/Modal.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import Icon from '@/components/common/Icon.vue'
import DonutChart from '@/components/charts/DonutChart.vue'
import MascotArt from '@/components/art/MascotArt.vue'
import AvatarEditor from '@/components/common/AvatarEditor.vue'

const router = useRouter()
const ui = useUi()
const session = useSession()
const { data, loading, error, reload } = useAsync<any>('/v1/bff/student/profile')

const tab = ref('basic')
const name = ref('')
const klass = ref('')
const phone = ref('')
const eyeCare = ref(true)
const notify = ref(true)
const remindTime = ref('19:30')
const difficulty = ref('中等')
const errors = ref<Record<string, string>>({})
const formError = ref('')
const saving = ref(false)
const unbinding = ref(false)
const nameInput = ref<HTMLInputElement | null>(null)

const goalOpen = ref(false)
const goalMinutes = ref(30)
const goalError = ref('')
const goalSaving = ref(false)

function hydrate(d: any) {
  if (!d) return
  name.value = d.editable && typeof d.editable.name === 'string' ? d.editable.name : d.basic.name
  klass.value = d.editable && typeof d.editable.klass === 'string' ? d.editable.klass : d.basic.klass
  phone.value = ''
  eyeCare.value = !!(d.prefs && d.prefs.eyeCare)
  notify.value = !!(d.prefs && d.prefs.notify)
  remindTime.value = (d.prefs && d.prefs.remindTime) || '19:30'
  difficulty.value = (d.prefs && d.prefs.difficulty) || '中等'
}
watch(data, hydrate, { immediate: true })

function applyProfile(res: any) {
  if (res && res.data && res.data.profile) {
    data.value = res.data.profile
    hydrate(res.data.profile)
    errors.value = {}
  }
}

/* ---------- 基本信息 / 学习偏好 / 账号与安全：统一走 POST /v1/student/profile ---------- */
function validateBasic(): boolean {
  const e: Record<string, string> = {}
  const n = name.value.trim()
  if (!n) e.name = '请填写姓名'
  else if (n.length > 20) e.name = '姓名最多 20 个字'
  errors.value = e
  return Object.keys(e).length === 0
}
function validateSecurity(): boolean {
  const e: Record<string, string> = {}
  const p = phone.value.trim()
  if (!p) e.phone = '请输入新的手机号'
  else if (!/^1[3-9]\d{9}$/.test(p)) e.phone = '请输入正确的 11 位手机号'
  errors.value = e
  return Object.keys(e).length === 0
}
async function sendProfile(payload: Record<string, unknown>, okText: string): Promise<any | null> {
  if (saving.value) return null
  // 同步置 saving：保存按钮立即 disabled 并改文案「保存中…」
  saving.value = true
  formError.value = ''
  const key = newIdempotencyKey('student-profile')
  try {
    const res = await apiPost<any>('/v1/bff/student/profile', payload, key)
    applyProfile(res)
    ui.toast(okText)
    return res
  } catch (e) {
    formError.value = (e as ApiException).userMessage || '修改没能保存，请稍后重试。'
    return null
  } finally {
    saving.value = false
  }
}
async function saveBasic() {
  if (saving.value) return
  if (!validateBasic()) return
  const submitted = name.value.trim()
  const res = await sendProfile({ name: submitted, klass: klass.value }, '资料修改已保存')
  if (!res) return
  // 仅在保存成功后，用实际落库的姓名同步右上角 UserMenu（失败 / 校验不通过时保持原显示名）
  const saved = res && res.data && res.data.profile && res.data.profile.basic && res.data.profile.basic.name
  const savedName = typeof saved === 'string' && saved.trim() ? saved.trim() : submitted
  session.setDisplayName('student', savedName)
}
function savePref() {
  if (saving.value) return
  errors.value = {}
  sendProfile({ eyeCare: eyeCare.value, notify: notify.value, remindTime: remindTime.value, difficulty: difficulty.value }, '学习偏好已保存')
}
function saveSecurity() {
  if (saving.value) return
  if (!validateSecurity()) return
  sendProfile({ phone: phone.value.trim() }, '联系方式已更新')
}

/* ---------- 解绑家长：二次确认后持久化到 /v1/student/unbind ---------- */
async function unbind() {
  if (unbinding.value) return
  const parentName = (data.value && data.value.basic && data.value.basic.parent) || '家长'
  const ok = await ui.confirm('确定解绑家长「' + parentName + '」？解绑后家长将无法查看你的学习数据。', '解绑家长')
  if (!ok) return
  unbinding.value = true
  try {
    const res = await apiPost<any>('/v1/bff/student/unbind', {}, newIdempotencyKey('student-unbind'))
    applyProfile(res)
    ui.toast('已解绑家长，家长将无法查看你的学习数据')
  } catch (e) {
    ui.toast((e as ApiException).userMessage || '解绑没能完成，请稍后重试。', 'bad')
  } finally {
    unbinding.value = false
  }
}

/* ---------- 编辑资料 / 修改密码 / 学习目标设置（5.4 占位改为真实可用） ---------- */
function editProfile() {
  tab.value = 'basic'
  nextTick(function () {
    if (nameInput.value) nameInput.value.focus()
  })
}
function changePassword() {
  router.push({ path: '/account-setup', query: { role: 'student', from: 'account' } })
}
const goalChoices = computed<number[]>(function () {
  const cur = Number(data.value && data.value.goalSettings && data.value.goalSettings.minutes) || 30
  const base = [20, 30, 45, 60, 90]
  return base.indexOf(cur) >= 0 ? base : base.concat([cur]).sort(function (a, b) { return a - b })
})
function openGoal() {
  goalMinutes.value = Number(data.value && data.value.goalSettings && data.value.goalSettings.minutes) || 30
  goalError.value = ''
  goalOpen.value = true
}
function closeGoal() {
  if (goalSaving.value) return
  goalOpen.value = false
}
async function saveGoal() {
  if (goalSaving.value) return
  const m = Number(goalMinutes.value)
  if (!Number.isInteger(m) || m < 10 || m > 120) {
    goalError.value = '每日学习目标需在 10–120 分钟之间'
    return
  }
  goalSaving.value = true
  goalError.value = ''
  try {
    const res = await apiPost<any>('/v1/bff/student/profile', { goalMinutes: m }, newIdempotencyKey('student-goal'))
    applyProfile(res)
    goalOpen.value = false
    ui.toast('学习目标已更新')
  } catch (e) {
    goalError.value = (e as ApiException).userMessage || '学习目标没能保存，请稍后重试。'
  } finally {
    goalSaving.value = false
  }
}

defineOptions({ name: 'student-profile-ProfileView' })
</script>

<template>
  <div>
    <div v-if="loading" class="card"><div class="card-body"><div class="skeleton" style="height: 200px" /></div></div>

    <AlertBar v-else-if="error" tone="bad" title="个人中心没能加载出来">
      {{ error }}
      <template #ops><button class="btn btn-sm" type="button" @click="reload">重新加载</button></template>
    </AlertBar>

    <template v-else-if="data">
      <div class="card card-tint">
        <div class="card-body">
          <AvatarEditor role="student" :name="data.basic.name" />
          <div class="row row-start row-wrap" style="gap: 24px; margin-top: 16px; padding-top: 16px; border-top: 1px solid var(--color-line)">
            <div class="grow" style="min-width: 200px">
              <div class="row row-wrap" style="gap: 8px">
                <span class="tag tag-soft">{{ data.basic.klass }}</span>
                <span class="tag tag-soft num">学号 {{ data.basic.studentNo }}</span>
                <span v-if="data.unbound" class="tag tag-outline">已解绑家长</span>
              </div>
              <h1 style="font-size: calc(24px * var(--font-scale, 1)); font-weight: 600; margin-top: 8px">{{ data.basic.name }}</h1>
              <p class="hint" style="margin-top: 4px">每天进步一点点</p>
            </div>
            <button class="btn" type="button" @click="editProfile">
              <Icon name="edit" :size="16" />编辑资料
            </button>
          </div>
        </div>
      </div>

      <section class="profile-grid">
        <div class="card">
          <VerticalTabs v-model="tab" :tabs="data.tabs" />
        </div>

        <div class="card">
          <div class="card-head"><h3>{{ (data.tabs.find(function (t: any) { return t.key === tab }) || {}).label }}</h3></div>
          <div class="card-body">
            <div v-if="tab === 'basic'">
              <div class="field">
                <label for="pf-name">姓名</label>
                <div>
                  <input
                    id="pf-name"
                    ref="nameInput"
                    v-model="name"
                    class="input"
                    :class="{ 'is-error': errors.name }"
                    :placeholder="data.basic.name"
                    maxlength="20"
                    :disabled="saving"
                    :aria-invalid="errors.name ? 'true' : undefined"
                    :aria-describedby="errors.name ? 'pf-name-err' : undefined"
                  />
                  <p v-if="errors.name" id="pf-name-err" class="field-error" role="alert">{{ errors.name }}</p>
                </div>
              </div>
              <div class="field">
                <label for="pf-class">年级班级</label>
                <select id="pf-class" v-model="klass" class="select" :disabled="saving">
                  <option v-for="c in data.classes" :key="c" :value="c">{{ c }}</option>
                </select>
              </div>
              <div class="field">
                <label>绑定家长</label>
                <div v-if="!data.unbound" class="row row-between row-wrap" style="gap: 8px">
                  <span>{{ data.basic.parent }}</span>
                  <button class="btn btn-sm" type="button" :disabled="unbinding" :aria-busy="unbinding" @click="unbind">
                    {{ unbinding ? '解绑中…' : '去解绑' }}
                  </button>
                </div>
                <div v-else class="stack" style="gap: 4px">
                  <span class="row" style="gap: 8px"><Icon name="check-circle" :size="16" style="color: var(--color-success)" />已解绑家长</span>
                  <span class="hint">家长将无法查看你的学习数据；如需重新绑定，请联系班主任。</span>
                </div>
              </div>
              <AlertBar v-if="formError" tone="bad" title="资料没能保存">{{ formError }}</AlertBar>
              <div class="row row-end"><button class="btn btn-primary" type="button" :disabled="saving" :aria-busy="saving" @click="saveBasic">{{ saving ? '保存中…' : '保存修改' }}</button></div>
              <p class="hint" style="margin-top: 8px">资料修改已保存到本机，刷新后仍会保留。</p>
            </div>

            <div v-else-if="tab === 'fav'">
              <EmptyState title="还没有收藏内容" desc="在同伴社区收藏的笔记与帖子会出现在这里。">
                <template #action>
                  <button class="btn btn-primary btn-sm" type="button" @click="router.push('/student/community')">去同伴社区</button>
                </template>
              </EmptyState>
            </div>

            <div v-else-if="tab === 'pref'">
              <div class="field">
                <label>护眼模式</label>
                <label class="row" style="gap: 12px; cursor: pointer">
                  <span class="toggle"><input v-model="eyeCare" type="checkbox" :disabled="saving" /><i /></span>
                  <span class="hint">开启后降低屏幕色温，长时间学习更护眼</span>
                </label>
              </div>
              <div class="field">
                <label>消息提醒</label>
                <label class="row" style="gap: 12px; cursor: pointer">
                  <span class="toggle"><input v-model="notify" type="checkbox" :disabled="saving" /><i /></span>
                  <span class="hint">作业截止与课程开课提醒</span>
                </label>
              </div>
              <div class="field">
                <label for="pf-time">每日学习提醒时间</label>
                <select id="pf-time" v-model="remindTime" class="select" :disabled="saving">
                  <option>18:00</option><option>19:30</option><option>20:30</option>
                </select>
              </div>
              <div class="field">
                <label for="pf-diff">练习难度偏好</label>
                <select id="pf-diff" v-model="difficulty" class="select" :disabled="saving">
                  <option>基础</option><option>中等</option><option>挑战</option>
                </select>
              </div>
              <AlertBar v-if="formError" tone="bad" title="学习偏好没能保存">{{ formError }}</AlertBar>
              <div class="row row-end"><button class="btn btn-primary" type="button" :disabled="saving" :aria-busy="saving" @click="savePref">{{ saving ? '保存中…' : '保存修改' }}</button></div>
            </div>

            <div v-else>
              <div class="field">
                <label for="pf-phone">联系方式（手机号）</label>
                <div>
                  <input
                    id="pf-phone"
                    v-model="phone"
                    class="input num"
                    inputmode="numeric"
                    autocomplete="tel"
                    maxlength="11"
                    :placeholder="data.security.phone + '（保持不变）'"
                    :class="{ 'is-error': errors.phone }"
                    :disabled="saving"
                    :aria-invalid="errors.phone ? 'true' : undefined"
                    :aria-describedby="errors.phone ? 'pf-phone-err' : undefined"
                  />
                  <p v-if="errors.phone" id="pf-phone-err" class="field-error" role="alert">{{ errors.phone }}</p>
                  <p class="hint" style="margin-top: 4px">当前绑定：<span class="num">{{ data.security.phone }}</span>。如需修改，请输入新的 11 位手机号。</p>
                </div>
              </div>
              <div class="field">
                <label>登录密码</label>
                <div class="row row-between row-wrap" style="gap: 8px">
                  <span class="hint">建议定期更换密码，保障账号安全。</span>
                  <button class="btn btn-sm" type="button" @click="changePassword">修改密码</button>
                </div>
              </div>
              <AlertBar v-if="formError" tone="bad" title="联系方式没能保存">{{ formError }}</AlertBar>
              <div class="row row-end"><button class="btn btn-primary" type="button" :disabled="saving" :aria-busy="saving" @click="saveSecurity">{{ saving ? '保存中…' : '保存修改' }}</button></div>
              <p class="hint" style="margin-top: 8px">联系方式保存在本机；修改登录密码会进入账号设置页。</p>
            </div>
          </div>
        </div>

        <div class="stack">
          <div class="card">
            <div class="card-head">
              <Icon name="medal" :size="18" style="color: var(--color-accent)" />
              <h3>我的成就展示</h3>
            </div>
            <div class="card-body">
              <div v-for="a in data.achievements" :key="a.name" class="row" style="gap: 12px; padding: 8px 0">
                <span class="tile-ico" style="width: 36px; height: 36px" :style="a.unlocked ? '' : 'opacity: .45'">
                  <Icon :name="a.unlocked ? 'medal' : 'lock'" :size="18" />
                </span>
                <span class="grow" style="font-size: calc(14px * var(--font-scale, 1))">{{ a.name }}</span>
                <span class="hint">{{ a.unlocked ? '已解锁' : '未解锁' }}</span>
              </div>
            </div>
          </div>

          <div class="card card-tint">
            <div class="card-head">
              <Icon name="target" :size="18" style="color: var(--color-primary)" />
              <h3>学习目标设置</h3>
            </div>
            <div class="card-body" style="display: grid; place-items: center; gap: 12px">
              <DonutChart :value="data.goal.value" :label="data.goal.value + '%'" :sub="data.goal.label" />
              <div class="hint">当前目标：<span class="num">{{ data.goal.target }}</span></div>
              <button class="btn btn-sm btn-block" type="button" @click="openGoal">去设定</button>
              <MascotArt mood="happy" :size="56" />
            </div>
          </div>
        </div>
      </section>
    </template>

    <Modal :open="goalOpen" title="学习目标设置" size="sm" @close="closeGoal">
      <div class="field">
        <label for="goal-minutes">每日学习目标时长</label>
        <select id="goal-minutes" v-model.number="goalMinutes" class="select" :disabled="goalSaving">
          <option v-for="n in goalChoices" :key="n" :value="n">{{ n }} 分钟</option>
        </select>
        <p class="hint" style="margin-top: 4px">目标会按「每天学习时长」重新计算本周完成度。</p>
      </div>
      <p v-if="goalError" class="field-error" role="alert">{{ goalError }}</p>
      <p class="hint">学习目标保存在本机。</p>
      <template #foot>
        <button class="btn" type="button" :disabled="goalSaving" @click="closeGoal">取消</button>
        <button class="btn btn-primary" type="button" :disabled="goalSaving" :aria-busy="goalSaving" @click="saveGoal">
          {{ goalSaving ? '保存中…' : '保存目标' }}
        </button>
      </template>
    </Modal>
  </div>
</template>

<style scoped>
/* 个人中心三栏：原先用行内 grid-template-columns 写死 280px + 300px，
   行内样式优先级高于媒体查询，窄屏下 280+300=580 直接横向溢出。
   改成类 + 断点，让侧栏与成就栏按屏宽依次收拢。 */
.profile-grid {
  display: grid;
  gap: 16px;
  margin-top: 16px;
  align-items: start;
  grid-template-columns: 280px minmax(0, 1fr) 300px;
}
@media (max-width: 1200px) {
  .profile-grid { grid-template-columns: 240px minmax(0, 1fr); }
  .profile-grid > .stack { grid-column: 1 / -1; }
}
@media (max-width: 768px) {
  .profile-grid { grid-template-columns: minmax(0, 1fr); }
  .profile-grid > .stack { grid-column: auto; }
}
</style>
