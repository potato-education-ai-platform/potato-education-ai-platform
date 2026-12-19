<script setup lang="ts">
import { computed, nextTick, reactive, ref, watch } from 'vue'
import { useAsync } from '@/composables/useAsync'
import { useSession } from '@/stores/session'
import { useUi } from '@/stores/ui'
import { apiPost } from '@/api/client'
import PageHeader from '@/components/common/PageHeader.vue'
import AlertBar from '@/components/common/AlertBar.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import Modal from '@/components/common/Modal.vue'
import Icon from '@/components/common/Icon.vue'

const session = useSession()
const ui = useUi()

// 取数参数用普通对象：useAsync 会把它原样传给接口（Ref 参数不会被解包）
const params = { childId: session.childId }
const { data, loading, error, reload } = useAsync<any>('/v1/parent/children', params)

// 切换「当前孩子」后重新取数
watch(function () { return session.childId }, function (id) {
  params.childId = id
  reload()
})

const showSkeleton = computed(function () { return loading.value && !data.value })
const isEmpty = computed(function () { return ui.state === 'empty' })

// 监护人列表：解绑后本地移除（演示）
const guardians = ref<any[]>([])

// 学习时间与权限：滑块与开关即时生效
const form = reactive({ maxHours: 2.5, nightOff: true, community: true, gameLimit: true })
const saving = ref(false)

watch(data, function (d) {
  if (!d) return
  guardians.value = d.guardians || []
  if (d.settings) {
    form.maxHours = d.settings.maxHours
    form.nightOff = d.settings.nightOff
    form.community = d.settings.community
    form.gameLimit = d.settings.gameLimit
  }
}, { immediate: true })

// 切换孩子：与顶栏胶囊、课表页 chips 共用同一状态源
function switchChild(id: string) {
  if (id === session.childId) {
    ui.toast('当前正在查看「' + session.child.name + '」')
    return
  }
  session.setChild(id)
  ui.toast('已切换为「' + session.child.name + '」的数据')
}

async function save() {
  if (saving.value) return
  saving.value = true
  try {
    await apiPost('/v1/parent/settings/save', {
      childId: session.childId,
      maxHours: form.maxHours,
      nightOff: form.nightOff,
      community: form.community,
      gameLimit: form.gameLimit
    })
    ui.toast('设置已保存，' + session.child.name + '的学习权限已更新')
  } catch (e: any) {
    ui.toast(e.userMessage || '设置没能保存，请稍后再试一次。', 'bad')
    reload()
  } finally {
    saving.value = false
  }
}

function todo(label: string) {
  ui.toast('「' + label + '」正在准备中，请先体验其他功能。', 'warn')
}

async function unbind(g: any) {
  const ok = await ui.confirm('确定解除「' + g.name + '」的' + g.role + '？解除后需重新授权。', '解绑监护人')
  if (!ok) return
  guardians.value = guardians.value.filter(function (x: any) { return x.id !== g.id })
  ui.toast('已解除「' + g.name + '」的监护权限')
}

// ---- 绑定新孩子弹窗 ----
const bindOpen = ref(false)
const binding = ref(false)
const smsLeft = ref(0)
const bindForm = reactive({ studentNo: '', code: '' })
const bindErrors = ref<Record<string, string>>({})
let bindTrigger: HTMLElement | null = null

function openBind(e?: Event) {
  if (e && e.currentTarget instanceof HTMLElement) bindTrigger = e.currentTarget
  bindForm.studentNo = ''
  bindForm.code = ''
  bindErrors.value = {}
  bindOpen.value = true
}
watch(bindOpen, function (open) {
  if (open) return
  nextTick(function () {
    if (bindTrigger && bindTrigger.isConnected) bindTrigger.focus()
    bindTrigger = null
  })
})

function sendSms() {
  if (smsLeft.value > 0) return
  smsLeft.value = 60
  ui.toast('验证码已发送（演示），5 分钟内有效')
  const timer = setInterval(function () {
    smsLeft.value -= 1
    if (smsLeft.value <= 0) clearInterval(timer)
  }, 1000)
}

async function submitBind() {
  const e: Record<string, string> = {}
  if (!bindForm.studentNo.trim()) e.studentNo = '请输入学生学号'
  else if (!/^\d{6,12}$/.test(bindForm.studentNo.trim())) e.studentNo = '学号应为 6 到 12 位数字'
  if (!/^\d{6}$/.test(bindForm.code.trim())) e.code = '请填写 6 位验证码'
  bindErrors.value = e
  if (Object.keys(e).length > 0) return
  binding.value = true
  try {
    await apiPost('/v1/parent/children/bind', {
      studentNo: bindForm.studentNo.trim(),
      code: bindForm.code.trim()
    })
    const no = bindForm.studentNo.trim()
    session.addChild({
      id: 'c' + no,
      name: '新绑定孩子',
      klass: '待学校确认',
      studentNo: no,
      school: '马铃薯中学',
      avatar: '新'
    })
    ui.toast('已绑定学号 ' + no + '，等待学校确认（演示）')
    bindOpen.value = false
    reload()
  } catch (err: any) {
    ui.toast(err.userMessage || '这次绑定没能完成，请稍后再试一次。', 'bad')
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
        <span class="tag tag-outline">演示数据</span>
        <button class="btn btn-primary" type="button" @click="openBind">
          <Icon name="plus" :size="16" />绑定新孩子
        </button>
      </template>
    </PageHeader>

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

    <!-- 空态 -->
    <div v-else-if="isEmpty || !data" class="card">
      <EmptyState title="还没有绑定孩子" desc="绑定孩子后，可以查看学情、课表与成长档案，并管理学习权限。">
        <template #action>
          <button class="btn btn-primary" type="button" @click="openBind">绑定新孩子</button>
          <button class="btn" type="button" style="margin-left: 8px" @click="ui.setState('default')">回到默认状态</button>
        </template>
      </EmptyState>
    </div>

    <template v-else>
      <!-- 孩子卡 -->
      <section class="grid grid-2">
        <div
          v-for="c in data.children"
          :key="c.id"
          class="card"
          :class="{ 'is-current': c.id === session.childId }"
        >
          <div class="card-body row row-start" style="gap: 16px">
            <span class="avatar avatar-lg">{{ c.avatar }}</span>
            <div class="grow">
              <div class="row">
                <b class="text-sm">{{ c.name }}</b>
                <span v-if="c.id === session.childId" class="tag tag-ok">当前查看</span>
              </div>
              <div class="hint num" style="margin-top: 4px">
                {{ c.klass }} · 学号 <span class="num">{{ c.studentNo }}</span>
              </div>
              <div class="hint">{{ c.school }}</div>
            </div>
            <div class="col" style="gap: 8px">
              <button
                class="btn btn-sm"
                :class="{ 'btn-primary': c.id === session.childId }"
                type="button"
                @click="switchChild(c.id)"
              >{{ c.id === session.childId ? '切换孩子' : '切换至该孩子' }}</button>
              <button class="btn btn-sm" type="button" :aria-label="'编辑孩子资料：' + c.name" @click="todo('编辑孩子资料')">编辑资料</button>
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
            <span class="hint" style="margin-left: auto">当前孩子：{{ session.child.name }}</span>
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
                  @change="save"
                />
                <div class="slider-scale">
                  <span class="num">1h</span><span class="num">2h</span><span class="num">3h</span><span class="num">4h</span>
                </div>
                <p class="hint">超出后自动锁定学习应用</p>
              </div>
            </div>

            <label class="toggle-row">
              <span class="txt">
                <b class="text-sm">夜间禁用时段</b>
                <small class="hint num">{{ data.settings.nightWindow }}</small>
              </span>
              <span class="toggle"><input v-model="form.nightOff" type="checkbox" @change="save" /><i /></span>
            </label>
            <label class="toggle-row">
              <span class="txt">
                <b class="text-sm">社区发帖与互动权限</b>
                <small class="hint">允许在同伴社区发帖、评论与点赞</small>
              </span>
              <span class="toggle"><input v-model="form.community" type="checkbox" @change="save" /><i /></span>
            </label>
            <label class="toggle-row">
              <span class="txt">
                <b class="text-sm">游戏与娱乐功能限制</b>
                <small class="hint">限制非教育类娱乐应用的使用</small>
              </span>
              <span class="toggle"><input v-model="form.gameLimit" type="checkbox" @change="save" /><i /></span>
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
          <div class="card-body card-body-flush">
            <div v-if="guardians.length === 0">
              <EmptyState title="还没有共同监护人" desc="邀请家庭成员后，可以一起查看孩子的学习情况。">
                <template #action>
                  <button class="btn btn-sm" type="button" @click="todo('邀请新成员共同监护')">邀请新成员</button>
                </template>
              </EmptyState>
            </div>
            <div v-for="g in guardians" :key="g.id" class="list-item">
              <span class="avatar">{{ g.avatar }}</span>
              <div class="li-main">
                <div class="row row-wrap">
                  <b class="text-sm">{{ g.name }}</b>
                  <span class="tag" :class="'tag-' + g.roleTone">{{ g.role }}</span>
                </div>
                <div class="li-sub num">{{ g.phone }}</div>
              </div>
              <div class="li-meta">
                <div class="ops">
                  <button type="button" :aria-label="'编辑监护人：' + g.name" @click="todo('编辑监护人')">编辑</button>
                  <button v-if="!g.primary" class="danger" type="button" :aria-label="'解绑监护人：' + g.name" @click="unbind(g)">解绑</button>
                </div>
              </div>
            </div>
          </div>
          <div class="card-foot" style="justify-content: center">
            <button class="hint link-btn" type="button" @click="todo('邀请新成员共同监护')">+ 邀请新成员共同监护</button>
          </div>
        </div>
      </section>
    </template>

    <!-- 绑定新孩子 -->
    <Modal :open="bindOpen" title="绑定新孩子" size="sm" @close="bindOpen = false">
      <div class="field">
        <label for="cd-bind-no">学生学号</label>
        <div class="field-stack">
          <input
            id="cd-bind-no"
            v-model="bindForm.studentNo"
            class="input num"
            inputmode="numeric"
            placeholder="请输入学生学号，如 20260702"
            :class="{ 'is-error': bindErrors.studentNo }"
          />
          <p v-if="bindErrors.studentNo" class="field-error">{{ bindErrors.studentNo }}</p>
        </div>
      </div>
      <div class="field">
        <label for="cd-bind-code">短信验证码</label>
        <div class="field-stack">
          <div class="input-group">
            <input
              id="cd-bind-code"
              v-model="bindForm.code"
              class="input num"
              inputmode="numeric"
              maxlength="6"
              placeholder="6 位验证码"
              :class="{ 'is-error': bindErrors.code }"
            />
            <button class="btn" type="button" :disabled="smsLeft > 0" @click="sendSms">
              {{ smsLeft > 0 ? smsLeft + ' 秒后重发' : '获取验证码' }}
            </button>
          </div>
          <p v-if="bindErrors.code" class="field-error">{{ bindErrors.code }}</p>
        </div>
      </div>
      <p class="hint num">{{ data ? data.bindHint : '' }}</p>
      <template #foot>
        <button class="btn" type="button" @click="bindOpen = false">取消</button>
        <button class="btn btn-primary" type="button" :disabled="binding" @click="submitBind">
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
.toggle-row {
  display: flex; align-items: center; justify-content: space-between; gap: 16px;
  padding: 12px 0; border-top: 1px solid var(--color-line); cursor: pointer;
}
.toggle-row .txt { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.slider-scale { display: flex; justify-content: space-between; }
.slider-scale span { font-size: 12px; color: var(--color-muted); }
/* 底部文字入口按钮化：保留 hint 外观并支持键盘聚焦 */
.link-btn { background: none; border: 0; padding: 0; cursor: pointer; }
.link-btn:hover { color: var(--color-primary); }
</style>
