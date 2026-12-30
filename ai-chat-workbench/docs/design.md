# 设计说明

简体中文 | [English](design.en.md)

本文说明 AI 聊天工作台的代码结构、数据结构、流式解析、并排对比的调度、Markdown 渲染与转义策略，以及几处取舍。面向想改代码或排查问题的开发者。接口模板的来源见 [providers.md](providers.md)。

## 1. 结构

```
ai-chat-workbench/
├── index.html              入口：CSP、静态骨架、按顺序加载经典脚本（不用 ES 模块，双击即可运行）
├── css/app.css             设计 token（颜色、圆角、阴影、间距、字号）+ 部件 + 视图 + 响应式
├── js/core/                纯逻辑（UMD，浏览器挂在 AIWBCore，Node 里 require），不碰 DOM 和浏览器存储
│   ├── util.js             转义、ID、格式化、Key 掩码、CSP 放行判断
│   ├── sse.js              SSE / NDJSON 增量解析
│   ├── providers.js        接口类型、模板、地址规范化、请求构造、响应与流式事件解码
│   ├── errors.js           错误分类（HTTP、网络、流内错误）
│   ├── tokens.js           Token 粗估、上下文裁剪
│   ├── markdown.js         安全 Markdown 渲染
│   ├── storage.js          数据结构、版本迁移、备份 / 配置文件校验、密钥拆分
│   ├── compare.js          并排对比的数据操作与统计
│   ├── exporter.js         Markdown / HTML 导出
│   ├── demo.js             演示模型与模拟流式
│   └── client.js           浏览器直连接口：流式读取、超时、停止、降级、测试连接
├── js/i18n/                zh-CN.js、en.js 两个语言包（key 一一对应）
├── js/ui/                  界面：boot（主题防闪烁）、icons、i18n 运行时、persist（存储读写）、dom（委托 / 对话框 / 菜单）、
│                           app（状态 / 顶栏 / 侧边栏 / 启动）、runner（生成调度）、chat、compare、settings
├── scripts/                e2e.js（浏览器冒烟）、fake-server.js（本地假接口）、serve.js（本地静态服务器）
└── test/                   node:test 单测
```

界面代码通过 `window.AIWB` 共享状态，所有可点元素用 `data-action` 声明、在 `AIWB.act()` 里注册处理函数，表单控件用 `data-change` / `data-input`，表单用 `data-submit`。这样「每个按钮都有真实功能」可以被静态检查（`test/static.test.js`）和运行时检查（e2e 在每个界面遍历 DOM）同时保证。

## 2. 数据结构（schema v1）

| 存储位置 | 键 | 内容 |
|---|---|---|
| localStorage | `aiwb.prefs` | `{v, theme: system/light/dark, lang: zh-CN/en, sidebarTab}`，启动时同步读，避免主题闪烁 |
| localStorage | `aiwb.settings` | `{v, providers[], presets[], defaults, ui}`，**不含 Key** |
| localStorage / sessionStorage | `aiwb.secrets` | `{[providerId]: {key, headers: {名称: 值}}}`，按每个接口的「Key 保存方式」分开存 |
| IndexedDB `ai-chat-workbench` / `records` | `conv:<id>`、`cmp:<id>` | 每个会话、每条对比记录一条；IndexedDB 不可用时退到 localStorage 的 `aiwb.rec.*`，再不行只存内存 |

接口（provider）：`id, name, type(openai|anthropic|ollama), baseUrl, models[], enabled, keyPersist(local|session), headers[{name,value}], timeoutSec, params{temperature,topP,maxTokens}, stream, streamUsage, maxTokensField, anthropicVersion, authScheme(x-api-key|bearer), templateId, createdAt, updatedAt`。运行时对象上会带 `key`，保存前由 `splitSecrets()` 拆出去；名字里带 key / token / auth / secret 等字样的请求头的值也一起拆出去。

会话：`id, title, pinned, createdAt, updatedAt, modelKey(接口ID::模型名), params, presetId(''=不用 | 'custom' | 预设ID), systemPrompt(自定义时), contextLimit, contextTokenLimit, messages[]`。

消息：`id, role(user|assistant), content, createdAt`；助手消息另有 `status(done|stopped|error|streaming), reasoning, model{providerId,providerName,model,type}, params, systemPrompt（发送时的快照）, stats{ttftMs,totalMs,chars,usage{input,output,total},usageEstimated,finishReason,streamed,fellBack}, error{kind,status,detail}, demo, interrupted`。

对比记录：`id, title, pinned, createdAt, updatedAt, presetId, systemPrompt, contextLimit, columns[]`，每栏 `id, modelKey, params, messages[], rating(0~5), best, width(fr)`。每栏有自己的消息线程，所以「只追问某一栏」不会打乱其他栏。

预设：`id, builtin('general'|...|''), name, content`。内置预设的 name / content 为空时从语言包取，所以切换语言后内置预设跟着变；用户改过之后保存为具体文字。

### 版本与迁移

- 所有结构带 `v`。`migrateSettings()` 按版本逐级升级：当前只有 v0 → v1（v0 = 没有版本号的手写数据或配置文件：`baseURL` / `base_url`、`apiKey` / `api_key`、逗号分隔的 `models` 等写法都会被识别）。
- 读到**更新版本**的数据（`v` 大于当前）时拒绝解析，不覆盖：设置走下面的「另存 + 默认设置」；单条会话 / 对比记录跳过并计入「无法读取」，原数据留在存储里（如果按当前版本规范化后再写回去，会丢掉新版本的字段）。
- 设置损坏或来自更新版本时：原始字符串另存到 `aiwb.settings.broken`（已存在就加时间戳后缀），然后用默认设置继续，并显示提示条。
- 会话 / 对比记录逐条校验，损坏的跳过并计数，**原数据留在存储里不动**；只有「清除全部数据」会删掉它们。
- 保存时还在生成中的消息（页面被关掉）在下次读取时标记为「已中断」。

### 写入

`persist.js` 对记录写入做节流：同一条记录频繁变化（流式输出时每秒几十次）时，最多每 800ms 合并写一次；页面隐藏 / 关闭前立即写。写失败（例如写满）时把这批记录放回队列、显示「存储空间已满」提示，下次变化时再试，内存里的数据不受影响。

### 备份与配置文件

- 备份（`kind: ai-chat-workbench-backup`）：`{schemaVersion, appVersion, exportedAt, includesKeys, data: {settings, prefs, conversations, compares, secrets?}}`。默认 `includesKeys: false`、没有 `secrets`；用户勾选并二次确认后才放入 `secrets`。
- 导入前 `validateBackup()` 检查类型、版本、各部分的结构；不通过时不返回数据、不动现有数据。不含 Key 的备份里如果夹带了 Key，会被忽略并提示。
- 合并：接口、预设按 ID 合并（备份覆盖配置，备份没有 Key 时保留本机的 Key）；会话、对比按 ID 合并，保留 `updatedAt` 较晚的版本。`mergeImport()` 同时返回 `changed`（新增和被更新的记录），界面只把这些写进存储；比本机旧的备份记录不写，否则刷新后会覆盖本机较新的版本（有单测和 e2e 回归）。覆盖：整体替换，同样保留同 ID 接口的本机 Key。
- 配置文件（`kind: ai-chat-workbench-config`，见 `config.example.json`）只包含接口、预设、界面名称、上下文默认值，用于分享或批量导入接口设置。导入时接口一律生成新 ID；`your-...`、`<...>`、`xxx`、`sk-...` 这类占位 Key 视为没填。导出配置文件不含 Key、敏感请求头、ID。

## 3. 流式解析

### SSE（`sse.js`）

按 WHATWG HTML 规范「解释事件流」实现增量解析：

- 行结束符支持 `\r\n`、`\n`、`\r`；块边界正好落在 `\r` 后时先不处理，等下一块再判断是不是 `\r\n`，避免多出一个空行；
- 开头 BOM 去掉；冒号开头的注释行忽略（服务商常用来保活）；字段名后的第一个空格去掉；多个 `data` 行用 `\n` 连接；空行派发事件；`id` 不含 NUL 时更新，`retry` 只接受数字；
- 记录扫描位置，超长的一行分很多块到达时不会重复扫描（单测里 200KB 的一行分 200 块解析在毫秒级完成）；
- 与规范的唯一差别：流结束时如果还有没被空行结束的事件，也派发出去（有的服务器最后不发空行）。

字节到文字用 `TextDecoder('utf-8')` 的 `stream: true` 模式，多字节字符被切在两块之间也能正确拼接。

### 统一的增量（`providers.createStreamDecoder`）

三种接口的事件都转成同一组增量：`text`、`reasoning`、`usage`、`finish`、`model`、`done`、`error`、`invalid`。

- OpenAI 兼容：`data: {...}` 里的 `choices[0].delta.content`（也兼容数组形式的 content），`reasoning_content` / `reasoning`（DeepSeek 等的思考过程），`finish_reason`，单独的 `usage` 块，`data: [DONE]`，`{"error": ...}` 或 `event: error`。
- Anthropic：`message_start`（输入用量）、`content_block_start` / `content_block_delta`（`text_delta`、`thinking_delta`；`signature_delta` 等忽略）、`message_delta`（累计输出用量、`stop_reason`）、`message_stop`、`error`；`ping` 和以后新增的事件类型按官方建议忽略。
- Ollama 原生：NDJSON 每行一个对象，`message.content` / `message.thinking`，最后一行 `done: true` 带 `prompt_eval_count` / `eval_count`。

### 客户端（`client.js`）

- 浏览器直接 `fetch` 用户填写的地址，`credentials: 'omit'`（不带 Cookie）、`referrerPolicy: 'no-referrer'`、`cache: 'no-store'`。
- **超时是空闲超时**：等待响应头、以及流式输出中两段数据之间的最长间隔。长回复不会因为总时长超过设定值被掐断。
- **停止**：用户的 AbortSignal 和超时合并到同一个 AbortController；用户停止时返回已收到的部分（`stopped: true`），不算错误。
- **降级**：
  1. 400 / 422 且错误信息提到 `stream_options` / `include_usage` → 去掉 `stream_options` 重试（仍然流式）；
  2. 400 / 422 且错误信息提到 `stream` → 改用整段请求重试；
  3. 请求了流式但响应是整段 JSON → 直接按整段解析；
  4. 没有 `Content-Type` 时按开头几个字符判断是 SSE 还是 JSON；
  5. 响应没有可读流（旧浏览器）→ 读完整段文字再解析。
- **测试连接**：先请求免费的模型列表；列表可用且包含配置的模型就算成功。列表接口不存在（404 等），或配置的模型不在列表里时，才用该模型发一次极小的请求（`max tokens 16`、非流式、内容 `ping`）。认证失败、网络不通等明确的错误直接报告，不再多发请求。
- 所有错误信息经过 `maskSecrets()`：当前接口的 Key、敏感请求头的值、`Bearer xxx`、`sk-xxx` 形态都替换成掩码，服务器把 Key 回显在错误里也不会显示原文。

### 错误分类（`errors.js`）

| 情况 | kind |
|---|---|
| 401 | auth |
| 402 / 400 且提到余额不足 | payment |
| 403 | forbidden |
| 404 / 405 | not_found |
| 408 / 504 / 空闲超时 | timeout |
| 413 / 400 且提到上下文过长 | too_large |
| 429 且提到 quota / balance / 余额 | quota，否则 rate_limit |
| 529 / 503 且提到 overload | overloaded |
| 其他 5xx | server |
| 400 / 422 其他 | bad_request |
| fetch 抛错且 `navigator.onLine === false` | offline |
| fetch 抛错且地址不在 CSP 放行范围、或刚记录到 `securitypolicyviolation` | csp |
| fetch 抛错（其他） | network |
| 流里的错误事件 | stream |
| 无法识别的响应 | parse |
| 空回复 | empty |

浏览器出于安全原因不会告诉网页「是被 CORS 拦了还是网络不通」，两者都表现为 `TypeError: Failed to fetch`，所以 network 的提示把几种可能都列出来；本机地址（localhost / 127.0.0.1）出错时额外提示 Ollama 的 `OLLAMA_ORIGINS` 和 LM Studio 的 CORS 开关。

## 4. 并排对比的调度

- 新建对比时的默认勾选：演示模式勾 3 个演示模型；有真实接口时先从不同接口各取第一个模型，不够 2 个再按顺序补齐（对比不同服务商最常见；每多一栏就多一次计费请求，所以默认只勾 2 个）。
- 每栏是一个独立任务，任务键 `cmp:<对比ID>:<栏ID>`，登记在 `runner.js` 的 `running` 表里，各自有 AbortController。发送给「全部」时用 `Promise.all` 同时发起，互不等待；某一栏出错不影响其他栏。
- 停止：单栏停止只中断该栏；Esc / 「全部停止」中断该对比的所有任务（按键前缀匹配）。
- 每栏的上下文只取该栏自己的消息线程；系统提示词和上下文条数在对比级别设置，temperature 等参数可以每栏单独设置。
- 统计取每栏最近一次回复：首字时间、总耗时、输出字数、用量（接口没返回时用粗估值并标「≈」）、生成速度（字数 ÷ (总耗时 − 首字时间)）。至少两栏完成时，标出首字最快和总耗时最短的一栏。
- 评分 1~5 星，再点一次同样的星数取消；「最佳」在同一条对比里互斥。
- 栏宽用 CSS Grid 的 fr 值保存在每栏的 `width` 上；拖动分隔条时只调整相邻两栏、两栏之和不变、每栏不小于 240px；分隔条可以用键盘左右方向键调整，Home / 双击恢复等宽。小于 760px 的屏幕改为标签页，一次显示一栏。
- 流式刷新按帧合并（requestAnimationFrame），只重绘正在生成的那条消息；生成结束后整栏重绘一次，带上统计和按钮。

## 5. Markdown 渲染与转义策略

模型输出一律当作不可信内容。渲染器是自己写的（`markdown.js`），没有引入第三方库，原因是：要控制输出只含白名单标签、要能渲染「流式输出到一半」的内容、要在 `file://` 下零依赖运行。

- **先转义，再加我们自己的标签**。块级解析（标题、段落、列表、引用、围栏代码块、GFM 表格、分隔线）按行进行；行内解析先把代码段、链接、自动链接、转义字符换成占位符（私用区字符 U+E000 / U+E001，输入里的同类字符会先被删掉，无法伪造），再整体转义剩余文字、处理强调，最后还原占位符。
- **只生成白名单标签**：p、h1~h6、ul / ol / li、blockquote、pre / code、table 系列、a、strong / em / del、hr、br、span、div、button（代码块的复制按钮）。原始 HTML 一律按文字显示。
- **链接**：去掉地址里的控制字符和空白后，只放行 `http://`、`https://`、`mailto:`；`javascript:`（含大小写、插入制表符、HTML 实体等变形）、`data:`、`vbscript:`、`file:`、协议相对地址都只显示文字。链接一律 `target="_blank" rel="noopener noreferrer nofollow"`。
- **图片不加载**，渲染成指向原图的链接，避免外链图片泄露 IP 或用于跟踪；页面 CSP 的 `img-src` 也不允许外链。
- **代码块**：内容整体转义；语言标签只保留 `[a-z0-9_+#.-]`，最长 24 个字符；未闭合的围栏（流式输出中）把剩余内容都当代码显示。导出 HTML 时不生成复制按钮。
- **长度上限**：链接文字和强调最多跨 1000 个字符，超过的按普通文字显示（内容不丢）。这样几万个不配对的 `[`、`*`、`_`、`~~` 也不会让解析退化成平方级——流式输出时每帧都要重新渲染整条消息，单测里 5 万个 `[` 的渲染从约 3.8 秒降到约 0.15 秒。
- 不生成任何 `style` 或 `on*` 属性；单测用白名单校验输出里的每个标签和属性，并覆盖 `<script>`、事件属性、`javascript:` 变形、属性逃逸等用例，以及「每个前缀长度的半截输入都安全」。
- 页面 CSP（`script-src 'self'`）是第二道保险：即使渲染器出现漏洞，内联脚本和事件属性也不会执行。

性能：已完成的消息按内容哈希缓存渲染结果；长会话默认只渲染最后 60 条，其余点「显示更早的消息」再展开；流式输出时只重绘正在生成的那一条，按帧合并。100KB 的 Markdown 在单测里渲染耗时几十毫秒。

## 6. Token 粗估与上下文

浏览器里不适合放几 MB 的分词表，所以只做粗估：中日韩字符每字约 1 token；连续的字母数字（一个词）约 字符数/4（四舍五入，至少 1）；其他可见符号每个约 1；每条消息另加约 4。用于两件事：输入框下方提示「本次将发送 N 条消息 · 约 X tokens」，以及按「上下文 Token 上限」裁剪。界面上一律写「约」；接口返回了真实用量就显示真实值。

上下文选择：只取有内容的用户消息和助手消息（出错且没内容的助手消息不发，停止时已生成的部分照发）；先按条数取最近 N 条，再按 Token 上限从最早的开始丢，当前问题永远保留；结果不能以助手消息开头。Anthropic 格式还会合并相邻的同角色消息。

## 7. 安全

- **CSP**：`default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; connect-src https: http://localhost:* http://127.0.0.1:*; object-src 'none'; base-uri 'none'; form-action 'none'; frame-src 'none'; worker-src 'none'` 等。`connect-src` 放行任意 https 地址和本机 http 地址，原因是接口地址由用户在设置里填写，事先不知道是哪家服务商；本机 Ollama / LM Studio 一般是 http。CSP 的来源语法不支持 IPv6 字面量，所以不放行 `http://[::1]`。局域网 http 地址默认会被拦截，需要的话自己在 `index.html` 的 CSP 里加上（见 README）。
- **Key**：只在用户选择的存储里（localStorage 明文 / sessionStorage），设置数据和备份默认不含 Key；界面显示用掩码；错误信息、导出内容经过掩码处理；请求不带 Cookie 和 Referer。
- **不提供代理**：所有请求由浏览器直接发往用户填写的地址；本项目没有服务端，`scripts/fake-server.js` 只返回固定内容、只监听 127.0.0.1，不转发任何请求。
- 所有用户输入和模型输出在拼进 HTML 前都经过 `escapeHtml` 或安全渲染器；没有 `eval` / `new Function` / 内联事件处理器 / 内联样式（静态测试会检查）。

## 8. 取舍

| 问题 | 选择 | 原因 |
|---|---|---|
| 会话存哪里 | IndexedDB 为主，localStorage、内存兜底 | 聊天记录会越来越多，localStorage 只有约 5MB，而且 `file://` 下所有本地网页共用一份配额 |
| 设置和 Key 存哪里 | localStorage（Key 可选 sessionStorage） | 体积小，启动时要同步读取；与需求里「localStorage 明文、可选本次有效」一致 |
| Markdown / 代码高亮 | 自己写安全渲染器，不做语法高亮 | 第三方库体积大、需要额外做 XSS 审计；高亮不影响可读性，列入路线图 |
| 长会话 | 分段渲染（最后 60 条）+ 渲染缓存 | 比虚拟列表简单可靠，滚动位置不会因为估算高度出错 |
| 超时 | 空闲超时 | 长回复动辄一两分钟，总时长超时会误杀 |
| 触屏设备的回车 | 换行，点按钮发送 | 手机软键盘的回车键常被误触 |
| 演示模型 | 接口配置后仍可在模型列表里看到（可关闭） | 旧的演示会话不会变成「模型不可用」；回复和模型名都标了「演示」 |
| 标题长度 | 按显示宽度截取（全角字算 2，其他算 1） | 中文标题约 24 个字；英文标题能保留约 48 个字母，不会只剩半句 |
| 局域网 http 地址 | 默认被 CSP 拦截 | 放开 `http:` 会让页面能连任意明文地址；需要时用户自己改一行 CSP |

## 9. 测试

- `npm test`：`node:test` 单测，覆盖 SSE 解析（分包、跨块 CRLF、空行、注释、BOM、`[DONE]`、错误事件、性能）、三种接口的请求构造与响应解析、降级、停止、超时、错误分类与掩码、Token 粗估、Markdown 与 XSS、导出格式、备份校验与默认不含 Key、合并导入（只写新增 / 更新的记录）、跳过来自更新版本的记录、配置文件、Key 掩码、存储迁移、语言包一致性、静态检查（无假按钮、CSP、无外部资源、脚本引用）；另有一个只监听 127.0.0.1 的回环集成测试（真实 HTTP 分块传输）。
- `npm run test:e2e`：Chromium 打开 `file://` 页面走 31 步完整流程并生成 12 张截图（中英文、深浅主题、桌面与手机）；真实接口部分用两个本机假服务器（OpenAI 兼容要求 Key；Anthropic / Ollama 不检查 Key），覆盖三种接口类型、HTTP 500、合并导入回归和清除 Key。命令行输出中英双语。详见 README 的「自测结果」。
