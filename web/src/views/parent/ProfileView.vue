<script setup lang="ts">
import { computed, nextTick, reactive, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useAsync } from '@/composables/useAsync'
import { useSession } from '@/stores/session'
import { useUi } from '@/stores/ui'
import { apiPost, newIdempotencyKey } from '@/api/client'
import { appLogout } from '@/api/auth'
import { readLocal, writeLocal, newLocalId } from '@/utils/localStore'
import PageHeader from '@/components/common/PageHeader.vue'
import AlertBar from '@/components/common/AlertBar.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import Modal from '@/components/common/Modal.vue'
import Icon from '@/components/common/Icon.vue'
import AvatarEditor from '@/components/common/AvatarEditor.vue'
import {
  applyChildProfileOverrides,
  isValidMobile,
  localTimeLabel,
  maskPhone,
  mergeChildProfile,
  FEEDBACK_KEY,
  INVOICE_TITLE_KEY,
  LOCAL_PROFILE_KEY
} from './parentLocal'

const router = useRouter()
const session = useSession()
const ui = useUi()

const { data, loading, error, reload } = useAsync<any>('/v1/bff/parent/profile')

// 未确认孩子：与其他家长视图一致展示空态，引导去孩子管理
const noChild = computed(function () { return !session.child })

const toggles = ref<Record<string, boolean>>({})
const notifySaving = ref('')
const ready = computed(function () { return !!data.value })

watch(data, function (d) {
  if (!d) return
  const init: Record<string, boolean> = {}
  ;(d.settings || []).forEach(function (s: any) { init[s.key] = !!s.on })
  toggles.value = init
}, { immediate: true })

// 消息提醒开关：写接口持久化到 mockDb（parent.notifySettings），刷新后保留
async function flip(s: any) {
  if (notifySaving.value) return
  const key = s.key
  const next = !toggles.value[key]
  toggles.value = { ...toggles.value, [key]: next }
  notifySaving.value = key
  try {
    await apiPost('/v1/bff/parent/notify', { key: key, on: next }, newIdempotencyKey())
    ui.toast('「' + s.label + '」已' + (next ? '开启' : '关闭'))
  } catch (e: any) {
    toggles.value = { ...toggles.value, [key]: !next }
    ui.toast(e.userMessage || '提醒设置没能保存，请稍后再试一次。', 'bad')
  } finally {
    notifySaving.value = ''
  }
}

// 本机保存的孩子资料覆盖同步到会话列表，展示时再合并一次兜底
applyChildProfileOverrides(session.children)
const childrenView = computed(function () {
  return session.children.map(function (c) { return mergeChildProfile(c) })
})

function pickChild(id: string) {
  if (!session.child || id === session.childId) return
  const ok = session.setChild(id)
  if (ok) {
    const hit = childrenView.value.find(function (c) { return c.id === id })
    ui.toast('已切换为「' + (hit ? hit.name : (session.child ? session.child.name : '')) + '」的数据')
  }
}

// ---- 本机账号资料（显示名称 + 手机号）----
interface LocalProfile { name?: string; phone?: string }
function readLocalProfile(): LocalProfile {
  const raw = readLocal<LocalProfile>(LOCAL_PROFILE_KEY, {})
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
}
const localProfile = ref<LocalProfile>(readLocalProfile())
if (localProfile.value.name && localProfile.value.name !== session.user.name) {
  session.setDisplayName('parent', localProfile.value.name)
}
const profileName = computed(function () {
  return localProfile.value.name || session.user.name || (data.value && data.value.account ? data.value.account.name : '') || '家长'
})
const profilePhone = computed(function () {
  if (localProfile.value.phone) return maskPhone(localProfile.value.phone)
  return data.value && data.value.account ? data.value.account.phone : '—'
})

// ---- 编辑资料弹窗：显示名称 + 手机号，保存到本机并同步 session ----
const editOpen = ref(false)
const editName = ref('')
const editPhone = ref('')
const editNameError = ref('')
const editPhoneError = ref('')
const editSaving = ref(false)
let editTrigger: HTMLElement | null = null

function openEdit(e: Event) {
  editTrigger = e.currentTarget as HTMLElement
  editName.value = profileName.value
  editPhone.value = localProfile.value.phone || ''
  editNameError.value = ''
  editPhoneError.value = ''
  editOpen.value = true
}
function closeEdit() {
  if (editSaving.value) return
  editOpen.value = false
}
watch(editOpen, function (open) {
  if (open) return
  nextTick(function () {
    if (editTrigger && editTrigger.isConnected) editTrigger.focus()
    editTrigger = null
  })
})
function saveEdit() {
  if (editSaving.value) return
  const name = editName.value.trim()
  const phoneDigits = editPhone.value.replace(/\s+/g, '')
  editNameError.value = ''
  editPhoneError.value = ''
  let bad = false
  if (!name) { editNameError.value = '请输入显示名称'; bad = true }
  else if (name.length > 30) { editNameError.value = '显示名称请控制在 30 字以内'; bad = true }
  if (phoneDigits && !isValidMobile(phoneDigits)) { editPhoneError.value = '请输入 11 位手机号（以 1 开头）'; bad = true }
  if (bad) return
  editSaving.value = true
  try {
    const next: LocalProfile = { ...localProfile.value, name: name }
    if (phoneDigits) next.phone = phoneDigits
    writeLocal(LOCAL_PROFILE_KEY, next)
    localProfile.value = next
    session.setDisplayName('parent', name)
    ui.toast('资料已保存到本机')
    editOpen.value = false
  } finally {
    editSaving.value = false
  }
}

// 登录密码修改：跳转到账号安全设置页（本地改密逻辑统一复用）
function goAccountSecurity() {
  router.push({ path: '/account-setup', query: { role: 'parent', from: 'account' } })
}

// ---- 常用服务：有路由的跳转；发票抬头 / 反馈为可用本地功能 ----
interface InvoiceTitle { type: 'personal' | 'company'; name: string; taxNo: string; email: string }
function readInvoiceTitle(): InvoiceTitle {
  const raw = readLocal<Partial<InvoiceTitle>>(INVOICE_TITLE_KEY, {})
  const r = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
  return {
    type: r.type === 'company' ? 'company' : 'personal',
    name: typeof r.name === 'string' ? r.name : '',
    taxNo: typeof r.taxNo === 'string' ? r.taxNo : '',
    email: typeof r.email === 'string' ? r.email : ''
  }
}
const invoiceTitle = ref<InvoiceTitle>(readInvoiceTitle())
const invoiceOpen = ref(false)
const invoiceForm = reactive<InvoiceTitle>({ type: 'personal', name: '', taxNo: '', email: '' })
const invoiceErrors = ref<Record<string, string>>({})
let invoiceTrigger: HTMLElement | null = null
function openInvoiceTitle(e?: Event) {
  if (e && e.currentTarget instanceof HTMLElement) invoiceTrigger = e.currentTarget
  invoiceForm.type = invoiceTitle.value.type
  invoiceForm.name = invoiceTitle.value.name
  invoiceForm.taxNo = invoiceTitle.value.taxNo
  invoiceForm.email = invoiceTitle.value.email
  invoiceErrors.value = {}
  invoiceOpen.value = true
}
function closeInvoiceTitle() { invoiceOpen.value = false }
watch(invoiceOpen, function (open) {
  if (open) return
  nextTick(function () {
    if (invoiceTrigger && invoiceTrigger.isConnected) invoiceTrigger.focus()
    invoiceTrigger = null
  })
})
function saveInvoiceTitle() {
  const e: Record<string, string> = {}
  const name = invoiceForm.name.trim()
  const taxNo = invoiceForm.taxNo.trim().toUpperCase()
  const email = invoiceForm.email.trim()
  if (!name) e.name = '请输入发票抬头名称'
  else if (name.length > 50) e.name = '抬头名称请控制在 50 字以内'
  if (invoiceForm.type === 'company' && !taxNo) e.taxNo = '单位抬头请填写纳税人识别号'
  else if (taxNo && !/^[0-9A-Z]{15,20}$/.test(taxNo)) e.taxNo = '纳税人识别号应为 15 到 20 位数字或字母'
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) e.email = '请输入正确的邮箱地址'
  invoiceErrors.value = e
  if (Object.keys(e).length > 0) return
  const next: InvoiceTitle = { type: invoiceForm.type, name: name, taxNo: taxNo, email: email }
  writeLocal(INVOICE_TITLE_KEY, next)
  invoiceTitle.value = next
  invoiceOpen.value = false
  ui.toast('发票抬头已保存到本机')
}

interface FeedbackItem { id: string; category: string; content: string; contact: string; createdAt: string }
function readFeedbacks(): FeedbackItem[] {
  const raw = readLocal<FeedbackItem[]>(FEEDBACK_KEY, [])
  return Array.isArray(raw) ? raw.filter(function (x) { return x && typeof x.content === 'string' }) : []
}
const feedbacks = ref<FeedbackItem[]>(readFeedbacks())
const feedbackOpen = ref(false)
const FEEDBACK_CATEGORIES = ['功能建议', '内容反馈', '使用问题', '其他']
const feedbackForm = reactive({ category: '功能建议', content: '', contact: '' })
const feedbackErrors = ref<Record<string, string>>({})
let feedbackTrigger: HTMLElement | null = null
function openFeedback(e?: Event) {
  if (e && e.currentTarget instanceof HTMLElement) feedbackTrigger = e.currentTarget
  feedbackForm.category = '功能建议'
  feedbackForm.content = ''
  feedbackForm.contact = ''
  feedbackErrors.value = {}
  feedbackOpen.value = true
}
function closeFeedback() { feedbackOpen.value = false }
watch(feedbackOpen, function (open) {
  if (open) return
  nextTick(function () {
    if (feedbackTrigger && feedbackTrigger.isConnected) feedbackTrigger.focus()
    feedbackTrigger = null
  })
})
function submitFeedback() {
  const e: Record<string, string> = {}
  const content = feedbackForm.content.trim()
  const contact = feedbackForm.contact.trim()
  if (!content) e.content = '请填写反馈内容'
  else if (content.length > 500) e.content = '反馈内容请控制在 500 字以内'
  if (contact.length > 40) e.contact = '联系方式请控制在 40 字以内'
  feedbackErrors.value = e
  if (Object.keys(e).length > 0) return
  const item: FeedbackItem = {
    id: newLocalId('fb'),
    category: feedbackForm.category || '其他',
    content: content,
    contact: contact,
    createdAt: localTimeLabel(new Date())
  }
  const next = [item].concat(feedbacks.value)
  writeLocal(FEEDBACK_KEY, next)
  feedbacks.value = next
  feedbackForm.content = ''
  feedbackForm.contact = ''
  feedbackErrors.value = {}
  ui.toast('反馈已提交并保存到本机')
}

function serviceKey(label: string): string {
  if (label === '绑定新孩子') return 'bind'
  if (label === '账号与安全') return 'security'
  if (label === '发票抬头') return 'invoice'
  if (label === '帮助与反馈') return 'feedback'
  return ''
}
const services = computed(function () {
  const list = data.value && Array.isArray(data.value.services) ? data.value.services : []
  return list.map(function (s: any) {
    const key = serviceKey(s.label)
    let desc = s.desc
    if (key === 'invoice' && invoiceTitle.value.name) desc = '当前抬头：' + invoiceTitle.value.name
    if (key === 'feedback' && feedbacks.value.length) desc = '已提交 ' + feedbacks.value.length + ' 条反馈'
    return { ...s, key: key, desc: desc }
  }).filter(function (s: any) { return !!s.key })
})
function onService(s: any, e: Event) {
  if (s.key === 'bind') router.push('/parent/children')
  else if (s.key === 'security') goAccountSecurity()
  else if (s.key === 'invoice') openInvoiceTitle(e)
  else if (s.key === 'feedback') openFeedback(e)
}

async function signOut() {
  await appLogout()
  router.replace({ path: '/login', query: { loggedOut: '1' } })
}

defineOptions({ name: 'parent-profile-ProfileView' })
</script>

<template>
  <div>
    <PageHeader title="个人中心" subtitle="管理账号、绑定孩子与消息提醒" hero hero-theme="campus" />

    <!-- 未确认孩子：统一空态 -->
    <div v-if="noChild" class="card">
      <EmptyState title="还没有已确认的孩子" desc="请先到孩子管理绑定孩子并等待学校确认，确认后这里会显示账号与提醒设置。">
        <template #action>
          <button class="btn btn-primary" type="button" @click="router.push('/parent/children')">去孩子管理</button>
        </template>
      </EmptyState>
    </div>

    <template v-else>
    <div v-if="loading" class="card"><div class="card-body"><div class="skeleton" style="height: 200px" /></div></div>

    <AlertBar v-else-if="error" tone="bad" title="个人中心没能加载出来">
      {{ error }}
      <template #ops><button class="btn btn-sm" type="button" @click="reload">重新加载</button></template>
    </AlertBar>

    <template v-else-if="ready && data">
      <section class="pp-head card">
        <div class="card-body">
          <AvatarEditor role="parent" :name="profileName" />
          <div class="row row-wrap" style="gap: 16px; margin-top: 16px; padding-top: 16px; border-top: 1px solid var(--color-line)">
            <div class="grow" style="min-width: 200px">
              <div class="row row-wrap" style="gap: 8px">
                <h2 style="font-size: calc(20px * var(--font-scale, 1)); font-weight: 600">{{ profileName }}</h2>
                <span class="tag tag-ok">{{ data.account.relation }}</span>
              </div>
              <div class="hint num" style="margin-top: 6px">{{ profilePhone }} · 加入于 {{ data.account.joined }}</div>
            </div>
            <div class="row row-wrap pp-head-actions" style="gap: 8px">
              <button class="btn" type="button" @click="openEdit">
                <Icon name="edit" :size="16" />编辑资料
              </button>
              <button class="btn" type="button" @click="goAccountSecurity">
                <Icon name="lock" :size="16" />修改登录密码
              </button>
            </div>
          </div>
          <div class="metrics" style="margin-top: 18px">
            <div v-for="s in data.stats" :key="s.label" class="metric">
              <div class="metric-value num">{{ s.value }}<small>{{ s.unit }}</small></div>
              <div class="metric-label">{{ s.label }}</div>
            </div>
          </div>
        </div>
      </section>

      <section class="pp-grid">
        <div class="stack">
          <div class="card">
            <div class="card-head">
              <Icon name="users" :size="18" class="text-primary" />
              <h3>我绑定的孩子</h3>
              <a class="more" @click="router.push('/parent/children')">孩子管理<Icon name="chev-r" :size="14" /></a>
            </div>
            <div class="card-body card-body-flush">
              <div class="list">
                <button
                  v-for="k in childrenView"
                  :key="k.id"
                  type="button"
                  class="list-item child-row"
                  :class="{ 'is-current': k.id === session.childId }"
                  :aria-current="k.id === session.childId ? 'true' : undefined"
                  @click="pickChild(k.id)"
                >
                  <span class="avatar avatar-md">{{ k.avatar }}</span>
                  <div class="li-main">
                    <div class="li-title">{{ k.name }}<span v-if="k.id === session.childId" class="tag tag-solid" style="margin-left: 8px">当前查看</span></div>
                    <div class="li-sub num">{{ k.klass }} · 学号 {{ k.studentNo }}</div>
                  </div>
                  <div class="li-meta">
                    <span class="tag tag-outline">已确认</span>
                  </div>
                </button>

                <!-- 待学校确认的孩子单列展示：不可切换 -->
                <div v-for="p in session.pendingChildren" :key="p.id" class="list-item child-row is-pending">
                  <span class="avatar avatar-md">{{ p.avatar }}</span>
                  <div class="li-main">
                    <div class="li-title">{{ p.name }}<span class="tag tag-warn" style="margin-left: 8px">待学校确认</span></div>
                    <div class="li-sub num">学号 {{ p.studentNo }} · 学校确认后可切换查看</div>
                  </div>
                  <div class="li-meta">
                    <span class="tag tag-outline">等待确认</span>
                  </div>
                </div>

                <div v-if="session.children.length === 0" class="card-body">
                  <p class="hint">还没有已确认的孩子，可前往孩子管理绑定。</p>
                </div>
              </div>
            </div>
          </div>

          <div class="card">
            <div class="card-head">
              <Icon name="bell" :size="18" class="text-primary" />
              <h3>消息提醒</h3>
            </div>
            <div class="card-body">
              <div v-for="(s, i) in data.settings" :key="s.key" class="field" :style="i === data.settings.length - 1 ? 'margin-bottom: 0' : ''">
                <label :for="'pp-' + s.key">
                  {{ s.label }}
                  <span class="hint" style="display: block; font-weight: 400">{{ s.desc }}</span>
                </label>
                <span class="row">
                  <span class="toggle">
                    <input
                      :id="'pp-' + s.key"
                      type="checkbox"
                      :checked="!!toggles[s.key]"
                      :disabled="notifySaving === s.key"
                      :aria-describedby="'pp-' + s.key + '-state'"
                      @change="flip(s)"
                    />
                    <i />
                  </span>
                  <span :id="'pp-' + s.key + '-state'" class="hint">{{ notifySaving === s.key ? '保存中…' : (toggles[s.key] ? '已开启' : '已关闭') }}</span>
                </span>
              </div>
            </div>
          </div>
        </div>

        <div class="stack">
          <div class="card">
            <div class="card-head">
              <Icon name="grid" :size="18" class="text-primary" />
              <h3>常用服务</h3>
            </div>
            <div class="card-body">
              <div class="tiles">
                <button
                  v-for="s in services"
                  :key="s.label"
                  class="tile service-tile"
                  type="button"
                  @click="onService(s, $event)"
                >
                  <span class="tile-ico"><Icon :name="s.icon" :size="20" /></span>
                  <b>{{ s.label }}</b>
                  <small>{{ s.desc }}</small>
                </button>
              </div>
            </div>
          </div>

          <div class="card">
            <div class="card-body">
              <button class="btn btn-block" type="button" @click="signOut">
                <Icon name="logout" :size="16" />退出登录
              </button>
            </div>
          </div>
        </div>
      </section>
    </template>
    </template>

    <!-- 编辑资料：显示名称 + 手机号 -->
    <Modal :open="editOpen" title="编辑资料" size="sm" @close="closeEdit">
      <p class="hint" style="margin-bottom: 12px">这里的显示名称和手机号仅保存在本机浏览器，不会同步服务器账号或更换设备，也不代表已绑定手机号。</p>
      <div class="field">
        <label for="pp-edit-name">显示名称</label>
        <div class="field-stack">
          <input
            id="pp-edit-name"
            v-model="editName"
            class="input"
            type="text"
            maxlength="30"
            :disabled="editSaving"
            :class="{ 'is-error': editNameError }"
            :aria-invalid="!!editNameError"
            :aria-describedby="editNameError ? 'pp-edit-name-err' : undefined"
            @input="editNameError = ''"
            @keydown.enter.prevent="saveEdit"
          />
          <p v-if="editNameError" id="pp-edit-name-err" class="field-error">{{ editNameError }}</p>
        </div>
      </div>
      <div class="field">
        <label for="pp-edit-phone">手机号</label>
        <div class="field-stack">
          <input
            id="pp-edit-phone"
            v-model="editPhone"
            class="input num"
            type="tel"
            inputmode="numeric"
            maxlength="11"
            placeholder="输入新的 11 位手机号可修改"
            :disabled="editSaving"
            :class="{ 'is-error': editPhoneError }"
            :aria-invalid="!!editPhoneError"
            :aria-describedby="editPhoneError ? 'pp-edit-phone-err' : 'pp-edit-phone-hint'"
            @input="editPhoneError = ''"
            @keydown.enter.prevent="saveEdit"
          />
          <p v-if="editPhoneError" id="pp-edit-phone-err" class="field-error">{{ editPhoneError }}</p>
          <p v-else id="pp-edit-phone-hint" class="hint">当前手机号：{{ profilePhone }}；留空则保持不变。显示名称与手机号保存在本机。</p>
        </div>
      </div>
      <template #foot>
        <button class="btn" type="button" :disabled="editSaving" @click="closeEdit">取消</button>
        <button class="btn btn-primary" type="button" :disabled="editSaving" @click="saveEdit">{{ editSaving ? '正在保存…' : '保存' }}</button>
      </template>
    </Modal>

    <!-- 发票抬头 -->
    <Modal :open="invoiceOpen" title="发票抬头管理" size="sm" @close="closeInvoiceTitle">
      <div class="field">
        <label for="pp-inv-type">抬头类型</label>
        <div class="field-stack">
          <select id="pp-inv-type" v-model="invoiceForm.type" class="select">
            <option value="personal">个人</option>
            <option value="company">单位</option>
          </select>
        </div>
      </div>
      <div class="field">
        <label for="pp-inv-name">抬头名称</label>
        <div class="field-stack">
          <input
            id="pp-inv-name"
            v-model="invoiceForm.name"
            class="input"
            type="text"
            maxlength="50"
            placeholder="个人姓名或单位全称"
            :class="{ 'is-error': invoiceErrors.name }"
            :aria-invalid="!!invoiceErrors.name"
            :aria-describedby="invoiceErrors.name ? 'pp-inv-name-err' : undefined"
            @input="invoiceErrors = { ...invoiceErrors, name: '' }"
          />
          <p v-if="invoiceErrors.name" id="pp-inv-name-err" class="field-error">{{ invoiceErrors.name }}</p>
        </div>
      </div>
      <div class="field">
        <label for="pp-inv-tax">纳税人识别号</label>
        <div class="field-stack">
          <input
            id="pp-inv-tax"
            v-model="invoiceForm.taxNo"
            class="input num"
            type="text"
            maxlength="20"
            :placeholder="invoiceForm.type === 'company' ? '单位抬头必填，15 到 20 位' : '个人抬头选填'"
            :class="{ 'is-error': invoiceErrors.taxNo }"
            :aria-invalid="!!invoiceErrors.taxNo"
            :aria-describedby="invoiceErrors.taxNo ? 'pp-inv-tax-err' : undefined"
            @input="invoiceErrors = { ...invoiceErrors, taxNo: '' }"
          />
          <p v-if="invoiceErrors.taxNo" id="pp-inv-tax-err" class="field-error">{{ invoiceErrors.taxNo }}</p>
        </div>
      </div>
      <div class="field">
        <label for="pp-inv-email">接收邮箱（选填）</label>
        <div class="field-stack">
          <input
            id="pp-inv-email"
            v-model="invoiceForm.email"
            class="input"
            type="email"
            maxlength="60"
            placeholder="用于接收电子发票"
            :class="{ 'is-error': invoiceErrors.email }"
            :aria-invalid="!!invoiceErrors.email"
            :aria-describedby="invoiceErrors.email ? 'pp-inv-email-err' : 'pp-inv-email-hint'"
            @input="invoiceErrors = { ...invoiceErrors, email: '' }"
          />
          <p v-if="invoiceErrors.email" id="pp-inv-email-err" class="field-error">{{ invoiceErrors.email }}</p>
          <p v-else id="pp-inv-email-hint" class="hint">开票信息保存在本机，下载电子发票时可参考使用。</p>
        </div>
      </div>
      <template #foot>
        <button class="btn" type="button" @click="closeInvoiceTitle">取消</button>
        <button class="btn btn-primary" type="button" @click="saveInvoiceTitle">保存抬头</button>
      </template>
    </Modal>

    <!-- 帮助与反馈 -->
    <Modal :open="feedbackOpen" title="帮助与反馈" size="md" @close="closeFeedback">
      <div class="field">
        <label for="pp-fb-cat">反馈类型</label>
        <div class="field-stack">
          <select id="pp-fb-cat" v-model="feedbackForm.category" class="select">
            <option v-for="c in FEEDBACK_CATEGORIES" :key="c" :value="c">{{ c }}</option>
          </select>
        </div>
      </div>
      <div class="field">
        <label for="pp-fb-content">反馈内容</label>
        <div class="field-stack">
          <textarea
            id="pp-fb-content"
            v-model="feedbackForm.content"
            class="textarea"
            rows="4"
            maxlength="500"
            placeholder="请描述你遇到的问题或建议（不超过 500 字）"
            :class="{ 'is-error': feedbackErrors.content }"
            :aria-invalid="!!feedbackErrors.content"
            :aria-describedby="feedbackErrors.content ? 'pp-fb-content-err' : 'pp-fb-content-hint'"
            @input="feedbackErrors = { ...feedbackErrors, content: '' }"
          />
          <p v-if="feedbackErrors.content" id="pp-fb-content-err" class="field-error">{{ feedbackErrors.content }}</p>
          <p v-else id="pp-fb-content-hint" class="hint">已填写 {{ feedbackForm.content.length }} / 500 字</p>
        </div>
      </div>
      <div class="field">
        <label for="pp-fb-contact">联系方式（选填）</label>
        <div class="field-stack">
          <input
            id="pp-fb-contact"
            v-model="feedbackForm.contact"
            class="input"
            type="text"
            maxlength="40"
            placeholder="手机号或邮箱，方便后续回复"
            :class="{ 'is-error': feedbackErrors.contact }"
            :aria-invalid="!!feedbackErrors.contact"
            :aria-describedby="feedbackErrors.contact ? 'pp-fb-contact-err' : undefined"
            @input="feedbackErrors = { ...feedbackErrors, contact: '' }"
          />
          <p v-if="feedbackErrors.contact" id="pp-fb-contact-err" class="field-error">{{ feedbackErrors.contact }}</p>
        </div>
      </div>
      <div class="card feedback-history" style="margin-top: 8px">
        <div class="card-head">
          <Icon name="list-checks" :size="16" class="text-primary" />
          <h3 class="text-sm">我的反馈记录（{{ feedbacks.length }}）</h3>
        </div>
        <div class="card-body card-body-flush">
          <p v-if="feedbacks.length === 0" class="hint feedback-empty">还没有提交过反馈，提交后会记录在这里。</p>
          <div v-for="f in feedbacks" :key="f.id" class="feedback-row">
            <div class="row row-wrap" style="gap: 8px">
              <span class="tag tag-outline">{{ f.category }}</span>
              <span class="hint num">{{ f.createdAt }}</span>
            </div>
            <p class="text-sm feedback-content">{{ f.content }}</p>
            <p v-if="f.contact" class="hint num feedback-contact">联系方式：{{ f.contact }}</p>
          </div>
        </div>
      </div>
      <template #foot>
        <button class="btn" type="button" @click="closeFeedback">关闭</button>
        <button class="btn btn-primary" type="button" @click="submitFeedback">提交反馈</button>
      </template>
    </Modal>
  </div>
</template>

<style scoped>
.pp-head .card-body { padding: 20px; }
.pp-grid {
  display: grid;
  gap: 16px;
  margin-top: 16px;
  grid-template-columns: minmax(0, 1fr) 336px;
  align-items: start;
}
.pp-head-actions .btn { min-height: 44px; }
/* 我绑定的孩子：列表项按钮化（可键盘切换），当前孩子高亮，待确认不可点 */
.child-row { display: flex; align-items: center; gap: 12px; list-style: none; width: 100%; border: 0; background: transparent; text-align: left; font: inherit; color: inherit; }
button.child-row { cursor: pointer; min-height: 44px; }
button.child-row:hover { background: var(--color-surface-2); }
button.child-row.is-current { background: color-mix(in srgb, var(--color-primary) 5%, transparent); }
.child-row.is-pending { cursor: default; }
.child-row .li-meta { flex-shrink: 0; }
/* 常用服务磁贴按钮化：全部可点击，触控区不小于 44px */
button.tile { font: inherit; text-align: inherit; border: 0; background: transparent; }
button.service-tile { min-height: 44px; }
.service-tile small { overflow-wrap: anywhere; }
.field + .field { margin-top: 16px; }
.feedback-history { border-radius: 10px; }
.feedback-empty { padding: 12px 16px; margin: 0; }
.feedback-row { padding: 10px 16px; border-top: 1px solid var(--color-line); display: flex; flex-direction: column; gap: 4px; }
.feedback-row:first-of-type { border-top: 0; }
.feedback-content { margin: 0; line-height: 1.6; overflow-wrap: anywhere; white-space: pre-wrap; }
.feedback-contact { overflow-wrap: anywhere; }
@media (max-width: 1200px) {
  .pp-grid { grid-template-columns: minmax(0, 1fr); }
}
</style>
