<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useAsync } from '@/composables/useAsync'
import { useSession } from '@/stores/session'
import { useUi } from '@/stores/ui'
import PageHeader from '@/components/common/PageHeader.vue'
import AlertBar from '@/components/common/AlertBar.vue'
import Icon from '@/components/common/Icon.vue'
import AvatarEditor from '@/components/common/AvatarEditor.vue'

const router = useRouter()
const session = useSession()
const ui = useUi()
const { data, loading, error, reload } = useAsync<any>('/v1/parent/profile')

const toggles = ref<Record<string, boolean>>({})
const ready = computed(function () {
  if (!data.value) return false
  if (Object.keys(toggles.value).length === 0) {
    const init: Record<string, boolean> = {}
    ;(data.value.settings || []).forEach(function (s: any) { init[s.key] = s.on })
    toggles.value = init
  }
  return true
})

function flip(key: string, label: string) {
  toggles.value[key] = !toggles.value[key]
  ui.toast('「' + label + '」已' + (toggles.value[key] ? '开启' : '关闭'))
}
function todo(label: string) { ui.toast('「' + label + '」将在下个版本开放', 'warn') }
function pickChild(id: string) {
  session.setChild(id)
  ui.toast('已切换为「' + session.child.name + '」的数据')
}
function signOut() {
  session.logout()
  router.replace({ path: '/login', query: { loggedOut: '1' } })
}

defineOptions({ name: 'parent-profile-ProfileView' })
</script>

<template>
  <div>
    <PageHeader title="个人中心" subtitle="管理账号、绑定孩子与消息提醒" hero hero-theme="campus" />

    <div v-if="loading" class="card"><div class="card-body"><div class="skeleton" style="height: 200px" /></div></div>

    <AlertBar v-else-if="error" tone="bad" title="个人中心没能加载出来">
      {{ error }}
      <template #ops><button class="btn btn-sm" type="button" @click="reload">重新加载</button></template>
    </AlertBar>

    <template v-else-if="ready && data">
      <section class="pp-head card">
        <div class="card-body">
          <AvatarEditor role="parent" :name="session.user.name || data.account.name" />
          <div class="row row-wrap" style="gap: 16px; margin-top: 16px; padding-top: 16px; border-top: 1px solid var(--color-line)">
            <div class="grow" style="min-width: 200px">
              <div class="row" style="gap: 8px">
                <h2 style="font-size: calc(20px * var(--font-scale, 1)); font-weight: 600">{{ data.account.name }}</h2>
                <span class="tag tag-ok">{{ data.account.relation }}</span>
              </div>
              <div class="hint num" style="margin-top: 6px">{{ data.account.phone }} · 加入于 {{ data.account.joined }}</div>
            </div>
            <button class="btn" type="button" @click="todo('编辑资料')">
              <Icon name="edit" :size="16" />编辑资料
            </button>
          </div>
          <div class="metrics" style="margin-top: 18px">
            <div v-for="s in data.stats" :key="s.label" class="metric">
              <div class="metric-value num">{{ s.value }}<small>{{ s.unit }}</small></div>
              <div class="metric-label">{{ s.label }}</div>
            </div>
          </div>
        </div>
      </section>

      <section class="pp-grid">
        <div class="stack">
          <div class="card">
            <div class="card-head">
              <Icon name="users" :size="18" class="text-primary" />
              <h3>我绑定的孩子</h3>
              <a class="more" @click="router.push('/parent/children')">孩子管理<Icon name="chev-r" :size="14" /></a>
            </div>
            <div class="card-body card-body-flush">
              <div class="list">
                <a
                  v-for="k in data.children"
                  :key="k.id"
                  class="list-item"
                  @click="pickChild(k.id)"
                >
                  <span class="avatar avatar-md">{{ k.avatar }}</span>
                  <div class="li-main">
                    <div class="li-title">{{ k.name }}<span v-if="k.main" class="tag tag-solid" style="margin-left: 8px">主账号</span></div>
                    <div class="li-sub">{{ k.klass }}</div>
                  </div>
                  <div class="li-meta">
                    <span v-for="t in k.tags" :key="t" class="tag tag-outline">{{ t }}</span>
                  </div>
                </a>
              </div>
            </div>
          </div>

          <div class="card">
            <div class="card-head">
              <Icon name="bell" :size="18" class="text-primary" />
              <h3>消息提醒</h3>
            </div>
            <div class="card-body">
              <div v-for="(s, i) in data.settings" :key="s.key" class="field" :style="i === data.settings.length - 1 ? 'margin-bottom: 0' : ''">
                <label :for="'pp-' + s.key">
                  {{ s.label }}
                  <span class="hint" style="display: block; font-weight: 400">{{ s.desc }}</span>
                </label>
                <span class="row">
                  <span class="toggle">
                    <input :id="'pp-' + s.key" type="checkbox" :checked="toggles[s.key]" @change="flip(s.key, s.label)" />
                    <i />
                  </span>
                  <span class="hint">{{ toggles[s.key] ? '已开启' : '已关闭' }}</span>
                </span>
              </div>
            </div>
          </div>
        </div>

        <div class="stack">
          <div class="card">
            <div class="card-head">
              <Icon name="grid" :size="18" class="text-primary" />
              <h3>常用服务</h3>
            </div>
            <div class="card-body">
              <div class="tiles">
                <a v-for="s in data.services" :key="s.label" class="tile" @click="todo(s.label)">
                  <span class="tile-ico"><Icon :name="s.icon" :size="20" /></span>
                  <b>{{ s.label }}</b>
                  <small>{{ s.desc }}</small>
                </a>
              </div>
            </div>
          </div>

          <div class="card">
            <div class="card-body">
              <button class="btn btn-block" type="button" @click="signOut">
                <Icon name="logout" :size="16" />退出登录
              </button>
            </div>
          </div>
        </div>
      </section>
    </template>
  </div>
</template>

<style scoped>
.pp-head .card-body { padding: 20px; }
.pp-grid {
  display: grid;
  gap: 16px;
  margin-top: 16px;
  grid-template-columns: minmax(0, 1fr) 336px;
  align-items: start;
}
@media (max-width: 1200px) {
  .pp-grid { grid-template-columns: minmax(0, 1fr); }
}
</style>
