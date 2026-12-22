<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, reactive, ref, watch } from 'vue'
import { useAsync } from '@/composables/useAsync'
import { useSession } from '@/stores/session'
import { useUi } from '@/stores/ui'
import { apiPost, newIdempotencyKey } from '@/api/client'
import { readLocal, writeLocal, newLocalId } from '@/utils/localStore'
import PageHeader from '@/components/common/PageHeader.vue'
import AlertBar from '@/components/common/AlertBar.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import Modal from '@/components/common/Modal.vue'
import Icon from '@/components/common/Icon.vue'
import {
  applyChildProfileOverrides,
  isValidMobile,
  localTimeLabel,
  maskPhone,
  mergeChildProfile,
  saveChildProfileOverride,
  GUARDIANS_PREFIX,
  INVITES_PREFIX,
  type GuardianInvite,
  type GuardianItem
} from './parentLocal'

const session = useSession()
const ui = useUi()

// 接口参数只取已确认孩子的 session.childId（session.child 为空时传空串，接口返回空态负载）
const currentChildId = computed(function () { return session.child ? session.childId : '' })
const profileVersion = ref(0)
// 孩子资料展示以本机覆盖为准，并同步到会话孩子列表（顶栏 / 切换器一致）
const childrenView = computed(function () {
  void profileVersion.value
  return session.children.map(function (c) { return mergeChildProfile(c) })
})
const currentChildView = computed(function () {
  return childrenView.value.find(function (c) { return c.id === currentChildId.value }) || null
})
const childName = computed(function () { return currentChildView.value ? currentChildView.value.name : '' })
applyChildProfileOverrides(session.children)

// 取数参数用普通对象：useAsync 会把它原样传给接口（Ref 参数不会被解包）
const params = { childId: currentChildId.value }
const { data, loading, error, reload } = useAsync<any>('/v1/bff/parent/children', params)

// 切换「当前孩子」后重新取数
watch(currentChildId, function (id) {
  params.childId = id
  reload()
  guardianNotice.value = ''
  loadGuardiansAndInvites()
})

// 未确认当前孩子 / 接口空态：不展示任何孩子数据，只给绑定引导
const noChild = computed(function () { return !session.child || !!(data.value && data.value.empty) })
const showSkeleton = computed(function () {
  if (noChild.value || error.value) return false
  if (!data.value) return true
  return data.value.childId !== currentChildId.value
})
const isEmpty = computed(function () { return ui.state === 'empty' })

// 学习时间与权限：滑块与开关即时生效（保存中禁用控件，写接口带幂等键并持久化）
const form = reactive({ maxHours: 2.5, nightOff: true, community: true, gameLimit: true })
const saving = ref(false)

watch(data, function (d) {
  if (!d || d.empty || !d.settings) return
  form.maxHours = d.settings.maxHours
  form.nightOff = d.settings.nightOff
  form.community = d.settings.community
  form.gameLimit = d.settings.gameLimit
}, { immediate: true })

// 切换孩子：与顶栏胶囊、课表页 chips 共用同一状态源；只有已确认孩子可切换
function switchChild(id: string) {
  if (!session.child || id === currentChildId.value) return
  const ok = session.setChild(id)
  if (ok) ui.toast('已切换为「' + (childName.value || (session.child ? session.child.name : '')) + '」的数据')
}

async function save() {
  if (saving.value) return
  if (!session.child || !currentChildId.value) return
  saving.value = true
  try {
    await apiPost('/v1/bff/parent/settings/save', {
      childId: currentChildId.value,
      maxHours: form.maxHours,
      nightOff: form.nightOff,
      community: form.community,
      gameLimit: form.gameLimit
    }, newIdempotencyKey())
    ui.toast('学习权限偏好已保存；设备管控尚未接入，不会实际限制孩子设备')
  } catch (e: any) {
    ui.toast(e.userMessage || '设置没能保存，请稍后再试一次。', 'bad')
    reload()
  } finally {
    saving.value = false
  }
}

// ---- 编辑孩子资料（本机持久化，按 childId 覆盖姓名 / 学校 / 班级；学号只读）----
const childEditOpen = ref(false)
const childEditId = ref('')
const childEditForm = reactive({ name: '', school: '', klass: '', studentNo: '' })
const childEditErrors = ref<Record<string, string>>({})
const childEditTrigger = ref<HTMLElement | null>(null)

function openEditChild(c: any, e: Event) {
  childEditTrigger.value = e.currentTarget instanceof HTMLElement ? e.currentTarget : null
  childEditId.value = c.id
  childEditForm.name = c.name
  childEditForm.school = c.school
  childEditForm.klass = c.klass
  childEditForm.studentNo = c.studentNo
  childEditErrors.value = {}
  childEditOpen.value = true
}
function closeEditChild() { childEditOpen.value = false }
watch(childEditOpen, function (open) {
  if (open) return
  nextTick(function () {
    const t = childEditTrigger.value
    if (t && t.isConnected) t.focus()
    childEditTrigger.value = null
  })
})
function saveEditChild() {
  const e: Record<string, string> = {}
  const name = childEditForm.name.trim()
  const school = childEditForm.school.trim()
  const klass = childEditForm.klass.trim()
  if (!name) e.name = '请输入孩子姓名'
  else if (name.length > 20) e.name = '孩子姓名请控制在 20 字以内'
  if (!school) e.school = '请输入学校名称'
  else if (school.length > 30) e.school = '学校名称请控制在 30 字以内'
  if (!klass) e.klass = '请输入班级'
  else if (klass.length > 30) e.klass = '班级请控制在 30 字以内'
  childEditErrors.value = e
  if (Object.keys(e).length > 0) return
  saveChildProfileOverride(childEditId.value, { name: name, school: school, klass: klass })
  applyChildProfileOverrides(session.children)
  profileVersion.value++
  childEditOpen.value = false
  ui.toast('孩子资料已保存到本机')
}

// ---- 家庭共同监护人：本地合并显示，编辑 / 设为主要监护人 / 移除均持久化 ----
const GUARDIAN_ROLES: Record<string, { role: string; roleTone: string; label: string }> = {
  primary: { role: '管理员（主账号）', roleTone: 'solid', label: '主要监护人' },
  co: { role: '共同监护人', roleTone: 'info', label: '共同监护人' },
  view: { role: '仅查看权限', roleTone: 'outline', label: '仅查看权限' }
}
const guardians = ref<GuardianItem[]>([])
const invites = ref<GuardianInvite[]>([])
const guardianNotice = ref('')

function normalizeGuardian(raw: any): GuardianItem {
  const name = typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : '家庭成员'
  const primary = raw.primary === true || (typeof raw.role === 'string' && raw.role.indexOf('管理员') >= 0)
  const key = primary ? 'primary' : (raw.role === GUARDIAN_ROLES.view.role ? 'view' : 'co')
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : newLocalId('g'),
    name: name,
    avatar: typeof raw.avatar === 'string' && raw.avatar ? raw.avatar : (name.slice(0, 1) || '家'),
    role: GUARDIAN_ROLES[key].role,
    roleTone: GUARDIAN_ROLES[key].roleTone,
    phone: typeof raw.phone === 'string' ? raw.phone : '',
    primary: key === 'primary'
  }
}
function normalizeGuardianList(list: any[]): GuardianItem[] {
  const out = (Array.isArray(list) ? list : []).map(normalizeGuardian)
  let primaryIndex = out.findIndex(function (g) { return g.primary })
  if (primaryIndex < 0 && out.length) primaryIndex = 0
  return out.map(function (g, i) {
    if (i === primaryIndex) {
      return { ...g, primary: true, role: GUARDIAN_ROLES.primary.role, roleTone: GUARDIAN_ROLES.primary.roleTone }
    }
    const key = g.role === GUARDIAN_ROLES.view.role ? 'view' : 'co'
    return { ...g, primary: false, role: GUARDIAN_ROLES[key].role, roleTone: GUARDIAN_ROLES[key].roleTone }
  })
}
function loadGuardiansAndInvites() {
  const id = currentChildId.value
  if (!id) {
    guardians.value = []
    invites.value = []
    return
  }
  const saved = readLocal<GuardianItem[] | null>(GUARDIANS_PREFIX + id, null)
  const base = data.value && !data.value.empty && data.value.childId === id && Array.isArray(data.value.guardians)
    ? data.value.guardians
    : []
  guardians.value = Array.isArray(saved) ? normalizeGuardianList(saved) : normalizeGuardianList(base)
  const savedInvites = readLocal<GuardianInvite[]>(INVITES_PREFIX + id, [])
  invites.value = Array.isArray(savedInvites) ? savedInvites.filter(function (x) { return x && x.status === '待接受' }) : []
}
function persistGuardians() {
  const id = currentChildId.value
  if (!id) return
  guardians.value = normalizeGuardianList(guardians.value)
  writeLocal(GUARDIANS_PREFIX + id, guardians.value)
}
function persistInvites() {
  const id = currentChildId.value
  if (!id) return
  writeLocal(INVITES_PREFIX + id, invites.value)
}
// 监护人列表来自接口并按孩子分桶，本机保存后优先使用本机记录
watch(data, function () { loadGuardiansAndInvites() }, { immediate: true })

const guardianEditOpen = ref(false)
const guardianEditId = ref('')
const guardianForm = reactive({ name: '', relation: 'co', phone: '' })
const guardianErrors = ref<Record<string, string>>({})
const guardianTrigger = ref<HTMLElement | null>(null)

function guardianRoleKey(g: GuardianItem): string {
  if (g.primary) return 'primary'
  return g.role === GUARDIAN_ROLES.view.role ? 'view' : 'co'
}
function openEditGuardian(g: GuardianItem, e: Event) {
  guardianTrigger.value = e.currentTarget instanceof HTMLElement ? e.currentTarget : null
  guardianEditId.value = g.id
  guardianForm.name = g.name
  guardianForm.relation = guardianRoleKey(g)
  guardianForm.phone = g.phone.indexOf('*') >= 0 ? '' : g.phone.replace(/\D/g, '')
  guardianErrors.value = {}
  guardianNotice.value = ''
  guardianEditOpen.value = true
}
function closeGuardianEdit() { guardianEditOpen.value = false }
watch(guardianEditOpen, function (open) {
  if (open) return
  nextTick(function () {
    const t = guardianTrigger.value
    if (t && t.isConnected) t.focus()
    guardianTrigger.value = null
  })
})
function saveGuardian() {
  const g = guardians.value.find(function (x) { return x.id === guardianEditId.value })
  if (!g) { guardianEditOpen.value = false; return }
  const e: Record<string, string> = {}
  const name = guardianForm.name.trim()
  if (!name) e.name = '请输入成员姓名'
  else if (name.length > 20) e.name = '成员姓名请控制在 20 字以内'
  const phoneDigits = guardianForm.phone.replace(/\s+/g, '')
  if (phoneDigits && !isValidMobile(phoneDigits)) e.phone = '请输入 11 位手机号（以 1 开头）'
  if (!guardianForm.relation) e.relation = '请选择成员关系'
  else if (guardianForm.relation !== 'primary' && g.primary) {
    e.relation = '至少保留一名主要监护人：请先把其他成员设为「主要监护人」，再调整当前成员的关系。'
  }
  guardianErrors.value = e
  if (Object.keys(e).length > 0) return
  const key = guardianForm.relation
  const updatedPhone = phoneDigits ? maskPhone(phoneDigits) : g.phone
  let next = guardians.value.map(function (x) {
    if (x.id !== g.id) return x
    const role = GUARDIAN_ROLES[key]
    return {
      ...x,
      name: name,
      avatar: name.slice(0, 1) || x.avatar,
      phone: updatedPhone,
      primary: key === 'primary' ? true : x.primary,
      role: role.role,
      roleTone: role.roleTone
    }
  })
  if (key === 'primary' && !g.primary) {
    next = next.map(function (x) {
      if (x.id === g.id) return x
      const k = x.role === GUARDIAN_ROLES.view.role ? 'view' : 'co'
      return { ...x, primary: false, role: GUARDIAN_ROLES[k].role, roleTone: GUARDIAN_ROLES[k].roleTone }
    })
  }
  guardians.value = next
  persistGuardians()
  guardianNotice.value = ''
  guardianEditOpen.value = false
  ui.toast('监护人信息仅保存到本机，不改变真实授权')
}
function setPrimaryGuardian(g: GuardianItem) {
  if (g.primary) return
  guardians.value = guardians.value.map(function (x) {
    if (x.id === g.id) {
      return { ...x, primary: true, role: GUARDIAN_ROLES.primary.role, roleTone: GUARDIAN_ROLES.primary.roleTone }
    }
    const k = x.role === GUARDIAN_ROLES.view.role ? 'view' : 'co'
    return { ...x, primary: false, role: GUARDIAN_ROLES[k].role, roleTone: GUARDIAN_ROLES[k].roleTone }
  })
  persistGuardians()
  guardianNotice.value = ''
  ui.toast('已将「' + g.name + '」设为本机主要监护人（不改变真实授权）')
}
async function removeGuardian(g: GuardianItem) {
  guardianNotice.value = ''
  const primaryCount = guardians.value.filter(function (x) { return x.primary }).length
  if (g.primary || primaryCount <= 1) {
    if (g.primary) {
      guardianNotice.value = '至少保留一名主要监护人：请先把其他成员设为「主要监护人」，再移除「' + g.name + '」。'
      ui.toast('至少保留一名主要监护人，无法移除当前主要监护人', 'warn')
      return
    }
    if (guardians.value.length <= 1) {
      guardianNotice.value = '至少保留一名主要监护人，不能移除最后一位成员。'
      ui.toast('至少保留一名主要监护人', 'warn')
      return
    }
  }
  const ok = await ui.confirm('确认将「' + g.name + '」从共同监护人中移除？移除后对方将不再显示在本机监护列表中。', '确认移除')
  if (!ok) return
  const remaining = guardians.value.filter(function (x) { return x.id !== g.id })
  if (!remaining.some(function (x) { return x.primary })) {
    guardianNotice.value = '至少保留一名主要监护人，无法移除。'
    ui.toast('至少保留一名主要监护人', 'warn')
    return
  }
  guardians.value = remaining
  persistGuardians()
  ui.toast('已从本机列表移除「' + g.name + '」（不改变真实授权）')
}

// ---- 邀请新成员：生成待接受邀请记录并本地持久化，支持撤销 ----
const inviteOpen = ref(false)
const inviteForm = reactive({ phone: '', relation: '共同监护人' })
const inviteErrors = ref<Record<string, string>>({})
const inviteTrigger = ref<HTMLElement | null>(null)
const inviteRelationOptions = ['共同监护人', '仅查看权限']

function openInvite(e?: Event) {
  if (e && e.currentTarget instanceof HTMLElement) inviteTrigger.value = e.currentTarget
  inviteForm.phone = ''
  inviteForm.relation = '共同监护人'
  inviteErrors.value = {}
  inviteOpen.value = true
}
function closeInvite() { inviteOpen.value = false }
watch(inviteOpen, function (open) {
  if (open) return
  nextTick(function () {
    const t = inviteTrigger.value
    if (t && t.isConnected) t.focus()
    inviteTrigger.value = null
  })
})
function submitInvite() {
  const e: Record<string, string> = {}
  const phone = inviteForm.phone.trim()
  if (!isValidMobile(phone)) e.phone = '请输入 11 位手机号（以 1 开头）'
  if (!inviteForm.relation) e.relation = '请选择成员关系'
  inviteErrors.value = e
  if (Object.keys(e).length > 0) return
  const masked = maskPhone(phone)
  if (invites.value.some(function (x) { return x.phoneMasked === masked && x.relation === inviteForm.relation })) {
    inviteErrors.value = { phone: '该手机号已有一条待接受的邀请，请等待对方接受或先撤销原邀请。' }
    return
  }
  const record: GuardianInvite = {
    id: newLocalId('inv'),
    phoneMasked: masked,
    relation: inviteForm.relation,
    createdAt: localTimeLabel(new Date()),
    status: '待接受'
  }
  invites.value = [record].concat(invites.value)
  persistInvites()
  inviteOpen.value = false
  ui.toast('邀请仅生成本机记录；家庭协作服务未接入，对方不会收到')
}
async function revokeInvite(inv: GuardianInvite) {
  const ok = await ui.confirm('确认撤销对 ' + inv.phoneMasked + ' 的' + inv.relation + '邀请？撤销后该邀请不再显示在待接受列表。', '撤销邀请')
  if (!ok) return
  invites.value = invites.value.filter(function (x) { return x.id !== inv.id })
  persistInvites()
  ui.toast('邀请已撤销')
}

// ---- 绑定新孩子弹窗（本地生成并校验 6 位验证码，5 分钟内有效）----
const bindOpen = ref(false)
const binding = ref(false)
const codeSending = ref(false)
const codeLeft = ref(0)
const codeRequestedNo = ref('')
const issuedCode = ref('')
const codeExpiresAt = ref(0)
const codeExpired = ref(false)
const codeHint = ref('')
const bindFormError = ref('')
const bindForm = reactive({ studentNo: '', code: '' })
const bindErrors = ref<Record<string, string>>({})
const bindHintText = computed(function () {
  return data.value && data.value.bindHint
    ? data.value.bindHint
    : '同一账号最多绑定 3 名子女；绑定后需学校或对方家长确认。'
})
const codeHintText = computed(function () {
  if (codeHint.value) return codeHint.value
  if (codeExpired.value) return '校验码已过期，请重新获取。'
  if (issuedCode.value) {
    const sec = Math.max(0, codeLeft.value)
    const mm = Math.floor(sec / 60)
    const ss = sec % 60
    return '本地校验码：' + issuedCode.value + '，5 分钟内有效（剩余 ' + mm + ':' + (ss < 10 ? '0' + ss : String(ss)) + '）'
  }
  return '验证码由本机生成并校验，仅用于本地体验；请先点击「获取校验码」。'
})
let bindTrigger: HTMLElement | null = null
let codeTimer: ReturnType<typeof setInterval> | null = null

function clearCodeTimer() {
  if (codeTimer) {
    clearInterval(codeTimer)
    codeTimer = null
  }
}
onBeforeUnmount(clearCodeTimer)

function resetCodeState() {
  clearCodeTimer()
  codeLeft.value = 0
  codeRequestedNo.value = ''
  issuedCode.value = ''
  codeExpiresAt.value = 0
  codeExpired.value = false
  codeHint.value = ''
}

function startCountdown(seconds: number) {
  clearCodeTimer()
  const total = Math.max(1, Math.min(600, Math.floor(seconds || 300)))
  codeLeft.value = total
  codeTimer = setInterval(function () {
    codeLeft.value -= 1
    if (codeLeft.value <= 0) {
      codeLeft.value = 0
      clearCodeTimer()
      issuedCode.value = ''
      codeExpiresAt.value = 0
      codeExpired.value = true
    }
  }, 1000)
}

function localStudentNoError(no: string): string {
  if (!no) return '请输入学生学号'
  if (!/^\d{8}$/.test(no)) return '学号应为 8 位数字'
  if (session.children.some(function (c) { return c.studentNo === no })) return '该学号已绑定，请勿重复绑定'
  if (session.pendingChildren.some(function (p) { return p.studentNo === no })) return '该学号已有待学校确认的绑定申请，请耐心等待'
  return ''
}

function openBind(e?: Event) {
  if (e && e.currentTarget instanceof HTMLElement) bindTrigger = e.currentTarget
  bindForm.studentNo = ''
  bindForm.code = ''
  bindErrors.value = {}
  bindFormError.value = ''
  resetCodeState()
  bindOpen.value = true
}
function closeBind() {
  if (binding.value || codeSending.value) return
  bindOpen.value = false
}
watch(bindOpen, function (open) {
  if (open) return
  clearCodeTimer()
  nextTick(function () {
    if (bindTrigger && bindTrigger.isConnected) bindTrigger.focus()
    bindTrigger = null
  })
})
watch(currentChildId, function () { bindOpen.value = false })

function onStudentNoInput() {
  bindErrors.value = { ...bindErrors.value, studentNo: '', code: '' }
  bindFormError.value = ''
  if (codeRequestedNo.value && codeRequestedNo.value !== bindForm.studentNo.trim()) resetCodeState()
}

async function requestCode() {
  if (codeSending.value || codeLeft.value > 0) return
  const no = bindForm.studentNo.trim()
  const err = localStudentNoError(no)
  if (err) {
    bindErrors.value = { ...bindErrors.value, studentNo: err }
    return
  }
  bindErrors.value = { ...bindErrors.value, studentNo: '', code: '' }
  bindFormError.value = ''
  codeSending.value = true
  try {
    const res = await apiPost<any>('/v1/bff/parent/children/code', { studentNo: no }, newIdempotencyKey())
    const d = res.data || {}
    const code = typeof d.code === 'string' ? d.code : ''
    if (!/^\d{6}$/.test(code)) throw new Error('missing-code')
    codeRequestedNo.value = no
    issuedCode.value = code
    codeExpired.value = false
    codeHint.value = ''
    const ttl = typeof d.ttl === 'number' ? d.ttl : 300
    codeExpiresAt.value = Date.now() + ttl * 1000
    startCountdown(ttl)
    ui.toast('本地校验码已生成，请在 5 分钟内输入')
  } catch (e: any) {
    bindErrors.value = { ...bindErrors.value, studentNo: e.userMessage || '校验码没能生成，请稍后再试一次。' }
  } finally {
    codeSending.value = false
  }
}

async function submitBind() {
  if (binding.value || codeSending.value) return
  const e: Record<string, string> = {}
  const no = bindForm.studentNo.trim()
  const code = bindForm.code.trim()
  const noErr = localStudentNoError(no)
  if (noErr) e.studentNo = noErr
  if (!codeRequestedNo.value || codeRequestedNo.value !== no) e.code = '请先获取校验码'
  else if (!issuedCode.value || codeExpired.value || Date.now() >= codeExpiresAt.value) e.code = '验证码已过期，请重新获取'
  else if (!/^\d{6}$/.test(code)) e.code = '请输入 6 位数字校验码'
  else if (code !== issuedCode.value) e.code = '校验码不正确，请核对后重试'
  bindErrors.value = e
  bindFormError.value = ''
  if (Object.keys(e).length > 0) return
  binding.value = true
  try {
    const res = await apiPost<any>('/v1/bff/parent/children/bind', {
      studentNo: no,
      code: code
    }, newIdempotencyKey())
    const pending = res.data
    const added = pending ? session.addPendingChild(pending) : false
    if (!added) {
      bindFormError.value = '这份绑定申请已在待确认列表中，请耐心等待学校确认。'
      return
    }
    ui.toast('已提交绑定申请，等待学校确认（当前查看的孩子不变）')
    bindOpen.value = false
    resetCodeState()
    if (currentChildId.value) reload()
  } catch (err: any) {
    const msg = err.userMessage || '这次绑定没能完成，请稍后再试一次。'
    if (msg.indexOf('验证码') >= 0 || msg.indexOf('校验码') >= 0) {
      bindErrors.value = { ...bindErrors.value, code: msg }
    } else {
      bindFormError.value = msg
    }
    ui.toast(msg, 'bad')
  } finally {
    binding.value = false
  }
}

defineOptions({ name: 'parent-child-ChildView' })
</script>

<template>
  <div>
    <PageHeader title="孩子管理" subtitle="管理已绑定的学生账号、学习权限与家庭成员" hero hero-theme="campus">
      <template #icon>
        <Icon name="sprout" :size="24" style="color: var(--color-primary)" />
      </template>
      <template #actions>
        <button class="btn btn-primary" type="button" @click="openBind">
          <Icon name="plus" :size="16" />绑定新孩子
        </button>
      </template>
    </PageHeader>

    <!-- 尚未确认孩子：统一空态，引导绑定；不显示其他孩子数据 -->
    <div v-if="noChild" class="card">
      <EmptyState title="还没有已确认的孩子" desc="绑定孩子并通过学校确认后，才能查看学情、课表与成长档案，并管理学习权限。当前不显示任何孩子数据。">
        <template #action>
          <button class="btn btn-primary" type="button" @click="openBind">绑定新孩子</button>
          <p class="hint" style="margin-top: 8px">提交绑定后需等待学校确认；待确认期间不会切换到该孩子。</p>
        </template>
      </EmptyState>
    </div>

    <template v-else>
      <!-- 加载：骨架屏 -->
      <div v-if="showSkeleton">
        <section class="grid grid-2">
          <div v-for="i in 2" :key="i" class="card"><div class="card-body"><div class="skeleton" style="height: 104px" /></div></div>
        </section>
        <section class="layout-main-side" style="margin-top: 16px">
          <div class="card"><div class="card-body"><div class="skeleton" style="height: 248px" /></div></div>
          <div class="card"><div class="card-body"><div class="skeleton" style="height: 248px" /></div></div>
        </section>
      </div>

      <!-- 错误 -->
      <AlertBar v-else-if="error" tone="bad" title="孩子管理信息没能加载出来">
        {{ error }}
        <template #ops>
          <button class="btn btn-sm" type="button" @click="reload">重新加载</button>
        </template>
      </AlertBar>

      <!-- 空态：控制台 empty 状态 -->
      <div v-else-if="isEmpty || !data" class="card">
        <EmptyState title="还没有绑定孩子" desc="绑定孩子后，可以查看学情、课表与成长档案，并管理学习权限。">
          <template #action>
            <button class="btn btn-primary" type="button" @click="openBind">绑定新孩子</button>
            <button class="btn" type="button" style="margin-left: 8px" @click="ui.setState('default')">回到默认状态</button>
          </template>
        </EmptyState>
      </div>

      <template v-else>
        <!-- 已确认孩子卡（只列已确认孩子，可切换、可编辑资料） -->
        <section class="grid grid-2">
          <div
            v-for="c in childrenView"
            :key="c.id"
            class="card"
            :class="{ 'is-current': c.id === currentChildId }"
          >
            <div class="card-body row row-start" style="gap: 16px">
              <span class="avatar avatar-lg">{{ c.avatar }}</span>
              <div class="grow child-main">
                <div class="row row-wrap" style="gap: 8px">
                  <b class="text-sm">{{ c.name }}</b>
                  <span v-if="c.id === currentChildId" class="tag tag-ok">当前正在查看</span>
                  <span v-else class="tag tag-outline">已确认</span>
                </div>
                <div class="hint num" style="margin-top: 4px">
                  {{ c.klass }} · 学号 <span class="num">{{ c.studentNo }}</span>
                </div>
                <div class="hint">{{ c.school }}</div>
              </div>
              <div class="col child-actions" style="gap: 8px">
                <span v-if="c.id === currentChildId" class="tag tag-ok child-current-tag">当前正在查看</span>
                <button
                  v-else
                  class="btn btn-sm"
                  type="button"
                  @click="switchChild(c.id)"
                >切换至该孩子</button>
                <button class="btn btn-sm" type="button" @click="openEditChild(c, $event)">
                  <Icon name="edit" :size="14" />编辑资料
                </button>
              </div>
            </div>
          </div>
        </section>

        <section class="layout-main-side" style="margin-top: 16px">
          <!-- 学习时间与权限管理 -->
          <div class="card">
            <div class="card-head">
              <Icon name="clock" :size="18" style="color: var(--color-primary)" />
              <h3>学习时间与权限管理</h3>
              <span class="hint" style="margin-left: auto">当前正在查看：{{ childName }}</span>
            </div>
            <div class="card-body">
              <div class="field field-no-label" style="margin-bottom: 8px">
                <div>
                  <div class="row row-between">
                    <label class="hint" for="cd-slider">每日最长学习时间</label>
                    <b class="num text-sm">当前：{{ form.maxHours }} 小时</b>
                  </div>
                  <input
                    id="cd-slider"
                    v-model.number="form.maxHours"
                    type="range"
                    class="slider"
                    :min="data.slider.min"
                    :max="data.slider.max"
                    :step="data.slider.step"
                    :disabled="saving"
                    :aria-valuetext="form.maxHours + ' 小时'"
                    @change="save"
                  />
                  <div class="slider-scale">
                    <span class="num">1h</span><span class="num">2h</span><span class="num">3h</span><span class="num">4h</span>
                  </div>
                  <p class="hint">超出后自动锁定学习应用{{ saving ? '（正在保存…）' : '' }}</p>
                </div>
              </div>

              <label class="toggle-row">
                <span class="txt">
                  <b class="text-sm">夜间禁用时段</b>
                  <small class="hint num">{{ data.settings.nightWindow }}</small>
                </span>
                <span class="toggle"><input v-model="form.nightOff" type="checkbox" :disabled="saving" aria-label="夜间禁用时段" @change="save" /><i /></span>
              </label>
              <label class="toggle-row">
                <span class="txt">
                  <b class="text-sm">社区发帖与互动权限</b>
                  <small class="hint">允许在同伴社区发帖、评论与点赞</small>
                </span>
                <span class="toggle"><input v-model="form.community" type="checkbox" :disabled="saving" aria-label="社区发帖与互动权限" @change="save" /><i /></span>
              </label>
              <label class="toggle-row">
                <span class="txt">
                  <b class="text-sm">游戏与娱乐功能限制</b>
                  <small class="hint">限制非教育类娱乐应用的使用</small>
                </span>
                <span class="toggle"><input v-model="form.gameLimit" type="checkbox" :disabled="saving" aria-label="游戏与娱乐功能限制" @change="save" /><i /></span>
              </label>

              <AlertBar tone="info" style="margin-top: 8px">{{ data.scopeNote }}</AlertBar>
            </div>
          </div>

          <!-- 家庭共同监护人 -->
          <div class="card">
            <div class="card-head">
              <Icon name="users" :size="18" style="color: var(--color-primary)" />
              <h3>家庭共同监护人</h3>
              <span class="tag tag-outline num" style="margin-left: auto">{{ guardians.length }} 位成员</span>
            </div>
            <AlertBar tone="warn" style="margin: 0 16px 12px">本机演示：共同监护人编辑、主要监护人设置与邀请仅保存在此浏览器，不会改变真实授权，也不会通知其他家长。</AlertBar>
            <AlertBar v-if="guardianNotice" tone="warn" title="需要保留主要监护人" style="margin: 0 16px 12px">
              {{ guardianNotice }}
            </AlertBar>
            <div class="card-body card-body-flush">
              <div v-if="guardians.length === 0">
                <EmptyState title="还没有共同监护人" desc="家庭协作服务尚未接入；以下邀请仅为本机记录，不会通知对方。">
                  <template #action>
                    <button class="btn btn-sm" type="button" @click="openInvite">邀请新成员</button>
                  </template>
                </EmptyState>
              </div>
              <div v-for="g in guardians" :key="g.id" class="list-item guardian-row">
                <span class="avatar">{{ g.avatar }}</span>
                <div class="li-main guardian-main">
                  <div class="row row-wrap" style="gap: 8px">
                    <b class="text-sm">{{ g.name }}</b>
                    <span class="tag" :class="'tag-' + g.roleTone">{{ g.role }}</span>
                    <span v-if="g.primary" class="tag tag-solid">主要监护人</span>
                  </div>
                  <div class="li-sub num">{{ g.phone || '未填写手机号' }}</div>
                </div>
                <div class="guardian-actions">
                  <button class="btn btn-sm" type="button" @click="openEditGuardian(g, $event)">编辑</button>
                  <button v-if="!g.primary" class="btn btn-sm" type="button" @click="setPrimaryGuardian(g)">设为主要监护人</button>
                  <button class="btn btn-sm btn-danger" type="button" @click="removeGuardian(g)">移除</button>
                </div>
              </div>
            </div>
            <!-- 待接受邀请列表：本地持久化，可撤销 -->
            <div v-if="invites.length" class="invites-block">
              <div class="invites-head">
                <b class="text-sm">待接受的邀请</b>
                <span class="tag tag-info num">{{ invites.length }} 条</span>
              </div>
              <div v-for="inv in invites" :key="inv.id" class="list-item invite-row">
                <span class="avatar"><Icon name="mail" :size="16" /></span>
                <div class="li-main">
                  <div class="row row-wrap" style="gap: 8px">
                    <b class="text-sm num">{{ inv.phoneMasked }}</b>
                    <span class="tag tag-outline">{{ inv.relation }}</span>
                    <span class="tag tag-warn">待接受</span>
                  </div>
                  <div class="li-sub num">邀请时间：{{ inv.createdAt }}</div>
                </div>
                <div class="guardian-actions">
                  <button class="btn btn-sm" type="button" @click="revokeInvite(inv)">撤销邀请</button>
                </div>
              </div>
            </div>
            <div class="card-foot" style="justify-content: center">
              <button class="hint link-btn" type="button" @click="openInvite">+ 邀请新成员共同监护</button>
            </div>
          </div>
        </section>
      </template>
    </template>

    <!-- 待学校确认：单列分组，不可切换，不影响当前正在查看的孩子 -->
    <section v-if="session.pendingChildren.length" class="card pending-card" style="margin-top: 16px" aria-labelledby="cv-pending-title">
      <div class="card-head">
        <Icon name="clock" :size="18" style="color: var(--color-warn)" />
        <h3 id="cv-pending-title">待学校确认</h3>
        <span class="tag tag-warn num" style="margin-left: auto">{{ session.pendingChildren.length }} 位</span>
      </div>
      <div class="card-body">
        <p class="hint" style="margin-bottom: 8px">以下孩子已提交绑定申请，学校确认后才能查看数据；确认前不会切换到该孩子，当前正在查看的孩子保持不变。</p>
        <div v-for="p in session.pendingChildren" :key="p.id" class="pending-row">
          <span class="avatar">{{ p.avatar }}</span>
          <div class="grow" style="min-width: 0">
            <div class="row row-wrap" style="gap: 8px">
              <b class="text-sm">{{ p.name }}</b>
              <span class="tag tag-warn">待学校确认</span>
            </div>
            <div class="hint num" style="margin-top: 4px">学号 {{ p.studentNo }} · 等待学校确认，确认后可切换查看</div>
          </div>
          <span class="tag tag-outline">等待确认</span>
        </div>
      </div>
    </section>

    <!-- 编辑孩子资料 -->
    <Modal :open="childEditOpen" title="编辑孩子资料" size="sm" @close="closeEditChild">
      <div class="field">
        <label for="cd-edit-name">姓名</label>
        <div class="field-stack">
          <input
            id="cd-edit-name"
            v-model="childEditForm.name"
            class="input"
            type="text"
            maxlength="20"
            :class="{ 'is-error': childEditErrors.name }"
            :aria-invalid="!!childEditErrors.name"
            :aria-describedby="childEditErrors.name ? 'cd-edit-name-err' : undefined"
            @input="childEditErrors = { ...childEditErrors, name: '' }"
          />
          <p v-if="childEditErrors.name" id="cd-edit-name-err" class="field-error">{{ childEditErrors.name }}</p>
        </div>
      </div>
      <div class="field">
        <label for="cd-edit-school">学校</label>
        <div class="field-stack">
          <input
            id="cd-edit-school"
            v-model="childEditForm.school"
            class="input"
            type="text"
            maxlength="30"
            :class="{ 'is-error': childEditErrors.school }"
            :aria-invalid="!!childEditErrors.school"
            :aria-describedby="childEditErrors.school ? 'cd-edit-school-err' : undefined"
            @input="childEditErrors = { ...childEditErrors, school: '' }"
          />
          <p v-if="childEditErrors.school" id="cd-edit-school-err" class="field-error">{{ childEditErrors.school }}</p>
        </div>
      </div>
      <div class="field">
        <label for="cd-edit-klass">班级</label>
        <div class="field-stack">
          <input
            id="cd-edit-klass"
            v-model="childEditForm.klass"
            class="input"
            type="text"
            maxlength="30"
            :class="{ 'is-error': childEditErrors.klass }"
            :aria-invalid="!!childEditErrors.klass"
            :aria-describedby="childEditErrors.klass ? 'cd-edit-klass-err' : undefined"
            @input="childEditErrors = { ...childEditErrors, klass: '' }"
          />
          <p v-if="childEditErrors.klass" id="cd-edit-klass-err" class="field-error">{{ childEditErrors.klass }}</p>
        </div>
      </div>
      <div class="field">
        <label for="cd-edit-no">学号</label>
        <div class="field-stack">
          <input id="cd-edit-no" :value="childEditForm.studentNo" class="input num" type="text" readonly aria-readonly="true" />
          <p class="hint">学号由学校学籍信息确认，不支持在此修改。</p>
        </div>
      </div>
      <template #foot>
        <button class="btn" type="button" @click="closeEditChild">取消</button>
        <button class="btn btn-primary" type="button" @click="saveEditChild">保存资料</button>
      </template>
    </Modal>

    <!-- 编辑监护人 -->
    <Modal :open="guardianEditOpen" title="编辑监护人" size="sm" @close="closeGuardianEdit">
      <div class="field">
        <label for="cd-g-name">姓名</label>
        <div class="field-stack">
          <input
            id="cd-g-name"
            v-model="guardianForm.name"
            class="input"
            type="text"
            maxlength="20"
            :class="{ 'is-error': guardianErrors.name }"
            :aria-invalid="!!guardianErrors.name"
            :aria-describedby="guardianErrors.name ? 'cd-g-name-err' : undefined"
            @input="guardianErrors = { ...guardianErrors, name: '' }"
          />
          <p v-if="guardianErrors.name" id="cd-g-name-err" class="field-error">{{ guardianErrors.name }}</p>
        </div>
      </div>
      <div class="field">
        <label for="cd-g-relation">关系</label>
        <div class="field-stack">
          <select
            id="cd-g-relation"
            v-model="guardianForm.relation"
            class="select"
            :class="{ 'is-error': guardianErrors.relation }"
            :aria-invalid="!!guardianErrors.relation"
            :aria-describedby="guardianErrors.relation ? 'cd-g-relation-err' : undefined"
            @change="guardianErrors = { ...guardianErrors, relation: '' }"
          >
            <option value="primary">主要监护人</option>
            <option value="co">共同监护人</option>
            <option value="view">仅查看权限</option>
          </select>
          <p v-if="guardianErrors.relation" id="cd-g-relation-err" class="field-error">{{ guardianErrors.relation }}</p>
        </div>
      </div>
      <div class="field">
        <label for="cd-g-phone">手机号</label>
        <div class="field-stack">
          <input
            id="cd-g-phone"
            v-model="guardianForm.phone"
            class="input num"
            type="tel"
            inputmode="numeric"
            maxlength="11"
            placeholder="输入新的 11 位手机号可修改"
            :class="{ 'is-error': guardianErrors.phone }"
            :aria-invalid="!!guardianErrors.phone"
            :aria-describedby="guardianErrors.phone ? 'cd-g-phone-err' : 'cd-g-phone-hint'"
            @input="guardianErrors = { ...guardianErrors, phone: '' }"
          />
          <p v-if="guardianErrors.phone" id="cd-g-phone-err" class="field-error">{{ guardianErrors.phone }}</p>
          <p v-else id="cd-g-phone-hint" class="hint">留空则保留当前手机号；新手机号保存后会脱敏展示。</p>
        </div>
      </div>
      <template #foot>
        <button class="btn" type="button" @click="closeGuardianEdit">取消</button>
        <button class="btn btn-primary" type="button" @click="saveGuardian">保存修改</button>
      </template>
    </Modal>

    <!-- 邀请新成员 -->
    <Modal :open="inviteOpen" title="邀请新成员共同监护" size="sm" @close="closeInvite">
      <div class="field">
        <label for="cd-inv-phone">手机号</label>
        <div class="field-stack">
          <input
            id="cd-inv-phone"
            v-model="inviteForm.phone"
            class="input num"
            type="tel"
            inputmode="numeric"
            maxlength="11"
            placeholder="请输入 11 位手机号"
            :class="{ 'is-error': inviteErrors.phone }"
            :aria-invalid="!!inviteErrors.phone"
            :aria-describedby="inviteErrors.phone ? 'cd-inv-phone-err' : 'cd-inv-phone-hint'"
            @input="inviteErrors = { ...inviteErrors, phone: '' }"
          />
          <p v-if="inviteErrors.phone" id="cd-inv-phone-err" class="field-error">{{ inviteErrors.phone }}</p>
          <p v-else id="cd-inv-phone-hint" class="hint">邀请会生成一条待接受记录并保存在本机，对方接受后加入共同监护人。</p>
        </div>
      </div>
      <div class="field">
        <label for="cd-inv-relation">关系</label>
        <div class="field-stack">
          <select id="cd-inv-relation" v-model="inviteForm.relation" class="select">
            <option v-for="r in inviteRelationOptions" :key="r" :value="r">{{ r }}</option>
          </select>
          <p v-if="inviteErrors.relation" class="field-error">{{ inviteErrors.relation }}</p>
        </div>
      </div>
      <template #foot>
        <button class="btn" type="button" @click="closeInvite">取消</button>
        <button class="btn btn-primary" type="button" @click="submitInvite">生成邀请</button>
      </template>
    </Modal>

    <!-- 绑定新孩子 -->
    <Modal :open="bindOpen" title="绑定新孩子" size="sm" @close="closeBind">
      <AlertBar v-if="bindFormError" tone="bad" title="绑定没有完成" style="margin-bottom: 16px">
        {{ bindFormError }}
      </AlertBar>
      <div class="field">
        <label for="cd-bind-no">学生学号</label>
        <div class="field-stack">
          <input
            id="cd-bind-no"
            v-model="bindForm.studentNo"
            class="input num"
            inputmode="numeric"
            maxlength="8"
            placeholder="请输入 8 位学生学号，如 20260702"
            :disabled="binding"
            :class="{ 'is-error': bindErrors.studentNo }"
            :aria-invalid="!!bindErrors.studentNo"
            :aria-describedby="bindErrors.studentNo ? 'cd-bind-no-err' : 'cd-bind-no-hint'"
            @input="onStudentNoInput"
          />
          <p v-if="bindErrors.studentNo" id="cd-bind-no-err" class="field-error">{{ bindErrors.studentNo }}</p>
          <p v-else id="cd-bind-no-hint" class="hint">学号应为 8 位数字，且不能是已绑定或待确认的孩子。</p>
        </div>
      </div>
      <div class="field">
        <label for="cd-bind-code">校验码</label>
        <div class="field-stack">
          <div class="input-group">
            <input
              id="cd-bind-code"
              v-model="bindForm.code"
              class="input num"
              inputmode="numeric"
              maxlength="6"
              placeholder="6 位数字校验码"
              :disabled="binding"
              :class="{ 'is-error': bindErrors.code }"
              :aria-invalid="!!bindErrors.code"
              :aria-describedby="bindErrors.code ? 'cd-bind-code-err' : 'cd-bind-code-hint'"
              @input="bindErrors = { ...bindErrors, code: '' }; bindFormError = ''"
            />
            <button class="btn" type="button" :disabled="codeSending || codeLeft > 0 || binding" @click="requestCode">
              {{ codeSending ? '生成中…' : codeLeft > 0 ? codeLeft + ' 秒后可重发' : (codeRequestedNo ? '重新获取校验码' : '获取校验码') }}
            </button>
          </div>
          <p v-if="bindErrors.code" id="cd-bind-code-err" class="field-error">{{ bindErrors.code }}</p>
          <p id="cd-bind-code-hint" class="hint code-hint" role="status">{{ codeHintText }}</p>
        </div>
      </div>
      <p class="hint num">{{ bindHintText }}</p>
      <template #foot>
        <button class="btn" type="button" :disabled="binding || codeSending" @click="closeBind">取消</button>
        <button class="btn btn-primary" type="button" :disabled="binding || codeSending" @click="submitBind">
          {{ binding ? '正在绑定…' : '绑定' }}
        </button>
      </template>
    </Modal>
  </div>
</template>

<style scoped>
/* 当前查看的孩子卡描边强调；开关行与滑块刻度同 G-08 */
.is-current { border-color: var(--color-primary); }
/* Tailwind 同名的 .list-item 显示工具类会压过 main.css 的组件规则：本页作用域内恢复行布局 */
.list-item { display: flex; }
.guardian-row { align-items: center; gap: 12px; flex-wrap: wrap; }
.guardian-main { min-width: 140px; }
.guardian-actions { display: flex; flex-wrap: wrap; gap: 8px; margin-left: auto; }
.guardian-actions .btn, .child-actions .btn, .link-btn { min-height: 44px; }
.child-main { min-width: 140px; }
.child-actions { align-items: stretch; }
.child-current-tag { height: 32px; justify-content: center; }
.invites-block { border-top: 1px solid var(--color-line); padding: 12px 16px; }
.invites-head { display: flex; align-items: center; gap: 8px; margin-bottom: 8px; }
.invite-row { align-items: center; gap: 12px; padding: 10px 0; flex-wrap: wrap; }
.invite-row + .invite-row { border-top: 1px solid var(--color-line); }
.invite-row .li-main { min-width: 140px; }
.toggle-row {
  display: flex; align-items: center; justify-content: space-between; gap: 16px;
  padding: 12px 0; border-top: 1px solid var(--color-line); cursor: pointer;
}
.toggle-row .txt { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.slider-scale { display: flex; justify-content: space-between; }
.slider-scale span { font-size: 12px; color: var(--color-muted); }
/* 底部文字入口按钮化：保留 hint 外观并支持键盘聚焦 */
.link-btn { background: none; border: 0; padding: 0 8px; cursor: pointer; display: inline-flex; align-items: center; }
.link-btn:hover { color: var(--color-primary); }
/* 待学校确认分组：与已确认孩子卡视觉区分，窄屏纵向排布不挤压 */
.pending-card { border-color: color-mix(in srgb, var(--color-warn) 30%, var(--color-line)); }
.pending-row { display: flex; align-items: center; gap: 16px; padding: 12px 0; border-top: 1px solid var(--color-line); }
.pending-row:first-of-type { border-top: 0; padding-top: 0; }
.pending-row .btn { flex-shrink: 0; }
.code-hint { color: var(--color-ink-2); font-weight: 500; overflow-wrap: anywhere; }
/* 弹窗内错误提示与字段间距 */
.field + .field { margin-top: 16px; }
@media (max-width: 768px) {
  .guardian-row { align-items: flex-start; }
  .guardian-actions { width: 100%; margin-left: 0; }
  .pending-row { flex-wrap: wrap; }
  .pending-row .btn { width: 100%; }
  .invite-row .guardian-actions { width: 100%; }
}
</style>
