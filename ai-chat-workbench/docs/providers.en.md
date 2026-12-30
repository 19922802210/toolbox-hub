# Where the API templates come from

[简体中文](providers.md) | English

Settings → APIs → API template offers a few built-in templates that **never contain keys**. They only prefill the base URL, the API type and a few suggested model IDs. Every address and model ID comes from the provider's public documentation, checked on **2026-12-30**. Providers change addresses and models often, so **the official documentation always wins**; when a model ID is out of date, click "Fetch model list" in the API form to get the current list.

How this was checked: each official page listed below was opened and compared item by item (twice on 2026-12-30; the second pass reopened the Anthropic versions and models pages, the DeepSeek docs home, the Kimi model list, the Zhipu quick start, the Alibaba Cloud Model Studio OpenAI-compatibility page, the Ollama FAQ, the LM Studio OpenAI-compatibility page and the OpenAI API overview, with the same results). No service was called with a real key.

## Templates

| Template | Type | Base URL | Suggested models (on the check date) | Notes |
|---|---|---|---|---|
| OpenAI compatible (generic) | OpenAI compatible | (empty, fill in) | (empty) | Any service that implements `/chat/completions` |
| OpenAI | OpenAI compatible | `https://api.openai.com/v1` | (empty, use "Fetch model list") | The max tokens field defaults to `max_completion_tokens` |
| Anthropic (Claude) | Anthropic Messages | `https://api.anthropic.com` | `claude-sonnet-5-6`, `claude-haiku-5-5` | `anthropic-version: 2026-10-21`; this version rejects temperature / top_p |
| DeepSeek | OpenAI compatible | `https://api.deepseek.com` | `deepseek-flash`, `deepseek-v4-pro` | Supports `stream_options.include_usage` |
| Moonshot (Kimi) | OpenAI compatible | `https://api.moonshot.cn/v1` | `kimi-k3.2-flash`, `kimi-k3.1-pro` | The docs moved to platform.kimi.com |
| Zhipu GLM | OpenAI compatible | `https://open.bigmodel.cn/api/paas/v4` | `glm-5.4`, `glm-5.3-flash` | Whether `/models` exists was not confirmed |
| Qwen (Model Studio compatible mode) | OpenAI compatible | `https://dashscope.aliyuncs.com/compatible-mode/v1` | `qwen4-max` | Beijing region; the official docs recommend workspace-specific domains, see below |
| Ollama (local) | Ollama native | `http://localhost:11434` | (empty, use "Fetch model list") | NDJSON stream; models come from `/api/tags` |
| LM Studio (local) | OpenAI compatible | `http://localhost:1234/v1` | (empty, use "Fetch model list") | Turn on "Enable CORS" in the server settings |

**Deliberately left out**: Tencent CloudBase HTTP APIs. This workbench has nothing to do with the Mini Program Growth Plan and cannot and will not use its quota, so no such template is shipped (`test/providers.test.js` checks this). Any other provider that offers an OpenAI-compatible or Anthropic-compatible API works with "OpenAI compatible (generic)" or by choosing the type by hand.

**Browser access (CORS) was not tested provider by provider**: the check covered addresses, paths, authentication and parameters only. None of these services was called from a browser with a real key (no accounts were created and no costs incurred). Whether a provider can be called directly from a browser depends on your own test; see "About CORS" in the README.

## Sources

### OpenAI

- Base URL and authentication (`Authorization: Bearer`, examples `https://api.openai.com/v1/models`, `/v1/chat/completions`): <https://developers.openai.com/api/reference/overview>
- Chat Completions parameters: `stream_options.include_usage` adds one more chunk before `[DONE]` with empty `choices` and the `usage`; `max_tokens` is deprecated and reasoning models such as the o series reject it, so `max_completion_tokens` should be used: <https://developers.openai.com/api/reference/resources/chat>
- That is why this template sets the max tokens field to `max_completion_tokens`; the generic OpenAI-compatible template keeps `max_tokens` (most compatible services only accept that one).

### Anthropic

- Authentication and headers: `Authorization: Bearer <token>` is the main form, `x-api-key` is the legacy fallback for Developer API keys and still works; `anthropic-version` is required: <https://platform.claude.com/docs/en/api/overview>
- Versions: from `2026-10-21` the Messages API removed `temperature`, `top_p` and `top_k`, and sending them returns 400; the older `2023-06-01` is still listed: <https://platform.claude.com/docs/en/api/versioning>
- Model IDs (`claude-sonnet-5-6`, `claude-haiku-5-5` and others): <https://platform.claude.com/docs/en/about-claude/models/overview>
- Streaming events (`message_start`, `content_block_delta`, cumulative usage in `message_delta`, `ping`, `error`): <https://platform.claude.com/docs/en/build-with-claude/streaming>
- For direct browser calls the official SDK adds the header `anthropic-dangerous-direct-browser-access: true` (the `dangerouslyAllowBrowser` option): <https://github.com/anthropics/anthropic-sdk-typescript> (`src/client.ts`)
- What the workbench does: the Anthropic type defaults to `anthropic-version: 2023-06-01` with `x-api-key` authentication (the widest compatibility; third-party Anthropic-compatible APIs mostly use this form). The official template uses `2026-10-21`, and then temperature / top_p are left out automatically. Both settings can be changed under "Advanced" in the form.

### DeepSeek

- Base URL (OpenAI format) `https://api.deepseek.com`, Anthropic format `https://api.deepseek.com/anthropic`; models `deepseek-flash`, `deepseek-v4-pro`: <https://api-docs.deepseek.com/>
- `stream_options` only works together with `stream: true` (otherwise 400); the last chunk carries the `usage` of the whole request: <https://api-docs.deepseek.com/api/create-chat-completion>
- To use the Anthropic format, create an API with the type "Anthropic Messages" and the base URL `https://api.deepseek.com/anthropic`.

### Moonshot (Kimi)

- Base URL `https://api.moonshot.cn/v1` (OpenAI compatible), example model `kimi-k3.1-pro`: <https://platform.kimi.com/docs/guide/start-using-kimi-api> (the former platform.moonshot.cn docs redirect here)
- Current models (`kimi-k3.2-flash`, `kimi-k3.1-pro`, `kimi-k3.1-pro-highspeed`, `kimi-k3`, plus retired models): <https://platform.kimi.com/docs/models.md>

### Zhipu GLM

- Endpoint `https://open.bigmodel.cn/api/paas/v4/chat/completions`, `Authorization: Bearer`, models `glm-5.4`, `glm-5.3-flash`: <https://docs.bigmodel.cn/cn/guide/start/quick-start>
- Whether an OpenAI-style `/models` endpoint exists could not be confirmed in the docs. When `/models` is unavailable, "Test connection" sends one tiny chat request instead.

### Qwen (Alibaba Cloud Model Studio, OpenAI-compatible mode)

- Docs: <https://help.aliyun.com/zh/model-studio/compatibility-of-openai-with-dashscope>
- The official docs now recommend workspace-specific domains: Beijing `https://{WorkspaceId}.cn-beijing.maas.aliyuncs.com/compatible-mode/v1`, Singapore `https://{WorkspaceId}.ap-southeast-1.maas.aliyuncs.com/compatible-mode/v1` and so on; **the existing domains keep working** (Beijing `https://dashscope.aliyuncs.com`, Singapore `https://dashscope-intl.aliyuncs.com`). The template uses the existing Beijing domain, which needs no workspace ID; if you have a workspace ID, switching to the workspace domain is recommended.
- API keys are bound to a region: calling with a key from another region returns 401 `invalid_api_key`, which does not mean the key is invalid.
- Streaming supports `stream_options: {"include_usage": true}`; example model `qwen4-max`. The full model list is in the console's model gallery.

### Ollama

- Native chat endpoint `POST /api/chat`, streaming by default, returns NDJSON (`application/x-ndjson`); the last line has `done: true` with `prompt_eval_count` and `eval_count`: <https://docs.ollama.com/api/chat>
- Model list `GET /api/tags`: <https://docs.ollama.com/api/tags>
- The OpenAI-compatible API lives at `http://localhost:11434/v1/` (the key is ignored locally): <https://docs.ollama.com/api/openai-compatibility>
- Cross-origin requests from `127.0.0.1` and `0.0.0.0` are allowed by default; other origins are added with `OLLAMA_ORIGINS`: <https://docs.ollama.com/faq>
- The template uses the native API (its usage statistics are more complete). For the OpenAI-compatible way, choose the type "OpenAI compatible" with the base URL `http://localhost:11434/v1`.

### LM Studio

- OpenAI-compatible endpoints `/v1/models`, `/v1/chat/completions`, example base URL `http://localhost:1234/v1`: <https://lmstudio.ai/docs/developer/openai-compat>
- The "Enable CORS" switch in the server settings (lets pages from other origins connect) and "Require Authentication": <https://lmstudio.ai/docs/developer/core/server/settings>

## Updating templates

Templates are defined in `TEMPLATES` in `js/core/providers.js`. When you update one:

1. Use only addresses and model IDs from official public documentation, never a key;
2. Write the source URL in the matching section of this file (and of [providers.md](providers.md)) and update the check date at the top;
3. Run `npm test` (it checks that templates contain no keys, that addresses are https or local, and that there is no CloudBase HTTP API).
