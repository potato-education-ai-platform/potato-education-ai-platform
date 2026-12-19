<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useSession } from '@/stores/session'
import { homeForRole, isAuthRole, type AuthRole } from '@/data/accounts'
import { DEFAULT_ACCOUNTS, hasCustomLocalAccount, readLocalAccount, verifyLocalAccount } from '@/utils/localAuth'
import BrandMark from '@/components/art/BrandMark.vue'
import Icon from '@/components/common/Icon.vue'

const route = useRoute()
const router = useRouter()
const session = useSession()

interface LoginRoleOption {
  key: AuthRole
  label: string
  tab: string
  title: string
  icon: string
  lead: string
  desc: string
  persona: string
  personaSub: string
  button: string
  scope: string[]
}

// 四个端各自独立的登录入口；只用前端内存中的体验身份，不校验、不保存任何账号密码。
const roleOptions: LoginRoleOption[] = [
  {
    key: 'student', label: '学生', tab: '学生端登录', title: '学生登录', icon: 'graduation',
    lead: '继续今天的学习', desc: '进入学生端学习空间，继续课程、作业、练习与成长记录。',
    persona: '马小薯', personaSub: '七年级 2 班 · 学生', button: '登录学生端',
    scope: ['课程中心', '作业考试', '成长报告']
  },
  {
    key: 'teacher', label: '教师', tab: '教师端登录', title: '教师登录', icon: 'presentation',
    lead: '安排今天的教学', desc: '进入教师工作台，开展备课、作业反馈、学情分析与班级管理。',
    persona: '王老师', personaSub: '七年级数学 · 教师', button: '登录教师端',
    scope: ['课程与备课', '作业与测评', '学情分析']
  },
  {
    key: 'parent', label: '家长', tab: '家长端登录', title: '家长登录', icon: 'heart',
    lead: '了解孩子的近况', desc: '进入家长端成长空间，查看学情报告、成长档案并与老师沟通。',
    persona: '马妈妈', personaSub: '马小薯的家长', button: '登录家长端',
    scope: ['学情报告', '成长档案', '家校沟通']
  },
  {
    key: 'admin', label: '管理员', tab: '管理员登录', title: '管理员登录', icon: 'shield-check',
    lead: '查看学校运营全貌', desc: '进入学校管理后台，查看课程、班级、教师、内容审核与运营数据。',
    persona: '张校长', personaSub: '学校管理员', button: '进入管理后台',
    scope: ['教务管理', '内容审核', '运营大盘']
  }
]

function roleFromQuery(): AuthRole {
  const raw = route.query.role
  return typeof raw === 'string' && isAuthRole(raw) ? raw : 'student'
}
const activeRole = ref<AuthRole>(roleFromQuery())
watch(function () { return route.query.role }, function () {
  const next = roleFromQuery()
  if (next !== activeRole.value) activeRole.value = next
})
const activeOption = computed<LoginRoleOption>(function () {
  return roleOptions.find(function (item) { return item.key === activeRole.value }) || roleOptions[0]
})
const accountCopy: Record<AuthRole, { label: string; placeholder: string }> = {
  student: { label: '学号 / 学生账号', placeholder: '请输入学号或学生账号' },
  teacher: { label: '工号 / 教师账号', placeholder: '请输入工号或教师账号' },
  parent: { label: '手机号 / 家长账号', placeholder: '请输入手机号或家长账号' },
  admin: { label: '管理员账号', placeholder: '请输入管理员账号' }
}
const initialAccount = typeof route.query.account === 'string' ? route.query.account : DEFAULT_ACCOUNTS[activeRole.value].account
const account = ref(initialAccount)
const password = ref('')
const errorMsg = ref('')
const notice = ref(typeof route.query.setup === 'string' ? '账号初始设置成功，请输入密码登录。' : '')
watch(activeRole, function (next) {
  account.value = DEFAULT_ACCOUNTS[next].account
  password.value = ''
  errorMsg.value = ''
  notice.value = ''
})

const helpMode = ref<'' | 'recovery' | 'service'>('')
const recoveryQuery = ref('')
const recoveryMsg = ref('')
const recoveryResults = ref<{ role: AuthRole; label: string; account: string; name: string }[]>([])

function toggleHelp(mode: 'recovery' | 'service') {
  helpMode.value = helpMode.value === mode ? '' : mode
  if (mode === 'recovery') { recoveryMsg.value = ''; recoveryResults.value = [] }
}
async function findAccount() {
  const q = recoveryQuery.value.trim().toLowerCase()
  recoveryResults.value = []
  if (!q) { recoveryMsg.value = '请输入账号或姓名后再查找。'; return }
  const found: { role: AuthRole; label: string; account: string; name: string }[] = []
  for (const item of roleOptions) {
    const acc = await readLocalAccount(item.key)
    if (acc && (acc.account.toLowerCase().includes(q) || acc.name.toLowerCase().includes(q))) {
      found.push({ role: item.key, label: item.label, account: acc.account, name: acc.name })
    }
  }
  recoveryResults.value = found
  recoveryMsg.value = found.length ? '已在本机找到匹配账号，可点击重设该端登录密码。' : '没有找到匹配账号，请检查输入，或点击「联系客服」寻求帮助。'
}
function goReset(item: { role: AuthRole }) {
  router.push({ path: '/account-setup', query: { role: item.role, reset: '1' } })
}

function choose(role: AuthRole) {
  if (activeRole.value === role) return
  activeRole.value = role
  router.replace({ path: '/login', query: { role: role } })
}
function onTabKey(e: KeyboardEvent, index: number) {
  let next = -1
  if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = (index + 1) % roleOptions.length
  else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = (index - 1 + roleOptions.length) % roleOptions.length
  else if (e.key === 'Home') next = 0
  else if (e.key === 'End') next = roleOptions.length - 1
  if (next < 0) return
  e.preventDefault()
  choose(roleOptions[next].key)
  nextTick(function () { document.getElementById('login-tab-' + roleOptions[next].key)?.focus() })
}

// 本地登录：校验账号与密码摘要；通过后进入对应工作台。未设置的本端账号需先做初始设置。
async function enter() {
  errorMsg.value = ''
  notice.value = ''
  const acc = account.value.trim()
  if (!acc || !password.value) { errorMsg.value = '请输入账号和密码。'; return }
  const result = await verifyLocalAccount(activeRole.value, acc, password.value)
  if (result === 'missing') {
    errorMsg.value = '本端尚未设置登录账号，请先点击下方“首次使用？设置账号与密码”。'
    return
  }
  if (result !== 'ok') { errorMsg.value = '账号或密码不正确，请重试。'; return }
  const savedAcc = await readLocalAccount(activeRole.value)
  if (savedAcc) session.setDisplayName(activeRole.value, savedAcc.name)
  // 第一次用内置初始密码登录：先进入独立公共页设置新密码，保存后再进入工作台。
  if (!hasCustomLocalAccount(activeRole.value)) {
    router.replace({ path: '/account-setup', query: { role: activeRole.value, first: '1' } })
    return
  }
  session.setRole(activeRole.value)
  router.replace(homeForRole(activeRole.value))
}

defineOptions({ name: 'common-view-LoginView' })
</script>

<template>
  <div class="login-page">
    <aside class="story" aria-label="马铃薯教育 · 登录">
      <span class="story-orb story-orb--a" aria-hidden="true"></span>
      <span class="story-orb story-orb--b" aria-hidden="true"></span>

      <router-link class="story-brand" to="/" aria-label="返回马铃薯教育官网">
        <BrandMark :size="40" />
        <span class="story-brand-text">
          <strong>马铃薯教育</strong>
          <small>K12 智慧学习平台</small>
        </span>
      </router-link>

      <div class="story-body">
        <p class="story-kicker"><span class="kicker-dot" aria-hidden="true"></span>统一登录入口</p>
        <h2>每一种身份，<br /><span class="story-accent">都有一个清晰的开始。</span></h2>
        <p class="story-lead">选择所属的端，输入账号密码登录，进入对应工作台。需要切换账号时，可在右上角菜单一步回到对应端的登录入口。</p>
        <ul class="story-list">
          <li v-for="(item, index) in roleOptions" :key="item.key">
            <span class="story-list-no num">0{{ index + 1 }}</span>
            <span class="story-list-label">{{ item.label }}</span>
            <span class="story-list-desc">{{ item.lead }}</span>
          </li>
        </ul>
      </div>

      <p class="story-foot">让每一次学习，都有清晰的下一步。</p>
    </aside>

    <main class="login-main">
      <header class="login-head">
        <router-link class="mobile-brand" to="/" aria-label="返回马铃薯教育官网">
          <BrandMark :size="32" />
          <span>马铃薯教育</span>
        </router-link>
        <nav class="head-links" aria-label="快捷入口">
          <router-link class="head-link" to="/">
            <Icon name="arrow-l" :size="16" />返回官网
          </router-link>
        </nav>
      </header>

      <section class="login-panel" aria-labelledby="login-title">
        <p class="login-kicker">统一登录入口</p>
        <h1 id="login-title">登录马铃薯教育</h1>
        <p class="login-lead">
          先选择所属的端，再进入你的工作台。
          <span class="login-lead-note">当前为单文件前端登录体验：账号与密码仅在本机浏览器校验，不发送或上传到服务器；正式认证、权限与跨设备登录需接入学校统一认证服务。</span>
        </p>

        <div class="role-tabs" role="tablist" aria-label="选择所属端登录">
          <button
            v-for="(item, index) in roleOptions"
            :key="item.key"
            :id="'login-tab-' + item.key"
            type="button"
            role="tab"
            class="role-tab"
            :class="['role-tab--' + item.key, { 'is-active': activeRole === item.key }]"
            :aria-selected="activeRole === item.key"
            :tabindex="activeRole === item.key ? 0 : -1"
            aria-controls="login-role-panel"
            @click="choose(item.key)"
            @keydown="onTabKey($event, index)"
          >
            <span class="role-tab-ico"><Icon :name="item.icon" :size="16" /></span>
            <span>{{ item.tab }}</span>
          </button>
        </div>

        <div
          id="login-role-panel"
          class="login-card"
          :class="'login-card--' + activeRole"
          role="tabpanel"
          :aria-labelledby="'login-tab-' + activeRole"
        >
          <div class="login-card-head">
            <span class="login-card-ico"><Icon :name="activeOption.icon" :size="24" /></span>
            <div>
              <p class="login-card-kicker">{{ activeOption.tab }}</p>
              <h2>{{ activeOption.title }}</h2>
            </div>
          </div>
          <p class="login-card-desc">{{ activeOption.desc }}</p>

          <form class="login-form" @submit.prevent="enter" novalidate>
            <label class="login-field">
              <span>{{ accountCopy[activeRole].label }}</span>
              <input v-model="account" type="text" name="account" autocomplete="username" :placeholder="accountCopy[activeRole].placeholder" maxlength="40" />
            </label>
            <label class="login-field">
              <span>登录密码</span>
              <input v-model="password" type="password" name="password" autocomplete="current-password" placeholder="请输入登录密码" maxlength="64" />
            </label>
            <p v-if="errorMsg" class="login-error" role="alert"><Icon name="alert-triangle" :size="16" />{{ errorMsg }}</p>
            <p v-if="notice" class="login-notice" role="status"><Icon name="check-circle" :size="16" />{{ notice }}</p>
            <button class="btn btn-primary login-submit" type="submit">
              {{ activeOption.button }}<Icon name="arrow-r" :size="16" />
            </button>
          </form>

          <div class="login-assist">
            <span>内置账号 <b>{{ DEFAULT_ACCOUNTS[activeRole].account }}</b> · 初始密码 <b>{{ DEFAULT_ACCOUNTS[activeRole].password }}</b></span>
            <router-link :to="{ path: '/account-setup', query: { role: activeRole } }">首次登录？设置账号与密码</router-link>
          </div>

          <div class="login-recovery">
            <button type="button" :aria-expanded="helpMode === 'recovery'" aria-controls="login-recovery-panel" @click="toggleHelp('recovery')">账号找回</button>
            <span aria-hidden="true">·</span>
            <button type="button" :aria-expanded="helpMode === 'service'" aria-controls="login-service-panel" @click="toggleHelp('service')">联系客服</button>
          </div>

          <div v-if="helpMode === 'recovery'" id="login-recovery-panel" class="recovery-panel">
            <h3>账号找回</h3>
            <p>输入本机账号或姓名，找到对应的端后可重设登录密码。</p>
            <div class="recovery-search">
              <input v-model="recoveryQuery" type="text" placeholder="输入账号或姓名，如 STU12345 / 马小薯" maxlength="40" @keydown.enter.prevent="findAccount" />
              <button class="btn btn-sm" type="button" @click="findAccount">查找</button>
            </div>
            <p v-if="recoveryMsg" class="recovery-msg" role="status">{{ recoveryMsg }}</p>
            <ul v-if="recoveryResults.length" class="recovery-results">
              <li v-for="r in recoveryResults" :key="r.role">
                <span>{{ r.label }} · {{ r.name }} <b>{{ r.account }}</b></span>
                <button class="btn btn-sm" type="button" @click="goReset(r)">重设密码</button>
              </li>
            </ul>
          </div>

          <div v-if="helpMode === 'service'" id="login-service-panel" class="recovery-panel">
            <h3>联系客服</h3>
            <p>账号或密码无法找回时，请联系学校管理员或班主任协助核对账号信息并重置。管理员也可在本端右上角「账号设置」中维护账号与密码。</p>
            <p class="recovery-small">在线客服 / 工单系统待接入；当前为单文件前端体验，账号只保存在本机浏览器中。</p>
          </div>

          <p class="login-card-note">
            <Icon name="shield-check" :size="16" />
            <span>本页为单文件前端的本地登录体验：账号与密码摘要仅保存在当前浏览器，不发送到服务器；真实账号与权限由学校统一认证服务管理，待后端接入后生效。</span>
          </p>
        </div>
      </section>

      <footer class="login-foot-bar">
        <span>© <span class="num">2026</span> 马铃薯教育</span>
        <span class="foot-tagline">从课堂到家庭，连接每一次教与学</span>
      </footer>
    </main>
  </div>
</template>

<style scoped>
/* 字号只用 12 / 14 / 20 / 24px；间距为 8 的倍数；颜色全部来自设计令牌。 */
.login-page {
  min-height: 100vh;
  min-height: 100dvh;
  display: grid;
  grid-template-columns: minmax(0, 0.86fr) minmax(0, 1.14fr);
  background: var(--color-canvas);
  color: var(--color-ink);
  font-family: var(--font-sans);
}

/* ---------- 左侧深蓝品牌面 ---------- */
.story {
  position: relative;
  isolation: isolate;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  min-height: 100vh;
  min-height: 100dvh;
  padding: 40px 48px;
  color: var(--color-surface);
  background:
    radial-gradient(480px 360px at 100% 0%, color-mix(in srgb, var(--color-accent) 26%, transparent), transparent 72%),
    radial-gradient(440px 380px at 0% 100%, color-mix(in srgb, var(--color-primary-400) 28%, transparent), transparent 76%),
    linear-gradient(160deg, var(--color-primary-900) 0%, var(--color-primary-700) 58%, var(--color-primary-600) 100%);
}
.story::before {
  content: "";
  position: absolute;
  inset: 0;
  z-index: -1;
  pointer-events: none;
  opacity: .5;
  background-image: radial-gradient(color-mix(in srgb, var(--color-surface) 24%, transparent) 1px, transparent 1px);
  background-size: 24px 24px;
  -webkit-mask-image: linear-gradient(155deg, var(--color-surface) 0%, transparent 62%);
  mask-image: linear-gradient(155deg, var(--color-surface) 0%, transparent 62%);
}
.story-orb {
  position: absolute;
  z-index: -1;
  border-radius: 50%;
  pointer-events: none;
  border: 1px solid color-mix(in srgb, var(--color-surface) 14%, transparent);
}
.story-orb--a {
  width: 440px;
  height: 440px;
  right: -160px;
  bottom: -120px;
  box-shadow: 0 0 0 48px color-mix(in srgb, var(--color-surface) 4%, transparent), 0 0 0 96px color-mix(in srgb, var(--color-surface) 2%, transparent);
}
.story-orb--b {
  width: 200px;
  height: 200px;
  left: -88px;
  top: 20%;
  border-color: color-mix(in srgb, var(--color-surface) 8%, transparent);
}
.story-brand {
  position: relative;
  z-index: 1;
  display: inline-flex;
  align-items: center;
  align-self: flex-start;
  gap: 16px;
  color: var(--color-surface);
  text-decoration: none;
  border-radius: 12px;
}
.story-brand-text {
  display: flex;
  flex-direction: column;
  line-height: 1.25;
}
.story-brand-text strong { font-size: 20px; font-weight: 700; letter-spacing: .04em; }
.story-brand-text small { font-size: 12px; font-weight: 500; letter-spacing: .12em; color: color-mix(in srgb, var(--color-surface) 62%, transparent); }
.story-body {
  position: relative;
  z-index: 1;
  margin: auto 0;
  padding: 32px 0 40px;
  max-width: 440px;
}
.story-kicker {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  font-size: 12px;
  font-weight: 600;
  letter-spacing: .12em;
  color: color-mix(in srgb, var(--color-surface) 72%, transparent);
}
.kicker-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--color-accent-300);
  box-shadow: 0 0 0 4px color-mix(in srgb, var(--color-accent) 22%, transparent);
}
.story-body h2 {
  margin: 24px 0 0;
  font-size: 24px;
  line-height: 1.5;
  font-weight: 800;
  letter-spacing: .01em;
  color: var(--color-surface);
  text-wrap: balance;
}
.story-accent { color: var(--color-accent-300); }
.story-lead {
  margin: 16px 0 0;
  font-size: 14px;
  line-height: 1.9;
  color: color-mix(in srgb, var(--color-surface) 72%, transparent);
}
.story-list { display: flex; flex-direction: column; margin: 32px 0 0; }
.story-list li {
  display: grid;
  grid-template-columns: 32px 56px minmax(0, 1fr);
  align-items: center;
  gap: 8px;
  padding: 8px 0;
  border-top: 1px solid color-mix(in srgb, var(--color-surface) 14%, transparent);
  font-size: 14px;
}
.story-list li:last-child { border-bottom: 1px solid color-mix(in srgb, var(--color-surface) 14%, transparent); }
.story-list-no { font-size: 12px; letter-spacing: .06em; color: var(--color-accent-300); }
.story-list-label { font-weight: 600; color: var(--color-surface); }
.story-list-desc { font-size: 12px; line-height: 1.5; color: color-mix(in srgb, var(--color-surface) 62%, transparent); }
.story-foot {
  position: relative;
  z-index: 1;
  margin: 0;
  padding-top: 24px;
  border-top: 1px solid color-mix(in srgb, var(--color-surface) 12%, transparent);
  font-size: 12px;
  letter-spacing: .04em;
  color: color-mix(in srgb, var(--color-surface) 56%, transparent);
}

/* ---------- 右侧身份入口 ---------- */
.login-main {
  display: flex;
  flex-direction: column;
  min-width: 0;
  padding: 32px 48px 24px;
  background:
    radial-gradient(480px 320px at 100% 0%, color-mix(in srgb, var(--color-accent) 12%, transparent), transparent 72%),
    radial-gradient(440px 320px at 0% 100%, color-mix(in srgb, var(--color-primary) 7%, transparent), transparent 74%),
    var(--color-canvas);
}
.login-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  min-height: 40px;
}
.mobile-brand {
  display: none;
  align-items: center;
  gap: 8px;
  color: var(--color-ink);
  font-size: 20px;
  font-weight: 800;
  letter-spacing: .02em;
  text-decoration: none;
  border-radius: 12px;
}
.head-links { display: flex; align-items: center; gap: 8px; margin-left: auto; }
.head-link {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 8px 16px;
  border-radius: 999px;
  color: var(--color-ink-2);
  font-size: 14px;
  font-weight: 500;
  text-decoration: none;
  transition: background .16s, color .16s;
}
.head-link:hover { background: var(--color-surface); color: var(--color-primary-700); }

.login-panel {
  width: min(100%, 760px);
  margin: auto;
  padding: 32px;
  border-radius: 24px;
  border: 1px solid color-mix(in srgb, var(--color-line) 88%, transparent);
  background: var(--color-surface);
  box-shadow: 0 2px 4px color-mix(in srgb, var(--color-ink) 3%, transparent), 0 32px 64px -40px color-mix(in srgb, var(--color-primary-900) 34%, transparent);
}
.login-kicker {
  margin: 0;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: .14em;
  color: var(--color-primary-700);
}
.login-panel h1 {
  margin: 8px 0 0;
  font-size: 24px;
  line-height: 1.35;
  font-weight: 800;
  letter-spacing: -.01em;
  color: var(--color-ink);
  text-wrap: balance;
}
.login-lead { margin: 8px 0 0; font-size: 14px; line-height: 1.7; color: var(--color-muted); }
.login-lead-note { display: block; margin-top: 8px; padding-left: 8px; border-left: 2px solid var(--color-accent); max-width: 560px; font-size: 12px; line-height: 1.7; color: var(--color-muted); }
.role-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; margin-top: 24px; }
.role-card {
  -webkit-appearance: none;
  appearance: none;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  min-width: 0;
  padding: 24px;
  border: 1px solid var(--color-line);
  border-radius: 20px;
  background: var(--color-surface-2);
  color: var(--color-ink);
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: transform .18s var(--ease-out), border-color .18s, background .18s, box-shadow .18s;
}
.role-card:hover {
  transform: translateY(-2px);
  border-color: var(--color-primary-200);
  background: var(--color-surface);
  box-shadow: 0 16px 32px -24px color-mix(in srgb, var(--color-primary-900) 42%, transparent);
}
.role-card:active { transform: translateY(0); }
.role-card.is-suggested {
  border-color: var(--color-primary-300);
  background: linear-gradient(180deg, var(--color-primary-50) 0%, var(--color-surface) 72%);
}
.role-head { display: flex; align-items: center; gap: 16px; }
.role-icon {
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  flex-shrink: 0;
  border-radius: 12px;
  background: var(--color-primary-50);
  color: var(--color-primary-700);
}
.role-card--teacher .role-icon { background: var(--color-success-bg); color: var(--color-success); }
.role-card--parent .role-icon { background: var(--color-accent-50); color: var(--color-accent-700); }
.role-card--admin .role-icon { background: var(--color-info-bg); color: var(--color-info); }
.role-name { font-size: 20px; font-weight: 700; line-height: 1.4; letter-spacing: -.01em; }
.role-lead { margin-top: 16px; font-size: 14px; font-weight: 600; line-height: 1.5; color: var(--color-ink-2); }
.role-desc { margin-top: 8px; font-size: 12px; line-height: 1.65; color: var(--color-muted); }
.role-cta { display: inline-flex; align-items: center; gap: 8px; margin-top: 16px; font-size: 14px; font-weight: 700; color: var(--color-primary-700); }
.role-cta .ico { transition: transform .18s var(--ease-out); }
.role-card:hover .role-cta .ico { transform: translateX(2px); }
.login-foot-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding-top: 24px;
  font-size: 12px;
  line-height: 1.6;
  color: var(--color-faint);
}
.foot-overview { display: none; align-items: center; gap: 8px; color: var(--color-primary-700); font-weight: 600; text-decoration: none; }
.foot-overview:hover { text-decoration: underline; text-underline-offset: 4px; }

.login-page a:focus-visible,
.login-page button:focus-visible { outline: 2px solid var(--color-primary); outline-offset: 3px; }
.story a:focus-visible { outline-color: var(--color-accent-300); }
.login-page .ico { flex-shrink: 0; }

@media (max-width: 1100px) {
  .story { padding: 32px; }
  .login-main { padding: 32px 32px 24px; }
}
@media (max-width: 960px) {
  .login-page { grid-template-columns: minmax(0, 1fr); }
  .story { display: none; }
  .login-main { min-height: 100vh; min-height: 100dvh; padding: 24px; }
  .mobile-brand { display: inline-flex; }
  .head-links { margin-left: 0; }
  .login-panel { margin: 24px auto; }
}
@media (max-width: 640px) {
  .login-main { padding: 16px; }
  .head-link { padding: 8px; }
  .head-link--overview { display: none; }
  .login-panel { margin: 16px auto; padding: 24px 16px 16px; }
  .role-grid { gap: 16px; margin-top: 16px; }
  .role-card { padding: 16px; border-radius: 16px; }
  .role-head { gap: 8px; }
  .role-icon { width: 32px; height: 32px; border-radius: 8px; }
  .role-lead { margin-top: 8px; }
  .login-foot-bar { flex-wrap: wrap; padding-top: 8px; }
  .foot-overview { display: inline-flex; }
}
@media (prefers-reduced-motion: reduce) {
  .role-card,
  .role-cta .ico,
  .head-link { transition: none; }
  .role-card:hover { transform: none; }
  .role-card:hover .role-cta .ico { transform: none; }
}

/* ---------- 2026-12-19 登录页：四个端独立登录入口 ---------- */
.role-tabs {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 8px;
  margin-top: 24px;
  padding: 8px;
  border: 1px solid var(--color-line);
  border-radius: 16px;
  background: var(--color-surface-2);
}
.role-tab {
  --tab-tone: var(--color-primary-700);
  --tab-soft: var(--color-primary-50);
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 40px;
  padding: 8px;
  border: 1px solid transparent;
  border-radius: 12px;
  background: transparent;
  color: var(--color-muted);
  font: inherit;
  font-size: 14px;
  font-weight: 600;
  line-height: 1.4;
  cursor: pointer;
  transition: background .16s, color .16s, border-color .16s;
}
.role-tab--teacher { --tab-tone: var(--color-success); --tab-soft: var(--color-success-bg); }
.role-tab--parent { --tab-tone: var(--color-accent-700); --tab-soft: var(--color-accent-50); }
.role-tab--admin { --tab-tone: var(--color-info); --tab-soft: var(--color-info-bg); }
.role-tab:hover { color: var(--tab-tone); background: var(--tab-soft); }
.role-tab.is-active { border-color: var(--tab-tone); color: var(--tab-tone); background: var(--tab-soft); font-weight: 700; }
.role-tab-ico { display: inline-grid; place-items: center; flex-shrink: 0; }

.login-card {
  --card-tone: var(--color-primary-700);
  --card-soft: var(--color-primary-50);
  margin-top: 16px;
  padding: 24px;
  border: 1px solid var(--color-line);
  border-top: 4px solid var(--card-tone);
  border-radius: 20px;
  background: var(--color-surface);
}
.login-card--teacher { --card-tone: var(--color-success); --card-soft: var(--color-success-bg); }
.login-card--parent { --card-tone: var(--color-accent-700); --card-soft: var(--color-accent-50); }
.login-card--admin { --card-tone: var(--color-info); --card-soft: var(--color-info-bg); }
.login-card-head { display: flex; align-items: center; gap: 16px; }
.login-card-ico {
  display: grid;
  place-items: center;
  width: 48px;
  height: 48px;
  flex-shrink: 0;
  border-radius: 16px;
  color: var(--card-tone);
  background: var(--card-soft);
}
.login-card-kicker { margin: 0; font-size: 12px; font-weight: 700; letter-spacing: .08em; color: var(--card-tone); }
.login-card h2 { margin: 8px 0 0; font-size: 20px; line-height: 1.35; font-weight: 800; color: var(--color-ink); }
.login-card-desc { margin: 16px 0 0; font-size: 14px; line-height: 1.8; color: var(--color-ink-2); }
.login-scope { display: flex; flex-wrap: wrap; gap: 8px; margin: 16px 0 0; padding: 0; list-style: none; }
.login-scope li {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  border: 1px solid var(--color-line);
  border-radius: 999px;
  color: var(--color-ink-2);
  background: var(--color-surface-2);
  font-size: 12px;
  font-weight: 600;
  line-height: 1.4;
}
.login-scope li .ico { color: var(--card-tone); }
.login-identity {
  display: flex;
  align-items: center;
  gap: 16px;
  margin-top: 24px;
  padding: 16px;
  border: 1px solid var(--color-line);
  border-radius: 16px;
  background: var(--color-surface-2);
}
.login-identity-avatar {
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  flex-shrink: 0;
  border-radius: 12px;
  background: var(--color-surface);
  color: var(--card-tone);
}
.login-identity-text { display: flex; flex-direction: column; min-width: 0; flex: 1; line-height: 1.5; }
.login-identity-text small { font-size: 12px; color: var(--color-muted); }
.login-identity-text b { font-size: 14px; font-weight: 700; color: var(--color-ink); }
.login-identity-text em { font-size: 12px; font-style: normal; color: var(--color-muted); }
.login-identity-tag {
  flex-shrink: 0;
  padding: 8px;
  border-radius: 999px;
  background: var(--card-soft);
  color: var(--card-tone);
  font-size: 12px;
  font-weight: 600;
  white-space: nowrap;
}
.login-submit { width: 100%; min-height: 48px; margin-top: 16px; justify-content: center; font-size: 14px; font-weight: 700; }
.login-card-note { display: flex; align-items: flex-start; gap: 8px; margin: 16px 0 0; font-size: 12px; line-height: 1.7; color: var(--color-muted); }
.login-card-note .ico { flex-shrink: 0; color: var(--card-tone); }
.foot-tagline { color: var(--color-faint); }

@media (max-width: 640px) {
  .role-tabs { grid-template-columns: repeat(2, minmax(0, 1fr)); margin-top: 16px; }
  .role-tab { justify-content: flex-start; padding: 8px; font-size: 12px; }
  .login-card { padding: 16px; border-radius: 16px; }
  .login-card-head { gap: 8px; }
  .login-card-ico { width: 40px; height: 40px; border-radius: 12px; }
  .login-identity { gap: 8px; padding: 8px; }
  .login-identity-avatar { width: 32px; height: 32px; border-radius: 8px; }
  .login-identity-tag { display: none; }
  .login-submit { min-height: 48px; }
}
@media (prefers-reduced-motion: reduce) {
  .role-tab { transition: none; }
}


/* ---------- 2026-12-19 登录表单：账号 / 密码 ---------- */
.login-form { display: flex; flex-direction: column; gap: 16px; margin-top: 16px; }
.login-field { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
.login-field > span { font-size: 12px; font-weight: 600; color: var(--color-ink-2); }
.login-field input { width: 100%; height: 44px; padding: 0 16px; border: 1px solid var(--color-line); border-radius: 12px; background: var(--color-surface); color: var(--color-ink); font: inherit; font-size: 14px; outline: none; }
.login-field input:focus { border-color: var(--card-tone); box-shadow: 0 0 0 4px var(--card-soft); }
.login-field input::placeholder { color: var(--color-faint); }
.login-submit { margin-top: 0; }
.login-error, .login-notice { display: flex; align-items: flex-start; gap: 8px; margin: 0; padding: 8px 16px; border-radius: 8px; font-size: 12px; line-height: 1.6; }
.login-error { background: var(--color-danger-bg); color: var(--color-danger); }
.login-notice { background: var(--color-success-bg); color: var(--color-success); }
.login-error .ico, .login-notice .ico { flex-shrink: 0; margin-top: 2px; }
.login-assist { display: flex; flex-direction: column; gap: 8px; margin-top: 16px; font-size: 12px; line-height: 1.6; color: var(--color-muted); }
.login-assist a { color: var(--color-primary-700); font-weight: 600; text-decoration: none; }
.login-assist a:hover { text-decoration: underline; text-underline-offset: 4px; }
.login-assist b { color: var(--color-ink); font-weight: 700; }
.login-card-note { margin-top: 16px; }
@media (prefers-reduced-motion: reduce) { .login-field input { transition: none; } }


/* ---------- 账号找回与客服 ---------- */
.login-recovery { display: flex; align-items: center; gap: 8px; margin-top: 16px; padding-top: 16px; border-top: 1px solid var(--color-line); font-size: 12px; color: var(--color-faint); }
.login-recovery button { padding: 0; border: 0; background: transparent; color: var(--color-primary-700); font: inherit; font-weight: 600; cursor: pointer; text-decoration: underline; text-underline-offset: 4px; }
.login-recovery button:hover { color: var(--color-primary-800); }
.recovery-panel { margin-top: 16px; padding: 16px; border: 1px solid var(--color-line); border-radius: 16px; background: var(--color-surface-2); }
.recovery-panel h3 { margin: 0; font-size: 14px; font-weight: 700; color: var(--color-ink); }
.recovery-panel p { margin: 8px 0 0; font-size: 12px; line-height: 1.7; color: var(--color-muted); }
.recovery-panel .recovery-small { color: var(--color-faint); }
.recovery-search { display: flex; gap: 8px; margin-top: 16px; }
.recovery-search input { flex: 1; min-width: 0; height: 40px; padding: 0 16px; border: 1px solid var(--color-line); border-radius: 12px; background: var(--color-surface); color: var(--color-ink); font: inherit; font-size: 14px; outline: none; }
.recovery-search input:focus { border-color: var(--color-primary); box-shadow: 0 0 0 4px var(--color-primary-50); }
.recovery-search .btn { flex-shrink: 0; height: 40px; }
.recovery-msg { color: var(--color-ink-2) !important; }
.recovery-results { display: flex; flex-direction: column; gap: 8px; margin: 16px 0 0; padding: 0; list-style: none; }
.recovery-results li { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 8px 16px; border: 1px solid var(--color-line); border-radius: 12px; background: var(--color-surface); font-size: 12px; color: var(--color-ink-2); }
.recovery-results b { color: var(--color-ink); font-weight: 700; }
.recovery-results .btn { flex-shrink: 0; }

</style>
