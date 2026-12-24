<script setup lang="ts">
import { computed, nextTick, reactive, ref, watch } from 'vue'
import { useAsync } from '@/composables/useAsync'
import { useUi } from '@/stores/ui'
import { apiPost, newIdempotencyKey } from '@/api/client'
import PageHeader from '@/components/common/PageHeader.vue'
import StatCard from '@/components/common/StatCard.vue'
import Chips from '@/components/common/Chips.vue'
import Modal from '@/components/common/Modal.vue'
import AlertBar from '@/components/common/AlertBar.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import FilterEmpty from '@/components/common/FilterEmpty.vue'
import Icon from '@/components/common/Icon.vue'
import CoverArt from '@/components/art/CoverArt.vue'

const ui = useUi()
const { data, loading, error, reload } = useAsync<any>('/v1/bff/admin/review')

const rows = ref<any[]>([])
const last = ref<any>(null)
watch(data, function (v) {
  if (!v) return
  last.value = v
  rows.value = (v.list || []).map(function (r: any) { return Object.assign({}, r) })
})
const view = computed(function () { return data.value || last.value })
const showSkeleton = computed(function () { return loading.value && !view.value })

function errorText(e: any, fallback: string): string {
  if (e && typeof e.userMessage === 'string' && e.userMessage) return e.userMessage
  if (e && typeof e.message === 'string' && e.message && e.message.indexOf('MPE-') !== 0) return e.message
  return fallback
}

// 规格书定义的两个状态：默认 / 队列清空（同一屏共用骨架，只换数据分支）
const isQueueEmpty = computed(function () { return ui.state === 'empty' })

const chip = ref('all')
const chipOptions = computed(function () {
  const base = (view.value && view.value.chips) || []
  return base.map(function (c: any) {
    return {
      key: c.key,
      label: c.label,
      count: c.key === 'all' ? rows.value.length : rows.value.filter(function (r) { return r.categories.indexOf(c.key) >= 0 }).length
    }
  })
})

const filtered = computed(function () {
  if (chip.value === 'all') return rows.value
  return rows.value.filter(function (r) { return r.categories.indexOf(chip.value) >= 0 })
})

// 每行独立 submitting 状态（同步置位 + disabled），每次用户操作生成新的 Idempotency-Key
const rowBusy = reactive<Record<string, boolean>>({})

function removeRow(id: string) {
  rows.value = rows.value.filter(function (r) { return r.id !== id })
  delete rowBusy[id]
}

async function approve(item: any) {
  if (rowBusy[item.id]) return
  rowBusy[item.id] = true
  try {
    await apiPost<any>('/v1/bff/admin/review/decision', { id: item.id, decision: 'approve' }, newIdempotencyKey())
    removeRow(item.id)
    ui.toast('已通过并发布')
  } catch (e: any) {
    rowBusy[item.id] = false
    ui.toast(errorText(e, '这次操作没能完成，请稍后再试一次。'), 'bad')
  }
}

// 驳回：二次确认（文案含对象名）→ 填写理由（必填）→ 提交
const rejectOpen = ref(false)
const rejectTarget = ref<any>(null)
const rejectReason = ref('')
const rejectError = ref('')
const rejectSubmitting = ref(false)

async function askReject(item: any) {
  if (rowBusy[item.id]) return
  rowBusy[item.id] = true
  try {
    const ok = await ui.confirm(
      '确定驳回「' + item.typeLabel + ' · ' + item.author + '」的这条内容？驳回后作者将收到理由并可修改后重新提交。',
      '驳回内容'
    )
    if (!ok) return
    rejectTarget.value = item
    rejectReason.value = ''
    rejectError.value = ''
    rejectOpen.value = true
  } finally {
    rowBusy[item.id] = false
  }
}

function closeReject() {
  if (rejectSubmitting.value) return
  rejectOpen.value = false
}

async function submitReject() {
  const item = rejectTarget.value
  if (!item || rejectSubmitting.value) return
  if (!rejectReason.value.trim()) {
    rejectError.value = '请填写驳回理由'
    return
  }
  rejectSubmitting.value = true
  try {
    await apiPost<any>(
      '/v1/bff/admin/review/decision',
      {
        id: item.id,
        decision: 'reject',
        reason: rejectReason.value.trim()
      },
      newIdempotencyKey()
    )
    removeRow(item.id)
    rejectOpen.value = false
    ui.toast('已驳回，理由已通知作者')
  } catch (e: any) {
    ui.toast(errorText(e, '这次操作没能完成，请稍后再试一次。'), 'bad')
  } finally {
    rejectSubmitting.value = false
  }
}

// 审核详情：只读弹窗，展示该条内容已有的正文、风险标注与媒体位；关闭后焦点回到触发按钮
const detail = ref<any>(null)
const detailClose = ref<HTMLButtonElement | null>(null)
let detailTrigger: HTMLElement | null = null
function openDetail(item: any, ev?: Event) {
  const target = ev && ev.currentTarget instanceof HTMLElement ? ev.currentTarget : document.activeElement
  detailTrigger = target instanceof HTMLElement ? target : null
  detail.value = item
  nextTick(function () { if (detailClose.value) detailClose.value.focus() })
}
function closeDetail() {
  const back = detailTrigger
  detailTrigger = null
  detail.value = null
  nextTick(function () { if (back && back.isConnected) back.focus() })
}
function categoryText(item: any): string {
  const chips = (view.value && view.value.chips) || []
  const names = chips
    .filter(function (c: any) { return item.categories.indexOf(c.key) >= 0 })
    .map(function (c: any) { return c.label })
  return names.length ? names.join('、') : '—'
}

defineOptions({ name: 'admin-review-ReviewView' })
</script>

<template>
  <div>
    <PageHeader title="内容审核" subtitle="AI 智能初筛 + 人工复核，守护校园绿色清朗学习环境">
      <template #icon>
        <Icon name="sparkles" :size="24" class="text-primary" />
      </template>
      <template #actions>
      </template>
    </PageHeader>

    <!-- 加载：骨架屏与真实内容尺寸一致 -->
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
      <section class="card" style="margin-top: 16px">
        <div class="card-body card-body-tight"><div class="skeleton" style="height: 32px" /></div>
      </section>
      <section class="grid grid-2" style="margin-top: 16px">
        <div v-for="i in 4" :key="i" class="card">
          <div class="card-body"><div class="skeleton" style="height: 168px" /></div>
        </div>
      </section>
    </template>

    <!-- 错误：发生了什么 + 可以怎么做 -->
    <AlertBar v-else-if="error" tone="bad" title="审核队列没能加载出来">
      {{ error }}
      <template #ops>
        <button class="btn btn-sm" type="button" @click="reload">重新加载</button>
      </template>
    </AlertBar>

    <template v-else-if="view">
      <section class="stats">
        <StatCard v-for="s in view.stats" :key="s.label" :item="s" />
      </section>

      <!-- 筛选 -->
      <section class="card" style="margin-top: 16px">
        <div class="card-body card-body-tight">
          <Chips v-model="chip" :options="chipOptions" />
        </div>
      </section>

      <!-- 空态：队列已清空（规格书状态） -->
      <section v-if="isQueueEmpty" class="card" style="margin-top: 16px">
        <div class="card-body">
          <EmptyState scene="celebrate" title="队列已清空" desc="所有内容均已复核完毕，干得漂亮！">
            <template #action>
              <button class="btn btn-sm" type="button" @click="ui.setState('default')">回到默认状态</button>
            </template>
          </EmptyState>
        </div>
      </section>

      <!-- 默认态：审核卡列表 -->
      <template v-else>
        <AlertBar tone="info" style="margin-top: 16px">{{ view.notice }}</AlertBar>

        <section v-if="!rows.length" class="card" style="margin-top: 16px">
          <div class="card-body">
            <EmptyState scene="celebrate" title="队列已清空" desc="本轮待审内容已全部处理完成。">
              <template #action>
                <button class="btn btn-sm" type="button" @click="reload">重新加载队列</button>
              </template>
            </EmptyState>
          </div>
        </section>

        <section v-else-if="!filtered.length" class="card" style="margin-top: 16px">
          <div class="card-body">
            <FilterEmpty text="该分类下暂无内容，可以切回「全部待审」查看其他条目。" />
          </div>
        </section>

        <section v-else class="grid grid-2" style="margin-top: 16px">
          <article v-for="item in filtered" :key="item.id" class="card">
            <div class="card-body">
              <div class="row row-between row-wrap" style="gap: 8px">
                <span class="tag tag-info">{{ item.typeLabel }}</span>
                <span class="hint review-meta">
                  作者：{{ item.author }} · 提交时间：<span class="num">{{ item.time }}</span>
                </span>
              </div>
              <div class="row row-wrap" style="gap: 8px; margin-top: 8px">
                <span class="tag" :class="'tag-' + item.risk.tone">{{ item.risk.text }}</span>
                <span v-for="t in item.tags" :key="t" class="tag tag-bad">{{ t }}</span>
              </div>
              <p style="margin-top: 16px; line-height: 1.7">{{ item.content }}</p>
              <div
                v-if="item.media.length"
                class="media-grid"
                :class="{ 'is-two': item.media.length === 2 }"
              >
                <CoverArt
                  v-for="(m, i) in item.media"
                  :key="i"
                  :subject="m.subject"
                  ratio="4x3"
                  :label="m.label"
                />
              </div>
              <div class="row row-between row-wrap" style="gap: 8px; margin-top: 16px">
                <div class="row" style="gap: 8px">
                  <button
                    class="btn btn-primary btn-sm"
                    type="button"
                    :disabled="!!rowBusy[item.id]"
                    @click="approve(item)"
                  >{{ rowBusy[item.id] ? '处理中…' : '通过' }}</button>
                  <button
                    class="btn btn-danger btn-sm"
                    type="button"
                    :disabled="!!rowBusy[item.id]"
                    @click="askReject(item)"
                  >驳回</button>
                </div>
                <button class="btn btn-ghost btn-sm" type="button" @click="openDetail(item, $event)">查看详情</button>
              </div>
            </div>
          </article>
        </section>
      </template>
    </template>

    <!-- 审核详情：只读弹窗，展示当前审核条目的已有字段 -->
    <Modal :open="!!detail" title="审核详情" size="lg" @close="closeDetail">
      <template v-if="detail">
        <div class="row row-wrap" style="gap: 8px; align-items: center">
          <span class="tag tag-info">{{ detail.typeLabel }}</span>
          <span class="tag" :class="'tag-' + detail.risk.tone">{{ detail.risk.text }}</span>
          <span v-for="t in detail.tags" :key="t" class="tag tag-bad">{{ t }}</span>
        </div>
        <div class="section-label" style="margin-top: 16px">正文内容</div>
        <p class="detail-content">{{ detail.content }}</p>
        <div
          v-if="detail.media.length"
          class="media-grid"
          :class="{ 'is-two': detail.media.length === 2 }"
        >
          <CoverArt
            v-for="(m, i) in detail.media"
            :key="i"
            :subject="m.subject"
            ratio="4x3"
            :label="m.label"
          />
        </div>
        <dl class="grid grid-2 detail-list">
          <div>
            <dt class="hint">作者</dt>
            <dd>{{ detail.author }}</dd>
          </div>
          <div>
            <dt class="hint">提交时间</dt>
            <dd class="num">{{ detail.time }}</dd>
          </div>
          <div>
            <dt class="hint">内容分类</dt>
            <dd>{{ categoryText(detail) }}</dd>
          </div>
          <div>
            <dt class="hint">媒体附件</dt>
            <dd class="num">{{ detail.media.length }} 项</dd>
          </div>
        </dl>
        <p class="hint" style="margin-top: 16px">
          AI 初筛结果仅作参考，最终结论以人工复核为准；通过或驳回请在审核卡片上操作。
        </p>
      </template>
      <template #foot>
        <button ref="detailClose" class="btn" type="button" @click="closeDetail">关闭</button>
      </template>
    </Modal>

    <!-- 驳回理由 -->
    <Modal :open="rejectOpen" title="驳回理由" size="sm" @close="closeReject">
      <p class="hint">
        驳回理由会随审核记录保存在本机{{ rejectTarget ? '（作者：' + rejectTarget.author + '）' : '' }}，请写清需要修改的地方。
      </p>
      <div class="field field-no-label" style="margin-top: 16px">
        <div class="field-stack">
          <label class="hint" for="rv-reason">驳回理由</label>
          <textarea
            id="rv-reason"
            v-model="rejectReason"
            class="input"
            :class="{ 'is-error': rejectError }"
            :aria-invalid="!!rejectError"
            :aria-describedby="rejectError ? 'rv-reason-error' : undefined"
            placeholder="如：含有疑似广告信息，请删除后重新提交"
            @input="rejectError = ''"
          />
          <p v-if="rejectError" id="rv-reason-error" class="field-error" role="alert">{{ rejectError }}</p>
        </div>
      </div>
      <template #foot>
        <button class="btn" type="button" :disabled="rejectSubmitting" @click="closeReject">取消</button>
        <button class="btn btn-danger-solid" type="button" :disabled="rejectSubmitting" @click="submitReject">
          {{ rejectSubmitting ? '正在提交…' : '确认驳回' }}
        </button>
      </template>
    </Modal>
  </div>
</template>

<style scoped>
.media-grid {
  display: grid; grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px; margin-top: 16px;
}
.media-grid.is-two { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.detail-content { margin: 8px 0 0; font-size: 14px; line-height: 1.8; color: var(--color-ink); white-space: pre-wrap; overflow-wrap: anywhere; }
.detail-list { margin: 16px 0 0; gap: 16px 24px; }
.detail-list > div { min-width: 0; }
.detail-list dt { margin: 0; }
.detail-list dd { margin: 8px 0 0; font-size: 14px; line-height: 1.6; color: var(--color-ink); overflow-wrap: anywhere; }
.review-meta { overflow-wrap: anywhere; }
@media (max-width: 768px) {
  .media-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
</style>
