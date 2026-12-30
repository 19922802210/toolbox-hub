# 接口模板来源

简体中文 | [English](providers.en.md)

工作台在「设置 → 接口 → 接口模板」里内置了几个**不含 Key** 的模板，只是帮你预填 Base URL、接口类型和几个建议的模型名。模板里的地址和模型名都来自各家官方公开文档，核对日期 **2026-12-30**。服务商经常调整地址和模型，**以官方文档为准**；模型名过期时，在接口表单里点「获取模型列表」即可拿到最新列表。

核对方式：直接打开下文列出的官方页面逐项比对（2026-12-30 先后核对两次，第二次重新打开了 Anthropic 版本与模型页、DeepSeek 首页、Kimi 模型列表、智谱快速开始、百炼 OpenAI 兼容说明、Ollama FAQ、LM Studio OpenAI 兼容说明、OpenAI API 总览，结论与本文一致）。没有用真实 Key 调用任何服务。

## 模板一览

| 模板 | 类型 | Base URL | 建议模型（核对日） | 说明 |
|---|---|---|---|---|
| OpenAI 兼容（通用） | OpenAI 兼容 | （空，自己填） | （空） | 任何实现了 `/chat/completions` 的服务 |
| OpenAI | OpenAI 兼容 | `https://api.openai.com/v1` | （空，用「获取模型列表」） | `max tokens` 字段默认用 `max_completion_tokens` |
| Anthropic (Claude) | Anthropic Messages | `https://api.anthropic.com` | `claude-sonnet-5-6`、`claude-haiku-5-5` | `anthropic-version: 2026-10-21`，该版本不接受 temperature / top_p |
| DeepSeek | OpenAI 兼容 | `https://api.deepseek.com` | `deepseek-flash`、`deepseek-v4-pro` | 支持 `stream_options.include_usage` |
| Moonshot（Kimi） | OpenAI 兼容 | `https://api.moonshot.cn/v1` | `kimi-k3.2-flash`、`kimi-k3.1-pro` | 文档站已迁到 platform.kimi.com |
| 智谱 GLM | OpenAI 兼容 | `https://open.bigmodel.cn/api/paas/v4` | `glm-5.4`、`glm-5.3-flash` | 未核实是否提供 `/models` |
| 通义千问（百炼兼容模式） | OpenAI 兼容 | `https://dashscope.aliyuncs.com/compatible-mode/v1` | `qwen4-max` | 北京地域；官方建议改用业务空间专属域名，见下文 |
| Ollama 本机 | Ollama 原生 | `http://localhost:11434` | （空，用「获取模型列表」） | NDJSON 流，模型列表来自 `/api/tags` |
| LM Studio 本机 | OpenAI 兼容 | `http://localhost:1234/v1` | （空，用「获取模型列表」） | 需要在服务器设置里打开「Enable CORS」 |

**刻意没有放的**：腾讯云开发（CloudBase）的 HTTP API。本工作台与小程序成长计划无关，不能也不会使用成长计划额度，所以不预置这类接口（单测 `test/providers.test.js` 会检查）。其他服务商只要提供 OpenAI 兼容或 Anthropic 兼容接口，用「OpenAI 兼容（通用）」或手动选类型即可。

**跨域（CORS）没有逐家实测**：核对时只确认了地址、路径、认证方式和参数，没有用真实 Key 在浏览器里调用这些服务（不注册账号、不产生费用）。能否在浏览器里直接调用以你实际测试为准，见 README 的「跨域（CORS）说明」。

## 逐项来源

### OpenAI

- Base URL 与认证（`Authorization: Bearer`，示例 `https://api.openai.com/v1/models`、`/v1/chat/completions`）：<https://developers.openai.com/api/reference/overview>
- Chat Completions 参数：`stream_options.include_usage` 会在 `[DONE]` 前多发一个 `choices` 为空、带 `usage` 的块；`max_tokens` 已弃用，o 系列等推理模型会拒绝它，应改用 `max_completion_tokens`：<https://developers.openai.com/api/reference/resources/chat>
- 模板因此把「max tokens 字段名」设为 `max_completion_tokens`；通用 OpenAI 兼容模板仍用 `max_tokens`（大多数兼容服务只认这个）。

### Anthropic

- 认证与请求头：`Authorization: Bearer <token>` 为主，`x-api-key` 是 Developer API Key 的旧写法（legacy fallback），仍然可用；必须带 `anthropic-version`：<https://platform.claude.com/docs/en/api/overview>
- 版本：`2026-10-21` 起 Messages API 移除了 `temperature`、`top_p`、`top_k`，发送会返回 400；旧版本 `2023-06-01` 仍在版本列表里：<https://platform.claude.com/docs/en/api/versioning>
- 模型 ID（`claude-sonnet-5-6`、`claude-haiku-5-5` 等）：<https://platform.claude.com/docs/en/about-claude/models/overview>
- 流式事件（`message_start`、`content_block_delta`、`message_delta` 的用量是累计值、`ping`、`error`）：<https://platform.claude.com/docs/en/build-with-claude/streaming>
- 浏览器直连时官方 SDK 会加请求头 `anthropic-dangerous-direct-browser-access: true`（`dangerouslyAllowBrowser` 选项）：<https://github.com/anthropics/anthropic-sdk-typescript>（`src/client.ts`）
- 工作台的处理：Anthropic 类型默认 `anthropic-version: 2023-06-01`、认证用 `x-api-key`（兼容面最广，第三方 Anthropic 兼容接口也多用这个写法）；官方模板用 `2026-10-21`，此时自动不发送 temperature / top_p。两项都可以在表单「高级设置」里改。

### DeepSeek

- Base URL（OpenAI 格式）`https://api.deepseek.com`，Anthropic 格式 `https://api.deepseek.com/anthropic`；模型 `deepseek-flash`、`deepseek-v4-pro`：<https://api-docs.deepseek.com/>
- `stream_options` 只能和 `stream: true` 一起用，否则返回 400；最后一个块带整次请求的 `usage`：<https://api-docs.deepseek.com/api/create-chat-completion>
- 想走 Anthropic 格式：新建接口时类型选「Anthropic Messages」，Base URL 填 `https://api.deepseek.com/anthropic`。

### Moonshot（Kimi）

- Base URL `https://api.moonshot.cn/v1`（OpenAI 兼容），示例模型 `kimi-k3.1-pro`：<https://platform.kimi.com/docs/guide/start-using-kimi-api>（原 platform.moonshot.cn 的文档已跳转到这里）
- 当前模型列表（`kimi-k3.2-flash`、`kimi-k3.1-pro`、`kimi-k3.1-pro-highspeed`、`kimi-k3`，以及已下线模型）：<https://platform.kimi.com/docs/models.md>

### 智谱 GLM

- 接口地址 `https://open.bigmodel.cn/api/paas/v4/chat/completions`、`Authorization: Bearer`、模型 `glm-5.4`、`glm-5.3-flash`：<https://docs.bigmodel.cn/cn/guide/start/quick-start>
- 是否提供 OpenAI 风格的 `/models` 没有在文档里核实到。工作台的「测试连接」在 `/models` 不可用时会改发一个极小的聊天请求确认。

### 通义千问（阿里云百炼，OpenAI 兼容模式）

- 文档：<https://help.aliyun.com/zh/model-studio/compatibility-of-openai-with-dashscope>
- 官方现在推荐业务空间专属域名：北京 `https://{WorkspaceId}.cn-beijing.maas.aliyuncs.com/compatible-mode/v1`、新加坡 `https://{WorkspaceId}.ap-southeast-1.maas.aliyuncs.com/compatible-mode/v1` 等；**现有域名仍可正常使用**（北京 `https://dashscope.aliyuncs.com`，新加坡 `https://dashscope-intl.aliyuncs.com`）。模板用的是不需要业务空间 ID 的北京现有域名，有业务空间 ID 时建议改成专属域名。
- API Key 按地域绑定：用其他地域的 Key 调用会返回 401 `invalid_api_key`，这不是 Key 失效。
- 流式时支持 `stream_options: {"include_usage": true}`；示例模型 `qwen4-max`。完整模型以控制台「模型广场」为准。

### Ollama

- 原生聊天接口 `POST /api/chat`，默认流式，返回 NDJSON（`application/x-ndjson`），最后一行 `done: true` 带 `prompt_eval_count`、`eval_count`：<https://docs.ollama.com/api/chat>
- 模型列表 `GET /api/tags`：<https://docs.ollama.com/api/tags>
- OpenAI 兼容接口在 `http://localhost:11434/v1/`（本机使用时 Key 会被忽略）：<https://docs.ollama.com/api/openai-compatibility>
- 跨域：默认允许来自 `127.0.0.1` 和 `0.0.0.0` 的跨域请求，其他来源用 `OLLAMA_ORIGINS` 增加：<https://docs.ollama.com/faq>
- 工作台模板用原生接口（用量统计更完整）；想用 OpenAI 兼容方式，类型选「OpenAI 兼容」、Base URL 填 `http://localhost:11434/v1`。

### LM Studio

- OpenAI 兼容接口：`/v1/models`、`/v1/chat/completions`，示例 Base URL `http://localhost:1234/v1`：<https://lmstudio.ai/docs/developer/openai-compat>
- 服务器设置里的「Enable CORS」开关（允许其他来源的网页访问）和「Require Authentication」：<https://lmstudio.ai/docs/developer/core/server/settings>

## 更新模板

模板定义在 `js/core/providers.js` 的 `TEMPLATES`。更新时请：

1. 只用官方公开文档里的地址和模型名，不放任何 Key；
2. 在本文件（以及英文版 [providers.en.md](providers.en.md)）对应小节写明来源 URL，并更新顶部的核对日期；
3. 运行 `npm test`（会检查模板不含 Key、地址是 https 或本机、没有云开发 HTTP API）。
