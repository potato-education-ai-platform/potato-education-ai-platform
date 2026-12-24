<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useAsync } from '@/composables/useAsync'
import { useSession } from '@/stores/session'
import { useUi } from '@/stores/ui'
import { apiPost, newIdempotencyKey } from '@/api/client'
import PageHeader from '@/components/common/PageHeader.vue'
import StatCard from '@/components/common/StatCard.vue'
import AlertBar from '@/components/common/AlertBar.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import Icon from '@/components/common/Icon.vue'

const router = useRouter()
const session = useSession()
const ui = useUi()

// 接口参数只取「已确认孩子」的 session.childId（session.child 为空时传空串，接口返回空态负载）
const currentChildId = computed(function () { return session.child ? session.childId : '' })
const childName = computed(function () { return session.child ? session.child.name : '' })

const params = { childId: currentChildId.value }
const { data, loading, error, reload } = useAsync<any>('/v1/bff/parent/safety', params)

// 切换「当前孩子」后重新取数
watch(currentChildId, function (id) {
  params.childId = id
  reload()
})

// 尚未确认孩子或接口返回空态：只展示空态引导，不展示任何孩子数据
const noChild = computed(function () { return !session.child || !!(data.value && data.value.empty) })
// 旧孩子的数据（childId 不一致）不展示：取数中显示骨架，避免串台
const showSkeleton = computed(function () {
  if (noChild.value || error.value) return false
  if (!data.value) return true
  return data.value.childId !== currentChildId.value
})
const isEmpty = computed(function () { return ui.state === 'empty' })

// 时段管控：滑块与开关即时生效（保存中禁用控件，写接口带幂等键，成功后持久化）
const form = reactive({ maxHours: 2.5, nightOff: true, community: true, gameLimit: true })
const saving = ref(false)

watch(data, function (d) {
  if (!d || d.empty || !d.settings) return
  form.maxHours = d.settings.maxHours
  form.nightOff = d.settings.nightOff
  form.community = d.settings.community
  form.gameLimit = d.settings.gameLimit
}, { immediate: true })

async function save() {
  if (saving.value) return
  if (!currentChildId.value) return
  saving.value = true
  try {
    await apiPost('/v1/bff/parent/settings/save', {
      childId: currentChildId.value,
      maxHours: form.maxHours,
      nightOff: form.nightOff,
      community: form.community,
      gameLimit: form.gameLimit
    }, newIdempotencyKey())
    ui.toast('学习权限偏好已保存；设备/应用实际管控与使用遥测尚未接入，不会实际生效')
  } catch (e: any) {
    ui.toast(e.userMessage || '设置没能保存，请稍后再试一次。', 'bad')
    reload()
  } finally {
    saving.value = false
  }
}

defineOptions({ name: 'parent-safety-SafetyView' })
</script>

<template>
  <div>
    <PageHeader
      title="安全守护"
      subtitle="合理安排使用时长，管控使用时段，及时接收异常提醒"
      hero
      hero-theme="campus"
    >
      <template #icon>
        <Icon name="shield" :size="24" style="color: var(--color-primary)" />
      </template>
    </PageHeader>

    <!-- 未确认孩子：统一空态，不展示其他孩子数据 -->
    <div v-if="noChild" class="card">
      <EmptyState title="还没有已确认的孩子" desc="请先到孩子管理绑定孩子并等待学校确认，确认后这里会显示使用时段与管控设置。">
        <template #action>
          <button class="btn btn-primary" type="button" @click="router.push('/parent/children')">去孩子管理</button>
        </template>
      </EmptyState>
    </div>

    <!-- 加载：骨架屏 -->
    <div v-else-if="showSkeleton">
      <section class="stats">
        <div v-for="i in 4" :key="i" class="stat">
          <span class="skeleton" style="width: 44px; height: 44px" />
          <div class="grow">
            <div class="skeleton" style="height: 12px; width: 56%" />
            <div class="skeleton" style="height: 24px; width: 40%; margin-top: 8px" />
          </div>
        </div>
      </section>
      <section class="grid grid-3" style="margin-top: 16px">
        <div v-for="i in 3" :key="i" class="card"><div class="card-body"><div class="skeleton" style="height: 248px" /></div></div>
      </section>
    </div>

    <!-- 错误 -->
    <AlertBar v-else-if="error" tone="bad" title="安全守护数据没能加载出来">
      {{ error }}
      <template #ops>
        <button class="btn btn-sm" type="button" @click="reload">重新加载</button>
      </template>
    </AlertBar>

    <!-- 空态 -->
    <div v-else-if="isEmpty || !data" class="card">
      <EmptyState title="还没有使用与管控数据" desc="孩子开始使用学习应用后，这里会显示使用时段、管控设置与异常提醒。">
        <template #action>
          <button class="btn btn-primary" type="button" @click="ui.setState('default')">回到默认状态</button>
        </template>
      </EmptyState>
    </div>

    <template v-else>
      <section class="stats">
        <StatCard v-for="s in data.stats" :key="s.label" :item="s" />
      </section>

      <section class="grid grid-3" style="margin-top: 16px">
        <!-- 今日使用时段 -->
        <div class="card">
          <div class="card-head">
            <Icon name="clock" :size="18" style="color: var(--color-primary)" />
            <h3>今日使用时段</h3>
            <span class="tag tag-outline num" style="margin-left: auto">{{ data.usage.total }}</span>
          </div>
          <div class="card-body stack" style="gap: 16px">
            <div v-for="r in data.usage.rows" :key="r.label" class="prog-row">
              <div>
                <div class="text-sm">{{ r.label }}</div>
                <div class="prog" :style="{ '--v': r.pct }" style="margin-top: 8px"><i /></div>
              </div>
              <span class="val num">{{ r.hours }}</span>
            </div>
            <p class="hint">{{ data.usage.note }}</p>
          </div>
        </div>

        <!-- 时段管控 -->
        <div class="card">
          <div class="card-head">
            <Icon name="shield" :size="18" style="color: var(--color-primary)" />
            <h3>时段管控</h3>
            <span class="hint" style="margin-left: auto">{{ data.childName }}</span>
          </div>
          <AlertBar tone="warn" style="margin: 0 16px 12px">这里只登记家长偏好，设备/应用实际管控尚未接入，下面的滑块与开关不会限制孩子设备。</AlertBar>
          <div class="card-body">
            <div class="row row-between">
              <span class="hint">可学习时段</span>
              <b class="num text-sm">{{ data.settings.studyWindow }}</b>
            </div>

            <div class="field field-no-label" style="margin-top: 16px; margin-bottom: 8px">
              <div>
                <div class="row row-between">
                  <label class="hint" for="sf-slider">每日最长学习时间</label>
                  <b class="num text-sm">当前：{{ form.maxHours }} 小时</b>
                </div>
                <input
                  id="sf-slider"
                  v-model.number="form.maxHours"
                  type="range"
                  class="slider"
                  :min="data.slider.min"
                  :max="data.slider.max"
                  :step="data.slider.step"
                  :disabled="saving"
                  :aria-valuetext="form.maxHours + ' 小时'"
                  @change="save"
                />
                <div class="slider-scale">
                  <span class="num">1h</span><span class="num">2h</span><span class="num">3h</span><span class="num">4h</span>
                </div>
                <p class="hint">每日时长偏好上限（不会实际锁定设备）{{ saving ? '（正在保存…）' : '' }}</p>
              </div>
            </div>

            <label class="toggle-row">
              <span class="txt">
                <b class="text-sm">夜间禁用偏好（未接入）</b>
                <small class="hint num">{{ data.settings.nightWindow }}</small>
              </span>
              <span class="toggle"><input v-model="form.nightOff" type="checkbox" :disabled="saving" aria-label="夜间禁用时段" @change="save" /><i /></span>
            </label>
            <label class="toggle-row">
              <span class="txt">
                <b class="text-sm">社区权限偏好（未接入）</b>
                <small class="hint">仅记录偏好，不会实际限制社区权限</small>
              </span>
              <span class="toggle"><input v-model="form.community" type="checkbox" :disabled="saving" aria-label="社区发帖与互动权限" @change="save" /><i /></span>
            </label>
            <label class="toggle-row">
              <span class="txt">
                <b class="text-sm">娱乐限制偏好（未接入）</b>
                <small class="hint">仅记录偏好，不会实际限制设备或应用</small>
              </span>
              <span class="toggle"><input v-model="form.gameLimit" type="checkbox" :disabled="saving" aria-label="游戏与娱乐功能限制" @change="save" /><i /></span>
            </label>
          </div>
        </div>

        <!-- 异常提醒 -->
        <div class="card">
          <div class="card-head">
            <Icon name="alert-triangle" :size="18" style="color: var(--color-primary)" />
            <h3>异常提醒</h3>
            <span class="tag" :class="'tag-' + (data.alertsTag.tone || 'outline')" style="margin-left: auto">{{ data.alertsTag.text }}</span>
          </div>
          <div class="card-body card-body-flush">
            <a v-for="a in data.alerts" :key="a.id" class="list-item">
              <div class="li-main">
                <div class="li-title text-sm">{{ a.title }}</div>
                <div class="li-sub num">{{ a.sub }}</div>
              </div>
              <span class="tag" :class="'tag-' + a.tag.tone">{{ a.tag.text }}</span>
            </a>
          </div>
        </div>
      </section>
    </template>
  </div>
</template>

<style scoped>
/* 开关行与滑块刻度：线稿有、结构样式表未提供，局部补齐（不使用颜色字面量） */
.toggle-row {
  display: flex; align-items: center; justify-content: space-between; gap: 16px;
  padding: 12px 0; border-top: 1px solid var(--color-line); cursor: pointer;
}
.toggle-row .txt { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.slider-scale { display: flex; justify-content: space-between; }
.slider-scale span { font-size: 12px; color: var(--color-muted); }
</style>
