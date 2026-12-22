import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import type { Mock } from 'vitest'
import { ApiException, ERR } from '@/api/client'
import {
  aiChatWithMedia, generateAiImages, createAiVideo, getAiVideoTask, waitForAiVideoTask,
  AiVideoTaskFailedError,
  AI_CHAT_MEDIA_TIMEOUT_MS, AI_IMAGE_TIMEOUT_MS, AI_VIDEO_CREATE_TIMEOUT_MS, AI_VIDEO_QUERY_TIMEOUT_MS,
  AI_VIDEO_POLL_INTERVAL_MS, AI_VIDEO_WAIT_TIMEOUT_MS
} from '@/api/aiMedia'

vi.mock('@/api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/api/client')>()
  return { ...actual, apiPost: vi.fn(), apiGet: vi.fn() }
})
import { apiPost, apiGet } from '@/api/client'

const post = apiPost as unknown as Mock
const get = apiGet as unknown as Mock
const SECRET = 'sk-should-never-leak-1234567890'
const FORBIDDEN_RE = /model|provider|baseUrl|apiKey|sk-should-never-leak|agnes-ai/i

function ok<T>(data: T) { return { code: 'MPE-00-000', message: 'ok', traceId: 'trace-test', data } }
function forbiddenKeys(obj: unknown): string[] {
  const text = JSON.stringify(obj || {})
  const keys: string[] = []
  for (const k of ['"model"', '"provider"', '"baseUrl"', '"apiKey"']) if (text.includes(k)) keys.push(k)
  return keys
}

beforeEach(() => { post.mockReset(); get.mockReset() })

describe('aiMedia 导出的默认超时与轮询常量', () => {
  it('与契约一致：chat 60s / image 120s / video create 60s / query 30s / poll 2s / wait 15min', () => {
    expect(AI_CHAT_MEDIA_TIMEOUT_MS).toBe(60000)
    expect(AI_IMAGE_TIMEOUT_MS).toBe(120000)
    expect(AI_VIDEO_CREATE_TIMEOUT_MS).toBe(60000)
    expect(AI_VIDEO_QUERY_TIMEOUT_MS).toBe(30000)
    expect(AI_VIDEO_POLL_INTERVAL_MS).toBe(2000)
    expect(AI_VIDEO_WAIT_TIMEOUT_MS).toBe(15 * 60 * 1000)
  })
})

describe('aiChatWithMedia 多模态对话', () => {
  it('POST /v1/ai/chat：images/videos 进入请求体，history 截取最近 10 条，不传 model/provider/baseUrl/apiKey', async () => {
    const controller = new AbortController()
    post.mockResolvedValueOnce(ok({ mode: 'ok', reply: '看到图片了', remaining: 4, simulated: false }))
    const history = Array.from({ length: 12 }, (_, i) => ({ role: (i % 2 ? 'assistant' : 'user') as 'user' | 'assistant', content: 'h' + i }))
    const input: any = {
      text: ' 请分析这张图 ', images: [' https://cdn.example.com/a.png '], videos: ['data:video/mp4;base64,AAAA'],
      skill: 'socratic', history, model: 'agnes-pro', provider: 'agnes', baseUrl: 'https://apihub.agnes-ai.com/v1', apiKey: SECRET
    }
    const res = await aiChatWithMedia('student', input, { signal: controller.signal, idempotencyKey: 'fixed-chat-key' })
    expect(res).toEqual({ mode: 'ok', reply: '看到图片了', remaining: 4, simulated: false })
    expect(post).toHaveBeenCalledTimes(1)
    const [path, body, opts] = post.mock.calls[0]
    expect(path).toBe('/v1/ai/chat')
    expect(body).toMatchObject({ role: 'student', text: '请分析这张图', skill: 'socratic', images: ['https://cdn.example.com/a.png'], videos: ['data:video/mp4;base64,AAAA'] })
    expect(body.history).toHaveLength(10)
    expect(body.history[0]).toEqual({ role: 'user', content: 'h2' })
    expect(body.history[9]).toEqual({ role: 'assistant', content: 'h11' })
    expect(forbiddenKeys(body)).toEqual([])
    expect(JSON.stringify(body)).not.toContain('agnes-ai')
    expect(opts).toEqual({ idempotencyKey: 'fixed-chat-key', timeoutMs: 60000, signal: controller.signal })
  })

  it('默认生成 ai-chat-media 幂等键；无文本但带图片也可发送；纯空输入返回 error 且不发请求', async () => {
    post.mockResolvedValueOnce(ok({ mode: 'ok', reply: '图里是一只猫', simulated: false }))
    const res = await aiChatWithMedia('parent', { text: '', images: ['https://cdn.example.com/cat.png'] })
    expect(res.mode).toBe('ok')
    const [, body, opts] = post.mock.calls[0]
    expect(body).toMatchObject({ role: 'parent', text: '', images: ['https://cdn.example.com/cat.png'] })
    expect(body).not.toHaveProperty('videos')
    expect(opts.idempotencyKey.startsWith('ai-chat-media-')).toBe(true)
    expect(opts.timeoutMs).toBe(AI_CHAT_MEDIA_TIMEOUT_MS)
    post.mockClear()
    const empty = await aiChatWithMedia('student', { text: '   ' })
    expect(empty.mode).toBe('error')
    expect(empty.message).toBe('请先输入内容。')
    expect(post).not.toHaveBeenCalled()
  })

  it('非法 images/videos 类型返回 mode=error 不抛异常、不发请求', async () => {
    const res = await aiChatWithMedia('student', { text: 'x', images: 'not-array' as any })
    expect(res.mode).toBe('error')
    expect(String(res.message)).toContain('images')
    expect(post).not.toHaveBeenCalled()
    const res2 = await aiChatWithMedia('student', { text: 'x', videos: [''] })
    expect(res2.mode).toBe('error')
    expect(post).not.toHaveBeenCalled()
  })

  it('错误归类沿用 aiChat：超时 / 取消 / 配额 / 未配置 / 其他均转成 mode 不抛未捕获异常', async () => {
    post.mockRejectedValueOnce(new ApiException(ERR.TIMEOUT, 'timeout', 't', '超时'))
    expect(await aiChatWithMedia('student', { text: 'x' })).toMatchObject({ mode: 'timeout', message: 'AI 响应超时了，请稍后重试。' })
    post.mockRejectedValueOnce(new ApiException(ERR.CANCELED, 'canceled', 't'))
    expect(await aiChatWithMedia('student', { text: 'x' })).toMatchObject({ mode: 'canceled', message: '已取消本次提问。' })
    post.mockRejectedValueOnce(new ApiException(ERR.QUOTA, 'quota', 't', '额度用完了'))
    expect(await aiChatWithMedia('student', { text: 'x' })).toMatchObject({ mode: 'quota-exceeded', message: '额度用完了' })
    post.mockRejectedValueOnce(new ApiException(ERR.NOT_CONFIGURED, 'not configured', 't'))
    expect(await aiChatWithMedia('student', { text: 'x' })).toMatchObject({ mode: 'not-configured' })
    post.mockRejectedValueOnce(new ApiException(ERR.DEPENDENCY, 'busy', 't', '服务繁忙'))
    expect(await aiChatWithMedia('student', { text: 'x' })).toMatchObject({ mode: 'error', message: '服务繁忙' })
  })

  it('已取消的 signal 直接返回 canceled 不发请求；响应缺少 mode 按 error 处理', async () => {
    const c = new AbortController(); c.abort()
    const r = await aiChatWithMedia('student', { text: 'x' }, { signal: c.signal })
    expect(r.mode).toBe('canceled')
    expect(post).not.toHaveBeenCalled()
    post.mockResolvedValueOnce(ok({ reply: '没有 mode' }))
    const bad = await aiChatWithMedia('student', { text: 'x' })
    expect(bad.mode).toBe('error')
    expect(bad.message).toBe('AI 服务返回异常，请稍后再试。')
  })
})

describe('generateAiImages 图片生成', () => {
  const baseInput = { prompt: ' 一只在窗边的橘猫 ', size: '2K' as const }

  it('POST /v1/ai/images：白名单请求体 + 默认 120s 超时 + 幂等键；归一化 images/created/simulated', async () => {
    const controller = new AbortController()
    post.mockResolvedValueOnce(ok({
      images: [{ url: ' https://files.example.com/out.png ', revisedPrompt: ' 窗边的橘猫 ' }, { b64_json: 'QUJD' }, { bad: true }],
      created: 1766380000, simulated: true
    }))
    const input: any = { ...baseInput, ratio: '16:9', images: ['https://cdn.example.com/ref.png', 'data:image/png;base64,AAAA'], returnBase64: true, model: 'img-x', provider: 'agnes', baseUrl: 'https://apihub.agnes-ai.com/v1', apiKey: SECRET }
    const res = await generateAiImages(input, { signal: controller.signal, idempotencyKey: 'img-key-1' })
    expect(res).toEqual({ images: [{ url: 'https://files.example.com/out.png', revisedPrompt: '窗边的橘猫' }, { b64_json: 'QUJD' }], created: 1766380000, simulated: true })
    const [path, body, opts] = post.mock.calls[0]
    expect(path).toBe('/v1/ai/images')
    expect(body).toEqual({ prompt: '一只在窗边的橘猫', size: '2K', ratio: '16:9', images: ['https://cdn.example.com/ref.png', 'data:image/png;base64,AAAA'], returnBase64: true })
    expect(forbiddenKeys(body)).toEqual([])
    expect(JSON.stringify(body)).not.toMatch(FORBIDDEN_RE)
    expect(opts).toEqual({ idempotencyKey: 'img-key-1', timeoutMs: 120000, signal: controller.signal })
    const res2 = await (async () => { post.mockResolvedValueOnce(ok({ images: [{ url: 'https://x/y.png' }] })); return generateAiImages({ prompt: 'p', size: '1K' }) })()
    const opts2 = post.mock.calls[1][2]
    expect(opts2.idempotencyKey.startsWith('ai-image-')).toBe(true)
    expect(opts2.timeoutMs).toBe(AI_IMAGE_TIMEOUT_MS)
    expect('signal' in opts2).toBe(false)
    expect(res2).toEqual({ images: [{ url: 'https://x/y.png' }] })
  })

  it('兼容 Agnes 风格 data 数组与 revised_prompt；无 data/images 时 images 为空数组', async () => {
    post.mockResolvedValueOnce(ok({ data: [{ url: 'https://x/1.png', revised_prompt: 'refined' }, { b64_json: 'QkJD' }], created: 42 }))
    expect(await generateAiImages(baseInput)).toEqual({ images: [{ url: 'https://x/1.png', revisedPrompt: 'refined' }, { b64_json: 'QkJD' }], created: 42 })
    post.mockResolvedValueOnce(ok({}))
    expect(await generateAiImages(baseInput)).toEqual({ images: [] })
  })

  it('参数校验：prompt/size/ratio/images/returnBase64 非法时抛 MPE-01-001 且不发请求', async () => {
    const bad: any[] = [
      { ...baseInput, prompt: '  ' },
      { ...baseInput, size: '8K' },
      { ...baseInput, ratio: '5:4' },
      { ...baseInput, images: 'x' },
      { ...baseInput, images: ['ok', ' '] },
      { ...baseInput, returnBase64: 'yes' }
    ]
    for (const input of bad) {
      await expect(generateAiImages(input)).rejects.toMatchObject({ code: ERR.PARAM })
    }
    expect(post).not.toHaveBeenCalled()
  })

  it('取消 / 非法超时 / 上游异常直接抛出 ApiException', async () => {
    const c = new AbortController(); c.abort()
    await expect(generateAiImages(baseInput, { signal: c.signal })).rejects.toMatchObject({ code: ERR.CANCELED })
    await expect(generateAiImages(baseInput, { timeoutMs: 0 })).rejects.toMatchObject({ code: ERR.PARAM })
    post.mockRejectedValueOnce(new ApiException(ERR.DEPENDENCY, 'upstream down', 't', '生成服务繁忙'))
    await expect(generateAiImages(baseInput)).rejects.toMatchObject({ code: ERR.DEPENDENCY, userMessage: '生成服务繁忙' })
  })
})

describe('createAiVideo / getAiVideoTask 视频任务', () => {
  const fullInput: any = {
    prompt: ' 海边日落延时 ', mode: 'reference', seconds: '8', size: '1080P', aspectRatio: '16:9', seed: 42,
    firstFrame: 'https://cdn.example.com/first.png', lastFrame: 'https://cdn.example.com/last.png',
    images: ['https://cdn.example.com/ref1.png'], audios: ['https://cdn.example.com/ref.mp3'],
    videos: [{ url: 'https://cdn.example.com/ref.mp4', startSeconds: 1.5, requireAudio: true, model: 'evil' }],
    model: 'video-pro', provider: 'agnes', baseUrl: 'https://apihub.agnes-ai.com/v1', apiKey: SECRET
  }

  it('POST /v1/ai/videos：只传白名单字段（camelCase），默认 60s 超时与 ai-video 幂等键；归一化任务对象', async () => {
    post.mockResolvedValueOnce(ok({ taskId: 'task-1', videoId: 'vid-abc', status: 'queued', progress: 0, model: 'video-model', seconds: '8', size: '1080P', simulated: true }))
    const res = await createAiVideo(fullInput)
    expect(res).toEqual({ taskId: 'task-1', videoId: 'vid-abc', status: 'queued', progress: 0, url: null, error: null, model: 'video-model', seconds: '8', size: '1080P', simulated: true })
    const [path, body, opts] = post.mock.calls[0]
    expect(path).toBe('/v1/ai/videos')
    expect(body).toEqual({
      prompt: '海边日落延时', mode: 'reference', seconds: '8', size: '1080P', aspectRatio: '16:9', seed: 42,
      firstFrame: 'https://cdn.example.com/first.png', lastFrame: 'https://cdn.example.com/last.png',
      images: ['https://cdn.example.com/ref1.png'], audios: ['https://cdn.example.com/ref.mp3'],
      videos: [{ url: 'https://cdn.example.com/ref.mp4', startSeconds: 1.5, requireAudio: true }]
    })
    expect(forbiddenKeys(body)).toEqual([])
    expect(JSON.stringify(body)).not.toContain('agnes-ai')
    expect(JSON.stringify(body)).not.toContain(SECRET)
    expect(opts.idempotencyKey.startsWith('ai-video-')).toBe(true)
    expect(opts.timeoutMs).toBe(AI_VIDEO_CREATE_TIMEOUT_MS)
    expect('signal' in opts).toBe(false)
  })

  it('创建重试：传入同一 idempotencyKey 时两次请求使用同一键；默认每次新生成键', async () => {
    const data = { videoId: 'vid-1', status: 'queued', progress: 0 }
    post.mockResolvedValue(ok(data))
    await createAiVideo({ prompt: 'p', mode: 'text' }, { idempotencyKey: 'retry-key-1' })
    await createAiVideo({ prompt: 'p', mode: 'text' }, { idempotencyKey: 'retry-key-1' })
    expect(post.mock.calls[0][2].idempotencyKey).toBe('retry-key-1')
    expect(post.mock.calls[1][2].idempotencyKey).toBe('retry-key-1')
    await createAiVideo({ prompt: 'p', mode: 'text' })
    await createAiVideo({ prompt: 'p', mode: 'text' })
    expect(post.mock.calls[2][2].idempotencyKey).not.toBe(post.mock.calls[3][2].idempotencyKey)
  })

  it('兼容 video_id 与缺失字段：状态归一化、进度夹取 0–100、completed 默认 100', async () => {
    post.mockResolvedValueOnce(ok({ video_id: 'vid-9', status: 'processing', progress: 150 }))
    expect(await createAiVideo({ prompt: 'p', mode: 'text' })).toEqual({ videoId: 'vid-9', status: 'in_progress', progress: 100, url: null, error: null })
    post.mockResolvedValueOnce(ok({ videoId: 'vid-10', status: 'completed', url: 'https://files.example.com/v.mp4' }))
    expect(await createAiVideo({ prompt: 'p', mode: 'text' })).toEqual({ videoId: 'vid-10', status: 'completed', progress: 100, url: 'https://files.example.com/v.mp4', error: null })
  })

  it('创建参数校验：非法 prompt/mode/seconds/size/aspectRatio/seed/frames/media 抛 MPE-01-001 且不发请求', async () => {
    const bad: any[] = [
      { prompt: ' ', mode: 'text' },
      { prompt: 'p', mode: 'other' },
      { prompt: 'p', mode: 'text', seconds: '3' },
      { prompt: 'p', mode: 'text', seconds: '13' },
      { prompt: 'p', mode: 'text', seconds: 8 },
      { prompt: 'p', mode: 'text', size: '480P' },
      { prompt: 'p', mode: 'text', aspectRatio: '  ' },
      { prompt: 'p', mode: 'text', seed: -1 },
      { prompt: 'p', mode: 'text', seed: 1.5 },
      { prompt: 'p', mode: 'keyframe', firstFrame: '' },
      { prompt: 'p', mode: 'reference', images: 'not-array' },
      { prompt: 'p', mode: 'reference', videos: [{ url: '' }] },
      { prompt: 'p', mode: 'reference', videos: [{ url: 'https://x/v.mp4', startSeconds: -1 }] },
      { prompt: 'p', mode: 'reference', videos: [{ url: 'https://x/v.mp4', requireAudio: 'yes' }] }
    ]
    for (const input of bad) await expect(createAiVideo(input)).rejects.toMatchObject({ code: ERR.PARAM })
    expect(post).not.toHaveBeenCalled()
  })

  it('创建响应缺少 videoId 时抛 MPE-04-001；已取消 signal 不发请求', async () => {
    post.mockResolvedValueOnce(ok({ status: 'queued', progress: 0 }))
    await expect(createAiVideo({ prompt: 'p', mode: 'text' })).rejects.toMatchObject({ code: ERR.DEPENDENCY })
    post.mockClear()
    const c = new AbortController(); c.abort()
    await expect(createAiVideo({ prompt: 'p', mode: 'text' }, { signal: c.signal })).rejects.toMatchObject({ code: ERR.CANCELED })
    expect(post).not.toHaveBeenCalled()
  })

  it('GET /v1/ai/videos/{videoId}：只传 videoId（URL 编码），单次查询默认 30s 超时，不传 model', async () => {
    get.mockResolvedValueOnce(ok({ taskId: 't1', videoId: 'vid/1', status: 'in_progress', progress: 45, model: 'video-pro', seconds: 8, size: '720P' }))
    const res = await getAiVideoTask('vid/1')
    expect(res).toEqual({ taskId: 't1', videoId: 'vid/1', status: 'in_progress', progress: 45, url: null, error: null, model: 'video-pro', seconds: '8', size: '720P' })
    expect(get).toHaveBeenCalledTimes(1)
    const [path, params, opts] = get.mock.calls[0]
    expect(path).toBe('/v1/ai/videos/vid%2F1')
    expect(params).toEqual({})
    expect(opts).toEqual({ timeoutMs: 30000 })
    expect(JSON.stringify(get.mock.calls[0])).not.toMatch(FORBIDDEN_RE)
    const c = new AbortController()
    get.mockResolvedValueOnce(ok({ videoId: 'v2', status: 'queued', progress: 0 }))
    await getAiVideoTask('v2', { timeoutMs: 1234, signal: c.signal })
    expect(get.mock.calls[1][2]).toEqual({ timeoutMs: 1234, signal: c.signal })
  })

  it('videoId 为空 / 已取消 / 上游失败：抛对应 ApiException', async () => {
    await expect(getAiVideoTask('  ')).rejects.toMatchObject({ code: ERR.PARAM })
    const c = new AbortController(); c.abort()
    await expect(getAiVideoTask('v1', { signal: c.signal })).rejects.toMatchObject({ code: ERR.CANCELED })
    get.mockRejectedValueOnce(new ApiException(ERR.NOT_FOUND, 'missing', 't'))
    await expect(getAiVideoTask('v1')).rejects.toMatchObject({ code: ERR.NOT_FOUND })
  })
})

describe('waitForAiVideoTask 轮询助手', () => {
  const task = (status: any, extra: any = {}) => ok({ videoId: 'vid-1', status, progress: 0, ...extra })

  it('依次轮询 queued → in_progress → completed：回调含终态，只查询同一 videoId 且不传 model，终态即停', async () => {
    get
      .mockResolvedValueOnce(task('queued', { progress: 0 }))
      .mockResolvedValueOnce(task('in_progress', { progress: 55 }))
      .mockResolvedValueOnce(task('completed', { progress: 100, url: 'https://files.example.com/v.mp4' }))
    const seen: string[] = []
    const result = await waitForAiVideoTask('vid-1', { pollIntervalMs: 5, timeoutMs: 60000, onProgress: (t) => seen.push(t.status) })
    expect(result).toMatchObject({ videoId: 'vid-1', status: 'completed', progress: 100, url: 'https://files.example.com/v.mp4' })
    expect(seen).toEqual(['queued', 'in_progress', 'completed'])
    expect(get).toHaveBeenCalledTimes(3)
    for (const call of get.mock.calls) {
      expect(call[0]).toBe('/v1/ai/videos/vid-1')
      expect(call[1]).toEqual({})
      expect(call[2].timeoutMs).toBe(30000)
      expect(JSON.stringify(call)).not.toMatch(FORBIDDEN_RE)
    }
  })

  it('status=failed 立即停止并抛 AiVideoTaskFailedError（包含 task 与错误信息），不继续轮询', async () => {
    get.mockResolvedValue(task('failed', { progress: 10, error: '内容审核未通过' }))
    const started = Date.now()
    let caught: any = null
    try { await waitForAiVideoTask('vid-1', { pollIntervalMs: 5, timeoutMs: 500 }) } catch (e) { caught = e }
    expect(caught).toBeInstanceOf(AiVideoTaskFailedError)
    expect(caught).toBeInstanceOf(ApiException)
    expect(caught.code).toBe(ERR.DEPENDENCY)
    expect(caught.task).toMatchObject({ videoId: 'vid-1', status: 'failed', error: '内容审核未通过' })
    expect(caught.userMessage).toContain('内容审核未通过')
    expect(get).toHaveBeenCalledTimes(1)
    expect(Date.now() - started).toBeLessThan(300)
  })

  it('整体超时：始终 in_progress 时在 timeoutMs 后抛 MPE-05-002（不无限等待）', async () => {
    get.mockResolvedValue(task('in_progress', { progress: 30 }))
    const started = Date.now()
    let caught: any = null
    try { await waitForAiVideoTask('vid-1', { pollIntervalMs: 10, timeoutMs: 60 }) } catch (e) { caught = e }
    expect(caught).toBeInstanceOf(ApiException)
    expect(caught.code).toBe(ERR.TIMEOUT)
    expect(caught.userMessage).toContain('超时')
    expect(get.mock.calls.length).toBeGreaterThanOrEqual(1)
    expect(Date.now() - started).toBeLessThan(1000)
  })

  it('AbortSignal：等待期间取消立即抛 MPE-05-003 并停止继续查询', async () => {
    const c = new AbortController()
    get.mockResolvedValue(task('in_progress', { progress: 20 }))
    const p = waitForAiVideoTask('vid-1', { pollIntervalMs: 1000, timeoutMs: 10000, signal: c.signal })
    await new Promise((r) => setTimeout(r, 20))
    c.abort()
    await expect(p).rejects.toMatchObject({ code: ERR.CANCELED })
    expect(get).toHaveBeenCalledTimes(1)
  })

  it('onProgress 内取消：下一次循环即停并返回 canceled；预取消 signal 不发请求', async () => {
    const c = new AbortController()
    get.mockResolvedValue(task('in_progress', { progress: 20 }))
    await expect(waitForAiVideoTask('vid-1', { pollIntervalMs: 5, timeoutMs: 500, signal: c.signal, onProgress: () => c.abort() })).rejects.toMatchObject({ code: ERR.CANCELED })
    expect(get).toHaveBeenCalledTimes(1)
    get.mockClear()
    const c2 = new AbortController(); c2.abort()
    await expect(waitForAiVideoTask('vid-1', { signal: c2.signal })).rejects.toMatchObject({ code: ERR.CANCELED })
    expect(get).not.toHaveBeenCalled()
  })

  it('单次查询失败立即抛出（不无限等待）；参数非法抛 MPE-01-001', async () => {
    get.mockRejectedValueOnce(new ApiException(ERR.DEPENDENCY, 'query down', 't'))
    await expect(waitForAiVideoTask('vid-1', { pollIntervalMs: 5, timeoutMs: 500 })).rejects.toMatchObject({ code: ERR.DEPENDENCY })
    expect(get).toHaveBeenCalledTimes(1)
    await expect(waitForAiVideoTask('  ')).rejects.toMatchObject({ code: ERR.PARAM })
    await expect(waitForAiVideoTask('v1', { pollIntervalMs: 0 })).rejects.toMatchObject({ code: ERR.PARAM })
    await expect(waitForAiVideoTask('v1', { timeoutMs: -1 })).rejects.toMatchObject({ code: ERR.PARAM })
    expect(get).toHaveBeenCalledTimes(1)
  })
})

afterEach(() => { post.mockReset(); get.mockReset() })
