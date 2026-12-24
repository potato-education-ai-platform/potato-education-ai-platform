<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useAsync } from '@/composables/useAsync'
import { useUi } from '@/stores/ui'
import { useSession } from '@/stores/session'
import { readLocal, writeLocal, newLocalId, downloadHtml, safeFilename } from '@/utils/localStore'
import { apiPost, newIdempotencyKey, ApiException } from '@/api/client'
import type { LivePreview, Mentor, PostItem } from '@/data/teacher'
import PageHeader from '@/components/common/PageHeader.vue'
import Chips from '@/components/common/Chips.vue'
import Modal from '@/components/common/Modal.vue'
import AlertBar from '@/components/common/AlertBar.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import FilterEmpty from '@/components/common/FilterEmpty.vue'
import Icon from '@/components/common/Icon.vue'
import CoverArt from '@/components/art/CoverArt.vue'

defineOptions({ name: 'teacher-community-CommunityView' })

const router = useRouter()
const ui = useUi()
const session = useSession()
const { data, loading, error, reload } = useAsync<any>('/v1/bff/teacher/community')

/* ---------- 教研讨论：评论列表 + 发表评论（保存在本机，刷新保留） ---------- */
interface PostComment { id: string; author: string; avatar: string; text: string; time: string }
const COMMENTS_KEY = 'teacher.community.comments'
const commentsMap = ref<Record<string, PostComment[]>>(readLocal<Record<string, PostComment[]>>(COMMENTS_KEY, {}))
const commentsOpen = ref(false)
const commentPost = ref<PostItem | null>(null)
const commentInput = ref('')
const commentError = ref('')
const SEED_COMMENTS: Record<string, PostComment[]> = {
  p1: [
    { id: 'seed-p1-1', author: '教研组', avatar: '教', text: '情境导入很贴近学生生活，列表—描点—连线的建模过程很清晰，已收藏借鉴。', time: '1 小时前' },
    { id: 'seed-p1-2', author: '同行教师', avatar: '师', text: '分层练习的设计很实用，能否再补充一道含参的变式题？', time: '36 分钟前' }
  ],
  p2: [
    { id: 'seed-p2-1', author: '数学组', avatar: '数', text: '失分点分析很到位，分类讨论确实是学生的薄弱环节。', time: '2 小时前' }
  ]
}
function postComments(p: PostItem): PostComment[] {
  return (commentsMap.value[p.id] || []).concat(SEED_COMMENTS[p.id] || [])
}
function commentCount(p: PostItem): number {
  return (p.comments || 0) + ((commentsMap.value[p.id] || []).length)
}
function openComments(p: PostItem) {
  commentPost.value = p
  commentInput.value = ''
  commentError.value = ''
  commentsOpen.value = true
}
function closeComments() {
  commentsOpen.value = false
  commentPost.value = null
}
function submitComment() {
  const p = commentPost.value
  if (!p) return
  const text = commentInput.value.trim()
  if (!text) { commentError.value = '请先写下你的评论内容。'; return }
  if (text.length > 500) { commentError.value = '评论最多 500 字，请精简后再发表。'; return }
  const author = session.user.name || '老师'
  const item: PostComment = { id: newLocalId('comment'), author: author, avatar: author.slice(0, 1), text: text, time: '刚刚' }
  commentsMap.value = Object.assign({}, commentsMap.value, { [p.id]: [item].concat(commentsMap.value[p.id] || []) })
  writeLocal(COMMENTS_KEY, commentsMap.value)
  commentInput.value = ''
  commentError.value = ''
  ui.toast('评论已发表并保存在本机')
}

/* ---------- 附件：文档预览 + 生成并下载本地文件 ---------- */
const attachOpen = ref(false)
const attachPost = ref<PostItem | null>(null)
function attachType(name: string): string {
  const m = /\.([a-z0-9]+)$/i.exec(String(name || ''))
  return m ? m[1].toUpperCase() : '文档'
}
function attachFileName(p: PostItem): string {
  return String(p.attach || '教研附件').replace(/[《》]/g, '')
}
function attachmentPreview(p: PostItem): { heading: string; paragraphs: string[] } {
  return {
    heading: p.title,
    paragraphs: [
      (p.author || '教研组') + ' · ' + (p.meta || ''),
      p.body || '',
      '关键词：' + ((p.tags || []).join('、') || '教研'),
      '本文档由教研社区帖子内容在本机生成，可用于离线阅读、打印或教研组内传阅。'
    ].filter(function (x) { return !!x })
  }
}
function openAttachment(p: PostItem) {
  attachPost.value = p
  attachOpen.value = true
}
function closeAttachment() { attachOpen.value = false; attachPost.value = null }
function downloadAttachment(p: PostItem) {
  const preview = attachmentPreview(p)
  const base = safeFilename(attachFileName(p).replace(/\.[a-z0-9]+$/i, ''), '教研附件')
  const html = '<h1>' + preview.heading.replace(/[<>&]/g, '') + '</h1>' + preview.paragraphs.map(function (t) { return '<p>' + String(t).replace(/[<>&]/g, '') + '</p>' }).join('')
  const ok = downloadHtml(base + '.html', html, preview.heading)
  if (ok) ui.toast('附件已生成本地文件并开始下载：' + base + '.html')
  else ui.toast('下载没有完成，请稍后再试。', 'bad')
}

// 分类名 → chips key：teacher.ts 的 categories 只给了分类名，帖子用 key
const CATEGORY_KEY: Record<string, PostItem['category']> = {
  '教案分享': 'lesson',
  '公开课观摩': 'open',
  '命题研讨': 'topic',
  '课题研究': 'research'
}

const isEmpty = computed(function () { return ui.state === 'empty' })

const cat = ref('all')
const posts = ref<PostItem[]>([])
const previews = ref<LivePreview[]>([])
const mentors = ref<Mentor[]>([])
const open = ref(false)
const form = ref({ title: '', category: '教案分享', body: '' })
const errors = ref({ title: '', body: '' })
const submitting = ref(false)
const busy = ref('')

function clone<T>(v: T): T { return JSON.parse(JSON.stringify(v)) }

function fail(e: unknown) {
  const ex = e as ApiException
  ui.toast((ex && ex.userMessage) || '这次操作没能完成，请稍后再试。', 'bad')
}

watch(data, function (v: any) {
  if (!v) return
  posts.value = clone(v.posts)
  previews.value = clone(v.previews)
  mentors.value = clone(v.mentors)
  if (v.categories && v.categories.length) form.value.category = v.categories[0]
}, { immediate: true })

const visible = computed(function () {
  if (cat.value === 'all') return posts.value
  return posts.value.filter(function (p) { return p.category === cat.value })
})

// 正文里的数值（bodyNum）单独用 .num 高亮
function bodyParts(p: PostItem): { text: string; num: boolean }[] {
  if (!p.bodyNum) return [{ text: p.body, num: false }]
  const i = p.body.indexOf(p.bodyNum)
  if (i < 0) return [{ text: p.body, num: false }]
  return [
    { text: p.body.slice(0, i), num: false },
    { text: p.bodyNum, num: true },
    { text: p.body.slice(i + p.bodyNum.length), num: false }
  ].filter(function (s) { return s.text !== '' })
}

// 互动写操作：提交中防连点 + 幂等键；成功后才更新界面，并持久化到演示数据（刷新保留）
async function interact(type: 'like' | 'mark' | 'book' | 'follow', id: string, on: boolean): Promise<boolean> {
  if (busy.value) return false
  busy.value = type + ':' + id
  try {
    await apiPost('/v1/bff/teacher/community/interact', { type: type, id: id, on: on }, newIdempotencyKey('community-' + type))
    return true
  } catch (err) {
    fail(err)
    return false
  } finally {
    busy.value = ''
  }
}

async function toggleLike(p: PostItem) {
  const on = !p.liked
  if (!(await interact('like', p.id, on))) return
  p.liked = on
  p.likes += on ? 1 : -1
}

async function toggleMark(p: PostItem) {
  const on = !p.marked
  if (!(await interact('mark', p.id, on))) return
  p.marked = on
  p.marks += on ? 1 : -1
  ui.toast(on ? '已收藏该话题' : '已取消收藏')
}

async function book(lv: LivePreview) {
  const on = !lv.booked
  if (!(await interact('book', lv.id, on))) return
  lv.booked = on
  ui.toast(on ? '预约成功，开播前将提醒' : '已取消预约')
}

async function follow(m: Mentor) {
  const on = !m.followed
  if (!(await interact('follow', m.id, on))) return
  m.followed = on
  ui.toast(on ? '已关注' + m.name : '已取消关注' + m.name)
}

async function submit() {
  if (submitting.value) return
  const e = { title: '', body: '' }
  if (!form.value.title.trim()) e.title = '请填写话题标题'
  if (!form.value.body.trim()) e.body = '请填写正文'
  errors.value = e
  if (e.title || e.body) return
  submitting.value = true
  try {
    const title = form.value.title.trim()
    const body = form.value.body.trim()
    const category = form.value.category
    const res = await apiPost<PostItem>('/v1/bff/teacher/community/topics', { title: title, category: category, body: body }, newIdempotencyKey('community-topic'))
    const payload: any = res.data || {}
    const created = payload.post || payload
    if (!payload.pendingReview && created && created.id) {
      posts.value.unshift(Object.assign({}, created, { category: created.category || CATEGORY_KEY[category] || 'lesson' }))
    }
    ui.toast(payload.pendingReview ? '话题已提交审核，通过后才会公开' : '话题已发布')
    open.value = false
    form.value.title = ''
    form.value.body = ''
  } catch (err) {
    fail(err)
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <div>
    <PageHeader title="教研社区" subtitle="跨校名师教研交流、精品公开课观摩与教案分享" hero hero-theme="campus">
      <template #actions>
        <button class="btn btn-primary" type="button" @click="open = true">
          <Icon name="plus" :size="16" />发布教研话题
        </button>
      </template>
    </PageHeader>

    <div v-if="loading" class="layout-main-side">
      <div class="stack">
        <div class="card"><div class="card-body"><div class="skeleton" style="height: 200px" /></div></div>
        <div class="card"><div class="card-body"><div class="skeleton" style="height: 200px" /></div></div>
      </div>
      <div class="stack">
        <div class="card"><div class="card-body"><div class="skeleton" style="height: 180px" /></div></div>
        <div class="card"><div class="card-body"><div class="skeleton" style="height: 180px" /></div></div>
      </div>
    </div>

    <AlertBar v-else-if="error" tone="bad" title="教研社区没能加载出来">
      {{ error }}
      <template #ops><button class="btn btn-sm" type="button" @click="reload">重新加载</button></template>
    </AlertBar>

    <template v-else-if="data">
      <div v-if="isEmpty" class="card">
        <EmptyState title="教研社区还没有动态" desc="暂时没有可浏览的教研话题，先回教学工作台看看今天的安排。">
          <template #action>
            <button class="btn btn-primary" type="button" @click="router.push('/teacher/home')">返回教学工作台</button>
          </template>
        </EmptyState>
      </div>

      <template v-else>
        <div class="row row-between row-wrap" style="gap: 12px; margin-bottom: 16px">
          <div class="row row-wrap" style="gap: 8px">
            <Chips v-model="cat" :options="data.chips" />
          </div>
          <button class="btn btn-primary" type="button" @click="router.push('/teacher/live')">
            <Icon name="plus" :size="16" />发布直播
          </button>
        </div>

        <section class="layout-main-side">
          <div class="stack">
            <article v-for="p in visible" :key="p.id" class="card">
              <div class="card-body post">
                <div class="post-head">
                  <span class="avatar avatar-sm">{{ p.avatar }}</span>
                  <span class="who"><b>{{ p.author }}</b><small class="num">{{ p.meta }}</small></span>
                  <span v-if="p.tag" class="tag" :class="'tag-' + (p.tag.tone || 'outline')">{{ p.tag.text }}</span>
                </div>

                <h3 class="post-title text-xl">{{ p.title }}</h3>

                <div class="row row-start" style="gap: 12px">
                  <div v-if="p.figure" style="flex-shrink: 0">
                    <CoverArt subject="math" ratio="list" label="一次函数单元测试卷" />
                  </div>
                  <p class="post-body grow">
                    <template v-for="(seg, i) in bodyParts(p)" :key="i"><span :class="{ num: seg.num }">{{ seg.text }}</span></template>
                  </p>
                </div>

                <div class="post-tags">
                  <span v-for="t in p.tags" :key="t" class="tag tag-outline"># {{ t }}</span>
                </div>

                <button v-if="p.attach" class="post-attach" type="button" :title="'预览附件：' + p.attach" @click="openAttachment(p)">
                  <Icon name="paperclip" :size="14" />{{ p.attach }}
                </button>

                <div class="post-foot">
                  <button
                    type="button"
                    :title="'查看评论并参与讨论（' + commentCount(p) + ' 条）'"
                    :aria-label="'查看评论，' + commentCount(p) + ' 条'"
                    @click="openComments(p)"
                  >
                    <Icon name="message" :size="14" /><span class="num">{{ commentCount(p) }}</span>
                  </button>
                  <button type="button" :disabled="!!busy" :class="{ 'is-on': p.liked }" :aria-pressed="p.liked" :aria-label="(p.liked ? '取消点赞 ' : '点赞 ') + p.likes" @click="toggleLike(p)">
                    <Icon name="thumb" :size="14" /><span class="num" aria-hidden="true">{{ p.likes }}</span>
                  </button>
                  <button type="button" :disabled="!!busy" :class="{ 'is-on': p.marked }" :aria-pressed="p.marked" :aria-label="(p.marked ? '取消收藏 ' : '收藏 ') + p.marks" @click="toggleMark(p)">
                    <Icon name="bookmark" :size="14" /><span class="num" aria-hidden="true">{{ p.marks }}</span>
                  </button>
                </div>
              </div>
            </article>

            <div v-if="!visible.length" class="card">
              <FilterEmpty text="该分类下暂无教研动态" />
            </div>
          </div>

          <div class="stack">
            <div class="card">
              <div class="card-head">
                <Icon name="video" :size="18" class="text-primary" />
                <h3>本周教研直播预告</h3>
              </div>
              <div class="card-body">
                <div class="stack" style="gap: 12px">
                  <template v-for="(lv, i) in previews" :key="lv.id">
                    <div v-if="i" class="divider" style="margin: 0" />
                    <div>
                      <b>{{ lv.title }}</b>
                      <div class="hint num">{{ lv.time }}</div>
                      <div class="row row-between" style="margin-top: 8px">
                        <span class="row" style="gap: 8px">
                          <span class="avatar avatar-sm">{{ lv.avatar }}</span>
                          <span class="text-sm">{{ lv.speaker }}</span>
                        </span>
                        <button class="btn btn-sm" :class="{ 'btn-primary': !lv.booked }" type="button" :disabled="!!busy" @click="book(lv)">
                          {{ lv.booked ? '已预约' : '预约直播' }}
                        </button>
                      </div>
                    </div>
                  </template>
                </div>
              </div>
            </div>

            <div class="card">
              <div class="card-head">
                <Icon name="trophy" :size="18" class="text-accent" />
                <h3>数学教研名师榜</h3>
              </div>
              <div class="card-body">
                <div v-for="m in mentors" :key="m.id" class="rank-item">
                  <span class="rank-no num" :class="{ 'is-gold': m.rank === 1 }">{{ m.rank }}</span>
                  <span class="avatar avatar-sm">{{ m.avatar }}</span>
                  <div class="grow">
                    <b>{{ m.name }}</b> <small class="muted">{{ m.title }}</small>
                    <div class="hint num">{{ m.shares }} 篇分享</div>
                  </div>
                  <button class="btn btn-sm" :class="{ 'btn-primary': !m.followed }" type="button" :disabled="!!busy" @click="follow(m)">
                    {{ m.followed ? '已关注' : '关注' }}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>
      </template>

      <Modal :open="open" title="发布教研话题" @close="open = false">
        <div class="field">
          <label for="topic-title">话题标题</label>
          <div>
            <input
              id="topic-title"
              v-model="form.title"
              class="input"
              :class="{ 'is-error': errors.title }"
              :aria-invalid="errors.title ? 'true' : undefined"
              :aria-describedby="errors.title ? 'topic-title-err' : undefined"
              placeholder="如：【教案分享】…"
              @input="errors.title = ''"
            />
            <p v-if="errors.title" id="topic-title-err" class="field-error" role="alert">{{ errors.title }}</p>
          </div>
        </div>
        <div class="field">
          <label for="topic-cat">话题分类</label>
          <select id="topic-cat" v-model="form.category" class="select">
            <option v-for="c in data.categories" :key="c" :value="c">{{ c }}</option>
          </select>
        </div>
        <div class="field">
          <label for="topic-body">正文</label>
          <div>
            <textarea
              id="topic-body"
              v-model="form.body"
              class="input"
              :class="{ 'is-error': errors.body }"
              :aria-invalid="errors.body ? 'true' : undefined"
              :aria-describedby="errors.body ? 'topic-body-err' : undefined"
              placeholder="分享你的教学设计与思考…"
              @input="errors.body = ''"
            />
            <p v-if="errors.body" id="topic-body-err" class="field-error" role="alert">{{ errors.body }}</p>
          </div>
        </div>
        <template #foot>
          <button class="btn" type="button" :disabled="submitting" @click="open = false">取消</button>
          <button class="btn btn-primary" type="button" :disabled="submitting" @click="submit">
            {{ submitting ? '发布中…' : '发布' }}
          </button>
        </template>
      </Modal>

      <Modal :open="commentsOpen" :title="commentPost ? '教研讨论 · ' + commentPost.title : '教研讨论'" size="md" @close="closeComments">
        <template v-if="commentPost">
          <div class="row row-between row-wrap" style="gap: 8px; margin-bottom: 8px">
            <span class="hint">共 <b class="num">{{ commentCount(commentPost) }}</b> 条讨论 · 新评论保存在本机</span>
          </div>
          <div class="comments-list">
            <div v-for="c in postComments(commentPost)" :key="c.id" class="comment-item">
              <span class="avatar avatar-sm">{{ c.avatar }}</span>
              <div class="grow" style="min-width: 0">
                <div class="row row-between row-wrap" style="gap: 8px"><b>{{ c.author }}</b><span class="hint">{{ c.time }}</span></div>
                <p style="margin: 4px 0 0; overflow-wrap: anywhere">{{ c.text }}</p>
              </div>
            </div>
          </div>
          <form class="comment-form" @submit.prevent="submitComment">
            <label for="community-comment-input" class="hint">发表评论</label>
            <textarea id="community-comment-input" v-model="commentInput" class="input" rows="3" maxlength="500" placeholder="说说你的看法或教学建议…" :aria-invalid="commentError ? 'true' : undefined" @input="commentError = ''" />
            <p v-if="commentError" class="field-error" role="alert">{{ commentError }}</p>
            <div class="row row-end">
              <button class="btn btn-primary" type="submit">发表评论</button>
            </div>
          </form>
        </template>
        <template #foot><button class="btn" type="button" @click="closeComments">关闭</button></template>
      </Modal>

      <Modal :open="attachOpen" :title="attachPost ? attachFileName(attachPost) : '附件预览'" size="md" @close="closeAttachment">
        <template v-if="attachPost">
          <div class="row row-wrap" style="gap: 8px; margin-bottom: 12px">
            <span class="tag tag-info">{{ attachType(attachFileName(attachPost)) }}</span>
            <span class="tag tag-outline">本地生成的文档预览</span>
          </div>
          <h3 style="margin: 0; font-size: calc(20px * var(--font-scale, 1)); line-height: 1.45">{{ attachmentPreview(attachPost).heading }}</h3>
          <p v-for="(para, i) in attachmentPreview(attachPost).paragraphs" :key="i" class="hint" style="margin: 8px 0 0; line-height: 1.8">{{ para }}</p>
        </template>
        <template #foot>
          <button class="btn" type="button" @click="closeAttachment">关闭</button>
          <button class="btn btn-primary" type="button" :disabled="!attachPost" @click="attachPost && downloadAttachment(attachPost)"><Icon name="download" :size="14" />下载附件</button>
        </template>
      </Modal>
    </template>
  </div>
</template>

<style scoped>
.post { display: flex; flex-direction: column; gap: 12px; }
.post-head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.post-head .who { min-width: 0; }
.post-head .who b { font-weight: 600; }
.post-head .who small { margin-left: 8px; font-size: 12px; color: var(--color-muted); }
.post-head .tag { margin-left: auto; }
.post-title { font-weight: 600; line-height: 1.4; }
.post-body { font-size: 14px; line-height: 1.7; }
.post-tags { display: flex; gap: 8px; flex-wrap: wrap; }
.post-attach {
  display: inline-flex; align-items: center; gap: 8px; align-self: flex-start;
  max-width: 100%; padding: 8px 12px; border-radius: 8px;
  border: 1px solid var(--color-line); background: var(--color-surface-2);
  font-size: 12px; color: var(--color-ink-2); cursor: pointer;
  transition: border-color .12s, color .12s;
}
.post-attach:hover { border-color: var(--color-primary-300); color: var(--color-primary); }
.post-attach { font: inherit; }
.comments-list { display: flex; flex-direction: column; gap: 12px; max-height: 300px; overflow-y: auto; padding-right: 4px; }
.comment-item { display: flex; align-items: flex-start; gap: 8px; padding-bottom: 12px; border-bottom: 1px solid var(--color-line); font-size: 14px; line-height: 1.6; }
.comment-item:last-child { border-bottom: 0; padding-bottom: 0; }
.comment-form { display: flex; flex-direction: column; gap: 8px; margin-top: 16px; padding-top: 12px; border-top: 1px solid var(--color-line); }
.post-foot {
  display: flex; flex-wrap: wrap; gap: 8px 16px; padding-top: 12px;
  border-top: 1px solid var(--color-line);
  font-size: 12px; color: var(--color-muted);
}
.post-foot button {
  display: inline-flex; align-items: center; gap: 4px;
  border: 0; background: none; color: inherit; font: inherit; cursor: pointer;
  transition: color .12s;
}
.post-foot button:hover { color: var(--color-ink); }
.post-foot button:disabled { cursor: default; opacity: 1; }
.post-foot button:disabled:hover { color: inherit; }
.post-foot button.is-on { color: var(--color-primary); font-weight: 600; }
.rank-item {
  display: flex; align-items: center; gap: 8px;
  padding: 8px 0; border-bottom: 1px solid var(--color-line);
}
.rank-item:last-child { border-bottom: 0; }
.rank-no {
  width: 24px; height: 24px; border-radius: 50%; flex-shrink: 0;
  display: grid; place-items: center;
  background: var(--color-surface-3); color: var(--color-muted);
  font-size: 12px; font-weight: 600;
}
.rank-no.is-gold { background: var(--color-accent); color: var(--color-surface); }
</style>
