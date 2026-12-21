<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { useAsync } from '@/composables/useAsync'
import { useUi } from '@/stores/ui'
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
const { data, loading, error, reload } = useAsync<any>('/v1/student/community')

const cat = ref('all')
const open = ref(false)
const postCat = ref('note')
const postText = ref('')
const postErr = ref('')
const submitting = ref(false)

const posts = computed(function () {
  if (!data.value) return []
  return data.value.posts.filter(function (p: any) { return cat.value === 'all' || p.cat === cat.value })
})

function toggleLike(p: any) { p.liked = !p.liked; p.likes += p.liked ? 1 : -1 }
const detailSource = ref<any>(null)
// PostDetail（共享子组件，非本工单文件）读取 post.text，社区数据字段为 body：在此做只读适配，不改原对象
const detail = computed<any>(function () {
  const p = detailSource.value
  return p ? { ...p, text: p.text || p.body || '' } : null
})
let detailTrigger: HTMLElement | null = null
function openDetail(p: any, e: MouseEvent) {
  const t = e.target as HTMLElement
  if (t && t.closest('button, a, input')) return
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

function toggleSave(p: any) { p.saved = !p.saved; ui.toast(p.saved ? '已收藏' : '已取消收藏') }
// 小组头像轮换使用不同形象，避免整列重复同一张
const GROUP_AVATARS: PotatoVariant[] = ['scholar', 'glasses', 'headset', 'artist', 'sport', 'cheer']
function groupVariant(i: number): PotatoVariant { return GROUP_AVATARS[i % GROUP_AVATARS.length] }

function join(g: any) { g.joined = !g.joined; ui.toast(g.joined ? '已加入「' + g.name + '」' : '已退出「' + g.name + '」') }

function submit() {
  if (!postText.value.trim()) { postErr.value = '请填写动态内容'; return }
  postErr.value = ''
  submitting.value = true
  window.setTimeout(function () {
    submitting.value = false
    open.value = false
    postText.value = ''
    ui.toast('已提交，审核通过后展示给同学')
  }, 400)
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
          <button class="btn btn-primary btn-sm" type="button" @click="open = true">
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
              <p class="hint" style="margin-top: 8px">{{ p.body }}</p>
              <div class="grid" style="grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; margin-top: 12px">
                <CoverArt v-for="(m, i) in p.media" :key="i" :subject="m" ratio="4x3" />
              </div>
              <div class="row row-wrap" style="gap: 8px; margin-top: 12px">
                <span v-for="t in p.tags" :key="t" class="tag tag-outline"># {{ t }}</span>
              </div>
              <div class="row" style="gap: 16px; margin-top: 16px; padding-top: 12px; border-top: 1px solid var(--color-line)">
                <button class="btn-ico" type="button" :aria-label="p.liked ? '取消点赞' : '点赞'" :style="p.liked ? 'color: var(--color-accent-600)' : ''" @click="toggleLike(p)">
                  <Icon name="thumb" :size="16" />
                </button>
                <span class="hint num">{{ p.likes }}</span>
                <button class="btn-ico" type="button" aria-label="查看评论" @click.stop="openComment(p, $event)">
                  <Icon name="message" :size="16" />
                </button>
                <span class="hint num">{{ p.comments }}</span>
                <button class="btn-ico" type="button" :aria-label="p.saved ? '取消收藏' : '收藏'" :style="p.saved ? 'color: var(--color-primary)' : ''" @click="toggleSave(p)">
                  <Icon name="bookmark" :size="16" />
                </button>
                <span class="hint">{{ p.saved ? '已收藏' : '收藏' }}</span>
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
              <button class="btn btn-sm" :class="g.joined ? '' : 'btn-primary'" type="button" @click="join(g)">
                {{ g.joined ? '已加入' : '加入' }}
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

    <Modal :open="open" title="发布动态" size="sm" @close="open = false">
      <div class="field">
        <label for="pc-cat">动态分类</label>
        <select id="pc-cat" v-model="postCat" class="select">
          <option value="note">学习笔记</option>
          <option value="wrong">错题讨论</option>
          <option value="checkin">打卡挑战</option>
        </select>
      </div>
      <div class="field">
        <label for="pc-body">动态内容</label>
        <div>
          <textarea id="pc-body" v-model="postText" class="input" :class="{ 'is-error': postErr }" placeholder="分享你的学习笔记、错题心得或打卡进展…" />
          <p v-if="postErr" class="field-error">{{ postErr }}</p>
        </div>
      </div>
      <p class="hint">发布后将先经平台审核，审核通过后展示给同学。</p>
      <template #foot>
        <button class="btn" type="button" @click="open = false">取消</button>
        <button class="btn btn-primary" type="button" :disabled="submitting" @click="submit">
          {{ submitting ? '提交中…' : '发布' }}
        </button>
      </template>
    </Modal>
  </div>
  <PostDetail v-if="detail" :post="detail" @close="closeDetail" @like="toggleLike(detailSource)" @save="toggleSave(detailSource)" />
</template>

<style scoped>
/* Tailwind 的 .list-item 工具类与设计系统同名，视图内恢复 flex 并去掉列表圆点（共享 main.css 由 PM 统一处理） */
.list-item { display: flex; list-style: none; }
.rank-no {
  width: 24px; height: 24px; border-radius: 50%; flex-shrink: 0;
  display: grid; place-items: center;
  background: var(--color-surface-3); color: var(--color-muted);
  font-size: 12px; font-weight: 600;
}
.rank-no.is-gold { background: var(--color-accent); color: #fff; }
</style>
