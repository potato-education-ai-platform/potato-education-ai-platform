<script setup lang="ts">
import { computed, ref } from 'vue'
import { useAsync } from '@/composables/useAsync'
import PageHeader from '@/components/common/PageHeader.vue'
import Chips from '@/components/common/Chips.vue'
import AlertBar from '@/components/common/AlertBar.vue'
import FilterEmpty from '@/components/common/FilterEmpty.vue'
import { useSession } from '@/stores/session'
import { useUi } from '@/stores/ui'
import { downloadPortfolio } from '@/utils/exportDocs'
import Icon from '@/components/common/Icon.vue'
import Modal from '@/components/common/Modal.vue'
import CoverArt from '@/components/art/CoverArt.vue'

const session = useSession()
const ui = useUi()
const { data, loading, error, reload } = useAsync<any>('/v1/bff/student/portfolio')
const cat = ref('all')

const records = computed(function () {
  if (!data.value) return []
  return data.value.records.filter(function (r: any) { return cat.value === 'all' || r.cat === cat.value })
})

// 记录详情：不新增数据字段，仅用既有 Modal 展示接口已返回的封面 / 分类 / 标题 / 时间摘要
const detail = ref<any>(null)
function openRecord(r: any) { detail.value = r }
function closeRecord() { detail.value = null }

function downloadArchive() {
  if (!data.value || !data.value.records || !data.value.records.length) {
    ui.toast('暂无成长档案记录，无法下载电子档案')
    return
  }
  const d = data.value
  const owner = session.user.name || '同学'
  const ok = downloadPortfolio({
    owner: owner,
    term: d.term,
    metrics: (d.metrics || []).map(function (m: any) { return { label: m.label, value: m.value } }),
    records: (d.records || []).map(function (r: any) { return { catLabel: r.catLabel, title: r.title, time: r.time } })
  })
  if (ok) ui.toast('已生成并下载「' + owner + ' · 成长档案」')
  else ui.toast('下载没有完成，请稍后再试。', 'bad')
}

defineOptions({ name: 'student-portfolio-PortfolioView' })
</script>

<template>
  <div>
    <PageHeader title="成长档案" subtitle="珍藏每一份荣誉证书、优秀作品与成长瞬间" hero hero-theme="campus">
      <template #actions>
        <button class="btn" type="button" :disabled="!data || !data.records || !data.records.length" @click="downloadArchive">
          <Icon name="download" :size="16" />下载电子档案
        </button>
      </template>
    </PageHeader>

    <div v-if="loading" class="card"><div class="card-body"><div class="skeleton" style="height: 320px" /></div></div>

    <AlertBar v-else-if="error" tone="bad" title="成长档案没能加载出来">
      {{ error }}
      <template #ops><button class="btn btn-sm" type="button" @click="reload">重新加载</button></template>
    </AlertBar>

    <template v-else-if="data">
      <Chips v-model="cat" :options="data.chips" />
      <AlertBar v-if="!records.length || !data.metrics.length" tone="info" title="暂无真实成长档案数据" style="margin-top: 12px">
        当前没有真实的综合素质评价、荣誉或作品记录，未生成正式电子档案。
      </AlertBar>

      <div class="card" style="margin-top: 16px">
        <div class="card-head">
          <Icon name="award" :size="18" style="color: var(--color-accent)" />
          <h3>学期综合素质评价</h3>
          <span class="tag" style="margin-left: auto">{{ data.term || '本学期' }}</span>
        </div>
        <div class="card-body">
          <div class="metrics" style="grid-template-columns: repeat(5, minmax(0, 1fr))">
            <div v-for="m in data.metrics" :key="m.label" class="metric">
              <span class="metric-ico"><Icon :name="m.icon" :size="18" /></span>
              <div class="metric-value" style="font-size: calc(14px * var(--font-scale, 1))">{{ m.value }}</div>
              <div class="metric-label">{{ m.label }}</div>
            </div>
          </div>
        </div>
      </div>

      <div v-if="records.length" class="grid grid-4" style="margin-top: 16px">
        <article
          v-for="r in records"
          :key="r.id"
          class="card card-clickable"
          v-tilt
          role="button"
          tabindex="0"
          :aria-label="'查看记录详情：' + r.catLabel + ' ' + r.title + ' ' + r.time"
          style="cursor: pointer; overflow: hidden"
          @click="openRecord(r)"
          @keydown.enter.prevent="openRecord(r)"
          @keydown.space.prevent="openRecord(r)"
        >
          <CoverArt :subject="r.cover" ratio="4x3" />
          <div class="card-body">
            <span class="tag tag-soft">{{ r.catLabel }}</span>
            <div style="font-size: calc(14px * var(--font-scale, 1)); font-weight: 600; margin-top: 8px">{{ r.title }}</div>
            <div class="hint num" style="margin-top: 4px">{{ r.time }}</div>
          </div>
        </article>
      </div>
      <div v-else class="card" style="margin-top: 16px"><FilterEmpty text="该分类下暂无记录" /></div>
    </template>

    <Modal :open="detail !== null" title="记录详情" size="md" @close="closeRecord">
      <template v-if="detail">
        <div style="border-radius: var(--radius-card); overflow: hidden">
          <CoverArt :subject="detail.cover" ratio="16x9" />
        </div>
        <div class="row row-wrap" style="gap: 8px; margin-top: 16px">
          <span class="tag tag-soft">{{ detail.catLabel }}</span>
          <span class="tag num">{{ detail.time }}</span>
        </div>
        <h3 style="font-size: calc(20px * var(--font-scale, 1)); font-weight: 600; line-height: 1.45; margin-top: 8px">{{ detail.title }}</h3>
      </template>
      <template #foot>
        <button class="btn" type="button" @click="closeRecord">关闭</button>
      </template>
    </Modal>
  </div>
</template>
