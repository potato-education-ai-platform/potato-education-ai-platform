<script setup lang="ts">
import { useRouter } from 'vue-router'
import Icon from '@/components/common/Icon.vue'
import aiRoom from '@/assets/ai-room.jpg'
import aiCat from '@/assets/ai-cat.jpg'

// 学生首页「AI 学习助手」快捷入口（从 HomeView 拆出）：沿用 ai-room 场景与 ai-cat 像素猫素材
const props = defineProps<{ data: any }>()
const router = useRouter()

defineOptions({ name: 'student-home-HomeAssistant' })
</script>

<template>
      <!-- ③ AI 学习助手：沿用 ai-room 场景与 ai-cat 像素猫素材 -->
      <section class="assistant" aria-labelledby="home-assistant-title">
        <div class="assistant-copy">
          <header class="assistant-head">
            <span class="assistant-badge" aria-hidden="true"><Icon name="sparkles" :size="20" /></span>
            <h2 id="home-assistant-title" class="assistant-title">AI 学习助手</h2>
            <span class="assistant-online"><i aria-hidden="true" />在线</span>
          </header>
          <p class="assistant-bubble">{{ data.aiAssistant.text }}</p>
          <button class="btn btn-primary assistant-cta" type="button" @click="router.push(data.aiAssistant.actionRoute)">
            {{ data.aiAssistant.actionLabel }}<Icon name="arrow-r" :size="16" />
          </button>
        </div>
        <div class="assistant-art" aria-hidden="true" :style="{ backgroundImage: 'url(' + aiRoom + ')' }">
          <img class="assistant-cat" :src="aiCat" alt="" />
        </div>
      </section>

</template>

<style scoped>
/* ---------- ③ AI 学习助手 ---------- */
.assistant {
  position: relative;
  display: grid;
  grid-template-columns: minmax(0, 1.05fr) minmax(0, .95fr);
  gap: 24px;
  align-items: stretch;
  padding: 24px;
  border-radius: 32px;
  overflow: hidden;
  border: 1px solid color-mix(in srgb, var(--color-primary) 14%, var(--color-line));
  background:
    radial-gradient(520px 260px at 100% 100%, color-mix(in srgb, var(--color-accent) 20%, transparent), transparent 70%),
    linear-gradient(120deg, color-mix(in srgb, var(--color-primary-50) 94%, var(--color-surface)) 0%, var(--color-surface) 52%, color-mix(in srgb, var(--color-primary-50) 72%, var(--color-surface)) 100%);
  box-shadow: 0 24px 48px -36px color-mix(in srgb, var(--color-primary-900) 42%, transparent), var(--shadow-1);
}
.assistant-copy {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 16px;
  min-width: 0;
  padding: 16px 8px 16px 16px;
}
.assistant-head {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 16px;
}
.assistant-badge {
  flex: none;
  width: 48px;
  height: 48px;
  display: grid;
  place-items: center;
  border-radius: 16px;
  color: var(--color-accent-700);
  background: color-mix(in srgb, var(--color-accent) 22%, var(--color-surface));
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--color-accent) 30%, transparent);
}
.assistant-title {
  font-size: 24px;
  line-height: 1.3;
  font-weight: 700;
  letter-spacing: -.02em;
  color: var(--color-primary-900);
  text-wrap: balance;
}
.assistant-online {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  height: 24px;
  padding: 0 8px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 600;
  color: #0A5C34;
  background: var(--color-success-bg);
}
.assistant-online i {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--color-success);
}
.assistant-bubble {
  max-width: 480px;
  padding: 16px 24px;
  border-radius: 24px 24px 24px 8px;
  background: color-mix(in srgb, var(--color-surface) 92%, transparent);
  border: 1px solid color-mix(in srgb, var(--color-primary) 10%, transparent);
  font-size: 14px;
  line-height: 1.7;
  color: var(--color-ink-2);
  box-shadow: 0 16px 32px -28px color-mix(in srgb, var(--color-primary-900) 48%, transparent);
  text-wrap: pretty;
}
.assistant-cta {
  height: 48px;
  padding: 0 24px;
  gap: 8px;
  font-size: 14px;
  font-weight: 600;
}
.assistant-art {
  position: relative;
  min-height: 240px;
  overflow: hidden;
  border-radius: 24px;
  background-color: var(--color-primary-100);
  background-size: cover;
  background-position: center bottom;
  background-repeat: no-repeat;
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--color-surface) 70%, transparent);
}
.assistant-cat {
  position: absolute;
  right: 16px;
  bottom: 8px;
  width: 160px;
  height: 160px;
  object-fit: cover;
  border-radius: 50%;
  border: 4px solid var(--color-surface);
  background: var(--color-accent-50);
  box-shadow: 0 16px 32px -16px color-mix(in srgb, var(--color-primary-900) 65%, transparent);
}


@media (max-width: 768px) {
  .assistant { grid-template-columns: minmax(0, 1fr); gap: 16px; padding: 16px; border-radius: 28px; }
  .assistant-copy { padding: 8px 8px 0; gap: 16px; }
  .assistant-title { font-size: 24px; }
  .assistant-bubble { max-width: none; padding: 16px; font-size: 14px; }
  .assistant-cta { height: 48px; padding: 0 24px; }
  .assistant-art { min-height: 176px; }
  .assistant-cat { right: 8px; bottom: 8px; width: 112px; height: 112px; }
}

</style>
