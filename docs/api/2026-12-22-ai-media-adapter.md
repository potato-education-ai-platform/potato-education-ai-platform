# 马铃薯教育 · AI 多模态 / 图片生成 / 视频生成 底层接口契约（前端 → 后端）

> 日期：2026-12-22 ｜ 状态：前端底层适配已完成（`web/src/api/aiMedia.ts` + `web/tests/unit/aiMedia.spec.ts`），**需后端实现**；本轮未接入任何页面 UI，不新增 mock resolver，不写后端代码。
> 读者：后端工程师。本文是后端实现 BFF 接口的契约；前端只调用本仓库后端 `/v1/ai/*`，**不直连 Agnes，不接触 Agnes Key，不在任何请求中传 `model` / `provider` / `baseUrl` / `apiKey`**。
> 现有 AI 配置 / 状态 / 用量 / 普通对话接口见 `backend/README.md` §6；多模态 / 生图 / 视频为新增能力，普通 `POST /v1/ai/chat` 行为不变。

## 1. 通用约定

- **路径**：全部经本仓库后端 `/v1/ai/*`（实际 URL = `VITE_API_BASE_URL`（默认 `/api`）+ 路径）；浏览器不访问 `apihub.agnes-ai.com`。
- **响应包**：统一 MPE 包装 `{ code: "MPE-00-000", message: "ok", traceId: "...", data: {...} }`；错误也必须返回统一包，错误码沿用 `backend/README.md` §1.3 与 `web/src/api/http.ts` 的 `ERR`（`MPE-01-001` 参数、`MPE-02-001/002` 权限/未登录、`MPE-03-002` 配额、`MPE-04-001/002` 上游依赖/降级、`MPE-05-002` 超时、`MPE-05-003` 取消、`MPE-05-004` 未配置）。
- **鉴权**：登录 Cookie（`credentials: 'include'`，`HttpOnly; Secure; SameSite=Lax`），按会话角色授权（student / teacher / parent / admin）；不信任请求体里的 `role`。所有生成任务按用户归属校验，禁止读取/轮询他人任务。
- **幂等键**：写接口（`POST /v1/ai/chat`、`POST /v1/ai/images`、`POST /v1/ai/videos`）带 `Idempotency-Key` 请求头；前端每次新操作生成新键（`ai-chat-media-*` / `ai-image-*` / `ai-video-*`），同一次操作重试复用同一键。后端按用户+路径+键去重；**视频创建尤其必须去重，避免重复提交付费任务**。
- **超时与重试约定（前端已固化）**：

| 调用 | 端点 | 默认超时 | 说明 |
| --- | --- | --- | --- |
| 多模态对话 | `POST /v1/ai/chat` | 60s | `AI_CHAT_MEDIA_TIMEOUT_MS` |
| 图片生成 | `POST /v1/ai/images` | 120s | `AI_IMAGE_TIMEOUT_MS` |
| 视频创建 | `POST /v1/ai/videos` | 60s | `AI_VIDEO_CREATE_TIMEOUT_MS`；客户端重试必须复用同一 Idempotency-Key |
| 单次视频查询 | `GET /v1/ai/videos/{videoId}` | 30s | `AI_VIDEO_QUERY_TIMEOUT_MS` |
| 视频等待轮询 | `waitForAiVideoTask` | 总 15 分钟 / 每 2s | `AI_VIDEO_WAIT_TIMEOUT_MS` / `AI_VIDEO_POLL_INTERVAL_MS`；**超时不等于失败**，前端停止本次等待，不重新提交创建 |

- **模型与密钥**：模型选型、能力差异、默认模型、降级模型、Agnes API Key 全部由后端配置与保管；前端请求 / 查询只传业务字段，不传 `model`、`provider`、`baseUrl`、`apiKey`。响应可带 `model` 供展示/排障。
- **安全边界**：图片/视频/音频入参可为公网可达 URL 或 Data URI；后端必须校验 MIME/魔数、大小、数量、时长、URL 可达性与 SSRF（禁止内网/环回/元数据地址）、内容安全与未成年人保护；不把 Agnes Key、上游原始错误体/堆栈/签名 URL 直接透给浏览器；日志脱敏。
- **输入媒体限制（建议后端强制，超限返回 `MPE-01-001` 或 `MPE-03-001`）**：`images` 每请求建议 ≤ 8 张、单张 ≤ 10MB；`videos`（对话）建议 ≤ 1 段、≤ 100MB；`audios` ≤ 3 段、每段 ≤ 20MB；Data URI 总请求体建议 ≤ 25MB（网关限制）；超过前端单次请求内存/超时能力时返回明确错误，不静默截断。

## 2. 端点契约

### 2.1 `POST /v1/ai/chat`（多模态扩展）

请求体：
```json
{
  "role": "student",
  "text": "请分析这张图和这段视频",
  "skill": "socratic",
  "history": [{ "role": "user", "content": "上一轮问题" }, { "role": "assistant", "content": "上一轮回答" }],
  "images": ["https://cdn.example.com/a.png", "data:image/png;base64,iVBORw0..."],
  "videos": ["https://cdn.example.com/demo.mp4"]
}
```

- `role`、`text`、`skill?`、`history?` 与原 `/v1/ai/chat` 一致；`history` 由前端截取最近 10 条。
- 新增 `images?: string[]`、`videos?: string[]`（非空字符串数组，URL 或 Data URI）；无媒体时字段省略。`text` 可为空字符串，但 `text` 与 `images`/`videos` 至少提供一项（前端已校验纯空输入不发请求）。
- 响应 `data` 沿用现有 `AiChatResult`：`{ mode: 'ok'|'not-configured'|'disabled'|'quota-exceeded'|'timeout'|'canceled'|'error', reply?: string, remaining?: number|null, message?: string, simulated?: boolean }`；`mode=ok` 时必须有非空 `reply`。真实后端不返回 `simulated: true`。HTTP 超时 / 取消 / 配额 / 未配置仍按 `aiConfig.ts` 同一分类映射为 mode（前端不抛未捕获异常）。
- 后端负责把 `images`/`videos` 映射为厂商消息内容（见 §3.1）；不支持的多模态类型或超限返回统一错误包（或 `mode: 'error'` + 可读 `message`）。

### 2.2 `POST /v1/ai/images`（图片生成 / 图生图）

请求体（严格白名单）：
```json
{
  "prompt": "一只在窗边的橘猫",
  "size": "2K",
  "ratio": "16:9",
  "images": ["https://cdn.example.com/ref.png"],
  "returnBase64": false
}
```

| 字段 | 必填 | 类型 / 取值 | 说明 |
| --- | --- | --- | --- |
| `prompt` | 是 | 非空字符串 | 图片描述 |
| `size` | 是 | `'1K' \| '2K' \| '3K' \| '4K'` | 分辨率档位 |
| `ratio` | 否 | `'1:1' \| '3:4' \| '4:3' \| '16:9' \| '9:16' \| '2:3' \| '3:2' \| '21:9'` | 画幅 |
| `images` | 否 | `string[]` | 图生图 / 多图参考（公网 URL 或 Data URI Base64） |
| `returnBase64` | 否 | `boolean` | 为 true 时希望返回 `b64_json`（文生图场景） |

响应 `data`（契约标准）：
```json
{
  "images": [
    { "url": "https://files.example.com/out-1.png", "revisedPrompt": "窗边的橘猫" },
    { "b64_json": "iVBORw0KGgo..." }
  ],
  "created": 1766380000
}
```

- `images` 至少 1 项；每项含 `url` 或 `b64_json` 其一（可同时含 `revisedPrompt`）。`created` 为 Unix 秒（可选）。真实构建不应返回 `simulated`。
- 前端归一化兼容读取 Agnes 风格 `{ data: [{ url, b64_json, revised_prompt }], created }`（或直接数组），但**后端契约以 `images` 为准**。
- 错误：上游失败 / 内容审核 / 超时 / 配额分别映射为 `MPE-04-001` / `MPE-03-001` / `MPE-05-002` / `MPE-03-002`；前端抛出 `ApiException`（`userMessage` 可展示）。

### 2.3 `POST /v1/ai/videos`（创建视频任务）

请求体（严格白名单；camelCase）：
```json
{
  "prompt": "海边日落延时",
  "mode": "reference",
  "seconds": "8",
  "size": "1080P",
  "aspectRatio": "16:9",
  "seed": 42,
  "firstFrame": "https://cdn.example.com/first.png",
  "lastFrame": "https://cdn.example.com/last.png",
  "images": ["https://cdn.example.com/ref1.png"],
  "audios": ["https://cdn.example.com/ref.mp3"],
  "videos": [{ "url": "https://cdn.example.com/ref.mp4", "startSeconds": 1.5, "requireAudio": true }]
}
```

| 字段 | 必填 | 类型 / 说明 |
| --- | --- | --- |
| `prompt` | 是 | 非空字符串 |
| `mode` | 是 | `'text' \| 'keyframe' \| 'reference'` |
| `seconds` | 否 | 字符串 `'4'`–`'12'` |
| `size` | 否 | `'720P' \| '1080P' \| '1K' \| '2K'` |
| `aspectRatio` | 否 | 非空字符串（如 `'16:9'`），按模型支持 |
| `seed` | 否 | 非负整数 |
| `firstFrame` / `lastFrame` | 否 | 图片 URL / Data URI；`keyframe` 模式使用 |
| `images` / `audios` | 否 | `string[]`，URL / Data URI；`reference` 模式使用 |
| `videos` | 否 | `{ url, startSeconds?, requireAudio? }[]`，URL；`reference` 模式使用 |

响应 `data`：统一任务对象（见 §2.5），至少含 `videoId`；创建应尽快返回（异步生成），不要在创建请求内等待视频完成。**创建超时/失败后重试必须带同一 Idempotency-Key；后端必须按幂等键去重，绝不重复提交付费任务。**

### 2.4 `GET /v1/ai/videos/{videoId}`（查询视频任务）

- 路径参数仅 `videoId`（前端 `encodeURIComponent`）；**不传 `model`、`provider` 等查询参数**。
- 后端根据 `videoId` 查自己保存的任务映射（含厂商 `model_name`），再向厂商查询；校验当前登录用户归属。
- 响应 `data`：统一任务对象（§2.5）；**任务未结束时也返回 200 + 当前状态**，不要用 HTTP 超时表达任务未完成。

### 2.5 统一视频任务对象

```json
{
  "taskId": "task_abc123",
  "videoId": "vid_xyz789",
  "status": "in_progress",
  "progress": 45,
  "url": null,
  "error": null,
  "model": "后端配置的模型名（可选）",
  "seconds": "8",
  "size": "1080P"
}
```

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `taskId?` | string | 后端内部任务 ID（可选） |
| `videoId` | string | **必填**，后续查询用（后端生成的稳定 ID；不要只回传厂商原始 ID 而无法反查模型） |
| `status` | `'queued' \| 'in_progress' \| 'completed' \| 'failed'` | 前端只认这四种（兼容读取 pending/processing/succeeded 等别名并归一化，但契约要求返回标准四值） |
| `progress` | number（0–100） | 进度百分比；缺失时前端 completed 按 100、其他按 0 |
| `url?` | string \| null | `completed` 时必填（可访问的视频地址）；其他状态 null |
| `error?` | string \| null | `failed` 时填写可读原因（脱敏，不泄漏上游内部细节/密钥） |
| `model?` / `seconds?` / `size?` | string | 可选，回显给前端 |
| `simulated?` | boolean | 仅演示 mock 使用，真实后端不返回 |

前端轮询行为（`waitForAiVideoTask`）：默认立即查一次，之后每 2s 一次；`completed` 返回任务，`failed` 抛 `AiVideoTaskFailedError`（带 `task`），整体 15 分钟超时抛 `MPE-05-002`，`AbortSignal` 取消抛 `MPE-05-003`；单次查询失败立即抛出。**等待超时不代表任务失败，也不要因此重新创建任务**；调用方保留 `videoId` 稍后重查即可。

## 3. Agnes AI 映射参考（仅后端参考）

> 后端已决定使用 Agnes AI：base URL `https://apihub.agnes-ai.com/v1`，宿主根 `https://apihub.agnes-ai.com`。以下为映射参考；**具体模型由后端工程师配置/选型，本文与前端代码均不写死模型名**（示例中的 `<LLM_MODEL>` / `<IMAGE_MODEL>` / `<VIDEO_MODEL>` 由后端配置）。Agnes Key 只存在后端环境变量/密钥管理，绝不下发前端。

### 3.1 LLM / 多模态对话映射

- 端点：`POST {AGNES_BASE}/chat/completions`（OpenAI 兼容；`{AGNES_BASE}` = `https://apihub.agnes-ai.com/v1`）。
- 请求：`{ model: <LLM_MODEL>, messages: [...], ... }`；`messages[].content` 可为字符串或内容数组：
  - 文本：`{ "type": "text", "text": "..." }`
  - 图片：`{ "type": "image_url", "image_url": { "url": "https://公网可达/..." } }`（公网 URL；Data URI 请后端验证是否支持，必要时转存为可访问 URL）
  - 视频：`{ "type": "video_url", "video_url": { "url": "..." } }`（官方已验证 MP4 Data URI 可用；公网 URL 可用性由后端验证）
- 响应：取 `choices[0].message.content`（字符串）作为 `reply`；其它字段按需映射 `remaining`（若后端有配额）。
- 后端把我们的 `images` / `videos` 转为对应 content 块；`history` 转为历史 messages；`skill` 可作为 system prompt 或附加指令（后端决定）。
- 超时/取消：后端为上游设置超时、失败映射 `MPE-04-001` / `MPE-05-002`，不把上游原始错误体透给前端。

### 3.2 图片生成映射

- 端点：`POST {AGNES_BASE}/images/generations`。
- 必填：`model`（后端配置）、`prompt`、`size`；`size` 取值 1K–4K + `ratio`（按 Agnes 支持）。
- 图生图 / 多图参考：`extra_body.image`（数组，公网 URL 或 Data URI Base64）。
- 输出格式：`extra_body.response_format: 'url' | 'b64_json'`；文生图需要 Base64 时使用顶层 `return_base64: true`。
- 响应：取 `data[0].url` 或 `data[0].b64_json`（及可选 `revised_prompt`），归一化为我们 `data.images[]`。
- 映射表：

| 前端字段 | Agnes 字段 | 说明 |
| --- | --- | --- |
| `prompt` | `prompt` | — |
| `size` | `size` | `'1K'..'4K'` |
| `ratio` | `ratio` | 按 Agnes 传参 |
| `images` | `extra_body.image` | 数组；文生图时不传 |
| `returnBase64` | `extra_body.response_format='b64_json'` 或顶层 `return_base64: true`（文生图） | 后端按 Agnes 文档选择 |
| 响应 `data[].url/b64_json/revised_prompt` | `data.images[].url / b64_json / revisedPrompt` | 归一化 |

### 3.3 视频生成映射

- 创建：`POST {AGNES_BASE}/videos`；必填 `model`（后端配置）、`prompt`、`mode`；`seconds` 为字符串 `'4'`–`'12'`；`size` / `aspect_ratio` 按所选模型能力（例如 2.5 支持 720P/1080P/1K/2K；2.5-flash 仅 720P 且不支持 reference 视频输入；其他模型能力以后端配置为准）。
- `mode=keyframe` 使用 `first_frame` / `last_frame`；`mode=reference` 使用 `images` / `audios` / `videos`（公网可达 URL；`videos[]` 用 `url` 字段，**不要用旧的 `video_url` 等旧字段**）；`mode=text` 只传 prompt/参数。
- 创建响应含 `video_id`；后端生成并返回自己的 `videoId`，同时**保存 `videoId → model_name / 用户 / 任务元数据` 映射**（供查询与鉴权）。
- 轮询（关键）：必须在**宿主根**调用 `GET https://apihub.agnes-ai.com/agnesapi?video_id=<id>&model_name=<model>`（**不在 `/v1` 下**；`keyframe` / `reference` 必须带 `model_name`）。模型名由后端从保存的映射取出，前端查询只传 `videoId`。
- 终止状态：`completed` / `failed`；`completed` 取顶层 `url`；`failed` 取错误信息；中间状态映射为 `queued` / `in_progress`，进度按 0–100 归一化（缺失按 §2.5 默认）。
- **视频任务耗时长，轮询超时不等于失败；不要重复提交付费任务**；创建接口必须幂等去重（同 Idempotency-Key 返回同一任务）。

| 前端字段 | Agnes 字段 | 说明 |
| --- | --- | --- |
| `prompt` / `mode` / `seconds` / `size` / `seed` | 同名（`seconds` 字符串） | — |
| `aspectRatio` | `aspect_ratio` | — |
| `firstFrame` / `lastFrame` | `first_frame` / `last_frame` | `keyframe` |
| `images` / `audios` | `images` / `audios` | `reference` |
| `videos[].url` / `startSeconds` / `requireAudio` | `videos[].url` / `start_seconds` / `require_audio` | 不要用旧 `video_url` 形态 |
| 轮询入参 `videoId` | `video_id` + `model_name`（后端映射） | 宿主根 `/agnesapi`，非 `/v1` |
| 响应 `video_id` / `url` / 状态 | 任务对象 `videoId` / `url` / `status` | 归一化 |

### 3.4 最小映射示例（仅示意，模型为后端配置占位）

```jsonc
// 1) 我们：POST /v1/ai/chat  { role, text, images:[url], videos:[url] }
//    → Agnes：POST {AGNES_BASE}/chat/completions
//      { model: <LLM_MODEL>, messages: [{ role: "user", content: [
//        { type: "text", text }, { type: "image_url", image_url: { url: images[0] } }
//      ] }] }

// 2) 我们：POST /v1/ai/images { prompt, size, ratio, images, returnBase64 }
//    → Agnes：POST {AGNES_BASE}/images/generations
//      { model: <IMAGE_MODEL>, prompt, size, ratio, extra_body: { image: images, response_format: "url" } }

// 3) 我们：POST /v1/ai/videos { prompt, mode:'keyframe', firstFrame, seconds:'8' }
//    → Agnes：POST {AGNES_BASE}/videos
//      { model: <VIDEO_MODEL>, prompt, mode: "keyframe", first_frame: firstFrame, seconds: "8" }
//    → 返回 video_id；后端保存 { videoId → model_name: <VIDEO_MODEL> }
//    → 我们：GET /v1/ai/videos/{videoId} → Agnes：GET https://apihub.agnes-ai.com/agnesapi?video_id=<id>&model_name=<model>
```

## 4. 错误码与失败处理

| 场景 | 后端返回 | 前端表现 |
| --- | --- | --- |
| 参数缺失/格式/超限 | `MPE-01-001`（400/422） | `generateAiImages` / `createAiVideo` / `getAiVideoTask` 抛 `ApiException`；`aiChatWithMedia` 转为 `mode=error` |
| 未登录 / 越权 | `MPE-02-002` / `MPE-02-001`（401/403） | 抛 `ApiException`（chat 归 `mode=error`）；401 触发全局过期跳转 |
| 配额 / 业务拒绝（内容审核等） | `MPE-03-002` / `MPE-03-001` | 同上；`userMessage` 可展示 |
| 上游依赖失败 / 降级 | `MPE-04-001` / `MPE-04-002`（502/503） | 同上 |
| 上游超时 | `MPE-05-002`（504） | 同上；视频轮询会继续直到整体超时 |
| AI 未配置 | `MPE-05-004` | chat → `mode=not-configured`；生图/视频抛 `ApiException` |
| 视频任务失败 | 查询响应 `status:'failed'` + `error` | `waitForAiVideoTask` 抛 `AiVideoTaskFailedError`（`task` 附带快照） |
| 视频等待超时 | 前端内部控制 | 抛 `ApiException(MPE-05-002)`；不重新创建任务 |

## 5. 前端实现与测试

- 适配模块：`web/src/api/aiMedia.ts`（类型化导出：`aiChatWithMedia`、`generateAiImages`、`createAiVideo`、`getAiVideoTask`、`waitForAiVideoTask`；常量与类型见文件头部）。
- 单测：`web/tests/unit/aiMedia.spec.ts`（路径/请求体白名单/不泄漏 `model|provider|baseUrl|apiKey`/归一化/校验/轮询终止/超时/取消/兼容 Agnes 风格响应；不访问真实网络）。
- 本轮无页面引用该模块；不新增 mock resolver，不改 `aiConfig.ts` / `useChat.ts` / `mockAi.ts`；Rollup 可 tree-shake，交付构建哈希应保持不变（由验证记录确认）。
- 后端实现后可用 `generateAiImages` / `createAiVideo` / `waitForAiVideoTask` 直接接入后续 UI；前端只发业务字段。

## 6. 待后端确认

1. 实际模型选型与各模型能力（LLM 是否支持 video_url；生图 size/ratio 组合；视频各模型 seconds/size/aspect_ratio/audio/reference 限制）；后端配置化，不要把模型写死为唯一值。
2. 输入媒体限制最终值（数量、字节、时长、Data URI 上限）与超限错误码；公共 URL 的 SSRF 白名单/下载转存策略。
3. 视频 `progress` 的取值来源（厂商无进度时可按状态给 0 / 50 / 100）与轮询上游限频策略。
4. 生成文件（图片/视频/音频参考）的存储、有效期、鉴权访问与清理策略。
5. 配额与计费口径（图片按张、视频按秒/次、多模态按 token 或次数）及 `/v1/ai/usage` 是否纳入。

---

*2026-12-22 前端提供；`backend/README.md` §6.3 已加入摘要与指引。任何与后端实现不一致处，以联调时双方修订后的本文档为准。*
