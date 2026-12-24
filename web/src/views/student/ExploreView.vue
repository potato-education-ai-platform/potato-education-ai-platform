<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useAsync } from '@/composables/useAsync'
import PageHeader from '@/components/common/PageHeader.vue'
import Chips from '@/components/common/Chips.vue'
import AlertBar from '@/components/common/AlertBar.vue'
import FilterEmpty from '@/components/common/FilterEmpty.vue'
import Modal from '@/components/common/Modal.vue'
import Icon from '@/components/common/Icon.vue'
import CoverArt from '@/components/art/CoverArt.vue'
import SceneArt from '@/components/art/SceneArt.vue'

const router = useRouter()
const { data, loading, error, reload } = useAsync<any>('/v1/bff/student/explore')
const cat = ref('all')

const list = computed(function () {
  if (!data.value) return []
  return data.value.topics.filter(function (t: any) { return cat.value === 'all' || t.cat === cat.value })
})

// 专题详情（5.4）：用 Modal 展示接口返回的标题、分类、封面与简介；本周专题可直接查看全部专题文章
const detail = ref<any>(null)
function openBanner() {
  if (!data.value) return
  detail.value = { kind: 'banner', ...data.value.banner }
}
function openTopic(t: any) {
  detail.value = { kind: 'topic', ...(t || {}) }
}
function closeDetail() { detail.value = null }
function goCommunity() {
  detail.value = null
  router.push('/student/community')
}

defineOptions({ name: 'student-explore-ExploreView' })
</script>

<template>
  <div>
    <PageHeader title="探索发现" subtitle="拓宽知识视野，发现课本之外的奇妙世界" hero hero-theme="campus" />

    <div v-if="loading" class="grid grid-4">
      <div v-for="i in 4" :key="i" class="card"><div class="card-body"><div class="skeleton" style="height: 180px" /></div></div>
    </div>

    <AlertBar v-else-if="error" tone="bad" title="探索发现没能加载出来">
      {{ error }}
      <template #ops><button class="btn btn-sm" type="button" @click="reload">重新加载</button></template>
    </AlertBar>

    <template v-else-if="data">
      <Chips v-model="cat" :options="data.chips" />

      <div class="card card-dark" style="margin-top: 16px">
        <div class="card-body">
          <div class="row row-between row-wrap" style="gap: 24px">
            <div class="grow" style="min-width: 240px">
              <span class="tag" style="background: rgba(255, 255, 255, .14); color: #fff">本周专题</span>
              <h2 style="font-size: calc(24px * var(--font-scale, 1)); font-weight: 600; margin-top: 16px">{{ data.banner.title }}</h2>
              <p class="muted" style="margin-top: 8px">{{ data.banner.desc }}</p>
              <button
                class="btn"
                type="button"
                style="margin-top: 16px; background: var(--color-primary-50); border-color: var(--color-primary-50); color: var(--color-primary-800)"
                @click="openBanner"
              >
                立即探索<Icon name="arrow-r" :size="16" />
              </button>
            </div>
            <SceneArt scene="space" :size="180" />
          </div>
        </div>
      </div>

      <div v-if="list.length" class="grid grid-4" style="margin-top: 16px">
        <article v-for="t in list" :key="t.id" class="card" v-tilt style="overflow: hidden">
          <CoverArt :subject="t.cover" ratio="16x9" />
          <div class="card-body">
            <span class="tag tag-soft">{{ t.catLabel }}</span>
            <div style="font-size: calc(14px * var(--font-scale, 1)); font-weight: 600; margin-top: 8px">{{ t.title }}</div>
            <div class="row row-end" style="margin-top: 16px">
              <button class="btn btn-sm" type="button" :aria-label="'查看专题详情：' + t.title" @click="openTopic(t)">
                查看详情<Icon name="chev-r" :size="12" />
              </button>
            </div>
          </div>
        </article>
      </div>
      <div v-else class="card" style="margin-top: 16px"><FilterEmpty text="该分类下暂无专题" /></div>
    </template>

    <Modal :open="detail !== null" :title="detail && detail.kind === 'banner' ? '本周专题' : '专题详情'" size="md" @close="closeDetail">
      <template v-if="detail">
        <div style="border-radius: var(--radius-card); overflow: hidden">
          <CoverArt :subject="detail.cover || 'default'" ratio="16x9" />
        </div>
        <div class="row row-wrap" style="gap: 8px; margin-top: 16px">
          <span class="tag tag-soft">{{ detail.kind === 'banner' ? '本周专题' : detail.catLabel }}</span>
        </div>
        <h3 style="font-size: calc(20px * var(--font-scale, 1)); font-weight: 600; line-height: 1.45; margin-top: 8px">{{ detail.title }}</h3>
        <p class="hint" style="margin-top: 8px; line-height: 1.75">{{ detail.desc }}</p>
        <p v-if="detail.detail" style="margin-top: 8px; line-height: 1.75">{{ detail.detail }}</p>

        <template v-if="detail.kind === 'banner' && data">
          <div class="section-label" style="margin-top: 16px">本期专题文章</div>
          <div class="list" style="margin-top: 8px">
            <button v-for="t in data.topics" :key="t.id" class="list-item topic-link" type="button" @click="openTopic(t)">
              <span class="li-main">
                <span class="li-title" style="display: block; font-size: 14px">{{ t.title }}</span>
                <span class="li-sub" style="display: block">{{ t.catLabel }}</span>
              </span>
              <Icon name="chev-r" :size="14" />
            </button>
          </div>
        </template>

        <p class="hint" style="margin-top: 16px">阅读后可以在「同伴社区」分享你的学习笔记。</p>
      </template>
      <template #foot>
        <button class="btn" type="button" @click="closeDetail">关闭</button>
        <button v-if="detail && detail.kind === 'topic'" class="btn btn-primary" type="button" @click="goCommunity">去同伴社区分享</button>
      </template>
    </Modal>
  </div>
</template>

<style scoped>
.topic-link {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  padding: 12px 0;
  border: 0;
  border-bottom: 1px solid var(--color-line);
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.topic-link:last-child { border-bottom: 0; }
.topic-link:hover { background: var(--color-surface-2); }
.topic-link:focus-visible { outline: 2px solid var(--color-primary); outline-offset: -2px; }
</style>
