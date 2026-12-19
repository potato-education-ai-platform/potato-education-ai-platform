<script setup lang="ts">
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useSession } from '@/stores/session'
import { homeForRole, isAuthRole, type AuthRole } from '@/data/accounts'
import BrandMark from '@/components/art/BrandMark.vue'
import Icon from '@/components/common/Icon.vue'

const route = useRoute()
const router = useRouter()
const session = useSession()

interface DemoRoleOption {
  key: AuthRole
  label: string
  icon: string
  lead: string
  desc: string
}

// 四个身份入口：点击即进入对应工作台，不提交任何表单，也不调用任何接口。
const roleOptions: DemoRoleOption[] = [
  { key: 'student', label: '学生', icon: 'graduation', lead: '继续今天的学习', desc: '课程、作业、练习与成长记录' },
  { key: 'teacher', label: '教师', icon: 'presentation', lead: '安排今天的教学', desc: '备课、作业反馈与班级学情' },
  { key: 'parent', label: '家长', icon: 'heart', lead: '了解孩子的近况', desc: '学情报告、成长档案与家校沟通' },
  { key: 'admin', label: '管理员', icon: 'shield-check', lead: '查看学校运营全貌', desc: '课程、班级、教师与运营概览' }
]

const requestedRole = typeof route.query.role === 'string' ? route.query.role : ''
const suggested = computed<AuthRole | ''>(function () {
  return isAuthRole(requestedRole) ? requestedRole : ''
})

// 身份入口：只切换内存中的身份并进入对应工作台，不做真实身份认证。
function enter(role: AuthRole) {
  session.setRole(role)
  router.replace(homeForRole(role))
}

defineOptions({ name: 'common-view-LoginView' })
</script>

<template>
  <div class="login-page">
    <aside class="story" aria-label="马铃薯教育 · 身份入口">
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
        <p class="story-kicker"><span class="kicker-dot" aria-hidden="true"></span>产品体验</p>
        <h2>先找到自己的位置，<br /><span class="story-accent">再开始今天的学习。</span></h2>
        <p class="story-lead">学生、教师、家长与学校，在同一套学习空间里各就其位。选择一种身份，看看它对应的工作台。</p>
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
          <router-link class="head-link head-link--overview" to="/overview">
            <Icon name="grid" :size="16" />查看原型总览
          </router-link>
          <router-link class="head-link" to="/">
            <Icon name="arrow-l" :size="16" />返回官网
          </router-link>
        </nav>
      </header>

      <section class="login-panel" aria-labelledby="login-title">
        <p class="login-kicker">身份入口</p>
        <h1 id="login-title">选择身份，进入学习空间</h1>
        <p class="login-lead">
          选择身份，进入对应工作台。
          <span class="login-lead-note">当前为离线体验版，不进行真实身份认证，不会登录真实账号，不收集账号密码，也不会保存凭据。</span>
        </p>

        <div class="role-grid" role="group" aria-label="选择身份入口">
          <button
            v-for="item in roleOptions"
            :key="item.key"
            type="button"
            class="role-card"
            :class="['role-card--' + item.key, { 'is-suggested': suggested === item.key }]"
            :aria-label="'以' + item.label + '身份进入工作台'"
            @click="enter(item.key)"
          >
            <span class="role-head">
              <span class="role-icon"><Icon :name="item.icon" :size="20" /></span>
              <span class="role-name">{{ item.label }}</span>
            </span>
            <span class="role-lead">{{ item.lead }}</span>
            <span class="role-desc">{{ item.desc }}</span>
            <span class="role-cta">进入工作台<Icon name="arrow-r" :size="16" /></span>
          </button>
        </div>
      </section>

      <footer class="login-foot-bar">
        <span>© <span class="num">2026</span> 马铃薯教育</span>
        <router-link class="foot-overview" to="/overview">查看原型总览<Icon name="arrow-r" :size="16" /></router-link>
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
</style>
