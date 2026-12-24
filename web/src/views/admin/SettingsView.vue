<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { useAsync } from '@/composables/useAsync'
import { useUi } from '@/stores/ui'
import { useSession } from '@/stores/session'
import { apiPost, newIdempotencyKey } from '@/api/client'
import { validateUpload, UPLOAD_ACCEPT, UPLOAD_HINT } from '@/utils/upload'
import { readLocal, writeLocal, removeLocal } from '@/utils/localStore'
import PageHeader from '@/components/common/PageHeader.vue'
import VerticalTabs from '@/components/common/VerticalTabs.vue'
import AlertBar from '@/components/common/AlertBar.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import Icon from '@/components/common/Icon.vue'
import Modal from '@/components/common/Modal.vue'
import AvatarEditor from '@/components/common/AvatarEditor.vue'

const ui = useUi()
const session = useSession()
const { data, loading, error, reload } = useAsync<any>('/v1/bff/admin/settings')

const last = ref<any>(null)
const view = computed(function () { return data.value || last.value })
const showSkeleton = computed(function () { return loading.value && !view.value })

// 本地可写副本：开关即时生效、学校信息点「保存配置」
const form = reactive({
  schoolName: '',
  term: '',
  eyeCare: true,
  logoName: '',
  logoHint: ''
})
const roles = ref<any[]>([])
const templates = ref<any[]>([])
const logs = ref<any[]>([])
const terms = ref<string[]>([])

/* ---------- 品牌 Logo：压缩为 ≤256px 的 dataURL 保存在本机（admin.settings.logo） ---------- */
const LOGO_KEY = 'admin.settings.logo'
interface StoredLogo { dataUrl: string; name: string }
const savedLogo = readLocal<StoredLogo | null>(LOGO_KEY, null)
const logoDataUrl = ref(savedLogo && typeof savedLogo.dataUrl === 'string' && savedLogo.dataUrl.indexOf('data:image/') === 0 ? savedLogo.dataUrl : '')
const logoStoredName = ref(logoDataUrl.value && savedLogo ? (savedLogo.name || '') : '')
const logoPreview = ref(logoDataUrl.value)

function applySettings(v: any) {
  if (!v) return
  last.value = v
  form.schoolName = v.school.name
  form.term = v.school.term
  form.eyeCare = v.school.eyeCare
  form.logoName = logoDataUrl.value ? logoStoredName.value : ''
  form.logoHint = v.school.logoHint || UPLOAD_HINT.logo
  terms.value = v.school.terms || []
  roles.value = (v.roles || []).map(function (r: any) { return Object.assign({}, r) })
  templates.value = (v.templates || []).map(function (t: any) { return Object.assign({}, t) })
  logs.value = (v.logs || []).map(function (l: any) { return Object.assign({}, l) })
}
// 写操作成功后用服务端返回的最新设置刷新视图（读接口与持久化一致）
function syncSettings(v: any) {
  if (!v) return
  data.value = v
  applySettings(v)
}
watch(data, function (v) { applySettings(v) })

const tab = ref('school')
const tabs = computed(function () { return (view.value && view.value.tabs) || [] })
const panelLabel = computed(function () {
  const hit = tabs.value.filter(function (t: any) { return t.key === tab.value })[0]
  return hit ? hit.label : '系统设置'
})

const saving = ref(false)
const toggling = ref('')

function errorText(e: any, fallback: string): string {
  if (e && typeof e.userMessage === 'string' && e.userMessage) return e.userMessage
  if (e && typeof e.message === 'string' && e.message && e.message.indexOf('MPE-') !== 0) return e.message
  return fallback
}

/* ---------- 学校基础信息 ---------- */
const schoolErrors = ref<Record<string, string>>({})
const logoError = ref('')
const logoBusy = ref(false)

function clearSchoolError(key: string) {
  if (!schoolErrors.value[key]) return
  const next: Record<string, string> = {}
  Object.keys(schoolErrors.value).forEach(function (k) { if (k !== key) next[k] = schoolErrors.value[k] })
  schoolErrors.value = next
}

function validateSchool(): boolean {
  const e: Record<string, string> = {}
  if (!form.schoolName.trim()) e.schoolName = '请输入学校名称'
  if (!form.term) e.term = '请选择当前学期'
  schoolErrors.value = e
  return Object.keys(e).length === 0
}

async function toggleEyeCare(ev: Event) {
  const input = ev.target as HTMLInputElement
  const value = input.checked
  if (toggling.value) {
    input.checked = form.eyeCare
    return
  }
  toggling.value = 'eyeCare'
  try {
    const res = await apiPost<any>(
      '/v1/bff/admin/settings/toggle',
      { key: 'eyeCare', value: value },
      newIdempotencyKey()
    )
    if (res.data && res.data.settings) syncSettings(res.data.settings)
    else form.eyeCare = value
    ui.toast(value ? '已开启学生端护眼模式，配置即时生效' : '已关闭学生端护眼模式，配置即时生效')
  } catch (e: any) {
    input.checked = form.eyeCare
    ui.toast(errorText(e, '这次操作没能完成，请稍后再试一次。'), 'bad')
  } finally {
    toggling.value = ''
  }
}

function readLogoFile(f: File): Promise<string> {
  return new Promise(function (resolve, reject) {
    const reader = new FileReader()
    reader.onload = function () { resolve(String(reader.result || '')) }
    reader.onerror = function () { reject(new Error('read-failed')) }
    reader.readAsDataURL(f)
  })
}
async function compressLogo(f: File): Promise<string> {
  const dataUrl = await readLogoFile(f)
  const img = new Image()
  await new Promise<void>(function (resolve, reject) {
    img.onload = function () { resolve() }
    img.onerror = function () { reject(new Error('decode-failed')) }
    img.src = dataUrl
  })
  const MAX = 256
  let w = img.naturalWidth || img.width || MAX
  let h = img.naturalHeight || img.height || MAX
  if (w > MAX || h > MAX) {
    const ratio = Math.min(MAX / w, MAX / h)
    w = Math.max(1, Math.round(w * ratio))
    h = Math.max(1, Math.round(h * ratio))
  }
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, w)
  canvas.height = Math.max(1, h)
  const ctx = canvas.getContext('2d')
  if (!ctx) return dataUrl
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
  let out = canvas.toDataURL('image/png')
  if (out.length > 320 * 1024) out = canvas.toDataURL('image/jpeg', 0.85)
  return out
}
async function onLogoChange(ev: Event) {
  const input = ev.target as HTMLInputElement
  const f = input.files && input.files[0]
  input.value = ''
  if (!f || logoBusy.value) return
  const err = validateUpload(f, 'logo')
  if (err) {
    logoError.value = err
    return
  }
  logoBusy.value = true
  try {
    const out = await compressLogo(f)
    logoError.value = ''
    logoDataUrl.value = out
    logoStoredName.value = f.name
    logoPreview.value = out
    form.logoName = f.name
    ui.toast('Logo 已选择并压缩，点击「保存配置」后生效')
  } catch (e) {
    logoError.value = 'Logo 图片处理失败，请换一张 PNG、JPG 或 WebP 图片。'
  } finally {
    logoBusy.value = false
  }
}
function restoreDefaultLogo() {
  removeLocal(LOGO_KEY)
  logoDataUrl.value = ''
  logoStoredName.value = ''
  logoPreview.value = ''
  form.logoName = ''
  logoError.value = ''
  if (typeof window !== 'undefined') window.dispatchEvent(new Event('mpe-logo-change'))
  ui.toast('已恢复默认 Logo')
}

async function saveSchool() {
  if (tab.value !== 'school' || saving.value) return
  if (!validateSchool()) return
  saving.value = true
  try {
    const res = await apiPost<any>(
      '/v1/bff/admin/settings/save',
      {
        panel: 'school',
        schoolName: form.schoolName.trim(),
        term: form.term,
        logoName: form.logoName
      },
      newIdempotencyKey()
    )
    if (res.data && res.data.settings) syncSettings(res.data.settings)
    if (logoDataUrl.value) {
      writeLocal(LOGO_KEY, { dataUrl: logoDataUrl.value, name: logoStoredName.value || form.logoName })
      if (typeof window !== 'undefined') window.dispatchEvent(new Event('mpe-logo-change'))
    }
    ui.toast('配置已保存')
  } catch (e: any) {
    ui.toast(errorText(e, '这次操作没能完成，请稍后再试一次。'), 'bad')
  } finally {
    saving.value = false
  }
}

/* ---------- 角色权限编辑（前端可补齐：弹窗编辑并持久化） ---------- */
const roleOpen = ref(false)
const roleTarget = ref<any>(null)
const roleForm = reactive({ menus: '', scope: '' })
const roleErrors = ref<Record<string, string>>({})
const roleSaving = ref(false)

function openRole(r: any) {
  roleTarget.value = r
  roleForm.menus = r.menus || ''
  roleForm.scope = r.scope || ''
  roleErrors.value = {}
  roleOpen.value = true
}

async function saveRole() {
  const target = roleTarget.value
  if (!target || roleSaving.value) return
  const e: Record<string, string> = {}
  if (!roleForm.menus.trim()) e.menus = '请输入菜单权限'
  if (!roleForm.scope.trim()) e.scope = '请输入数据范围'
  roleErrors.value = e
  if (Object.keys(e).length) return
  roleSaving.value = true
  try {
    const res = await apiPost<any>(
      '/v1/bff/admin/settings/save',
      { panel: 'role', role: target.role, menus: roleForm.menus.trim(), scope: roleForm.scope.trim() },
      newIdempotencyKey()
    )
    if (res.data && res.data.settings) syncSettings(res.data.settings)
    roleOpen.value = false
    ui.toast('「' + target.role + '」角色权限已更新')
  } catch (err: any) {
    ui.toast(errorText(err, '这次操作没能完成，请稍后再试一次。'), 'bad')
  } finally {
    roleSaving.value = false
  }
}

/* ---------- 通知模板编辑（前端可补齐：弹窗编辑并持久化） ---------- */
const tplOpen = ref(false)
const tplIndex = ref(-1)
const tplForm = reactive({ title: '', sub: '' })
const tplErrors = ref<Record<string, string>>({})
const tplSaving = ref(false)

function openTemplate(t: any, index: number) {
  tplIndex.value = index
  tplForm.title = t.title || ''
  tplForm.sub = t.sub || ''
  tplErrors.value = {}
  tplOpen.value = true
}

async function saveTemplate() {
  if (tplSaving.value || tplIndex.value < 0) return
  const e: Record<string, string> = {}
  if (!tplForm.title.trim()) e.title = '请输入模板名称'
  if (!tplForm.sub.trim()) e.sub = '请输入模板说明'
  tplErrors.value = e
  if (Object.keys(e).length) return
  tplSaving.value = true
  try {
    const res = await apiPost<any>(
      '/v1/bff/admin/settings/save',
      { panel: 'msg', index: tplIndex.value, title: tplForm.title.trim(), sub: tplForm.sub.trim() },
      newIdempotencyKey()
    )
    if (res.data && res.data.settings) syncSettings(res.data.settings)
    tplOpen.value = false
    ui.toast('通知模板已更新')
  } catch (err: any) {
    ui.toast(errorText(err, '这次操作没能完成，请稍后再试一次。'), 'bad')
  } finally {
    tplSaving.value = false
  }
}

const footHint = computed(function () {
  if (tab.value === 'school') return '开关类即时生效，文本类修改后需点「保存配置」。'
  if (tab.value === 'log') return '日志只追加不可修改，当前面板没有需要保存的文本配置。'
  return '当前面板的修改在弹窗中单独保存。'
})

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
            <h2 class="panel-title">我的头像</h2>
            <div class="field">
              <AvatarEditor role="admin" :name="session.user.name" />
            </div>
            <div class="divider-soft" style="margin: 20px 0" />
            <h2 class="panel-title">学校基础信息</h2>
            <div class="field">
              <label for="st-name">学校名称</label>
              <div class="field-stack">
                <input
                  id="st-name"
                  v-model="form.schoolName"
                  class="input"
                  :class="{ 'is-error': schoolErrors.schoolName }"
                  :aria-invalid="!!schoolErrors.schoolName"
                  :aria-describedby="schoolErrors.schoolName ? 'st-name-error' : undefined"
                  placeholder="请输入学校名称"
                  @input="clearSchoolError('schoolName')"
                />
                <p v-if="schoolErrors.schoolName" id="st-name-error" class="field-error" role="alert">
                  {{ schoolErrors.schoolName }}
                </p>
              </div>
            </div>
            <div class="field">
              <label for="st-logo">品牌 Logo</label>
              <div class="field-stack">
                <div class="row row-wrap" style="gap: 16px">
                  <span class="avatar avatar-lg logo-preview">
                    <img v-if="logoPreview" :src="logoPreview" alt="新 Logo 预览" />
                    <template v-else>薯</template>
                  </span>
                  <div>
                    <label class="btn btn-primary btn-sm" style="cursor: pointer">
                      <Icon name="upload" :size="14" />上传新图片
                      <input
                        id="st-logo"
                        type="file"
                        class="file-input"
                        tabindex="-1"
                        :accept="UPLOAD_ACCEPT.logo"
                        aria-describedby="st-logo-hint"
                        @change="onLogoChange"
                      />
                    </label>
                    <p id="st-logo-hint" class="hint" style="margin-top: 8px">
                      {{ logoDataUrl ? '当前 Logo：' + (form.logoName || '已保存') + '（保存在本机）' : (form.logoName ? '已选择：' + form.logoName : UPLOAD_HINT.logo) }}
                    </p>
                    <button v-if="logoDataUrl || form.logoName" class="btn btn-sm" type="button" style="margin-top: 8px" @click="restoreDefaultLogo">恢复默认 Logo</button>
                  </div>
                </div>
                <p v-if="logoError" id="st-logo-error" class="field-error" role="alert">{{ logoError }}</p>
              </div>
            </div>
            <div class="field">
              <label for="st-term">当前学期</label>
              <div class="field-stack">
                <select
                  id="st-term"
                  v-model="form.term"
                  class="select"
                  :class="{ 'is-error': schoolErrors.term }"
                  :aria-invalid="!!schoolErrors.term"
                  :aria-describedby="schoolErrors.term ? 'st-term-error' : undefined"
                  @change="clearSchoolError('term')"
                >
                  <option v-for="t in terms" :key="t" :value="t">{{ t }}</option>
                </select>
                <p v-if="schoolErrors.term" id="st-term-error" class="field-error" role="alert">{{ schoolErrors.term }}</p>
              </div>
            </div>
            <div class="field">
              <label for="st-eye-care">学生端护眼模式</label>
              <div class="row" style="gap: 8px">
                <label class="toggle">
                  <input
                    id="st-eye-care"
                    type="checkbox"
                    :checked="form.eyeCare"
                    :disabled="toggling === 'eyeCare'"
                    aria-label="学生端护眼模式"
                    @change="toggleEyeCare"
                  />
                  <i />
                </label>
                <span class="hint">
                  {{ toggling === 'eyeCare' ? '正在保存…' : (form.eyeCare ? '默认开启' : '默认关闭') }}
                </span>
              </div>
            </div>
          </div>

          <!-- 角色与权限矩阵 -->
          <div v-else-if="tab === 'role'">
            <h2 class="panel-title">角色与权限矩阵</h2>
            <div class="table-wrap">
              <table class="table role-table">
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
                        <button type="button" @click="openRole(r)">编辑</button>
                      </div>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p class="hint" style="margin-top: 8px">{{ view.roleHint }}</p>
          </div>

          <!-- 通知与消息模板 -->
          <div v-else-if="tab === 'msg'">
            <h2 class="panel-title">通知与消息模板</h2>
            <div class="list">
              <div v-for="(t, i) in templates" :key="t.title" class="list-item">
                <span class="li-main">
                  <span class="li-title">{{ t.title }}</span>
                  <span class="li-sub">{{ t.sub }}</span>
                </span>
                <div class="ops">
                  <button type="button" @click="openTemplate(t, i)">编辑</button>
                </div>
              </div>
            </div>
          </div>

          <!-- 安全与操作日志 -->
          <div v-else-if="tab === 'log'">
            <h2 class="panel-title">安全与操作日志</h2>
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
          <span class="hint">{{ footHint }}</span>
          <button
            v-if="tab === 'school'"
            class="btn btn-primary"
            type="button"
            :disabled="saving"
            @click="saveSchool"
          >{{ saving ? '正在保存…' : '保存配置' }}</button>
        </div>
      </div>
    </section>

    <!-- 角色权限编辑 -->
    <Modal :open="roleOpen" title="编辑角色权限" size="sm" @close="roleOpen = false">
      <template v-if="roleTarget">
        <p class="hint">角色：<b>{{ roleTarget.role }}</b>（权限变更会写入安全与操作日志）</p>
        <div class="field field-no-label" style="margin-top: 16px">
          <div class="field-stack">
            <label for="role-menus">菜单权限</label>
            <input
              id="role-menus"
              v-model="roleForm.menus"
              class="input"
              :class="{ 'is-error': roleErrors.menus }"
              :aria-invalid="!!roleErrors.menus"
              :aria-describedby="roleErrors.menus ? 'role-menus-error' : undefined"
              placeholder="如：学习 / 作业 / 社区"
              @input="roleErrors.menus = ''"
            />
            <p v-if="roleErrors.menus" id="role-menus-error" class="field-error" role="alert">{{ roleErrors.menus }}</p>
          </div>
        </div>
        <div class="field field-no-label">
          <div class="field-stack">
            <label for="role-scope">数据范围</label>
            <input
              id="role-scope"
              v-model="roleForm.scope"
              class="input"
              :class="{ 'is-error': roleErrors.scope }"
              :aria-invalid="!!roleErrors.scope"
              :aria-describedby="roleErrors.scope ? 'role-scope-error' : undefined"
              placeholder="如：本人数据 / 任教班级 / 全校"
              @input="roleErrors.scope = ''"
            />
            <p v-if="roleErrors.scope" id="role-scope-error" class="field-error" role="alert">{{ roleErrors.scope }}</p>
          </div>
        </div>
      </template>
      <template #foot>
        <button class="btn" type="button" @click="roleOpen = false">取消</button>
        <button class="btn btn-primary" type="button" :disabled="roleSaving" @click="saveRole">
          {{ roleSaving ? '正在保存…' : '保存' }}
        </button>
      </template>
    </Modal>

    <!-- 通知模板编辑 -->
    <Modal :open="tplOpen" title="编辑通知模板" size="sm" @close="tplOpen = false">
      <div class="field field-no-label">
        <div class="field-stack">
          <label for="tpl-title">模板名称</label>
          <input
            id="tpl-title"
            v-model="tplForm.title"
            class="input"
            :class="{ 'is-error': tplErrors.title }"
            :aria-invalid="!!tplErrors.title"
            :aria-describedby="tplErrors.title ? 'tpl-title-error' : undefined"
            placeholder="如：站内信"
            @input="tplErrors.title = ''"
          />
          <p v-if="tplErrors.title" id="tpl-title-error" class="field-error" role="alert">{{ tplErrors.title }}</p>
        </div>
      </div>
      <div class="field field-no-label">
        <div class="field-stack">
          <label for="tpl-sub">模板说明</label>
          <textarea
            id="tpl-sub"
            v-model="tplForm.sub"
            class="input"
            :class="{ 'is-error': tplErrors.sub }"
            :aria-invalid="!!tplErrors.sub"
            :aria-describedby="tplErrors.sub ? 'tpl-sub-error' : undefined"
            placeholder="如：作业提醒、学情周报、审核通知 · 频次上限 8 条/日"
            @input="tplErrors.sub = ''"
          />
          <p v-if="tplErrors.sub" id="tpl-sub-error" class="field-error" role="alert">{{ tplErrors.sub }}</p>
        </div>
      </div>
      <template #foot>
        <button class="btn" type="button" @click="tplOpen = false">取消</button>
        <button class="btn btn-primary" type="button" :disabled="tplSaving" @click="saveTemplate">
          {{ tplSaving ? '正在保存…' : '保存' }}
        </button>
      </template>
    </Modal>
  </div>
</template>

<style scoped>
.panel-title { font-size: calc(20px * var(--font-scale, 1)); font-weight: 600; margin-bottom: 16px; }
.file-input { position: absolute; width: 1px; height: 1px; opacity: 0; pointer-events: none; }
.btn { position: relative; }
/* 列表项主副标题按块级排布，长文案在窄屏下截断而不撑破卡片 */
.list-item .li-title, .list-item .li-sub { display: block; }
.logo-preview { overflow: hidden; }
.logo-preview img { width: 100%; height: 100%; object-fit: cover; border-radius: inherit; display: block; }
.role-table { min-width: 560px; }
.ai-skeleton .field { margin-bottom: 16px; }
/* 窄屏：表单项改为上下排布，避免固定 120px 标签列挤压输入框 */
@media (max-width: 640px) {
  .field { grid-template-columns: minmax(0, 1fr); gap: 8px; }
  .field > label { padding-top: 0; }
  .card-foot { flex-wrap: wrap; gap: 8px; }
}
</style>
