<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useAsync } from '@/composables/useAsync'
import { useUi } from '@/stores/ui'
import { useSession } from '@/stores/session'
import { apiPost, ApiException } from '@/api/client'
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
const { data, loading, error, reload } = useAsync<any>('/v1/teacher/community')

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

function clone<T>(v: T): T { return JSON.parse(JSON.stringify(v)) }

function fail(e: unknown) {
  const ex = e as ApiException
  ui.toast((ex && ex.userMessage) || '这次操作没能完成，请稍后再试。', 'bad')
}

function todo(name: string) {
  ui.toast('「' + name + '」正在准备中，请先体验其他功能。', 'warn')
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

function toggleLike(p: PostItem) {
  p.liked = !p.liked
  p.likes += p.liked ? 1 : -1
}

function toggleMark(p: PostItem) {
  p.marked = !p.marked
  p.marks += p.marked ? 1 : -1
  ui.toast(p.marked ? '已收藏该话题' : '已取消收藏')
}

function book(lv: LivePreview) {
  lv.booked = !lv.booked
  ui.toast(lv.booked ? '预约成功，开播前将提醒' : '已取消预约')
}

function follow(m: Mentor) {
  m.followed = !m.followed
  ui.toast(m.followed ? '已关注' + m.name : '已取消关注' + m.name)
}

async function submit() {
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
    await apiPost('/v1/teacher/community/topics', { title: title, category: category, body: body }, 'topic-' + Date.now())
    posts.value.unshift({
      id: 'new-' + Date.now(),
      category: CATEGORY_KEY[category] || 'lesson',
      title: title,
      author: session.user.name,
      avatar: session.user.avatar,
      meta: session.user.role + ' · 刚刚',
      body: body,
      tags: [category],
      comments: 0,
      likes: 0,
      marks: 0,
      liked: false,
      marked: false
    })
    ui.toast('话题已发布')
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
        <span class="tag tag-outline">演示数据</span>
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
            <button class="chip" type="button" @click="todo('更多分类')">
              更多<Icon name="chev-d" :size="14" />
            </button>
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
                    <CoverArt subject="math" ratio="list" label="试卷图位" />
                  </div>
                  <p class="post-body grow">
                    <template v-for="(seg, i) in bodyParts(p)" :key="i"><span :class="{ num: seg.num }">{{ seg.text }}</span></template>
                  </p>
                </div>

                <div class="post-tags">
                  <span v-for="t in p.tags" :key="t" class="tag tag-outline"># {{ t }}</span>
                </div>

                <button v-if="p.attach" class="post-attach" type="button" @click="todo('附件预览')">
                  <Icon name="paperclip" :size="14" />{{ p.attach }}
                </button>

                <div class="post-foot">
                  <button type="button" @click="todo('评论列表')">
                    <Icon name="message" :size="14" /><span class="num">{{ p.comments }}</span>
                  </button>
                  <button type="button" :class="{ 'is-on': p.liked }" :aria-pressed="p.liked" aria-label="点赞" @click="toggleLike(p)">
                    <Icon name="thumb" :size="14" /><span class="num">{{ p.likes }}</span>
                  </button>
                  <button type="button" :class="{ 'is-on': p.marked }" :aria-pressed="p.marked" aria-label="收藏" @click="toggleMark(p)">
                    <Icon name="bookmark" :size="14" /><span class="num">{{ p.marks }}</span>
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
                        <button class="btn btn-sm" :class="{ 'btn-primary': !lv.booked }" type="button" @click="book(lv)">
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
                  <button class="btn btn-sm" :class="{ 'btn-primary': !m.followed }" type="button" @click="follow(m)">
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
            <input id="topic-title" v-model="form.title" class="input" :class="{ 'is-error': errors.title }" placeholder="如：【教案分享】…" />
            <p v-if="errors.title" class="field-error">{{ errors.title }}</p>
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
            <textarea id="topic-body" v-model="form.body" class="input" :class="{ 'is-error': errors.body }" placeholder="分享你的教学设计与思考…" />
            <p v-if="errors.body" class="field-error">{{ errors.body }}</p>
          </div>
        </div>
        <template #foot>
          <button class="btn" type="button" @click="open = false">取消</button>
          <button class="btn btn-primary" type="button" :disabled="submitting" @click="submit">
            {{ submitting ? '发布中…' : '发布' }}
          </button>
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
.post-foot {
  display: flex; gap: 16px; padding-top: 12px;
  border-top: 1px solid var(--color-line);
  font-size: 12px; color: var(--color-muted);
}
.post-foot button {
  display: inline-flex; align-items: center; gap: 4px;
  border: 0; background: none; color: inherit; font: inherit; cursor: pointer;
  transition: color .12s;
}
.post-foot button:hover { color: var(--color-ink); }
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
