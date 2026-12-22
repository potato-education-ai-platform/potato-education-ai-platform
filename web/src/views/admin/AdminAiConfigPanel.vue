<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import AlertBar from '@/components/common/AlertBar.vue'
import Icon from '@/components/common/Icon.vue'
import {
  clearAiKey,
  fetchAiConfig,
  saveAiConfig,
  testAiConnection,
  type AiConfigMasked
} from '@/api/aiConfig'
import { useUi } from '@/stores/ui'

const ui = useUi()
const loading = ref(true)
const saving = ref(false)
const testing = ref(false)
const clearing = ref(false)
const loadError = ref('')
const apiKeyInput = ref('')
const notice = reactive<{ tone: 'ok' | 'warn' | 'bad' | 'info'; title: string; text: string }>({
  tone: 'info', title: '', text: ''
})
const config = ref<AiConfigMasked | null>(null)
const form = reactive({
  provider: 'agnes',
  baseUrl: '',
  model: '',
  imageModel: '',
  videoModel: '',
  enabled: false,
  dailyQuota: 50,
  timeoutFallback: true,
  timeoutMs: 15000
})

const busy = computed(function () { return loading.value || saving.value || testing.value || clearing.value })
const simulated = computed(function () { return config.value?.simulated === true })
const keyState = computed(function () {
  if (!config.value) return '检查中…'
  return config.value.keyConfigured ? '已配置 ' + config.value.keyMasked : '尚未配置'
})

function showNotice(tone: 'ok' | 'warn' | 'bad' | 'info', title: string, text: string) {
  notice.tone = tone
  notice.title = title
  notice.text = text
}

function applyConfig(value: AiConfigMasked) {
  config.value = value
  form.provider = value.provider === 'agnes' ? 'agnes' : 'openai-compatible'
  form.baseUrl = value.baseUrl || ''
  form.model = value.model || ''
  form.imageModel = value.imageModel || ''
  form.videoModel = value.videoModel || ''
  form.enabled = value.enabled === true
  form.dailyQuota = value.dailyQuota || 50
  form.timeoutFallback = value.timeoutFallback !== false
  form.timeoutMs = value.timeoutMs || 15000
  apiKeyInput.value = ''
}

function errorText(error: any, fallback: string): string {
  if (error && typeof error.userMessage === 'string' && error.userMessage) return error.userMessage
  if (error && typeof error.message === 'string' && error.message && error.message.indexOf('MPE-') !== 0) return error.message
  return fallback
}

async function load() {
  loading.value = true
  loadError.value = ''
  try {
    applyConfig(await fetchAiConfig())
  } catch (error: any) {
    loadError.value = errorText(error, 'AI 服务配置没能加载，请稍后重试。')
  } finally {
    loading.value = false
  }
}

async function save() {
  if (busy.value) return
  if (!form.baseUrl.trim()) {
    showNotice('warn', '请检查配置', '请填写接口地址。')
    return
  }
  if (!form.model.trim()) {
    showNotice('warn', '请检查配置', '请填写对话模型名称。')
    return
  }
  if (!config.value?.keyConfigured && !apiKeyInput.value.trim()) {
    showNotice('warn', '请填写 API Key', '首次启用需要输入服务商提供的 API Key；保存后不会再次显示明文。')
    return
  }
  saving.value = true
  try {
    const saved = await saveAiConfig({
      provider: form.provider,
      baseUrl: form.baseUrl.trim(),
      model: form.model.trim(),
      imageModel: form.imageModel.trim(),
      videoModel: form.videoModel.trim(),
      enabled: form.enabled,
      dailyQuota: form.dailyQuota,
      timeoutFallback: form.timeoutFallback,
      timeoutMs: form.timeoutMs,
      apiKey: apiKeyInput.value.trim() || undefined
    })
    applyConfig(saved.config)
    showNotice('ok', '配置已保存', saved.config.enabled
      ? '保存后的 Key 已加密存储，四端 AI 入口将立即使用这份配置。'
      : '配置已保存，但总开关仍关闭；开启并保存后各端 AI 才会工作。')
  } catch (error: any) {
    showNotice('bad', '保存失败', errorText(error, 'AI 配置没有保存成功，请检查后重试。'))
  } finally {
    saving.value = false
  }
}

async function test() {
  if (busy.value) return
  testing.value = true
  try {
    const result = await testAiConnection({
      provider: form.provider,
      baseUrl: form.baseUrl.trim(),
      model: form.model.trim(),
      apiKey: apiKeyInput.value.trim() || undefined
    })
    if (result.ok) {
      showNotice('ok', '连接成功', (result.message || '模型已返回有效响应') + (typeof result.latencyMs === 'number' ? '（' + result.latencyMs + 'ms）' : ''))
    } else {
      showNotice('bad', '连接未通过', result.message || '请检查接口地址、模型名称和 API Key。')
    }
  } catch (error: any) {
    showNotice('bad', '连接未通过', errorText(error, '测试连接没能完成，请稍后再试。'))
  } finally {
    testing.value = false
  }
}

async function clearKey() {
  if (busy.value) return
  const ok = await ui.confirm('清除后 AI 总开关会关闭，四端 AI 将提示未配置，直到你重新填写并启用 API Key。确定清除吗？', '清除 API Key')
  if (!ok) return
  clearing.value = true
  try {
    const result = await clearAiKey()
    applyConfig(result.config)
    showNotice('info', 'API Key 已清除', 'AI 总开关已关闭。重新填写新的 Key 后，请测试连接并保存启用。')
  } catch (error: any) {
    showNotice('bad', '清除失败', errorText(error, 'API Key 没能清除，请稍后重试。'))
  } finally {
    clearing.value = false
  }
}

onMounted(function () { void load() })
</script>

<template>
  <section class="card ai-config-card" aria-labelledby="ai-config-title">
    <div class="card-body">
      <div class="config-head">
        <div>
          <h2 id="ai-config-title" class="panel-title">
            <Icon name="settings" :size="18" /> AI 服务配置
          </h2>
          <p class="hint">由本校管理员填写服务商 API Key；Key 仅以加密密文保存，读取接口永远不返回明文。</p>
        </div>
        <span class="tag" :class="config && config.keyConfigured ? 'tag-ok' : 'tag-warn'">{{ keyState }}</span>
      </div>

      <AlertBar v-if="simulated" tone="warn" title="演示模式" style="margin: 12px 0">
        当前为本地演示适配器，填写的 Key 只用于演示流程，未连接真实模型服务商。
      </AlertBar>
      <AlertBar v-if="loadError" tone="bad" title="AI 配置未能加载" style="margin: 12px 0">
        {{ loadError }}
        <template #ops><button class="btn btn-sm" type="button" :disabled="loading" @click="load">重试</button></template>
      </AlertBar>
      <AlertBar v-if="notice.title" :tone="notice.tone" :title="notice.title" style="margin: 12px 0">
        {{ notice.text }}
      </AlertBar>

      <div v-if="loading" class="ai-config-skeleton" aria-label="正在加载 AI 配置">
        <div class="skeleton" style="height: 34px" />
        <div class="skeleton" style="height: 34px" />
        <div class="skeleton" style="height: 34px" />
      </div>

      <form v-else class="ai-config-grid" @submit.prevent="save">
        <div class="field">
          <label for="ai-provider">服务商类型</label>
          <div class="field-stack">
            <select id="ai-provider" v-model="form.provider" class="select" :disabled="busy">
              <option value="agnes">Agnes AI（OpenAI 兼容网关）</option>
              <option value="openai-compatible">OpenAI 兼容（自定义接口）</option>
            </select>
            <p class="hint">Agnes 额外支持视频异步任务；自定义兼容接口用于相同协议的自建或第三方网关。</p>
          </div>
        </div>
        <div class="field">
          <label for="ai-base-url">接口地址（Base URL）</label>
          <div class="field-stack">
            <input id="ai-base-url" v-model="form.baseUrl" class="input" type="url" required
                   :disabled="busy" autocomplete="off" spellcheck="false"
                   placeholder="https://apihub.agnes-ai.com/v1" />
            <p class="hint">生产环境必须为 https 公网地址；本地 dev/test 才允许 localhost。</p>
          </div>
        </div>
        <div class="field">
          <label for="ai-model">对话 / 多模态模型</label>
          <div class="field-stack">
            <input id="ai-model" v-model="form.model" class="input" required :disabled="busy"
                   autocomplete="off" spellcheck="false" placeholder="agnes-2.5-flash" />
          </div>
        </div>
        <div class="field">
          <label for="ai-image-model">图片生成模型（可选）</label>
          <div class="field-stack">
            <input id="ai-image-model" v-model="form.imageModel" class="input" :disabled="busy"
                   autocomplete="off" spellcheck="false" placeholder="agnes-image-2.5-flash" />
            <p class="hint">用于预留的生图接口；留空则生图接口返回未配置。</p>
          </div>
        </div>
        <div class="field">
          <label for="ai-video-model">视频生成模型（可选）</label>
          <div class="field-stack">
            <input id="ai-video-model" v-model="form.videoModel" class="input" :disabled="busy"
                   autocomplete="off" spellcheck="false" placeholder="agnes-video-v2.0" />
            <p class="hint">用于预留的视频异步接口；留空则视频创建接口返回未配置。</p>
          </div>
        </div>
        <div class="field">
          <label for="ai-api-key">API Key</label>
          <div class="field-stack">
            <input id="ai-api-key" v-model="apiKeyInput" class="input" type="password"
                   :disabled="busy" autocomplete="new-password" spellcheck="false"
                   placeholder="留空表示不修改已保存的 Key" />
            <p class="hint">只随本次保存/测试请求发送到后端；页面不保存、不日志、不回显明文。已保存：{{ keyState }}。</p>
          </div>
        </div>
        <div class="field">
          <label for="ai-daily-quota">每账号每日调用上限</label>
          <div class="field-stack">
            <input id="ai-daily-quota" v-model.number="form.dailyQuota" class="input" type="number"
                   min="1" max="100000" step="1" required :disabled="busy" />
          </div>
        </div>
        <div class="field">
          <label for="ai-timeout-ms">上游超时（毫秒）</label>
          <div class="field-stack">
            <input id="ai-timeout-ms" v-model.number="form.timeoutMs" class="input" type="number"
                   min="1000" max="120000" step="500" required :disabled="busy" />
            <p class="hint">1000–120000 ms。普通聊天的前端默认等待较短，请按服务能力调整。</p>
          </div>
        </div>
        <div class="field">
          <span class="field-label">运行策略</span>
          <div class="field-stack">
            <label class="inline-check"><input v-model="form.enabled" type="checkbox" :disabled="busy" /> 启用 AI 服务（总开关）</label>
            <label class="inline-check"><input v-model="form.timeoutFallback" type="checkbox" :disabled="busy" /> 超时/失败时允许前端展示降级提示</label>
          </div>
        </div>
        <div class="config-actions">
          <button class="btn btn-primary" type="submit" :disabled="busy">{{ saving ? '正在保存…' : '保存配置' }}</button>
          <button class="btn" type="button" :disabled="busy" @click="test">{{ testing ? '正在测试…' : '测试连接' }}</button>
          <button class="btn btn-danger" type="button" :disabled="busy || !config?.keyConfigured" @click="clearKey">
            {{ clearing ? '正在清除…' : '清除 API Key' }}
          </button>
        </div>
      </form>
    </div>
  </section>
</template>

<style scoped>
.ai-config-card { margin-bottom: 16px; }
.config-head { display: flex; justify-content: space-between; gap: 12px; align-items: flex-start; }
.panel-title { display: flex; align-items: center; gap: 8px; margin: 0 0 4px; font-size: calc(18px * var(--font-scale, 1)); font-weight: 600; }
.ai-config-grid { display: grid; gap: 12px; margin-top: 12px; }
.field { grid-template-columns: minmax(120px, 190px) minmax(0, 1fr); }
.field-label { font-weight: 600; }
.field-stack { display: grid; gap: 4px; min-width: 0; }
.inline-check { display: flex; align-items: center; gap: 8px; min-height: 32px; }
.config-actions { display: flex; flex-wrap: wrap; gap: 8px; padding-top: 4px; }
.ai-config-skeleton { display: grid; gap: 10px; margin-top: 14px; }
@media (max-width: 720px) {
  .config-head { flex-direction: column; }
  .field { grid-template-columns: minmax(0, 1fr); gap: 4px; }
}
</style>
