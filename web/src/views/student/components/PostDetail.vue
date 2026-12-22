<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import Modal from '@/components/common/Modal.vue'
import Icon from '@/components/common/Icon.vue'
import CoverArt from '@/components/art/CoverArt.vue'
import { useUi } from '@/stores/ui'
import { useSession } from '@/stores/session'
import { apiPost, newIdempotencyKey, ApiException } from '@/api/client'

// 帖子详情（参考贴吧）：主楼 + 楼层回复 + 楼中楼输入
const props = defineProps<{ post: any; reportReasons?: string[] }>()
const emit = defineEmits<{
  (e: 'close'): void
  (e: 'like', p: any): void
  (e: 'save', p: any): void
  (e: 'reported', payload: { postId: string; reason: string }): void
}>()

const ui = useUi()
const session = useSession()
const text = ref('')
const DEFAULT_REASONS = ['垃圾广告', '不实信息', '人身攻击', '色情低俗', '其他']
const reasons = computed<string[]>(function () {
  const list = props.reportReasons
  return list && list.length ? list : DEFAULT_REASONS
})

/* ---------- 举报：选择原因（必填）后持久化，并显示已举报状态 ---------- */
const reported = ref<boolean>(!!props.post.reported)
const reportedReason = ref<string>(props.post.reportReason || '')
const reportOpen = ref(false)
const reasonInput = ref('')
const detailInput = ref('')
const reportError = ref('')
const reporting = ref(false)
const reasonSelect = ref<HTMLSelectElement | null>(null)

watch(function () { return [props.post && props.post.id, props.post && props.post.reported, props.post && props.post.reportReason] }, function (v) {
  reported.value = !!v[1]
  reportedReason.value = String(v[2] || '')
  reportOpen.value = false
  reasonInput.value = ''
  detailInput.value = ''
  reportError.value = ''
})

function openReport() {
  if (reported.value) return
  reasonInput.value = ''
  detailInput.value = ''
  reportError.value = ''
  reportOpen.value = true
}
function cancelReport() {
  if (reporting.value) return
  reportOpen.value = false
  reportError.value = ''
}
async function submitReport() {
  if (reporting.value) return
  const reason = reasonInput.value
  if (!reason) {
    reportError.value = '请选择举报原因'
    if (reasonSelect.value) reasonSelect.value.focus()
    return
  }
  if (reasons.value.indexOf(reason) < 0) {
    reportError.value = '请选择有效的举报原因'
    return
  }
  const postId = props.post && props.post.id ? String(props.post.id) : ''
  if (!postId) {
    reportError.value = '这条帖子暂时无法举报，请刷新后重试'
    return
  }
  // 同步置 reporting，提交按钮立即禁用并显示「提交中…」
  reporting.value = true
  reportError.value = ''
  const key = newIdempotencyKey('student-report')
  try {
    const res = await apiPost<any>('/v1/bff/student/community/reports', {
      postId: postId,
      reason: reason,
      detail: detailInput.value.trim()
    }, key)
    const already = !!(res.data && res.data.already)
    const savedReason = (res.data && res.data.report && res.data.report.reason) || reason
    reported.value = true
    reportedReason.value = savedReason
    reportOpen.value = false
    emit('reported', { postId: postId, reason: savedReason })
    ui.toast(already ? '这条帖子你已经举报过了，我们会尽快处理' : '举报已提交，我们会在 24 小时内处理')
  } catch (e) {
    reportError.value = (e as ApiException).userMessage || '举报没能提交，请稍后重试。'
  } finally {
    reporting.value = false
  }
}

// 贴吧常见操作：分享 / 举报 / 回到顶部
function share() {
  const url = location.href
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(url).then(function () { ui.toast('链接已复制，可分享给同学') }).catch(function () { ui.toast('这是帖子链接：' + url) })
  } else {
    ui.toast('这是帖子链接：' + url)
  }
}
function toTop() {
  const el = document.querySelector('.dialog-body')
  if (el && el.scrollTo) el.scrollTo({ top: 0, behavior: 'smooth' })
}
const replies = ref<Array<any>>([
  { id: 1, name: '李同学', avatar: '李', floor: 2, time: '1 小时前', body: '这个表太清楚了，我一直在纠结 k 的符号怎么判断。', likes: 12, liked: false },
  { id: 2, name: '张同学', avatar: '张', floor: 3, time: '42 分钟前', body: '补充一点：b 决定与 y 轴交点，正数在上方。', likes: 7, liked: false },
  { id: 3, name: '王同学', avatar: '王', floor: 4, time: '18 分钟前', body: '收藏了，晚自习拿来复习。', likes: 3, liked: false }
])

const floorNext = computed(function () { return replies.value.length + 2 })

function likeReply(r: any) {
  r.liked = !r.liked
  r.likes += r.liked ? 1 : -1
}
function submit() {
  const v = text.value.trim()
  if (!v) return
  replies.value.push({
    id: Date.now(),
    name: session.user.name,
    avatar: session.user.avatar || session.user.name.slice(0, 1),
    floor: floorNext.value,
    time: '刚刚',
    body: v,
    likes: 0,
    liked: false,
    mine: true
  })
  text.value = ''
}

defineOptions({ name: 'student-community-PostDetail' })
</script>

<template>
  <Modal :open="true" title="帖子详情" size="lg" @close="emit('close')">
    <article class="pd-main">
      <header class="pd-head">
        <span class="avatar avatar-md">{{ post.avatar || '刘' }}</span>
        <div class="grow">
          <div class="row" style="gap: 8px">
            <b>{{ post.author || '刘同学' }}</b>
            <span class="tag">{{ post.catLabel || '学习笔记' }}</span>
          </div>
          <div class="hint">{{ post.time || '2 小时前' }}</div>
        </div>
      </header>

      <h3 class="pd-title">{{ post.title }}</h3>
      <p class="pd-body">{{ post.text }}</p>

      <div v-if="post.media && post.media.length" class="pd-media">
        <CoverArt v-for="(m, i) in post.media" :key="i" :subject="m" ratio="4x3" />
      </div>

      <div v-if="post.tags && post.tags.length" class="row row-wrap" style="gap: 8px; margin-top: 14px">
        <span v-for="t in post.tags" :key="t" class="tag tag-outline">{{ t }}</span>
      </div>

      <div class="pd-actions">
        <button class="pd-act" type="button" :class="{ 'is-on': post.liked }" :aria-pressed="!!post.liked" @click="emit('like', post)">
          <Icon name="arrow-up" :size="16" />赞同 <span class="num">{{ post.likes }}</span>
        </button>
        <span class="pd-act"><Icon name="message" :size="16" /><span class="num">{{ replies.length }}</span> 条回复</span>
        <button class="pd-act" type="button" :class="{ 'is-on': post.saved }" :aria-pressed="!!post.saved" @click="emit('save', post)">
          <Icon name="award" :size="16" />{{ post.saved ? '已收藏' : '收藏' }}
        </button>
        <button class="pd-act" type="button" @click="share">
          <Icon name="arrow-r" :size="16" />分享
        </button>
        <button class="pd-act" type="button" @click="toTop">
          <Icon name="arrow-up" :size="16" />返回顶部
        </button>
        <button
          class="pd-act"
          :class="reported ? 'pd-act-reported' : 'pd-act-quiet'"
          type="button"
          :aria-expanded="reportOpen"
          :disabled="reported"
          @click="reportOpen ? cancelReport() : openReport()"
        >
          <Icon name="shield" :size="16" />{{ reported ? '已举报' : (reportOpen ? '收起举报' : '举报') }}
        </button>
      </div>

      <p v-if="reported" class="pd-reported hint" role="status">
        已举报<template v-if="reportedReason">：{{ reportedReason }}</template>。我们会在 24 小时内处理，感谢你的反馈。
      </p>

      <div v-if="reportOpen && !reported" class="pd-report" role="group" aria-label="举报表单">
        <div class="field">
          <label for="pd-report-reason">举报原因（必选）</label>
          <div>
            <select
              id="pd-report-reason"
              ref="reasonSelect"
              v-model="reasonInput"
              class="select"
              :class="{ 'is-error': reportError }"
              :disabled="reporting"
              :aria-invalid="reportError ? 'true' : undefined"
              :aria-describedby="reportError ? 'pd-report-err' : undefined"
            >
              <option value="">请选择举报原因</option>
              <option v-for="r in reasons" :key="r" :value="r">{{ r }}</option>
            </select>
            <p v-if="reportError" id="pd-report-err" class="field-error" role="alert">{{ reportError }}</p>
          </div>
        </div>
        <div class="field">
          <label for="pd-report-detail">补充说明（选填）</label>
          <textarea
            id="pd-report-detail"
            v-model="detailInput"
            class="input"
            maxlength="200"
            placeholder="可以补充具体问题，方便我们更快处理"
            :disabled="reporting"
          />
        </div>
        <div class="row row-end" style="gap: 8px">
          <button class="btn btn-sm" type="button" :disabled="reporting" @click="cancelReport">取消</button>
          <button class="btn btn-primary btn-sm" type="button" :disabled="reporting" :aria-busy="reporting" @click="submitReport">
            {{ reporting ? '提交中…' : '提交举报' }}
          </button>
        </div>
        <p class="hint">举报记录保存在本机，可在本页查看受理状态。</p>
      </div>
    </article>

    <section class="pd-replies">
      <div class="section-label" style="margin-bottom: 8px">全部回复</div>
      <div v-for="r in replies" :key="r.id" class="pd-reply">
        <span class="avatar avatar-sm">{{ r.avatar }}</span>
        <div class="grow">
          <div class="row" style="gap: 8px">
            <b>{{ r.name }}</b>
            <span class="hint num">{{ r.floor }} 楼</span>
            <span class="hint">{{ r.time }}</span>
            <span v-if="r.mine" class="tag tag-solid">我</span>
          </div>
          <p class="pd-reply-body">{{ r.body }}</p>
        </div>
        <button class="pd-like" type="button" :class="{ 'is-on': r.liked }" :aria-label="(r.liked ? '取消点赞' : '点赞') + ' ' + r.name + ' 的回复'" :aria-pressed="!!r.liked" @click="likeReply(r)">
          <Icon name="arrow-up" :size="14" /><span class="num">{{ r.likes }}</span>
        </button>
      </div>
    </section>

    <template #foot>
      <div class="pd-compose">
        <input v-model="text" class="input" type="text" aria-label="回复内容" placeholder="写下你的回复…" @keyup.enter="submit" />
        <button class="btn btn-primary" type="button" :disabled="!text.trim()" @click="submit">回复</button>
      </div>
    </template>
  </Modal>
</template>

<style scoped>
.pd-head { display: flex; align-items: center; gap: 10px; }
.pd-title { margin: 14px 0 0; font-size: 20px; font-weight: 600; line-height: 1.45; }
.pd-body { margin: 10px 0 0; font-size: 14px; line-height: 1.75; color: var(--color-ink-2); white-space: pre-wrap; }
.pd-media { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; margin-top: 14px; }
.pd-actions {
  display: flex; gap: 8px; flex-wrap: wrap;
  margin-top: 16px; padding-top: 14px;
  border-top: 1px solid var(--color-line);
}
.pd-act {
  display: inline-flex; align-items: center; gap: 6px;
  height: 36px; padding: 0 14px; border-radius: 999px;
  border: 1px solid var(--color-line-2); background: var(--color-surface);
  font-size: 14px; color: var(--color-ink-2); cursor: pointer;
}
.pd-act.is-on { color: var(--color-primary); border-color: color-mix(in srgb, var(--color-primary) 40%, transparent); }
.pd-act-reported { color: var(--color-muted); background: var(--color-surface-2); cursor: default; }
.pd-act:disabled { opacity: .75; }
.pd-reported { margin-top: 8px; }
.pd-report {
  margin-top: 12px; padding: 12px;
  border: 1px solid var(--color-line); border-radius: var(--radius-card);
  background: var(--color-surface-2);
}
.pd-replies { margin-top: 18px; }
.pd-reply { display: flex; gap: 10px; padding: 12px 0; border-bottom: 1px solid var(--color-line); }
.pd-reply:last-child { border-bottom: 0; }
.pd-reply-body { margin: 6px 0 0; font-size: 14px; line-height: 1.7; }
.pd-like {
  display: inline-flex; align-items: center; gap: 4px; height: 32px; padding: 0 10px;
  border-radius: 999px; border: 1px solid var(--color-line-2); background: none;
  font-size: 12px; color: var(--color-muted); cursor: pointer; flex-shrink: 0;
}
.pd-like.is-on { color: var(--color-primary); border-color: color-mix(in srgb, var(--color-primary) 40%, transparent); }
.pd-act-quiet { color: var(--color-muted); border-color: transparent; background: transparent; }
.pd-act-quiet:hover { color: var(--color-danger); border-color: color-mix(in srgb, var(--color-danger) 30%, transparent); }
.pd-compose { display: flex; gap: 8px; width: 100%; }
.pd-compose .input { flex: 1; }
@media (max-width: 768px) {
  .pd-act { min-height: 44px; height: auto; }
  .pd-like { min-height: 40px; }
}
</style>
