<script setup lang="ts">
import { computed, ref } from 'vue'
import Modal from '@/components/common/Modal.vue'
import Icon from '@/components/common/Icon.vue'
import CoverArt from '@/components/art/CoverArt.vue'
import { useUi } from '@/stores/ui'

// 帖子详情（参考贴吧）：主楼 + 楼层回复 + 楼中楼输入
const props = defineProps<{ post: any }>()
const emit = defineEmits<{ (e: 'close'): void; (e: 'like', p: any): void; (e: 'save', p: any): void }>()

const ui = useUi()
const text = ref('')

// 贴吧常见操作：分享 / 举报 / 回到顶部
function share() {
  const url = location.href
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(url).then(function () { ui.toast('链接已复制，可分享给同学') }).catch(function () { ui.toast('这是帖子链接：' + url) })
  } else {
    ui.toast('这是帖子链接：' + url)
  }
}
async function report() {
  const ok = await ui.confirm('确定举报这条帖子？我们会在 24 小时内处理。', '举报帖子')
  if (ok) ui.toast('已提交举报，感谢反馈')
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
    name: '马小薯',
    avatar: '马',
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
        <button class="pd-act" type="button" :class="{ 'is-on': post.liked }" @click="emit('like', post)">
          <Icon name="arrow-up" :size="16" />赞同 {{ post.likes }}
        </button>
        <span class="pd-act"><Icon name="message" :size="16" />{{ replies.length }} 条回复</span>
        <button class="pd-act" type="button" :class="{ 'is-on': post.saved }" @click="emit('save', post)">
          <Icon name="award" :size="16" />{{ post.saved ? '已收藏' : '收藏' }}
        </button>
        <button class="pd-act" type="button" @click="share">
          <Icon name="arrow-r" :size="16" />分享
        </button>
        <button class="pd-act" type="button" @click="toTop">
          <Icon name="arrow-up" :size="16" />返回顶部
        </button>
        <button class="pd-act pd-act-quiet" type="button" @click="report">
          <Icon name="shield" :size="16" />举报
        </button>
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
        <button class="pd-like" type="button" :class="{ 'is-on': r.liked }" @click="likeReply(r)">
          <Icon name="arrow-up" :size="14" />{{ r.likes }}
        </button>
      </div>
    </section>

    <template #foot>
      <div class="pd-compose">
        <input v-model="text" class="input" type="text" placeholder="写下你的回复…" @keyup.enter="submit" />
        <button class="btn btn-primary" type="button" :disabled="!text.trim()" @click="submit">回复</button>
      </div>
    </template>
  </Modal>
</template>

<style scoped>
.pd-head { display: flex; align-items: center; gap: 10px; }
.pd-title { margin: 14px 0 0; font-size: 18px; font-weight: 600; line-height: 1.45; }
.pd-body { margin: 10px 0 0; font-size: 14px; line-height: 1.75; color: var(--color-ink-2); }
.pd-media { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; margin-top: 14px; }
.pd-actions {
  display: flex; gap: 8px; flex-wrap: wrap;
  margin-top: 16px; padding-top: 14px;
  border-top: 1px solid var(--color-line);
}
.pd-act {
  display: inline-flex; align-items: center; gap: 6px;
  height: 34px; padding: 0 14px; border-radius: 999px;
  border: 1px solid var(--color-line-2); background: var(--color-surface);
  font-size: 13px; color: var(--color-ink-2); cursor: pointer;
}
.pd-act.is-on { color: var(--color-primary); border-color: color-mix(in srgb, var(--color-primary) 40%, transparent); }
.pd-replies { margin-top: 18px; }
.pd-reply { display: flex; gap: 10px; padding: 12px 0; border-bottom: 1px solid var(--color-line); }
.pd-reply:last-child { border-bottom: 0; }
.pd-reply-body { margin: 6px 0 0; font-size: 14px; line-height: 1.7; }
.pd-like {
  display: inline-flex; align-items: center; gap: 4px; height: 28px; padding: 0 10px;
  border-radius: 999px; border: 1px solid var(--color-line-2); background: none;
  font-size: 12px; color: var(--color-muted); cursor: pointer; flex-shrink: 0;
}
.pd-like.is-on { color: var(--color-primary); border-color: color-mix(in srgb, var(--color-primary) 40%, transparent); }
.pd-act-quiet { color: var(--color-muted); border-color: transparent; background: transparent; }
.pd-act-quiet:hover { color: var(--color-danger); border-color: color-mix(in srgb, var(--color-danger) 30%, transparent); }
.pd-compose { display: flex; gap: 8px; width: 100%; }
.pd-compose .input { flex: 1; }
</style>
