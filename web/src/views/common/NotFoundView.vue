<script setup lang="ts">
import { computed } from 'vue'
import { useSession } from '@/stores/session'
import { homeForRole } from '@/data/accounts'
import BrandMark from '@/components/art/BrandMark.vue'
import Icon from '@/components/common/Icon.vue'

// 独立 404 页：公开、不重定向、不修改登录态、不请求接口；按当前登录角色给出返回入口。
const session = useSession()

const primary = computed(function () {
  if (session.authedRole) {
    return { to: homeForRole(session.authedRole), label: '返回工作台' }
  }
  return { to: '/', label: '返回官网首页' }
})

const ROLE_LABELS: Record<string, string> = { student: '学生端', teacher: '教师端', parent: '家长端', admin: '管理后台' }
const roleLabel = computed(function () {
  return session.authedRole ? (ROLE_LABELS[session.authedRole] || '工作台') : ''
})

defineOptions({ name: 'common-view-NotFoundView' })
</script>

<template>
  <div class="nf-page">
    <header class="nf-top">
      <router-link class="nf-brand" to="/" aria-label="马铃薯教育 官网首页">
        <BrandMark :size="36" />
        <span><strong>马铃薯教育</strong><small>K12 智慧学习平台</small></span>
      </router-link>
    </header>

    <main class="nf-main">
      <section class="nf-card" aria-labelledby="nf-title" aria-describedby="nf-desc">
        <p class="nf-code" aria-hidden="true">404</p>
        <p class="nf-kicker"><span class="nf-dot" aria-hidden="true"></span>PAGE NOT FOUND</p>
        <h1 id="nf-title">没有找到这个页面</h1>
        <p id="nf-desc" class="nf-desc">你访问的链接可能写错了，或者这个页面已经被移除。可以检查一下地址后重试，或从下面的入口回到熟悉的地方。</p>
        <div class="nf-actions">
          <router-link class="btn btn-primary nf-primary" :to="primary.to">
            <Icon name="arrow-l" :size="16" />{{ primary.label }}
          </router-link>
          <template v-if="session.authedRole">
            <span class="nf-role">当前已登录：{{ roleLabel }}，登录状态已保留</span>
          </template>
          <router-link v-else class="btn nf-secondary" to="/login">去登录</router-link>
        </div>
        <p v-if="session.authedRole" class="nf-hint">你也可以继续留在当前页面，或直接关闭标签页；登录状态不会因为这次访问而改变。</p>
      </section>
    </main>

    <footer class="nf-foot">马铃薯教育 · 让每一次学习都有清晰的下一步</footer>
  </div>
</template>

<style scoped>
.nf-page {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
  color: var(--color-ink);
  font-family: var(--font-sans);
  background:
    radial-gradient(520px 360px at 100% 0%, color-mix(in srgb, var(--color-accent) 14%, transparent), transparent 72%),
    radial-gradient(480px 340px at 0% 100%, color-mix(in srgb, var(--color-primary) 8%, transparent), transparent 74%),
    var(--color-canvas);
}
.nf-top {
  width: 100%;
  max-width: 1120px;
  margin: 0 auto;
  padding: 24px;
}
.nf-brand {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  color: var(--color-ink);
  text-decoration: none;
}
.nf-brand > span { display: flex; flex-direction: column; line-height: 1.25; }
.nf-brand strong { font-size: 20px; font-weight: 800; letter-spacing: .02em; }
.nf-brand small { font-size: 12px; color: var(--color-muted); }
.nf-main {
  flex: 1 1 auto;
  display: grid;
  place-items: center;
  width: 100%;
  padding: 16px 24px 48px;
}
.nf-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  width: 100%;
  max-width: 560px;
  min-width: 0;
  padding: 40px 32px;
  border: 1px solid var(--color-line);
  border-radius: 24px;
  background: var(--color-surface);
  box-shadow: 0 32px 64px -40px color-mix(in srgb, var(--color-primary-900) 34%, transparent);
  text-align: center;
}
.nf-code {
  margin: 0;
  font-size: clamp(72px, 18vw, 112px);
  line-height: 1;
  font-weight: 800;
  letter-spacing: -.04em;
  font-variant-numeric: tabular-nums;
  color: var(--color-primary);
  background: linear-gradient(135deg, var(--color-primary) 0%, var(--color-primary-400) 55%, var(--color-accent) 100%);
  -webkit-background-clip: text;
  background-clip: text;
  -webkit-text-fill-color: transparent;
}
.nf-kicker {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  margin: 16px 0 0;
  color: var(--color-primary-700);
  font-size: 12px;
  font-weight: 700;
  letter-spacing: .12em;
}
.nf-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--color-accent);
  box-shadow: 0 0 0 4px color-mix(in srgb, var(--color-accent) 20%, transparent);
}
.nf-card h1 {
  margin: 12px 0 0;
  font-size: clamp(22px, 3.2vw, 28px);
  line-height: 1.35;
  font-weight: 800;
  letter-spacing: -.01em;
}
.nf-desc {
  margin: 12px 0 0;
  max-width: 420px;
  color: var(--color-muted);
  font-size: 14px;
  line-height: 1.9;
}
.nf-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 12px;
  width: 100%;
  margin-top: 28px;
}
.nf-actions .btn {
  min-height: 44px;
  padding: 0 20px;
  justify-content: center;
  text-decoration: none;
}
.nf-secondary {
  border: 1px solid var(--color-line-2);
  background: var(--color-surface);
  color: var(--color-ink-2);
}
.nf-secondary:hover { border-color: var(--color-primary-300); color: var(--color-primary-700); }
.nf-role { color: var(--color-muted); font-size: 12px; line-height: 1.7; }
.nf-hint { margin: 16px 0 0; color: var(--color-faint); font-size: 12px; line-height: 1.7; }
.nf-foot {
  padding: 0 24px 28px;
  color: var(--color-faint);
  font-size: 12px;
  line-height: 1.6;
  text-align: center;
}
.nf-brand:focus-visible,
.nf-actions .btn:focus-visible { outline: 2px solid var(--color-primary); outline-offset: 3px; }
@media (max-width: 640px) {
  .nf-top { padding: 16px; }
  .nf-brand small { display: none; }
  .nf-main { padding: 8px 16px 32px; }
  .nf-card { padding: 28px 20px; border-radius: 20px; }
  .nf-actions { flex-direction: column; align-items: stretch; }
  .nf-actions .btn { width: 100%; }
}
@media (prefers-reduced-motion: reduce) {
  .nf-brand, .nf-actions .btn { transition: none; }
}
</style>