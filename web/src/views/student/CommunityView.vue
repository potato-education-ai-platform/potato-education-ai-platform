<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { useAsync } from '@/composables/useAsync'
import { useUi } from '@/stores/ui'
import { apiPost, newIdempotencyKey, ApiException } from '@/api/client'
import PageHeader from '@/components/common/PageHeader.vue'
import Chips from '@/components/common/Chips.vue'
import Modal from '@/components/common/Modal.vue'
import AlertBar from '@/components/common/AlertBar.vue'
import FilterEmpty from '@/components/common/FilterEmpty.vue'
import Icon from '@/components/common/Icon.vue'
import CoverArt from '@/components/art/CoverArt.vue'
import PostDetail from './components/PostDetail.vue'
import MascotArt from '@/components/art/MascotArt.vue'
import CatMascot from '@/components/art/CatMascot.vue'
import PotatoAvatar, { type PotatoVariant } from '@/components/art/PotatoAvatar.vue'

const ui = useUi()
const { data, loading, error, reload } = useAsync<any>('/v1/bff/student/community')

const cat = ref('all')
const open = ref(false)
const postCat = ref('note')
const postTitle = ref('')
const postText = ref('')
const postTags = ref('')
const formErrors = ref<Record<string, string>>({})
const formError = ref('')
const submitting = ref(false)

const posts = computed<any[]>(function () {
  if (!data.value) return []
  return data.value.posts.filter(function (p: any) { return cat.value === 'all' || p.cat === cat.value })
})

/* ---------- 点赞：真实写入当前学校已发布内容的治理点赞表 ---------- */
async function toggleLike(p: any) {
  if (!p || !p.id || pendingLike.value[p.id]) return
  const on = !p.liked
  pendingLike.value = { ...pendingLike.value, [p.id]: true }
  try {
    const res = await apiPost<any>('/v1/bff/student/community/like', { postId: p.id, on: on }, newIdempotencyKey('student-like'))
    p.liked = !!(res.data && res.data.liked)
    p.likes = Number((res.data && res.data.likes) !== undefined ? res.data.likes : p.likes)
  } catch (e) {
    ui.toast((e as ApiException).userMessage || '点赞没能完成，请稍后重试。', 'bad')
  } finally {
    pendingLike.value = { ...pendingLike.value, [p.id]: false }
  }
}

const detailSource = ref<any>(null)
// PostDetail 读取 post.text，社区数据字段为 body：在此做只读适配，不改原对象
const detail = computed<any>(function () {
  const p = detailSource.value
  return p ? { ...p, text: p.text || p.body || '' } : null
})
let detailTrigger: HTMLElement | null = null
function openDetail(p: any, e: MouseEvent) {
  const t = e.target as HTMLElement
  if (t && t.closest('button, a, input, select, textarea')) return
  detailTrigger = (e.currentTarget as HTMLElement) || null
  detailSource.value = p
}
function openComment(p: any, e: MouseEvent) {
  detailTrigger = e.currentTarget as HTMLElement
  detailSource.value = p
}
function closeDetail() {
  detailSource.value = null
  nextTick(function () { detailTrigger?.focus() })
}
function onReported(payload: { postId: string; reason: string }) {
  const src = detailSource.value
  if (src && payload && src.id === payload.postId) {
    src.reported = true
    src.reportReason = payload.reason
  }
}

/* ---------- 收藏 / 加入小组：写接口持久化到 mockDb，刷新后保留 ---------- */
const pendingSave = ref<Record<string, boolean>>({})
const pendingJoin = ref<Record<string, boolean>>({})
const pendingLike = ref<Record<string, boolean>>({})
async function toggleSave(p: any) {
  if (!p || !p.id || pendingSave.value[p.id]) return
  pendingSave.value = { ...pendingSave.value, [p.id]: true }
  try {
    const res = await apiPost<any>('/v1/bff/student/community/save', { postId: p.id }, newIdempotencyKey('student-save'))
    const saved = res.data && typeof res.data.saved === 'boolean' ? res.data.saved : !p.saved
    p.saved = saved
    ui.toast(saved ? '已收藏' : '已取消收藏')
  } catch (e) {
    ui.toast((e as ApiException).userMessage || '收藏操作没能完成，请稍后重试。', 'bad')
  } finally {
    pendingSave.value = { ...pendingSave.value, [p.id]: false }
  }
}

// 小组头像轮换使用不同形象，避免整列重复同一张
const GROUP_AVATARS: PotatoVariant[] = ['scholar', 'glasses', 'headset', 'artist', 'sport', 'cheer']
function groupVariant(i: number): PotatoVariant { return GROUP_AVATARS[i % GROUP_AVATARS.length] }

async function join(g: any) {
  if (!g || !g.id || pendingJoin.value[g.id]) return
  pendingJoin.value = { ...pendingJoin.value, [g.id]: true }
  try {
    const res = await apiPost<any>('/v1/bff/student/community/groups/join', { groupId: g.id }, newIdempotencyKey('student-group-join'))
    const joined = res.data && typeof res.data.joined === 'boolean' ? res.data.joined : !g.joined
    g.joined = joined
    ui.toast(joined ? '已加入「' + g.name + '」' : '已退出「' + g.name + '」')
  } catch (e) {
    ui.toast((e as ApiException).userMessage || '小组操作没能完成，请稍后重试。', 'bad')
  } finally {
    pendingJoin.value = { ...pendingJoin.value, [g.id]: false }
  }
}

/* ---------- 发布动态：标题 / 分类 / 内容 / 话题校验后持久化 ---------- */
function openForm() {
  formErrors.value = {}
  formError.value = ''
  open.value = true
}
function closeForm() {
  if (submitting.value) return
  open.value = false
}
function validatePost(): boolean {
  const e: Record<string, string> = {}
  const t = postTitle.value.trim()
  const b = postText.value.trim()
  if (!t) e.title = '请填写动态标题'
  else if (t.length > 60) e.title = '标题最多 60 个字'
  if (!b) e.body = '请填写动态内容'
  else if (b.length > 1000) e.body = '动态内容最多 1000 个字'
  const tags = parseTags(postTags.value)
  if (tags.length > 5) e.tags = '话题最多 5 个'
  formErrors.value = e
  return Object.keys(e).length === 0
}
function parseTags(raw: string): string[] {
  return String(raw || '')
    .split(/[,，、\s]+/)
    .map(function (t) { return t.trim().replace(/^#+/, '') })
    .filter(Boolean)
}
async function submit() {
  if (submitting.value) return
  if (!validatePost()) return
  // 同步置 submitting，按钮立刻禁用并显示「提交中…」，防止连点重复发布
  submitting.value = true
  formError.value = ''
  const tags = parseTags(postTags.value).slice(0, 5).map(function (t) { return t.slice(0, 20) })
  const payload = { title: postTitle.value.trim(), body: postText.value.trim(), cat: postCat.value, tags: tags }
  const key = newIdempotencyKey('student-community-post')
  try {
    const res = await apiPost<any>('/v1/bff/student/community/posts', payload, key)
    const post = res.data && res.data.post ? res.data.post : null
    if (post && data.value) {
      data.value = {
        ...data.value,
        posts: [{ ...post, saved: false, reported: false, reportReason: '' }, ...(data.value.posts || [])]
      }
      if (cat.value !== 'all' && cat.value !== post.cat) cat.value = 'all'
    }
    open.value = false
    postTitle.value = ''
    postText.value = ''
    postTags.value = ''
    ui.toast('动态已提交')
  } catch (e) {
    formError.value = (e as ApiException).userMessage || '动态没能发布，请稍后重试。'
  } finally {
    submitting.value = false
  }
}

defineOptions({ name: 'student-community-CommunityView' })
</script>

<template>
  <div>
    <PageHeader title="同伴社区" subtitle="和同学们一起交流笔记、组队打卡、共同进步" hero hero-theme="campus" />

    <div v-if="loading" class="card"><div class="card-body"><div class="skeleton" style="height: 360px" /></div></div>

    <AlertBar v-else-if="error" tone="bad" title="社区没能加载出来">
      {{ error }}
      <template #ops><button class="btn btn-sm" type="button" @click="reload">重新加载</button></template>
    </AlertBar>

    <section v-else-if="data" class="layout-main-side">
      <div>
        <div class="row row-between row-wrap" style="gap: 12px">
          <Chips v-model="cat" :options="data.chips" />
          <button class="btn btn-primary btn-sm" type="button" @click="openForm">
            <Icon name="plus" :size="14" />发布动态
          </button>
        </div>

        <div v-if="posts.length" class="stack" style="margin-top: 16px">
          <article v-for="p in posts" :key="p.id" class="card" tabindex="-1" style="cursor: pointer" @click="openDetail(p, $event)">
            <div class="card-body">
              <div class="row" style="gap: 8px">
                <span class="avatar avatar-sm">{{ p.avatar }}</span>
                <b style="font-size: calc(14px * var(--font-scale, 1))">{{ p.author }}</b>
                <span class="hint">{{ p.time }}</span>
                <span class="tag tag-soft" style="margin-left: auto">{{ p.catLabel }}</span>
              </div>
              <div style="font-size: calc(14px * var(--font-scale, 1)); font-weight: 600; margin-top: 12px">{{ p.title }}</div>
              <p class="hint" style="margin-top: 8px; white-space: pre-wrap">{{ p.body }}</p>
              <div v-if="p.media && p.media.length" class="grid" style="grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; margin-top: 12px">
                <CoverArt v-for="(m, i) in p.media" :key="i" :subject="m" ratio="4x3" />
              </div>
              <div v-if="p.tags && p.tags.length" class="row row-wrap" style="gap: 8px; margin-top: 12px">
                <span v-for="t in p.tags" :key="t" class="tag tag-outline"># {{ t }}</span>
              </div>
              <div class="row" style="gap: 16px; margin-top: 16px; padding-top: 12px; border-top: 1px solid var(--color-line)">
                <button class="btn-ico" type="button" :disabled="!!pendingLike[p.id]" :aria-busy="!!pendingLike[p.id]" :aria-label="p.liked ? '取消点赞' : '点赞'" :aria-pressed="!!p.liked" :style="p.liked ? 'color: var(--color-accent-600)' : ''" @click="toggleLike(p)">
                  <Icon name="thumb" :size="16" />
                </button>
                <span class="hint num">{{ p.likes }}</span>
                <button class="btn-ico" type="button" aria-label="查看评论" @click.stop="openComment(p, $event)">
                  <Icon name="message" :size="16" />
                </button>
                <span class="hint num">{{ p.comments }}</span>
                <button
                  class="btn-ico"
                  type="button"
                  :aria-label="p.saved ? '取消收藏' : '收藏'"
                  :aria-pressed="!!p.saved"
                  :disabled="!!pendingSave[p.id]"
                  :aria-busy="!!pendingSave[p.id]"
                  :style="p.saved ? 'color: var(--color-primary)' : ''"
                  @click="toggleSave(p)"
                >
                  <Icon name="bookmark" :size="16" />
                </button>
                <span class="hint">{{ pendingSave[p.id] ? '处理中…' : (p.saved ? '已收藏' : '收藏') }}</span>
                <span v-if="p.reported" class="tag tag-warn" style="margin-left: auto">已举报</span>
                <span v-if="p.mine" class="tag tag-solid" :style="p.reported ? '' : 'margin-left: auto'">我发布的</span>
              </div>
            </div>
          </article>
        </div>
        <div v-else class="card" style="margin-top: 16px"><FilterEmpty text="该分类下暂无动态" /></div>
      </div>

      <div class="stack">
        <div class="card">
          <div class="card-head">
            <Icon name="users" :size="18" style="color: var(--color-primary)" />
            <h3>热门学习小组</h3>
          </div>
          <div class="card-body card-body-flush">
            <div v-for="(g, gi) in data.groups" :key="g.id" class="list-item">
              <PotatoAvatar :size="40" :variant="groupVariant(gi)" />
              <div class="li-main">
                <div class="li-title" style="font-size: calc(14px * var(--font-scale, 1))">{{ g.name }}</div>
                <div class="li-sub num">{{ g.members }} 人 · {{ g.posts }} 动态</div>
              </div>
              <button
                class="btn btn-sm"
                :class="g.joined ? '' : 'btn-primary'"
                type="button"
                :disabled="!!pendingJoin[g.id]"
                :aria-busy="!!pendingJoin[g.id]"
                :aria-pressed="!!g.joined"
                @click="join(g)"
              >
                {{ pendingJoin[g.id] ? '处理中…' : (g.joined ? '已加入' : '加入') }}
              </button>
            </div>
          </div>
        </div>

        <div class="card card-tint">
          <div class="card-head">
            <Icon name="trophy" :size="18" style="color: var(--color-accent)" />
            <h3>本周学习之星</h3>
          </div>
          <div class="card-body">
            <div v-for="(s, i) in data.stars" :key="i" class="row" style="gap: 12px; padding: 8px 0">
              <span class="rank-no num" :class="{ 'is-gold': i === 0 }">{{ i + 1 }}</span>
              <span class="avatar avatar-sm">{{ s.name.charAt(0) }}</span>
              <span class="grow" style="font-size: calc(14px * var(--font-scale, 1))">{{ s.name }}</span>
              <span class="hint num">{{ s.value }}</span>
            </div>
            <div class="row row-end" style="margin-top: 8px"><CatMascot :size="56" /></div>
          </div>
        </div>
      </div>
    </section>

    <Modal :open="open" title="发布动态" size="sm" @close="closeForm">
      <div class="field">
        <label for="pc-title">动态标题</label>
        <div>
          <input
            id="pc-title"
            v-model="postTitle"
            class="input"
            type="text"
            maxlength="60"
            placeholder="一句话说清你想分享的内容"
            :class="{ 'is-error': formErrors.title }"
            :disabled="submitting"
            :aria-invalid="formErrors.title ? 'true' : undefined"
            :aria-describedby="formErrors.title ? 'pc-title-err' : undefined"
          />
          <p v-if="formErrors.title" id="pc-title-err" class="field-error" role="alert">{{ formErrors.title }}</p>
        </div>
      </div>
      <div class="field">
        <label for="pc-cat">话题分类</label>
        <select id="pc-cat" v-model="postCat" class="select" :disabled="submitting">
          <option value="note">学习笔记</option>
          <option value="wrong">错题讨论</option>
          <option value="checkin">打卡挑战</option>
        </select>
      </div>
      <div class="field">
        <label for="pc-body">动态内容</label>
        <div>
          <textarea
            id="pc-body"
            v-model="postText"
            class="input"
            maxlength="1000"
            :class="{ 'is-error': formErrors.body }"
            placeholder="分享你的学习笔记、错题心得或打卡进展…"
            :disabled="submitting"
            :aria-invalid="formErrors.body ? 'true' : undefined"
            :aria-describedby="formErrors.body ? 'pc-body-err' : undefined"
          />
          <p v-if="formErrors.body" id="pc-body-err" class="field-error" role="alert">{{ formErrors.body }}</p>
        </div>
      </div>
      <div class="field">
        <label for="pc-tags">话题标签（选填）</label>
        <div>
          <input
            id="pc-tags"
            v-model="postTags"
            class="input"
            type="text"
            placeholder="用逗号分隔，如：一次函数, 复习"
            :class="{ 'is-error': formErrors.tags }"
            :disabled="submitting"
            :aria-invalid="formErrors.tags ? 'true' : undefined"
            :aria-describedby="formErrors.tags ? 'pc-tags-err' : 'pc-tags-hint'"
          />
          <p v-if="formErrors.tags" id="pc-tags-err" class="field-error" role="alert">{{ formErrors.tags }}</p>
          <p v-else id="pc-tags-hint" class="hint" style="margin-top: 4px">最多 5 个话题，每个不超过 20 个字。</p>
        </div>
      </div>
      <AlertBar v-if="formError" tone="bad" title="动态没能发布">{{ formError }}</AlertBar>
          <p class="hint">当前社区服务尚未接入时不会发布或保存；接入后以后端结果为准。</p>
      <template #foot>
        <button class="btn" type="button" :disabled="submitting" @click="closeForm">取消</button>
        <button class="btn btn-primary" type="button" :disabled="submitting" :aria-busy="submitting" @click="submit">
          {{ submitting ? '提交中…' : '发布' }}
        </button>
      </template>
    </Modal>
  </div>
  <PostDetail
    v-if="detail"
    :post="detail"
    :report-reasons="(data && data.reportReasons) || []"
    @close="closeDetail"
    @like="toggleLike(detailSource)"
    @save="toggleSave(detailSource)"
    @reported="onReported"
  />
</template>

<style scoped>
/* Tailwind 的 .list-item 工具类与设计系统同名，视图内恢复 flex 并去掉列表圆点 */
.list-item { display: flex; list-style: none; }
.rank-no {
  width: 24px; height: 24px; border-radius: 50%; flex-shrink: 0;
  display: grid; place-items: center;
  background: var(--color-surface-3); color: var(--color-muted);
  font-size: 12px; font-weight: 600;
}
.rank-no.is-gold { background: var(--color-accent); color: #fff; }
</style>
