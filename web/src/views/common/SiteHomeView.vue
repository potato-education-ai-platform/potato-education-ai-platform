<script setup lang="ts">
import { computed, ref } from 'vue'
import BrandMark from '@/components/art/BrandMark.vue'
import Icon from '@/components/common/Icon.vue'
import { homeForRole, type AuthRole } from '@/data/accounts'
import { useSession } from '@/stores/session'

interface RoleCard {
  key: AuthRole
  title: string
  sub: string
  desc: string
  icon: string
  tone: string
}

const roleCards: RoleCard[] = [
  { key: 'student', title: '学生端', sub: '按自己的节奏，学得更扎实', desc: '课程、课堂、作业与成长记录在同一处。今天该做什么、下一步去哪里，一眼看清。', icon: 'graduation', tone: 'indigo' },
  { key: 'teacher', title: '教师端', sub: '把时间留给真正的教学', desc: '备课、课堂、作业反馈与学情分析有序衔接，让每一次讲评都更贴近学生的需要。', icon: 'presentation', tone: 'green' },
  { key: 'parent', title: '家长端', sub: '看见进步，也懂得如何陪伴', desc: '学情报告、成长档案与家校沟通，让关心落在具体的进步和及时的交流上。', icon: 'heart', tone: 'amber' },
  { key: 'admin', title: '管理后台', sub: '让学校管理更有依据', desc: '统一了解课程、班级、教师与校园运营，把繁杂事务安排得井井有条。', icon: 'shield-check', tone: 'blue' }
]

const session = useSession()
// 只读登录态：已登录时官网入口指向自己的工作台，并如实提示“切换身份需先退出登录”。
const authedRole = computed<AuthRole | ''>(function () { return session.authedRole })
const authedCard = computed(function () {
  return roleCards.find(function (role) { return role.key === authedRole.value }) || null
})
const switchHint = ref('')

function roleCardTo(role: RoleCard) {
  if (authedRole.value && role.key === authedRole.value) return homeForRole(role.key)
  return { path: '/login', query: { role: role.key } }
}
function roleCardAria(role: RoleCard): string {
  if (authedRole.value) {
    if (role.key === authedRole.value) return '进入' + role.title + '工作台'
    return '已登录' + (authedCard.value ? authedCard.value.title : '') + '，切换至' + role.title + '需先退出登录'
  }
  return '前往' + role.title + '登录页'
}
function roleEnterText(role: RoleCard): string {
  if (!authedRole.value) return '前往登录'
  return role.key === authedRole.value ? '进入工作台' : '切换需先退出登录'
}
function onRoleClick(event: MouseEvent, role: RoleCard) {
  if (!authedRole.value) { switchHint.value = ''; return }
  if (role.key === authedRole.value) { switchHint.value = ''; return }
  event.preventDefault()
  switchHint.value = '当前已登录' + (authedCard.value ? authedCard.value.title : '') + '。如需切换至' + role.title + '，请先进入工作台，在右上角账号菜单退出登录，再重新选择身份并输入账号和密码登录。'
}
// 锚点滚动：减少动效时直接跳转；不修改 hash，避免干扰 hash 路由。
function scrollTo(id: string) {
  const el = document.getElementById(id)
  if (!el) return
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
    document.documentElement.getAttribute('data-motion') === 'off'
  el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' })
}

defineOptions({ name: 'common-view-SiteHomeView' })
</script>

<template>
  <div id="site-top" class="site">
    <header class="site-head">
      <div class="site-wrap head-inner">
        <router-link class="brand-link" to="/" aria-label="马铃薯教育官网首页">
          <BrandMark :size="40" />
          <span class="brand-copy">
            <strong>马铃薯教育</strong>
            <small>K12 智慧学习平台</small>
          </span>
        </router-link>

        <nav class="site-nav" aria-label="功能介绍导航">
          <button type="button" @click="scrollTo('site-top')">首页</button>
          <button type="button" @click="scrollTo('feature-classroom')">课堂学习</button>
          <button type="button" @click="scrollTo('feature-homework')">作业反馈</button>
          <button type="button" @click="scrollTo('feature-ai')">AI 学伴</button>
          <button type="button" @click="scrollTo('feature-growth')">成长档案</button>
          <button type="button" @click="scrollTo('feature-school')">校园管理</button>
        </nav>

        <div class="head-actions">
          <router-link v-if="authedRole" class="site-btn site-btn--primary site-btn--sm" :to="session.home">进入工作台<Icon name="arrow-r" :size="16" /></router-link>
          <router-link v-else class="site-btn site-btn--primary site-btn--sm" to="/login">登录<Icon name="arrow-r" :size="16" /></router-link>
        </div>
      </div>
      <nav class="site-mobile-nav" aria-label="移动端页面导航">
        <div class="site-wrap mobile-nav-inner">
          <button type="button" @click="scrollTo('site-top')">首页</button>
          <button type="button" @click="scrollTo('roles')">角色入口</button>
          <button type="button" @click="scrollTo('platform')">核心功能</button>
          <button type="button" @click="scrollTo('principles')">教育理念</button>
        </div>
      </nav>
    </header>

    <main>
      <section class="hero" aria-labelledby="hero-title">
        <div class="site-wrap hero-grid">
          <div class="hero-copy">
            <p class="eyebrow"><span class="eyebrow-dot" aria-hidden="true"></span>面向 K12 的智慧学习平台</p>
            <h1 id="hero-title">让每一次学习，<br /><span class="hl">都有清晰的下一步。</span></h1>
            <p class="hero-lead">马铃薯教育连接学生、教师、家长与学校，把课程、作业、反馈与成长记录放进一个温暖而有序的学习空间。少一点手忙脚乱，多一点专注和笃定。</p>
            <div class="hero-actions">
              <router-link v-if="authedRole" class="site-btn site-btn--primary site-btn--lg" :to="session.home">进入我的工作台<Icon name="arrow-r" :size="18" /></router-link>
              <router-link v-else class="site-btn site-btn--primary site-btn--lg" to="/login">登录<Icon name="arrow-r" :size="18" /></router-link>
              <button type="button" class="site-btn site-btn--ghost site-btn--lg" @click="scrollTo('platform')">看看平台能做什么<Icon name="chev-d" :size="16" /></button>
            </div>
            <p v-if="authedCard" class="hero-session" role="status">
              <Icon name="shield-check" :size="16" />
              <span>当前已登录 <b>{{ authedCard.title }}</b>。需要切换身份时，请先在工作台右上角账号菜单退出登录，再重新输入对应端的账号和密码。</span>
            </p>
            <ul class="hero-facts">
              <li><Icon name="check-circle" :size="16" />从课堂到家庭，学习与成长都有迹可循</li>
              <li><Icon name="check-circle" :size="16" />课程 · 作业 · 反馈 · 成长，一条主线连接</li>
            </ul>
            <nav class="hero-index" aria-label="页面章节">
              <button type="button" @click="scrollTo('roles')">角色入口</button>
              <button type="button" @click="scrollTo('platform')">核心功能</button>
              <button type="button" @click="scrollTo('principles')">教育理念</button>
            </nav>
          </div>

          <div class="hero-stage" role="img" aria-label="今天的学习计划界面示意：三项学习任务已完成两项，本周成长 86%，连续学习 12 天，今日专注 96 分钟">
            <div class="stage-head">
              <span class="stage-kicker"><Icon name="calendar" :size="16" />第 <span class="num">16</span> 周 · 周一</span>
            </div>

            <div class="study-board">
              <div class="board-head">
                <div>
                  <span class="board-kicker">TODAY'S PLAN</span>
                  <h2>今天的学习计划</h2>
                </div>
                <span class="board-count"><strong class="num">2</strong><span class="num"> / 3</span></span>
              </div>
              <div class="progress-track"><i></i></div>
              <ul class="plan-list">
                <li class="plan-item is-done">
                  <span class="plan-mark"><Icon name="check" :size="16" /></span>
                  <span class="plan-text"><b>有理数的乘法</b><small>数学 · 今天 <span class="num">08:30</span></small></span>
                  <span class="plan-status">已完成</span>
                </li>
                <li class="plan-item is-current">
                  <span class="plan-mark"><Icon name="play" :size="14" /></span>
                  <span class="plan-text"><b>一次函数图像</b><small>数学 · 在线课堂</small></span>
                  <span class="plan-status">进行中</span>
                </li>
                <li class="plan-item">
                  <span class="plan-mark"><Icon name="book-open" :size="16" /></span>
                  <span class="plan-text"><b>Unit <span class="num">5</span> 核心词汇</b><small>英语 · 课后巩固</small></span>
                  <span class="plan-status">待学习</span>
                </li>
              </ul>
              <div class="board-tip">
                <span class="tip-mark"><Icon name="sparkles" :size="16" /></span>
                <p><b>小薯学伴</b>“把 k 和 b 的变化画在图上，一次函数就清楚多了。”</p>
              </div>
            </div>

            <div class="stage-stats">
              <div class="stage-stat"><span>本周成长</span><strong class="num">86%</strong></div>
              <div class="stage-stat"><span>连续学习</span><strong class="num">12 天</strong></div>
              <div class="stage-stat"><span>今日专注</span><strong class="num">96 分钟</strong></div>
            </div>
          </div>
        </div>
      </section>

      <div class="site-wrap hero-loop" aria-label="学习闭环">
        <div class="loop-intro">
          <span class="loop-mark"><Icon name="sparkles" :size="20" /></span>
          <div><b>一条完整的学习主线</b><small>从今天要学什么，到每一步成长被看见</small></div>
        </div>
        <ol class="loop-steps">
          <li><Icon name="calendar" :size="16" /><div><b>明确目标</b><small>今天学什么</small></div></li>
          <li><Icon name="book-open" :size="16" /><div><b>课堂学习</b><small>讲练结合</small></div></li>
          <li><Icon name="clipboard" :size="16" /><div><b>作业反馈</b><small>知道怎么改</small></div></li>
          <li><Icon name="chart" :size="16" /><div><b>学情分析</b><small>找到薄弱点</small></div></li>
          <li><Icon name="check-circle" :size="16" /><div><b>成长记录</b><small>看见每一步</small></div></li>
        </ol>
      </div>

      <section id="roles" class="section roles" aria-labelledby="roles-title">
        <div class="site-wrap">
          <header class="section-head">
            <div>
              <p class="eyebrow"><span class="eyebrow-no num">01</span>角色入口</p>
              <h2 id="roles-title">选对身份入口，进入属于你的工作空间</h2>
            </div>
            <p class="section-desc">
              从今天要学什么，到每一次作业反馈，再到班级与学校的整体节奏。四种身份各自通向一套清晰的工作空间。
              <span class="desc-note">点击任一角色，进入该端专属登录页；输入账号与密码并通过验证后，才会进入对应工作台。需要切换账号时，请先在右上角账号菜单退出登录，再重新选择角色并验证身份。</span>
            </p>
          </header>
          <p v-if="authedCard" class="roles-session" role="status">
            <Icon name="shield-check" :size="16" />
            <span>当前已登录 <b>{{ authedCard.title }}</b>（{{ session.user.name }}）。切换其他身份需先在工作台右上角账号菜单退出登录，再重新输入账号和密码。</span>
            <router-link :to="session.home">进入工作台<Icon name="arrow-r" :size="16" /></router-link>
          </p>
          <p v-if="switchHint" class="roles-hint" role="alert">
            <Icon name="info" :size="16" /><span>{{ switchHint }}</span>
          </p>
          <div class="role-grid">
            <router-link
              v-for="(role, index) in roleCards"
              :key="role.key"
              class="role-card"
              :class="'role-card--' + role.tone"
              :to="roleCardTo(role)"
              :aria-label="roleCardAria(role)"
              @click="onRoleClick($event, role)"
            >
              <span class="role-top">
                <span class="role-icon"><Icon :name="role.icon" :size="24" /></span>
                <span class="role-no num">0{{ index + 1 }}</span>
              </span>
              <h3>{{ role.title }}</h3>
              <p class="role-sub">{{ role.sub }}</p>
              <p class="role-desc">{{ role.desc }}</p>
              <span class="role-enter">{{ roleEnterText(role) }}<Icon name="arrow-r" :size="16" /></span>
            </router-link>
          </div>
        </div>
      </section>

      <section id="platform" class="section platform" aria-labelledby="platform-title">
        <div class="site-wrap">
          <header class="section-head">
            <div>
              <p class="eyebrow"><span class="eyebrow-no num">02</span>功能介绍</p>
              <h2 id="platform-title">把教与学，安放在清晰的节奏里</h2>
            </div>
            <p class="section-desc">围绕日常课堂与学习场景设计，每个功能都回答同一个问题：怎样让下一步更清楚？</p>
          </header>

          <div class="feature-grid">
            <article id="feature-classroom" class="feature-card feature-card--classroom">
              <div class="feature-copy">
                <span class="feature-icon"><Icon name="book-open" :size="24" /></span>
                <h3>课堂学习，连贯而扎实</h3>
                <p>课程中心、在线课堂与直播课堂相互衔接，课前有准备、课中有互动、课后能回看。</p>
                <div class="feature-tags"><span>课程中心</span><span>在线课堂</span><span>直播课堂</span></div>
              </div>
              <div class="class-visual" aria-hidden="true">
                <div class="class-row is-current">
                  <span class="class-time num">08:30</span>
                  <div><b>有理数的乘法</b><small>数学 · 七年级 <span class="num">2</span> 班</small></div>
                  <span class="class-live"></span>
                </div>
                <div class="class-row">
                  <span class="class-time num">10:00</span>
                  <div><b>Unit <span class="num">5</span> 词汇与阅读</b><small>英语 · 七年级 <span class="num">2</span> 班</small></div>
                </div>
                <div class="class-row">
                  <span class="class-time num">14:00</span>
                  <div><b>一次函数图像</b><small>数学 · 在线课堂</small></div>
                </div>
              </div>
            </article>

            <article id="feature-homework" class="feature-card feature-card--homework">
              <span class="feature-icon"><Icon name="clipboard" :size="24" /></span>
              <h3>作业与反馈，有始有终</h3>
              <p>从拍照上传、确认范围到收到批改结果，每一步都有回执。知道哪里做对了，更知道下一步怎么改。</p>
              <div class="workflow" aria-hidden="true">
                <div class="workflow-step"><span><Icon name="camera" :size="16" /></span><small>拍照上传</small></div>
                <div class="workflow-step"><span><Icon name="check" :size="16" /></span><small>确认范围</small></div>
                <div class="workflow-step"><span><Icon name="check-circle" :size="16" /></span><small>收到反馈</small></div>
              </div>
            </article>

            <article id="feature-ai" class="feature-card feature-card--ai">
              <span class="feature-icon"><Icon name="sparkles" :size="24" /></span>
              <h3>AI 学伴，陪你想明白</h3>
              <p>遇到不会的题，先问思路、再练同类题。用耐心的分步讲解，陪你走到“懂了”的那一步。</p>
              <div class="ai-demo" aria-hidden="true">“先别急着看答案，我们把这一步拆开看看。”</div>
            </article>

            <article id="feature-growth" class="feature-card feature-card--growth">
              <span class="feature-icon"><Icon name="chart" :size="24" /></span>
              <h3>成长看得见，关心有方向</h3>
              <p>学习报告与成长档案记录每一次认真；家校沟通让老师与家长看见同一份进步。</p>
              <div class="growth-demo" aria-hidden="true">
                <div class="growth-bars"><i style="height: 36%"></i><i style="height: 52%"></i><i style="height: 46%"></i><i style="height: 68%"></i><i style="height: 80%"></i><i style="height: 94%"></i></div>
                <div class="growth-copy"><small>本周学习状态</small><b>稳步向上</b></div>
              </div>
            </article>

            <article id="feature-school" class="feature-card feature-card--school">
              <span class="feature-icon"><Icon name="layers" :size="24" /></span>
              <h3>校园管理，井井有条</h3>
              <p>课程、班级、教师与运营数据统一呈现，让管理决策有依据、日常协作更顺畅。</p>
              <div class="school-demo" aria-hidden="true">
                <span><Icon name="users" :size="16" />班级与师生</span>
                <span><Icon name="book-open" :size="16" />课程与内容</span>
                <span><Icon name="shield-check" :size="16" />权限与安全</span>
              </div>
            </article>
          </div>
        </div>
      </section>

      <section id="principles" class="principles-section" aria-labelledby="principles-title">
        <div class="site-wrap">
          <div class="principles">
            <div class="principles-intro">
              <p class="eyebrow eyebrow--light"><span class="eyebrow-no num">03</span>我们的坚持</p>
              <h2 id="principles-title">好的教育产品，<br />应该让学习更安静。</h2>
              <p class="principles-lead">不制造焦虑，不堆砌提醒，不用无意义的动效抢走注意力。把复杂留给系统，把专注还给孩子。</p>
            </div>
            <div class="principle-list">
              <div class="principle">
                <span class="principle-no num">01</span>
                <div><h3>清晰</h3><p>每个任务都说清楚：要做什么、什么时候交、下一步去哪里。</p></div>
              </div>
              <div class="principle">
                <span class="principle-no num">02</span>
                <div><h3>温暖</h3><p>反馈先看见努力，再给出具体、做得到的改进建议。</p></div>
              </div>
              <div class="principle">
                <span class="principle-no num">03</span>
                <div><h3>可信</h3><p>不同身份看到各自需要的信息，孩子的成长被认真、稳妥地对待。</p></div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section class="cta-section">
        <div class="site-wrap">
          <div class="cta-panel">
            <div class="cta-copy">
              <p class="eyebrow">从今天开始</p>
              <h2>把下一节课，学得更明白。</h2>
              <p class="cta-desc">选择学生、教师、家长或管理后台入口，使用对应账号与密码登录，进入属于你的工作空间。</p>
            </div>
            <div class="cta-actions">
              <router-link v-if="authedRole" class="site-btn site-btn--primary site-btn--lg" :to="session.home">进入工作台<Icon name="arrow-r" :size="18" /></router-link>
              <router-link v-else class="site-btn site-btn--primary site-btn--lg" to="/login">登录<Icon name="arrow-r" :size="18" /></router-link>
              <button type="button" class="text-link cta-link-btn" @click="scrollTo('roles')">选择角色入口<Icon name="arrow-r" :size="16" /></button>
            </div>
          </div>
        </div>
      </section>
    </main>

    <footer class="site-footer">
      <div class="site-wrap footer-main">
        <div class="footer-brand">
          <router-link class="brand-link" to="/" aria-label="马铃薯教育官网首页">
            <BrandMark :size="40" />
            <span class="brand-copy"><strong>马铃薯教育</strong><small>K12 智慧学习平台</small></span>
          </router-link>
          <p class="footer-slogan">让每一次学习，都有清晰的下一步。</p>
          <p class="footer-demo">本机认证说明：账号与密码摘要仅保存在当前浏览器，不发送到服务器；跨设备登录、真实身份认证与权限控制需接入学校统一认证服务。</p>
        </div>
        <nav class="footer-cols" aria-label="页脚导航">
          <div class="footer-col">
            <h4>页面导航</h4>
            <button type="button" @click="scrollTo('site-top')">首页</button>
            <button type="button" @click="scrollTo('platform')">功能介绍</button>
            <button type="button" @click="scrollTo('principles')">教育理念</button>
          </div>
          <div class="footer-col">
            <h4>登录入口</h4>
            <router-link to="/login?role=student">学生端登录</router-link>
            <router-link to="/login?role=teacher">教师端登录</router-link>
            <router-link to="/login?role=parent">家长端登录</router-link>
            <router-link to="/login?role=admin">管理员登录</router-link>
          </div>
          <div class="footer-col">
            <h4>快速开始</h4>
            <router-link v-if="authedRole" :to="session.home">进入工作台</router-link>
            <router-link v-else to="/login">登录</router-link>
            <button type="button" @click="scrollTo('roles')">选择角色入口</button>
            <button type="button" @click="scrollTo('platform')">查看功能介绍</button>
          </div>
        </nav>
      </div>
      <div class="site-wrap footer-bottom">
        <span>© <span class="num">2026</span> 马铃薯教育 · MALINGSHU TECH</span>
        <span>用心连接每一次教与学</span>
      </div>
    </footer>
  </div>
</template>

<style scoped>
/* 字号只用 12 / 14 / 20 / 24px；间距为 8 的倍数；颜色全部取自设计令牌。 */
.site {
  --site-max: 1180px;
  min-height: 100vh;
  overflow-x: clip;
  color: var(--color-ink);
  background: var(--color-surface);
  font-family: var(--font-sans);
}
.site-wrap { width: min(var(--site-max), calc(100% - 48px)); margin: 0 auto; }

/* ---------- 吸顶导航 ---------- */
.site-head {
  position: sticky; top: 0; z-index: 50;
  background: color-mix(in srgb, var(--color-surface) 88%, transparent);
  -webkit-backdrop-filter: blur(16px) saturate(1.25);
  backdrop-filter: blur(16px) saturate(1.25);
  border-bottom: 1px solid color-mix(in srgb, var(--color-line) 80%, transparent);
}
.head-inner { display: flex; align-items: center; gap: 24px; min-height: 72px; }
.brand-link { display: inline-flex; align-items: center; flex-shrink: 0; gap: 16px; color: var(--color-ink); text-decoration: none; border-radius: 12px; }
.brand-copy { display: flex; flex-direction: column; line-height: 1.25; }
.brand-copy strong { font-size: 20px; font-weight: 800; letter-spacing: .03em; color: var(--color-ink); }
.brand-copy small { font-size: 12px; font-weight: 500; letter-spacing: .08em; color: var(--color-muted); }
.site-nav { display: flex; align-items: center; gap: 8px; margin-left: 16px; }
.site-nav button {
  display: inline-flex; align-items: center; gap: 8px; min-height: 40px; padding: 0 16px;
  border: 0; border-radius: 999px; background: transparent; color: var(--color-ink-2);
  font-size: 14px; font-weight: 500; cursor: pointer; transition: background .16s, color .16s;
}
.site-nav button:hover { background: var(--color-surface-3); color: var(--color-ink); }
.nav-no { font-size: 12px; font-weight: 600; letter-spacing: .04em; color: var(--color-primary-600); }
.head-actions { display: flex; align-items: center; gap: 8px; margin-left: auto; }
.head-ghost {
  display: inline-flex; align-items: center; min-height: 40px; padding: 0 16px; border-radius: 999px;
  color: var(--color-ink-2); font-size: 14px; font-weight: 500; text-decoration: none;
  transition: background .16s, color .16s;
}
.head-ghost:hover { background: var(--color-surface-3); color: var(--color-ink); }

/* ---------- 按钮 ---------- */
.site-btn {
  display: inline-flex; align-items: center; justify-content: center; gap: 8px; min-height: 48px; padding: 0 24px;
  border: 1px solid transparent; border-radius: 999px; font-size: 14px; font-weight: 600; line-height: 1;
  white-space: nowrap; cursor: pointer; text-decoration: none;
  transition: transform .18s var(--ease-out), background .18s, border-color .18s, box-shadow .18s, color .18s;
}
.site-btn--sm { min-height: 40px; padding: 0 16px; }
.site-btn--lg { min-height: 56px; padding: 0 24px; border-radius: 16px; }
.site-btn--primary {
  color: var(--color-surface); border-color: var(--color-primary-700);
  background: linear-gradient(180deg, var(--color-primary-500) 0%, var(--color-primary-600) 100%);
  box-shadow: 0 16px 32px -24px color-mix(in srgb, var(--color-primary) 72%, transparent), inset 0 1px 0 color-mix(in srgb, var(--color-surface) 22%, transparent);
}
.site-btn--primary:hover {
  background: linear-gradient(180deg, var(--color-primary-600) 0%, var(--color-primary-700) 100%);
  transform: translateY(-2px);
  box-shadow: 0 16px 32px -20px color-mix(in srgb, var(--color-primary) 76%, transparent);
}
.site-btn--primary:active { transform: translateY(0); }
.site-btn--ghost { color: var(--color-ink-2); background: var(--color-surface); border-color: var(--color-line-2); }
.site-btn--ghost:hover { color: var(--color-primary-700); border-color: var(--color-primary-200); background: var(--color-primary-50); transform: translateY(-2px); }

.site a:focus-visible, .site button:focus-visible { outline: 2px solid var(--color-primary); outline-offset: 3px; }
.site-footer a:focus-visible, .site-footer button:focus-visible { outline-color: var(--color-accent-300); }

/* ---------- 通用小标题 ---------- */
.eyebrow { display: inline-flex; align-items: center; gap: 8px; margin: 0; font-size: 12px; font-weight: 700; letter-spacing: .1em; color: var(--color-primary-700); }
.eyebrow-dot { width: 8px; height: 8px; border-radius: 50%; background: var(--color-accent); box-shadow: 0 0 0 4px color-mix(in srgb, var(--color-accent) 20%, transparent); }
.eyebrow-no {
  display: inline-flex; align-items: center; justify-content: center; min-width: 24px; height: 24px; padding: 0 8px;
  border: 1px solid color-mix(in srgb, var(--color-primary) 22%, transparent); border-radius: 999px;
  font-size: 12px; letter-spacing: .04em; color: var(--color-primary-700);
}
.eyebrow--light { color: color-mix(in srgb, var(--color-surface) 74%, transparent); }
.eyebrow--light .eyebrow-no { border-color: color-mix(in srgb, var(--color-surface) 24%, transparent); color: var(--color-accent-300); }

/* ---------- 首屏 ---------- */
.hero {
  position: relative; overflow: hidden; border-bottom: 1px solid var(--color-line);
  background:
    radial-gradient(560px 360px at 4% 0%, color-mix(in srgb, var(--color-primary) 9%, transparent), transparent 72%),
    radial-gradient(520px 340px at 96% 18%, color-mix(in srgb, var(--color-accent) 13%, transparent), transparent 74%),
    var(--color-canvas);
}
.hero::before {
  content: ""; position: absolute; inset: 0; pointer-events: none;
  background-image:
    linear-gradient(to right, color-mix(in srgb, var(--color-line) 64%, transparent) 1px, transparent 1px),
    linear-gradient(to bottom, color-mix(in srgb, var(--color-line) 64%, transparent) 1px, transparent 1px);
  background-size: 64px 64px;
  -webkit-mask-image: radial-gradient(ellipse 86% 76% at 30% 44%, var(--color-ink) 0%, transparent 78%);
  mask-image: radial-gradient(ellipse 86% 76% at 30% 44%, var(--color-ink) 0%, transparent 78%);
}
.hero-grid { position: relative; display: grid; grid-template-columns: minmax(0, 1.04fr) minmax(0, .96fr); gap: 56px; align-items: center; padding: 72px 0 80px; }
.hero-copy { max-width: 560px; }
.hero-copy h1 { margin: 24px 0 0; font-size: 24px; line-height: 1.55; font-weight: 800; letter-spacing: -.01em; color: var(--color-ink); text-wrap: balance; }
.hero-copy h1 .hl { color: var(--color-primary-800); box-shadow: inset 0 -.2em 0 color-mix(in srgb, var(--color-accent) 46%, transparent); }
.hero-lead { margin: 24px 0 0; max-width: 520px; font-size: 14px; line-height: 1.95; color: var(--color-muted); }
.hero-actions { display: flex; flex-wrap: wrap; gap: 16px; margin-top: 32px; }
.hero-facts { display: flex; flex-wrap: wrap; gap: 8px 24px; margin: 24px 0 0; }
.hero-facts li { display: inline-flex; align-items: center; gap: 8px; font-size: 12px; line-height: 1.6; color: var(--color-muted); }
.hero-facts .ico { color: var(--color-success); }
.hero-index { display: none; }

.hero-stage {
  position: relative; isolation: isolate; padding: 24px; border-radius: 32px; color: var(--color-surface);
  background:
    radial-gradient(320px 240px at 100% 0%, color-mix(in srgb, var(--color-accent) 26%, transparent), transparent 72%),
    linear-gradient(152deg, var(--color-primary-900) 0%, var(--color-primary-700) 56%, var(--color-primary-600) 100%);
  box-shadow: 0 40px 72px -40px color-mix(in srgb, var(--color-primary-900) 72%, transparent);
}
.hero-stage::before {
  content: ""; position: absolute; inset: 0; z-index: -1; border-radius: inherit; pointer-events: none; opacity: .55;
  background-image: radial-gradient(color-mix(in srgb, var(--color-surface) 22%, transparent) 1px, transparent 1px);
  background-size: 24px 24px;
  -webkit-mask-image: radial-gradient(circle at 82% 8%, var(--color-surface) 0%, transparent 62%);
  mask-image: radial-gradient(circle at 82% 8%, var(--color-surface) 0%, transparent 62%);
}
.hero-stage::after {
  content: ""; position: absolute; right: -96px; bottom: -96px; z-index: -1; width: 240px; height: 240px; border-radius: 50%; pointer-events: none;
  border: 1px solid color-mix(in srgb, var(--color-surface) 15%, transparent);
  box-shadow: 0 0 0 32px color-mix(in srgb, var(--color-surface) 3%, transparent), 0 0 0 64px color-mix(in srgb, var(--color-surface) 2%, transparent);
}
.stage-head { display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 0 8px 16px; }
.stage-kicker { display: inline-flex; align-items: center; gap: 8px; font-size: 12px; font-weight: 600; letter-spacing: .04em; color: color-mix(in srgb, var(--color-surface) 78%, transparent); }
.study-board { position: relative; z-index: 1; padding: 24px; border-radius: 24px; color: var(--color-ink); background: var(--color-surface); box-shadow: 0 24px 48px -24px color-mix(in srgb, var(--color-primary-900) 60%, transparent); }
.board-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; }
.board-kicker { display: block; font-size: 12px; font-weight: 700; letter-spacing: .14em; color: var(--color-faint); }
.board-head h2 { margin: 8px 0 0; font-size: 20px; line-height: 1.4; font-weight: 700; letter-spacing: -.01em; color: var(--color-ink); }
.board-count { display: inline-flex; align-items: baseline; color: var(--color-primary-700); font-weight: 700; line-height: 1; white-space: nowrap; }
.board-count strong { font-size: 24px; }
.board-count span { font-size: 12px; color: var(--color-muted); }
.progress-track { height: 8px; margin-top: 16px; border-radius: 999px; background: var(--color-surface-3); overflow: hidden; }
.progress-track i { display: block; width: 66.67%; height: 100%; border-radius: inherit; background: linear-gradient(90deg, var(--color-primary-400), var(--color-primary-600)); }
.plan-list { display: flex; flex-direction: column; gap: 8px; margin: 16px 0 0; }
.plan-item { display: flex; align-items: center; gap: 16px; padding: 8px 16px; border: 1px solid var(--color-line); border-radius: 16px; background: var(--color-surface); }
.plan-item.is-done { background: var(--color-surface-2); }
.plan-item.is-current { border-color: var(--color-primary-200); background: color-mix(in srgb, var(--color-primary-50) 84%, var(--color-surface)); }
.plan-mark { display: grid; place-items: center; width: 32px; height: 32px; flex-shrink: 0; border-radius: 8px; background: var(--color-surface-3); color: var(--color-faint); }
.is-done .plan-mark { background: var(--color-success-bg); color: var(--color-success); }
.is-current .plan-mark { background: var(--color-primary); color: var(--color-surface); }
.plan-text { display: flex; flex-direction: column; flex: 1; min-width: 0; }
.plan-text b { font-size: 14px; font-weight: 600; line-height: 1.5; color: var(--color-ink); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.plan-text small { font-size: 12px; line-height: 1.5; color: var(--color-muted); }
.plan-status { flex-shrink: 0; font-size: 12px; font-weight: 600; color: var(--color-faint); white-space: nowrap; }
.is-done .plan-status { color: var(--color-success); }
.is-current .plan-status { color: var(--color-primary-700); }
.board-tip { display: flex; align-items: flex-start; gap: 16px; margin-top: 16px; padding: 16px; border: 1px solid color-mix(in srgb, var(--color-accent) 26%, transparent); border-radius: 16px; background: var(--color-accent-50); }
.tip-mark { display: grid; place-items: center; width: 32px; height: 32px; flex-shrink: 0; border-radius: 8px; background: var(--color-surface); color: var(--color-accent-700); }
.board-tip p { margin: 0; font-size: 12px; line-height: 1.7; color: var(--color-ink-2); }
.board-tip b { display: block; font-size: 12px; font-weight: 700; color: var(--color-ink); }
.stage-stats { position: relative; z-index: 1; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; padding: 16px 8px 0; }
.stage-stat { padding-left: 16px; border-left: 1px solid color-mix(in srgb, var(--color-surface) 14%, transparent); }
.stage-stat:first-child { padding-left: 0; border-left: 0; }
.stage-stat span { display: block; font-size: 12px; line-height: 1.5; color: color-mix(in srgb, var(--color-surface) 62%, transparent); }
.stage-stat strong { display: block; margin-top: 8px; font-size: 20px; font-weight: 700; line-height: 1.2; color: var(--color-surface); white-space: nowrap; }

/* ---------- 区块标题 ---------- */
.section { padding: 96px 0; }
.section-head { display: grid; grid-template-columns: minmax(0, 1.02fr) minmax(0, .98fr); gap: 48px; align-items: end; margin-bottom: 48px; }
.section-head h2 { margin: 16px 0 0; font-size: 24px; line-height: 1.5; font-weight: 800; letter-spacing: -.01em; color: var(--color-ink); text-wrap: balance; }
.section-desc { margin: 0; font-size: 14px; line-height: 1.9; color: var(--color-muted); }
.desc-note { display: block; margin-top: 8px; font-size: 12px; line-height: 1.7; color: var(--color-ink-2); }

/* ---------- 适用角色 ---------- */
.roles { scroll-margin-top: 88px; background: var(--color-surface); border-bottom: 1px solid var(--color-line); }
.role-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 16px; }
.role-card {
  --tone: var(--color-primary-700);
  --tone-soft: var(--color-primary-50);
  display: flex; flex-direction: column; align-items: flex-start; min-width: 0;
  padding: 32px 24px 24px; border: 1px solid var(--color-line); border-radius: 24px;
  background: var(--color-surface); color: var(--color-ink); text-decoration: none;
  transition: transform .18s var(--ease-out), border-color .18s, box-shadow .18s;
}
.role-card--green { --tone: var(--color-success); --tone-soft: var(--color-success-bg); }
.role-card--amber { --tone: var(--color-accent-700); --tone-soft: var(--color-accent-50); }
.role-card--blue { --tone: var(--color-info); --tone-soft: var(--color-info-bg); }
.role-card:hover { transform: translateY(-2px); border-color: color-mix(in srgb, var(--tone) 36%, var(--color-line)); box-shadow: 0 24px 40px -32px color-mix(in srgb, var(--color-primary-900) 36%, transparent); }
.role-top { display: flex; align-items: center; justify-content: space-between; width: 100%; gap: 16px; margin-bottom: 24px; }
.role-icon { display: grid; place-items: center; width: 48px; height: 48px; border-radius: 16px; background: var(--tone-soft); color: var(--tone); }
.role-no { font-size: 12px; font-weight: 700; letter-spacing: .08em; color: var(--color-faint); }
.role-card h3 { margin: 0; font-size: 20px; line-height: 1.4; font-weight: 700; letter-spacing: -.01em; color: var(--color-ink); }
.role-sub { margin: 8px 0 0; font-size: 14px; font-weight: 600; line-height: 1.6; color: var(--color-ink-2); }
.role-desc { margin: 8px 0 24px; font-size: 12px; line-height: 1.8; color: var(--color-muted); }
.role-enter { display: flex; align-items: center; gap: 8px; width: 100%; margin-top: auto; padding-top: 16px; border-top: 1px solid var(--color-line); font-size: 14px; font-weight: 700; color: var(--tone); }
.role-enter .ico { transition: transform .18s var(--ease-out); }
.role-card:hover .role-enter .ico { transform: translateX(2px); }

/* ---------- 平台能力 ---------- */
.platform { scroll-margin-top: 88px; background: var(--color-canvas); border-bottom: 1px solid var(--color-line); }
.feature-grid { display: grid; grid-template-columns: repeat(12, minmax(0, 1fr)); gap: 16px; }
.feature-card { display: flex; flex-direction: column; align-items: flex-start; min-width: 0; padding: 32px; border: 1px solid var(--color-line); border-radius: 24px; background: var(--color-surface); box-shadow: 0 1px 2px color-mix(in srgb, var(--color-ink) 3%, transparent); }
.feature-card--classroom { grid-column: span 7; display: grid; grid-template-columns: minmax(0, 1.05fr) minmax(0, .95fr); gap: 24px; align-items: center; color: var(--color-surface); border-color: transparent; background: radial-gradient(320px 240px at 100% 0%, color-mix(in srgb, var(--color-accent) 24%, transparent), transparent 72%), linear-gradient(150deg, var(--color-primary-900) 0%, var(--color-primary-700) 100%); box-shadow: 0 32px 56px -40px color-mix(in srgb, var(--color-primary-900) 70%, transparent); }
.feature-card--homework { grid-column: span 5; }
.feature-card--ai { grid-column: span 4; background: var(--color-accent-50); border-color: color-mix(in srgb, var(--color-accent) 20%, var(--color-line)); }
.feature-card--growth { grid-column: span 4; }
.feature-card--school { grid-column: span 4; background: var(--color-surface-2); }
.feature-icon { display: grid; place-items: center; width: 48px; height: 48px; flex-shrink: 0; border-radius: 16px; background: var(--color-primary-50); color: var(--color-primary-700); }
.feature-card--classroom .feature-icon { background: color-mix(in srgb, var(--color-surface) 12%, transparent); color: var(--color-surface); }
.feature-card--ai .feature-icon { background: var(--color-surface); color: var(--color-accent-700); }
.feature-card h3 { margin: 24px 0 0; font-size: 20px; line-height: 1.45; font-weight: 700; letter-spacing: -.01em; color: var(--color-ink); }
.feature-card--classroom h3 { font-size: 24px; color: var(--color-surface); }
.feature-card p { margin: 16px 0 24px; font-size: 14px; line-height: 1.85; color: var(--color-muted); }
.feature-card--classroom p { color: color-mix(in srgb, var(--color-surface) 76%, transparent); }
.feature-tags { display: flex; flex-wrap: wrap; gap: 8px; }
.feature-tags span { display: inline-flex; align-items: center; min-height: 32px; padding: 0 16px; border: 1px solid color-mix(in srgb, var(--color-surface) 22%, transparent); border-radius: 999px; font-size: 12px; line-height: 1.4; color: color-mix(in srgb, var(--color-surface) 82%, transparent); }
.class-visual { display: flex; flex-direction: column; gap: 8px; }
.class-row { display: flex; align-items: center; gap: 16px; padding: 16px; border: 1px solid color-mix(in srgb, var(--color-surface) 10%, transparent); border-radius: 16px; background: color-mix(in srgb, var(--color-surface) 8%, transparent); }
.class-row.is-current { border-color: transparent; background: var(--color-surface); box-shadow: 0 16px 32px -24px color-mix(in srgb, var(--color-primary-900) 70%, transparent); }
.class-time { flex-shrink: 0; width: 40px; font-size: 12px; font-weight: 600; color: color-mix(in srgb, var(--color-surface) 58%, transparent); }
.class-row.is-current .class-time { color: var(--color-primary-700); }
.class-row div { flex: 1; min-width: 0; }
.class-row b { display: block; font-size: 14px; font-weight: 600; line-height: 1.45; color: var(--color-surface); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.class-row small { display: block; font-size: 12px; line-height: 1.5; color: color-mix(in srgb, var(--color-surface) 55%, transparent); }
.class-row.is-current b { color: var(--color-ink); }
.class-row.is-current small { color: var(--color-muted); }
.class-live { width: 8px; height: 8px; flex-shrink: 0; border-radius: 50%; background: var(--color-success); box-shadow: 0 0 0 4px var(--color-success-bg); }
.workflow { position: relative; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; width: 100%; margin-top: auto; padding-top: 24px; }
.workflow::before { content: ""; position: absolute; top: 44px; left: 16%; right: 16%; height: 1px; background: var(--color-line-2); }
.workflow-step { position: relative; z-index: 1; display: flex; flex-direction: column; align-items: center; gap: 8px; text-align: center; }
.workflow-step span { display: grid; place-items: center; width: 40px; height: 40px; border-radius: 12px; background: var(--color-surface-3); color: var(--color-primary-700); }
.workflow-step:last-child span { background: var(--color-primary-50); color: var(--color-primary); }
.workflow-step small { font-size: 12px; font-weight: 500; line-height: 1.4; color: var(--color-muted); white-space: nowrap; }
.ai-demo { width: 100%; margin-top: auto; padding: 16px; border: 1px solid color-mix(in srgb, var(--color-accent) 20%, transparent); border-radius: 16px 16px 16px 4px; background: var(--color-surface); font-size: 14px; line-height: 1.8; color: var(--color-ink-2); }
.growth-demo { display: flex; align-items: flex-end; gap: 16px; width: 100%; margin-top: auto; padding-top: 0; }
.growth-bars { display: flex; flex: 1; align-items: flex-end; gap: 8px; height: 72px; border-bottom: 1px solid var(--color-line); }
.growth-bars i { flex: 1; min-height: 8px; border-radius: 4px 4px 0 0; background: linear-gradient(180deg, var(--color-primary-300), var(--color-primary-500)); }
.growth-bars i:last-child { background: linear-gradient(180deg, var(--color-accent-300), var(--color-accent-500)); }
.growth-copy { flex-shrink: 0; padding-bottom: 8px; }
.growth-copy small { display: block; font-size: 12px; color: var(--color-muted); white-space: nowrap; }
.growth-copy b { display: block; margin-top: 8px; font-size: 14px; font-weight: 700; color: var(--color-ink); white-space: nowrap; }
.school-demo { display: flex; flex-direction: column; gap: 8px; width: 100%; margin-top: auto; }
.school-demo span { display: inline-flex; align-items: center; gap: 8px; min-height: 40px; padding: 0 16px; border: 1px solid var(--color-line); border-radius: 12px; background: var(--color-surface); font-size: 12px; font-weight: 500; color: var(--color-ink-2); }
.school-demo .ico { color: var(--color-primary-700); }

/* ---------- 教育理念 ---------- */
.principles-section { scroll-margin-top: 88px; padding: 96px 0; background: var(--color-surface); }
.principles { position: relative; overflow: hidden; display: grid; grid-template-columns: minmax(0, .92fr) minmax(0, 1.08fr); gap: 56px; padding: 56px; border-radius: 32px; color: var(--color-surface); background: radial-gradient(420px 300px at 100% 0%, color-mix(in srgb, var(--color-accent) 22%, transparent), transparent 70%), linear-gradient(145deg, var(--color-primary-900) 0%, var(--color-primary-800) 100%); }
.principles::after { content: ""; position: absolute; right: -96px; bottom: -128px; width: 320px; height: 320px; border-radius: 50%; border: 1px solid color-mix(in srgb, var(--color-surface) 12%, transparent); box-shadow: 0 0 0 40px color-mix(in srgb, var(--color-surface) 3%, transparent), 0 0 0 80px color-mix(in srgb, var(--color-surface) 2%, transparent); pointer-events: none; }
.principles-intro, .principle-list { position: relative; z-index: 1; }
.principles-intro h2 { margin: 16px 0 0; font-size: 24px; line-height: 1.5; font-weight: 800; letter-spacing: -.01em; color: var(--color-surface); }
.principles-lead { margin: 24px 0 0; max-width: 430px; font-size: 14px; line-height: 1.9; color: color-mix(in srgb, var(--color-surface) 70%, transparent); }
.principle-list { display: flex; flex-direction: column; align-self: center; }
.principle { display: grid; grid-template-columns: 40px minmax(0, 1fr); gap: 16px; padding: 24px 0; border-top: 1px solid color-mix(in srgb, var(--color-surface) 14%, transparent); }
.principle:first-child { padding-top: 0; border-top: 0; }
.principle:last-child { padding-bottom: 0; }
.principle-no { font-size: 20px; font-weight: 700; line-height: 1.5; color: var(--color-accent-300); }
.principle h3 { margin: 0; font-size: 20px; font-weight: 700; line-height: 1.5; color: var(--color-surface); }
.principle p { margin: 8px 0 0; font-size: 14px; line-height: 1.8; color: color-mix(in srgb, var(--color-surface) 70%, transparent); }

/* ---------- 结尾行动区 ---------- */
.cta-section { padding: 0 0 96px; background: var(--color-surface); }
.cta-panel { position: relative; overflow: hidden; display: flex; align-items: center; justify-content: space-between; gap: 32px; padding: 48px; border: 1px solid color-mix(in srgb, var(--color-accent) 24%, var(--color-line)); border-radius: 28px; background: radial-gradient(400px 260px at 100% 0%, color-mix(in srgb, var(--color-accent) 18%, transparent), transparent 72%), var(--color-accent-50); }
.cta-panel::after { content: ""; position: absolute; right: -80px; top: -96px; width: 240px; height: 240px; border-radius: 50%; border: 1px solid color-mix(in srgb, var(--color-accent) 28%, transparent); box-shadow: 0 0 0 32px color-mix(in srgb, var(--color-accent) 6%, transparent); pointer-events: none; }
.cta-copy { position: relative; z-index: 1; max-width: 640px; }
.cta-copy h2 { margin: 16px 0 0; font-size: 24px; line-height: 1.5; font-weight: 800; letter-spacing: -.01em; color: var(--color-ink); }
.cta-desc { margin: 16px 0 0; font-size: 14px; line-height: 1.85; color: var(--color-ink-2); }
.cta-actions { position: relative; z-index: 1; display: flex; flex-direction: column; align-items: flex-start; gap: 16px; flex-shrink: 0; }
.text-link { display: inline-flex; align-items: center; gap: 8px; padding: 8px 0; border: 0; background: transparent; color: var(--color-primary-700); font-size: 14px; font-weight: 600; text-decoration: none; cursor: pointer; }
.text-link:hover { color: var(--color-primary-800); text-decoration: underline; text-underline-offset: 4px; }

/* ---------- 页脚 ---------- */
.site-footer { color: var(--color-surface); background: linear-gradient(165deg, var(--color-primary-900) 0%, var(--color-primary-800) 100%); }
.footer-main { display: flex; justify-content: space-between; gap: 64px; padding: 64px 0 48px; }
.footer-brand { max-width: 360px; }
.site-footer .brand-link { color: var(--color-surface); }
.site-footer .brand-copy strong { color: var(--color-surface); }
.site-footer .brand-copy small { color: color-mix(in srgb, var(--color-surface) 62%, transparent); }
.footer-slogan { margin: 24px 0 0; font-size: 14px; line-height: 1.8; color: color-mix(in srgb, var(--color-surface) 78%, transparent); }
.footer-demo { margin: 8px 0 0; font-size: 12px; line-height: 1.7; color: color-mix(in srgb, var(--color-surface) 58%, transparent); }
.footer-cols { display: flex; gap: 64px; }
.footer-col { display: flex; flex-direction: column; align-items: flex-start; gap: 8px; min-width: 96px; }
.footer-col h4 { margin: 0 0 8px; font-size: 12px; font-weight: 600; letter-spacing: .08em; color: color-mix(in srgb, var(--color-surface) 54%, transparent); }
.footer-col a, .footer-col button { padding: 8px 0; border: 0; background: transparent; color: color-mix(in srgb, var(--color-surface) 78%, transparent); font-size: 14px; line-height: 1.6; text-align: left; text-decoration: none; cursor: pointer; transition: color .16s; }
.footer-col a:hover, .footer-col button:hover { color: var(--color-surface); }
.footer-bottom { display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 24px 0; border-top: 1px solid color-mix(in srgb, var(--color-surface) 12%, transparent); font-size: 12px; line-height: 1.6; color: color-mix(in srgb, var(--color-surface) 52%, transparent); }

@media (max-width: 1080px) {
  .hero-grid { gap: 32px; }
  .feature-card--classroom, .feature-card--homework { grid-column: span 12; }
  .feature-card--ai, .feature-card--growth, .feature-card--school { grid-column: span 4; }
  .principles { gap: 40px; padding: 48px; }
  .footer-main { gap: 40px; }
  .footer-cols { gap: 40px; }
}
@media (max-width: 960px) {
  .site-nav { display: none; }
  .hero-grid { grid-template-columns: minmax(0, 1fr); gap: 40px; padding: 48px 0 56px; }
  .hero-copy { max-width: 640px; }
  .hero-index { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 24px; }
  .hero-index button { display: inline-flex; align-items: center; min-height: 40px; padding: 0 16px; border: 1px solid var(--color-line); border-radius: 999px; background: var(--color-surface); color: var(--color-ink-2); font-size: 12px; font-weight: 600; cursor: pointer; transition: background .16s, border-color .16s, color .16s; }
  .hero-index button:hover { border-color: var(--color-primary-200); background: var(--color-primary-50); color: var(--color-primary-700); }
  .hero-stage { width: min(100%, 640px); }
  .section-head { grid-template-columns: minmax(0, 1fr); gap: 16px; align-items: start; }
  .role-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .principles { grid-template-columns: minmax(0, 1fr); gap: 32px; }
  .cta-panel { flex-direction: column; align-items: flex-start; padding: 40px; }
  .cta-actions { flex-direction: row; align-items: center; gap: 24px; }
  .footer-main { flex-direction: column; }
  .footer-cols { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 24px; }
}
@media (max-width: 860px) {
  .feature-card--ai, .feature-card--growth, .feature-card--school { grid-column: span 12; }
  .feature-card { padding: 24px; }
  .growth-demo, .school-demo { max-width: 420px; }
}
@media (max-width: 720px) {
  .site-wrap { width: calc(100% - 32px); }
  .head-inner { min-height: 64px; gap: 16px; }
  .brand-link { gap: 8px; }
  .head-ghost { display: none; }
  .hero-grid { padding: 40px 0 48px; gap: 32px; }
  .hero-actions .site-btn { flex: 1 1 100%; }
  .hero-stage { padding: 16px; border-radius: 24px; }
  .stage-head { padding: 0 0 16px; }
  .study-board { padding: 16px; border-radius: 16px; }
  .plan-item { padding: 8px 16px; gap: 8px; }
  .board-tip { gap: 8px; padding: 16px; }
  .stage-stats { padding: 16px 0 0; }
  .stage-stat { padding-left: 8px; }
  .section { padding: 64px 0; }
  .section-head { margin-bottom: 32px; }
  .feature-card--classroom { grid-template-columns: minmax(0, 1fr); gap: 24px; }
  .principles-section { padding: 64px 0; }
  .principles { padding: 32px 24px; border-radius: 24px; }
  .cta-section { padding-bottom: 64px; }
  .cta-panel { padding: 32px 24px; border-radius: 24px; gap: 24px; }
  .footer-main { padding: 48px 0 32px; }
  .footer-bottom { flex-direction: column; align-items: flex-start; gap: 8px; }
}
@media (max-width: 520px) {
  .role-grid { grid-template-columns: minmax(0, 1fr); gap: 16px; }
  .role-card { padding: 24px; }
  .role-top { margin-bottom: 16px; }
  .role-desc { margin-bottom: 16px; }
  .cta-actions { flex-direction: column; align-items: stretch; width: 100%; gap: 8px; }
  .cta-actions .site-btn { width: 100%; }
  .text-link { align-self: center; }
  .footer-cols { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 24px 16px; }
  .footer-col:last-child { grid-column: 1 / -1; }
}
@media (prefers-reduced-motion: reduce) {
  .site-btn, .role-card, .role-enter .ico, .site-nav button, .head-ghost, .hero-index button, .footer-col a, .footer-col button { transition: none; }
  .site-btn--primary:hover, .site-btn--ghost:hover, .role-card:hover { transform: none; }
  .role-card:hover .role-enter .ico { transform: none; }
}

/* ---------- 2026-12-19 官网增强：学习闭环条 ---------- */
.hero-grid { padding-bottom: 40px; }
.feature-card { scroll-margin-top: 88px; }
.site-nav { gap: 0; }
.site-nav button { padding-left: 12px; padding-right: 12px; }
.hero-loop {
  position: relative;
  display: flex;
  align-items: center;
  gap: 24px;
  margin: 0 auto 48px;
  padding: 24px 32px;
  border: 1px solid var(--color-line);
  border-radius: 24px;
  background: var(--color-surface);
  box-shadow: 0 24px 48px -40px color-mix(in srgb, var(--color-primary-900) 32%, transparent);
}
.loop-intro { flex: 0 0 232px; display: flex; align-items: center; gap: 16px; }
.loop-mark {
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  flex-shrink: 0;
  border-radius: 12px;
  color: var(--color-primary-700);
  background: var(--color-primary-50);
}
.loop-intro b { display: block; font-size: 14px; font-weight: 700; line-height: 1.5; color: var(--color-ink); }
.loop-intro small { display: block; margin-top: 4px; font-size: 12px; line-height: 1.5; color: var(--color-muted); }
.loop-steps { flex: 1; display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 8px; min-width: 0; margin: 0; padding: 0; list-style: none; }
.loop-steps li {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  padding: 8px 16px;
  border: 1px solid var(--color-line);
  border-radius: 16px;
  background: var(--color-surface-2);
  color: var(--color-primary-700);
}
.loop-steps li > div { min-width: 0; }
.loop-steps b { display: block; font-size: 14px; font-weight: 600; line-height: 1.4; color: var(--color-ink); white-space: nowrap; }
.loop-steps small { display: block; margin-top: 4px; font-size: 12px; line-height: 1.4; color: var(--color-muted); white-space: nowrap; }
.cta-link-btn { padding: 8px 0; font: inherit; font-size: 14px; font-weight: 600; }
@media (max-width: 1080px) {
  .hero-loop { flex-direction: column; align-items: stretch; gap: 16px; padding: 24px; }
  .loop-intro { flex: 0 0 auto; }
}
@media (max-width: 768px) {
  .hero-loop { margin-bottom: 32px; padding: 16px; }
  .loop-steps { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .loop-steps li:last-child { grid-column: 1 / -1; }
}
@media (prefers-reduced-motion: reduce) {
  .hero-loop { box-shadow: none; }
}

/* ---------- 登录流程对齐：已登录提示 / 移动端导航 / 触控尺寸 ---------- */
.site-mobile-nav { display: none; }
.hero-session {
  display: flex; align-items: flex-start; gap: 8px; margin: 16px 0 0; padding: 12px 16px;
  border: 1px solid color-mix(in srgb, var(--color-info) 22%, var(--color-line)); border-radius: 16px;
  background: var(--color-info-bg); color: var(--color-ink-2); font-size: 12px; line-height: 1.7;
}
.hero-session .ico { flex-shrink: 0; margin-top: 2px; color: var(--color-info); }
.hero-session b { color: var(--color-ink); font-weight: 700; }
.roles-session, .roles-hint {
  display: flex; align-items: flex-start; flex-wrap: wrap; gap: 8px 16px;
  margin: 0 0 16px; padding: 12px 16px; border-radius: 16px; font-size: 14px; line-height: 1.7;
}
.roles-session { align-items: center; border: 1px solid color-mix(in srgb, var(--color-info) 22%, var(--color-line)); background: var(--color-info-bg); color: var(--color-ink-2); }
.roles-hint { border: 1px solid color-mix(in srgb, var(--color-warn) 28%, var(--color-line)); background: var(--color-warn-bg); color: var(--color-warn); }
.roles-session > .ico, .roles-hint > .ico { flex-shrink: 0; margin-top: 3px; }
.roles-session > .ico { color: var(--color-info); }
.roles-session b { color: var(--color-ink); font-weight: 700; }
.roles-session a {
  display: inline-flex; align-items: center; gap: 4px; min-height: 44px; margin-left: auto; padding: 0 4px;
  color: var(--color-info); font-weight: 700; white-space: nowrap;
}
.roles-session a:hover { text-decoration: underline; text-underline-offset: 4px; }
.role-card { cursor: pointer; }

@media (max-width: 960px) {
  .site-mobile-nav { display: block; border-top: 1px solid color-mix(in srgb, var(--color-line) 80%, transparent); }
  .mobile-nav-inner {
    display: flex; align-items: center; gap: 8px; overflow-x: auto; padding: 8px 0 10px;
    scrollbar-width: none; -webkit-overflow-scrolling: touch; overscroll-behavior-x: contain;
  }
  .mobile-nav-inner::-webkit-scrollbar { display: none; }
  .mobile-nav-inner button {
    flex: 0 0 auto; display: inline-flex; align-items: center; justify-content: center;
    min-height: 44px; padding: 0 16px; border: 1px solid var(--color-line); border-radius: 999px;
    background: var(--color-surface); color: var(--color-ink-2); font-size: 14px; font-weight: 600;
    line-height: 1.2; white-space: nowrap; cursor: pointer; transition: background .16s, border-color .16s, color .16s;
  }
  .mobile-nav-inner button:hover { border-color: var(--color-primary-200); background: var(--color-primary-50); color: var(--color-primary-700); }
  .hero-index { display: none; }
  .roles, .platform, .principles-section, .feature-card { scroll-margin-top: 144px; }
  .site-btn--sm { min-height: 44px; padding: 0 16px; }
}
@media (max-width: 720px) {
  .footer-col { gap: 0; }
  .footer-col a, .footer-col button { display: inline-flex; align-items: center; min-height: 44px; padding: 4px 0; }
  .cta-link-btn, .text-link { min-height: 44px; }
  .roles-session, .roles-hint { padding: 12px; }
  .roles-session a { margin-left: 0; }
}
@media (prefers-reduced-motion: reduce) {
  .mobile-nav-inner button { transition: none; }
}
</style>
