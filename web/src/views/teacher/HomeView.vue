<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useAsync } from '@/composables/useAsync'
import { useUi } from '@/stores/ui'
import { useSession } from '@/stores/session'
import { apiPost, newIdempotencyKey } from '@/api/client'
import { cnDate, cnWeekday } from '@/utils/date'
import { deriveTeacherWelcome } from '@/utils/homeData'
import { useTeacherAi } from './useTeacherAi'
import PageHeader from '@/components/common/PageHeader.vue'
import StatCard from '@/components/common/StatCard.vue'
import AlertBar from '@/components/common/AlertBar.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import Icon from '@/components/common/Icon.vue'
import DonutChart from '@/components/charts/DonutChart.vue'
import MascotArt from '@/components/art/MascotArt.vue'
import AiAvatar from '@/components/art/AiAvatar.vue'

const router = useRouter()
const ui = useUi()
const session = useSession()
const { data, loading, error, reload } = useAsync<any>('/v1/bff/teacher/home')

// 页头日期与 AI 服务状态（未配置 / 停用时在 AI 卡片内给出页内提示，不报错）
const todayLabel = cnDate() + ' ' + cnWeekday()
const { statusTitle, statusUnavailable, statusSimulated } = useTeacherAi()

// 空态 / AI 降级：同一骨架只换数据分支
const isEmpty = computed(function () { return ui.state === 'empty' })
const isDegraded = computed(function () { return ui.state === 'degraded' })

// 页头欢迎语：与下方实际渲染的课表条数与待批改作业统计同源（未加载只显示日期）
const welcome = computed(function () {
  return deriveTeacherWelcome(todayLabel, data.value, isEmpty.value)
})

// 本地可写副本：勾选待办直接更新它（接口每次返回同一份演示对象，不能就地改）
const tasks = ref<any[]>([])
const taskBusy = ref('')
watch(data, function (v) {
  if (!v) return
  tasks.value = (v.tasks || []).map(function (t: any) {
    const baseTag = t.tag || { text: '', tone: '' }
    const done = !!t.done
    const origTag = baseTag.text === '已完成' ? { text: '待完成', tone: 'outline' } : baseTag
    return Object.assign({}, t, { done: done, origTag: origTag, tag: done ? { text: '已完成', tone: 'ok' } : origTag })
  })
})

const showSkeleton = computed(function () { return loading.value && !data.value })
const stats = computed(function () { return (data.value && data.value.stats) || [] })
const schedule = computed(function () { return isEmpty.value ? [] : (data.value && data.value.schedule) || [] })
const taskList = computed(function () { return isEmpty.value ? [] : tasks.value })
const brief = computed(function () { return isEmpty.value ? null : (data.value && data.value.aiBrief) || null })
const tiles = computed(function () { return (data.value && data.value.tiles) || [] })

// 勾选待办：提交中防连点；成功后更新 done 与状态标，并持久化到演示数据（刷新保留）
async function toggleTask(t: any) {
  if (taskBusy.value) return
  const next = !t.done
  taskBusy.value = t.id
  try {
    await apiPost('/v1/bff/teacher/home/tasks', { id: t.id, done: next }, newIdempotencyKey('task'))
    t.done = next
    t.tag = next ? { text: '已完成', tone: 'ok' } : t.origTag
  } catch (e: any) {
    ui.toast((e && e.userMessage) || '这次操作没能完成，请稍后再试一次。', 'bad')
  } finally {
    taskBusy.value = ''
  }
}

defineOptions({ name: 'teacher-home-HomeView' })
</script>

<template>
  <div>
    <PageHeader :title="'您好，' + session.user.name + '！'" :subtitle="welcome.subtitle" hero hero-theme="campus">
      <template #icon>
        <Icon name="sprout" :size="24" style="color: var(--color-primary)" />
      </template>
      <template #actions>
      </template>
    </PageHeader>

    <!-- 加载：骨架尺寸与真实内容一致 -->
    <template v-if="showSkeleton">
      <section class="stats">
        <div v-for="i in 4" :key="i" class="stat">
          <span class="stat-ico skeleton" />
          <div class="grow">
            <div class="skeleton" style="height: 12px; width: 56%" />
            <div class="skeleton" style="height: 24px; width: 40%; margin-top: 8px" />
          </div>
        </div>
      </section>
      <section class="layout-main-side" style="margin-top: 16px">
        <div class="stack">
          <div class="card">
            <div class="card-head"><div class="skeleton" style="height: 20px; width: 120px" /></div>
            <div class="card-body">
              <div v-for="i in 3" :key="i" class="skeleton" style="height: 44px; margin-bottom: 16px" />
            </div>
          </div>
          <div class="card">
            <div class="card-head"><div class="skeleton" style="height: 20px; width: 120px" /></div>
            <div class="card-body card-body-tight">
              <div v-for="i in 5" :key="i" class="skeleton" style="height: 32px; margin: 8px 0" />
            </div>
          </div>
        </div>
        <div class="stack">
          <div class="card"><div class="card-body"><div class="skeleton" style="height: 168px" /></div></div>
          <div class="card"><div class="card-body"><div class="skeleton" style="height: 148px" /></div></div>
        </div>
      </section>
    </template>

    <!-- 错误：发生了什么 + 可以怎么做 -->
    <AlertBar v-else-if="error" tone="bad" title="教学工作台没能加载出来">
      {{ error }}
      <template #ops>
        <button class="btn btn-sm" type="button" @click="reload">重新加载</button>
      </template>
    </AlertBar>

    <template v-else-if="data">
      <!-- 四指标：待批改作业整卡可点，作为待办提示跳到批改 -->
      <section class="stats">
        <template v-for="s in stats" :key="s.label">
          <div
            v-if="s.label === '待批改作业'"
            class="stat-link"
            role="button"
            tabindex="0"
            title="待批改作业，点击进入批改"
            @click="router.push('/teacher/homework')"
            @keydown.enter.prevent="router.push('/teacher/homework')"
            @keydown.space.prevent="router.push('/teacher/homework')"
          >
            <StatCard :item="s" />
            <span class="stat-link-flag text-xs">
              去批改<Icon name="chev-r" :size="14" />
            </span>
          </div>
          <StatCard v-else :item="s" />
        </template>
      </section>

      <section class="layout-main-side" style="margin-top: 16px">
        <div class="stack">
          <!-- 今日授课课表 -->
          <div class="card">
            <div class="card-head">
              <Icon name="calendar" :size="18" style="color: var(--color-primary)" />
              <h3>今日授课课表</h3>
              <router-link class="more" to="/teacher/classes">
                查看全部<Icon name="chev-r" :size="14" />
              </router-link>
            </div>
            <div class="card-body">
              <div v-if="schedule.length" class="timeline">
                <div
                  v-for="(it, i) in schedule"
                  :key="i"
                  class="tl-item"
                  :class="{ 'is-muted': it.muted }"
                >
                  <div class="tl-row">
                    <div>
                      <div class="tl-time num">{{ it.time }}</div>
                      <div class="tl-title">{{ it.title }}</div>
                    </div>
                    <span v-if="it.tag" class="tag" :class="it.tag.tone ? 'tag-' + it.tag.tone : ''">{{ it.tag.text }}</span>
                  </div>
                </div>
              </div>
              <EmptyState v-else title="今天没有授课安排" desc="可以提前备课，或去班级管理看看花名册。">
                <template #action>
                  <button class="btn btn-primary btn-sm" type="button" @click="router.push('/teacher/lessons')">去备课中心</button>
                </template>
              </EmptyState>
            </div>
          </div>

          <!-- 待办教学任务 -->
          <div class="card">
            <div class="card-head">
              <Icon name="list-checks" :size="18" style="color: var(--color-primary)" />
              <h3>待办教学任务</h3>
              <span class="hint num">{{ taskList.length }} 项</span>
            </div>
            <div class="card-body card-body-tight">
              <div v-if="taskList.length" class="checklist">
                <label
                  v-for="t in taskList"
                  :key="t.id"
                  class="check-item"
                  :class="{ 'is-done': t.done }"
                >
                  <span class="check"><input type="checkbox" :checked="t.done" :disabled="!!taskBusy" @click.prevent="toggleTask(t)" /></span>
                  <span>{{ t.label }}</span>
                  <span class="tag" :class="t.tag.tone ? 'tag-' + t.tag.tone : ''">{{ t.tag.text }}</span>
                </label>
              </div>
              <EmptyState v-else scene="celebrate" title="今天的待办都完成啦" desc="所有教学任务都已处理完，休息一下吧。">
                <template #action>
                  <button class="btn btn-sm" type="button" @click="ui.setState('default')">回到默认状态</button>
                </template>
              </EmptyState>
            </div>
          </div>
        </div>

        <div class="stack">
          <!-- AI 教学助手简报 -->
          <div class="card card-tint">
            <div class="card-head">
              <Icon name="sparkles" :size="18" style="color: var(--color-accent)" />
              <h3>AI 教学助手简报</h3>
            </div>
            <div class="card-body">
              <AlertBar v-if="statusUnavailable" tone="info" :title="statusTitle" style="margin-bottom: 16px">
                当前展示模板简报；AI 智能简报当前不可用，可继续使用模板内容。
              </AlertBar>
              <AlertBar v-if="isDegraded" tone="warn" title="智能讲解暂不可用" style="margin-bottom: 16px">
                已切换为模板简报；作业批改、成绩统计与讲评安排仍可正常使用。
              </AlertBar>
              <template v-if="brief">
                <div class="row row-start" style="gap: 16px">
                  <DonutChart :value="brief.value" :label="brief.value + '%'" size="sm" />
                  <div class="grow">
                    <div style="font-weight: 600">{{ brief.title }}</div>
                    <p class="hint" style="margin-top: 4px">{{ isDegraded ? brief.degradedText : brief.text }}</p>
                    <router-link
                      class="hint"
                      style="color: var(--color-primary); display: inline-block; margin-top: 8px"
                      :to="brief.route"
                    >
                      {{ brief.linkText }}<Icon name="arrow-r" :size="14" style="display: inline-block; vertical-align: -2px" />
                    </router-link>
                  </div>
                </div>
                <div
                  class="row"
                  style="gap: 8px; margin-top: 14px; padding-top: 12px; border-top: 1px solid rgba(16, 23, 40, .06)"
                >
                  <AiAvatar :size="28" />
                  <span class="hint">{{ statusSimulated ? 'AI 模拟内容 · ' : '' }}小薯基于本周作业与讲评数据生成 · 每日 08:00 更新</span>
                </div>
              </template>
              <EmptyState v-else title="暂无作业简报" desc="当前没有可分析的作业数据，发布作业后会自动生成。">
                <template #action>
                  <button class="btn btn-primary btn-sm" type="button" @click="router.push('/teacher/homework')">去发布作业</button>
                </template>
              </EmptyState>
            </div>
          </div>

          <!-- 快捷教研入口 -->
          <div class="card">
            <div class="card-head">
              <Icon name="grid" :size="18" style="color: var(--color-primary)" />
              <h3>快捷教研入口</h3>
            </div>
            <div class="card-body">
              <div class="tiles">
                <router-link
                  v-for="t in tiles"
                  :key="t.label"
                  class="tile"
                  :to="t.route"
                >
                  <span class="tile-ico"><Icon :name="t.icon" :size="20" /></span>
                  <b>{{ t.label }}</b>
                  <small>{{ t.sub }}</small>
                </router-link>
              </div>
            </div>
          </div>
        </div>
      </section>
    </template>
  </div>
</template>

<style scoped>
/* 待批改作业：整卡可点的待办提示 */
.stat-link {
  position: relative;
  cursor: pointer;
  border-radius: var(--radius-card);
  transition: transform .2s var(--ease-out);
}
.stat-link:hover { transform: translateY(-2px); }
.stat-link:hover :deep(.stat) { border-color: var(--color-primary-200); box-shadow: var(--shadow-1); }
.stat-link-flag {
  position: absolute; right: 12px; top: 12px;
  display: inline-flex; align-items: center; gap: 2px;
  color: var(--color-primary);
}

/* 移动端：整卡可点时右上角的「去批改」会压住标签，改为底部右对齐 */
@media (max-width: 768px) {
  .stat-link-flag {
    position: static;
    display: flex;
    justify-content: flex-end;
    padding: 0 16px 12px;
  }
}
</style>
