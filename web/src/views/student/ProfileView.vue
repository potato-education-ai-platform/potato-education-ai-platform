<script setup lang="ts">
import { ref, watch } from 'vue'
import { useAsync } from '@/composables/useAsync'
import { useUi } from '@/stores/ui'
import VerticalTabs from '@/components/common/VerticalTabs.vue'
import AlertBar from '@/components/common/AlertBar.vue'
import Icon from '@/components/common/Icon.vue'
import DonutChart from '@/components/charts/DonutChart.vue'
import MascotArt from '@/components/art/MascotArt.vue'
import AvatarEditor from '@/components/common/AvatarEditor.vue'

const ui = useUi()
const { data, loading, error, reload } = useAsync<any>('/v1/student/profile')

const tab = ref('basic')
const name = ref('')
const klass = ref('')
const eyeCare = ref(true)
const notify = ref(true)
const remindTime = ref('19:30')
const difficulty = ref('中等')
const phone = ref('')
const saving = ref(false)

watch(data, function (d: any) {
  if (!d) return
  name.value = d.basic.name
  klass.value = d.basic.klass
  phone.value = d.security.phone
})

function save() {
  saving.value = true
  window.setTimeout(function () {
    saving.value = false
    ui.toast('修改已保存')
  }, 350)
}
function unbind() {
  ui.confirm('确定解绑家长「马妈妈」？解绑后家长将无法查看你的学习数据。', '解绑家长').then(function (ok) {
    if (ok) ui.toast('已提交解绑申请')
  })
}

// 待设计入口统一提示（约定 §5.8）。以下三处线稿均为 data-todo，规格书未定义目标形态或因字段：
// · 编辑资料：规格书 §3.1 待设计入口清单 + §6.1 Q-04（独立页 / 抽屉 / 弹窗未定）；本页「基本信息」已可改姓名、年级班级。
// · 修改密码：线稿 data-todo-label="修改密码"；规格书 S-15 只列入口，没有校验 / 验证码 / 接口定义。
// · 学习目标设置（去设定）：线稿 data-todo-label="学习目标设置"；规格书 S-15 只写「环图 + 去设定」，无设定面板定义。
function todo(label: string) {
  ui.toast('「' + label + '」正在准备中，请先体验其他功能。', 'warn')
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
              </div>
              <h1 style="font-size: calc(24px * var(--font-scale, 1)); font-weight: 600; margin-top: 8px">{{ data.basic.name }}</h1>
              <p class="hint" style="margin-top: 4px">每天进步一点点</p>
            </div>
            <button class="btn" type="button" @click="todo('编辑资料')">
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
          <div class="card-head"><h3>{{ data.tabs.find(function (t: any) { return t.key === tab }).label }}</h3></div>
          <div class="card-body">
            <div v-if="tab === 'basic'">
              <div class="field">
                <label for="pf-name">姓名</label>
                <input id="pf-name" v-model="name" class="input" :placeholder="data.basic.name" />
              </div>
              <div class="field">
                <label for="pf-class">年级班级</label>
                <select id="pf-class" v-model="klass" class="select">
                  <option v-for="c in data.classes" :key="c" :value="c">{{ c }}</option>
                </select>
              </div>
              <div class="field">
                <label>绑定家长</label>
                <div class="row row-between">
                  <span>{{ data.basic.parent }}</span>
                  <button class="btn btn-sm" type="button" @click="unbind">去解绑</button>
                </div>
              </div>
              <div class="row row-end"><button class="btn btn-primary" type="button" :disabled="saving" @click="save">{{ saving ? '保存中…' : '保存修改' }}</button></div>
            </div>

            <div v-else-if="tab === 'fav'">
              <p class="hint">收藏的课程、专题与帖子会出现在这里。</p>
              <div class="list" style="margin-top: 8px">
                <div class="list-item"><div class="li-main"><div class="li-title" style="font-size: calc(14px * var(--font-scale, 1))">初中数学 · 函数进阶</div><div class="li-sub">课程</div></div><span class="tag">查看</span></div>
                <div class="list-item"><div class="li-main"><div class="li-title" style="font-size: calc(14px * var(--font-scale, 1))">一次函数图像笔记</div><div class="li-sub">社区动态</div></div><span class="tag">查看</span></div>
              </div>
            </div>

            <div v-else-if="tab === 'pref'">
              <div class="field">
                <label>护眼模式</label>
                <label class="row" style="gap: 12px; cursor: pointer">
                  <span class="toggle"><input v-model="eyeCare" type="checkbox" /><i /></span>
                  <span class="hint">开启后降低屏幕色温，长时间学习更护眼</span>
                </label>
              </div>
              <div class="field">
                <label>消息提醒</label>
                <label class="row" style="gap: 12px; cursor: pointer">
                  <span class="toggle"><input v-model="notify" type="checkbox" /><i /></span>
                  <span class="hint">作业截止与课程开课提醒</span>
                </label>
              </div>
              <div class="field">
                <label for="pf-time">每日学习提醒时间</label>
                <select id="pf-time" v-model="remindTime" class="select">
                  <option>18:00</option><option>19:30</option><option>20:30</option>
                </select>
              </div>
              <div class="field">
                <label for="pf-diff">练习难度偏好</label>
                <select id="pf-diff" v-model="difficulty" class="select">
                  <option>基础</option><option>中等</option><option>挑战</option>
                </select>
              </div>
              <div class="row row-end"><button class="btn btn-primary" type="button" :disabled="saving" @click="save">{{ saving ? '保存中…' : '保存修改' }}</button></div>
            </div>

            <div v-else>
              <div class="field">
                <label for="pf-phone">绑定手机号</label>
                <input id="pf-phone" v-model="phone" class="input" inputmode="numeric" :placeholder="data.security.phone" />
              </div>
              <div class="field">
                <label>登录密码</label>
                <div class="row row-between">
                  <span class="hint">上次修改：3 个月前</span>
                  <button class="btn btn-sm" type="button" @click="todo('修改密码')">修改</button>
                </div>
              </div>
              <div class="row row-end"><button class="btn btn-primary" type="button" :disabled="saving" @click="save">{{ saving ? '保存中…' : '保存修改' }}</button></div>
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
              <div class="hint">{{ data.goal.target }}</div>
              <button class="btn btn-sm btn-block" type="button" @click="todo('学习目标设置')">去设定</button>
              <MascotArt mood="happy" :size="56" />
            </div>
          </div>
        </div>
      </section>
    </template>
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
