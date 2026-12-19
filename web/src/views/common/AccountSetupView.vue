<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { homeForRole, isAuthRole, type AuthRole } from '@/data/accounts'
import { readLocalAccount, saveLocalAccount } from '@/utils/localAuth'
import { useSession } from '@/stores/session'
import { useUi } from '@/stores/ui'
import BrandMark from '@/components/art/BrandMark.vue'
import Icon from '@/components/common/Icon.vue'

const route = useRoute()
const router = useRouter()
const ui = useUi()
const session = useSession()
const isFirst = computed(function () { return route.query.first === '1' })
const fromAccount = computed(function () { return route.query.from === 'account' })
const pageTitle = computed(function () { return isFirst.value ? '首次登录设置密码' : fromAccount.value ? '账号与安全设置' : current.value.title + '初始设置' })
const canFirstSetup = computed(function () { return isFirst.value && session.pendingSetupRole === role.value })
const canManageAccount = computed(function () { return fromAccount.value && session.authedRole === role.value })
const allowed = computed(function () { return canFirstSetup.value || canManageAccount.value })
const backTo = computed(function () { return canManageAccount.value ? homeForRole(session.role) : '/login' })

const roleOptions: { key: AuthRole; label: string; title: string; icon: string; placeholder: string }[] = [
  { key: 'student', label: '学生端', title: '学生账号', icon: 'graduation', placeholder: '学号或学生账号，如 20260702' },
  { key: 'teacher', label: '教师端', title: '教师账号', icon: 'presentation', placeholder: '工号或教师账号，如 T202601' },
  { key: 'parent', label: '家长端', title: '家长账号', icon: 'heart', placeholder: '手机号或家长账号' },
  { key: 'admin', label: '管理后台', title: '管理员账号', icon: 'shield-check', placeholder: '管理员账号，如 admin' }
]

const role = ref<AuthRole>(typeof route.query.role === 'string' && isAuthRole(route.query.role) ? route.query.role : 'student')
const account = ref('')
const name = ref('')
const password = ref('')
const confirmPassword = ref('')
const errorMsg = ref('')
const saving = ref(false)
const current = computed(function () { return roleOptions.find(function (r) { return r.key === role.value }) || roleOptions[0] })

watch(role, async function (next) {
  errorMsg.value = ''
  password.value = ''
  confirmPassword.value = ''
  const saved = await readLocalAccount(next)
  account.value = saved ? saved.account : ''
  name.value = saved ? saved.name : ''
}, { immediate: true })

function pickRole(next: AuthRole) {
  if (next === role.value) return
  role.value = next
  router.replace({ path: '/account-setup', query: { role: next } })
}

async function submit() {
  errorMsg.value = ''
  if (!allowed.value) { errorMsg.value = '当前链接无效，请从登录页验证身份后进入。'; return }
  const acc = account.value.trim()
  const display = name.value.trim()
  if (acc.length < 3) { errorMsg.value = '账号至少需要 3 个字符。'; return }
  if (display.length < 1) { errorMsg.value = '请填写姓名或显示名称。'; return }
  if (password.value.length < 6) { errorMsg.value = '登录密码至少需要 6 位。'; return }
  if (password.value !== confirmPassword.value) { errorMsg.value = '两次输入的密码不一致。'; return }
  saving.value = true
  try {
    await saveLocalAccount(role.value, acc, display, password.value)
    session.setDisplayName(role.value, display)
    ui.toast(canFirstSetup.value ? '新密码已保存，正在进入' + current.value.label + '工作台' : '账号设置已保存')
    session.signIn(role.value)
    router.replace(homeForRole(role.value))
  } catch (e) {
    errorMsg.value = '保存失败，请确认浏览器允许本地存储后重试。'
  } finally {
    saving.value = false
  }
}

defineOptions({ name: 'common-view-AccountSetupView' })
</script>

<template>
  <div class="setup-page">
    <header class="setup-top">
      <router-link class="setup-brand" to="/" aria-label="返回马铃薯教育官网">
        <BrandMark :size="36" /><span><strong>马铃薯教育</strong><small>K12 智慧学习平台</small></span>
      </router-link>
      <router-link class="setup-back" :to="backTo"><Icon name="arrow-l" :size="16" />{{ fromAccount ? '返回工作台' : '返回登录' }}</router-link>
    </header>

    <main class="setup-main">
      <section class="setup-intro" aria-labelledby="setup-title">
        <p class="setup-kicker"><span class="setup-dot" aria-hidden="true"></span>ACCOUNT SETUP</p>
        <h1 id="setup-title">账号初始设置</h1>
        <p class="setup-lead">{{ isFirst ? '已通过初始密码验证，请设置新的登录密码；保存后将自动进入对应工作台。' : fromAccount ? '在这里修改登录账号、显示名称或登录密码；保存后立即生效并返回工作台。' : '第一次使用？先为你的身份设置登录账号和密码，再回到登录页进入对应工作台。' }}</p>
        <ol class="setup-steps">
          <li><span class="num">01</span><div><b>选择所属的端</b><small>学生、教师、家长或管理后台</small></div></li>
          <li><span class="num">02</span><div><b>设置账号与密码</b><small>账号用于登录，密码至少 6 位</small></div></li>
          <li><span class="num">03</span><div><b>返回登录</b><small>用刚设置的账号与密码进入工作台</small></div></li>
        </ol>
      </section>

      <section v-if="allowed" class="setup-card" aria-label="账号初始设置表单">
        <div v-if="!fromAccount" class="setup-roles" role="group" aria-label="选择要设置的端">
          <button
            v-for="item in roleOptions"
            :key="item.key"
            type="button"
            :class="['setup-role', { 'is-active': role === item.key }]"
            :aria-pressed="role === item.key"
            @click="pickRole(item.key)"
          >
            <Icon :name="item.icon" :size="16" />{{ item.label }}
          </button>
        </div>

        <div class="setup-head">
          <span class="setup-head-icon"><Icon :name="current.icon" :size="24" /></span>
          <div><p>{{ current.label }}</p><h2>{{ pageTitle }}</h2></div>
        </div>

        <p v-if="isFirst" class="setup-first-tip"><Icon name="shield-check" :size="16" />首次登录：请先设置新的登录密码。保存后原初始密码失效，并自动进入{{ current.label }}工作台。</p>
        <p v-if="role !== 'admin'" class="setup-admin-tip">内置账号 <b>{{ current.key === 'student' ? 'STU12345' : current.key === 'teacher' ? 'TEA12345' : 'PAR12345' }}</b>；保存后将改用你在这里设置的账号与密码登录。</p>
        <p v-if="role === 'admin'" class="setup-admin-tip"><Icon name="shield-check" :size="16" />管理员内置账号 <b>admin</b>，初始密码 <b>12345</b>；保存后以新设置的账号与密码登录。</p>

        <form class="setup-form" @submit.prevent="submit">
          <label class="setup-field">
            <span>{{ current.title }}</span>
            <input v-model="account" type="text" name="account" autocomplete="username" :placeholder="current.placeholder" maxlength="40" />
          </label>
          <label class="setup-field">
            <span>姓名 / 显示名称</span>
            <input v-model="name" type="text" name="name" autocomplete="name" placeholder="登录后在工作台显示" maxlength="30" />
          </label>
          <div class="setup-two">
            <label class="setup-field">
              <span>登录密码</span>
              <input v-model="password" type="password" name="new-password" autocomplete="new-password" placeholder="至少 6 位" maxlength="64" />
            </label>
            <label class="setup-field">
              <span>确认密码</span>
              <input v-model="confirmPassword" type="password" name="confirm-password" autocomplete="new-password" placeholder="再次输入密码" maxlength="64" />
            </label>
          </div>
          <p v-if="errorMsg" class="setup-error" role="alert"><Icon name="alert-triangle" :size="16" />{{ errorMsg }}</p>
          <button class="btn btn-primary setup-submit" type="submit" :disabled="saving">
            {{ saving ? '保存中…' : '保存并去登录' }}<Icon name="arrow-r" :size="16" />
          </button>
        </form>

        <p class="setup-note"><Icon name="info" :size="16" /><span>当前为单文件前端体验：账号与密码摘要只保存在当前浏览器本地，不会发送到服务器；正式账号认证、权限与跨设备登录需接入后端统一认证。</span></p>
        <p class="setup-foot">已有账号？<router-link :to="{ path: '/login', query: { role: role } }">去{{ current.label }}登录</router-link></p>
      </section>
      <section v-else class="setup-card setup-blocked" aria-label="需要身份验证">
        <span class="setup-head-icon"><Icon name="shield-check" :size="24" /></span>
        <h2>需要先验证身份</h2>
        <p>此页面仅对已通过登录验证的用户开放。本版本不提供通过账号或姓名自助重置密码，也不会在未验证身份的情况下修改本地密码。</p>
        <p>如忘记登录密码，请联系学校管理员或班主任，按学校统一身份核验流程协助处理。</p>
        <router-link class="btn btn-primary setup-blocked-btn" to="/login">返回登录</router-link>
      </section>
    </main>
  </div>
</template>

<style scoped>
.setup-page { min-height: 100vh; color: var(--color-ink); font-family: var(--font-sans); background: radial-gradient(520px 360px at 100% 0%, color-mix(in srgb, var(--color-accent) 14%, transparent), transparent 72%), radial-gradient(480px 340px at 0% 100%, color-mix(in srgb, var(--color-primary) 8%, transparent), transparent 74%), var(--color-canvas); }
.setup-top { display: flex; align-items: center; justify-content: space-between; gap: 16px; max-width: 1120px; margin: 0 auto; padding: 24px; }
.setup-brand { display: inline-flex; align-items: center; gap: 8px; color: var(--color-ink); text-decoration: none; }
.setup-brand > span { display: flex; flex-direction: column; line-height: 1.25; }
.setup-brand strong { font-size: 20px; font-weight: 800; letter-spacing: .02em; }
.setup-brand small { font-size: 12px; color: var(--color-muted); }
.setup-back { display: inline-flex; align-items: center; gap: 8px; padding: 8px 16px; border-radius: 999px; color: var(--color-ink-2); font-size: 14px; text-decoration: none; }
.setup-back:hover { background: var(--color-surface); color: var(--color-primary-700); }
.setup-main { display: grid; grid-template-columns: minmax(0, .82fr) minmax(0, 1.18fr); align-items: center; gap: 56px; max-width: 1120px; margin: 0 auto; padding: 32px 24px 64px; }
.setup-kicker { display: inline-flex; align-items: center; gap: 8px; margin: 0; color: var(--color-primary-700); font-size: 12px; font-weight: 700; letter-spacing: .12em; }
.setup-dot { width: 8px; height: 8px; border-radius: 50%; background: var(--color-accent); box-shadow: 0 0 0 4px color-mix(in srgb, var(--color-accent) 20%, transparent); }
.setup-intro h1 { margin: 16px 0 0; font-size: 24px; line-height: 1.4; font-weight: 800; letter-spacing: -.01em; }
.setup-lead { margin: 16px 0 0; max-width: 380px; color: var(--color-muted); font-size: 14px; line-height: 1.9; }
.setup-steps { display: flex; flex-direction: column; margin: 32px 0 0; padding: 0; list-style: none; max-width: 380px; }
.setup-steps li { display: flex; align-items: flex-start; gap: 16px; padding: 16px 0; border-top: 1px solid var(--color-line); }
.setup-steps li:last-child { border-bottom: 1px solid var(--color-line); }
.setup-steps .num { color: var(--color-primary-700); font-size: 12px; font-weight: 700; letter-spacing: .06em; padding-top: 4px; }
.setup-steps b { display: block; font-size: 14px; font-weight: 600; }
.setup-steps small { display: block; margin-top: 4px; color: var(--color-muted); font-size: 12px; line-height: 1.6; }
.setup-card { padding: 32px; border: 1px solid var(--color-line); border-radius: 24px; background: var(--color-surface); box-shadow: 0 32px 64px -40px color-mix(in srgb, var(--color-primary-900) 34%, transparent); }
.setup-roles { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; padding: 8px; border: 1px solid var(--color-line); border-radius: 16px; background: var(--color-surface-2); }
.setup-role { display: flex; align-items: center; justify-content: center; gap: 8px; min-height: 40px; padding: 8px; border: 1px solid transparent; border-radius: 12px; background: transparent; color: var(--color-muted); font: inherit; font-size: 14px; font-weight: 600; cursor: pointer; }
.setup-role:hover { color: var(--color-primary-700); background: var(--color-primary-50); }
.setup-role.is-active { color: var(--color-primary-700); background: var(--color-primary-50); border-color: var(--color-primary-300); font-weight: 700; }
.setup-head { display: flex; align-items: center; gap: 16px; margin-top: 24px; }
.setup-head-icon { display: grid; place-items: center; width: 48px; height: 48px; border-radius: 16px; color: var(--color-primary-700); background: var(--color-primary-50); flex-shrink: 0; }
.setup-head p { margin: 0; color: var(--color-primary-700); font-size: 12px; font-weight: 700; letter-spacing: .08em; }
.setup-head h2 { margin: 8px 0 0; font-size: 20px; line-height: 1.35; font-weight: 800; }
.setup-first-tip { display: flex; align-items: flex-start; gap: 8px; margin: 16px 0 0; padding: 16px; border-radius: 12px; background: var(--color-success-bg); color: var(--color-success); font-size: 12px; line-height: 1.7; }
.setup-first-tip .ico { flex-shrink: 0; }
.setup-admin-tip { display: flex; align-items: flex-start; gap: 8px; margin: 16px 0 0; padding: 16px; border-radius: 12px; background: var(--color-info-bg); color: var(--color-info); font-size: 12px; line-height: 1.7; }
.setup-admin-tip .ico { flex-shrink: 0; }
.setup-form { margin-top: 24px; display: flex; flex-direction: column; gap: 16px; }
.setup-field { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
.setup-field > span { font-size: 12px; font-weight: 600; color: var(--color-ink-2); }
.setup-field input { width: 100%; height: 44px; padding: 0 16px; border: 1px solid var(--color-line); border-radius: 12px; background: var(--color-surface); color: var(--color-ink); font: inherit; font-size: 14px; outline: none; }
.setup-field input:focus { border-color: var(--color-primary); box-shadow: 0 0 0 4px var(--color-primary-50); }
.setup-field input::placeholder { color: var(--color-faint); }
.setup-two { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; }
.setup-error { display: flex; align-items: center; gap: 8px; margin: 0; padding: 8px 16px; border-radius: 8px; background: var(--color-danger-bg); color: var(--color-danger); font-size: 12px; line-height: 1.6; }
.setup-submit { width: 100%; min-height: 48px; justify-content: center; font-size: 14px; font-weight: 700; }
.setup-submit:disabled { opacity: .6; cursor: wait; }
.setup-note { display: flex; align-items: flex-start; gap: 8px; margin: 16px 0 0; color: var(--color-muted); font-size: 12px; line-height: 1.7; }
.setup-note .ico { flex-shrink: 0; color: var(--color-primary-700); }
.setup-foot { margin: 16px 0 0; padding-top: 16px; border-top: 1px solid var(--color-line); color: var(--color-muted); font-size: 12px; text-align: center; }
.setup-foot a { color: var(--color-primary-700); font-weight: 600; text-decoration: none; }
.setup-foot a:hover { text-decoration: underline; text-underline-offset: 4px; }
@media (max-width: 960px) { .setup-main { grid-template-columns: minmax(0, 1fr); gap: 32px; align-items: start; } .setup-lead { max-width: 560px; } .setup-steps { display: none; } }
@media (max-width: 640px) { .setup-top { padding: 16px; } .setup-main { padding: 16px 16px 40px; gap: 24px; } .setup-card { padding: 24px 16px; border-radius: 20px; } .setup-roles { grid-template-columns: repeat(2, minmax(0, 1fr)); } .setup-role { font-size: 12px; } .setup-two { grid-template-columns: minmax(0, 1fr); } }
@media (prefers-reduced-motion: reduce) { .setup-role, .setup-back { transition: none; } }
.setup-blocked { display: flex; flex-direction: column; align-items: flex-start; gap: 16px; max-width: 560px; margin: 0 auto; }
.setup-blocked h2 { margin: 0; font-size: 24px; line-height: 1.4; font-weight: 800; }
.setup-blocked p { margin: 0; font-size: 14px; line-height: 1.8; color: var(--color-muted); }
.setup-blocked-btn { text-decoration: none; padding: 0 24px; }
</style>
