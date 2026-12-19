<script setup lang="ts">
import { computed, ref } from 'vue'
import { useAsync } from '@/composables/useAsync'
import { useUi } from '@/stores/ui'
import PageHeader from '@/components/common/PageHeader.vue'
import AlertBar from '@/components/common/AlertBar.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import Icon from '@/components/common/Icon.vue'

const ui = useUi()
const { data, loading, error, reload } = useAsync<any>('/v1/student/messages')
const activeId = ref('c1')

const contacts = computed(() => (data.value && data.value.contacts) || [])
const notices = computed(() => (data.value && data.value.notices) || [])
const active = computed(() => contacts.value.find(function (c: any) { return c.id === activeId.value }) || contacts.value[0] || null)

function pick(id: string) { activeId.value = id }
function reply(text: string) { ui.toast('已发送：' + text) }

defineOptions({ name: 'student-message-MessageView' })
</script>

<template>
  <div>
    <PageHeader title="家校沟通" subtitle="与老师随时保持联系，重要通知不漏读" hero hero-theme="campus">
      <template #actions>
        <span class="tag tag-outline">演示数据</span>
      </template>
    </PageHeader>

    <div v-if="loading" class="card"><div class="card-body"><div class="skeleton" style="height: 260px" /></div></div>

    <AlertBar v-else-if="error" tone="bad" title="家校沟通没能加载出来">
      {{ error }}
      <template #ops><button class="btn btn-sm" type="button" @click="reload">重新加载</button></template>
    </AlertBar>

    <template v-else-if="data">
      <section class="msg-layout">
        <div class="card msg-side">
          <div class="card-head">
            <Icon name="message" :size="18" class="text-primary" />
            <h3>联系人</h3>
            <span class="tag" style="margin-left: auto">{{ contacts.length }}</span>
          </div>
          <div class="card-body card-body-flush">
            <div class="list">
              <a
                v-for="c in contacts"
                :key="c.id"
                class="list-item"
                :class="{ 'is-active': c.id === activeId }"
                @click="pick(c.id)"
              >
                <span class="avatar avatar-md">{{ c.avatar }}</span>
                <div class="li-main">
                  <div class="li-title">{{ c.name }}</div>
                  <div class="li-sub">{{ c.last }}</div>
                </div>
                <div class="li-meta">
                  <span class="hint">{{ c.time }}</span>
                  <span v-if="c.unread" class="badge">{{ c.unread }}</span>
                </div>
              </a>
            </div>
          </div>
        </div>

        <div class="stack">
          <div class="card">
            <div class="card-head">
              <span class="avatar avatar-md">{{ active && active.avatar }}</span>
              <div class="grow">
                <h3>{{ active && active.name }}</h3>
                <div class="hint">{{ active && active.role }}</div>
              </div>
              <span class="tag" :class="active && active.online ? 'tag-ok' : 'tag-outline'">
                <span class="dot" :class="{ 'dot-muted': !(active && active.online) }" style="margin: 0" />
                {{ active && active.online ? '在线' : '离线' }}
              </span>
            </div>
            <div class="card-body">
              <div class="bubble" style="max-width: none">{{ active && active.last }}</div>
              <div class="row row-wrap" style="gap: 8px; margin-top: 16px">
                <button v-for="q in data.quickReplies" :key="q" class="chip" type="button" @click="reply(q)">{{ q }}</button>
              </div>
            </div>
          </div>

          <div class="card">
            <div class="card-head">
              <Icon name="bell" :size="18" class="text-primary" />
              <h3>通知与公告</h3>
            </div>
            <div class="card-body card-body-flush">
              <div v-if="notices.length" class="list">
                <div v-for="n in notices" :key="n.id" class="list-item" style="cursor: default">
                  <div class="li-main">
                    <div class="row" style="gap: 8px">
                      <span class="li-title">{{ n.title }}</span>
                      <span class="tag" :class="'tag-' + n.tag.tone">{{ n.tag.text }}</span>
                    </div>
                    <div class="li-sub" style="white-space: normal">{{ n.body }}</div>
                  </div>
                  <div class="li-meta">
                    <span class="hint">{{ n.from }}</span>
                    <span class="hint num">{{ n.time }}</span>
                  </div>
                </div>
              </div>
              <EmptyState v-else title="暂无通知" desc="老师的通知与班级公告会出现在这里。" />
            </div>
          </div>
        </div>
      </section>
    </template>
  </div>
</template>

<style scoped>
.msg-layout {
  display: grid;
  gap: 16px;
  grid-template-columns: 320px minmax(0, 1fr);
  align-items: start;
}
@media (max-width: 1024px) {
  .msg-layout { grid-template-columns: minmax(0, 1fr); }
}
</style>
