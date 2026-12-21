<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useAsync } from '@/composables/useAsync'
import { useUi } from '@/stores/ui'
import PageHeader from '@/components/common/PageHeader.vue'
import MetricGroup from '@/components/common/MetricGroup.vue'
import Tabs from '@/components/common/Tabs.vue'
import AlertBar from '@/components/common/AlertBar.vue'
import Icon from '@/components/common/Icon.vue'
import MascotArt from '@/components/art/MascotArt.vue'

const router = useRouter()
const ui = useUi()
const { data, loading, error, reload } = useAsync<any>('/v1/student/course-detail')

const tab = ref('intro')
const tabs = [
  { key: 'intro', label: '课程介绍' },
  { key: 'outline', label: '课程目录' },
  { key: 'files', label: '学习资料' },
  { key: 'reviews', label: '学员评价' }
]
const openMap = ref<Record<number, boolean>>({})

function toggle(i: number, open: boolean) {
  openMap.value[i] = !open
}
function isOpen(i: number, def: boolean) {
  return openMap.value[i] === undefined ? def : openMap.value[i]
}
function lessonIcon(state: string) {
  return state === 'done' ? 'check-circle' : state === 'playing' ? 'play-circle' : 'lock'
}
function lessonTone(state: string) {
  return state === 'done' ? 'var(--color-success)' : state === 'playing' ? 'var(--color-primary)' : 'var(--color-faint)'
}
function goLesson(state: string) {
  if (state === 'locked') { ui.toast('这一节还没解锁，先完成前面的内容吧。', 'warn'); return }
  router.push('/student/classroom')
}
function download(name: string) { ui.toast('已开始下载：' + name + '') }

defineOptions({ name: 'student-course-CourseDetailView' })
</script>

<template>
  <div>
    <nav class="breadcrumbs" aria-label="面包屑">
      <a @click="router.push('/student/courses')">
        <Icon name="arrow-l" :size="14" style="display: inline-block; vertical-align: -2px" /> 返回
      </a>
      <Icon name="chev-r" :size="14" />
      <a @click="router.push('/student/courses')">课程中心</a>
      <Icon name="chev-r" :size="14" />
      <span class="faint">课程详情</span>
    </nav>

    <div v-if="loading" class="card"><div class="card-body"><div class="skeleton" style="height: 200px" /></div></div>

    <AlertBar v-else-if="error" tone="bad" title="课程详情没能加载出来">
      {{ error }}
      <template #ops><button class="btn btn-sm" type="button" @click="reload">重新加载</button></template>
    </AlertBar>

    <section v-else-if="data" class="layout-main-side">
      <div class="stack">
        <!-- 课程头卡 -->
        <div class="card">
          <div class="card-body">
            <div class="row row-wrap" style="gap: 8px">
              <span class="tag tag-ok">{{ data.status }}</span>
              <span class="tag tag-soft">{{ data.category }}</span>
              <span class="tag tag-soft">{{ data.grade }}</span>
            </div>
            <h1 style="font-size: calc(24px * var(--font-scale, 1)); font-weight: 600; margin-top: 16px">{{ data.title }}</h1>
            <p class="hint" style="margin-top: 8px">{{ data.desc }}</p>
            <div style="margin-top: 16px"><MetricGroup :items="data.metrics" /></div>
            <div class="row" style="margin-top: 16px; gap: 8px">
              <button class="btn btn-primary" type="button" @click="router.push('/student/classroom')">
                继续学习<Icon name="arrow-r" :size="16" />
              </button>
              <button class="btn" type="button" @click="router.push('/student/practice')">开始练习</button>
            </div>
          </div>
        </div>

        <!-- 四个 Tab -->
        <div class="card">
          <Tabs v-model="tab" :tabs="tabs" card />
          <div class="card-body">
            <div v-if="tab === 'intro'">
              <p>{{ data.desc }}</p>
              <ul class="steps hint" style="margin-top: 16px">
                <li v-for="h in data.highlights" :key="h"><b>·</b>{{ h }}</li>
              </ul>
            </div>

            <div v-else-if="tab === 'outline'" class="stack" style="gap: 8px">
              <div v-for="(ch, i) in data.chapters" :key="i" class="acc-item" :class="{ 'is-open': isOpen(i, ch.open) }">
                <button class="acc-head" type="button" :aria-expanded="isOpen(i, ch.open)" @click="toggle(i, ch.open)">
                  <span>{{ ch.title }}</span>
                  <span class="tag" :class="'tag-' + ch.tone" style="margin-left: 8px">{{ ch.meta }}</span>
                  <Icon name="chev-d" :size="16" class="acc-arrow" />
                </button>
                <div v-if="isOpen(i, ch.open)" class="acc-body">
                  <a
                    v-for="(l, j) in ch.lessons"
                    :key="j"
                    class="acc-row"
                    @click="goLesson(l.state)"
                  >
                    <Icon :name="lessonIcon(l.state)" :size="16" :style="{ color: lessonTone(l.state) }" />
                    <span>{{ l.title }}</span>
                    <span class="acc-meta num">{{ l.duration }}</span>
                  </a>
                </div>
              </div>
            </div>

            <div v-else-if="tab === 'files'" class="stack" style="gap: 8px">
              <a v-for="(f, i) in data.files" :key="i" class="list-item" style="border: 1px solid var(--color-line); border-radius: 8px" @click="download(f.name)">
                <Icon name="file-text" :size="18" style="color: var(--color-primary)" />
                <div class="li-main">
                  <div class="li-title" style="font-size: calc(14px * var(--font-scale, 1)); font-weight: 500">{{ f.name }}</div>
                  <div class="li-sub num">{{ f.size }}</div>
                </div>
                <Icon name="download" :size="16" style="color: var(--color-muted)" />
              </a>
              <p class="hint">课件与练习可下载离线查看，配套作业在「作业与考试」中提交。</p>
            </div>

            <div v-else class="stack" style="gap: 16px">
              <div v-for="r in data.reviews" :key="r.id" class="list-item" style="padding: 0; border: 0">
                <span class="avatar avatar-sm">{{ r.name.charAt(0) }}</span>
                <div class="li-main">
                  <div class="row" style="gap: 8px">
                    <b style="font-size: calc(14px * var(--font-scale, 1))">{{ r.name }}</b>
                    <span class="hint">{{ r.time }}</span>
                  </div>
                  <p class="hint" style="margin-top: 4px">{{ r.text }}</p>
                </div>
                <span class="tag tag-ok num">{{ r.score }} 分</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- 侧栏 -->
      <div class="stack">
        <div class="card">
          <div class="card-head"><h3>课程亮点</h3></div>
          <div class="card-body">
            <ul class="steps">
              <li v-for="h in data.highlights" :key="h" class="row" style="gap: 8px">
                <Icon name="check-circle" :size="16" style="color: var(--color-success)" />
                <span>{{ h }}</span>
              </li>
            </ul>
          </div>
        </div>

        <div class="card">
          <div class="card-head"><h3>授课教师简介</h3></div>
          <div class="card-body">
            <div class="row" style="gap: 12px">
              <span class="avatar avatar-lg">{{ data.teacher.avatar }}</span>
              <div>
                <b style="font-size: calc(14px * var(--font-scale, 1))">{{ data.teacher.name }}</b>
                <div class="hint" style="margin-top: 2px">{{ data.teacher.title }}</div>
              </div>
            </div>
            <p class="hint" style="margin-top: 12px">{{ data.teacher.desc }}</p>
          </div>
        </div>

        <div class="card card-tint">
          <div class="card-body">
            <div class="row row-between">
              <div>
                <b style="font-size: calc(14px * var(--font-scale, 1))">配套练习</b>
                <p class="hint" style="margin-top: 4px">学完一节，练一组</p>
              </div>
              <MascotArt mood="happy" :size="56" />
            </div>
            <button class="btn btn-primary btn-block" type="button" style="margin-top: 16px" @click="router.push('/student/practice')">
              开始练习
            </button>
          </div>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.acc-item { border: 1px solid var(--color-line); border-radius: 8px; overflow: hidden; }
.acc-head {
  width: 100%; display: flex; align-items: center; gap: 8px;
  padding: 12px 16px; border: 0; background: none; cursor: pointer;
  text-align: left; font-size: 14px; font-weight: 600; color: var(--color-ink);
}
.acc-head:hover { background: var(--color-surface-2); }
.acc-arrow { margin-left: auto; color: var(--color-muted); transition: transform .2s var(--ease-out); }
.acc-item.is-open .acc-arrow { transform: rotate(180deg); }
.acc-body { padding: 0 16px 12px; display: flex; flex-direction: column; gap: 2px; }
.acc-row {
  display: flex; align-items: center; gap: 8px;
  padding: 8px; border-radius: 8px; cursor: pointer; font-size: 14px;
  transition: background .12s;
}
.acc-row:hover { background: var(--color-surface-3); }
.acc-meta { margin-left: auto; font-size: 12px; color: var(--color-muted); }
</style>
