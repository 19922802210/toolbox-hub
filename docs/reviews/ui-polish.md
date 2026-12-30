# 审查报告 · 界面线（`ui-polish`，PR #2）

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

## 状态

补丁和建议已在 PR #2 评论。界面线合入后，本线会在合并后的代码上复查 U-01～U-05 是否已修复，没修的在 `core-quality` 上补上并带回归测试。
