<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { SCREENS, ROLE_LABEL, screensByRole } from '@/data/screens'
import { useUi } from '@/stores/ui'
import PageHeader from '@/components/common/PageHeader.vue'
import Icon from '@/components/common/Icon.vue'
import AlertBar from '@/components/common/AlertBar.vue'
import {
  CAPS,
  CAP_LABEL,
  REGION_SCOPE,
  ROLES,
  ROLE_CAPS,
  ROLE_LABEL as PERM_ROLE_LABEL,
  ROLE_SCOPE,
  can
} from '@/utils/permissions'

const router = useRouter()
const ui = useUi()

const roles = [
  { key: 'student', name: '学生端', user: '马小薯 · 七年级 2 班', desc: '学习 / 作业 / AI 学伴 / 社区', icon: 'graduation', route: '/student/home' },
  { key: 'teacher', name: '教师端', user: '王老师 · 七年级数学', desc: '备课 / 批改 / 学情 / 直播', icon: 'briefcase', route: '/teacher/home' },
  { key: 'parent', name: '家长端', user: '马妈妈 · 家长', desc: '报告 / 沟通 / 缴费 / 守护', icon: 'heart', route: '/parent/home' },
  { key: 'admin', name: '管理后台', user: '张校长 · 系统管理员', desc: '大盘 / 审核 / 财务 / 设置', icon: 'database', route: '/admin/dashboard' }
]

const groups = computed(function () {
  return ['student', 'teacher', 'parent', 'admin', 'public'].map(function (r) {
    return { role: r, label: ROLE_LABEL[r], list: screensByRole(r) }
  })
})

const total = computed(function () { return SCREENS.length })
const fourEnd = computed(function () {
  return SCREENS.filter(function (s) {
    return s.role === 'student' || s.role === 'teacher' || s.role === 'parent' || s.role === 'admin'
  }).length
})

function scopeLabel(role: string): string {
  const s = ROLE_SCOPE[role as keyof typeof ROLE_SCOPE]
  return s ? s.label : ''
}

function capsText(role: string): string {
  const caps = ROLE_CAPS[role as keyof typeof ROLE_CAPS] || []
  return caps.map(function (c) { return CAP_LABEL[c] }).join(' · ')
}

// ---- 色板：色块直接用 var(--token) 上色，十六进制值在运行时解析，切换主题后自动刷新 ----
const semantic = [
  { name: '成功', main: '--color-success', bg: '--color-success-bg', use: '已完成 · 出勤 · 通过' },
  { name: '警告', main: '--color-warn', bg: '--color-warn-bg', use: '待确认 · 待批改 · 临近截止' },
  { name: '危险', main: '--color-danger', bg: '--color-danger-bg', use: '驳回 · 禁用 · 异常 · 退费' },
  { name: '信息', main: '--color-info', bg: '--color-info-bg', use: '提示 · 说明 · 进行中' }
]
const steps = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900]
const neutrals = [
  { name: '标题', token: '--color-ink' },
  { name: '正文', token: '--color-ink-2' },
  { name: '说明', token: '--color-muted' },
  { name: '占位', token: '--color-faint' },
  { name: '分割线', token: '--color-line' },
  { name: '页面底', token: '--color-canvas' }
]

const tick = ref(0)
let mo: MutationObserver | null = null
onMounted(function () {
  if (typeof MutationObserver === 'undefined') return
  mo = new MutationObserver(function () { tick.value = tick.value + 1 })
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
})
onBeforeUnmount(function () { if (mo) mo.disconnect() })

function hex(token: string): string {
  void tick.value
  if (typeof window === 'undefined') return ''
  const v = getComputedStyle(document.documentElement).getPropertyValue(token).trim()
  return v ? v.toUpperCase() : ''
}

defineOptions({ name: 'common-view-OverviewView' })
</script>

<template>
  <div>
    <PageHeader title="马铃薯教育 AI 学习平台" :subtitle="'四端 ' + fourEnd + ' 屏 + 登录 · Vue 3 + TypeScript · 演示数据'">
      <template #actions>
        <button class="btn" type="button" @click="ui.toast('演示控制台在顶栏右上角的漏斗图标里')">
          <Icon name="filter" :size="16" />演示控制台
        </button>
        <button class="btn btn-primary" type="button" @click="router.push('/login')">
          <Icon name="user" :size="16" />登录页
        </button>
      </template>
    </PageHeader>

    <section class="grid grid-4">
      <a
        v-for="r in roles"
        :key="r.key"
        class="card card-clickable" v-tilt
        :href="'#' + r.route"
        style="cursor: pointer"
        @click.prevent="router.push(r.route)"
      >
        <div class="card-body">
          <span class="tile-ico" style="margin-bottom: 12px">
            <Icon :name="r.icon" :size="22" />
          </span>
          <b style="font-size: 20px; font-weight: 600">{{ r.name }}</b>
          <p class="hint" style="margin-top: 4px">{{ r.user }}<br />{{ r.desc }}</p>
          <div class="row row-between" style="margin-top: 12px">
            <span class="tag">{{ screensByRole(r.key).length }} 屏</span>
            <span class="tag tag-info">{{ scopeLabel(r.key) }}</span>
          </div>
          <p class="hint cap-line">{{ capsText(r.key) }}</p>
          <div class="row row-between" style="margin-top: 12px">
            <span class="hint" style="color: var(--color-primary)">进入 →</span>
          </div>
        </div>
      </a>
    </section>

    <section class="grid grid-2" style="margin-top: 16px">
      <!-- 全部页面目录 -->
      <div class="card">
        <div class="card-head">
          <h3>全部页面目录</h3>
          <span class="tag" style="margin-left: auto">{{ total }} 屏</span>
        </div>
        <div class="card-body">
          <div class="grid grid-2">
            <div v-for="g in groups" :key="g.role">
              <div class="section-label" style="margin-bottom: 8px">{{ g.label }}（{{ g.list.length }}）</div>
              <ul class="col" style="gap: 4px">
                <li v-for="s in g.list" :key="s.id">
                  <a class="dir-link" :href="'#' + s.path" @click.prevent="router.push(s.path)">
                    <span>{{ s.title }}</span>
                    <span v-if="s.states && s.states.length > 1" class="tag tag-info" style="height: 18px">{{ s.states.length }} 状态</span>
                  </a>
                </li>
              </ul>
            </div>
          </div>
        </div>
      </div>

      <div class="stack">
        <div class="card">
          <div class="card-head">
            <h3>实现说明</h3>
            <span class="tag tag-solid" style="margin-left: auto">交付</span>
          </div>
          <div class="card-body">
            <ul class="steps hint" style="gap: 8px">
              <li><b>技术栈</b>：Vue 3 + TypeScript + Vue Router + Pinia，Tailwind CSS 编译后内联，交付单文件可离线运行。</li>
              <li><b>设计语言</b>：主色靛蓝 #3457E0、点缀琥珀 #F5A524；正文 14 / 注释 12 / 标题 20·24；栅格 12 列、间距 8 的倍数；卡片圆角 8、投影一级。</li>
              <li><b>接口契约</b>：/v1 前缀、返回 code / message / traceId、写操作带幂等键；前端不展示原始错误信息。</li>
              <li><b>图标与插画</b>：全部内联 SVG，无外链资源；线稿占位已替换为品牌插画。</li>
              <li><b>权限与配色</b>：<code>src/utils/permissions.ts</code> 是权限唯一事实源；色值与语义色见 <code>docs/配色与语义色映射表.md</code>。</li>
            </ul>
          </div>
        </div>

        <div class="card">
          <div class="card-head">
            <h3>交互与状态</h3>
            <span class="tag" style="margin-left: auto">验收</span>
          </div>
          <div class="card-body">
            <ul class="steps hint" style="gap: 8px">
              <li><b>状态分支</b>：同一屏多状态共用骨架，只换数据分支；空态给下一步行动，错误态写清「发生了什么 + 可以怎么做」。</li>
              <li><b>演示控制台</b>：左下角可切换页面状态（默认 / 空 / 错误 / 加载 / AI 降级 / 已缴清 / 锁定）与接口故障注入。</li>
              <li><b>响应式</b>：≤1200 / ≤1024 / ≤768 三档断点；学生与家长在 H5 形态下切换为底部导航。</li>
              <li><b>无障碍</b>：Tabs 支持方向键，浮层支持 Esc 与焦点归还，状态不只靠颜色表达。</li>
            </ul>
          </div>
        </div>

        <div class="card">
          <div class="card-head">
            <h3>待确认歧义</h3>
            <span class="tag tag-warn" style="margin-left: auto">剩余 5 条</span>
          </div>
          <div class="card-body">
            <AlertBar tone="warn" title="规格书 6.6 要求交付前闭环 13 项：已闭环 8 项，剩余 5 项">
              Q-04 次级入口落点、Q-05 全局搜索契约、Q-20 移动端独立稿、Q-21 一体机版式、Q-28 区域角色（仅汇总）与授权撤回后的界面降级。
            </AlertBar>
            <div class="row row-wrap" style="gap: 8px; margin-top: 10px">
              <span class="tag tag-ok">Q-01～Q-03 缺失页面</span>
              <span class="tag tag-ok">Q-13 作业提交流程落点</span>
              <span class="tag tag-ok">Q-19 家长端首屏密度</span>
              <span class="tag tag-ok">Q-26 分页契约</span>
              <span class="tag tag-ok">Q-28 权限可见范围（四端）</span>
              <span class="tag tag-ok">Q-31～Q-32 配色与语义色</span>
            </div>
            <p class="hint" style="margin-top: 8px">未闭环项一律走「待设计」提示，不自行扩展需求；完整清单见《前端开发规格书》第 6 章。</p>
          </div>
        </div>
      </div>
    </section>

    <section class="grid grid-2" style="margin-top: 16px">
      <!-- 权限与可见范围（Q-28） -->
      <div class="card">
        <div class="card-head">
          <h3>权限与可见范围</h3>
          <span class="tag tag-ok" style="margin-left: auto">Q-28 已落地</span>
        </div>
        <div class="card-body">
          <div class="row row-wrap" style="gap: 8px">
            <span v-for="r in ROLES" :key="r" class="tag tag-info">
              {{ PERM_ROLE_LABEL[r] }} · {{ ROLE_SCOPE[r].label }}（{{ ROLE_CAPS[r].length }} 项）
            </span>
            <span class="tag">{{ REGION_SCOPE.label }}</span>
          </div>
          <p class="hint" style="margin-top: 8px">
            分级可见口径：学生仅本人 · 家长仅授权孩子 · 教师仅本班 · 管理员本校聚合；区域角色只看汇总，本期不建。{{ REGION_SCOPE.desc }}
          </p>

          <div class="perm-wrap">
            <table class="perm">
              <thead>
                <tr>
                  <th scope="col">能力</th>
                  <th v-for="r in ROLES" :key="r" scope="col">{{ PERM_ROLE_LABEL[r] }}</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="c in CAPS" :key="c">
                  <th scope="row">{{ CAP_LABEL[c] }}</th>
                  <td v-for="r in ROLES" :key="r" :class="{ 'is-on': can(r, c) }">{{ can(r, c) ? '可见' : '—' }}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p class="hint" style="margin-top: 8px">
            前端隐藏不等于鉴权：接口按角色与数据范围二次校验；家长撤回授权后界面立即降级为不可见（入口在家长端个人中心）。
          </p>
        </div>
      </div>

      <!-- 配色与语义色映射表（Q-31 / Q-32） -->
      <div class="card">
        <div class="card-head">
          <h3>配色与语义色映射表</h3>
          <span class="tag tag-ok" style="margin-left: auto">Q-31 / Q-32 已落地</span>
        </div>
        <div class="card-body">
          <div class="section-label">语义色 · 全站固定，不随主题变化</div>
          <div class="tone-list">
            <div v-for="t in semantic" :key="t.name" class="tone-row">
              <span class="tone-chip" :style="{ background: 'var(' + t.main + ')' }" />
              <span class="tone-chip" :style="{ background: 'var(' + t.bg + ')' }" />
              <div class="tone-meta">
                <b>{{ t.name }}</b>
                <span class="hint">{{ t.use }}</span>
              </div>
              <code class="tone-code">{{ t.main.replace('--color-', '') }} · {{ hex(t.main) }}</code>
            </div>
          </div>

          <div class="section-label" style="margin-top: 16px">主色阶梯 · 随主题整体替换</div>
          <div class="ramp">
            <div v-for="s in steps" :key="s" class="ramp-item">
              <span class="ramp-chip" :style="{ background: 'var(--color-primary-' + s + ')' }" />
              <small class="num">{{ s }}</small>
            </div>
          </div>

          <div class="section-label" style="margin-top: 16px">中性色</div>
          <div class="neutral-row">
            <div v-for="n in neutrals" :key="n.token" class="neutral">
              <span class="ramp-chip" :style="{ background: 'var(' + n.token + ')' }" />
              <small>{{ n.name }}</small>
              <code class="tone-code">{{ hex(n.token) }}</code>
            </div>
          </div>

          <p class="hint" style="margin-top: 12px">
            令牌与 <code>src/styles/main.css</code> 的 @theme 一一对应；切换主题时主色与色值实时变化，语义色保持固定，保证状态含义稳定。完整对照表见 <code>docs/配色与语义色映射表.md</code>。
          </p>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.dir-link {
  display: flex; align-items: center; justify-content: space-between; gap: 8px;
  font-size: 12px; color: var(--color-ink-2); cursor: pointer;
  padding: 2px 0; transition: color .12s;
}
.dir-link:hover { color: var(--color-primary); }

/* 角色卡上的能力摘要：两行截断，避免四张卡高度不一致 */
.cap-line {
  margin-top: 8px;
  font-size: 12px;
  line-height: 1.6;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

/* 权限矩阵 */
.perm-wrap { margin-top: 12px; overflow-x: auto; }
.perm { width: 100%; border-collapse: collapse; font-size: 12px; }
.perm th, .perm td { padding: 6px 8px; text-align: center; white-space: nowrap; }
.perm thead th { color: var(--color-muted); font-weight: 600; border-bottom: 1px solid var(--color-line); }
.perm tbody th { text-align: left; font-weight: 500; color: var(--color-ink-2); }
.perm tbody tr + tr th, .perm tbody tr + tr td { border-top: 1px solid var(--color-surface-3); }
.perm td { color: var(--color-faint); }
.perm td.is-on { color: var(--color-success); font-weight: 600; }

/* 色板 */
.tone-list { display: flex; flex-direction: column; gap: 8px; margin-top: 8px; }
.tone-row { display: flex; align-items: center; gap: 8px; }
.tone-chip {
  width: 28px; height: 28px; flex-shrink: 0;
  border-radius: 6px; box-shadow: inset 0 0 0 1px rgba(16, 23, 40, .1);
}
.tone-meta { display: flex; flex-direction: column; min-width: 0; flex: 1; }
.tone-meta b { font-size: 13px; }
.tone-meta .hint { font-size: 11px; }
.tone-code { font-size: 11px; color: var(--color-muted); font-family: var(--font-mono); }
.ramp { display: flex; gap: 4px; margin-top: 8px; }
.ramp-item { display: flex; flex-direction: column; align-items: center; gap: 2px; flex: 1; min-width: 0; }
.ramp-chip {
  width: 100%; height: 26px; border-radius: 5px;
  box-shadow: inset 0 0 0 1px rgba(16, 23, 40, .1);
}
.ramp-item small { font-size: 10px; color: var(--color-faint); }
.neutral-row { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; margin-top: 8px; }
.neutral { display: flex; align-items: center; gap: 6px; }
.neutral .ramp-chip { width: 18px; height: 18px; flex-shrink: 0; }
.neutral small { font-size: 12px; color: var(--color-ink-2); }

@media (max-width: 768px) {
  .neutral-row { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .tone-code { display: none; }
}
</style>
