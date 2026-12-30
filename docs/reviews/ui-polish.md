# 审查报告 · 界面线（`ui-polish`，PR #2）

简体中文 | [English](ui-polish.en.md)

- 审查对象：提交 `1082604`（`design-system/`、`tools/wx-preview/`，64 个文件）。
- 方法：把 `ui-polish` 合入 `core-quality` 的临时副本，跑全部检查（lint、格式、历史脱敏扫描、模块规范检查、两条线的单测）；再读本地服务、存储、HTML 拼接、外部下载等高风险代码，能复现的问题都在临时目录里用原版代码复现。
- 修复方式：界面线的分支不归本线改。`tools/wx-preview/serve.js` 的补丁贴在 PR #2 的评论里，在原分支上验证过（ESLint、Prettier、该目录 23 项单测通过，复现用例全部变为 403 / 404 / 400）。其余为建议。

## 合并检查

| 检查 | 结果 |
|---|---|
| ESLint（含本线新增规则） | 0 错误 0 警告。本线原先试加的 `no-promise-executor-return` 在这里报了 5 处无害写法，已撤掉（决策 Q-09） |
| Prettier | 通过 |
| 脱敏扫描（工作区 + 历史） | 0 命中 |
| 模块规范检查 | `design-system` 0 错误 0 警告 |
| 单测 | `design-system` 16 项、`tools/wx-preview` 23 项、仓库脚本 75 项，全部通过 |

## 发现与处理

| # | 级别 | 问题 | 复现 | 处理 |
|---|---|---|---|---|
| U-01 | 高 | `serve.js` 的 `safeJoin` 只比较字符串前缀：预览根目录是 `…/mini` 时，`/__mp/..%2fmini-private%2fconfig.js` 能读到隔壁 `mini-private` 目录里的文件 | 原版返回 200 和文件内容 | 补丁：比较时带上路径分隔符 |
| U-02 | 高 | `decodeURIComponent` 在 `try` 外面：请求 `/__mp/%E0%A4%A` 这种坏编码会抛出未捕获异常，预览服务直接退出 | 原版进程崩溃 | 补丁：解码移进 `try`，坏编码返回 400 |
| U-03 | 中 | 请求 `/__wxp/fonts/` 下的子目录时，读流的 `EISDIR` 错误没人处理，进程崩溃；请求 `/__wxp/` 返回 500 并带完整堆栈 | 原版进程崩溃 / 500 | 补丁：只发送普通文件，读流出错时结束响应 |
| U-04 | 中 | 没有校验 `Host`。服务只监听 127.0.0.1，但开着预览时访问一个恶意网页，对方可以用 DNS 重绑定读走预览目录里的任何文件，包括本机真实的 `config.js`（AppID、环境 ID） | `Host: evil.example` 的请求原版返回 200 | 补丁：只接受 `127.0.0.1`、`localhost`、`[::1]`，其他返回 403 |
| U-05 | 低 | 500 响应把完整堆栈发给浏览器，堆栈里有本机绝对路径（常含用户名）；截图时容易一起截进去 | 见 U-03 | 补丁：浏览器里只给错误信息并去掉本机路径前缀，堆栈打印在终端 |
| U-06 | 低 | `builtins.js` 的 `richNodes` 会保留 `on*` 事件属性和 `javascript:` 链接。小程序真实的 rich-text 不支持事件；预览 AI 回复等外部内容时，这些属性会在预览页（与预览文件同源）里执行 | 读代码确认 | 建议：属性名白名单（class、style、src、alt、width、height 等），丢弃 `on*` 和 `javascript:` |
| U-07 | 低 | `runtime/core.js` 用 `new Function` 执行内联 WXS，行内有 eslint 注释，但文件头没有说明（CONVENTIONS §3 要求「开发工具除外，并在文件头说明」） | 读代码确认 | 建议：在文件头加一句说明 |
| U-08 | 低 | 在 `tools/wx-preview` 里直接运行 `node --test`（不带参数）会把 `test/fixtures/mini/*.js` 当成测试文件，报 3 个失败；`npm test` 带了 glob，不受影响 | 原版复现 | 建议：把样例小程序移到 `test/` 外，或在 README 写明用 `npm test` |
| U-09 | 低 | `scripts/build.js` 的 `parseColor` 只认 `#rrggbb` 和 `rgb()/rgba()`；令牌里写 `#fff`、`#rrggbbaa` 或 `hsl()` 时返回 `null`，随后在 `flatten` 里抛出看不出是哪个令牌的 `TypeError` | 读代码确认 | 建议：不认识的格式直接报错并带上令牌名 |
| U-10 | 低 | `setup-fonts.js` 从 GitHub 的 `raw/main` 下载字体，没有校验哈希，重定向不限制目标主机 | 读代码确认 | 建议：URL 固定到某个提交，下载后校验 SHA-256 |

## 做得好的地方

- `dl-ui.js` 统一用 `textContent` / `createElement` 拼界面，需要拼 HTML 时有 `escapeHtml`；主题偏好的读写包在 `try` 里，存储被禁用时不报错。
- 对比度检查的公式与 WCAG 2.1 一致（sRGB 线性化、0.2126 / 0.7152 / 0.0722 权重、(L1+0.05)/(L2+0.05)），半透明颜色先叠到底色上再算，32 组规则进了 `npm test`。
- 预览服务只监听 127.0.0.1，`Cache-Control: no-store`。

## 第二轮复查（2026-12-30，`ui-polish` 到 `e7b90fb`）

界面线在 `77a6b0e` 按本报告修了 U-01～U-08、U-10，并新增 `serve.test.js` 7 项回归测试。本轮逐项读了修复后的代码，并按 CI 的方式在本地构造「`main` `7909c5f` + `e7b90fb`」的合并引用跑全部检查：lint、格式、历史扫描、gitleaks、模块规范检查、design-system 与 wx-preview 单测全部通过。

| # | 复查结果 |
|---|---|
| U-01～U-05 | 已修复，代码与本线补丁一致；原复现用例在新代码上分别返回 404 / 400 / 404 / 403 / 去掉本机路径的错误信息 |
| U-06 | 已改成标签和属性白名单，字符串内容先用 `DOMParser` 解析成惰性文档。但 URL 检查仍可绕过，见 U-11 |
| U-07、U-08、U-10 | 已修复 |
| U-09 | 已修复：`#rgb`、`#rrggbbaa` 可以解析，其他写法由 `tokenColor` 报错并带上令牌名 |

新发现：

| # | 级别 | 问题 | 复现 | 建议 |
|---|---|---|---|---|
| U-11 | 中 | rich-text 的 `safeUrl` 用正则 `/^\s*(javascript\|vbscript\|data:text\/html)/i` 判断协议。浏览器解析 URL 时会先删掉其中的制表符、换行，并忽略开头的控制字符，所以 `java\tscript:`、`java\nscript:`、开头带 `\u0001` 的 `javascript:` 都能绕过，点击后在预览页（与预览文件同源）里执行 | 用 WHATWG URL 解析器（与浏览器同一套规则）逐个解析：11 个样例里 6 个被放行，但浏览器实际按 `javascript:` / `data:` 处理 | 不要自己匹配协议，交给 `new URL(v, location.href)`，只放行 `http:`、`https:`，`src` 另外放行 `data:image/(png\|jpeg\|gif\|webp)`。本线验证过这种写法：28 个绕过样例全部拦住，相对地址、外链、图片 data URL 正常放行 |
| U-12 | 低 | `design-system/scripts/sync.js` 的 `--components` 名字直接拼进路径；`../xxx` 这类名字目前因为找不到 `index.json` 而报错退出，没有越界读写，但这是碰巧 | `--components ../../../../etc` → 「没有这个组件」，目标目录没有写入 | 先按 `/^dl-[a-z0-9-]+$/` 校验名字，再拼路径 |

U-11 的建议写法和复现已贴到 PR #2 评论。

## 第三轮复查（`ui-polish` 到 `4713293`）

| # | 复查结果 |
|---|---|
| U-11 | 已修复（`41f6df4`）：新的 `runtime/safe-url.js` 用 URL 解析器判断协议。本线拿同一批 28 个绕过样例去测，全部拦住；相对地址、外链、图片 data URL 正常放行 |
| U-12 | 已修复（`84b230a`）：组件名先按 `/^dl-[a-z0-9-]+$/` 校验再拼路径 |

## 状态

U-01～U-12 全部已修复并复查通过。界面线经 #6、#9 合入 `main` 后，本线在合并后的代码（`main` 的 `7d91fe2` 加上改名提交 #25）上又跑了一遍全部检查：lint、格式、脱敏扫描（含历史）、模块规范检查、根目录与 8 个子项目的单测全部通过（2026-12-30）。
