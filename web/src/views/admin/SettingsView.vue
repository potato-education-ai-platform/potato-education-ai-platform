<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { useAsync } from '@/composables/useAsync'
import { useUi } from '@/stores/ui'
import { useSession } from '@/stores/session'
import { apiPost } from '@/api/client'
import PageHeader from '@/components/common/PageHeader.vue'
import VerticalTabs from '@/components/common/VerticalTabs.vue'
import AlertBar from '@/components/common/AlertBar.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import Icon from '@/components/common/Icon.vue'
import AvatarEditor from '@/components/common/AvatarEditor.vue'

const ui = useUi()
const session = useSession()
const { data, loading, error, reload } = useAsync<any>('/v1/admin/settings')

const last = ref<any>(null)
const view = computed(function () { return data.value || last.value })
const showSkeleton = computed(function () { return loading.value && !view.value })

// 本地可写副本：开关即时生效、文本类点「保存配置」
const form = reactive({
  schoolName: '',
  term: '',
  eyeCare: true,
  logoName: '',
  model: '',
  quota: '',
  fallback: true
})
const roles = ref<any[]>([])
const templates = ref<any[]>([])
const logs = ref<any[]>([])
const terms = ref<string[]>([])
const models = ref<string[]>([])

watch(data, function (v) {
  if (!v) return
  last.value = v
  form.schoolName = v.school.name
  form.term = v.school.term
  form.eyeCare = v.school.eyeCare
  form.logoName = ''
  form.model = v.ai.model
  form.quota = v.ai.quota
  form.fallback = v.ai.fallback
  terms.value = v.school.terms
  models.value = v.ai.models
  roles.value = v.roles.map(function (r: any) { return Object.assign({}, r) })
  templates.value = v.templates.map(function (t: any) { return Object.assign({}, t) })
  logs.value = v.logs.map(function (l: any) { return Object.assign({}, l) })
})

const tab = ref('school')
const tabs = computed(function () { return (view.value && view.value.tabs) || [] })
const panelLabel = computed(function () {
  const hit = tabs.value.filter(function (t: any) { return t.key === tab.value })[0]
  return hit ? hit.label : '系统设置'
})
// 只有含文本配置的页签需要「保存配置」
const savable = computed(function () { return tab.value === 'school' || tab.value === 'ai' })

const saving = ref(false)
const toggling = ref('')

function now(): string {
  const d = new Date()
  const p = function (n: number) { return (n < 10 ? '0' : '') + n }
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes())
}

function pushLog(action: string) {
  logs.value.unshift({ time: now(), actor: '张校长（系统管理员）', action: action })
}

function todo(label: string) {
  ui.toast('「' + label + '」正在准备中，请先体验其他功能。', 'warn')
}

async function toggle(key: 'eyeCare' | 'fallback', value: boolean) {
  toggling.value = key
  try {
    await apiPost('/v1/admin/settings/toggle', { key: key, value: value })
    if (key === 'eyeCare') form.eyeCare = value
    else form.fallback = value
    pushLog((value ? '开启了' : '关闭了') + (key === 'eyeCare' ? '学生端护眼模式' : 'AI 超时降级'))
    ui.toast(value ? '已开启，配置即时生效' : '已关闭，配置即时生效')
  } catch (e: any) {
    ui.toast(e.userMessage || '这次操作没能完成，请稍后再试一次。', 'bad')
  } finally {
    toggling.value = ''
  }
}

function onLogoChange(e: Event) {
  const input = e.target as HTMLInputElement
  const f = input.files && input.files[0]
  if (!f) return
  form.logoName = f.name
  pushLog('上传了新的品牌 Logo')
  ui.toast('已选择新图片：' + f.name)
}

async function save() {
  if (!savable.value || saving.value) return
  saving.value = true
  try {
    await apiPost('/v1/admin/settings/save', {
      panel: tab.value,
      schoolName: form.schoolName,
      term: form.term,
      model: form.model,
      quota: form.quota
    })
    pushLog('保存了「' + panelLabel.value + '」配置')
    ui.toast('配置已保存')
  } catch (e: any) {
    ui.toast(e.userMessage || '这次操作没能完成，请稍后再试一次。', 'bad')
  } finally {
    saving.value = false
  }
}

defineOptions({ name: 'admin-settings-SettingsView' })
</script>

<template>
  <div>
    <PageHeader title="系统设置" subtitle="配置学校基础信息、角色权限、安全策略与系统日志">
      <template #actions>
      </template>
    </PageHeader>

    <!-- 加载：骨架屏与真实内容尺寸一致 -->
    <section v-if="showSkeleton" class="layout-side-main">
      <div class="card">
        <div class="card-body">
          <div v-for="i in 5" :key="i" class="skeleton" style="height: 32px; margin-bottom: 8px" />
        </div>
      </div>
      <div class="card">
        <div class="card-body"><div class="skeleton" style="height: 320px" /></div>
      </div>
    </section>

    <!-- 错误：发生了什么 + 可以怎么做 -->
    <AlertBar v-else-if="error" tone="bad" title="系统设置没能加载出来">
      {{ error }}
      <template #ops>
        <button class="btn btn-sm" type="button" @click="reload">重新加载</button>
      </template>
    </AlertBar>

    <EmptyState
      v-else-if="!view"
      title="暂时没有可用的设置"
      desc="配置数据还没有准备好，可以稍后再试。"
    >
      <template #action>
        <button class="btn btn-sm" type="button" @click="reload">重新加载</button>
      </template>
    </EmptyState>

    <section v-else class="layout-side-main">
      <!-- 侧：纵向 Tabs -->
      <div class="card">
        <VerticalTabs v-model="tab" :tabs="tabs" />
      </div>

      <!-- 主：面板容器 -->
      <div class="card">
        <div class="card-body">
          <!-- 学校基础信息 -->
          <div v-if="tab === 'school'">
            <h2 style="font-size: calc(20px * var(--font-scale, 1)); font-weight: 600; margin-bottom: 16px">我的头像</h2>
            <div class="field">
              <AvatarEditor role="admin" :name="session.user.name" />
            </div>
            <div class="divider-soft" style="margin: 20px 0" />
            <h2 style="font-size: calc(20px * var(--font-scale, 1)); font-weight: 600; margin-bottom: 16px">学校基础信息</h2>
            <div class="field">
              <label for="st-name">学校名称</label>
              <input id="st-name" v-model="form.schoolName" class="input" placeholder="请输入学校名称" />
            </div>
            <div class="field">
              <label>品牌 Logo</label>
              <div class="row row-wrap" style="gap: 16px">
                <span class="avatar avatar-lg">薯</span>
                <div>
                  <label class="btn btn-primary btn-sm" style="cursor: pointer">
                    <Icon name="upload" :size="14" />上传新图片
                    <input type="file" class="file-input" accept=".jpg,.jpeg,.png" @change="onLogoChange" />
                  </label>
                  <p class="hint" style="margin-top: 8px">
                    {{ form.logoName ? '已选择：' + form.logoName : view.school.logoHint }}
                  </p>
                </div>
              </div>
            </div>
            <div class="field">
              <label for="st-term">当前学期</label>
              <select id="st-term" v-model="form.term" class="select">
                <option v-for="t in terms" :key="t" :value="t">{{ t }}</option>
              </select>
            </div>
            <div class="field">
              <label>学生端护眼模式</label>
              <div class="row" style="gap: 8px">
                <label class="toggle">
                  <input
                    type="checkbox"
                    :checked="form.eyeCare"
                    :disabled="toggling === 'eyeCare'"
                    aria-label="学生端护眼模式"
                    @change="toggle('eyeCare', ($event.target as HTMLInputElement).checked)"
                  />
                  <i />
                </label>
                <span class="hint">{{ form.eyeCare ? '默认开启' : '默认关闭' }}</span>
              </div>
            </div>
          </div>

          <!-- 角色与权限矩阵 -->
          <div v-else-if="tab === 'role'">
            <h2 style="font-size: calc(20px * var(--font-scale, 1)); font-weight: 600; margin-bottom: 16px">角色与权限矩阵</h2>
            <div class="table-wrap">
              <table class="table">
                <thead>
                  <tr>
                    <th>角色</th>
                    <th>菜单权限</th>
                    <th>数据范围</th>
                    <th class="r">操作</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="r in roles" :key="r.role">
                    <td><b>{{ r.role }}</b></td>
                    <td><span class="tag">{{ r.menus }}</span></td>
                    <td>{{ r.scope }}</td>
                    <td class="r">
                      <div class="ops" style="justify-content: flex-end">
                        <button type="button" @click="todo('权限编辑')">编辑</button>
                      </div>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p class="hint" style="margin-top: 8px">{{ view.roleHint }}</p>
          </div>

          <!-- AI 服务配置 -->
          <div v-else-if="tab === 'ai'">
            <h2 style="font-size: calc(20px * var(--font-scale, 1)); font-weight: 600; margin-bottom: 16px">AI 服务配置</h2>
            <div class="field">
              <label for="st-model">默认大模型</label>
              <select id="st-model" v-model="form.model" class="select">
                <option v-for="m in models" :key="m" :value="m">{{ m }}</option>
              </select>
            </div>
            <div class="field">
              <label for="st-quota">每日问答上限</label>
              <div class="field-stack">
                <input id="st-quota" v-model="form.quota" class="input num" placeholder="如：50 次 / 人 / 日" />
                <p class="hint">达到上限后将引导学生适度休息</p>
              </div>
            </div>
            <div class="field">
              <label>超时降级</label>
              <div class="row" style="gap: 8px">
                <label class="toggle">
                  <input
                    type="checkbox"
                    :checked="form.fallback"
                    :disabled="toggling === 'fallback'"
                    aria-label="超时降级"
                    @change="toggle('fallback', ($event.target as HTMLInputElement).checked)"
                  />
                  <i />
                </label>
                <span class="hint">
                  {{ form.fallback ? '开启' : '关闭' }} · 超时自动切换模板讲解，不阻塞主链路
                </span>
              </div>
            </div>
            <AlertBar tone="info">{{ view.ai.notice }}</AlertBar>
          </div>

          <!-- 通知与消息模板 -->
          <div v-else-if="tab === 'msg'">
            <h2 style="font-size: calc(20px * var(--font-scale, 1)); font-weight: 600; margin-bottom: 16px">通知与消息模板</h2>
            <div class="list">
              <div v-for="t in templates" :key="t.title" class="list-item">
                <span class="li-main">
                  <span class="li-title">{{ t.title }}</span>
                  <span class="li-sub">{{ t.sub }}</span>
                </span>
                <div class="ops">
                  <button type="button" @click="todo('模板编辑')">编辑</button>
                </div>
              </div>
            </div>
          </div>

          <!-- 安全与操作日志 -->
          <div v-else>
            <h2 style="font-size: calc(20px * var(--font-scale, 1)); font-weight: 600; margin-bottom: 16px">安全与操作日志</h2>
            <div class="table-wrap">
              <table class="table">
                <thead>
                  <tr>
                    <th>近期配置操作日志</th>
                    <th>操作人</th>
                    <th>动作</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="(l, i) in logs" :key="i">
                    <td class="num">{{ l.time }}</td>
                    <td>{{ l.actor }}</td>
                    <td>{{ l.action }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p class="hint" style="margin-top: 8px">{{ view.logHint }}</p>
          </div>
        </div>

        <div class="card-foot" style="justify-content: space-between">
          <span class="hint">
            {{ savable ? '开关类即时生效，文本类修改后需点「保存配置」。' : '当前面板没有需要保存的文本配置。' }}
          </span>
          <button class="btn btn-primary" type="button" :disabled="!savable || saving" @click="save">
            {{ saving ? '正在保存…' : '保存配置' }}
          </button>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.file-input { position: absolute; width: 1px; height: 1px; opacity: 0; pointer-events: none; }
.btn { position: relative; }
/* 列表项主副标题按块级排布，长文案在窄屏下截断而不撑破卡片 */
.list-item .li-title, .list-item .li-sub { display: block; }
</style>
