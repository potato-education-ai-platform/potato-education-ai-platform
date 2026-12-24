<script setup lang="ts">
import { computed, nextTick, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { homeForRole, isAuthRole, type AuthRole } from '@/data/accounts'
import { authProvider, loadSessionContext, type AuthField, type AuthOpResult } from '@/api/auth'
import { safeRedirectForRole } from '@/utils/authRedirect'
import { validateNewPassword } from '@/utils/passwordRules'
import { useSession } from '@/stores/session'
import { useUi } from '@/stores/ui'
import BrandMark from '@/components/art/BrandMark.vue'
import Icon from '@/components/common/Icon.vue'
import '@/styles/login.css'

// 演示标注仅在演示 / 开发构建显示；正式构建不包含演示账号与本地存储说明。
const demoMode = __DEMO_MODE__

const route = useRoute()
const router = useRouter()
const ui = useUi()
const session = useSession()

const roleOptions: { key: AuthRole; label: string; title: string; icon: string; placeholder: string }[] = [
  { key: 'student', label: '学生端', title: '学生账号', icon: 'graduation', placeholder: '学号或学生账号' },
  { key: 'teacher', label: '教师端', title: '教师账号', icon: 'presentation', placeholder: '工号或教师账号' },
  { key: 'parent', label: '家长端', title: '家长账号', icon: 'heart', placeholder: '手机号或家长账号' },
  { key: 'admin', label: '管理后台', title: '管理员账号', icon: 'shield-check', placeholder: '管理员账号' }
]

const isFirst = computed(function () { return route.query.first === '1' })
const fromAccount = computed(function () { return route.query.from === 'account' && !isFirst.value })
const role = computed<AuthRole>(function () {
  const raw = route.query.role
  return typeof raw === 'string' && isAuthRole(raw) ? raw : 'student'
})
const current = computed(function () { return roleOptions.find(function (r) { return r.key === role.value }) || roleOptions[0] })
const canFirstSetup = computed(function () { return isFirst.value && !session.authedRole && session.pendingSetupRole === role.value })
const canManageAccount = computed(function () { return fromAccount.value && session.authedRole === role.value })
const allowed = computed(function () { return canFirstSetup.value || canManageAccount.value })
const pageTitle = computed(function () {
  if (!allowed.value) return '需要先验证身份'
  return isFirst.value ? '首次登录设置密码' : fromAccount.value ? '账号与安全设置' : current.value.title + '初始设置'
})
// 顶部返回链接与阻断卡按钮共用：已登录回自己的工作台，未登录回带角色 query 的登录页。
const backLabel = computed(function () { return session.authedRole ? '返回工作台' : '返回登录' })
const backTo = computed(function () {
  if (canManageAccount.value) return homeForRole(role.value)
  if (session.authedRole) return homeForRole(session.authedRole)
  return { path: '/login', query: { role: role.value } }
})
const lead = computed(function () {
  if (!allowed.value) return '此页面仅对已通过登录验证的用户开放。'
  if (isFirst.value) return '已通过初始密码验证，请设置你以后使用的登录账号、显示名称和新的登录密码；保存后将自动进入对应工作台，原初始密码立即失效。'
  if (fromAccount.value) return '在这里修改登录账号、显示名称或登录密码；保存后立即生效并返回工作台。账号留空表示保持当前账号，密码留空表示保持原密码不变。'
  return '此页面仅对已通过登录验证的用户开放。'
})

// 资料加载失败/缺 name 时的显示名兜底：仅当前角色已确认登录时用 session.user，避免未登录回退到学生显示名。
function displayNameFallback(forRole: AuthRole): string {
  if (session.authedRole === forRole) return session.user.name || ''
  return session.users[forRole]?.name || ''
}

function demoAccountFor(r: AuthRole) {
  if (!demoMode) return null
  return authProvider.demoAccounts.find(function (a) { return a.role === r }) || null
}
const demoCurrentAccount = computed(function () { return demoAccountFor(role.value) })
const accountPlaceholder = computed(function () {
  const base = current.value.placeholder
  if (!demoMode) return base
  const demo = demoCurrentAccount.value
  return demo ? base + '，如 ' + demo.account : base
})

const account = ref('')
const name = ref('')
const password = ref('')
const confirmPassword = ref('')
const currentPassword = ref('')
const fieldErrors = reactive<{ account: string; name: string; password: string; confirmPassword: string }>({
  account: '', name: '', password: '', confirmPassword: ''
})
// 账号留空说明仅在账号设置页（from=account 且非首次）出现；首次登录设置仍必须填写新账号。
const accountDescribedBy = computed(function () {
  const ids: string[] = []
  if (!isFirst.value) ids.push('setup-account-hint')
  if (fieldErrors.account) ids.push('setup-account-error')
  ids.push('setup-status')
  return ids.join(' ')
})
const formError = ref('')
const saving = ref(false)
const submitLabel = computed(function () { return saving.value ? '保存中…' : isFirst.value ? '保存并进入工作台' : '保存账号设置' })

const accountInput = ref<HTMLInputElement | null>(null)
const nameInput = ref<HTMLInputElement | null>(null)
const passwordInput = ref<HTMLInputElement | null>(null)
const confirmInput = ref<HTMLInputElement | null>(null)

type FieldKey = 'account' | 'name' | 'password' | 'confirmPassword'

function clearErrors() {
  fieldErrors.account = ''
  fieldErrors.name = ''
  fieldErrors.password = ''
  fieldErrors.confirmPassword = ''
  formError.value = ''
}

function focusField(field: FieldKey) {
  nextTick(function () {
    const el = field === 'account' ? accountInput.value : field === 'name' ? nameInput.value : field === 'password' ? passwordInput.value : confirmInput.value
    if (el && !el.disabled) el.focus()
  })
}

function applyFieldError(field: AuthField | undefined, message: string) {
  if (field === 'account') { fieldErrors.account = message; focusField('account') }
  else if (field === 'name') { fieldErrors.name = message; focusField('name') }
  else if (field === 'password') { fieldErrors.password = message; focusField('password') }
  else if (field === 'confirm') { fieldErrors.confirmPassword = message; focusField('confirmPassword') }
  else formError.value = message
}

watch([role, allowed, isFirst], async function ([next, ok]) {
  clearErrors()
  password.value = ''
  confirmPassword.value = ''
  currentPassword.value = ''
  if (!ok) { account.value = ''; name.value = ''; return }
  if (__DEMO_MODE__) {
    let saved: { account: string; name: string } | null = null
    try {
      const localAuth = await import('@/utils/localAuth')
      saved = await localAuth.readLocalAccount(next)
    } catch (e) {
      saved = null
    }
    if (role.value !== next || !allowed.value) return
    account.value = saved ? saved.account : ''
    name.value = saved ? saved.name : ''
    return
  }
  const firstRun = isFirst.value
  // 先用当前会话同步预填，避免加载资料期间清空/闪烁；首次设密仍必须新填账号。
  account.value = firstRun ? '' : session.account
  name.value = displayNameFallback(next)
  let displayName = ''
  let profileAccount = ''
  try {
    const profile = await authProvider.fetchProfile(next)
    if (profile && profile.name) displayName = profile.name
    if (profile && typeof profile.account === 'string' && profile.account) profileAccount = profile.account
  } catch (e) { /* 忽略资料加载失败，使用当前会话显示名 */ }
  if (role.value !== next || !allowed.value || isFirst.value !== firstRun) return
  // 首次设密必须重新填写账号；账号设置页优先用当前登录账号预填（不再清空），再退回服务端资料。
  if (!firstRun && !session.account && profileAccount && !account.value) account.value = profileAccount
  if (displayName) name.value = displayName
  else if (!name.value) name.value = displayNameFallback(next)
}, { immediate: true })

let submitLock = false

async function submit() {
  if (saving.value || submitLock || !allowed.value) return
  submitLock = true
  clearErrors()
  const nextRole = role.value
  const firstNow = isFirst.value
  try {
    const acc = account.value.trim()
    const display = name.value.trim()
    const changingPassword = password.value.length > 0 || confirmPassword.value.length > 0
    const needPassword = firstNow || changingPassword
    // 整合线真实后端修改密码需要当前密码；首次设密与仅改资料不要求。
    if (!firstNow && changingPassword && !currentPassword.value) {
      formError.value = '修改登录密码时请输入当前密码。'
      return
    }
    let firstBad: FieldKey | '' = ''

    // D-19：账号设置页（from=account 且非 first=1）账号留空表示保持当前账号；非空时仍校验 3-40 且不含空格。首次设置仍必填。
    if (acc.length > 0 || firstNow) {
      if (acc.length < 3) { fieldErrors.account = '账号至少需要 3 个字符。'; firstBad = firstBad || 'account' }
      else if (acc.length > 40) { fieldErrors.account = '账号不能超过 40 个字符。'; firstBad = firstBad || 'account' }
      else if (/\s/.test(acc)) { fieldErrors.account = '账号不能包含空格。'; firstBad = firstBad || 'account' }
    }
    if (!display) { fieldErrors.name = '请填写姓名或显示名称。'; firstBad = firstBad || 'name' }
    else if (display.length > 30) { fieldErrors.name = '显示名称不能超过 30 个字符。'; firstBad = firstBad || 'name' }
    if (needPassword) {
      const pwErr = await validateNewPassword(password.value, confirmPassword.value)
      if (role.value !== nextRole || !allowed.value || isFirst.value !== firstNow) return
      if (pwErr) {
        if (pwErr.field === 'confirm') {
          fieldErrors.confirmPassword = pwErr.message
          firstBad = firstBad || 'confirmPassword'
        } else {
          fieldErrors.password = pwErr.message
          firstBad = firstBad || 'password'
        }
      }
    }
    if (firstBad) { focusField(firstBad); return }

    const option = current.value
    saving.value = true
    let op: AuthOpResult
    if (firstNow) {
      op = await authProvider.changePassword(nextRole, { account: acc, name: display, password: password.value, confirmPassword: confirmPassword.value })
    } else if (changingPassword) {
      op = await authProvider.updateAccount(nextRole, { account: acc, name: display, password: password.value, confirmPassword: confirmPassword.value, currentPassword: currentPassword.value })
    } else {
      op = await authProvider.updateAccount(nextRole, { account: acc, name: display })
    }
    if (role.value !== nextRole || isFirst.value !== firstNow) return
    if (!op.ok) {
      applyFieldError(op.field, op.message || '保存失败，请稍后重试。')
      return
    }
    session.setDisplayName(nextRole, display)
    if (firstNow) {
      await loadSessionContext(nextRole)
      session.signIn(nextRole, acc)
      ui.toast('新密码已保存，正在进入' + option.label + '工作台')
      await router.replace(safeRedirectForRole(route.query.redirect, nextRole))
    } else {
      // 账号留空沿用当前登录账号：不用空值覆盖 session.account（setAccount('') 会清空预填账号）。
      if (acc) session.setAccount(acc)
      await router.replace(safeRedirectForRole(route.query.redirect, nextRole))
      ui.toast('账号与安全设置已保存')
    }
  } catch (e) {
    formError.value = demoMode ? '保存失败，请确认浏览器允许本地存储且空间充足后重试。' : '保存失败，请稍后重试。'
  } finally {
    saving.value = false
    submitLock = false
  }
}

defineOptions({ name: 'common-view-AccountSetupView' })
</script>

<template>
  <div class="setup-page">
    <header class="setup-top">
      <router-link class="setup-brand" to="/">
        <BrandMark :size="36" /><span><strong>马铃薯教育</strong><small>K12 智慧学习平台</small></span>
      </router-link>
      <router-link class="setup-back" :to="backTo"><Icon name="arrow-l" :size="16" />{{ backLabel }}</router-link>
    </header>

    <main class="setup-main">
      <section class="setup-intro" aria-labelledby="setup-title">
        <p class="setup-kicker"><span class="setup-dot" aria-hidden="true"></span>{{ isFirst ? 'FIRST-TIME SECURITY' : 'ACCOUNT SECURITY' }}</p>
        <h1 id="setup-title">{{ pageTitle }}</h1>
        <p class="setup-lead">{{ lead }}</p>
        <ol v-if="allowed" class="setup-steps">
          <li><span class="num">01</span><div><b>{{ current.label }}账号</b><small>{{ isFirst ? '首次设置必须填写新的登录账号' : '账号留空表示保持当前账号' }}</small></div></li>
          <li><span class="num">02</span><div><b>{{ isFirst ? '设置登录密码' : '按需更新密码' }}</b><small>{{ isFirst ? '至少 6 位，不得与内置初始密码相同，保存后原初始密码失效' : '密码留空表示保持原密码不变；新密码不得与内置初始密码相同' }}</small></div></li>
          <li><span class="num">03</span><div><b>{{ isFirst ? '自动进入工作台' : '保存后返回工作台' }}</b><small>切换账号需先退出登录再重新验证</small></div></li>
        </ol>
      </section>

      <section v-if="allowed" class="setup-card" aria-label="账号安全设置表单">
        <div class="setup-head">
          <span class="setup-head-icon"><Icon :name="current.icon" :size="24" /></span>
          <div><p>{{ current.label }}</p><h2>{{ pageTitle }}</h2></div>
        </div>

        <p v-if="isFirst" class="setup-first-tip"><Icon name="shield-check" :size="16" /><span>首次登录：请设置新的登录密码。保存后原初始密码失效，并自动进入{{ current.label }}工作台。</span></p>
        <p v-if="isFirst && demoMode && demoCurrentAccount" class="setup-admin-tip"><Icon name="info" :size="16" /><span>当前体验账号 <b>{{ demoCurrentAccount.account }}</b>；保存后将改用你在这里设置的账号与密码登录。</span></p>
        <p v-else-if="isFirst && !demoMode" class="setup-admin-tip"><Icon name="info" :size="16" /><span>保存后将使用你在这里设置的账号与密码登录，后续账号变更由学校统一认证服务管理。</span></p>
        <p v-else-if="fromAccount" class="setup-admin-tip"><Icon name="shield-check" :size="16" /><span v-if="demoMode">当前登录：<b>{{ current.label }}</b>。修改账号后，下次登录请使用新的账号；已登录会话仅在本标签页有效。</span><span v-else>当前登录：<b>{{ current.label }}</b>。修改后下次登录请使用新的账号信息。</span></p>

        <form class="setup-form" novalidate @submit.prevent="submit">
          <div class="setup-field">
            <label for="setup-account">{{ current.title }}</label>
            <input id="setup-account" ref="accountInput" v-model="account" type="text" name="account" autocomplete="username" autocapitalize="none" spellcheck="false" :placeholder="accountPlaceholder" maxlength="40" :disabled="saving" :aria-invalid="!!fieldErrors.account" :aria-describedby="accountDescribedBy" />
            <p v-if="!isFirst" id="setup-account-hint" class="setup-field-hint">账号留空表示保持当前账号；如需更换，请填写 3-40 个字符且不含空格的登录账号。</p>
            <p v-if="fieldErrors.account" id="setup-account-error" class="setup-field-error" role="alert"><Icon name="alert-triangle" :size="14" />{{ fieldErrors.account }}</p>
          </div>
          <div class="setup-field">
            <label for="setup-name">姓名 / 显示名称</label>
            <input id="setup-name" ref="nameInput" v-model="name" type="text" name="name" autocomplete="name" placeholder="登录后在工作台显示" maxlength="30" :disabled="saving" :aria-invalid="!!fieldErrors.name" :aria-describedby="fieldErrors.name ? 'setup-name-error setup-status' : 'setup-status'" />
            <p v-if="fieldErrors.name" id="setup-name-error" class="setup-field-error" role="alert"><Icon name="alert-triangle" :size="14" />{{ fieldErrors.name }}</p>
          </div>
          <div v-if="fromAccount" class="setup-field">
            <label for="setup-current-password">当前登录密码（修改密码时必填）</label>
            <input id="setup-current-password" v-model="currentPassword" type="password" name="current-password" autocomplete="current-password" placeholder="只修改姓名/账号时留空" maxlength="64" :disabled="saving" />
          </div>
          <div class="setup-two">
            <div class="setup-field">
              <label for="setup-password">{{ isFirst ? '新的登录密码' : '新登录密码（可选）' }}</label>
              <input id="setup-password" ref="passwordInput" v-model="password" type="password" name="new-password" autocomplete="new-password" :placeholder="isFirst ? '至少 6 位，不能与初始密码相同' : '留空则保持原密码'" maxlength="64" :disabled="saving" :aria-invalid="!!fieldErrors.password" :aria-describedby="fieldErrors.password ? 'setup-password-error setup-status' : 'setup-status'" />
              <p v-if="fieldErrors.password" id="setup-password-error" class="setup-field-error" role="alert"><Icon name="alert-triangle" :size="14" />{{ fieldErrors.password }}</p>
            </div>
            <div class="setup-field">
              <label for="setup-confirm">确认新密码</label>
              <input id="setup-confirm" ref="confirmInput" v-model="confirmPassword" type="password" name="confirm-password" autocomplete="new-password" :placeholder="isFirst ? '再次输入新密码' : '留空则保持原密码'" maxlength="64" :disabled="saving" :aria-invalid="!!fieldErrors.confirmPassword" :aria-describedby="fieldErrors.confirmPassword ? 'setup-confirm-error setup-status' : 'setup-status'" />
              <p v-if="fieldErrors.confirmPassword" id="setup-confirm-error" class="setup-field-error" role="alert"><Icon name="alert-triangle" :size="14" />{{ fieldErrors.confirmPassword }}</p>
            </div>
          </div>
          <div id="setup-status" class="setup-status" aria-live="polite">
            <p v-if="formError" class="setup-error" role="alert"><Icon name="alert-triangle" :size="16" />{{ formError }}</p>
          </div>
          <button id="setup-submit" class="btn btn-primary setup-submit" type="submit" :disabled="saving" :aria-busy="saving">
            {{ submitLabel }}<Icon v-if="!saving" name="arrow-r" :size="16" />
          </button>
        </form>

        <p class="setup-note"><Icon name="info" :size="16" /><span v-if="demoMode">账号与密码摘要保存在本机浏览器。</span><span v-else>密码与账号信息由学校统一认证服务校验与保存，本页不保存明文密码。</span></p>
        <p v-if="!fromAccount" class="setup-foot">已有账号？<router-link :to="{ path: '/login', query: { role: role } }">去{{ current.label }}登录</router-link></p>
      </section>
      <section v-else class="setup-card setup-blocked" aria-label="需要身份验证">
        <span class="setup-head-icon"><Icon name="shield-check" :size="24" /></span>
        <h2>需要先验证身份</h2>
        <p>此页面仅对已通过登录验证的用户开放。本版本不提供通过账号或姓名自助重置密码，也不会在未验证身份的情况下修改密码。</p>
        <p>如忘记登录密码，请联系学校管理员或班主任，按学校统一身份核验流程协助处理。</p>
        <router-link class="btn btn-primary setup-blocked-btn" :to="backTo">{{ backLabel }}</router-link>
      </section>
    </main>
  </div>
</template>

<style scoped>
.setup-page { min-height: 100vh; color: var(--color-ink); font-family: var(--font-sans); background: radial-gradient(520px 360px at 100% 0%, color-mix(in srgb, var(--color-accent) 14%, transparent), transparent 72%), radial-gradient(480px 340px at 0% 100%, color-mix(in srgb, var(--color-primary) 8%, transparent), transparent 74%), var(--color-canvas); }
.setup-top { display: flex; align-items: center; justify-content: space-between; gap: 16px; max-width: 1120px; margin: 0 auto; padding: 24px; }
.setup-brand { display: inline-flex; align-items: center; gap: 8px; color: var(--color-ink); text-decoration: none; min-width: 0; }
.setup-brand > span { display: flex; flex-direction: column; line-height: 1.25; }
.setup-brand strong { font-size: 20px; font-weight: 800; letter-spacing: .02em; }
.setup-brand small { font-size: 12px; color: var(--color-muted); }
.setup-back { display: inline-flex; align-items: center; gap: 8px; padding: 8px 16px; border-radius: 999px; color: var(--color-ink-2); font-size: 14px; text-decoration: none; white-space: nowrap; }
.setup-back:hover { background: var(--color-surface); color: var(--color-primary-700); }
.setup-main { display: grid; grid-template-columns: minmax(0, .82fr) minmax(0, 1.18fr); align-items: center; gap: 56px; max-width: 1120px; margin: 0 auto; padding: 32px 24px 64px; }
.setup-kicker { display: inline-flex; align-items: center; gap: 8px; margin: 0; color: var(--color-primary-700); font-size: 12px; font-weight: 700; letter-spacing: .12em; }
.setup-dot { width: 8px; height: 8px; border-radius: 50%; background: var(--color-accent); box-shadow: 0 0 0 4px color-mix(in srgb, var(--color-accent) 20%, transparent); }
.setup-intro h1 { margin: 16px 0 0; font-size: 24px; line-height: 1.4; font-weight: 800; letter-spacing: -.01em; }
.setup-lead { margin: 16px 0 0; max-width: 440px; color: var(--color-muted); font-size: 14px; line-height: 1.9; }
.setup-steps { display: flex; flex-direction: column; margin: 32px 0 0; padding: 0; list-style: none; max-width: 440px; }
.setup-steps li { display: flex; align-items: flex-start; gap: 16px; padding: 16px 0; border-top: 1px solid var(--color-line); }
.setup-steps li:last-child { border-bottom: 1px solid var(--color-line); }
.setup-steps .num { color: var(--color-primary-700); font-size: 12px; font-weight: 700; letter-spacing: .06em; padding-top: 4px; }
.setup-steps b { display: block; font-size: 14px; font-weight: 600; }
.setup-steps small { display: block; margin-top: 4px; color: var(--color-muted); font-size: 12px; line-height: 1.6; }
.setup-card { padding: 32px; border: 1px solid var(--color-line); border-radius: 24px; background: var(--color-surface); box-shadow: 0 32px 64px -40px color-mix(in srgb, var(--color-primary-900) 34%, transparent); min-width: 0; }
.setup-head { display: flex; align-items: center; gap: 16px; }
.setup-head-icon { display: grid; place-items: center; width: 48px; height: 48px; border-radius: 16px; color: var(--color-primary-700); background: var(--color-primary-50); flex-shrink: 0; }
.setup-head p { margin: 0; color: var(--color-primary-700); font-size: 12px; font-weight: 700; letter-spacing: .08em; }
.setup-head h2 { margin: 8px 0 0; font-size: 20px; line-height: 1.35; font-weight: 800; }
.setup-first-tip { display: flex; align-items: flex-start; gap: 8px; margin: 16px 0 0; padding: 16px; border-radius: 12px; background: var(--color-success-bg); color: var(--color-success); font-size: 12px; line-height: 1.7; }
.setup-first-tip .ico, .setup-admin-tip .ico { flex-shrink: 0; margin-top: 2px; }
.setup-admin-tip { display: flex; align-items: flex-start; gap: 8px; margin: 16px 0 0; padding: 16px; border-radius: 12px; background: var(--color-info-bg); color: var(--color-info); font-size: 12px; line-height: 1.7; }
.setup-form { margin-top: 24px; display: flex; flex-direction: column; gap: 16px; }
.setup-field { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
.setup-field label { font-size: 12px; font-weight: 600; color: var(--color-ink-2); }
.setup-field input { width: 100%; height: 44px; padding: 0 16px; border: 1px solid var(--color-line); border-radius: 12px; background: var(--color-surface); color: var(--color-ink); font: inherit; font-size: 14px; outline: none; }
.setup-field input:focus { border-color: var(--color-primary); box-shadow: 0 0 0 4px var(--color-primary-50); }
.setup-field input::placeholder { color: var(--color-faint); }
.setup-field input:disabled { opacity: .65; cursor: not-allowed; }
.setup-field input[aria-invalid="true"] { border-color: var(--color-danger); }
.setup-two { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; }
.setup-status:empty { display: none; }
.setup-error { display: flex; align-items: flex-start; gap: 8px; margin: 0; padding: 10px 16px; border-radius: 8px; background: var(--color-danger-bg); color: var(--color-danger); font-size: 12px; line-height: 1.6; }
.setup-error .ico { flex-shrink: 0; margin-top: 2px; }
.setup-submit { width: 100%; min-height: 48px; justify-content: center; font-size: 14px; font-weight: 700; }
.setup-submit:disabled { opacity: .6; cursor: wait; }
.setup-note { display: flex; align-items: flex-start; gap: 8px; margin: 16px 0 0; color: var(--color-muted); font-size: 12px; line-height: 1.7; }
.setup-note .ico { flex-shrink: 0; color: var(--color-primary-700); }
.setup-foot { margin: 16px 0 0; padding-top: 16px; border-top: 1px solid var(--color-line); color: var(--color-muted); font-size: 12px; text-align: center; }
.setup-foot a { color: var(--color-primary-700); font-weight: 600; text-decoration: none; }
.setup-foot a:hover { text-decoration: underline; text-underline-offset: 4px; }
.setup-blocked { display: flex; flex-direction: column; align-items: flex-start; gap: 16px; max-width: 560px; margin: 0 auto; }
.setup-blocked h2 { margin: 0; font-size: 24px; line-height: 1.4; font-weight: 800; }
.setup-blocked p { margin: 0; font-size: 14px; line-height: 1.8; color: var(--color-muted); }
.setup-blocked-btn { text-decoration: none; padding: 0 24px; }
.setup-back:focus-visible, .setup-brand:focus-visible { outline: 2px solid var(--color-primary); outline-offset: 3px; }
@media (max-width: 960px) { .setup-main { grid-template-columns: minmax(0, 1fr); gap: 24px; align-items: start; padding-top: 16px; } .setup-lead { max-width: 560px; } .setup-steps { display: none; } .setup-intro h1 { margin-top: 8px; } }
@media (max-width: 640px) { .setup-top { padding: 16px; } .setup-brand small { display: none; } .setup-back { padding: 8px 10px; } .setup-main { padding: 8px 16px 40px; gap: 16px; } .setup-card { padding: 20px 16px; border-radius: 20px; } .setup-two { grid-template-columns: minmax(0, 1fr); } .setup-first-tip, .setup-admin-tip { padding: 12px; } }
@media (prefers-reduced-motion: reduce) { .setup-role, .setup-back { transition: none; } }
.setup-field-error { display: flex; align-items: flex-start; gap: 8px; margin: 0; color: var(--color-danger); font-size: 12px; line-height: 1.6; }
.setup-field-error .ico { flex-shrink: 0; margin-top: 2px; }
.setup-field-hint { margin: 0; color: var(--color-muted); font-size: 12px; line-height: 1.6; }
</style>
