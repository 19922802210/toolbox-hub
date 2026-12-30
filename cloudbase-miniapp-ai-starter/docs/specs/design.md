# 设计（开源版）/ Design

## 配置机制 / Config
- `config.example.js`：模板，`appid`、`envId` 为占位符（`your-appid-here`、`your-env-id-here`），注释写明去哪里获取。
- `config.js`：用户 `cp config.example.js config.js` 后填写，被 `.gitignore` 的 `/config.js` 忽略（带斜杠只匹配根目录，`utils/config.js` 必须入库）。
- `utils/config.js`：统一读取。小程序里 `require` 不存在的文件会抛错，所以先 `try { require('../config.js') }`，失败回退 `require('../config.example.js')`（始终存在，全是占位符）。因此 clone 后不创建 `config.js` 也能编译，并自动进入演示模式。
- 导出 `getEnvId()`、`getAppId()`、`isDemo()`、`isPlaceholder()` 与可注入加载器的 `createConfig(load)`，便于 Node 单测。
- 占位符判定：空值、非字符串、`your-` 开头、含 `<` `>`、`xxx`、`placeholder`、`example` 等。
- 未验证：开发者工具对「try/catch 包裹不存在文件的 require」的编译告警表现（本环境无开发者工具）。

English: `config.example.js` holds placeholders only; the real `config.js` is git-ignored (the leading slash in `/config.js` matches only the root, so `utils/config.js` stays tracked). `utils/config.js` first tries `require('../config.js')` inside `try`, and falls back to `config.example.js`, so a fresh clone compiles and starts in demo mode. It exports `getEnvId()`, `getAppId()`, `isDemo()`, `isPlaceholder()` and `createConfig(load)` with an injectable loader for Node tests. Placeholders are empty or non-string values, values starting with `your-`, containing `<` `>`, `xxx`, `placeholder` or `example`. Not verified: how DevTools warns about a `require` of a missing file inside `try/catch`.

## 应用入口 / App entry
`app.js` 从 `utils/config` 取 `envId` 与 `demo`，写入 `globalData`；演示模式不调用 `wx.cloud.init`。
English: `app.js` reads `envId` and `demo` from `utils/config` into `globalData`; demo mode never calls `wx.cloud.init`.

## 静态检查 / Static check
`scripts/check.js` 规则 6 改为：`config.example.js` 存在；用 `git check-ignore` 校验根 `config.js` 被忽略、`utils/config.js` 存在且未被忽略（不在 git 仓库时退回解析 `.gitignore`）；源码中 `envId`/`appid` 字面量必须是占位符。
English: rule 6 of `scripts/check.js` checks that `config.example.js` exists, that the root `config.js` is ignored and `utils/config.js` exists and is tracked (via `git check-ignore`, or by parsing `.gitignore` outside a git repository), and that every `envId` / `appid` literal in the source is a placeholder.

## 模块 / Modules
沿用自用版结构：`pages/`（每页 `index.*` + 纯逻辑 `logic.js`）、`components/dl-*`、`custom-tab-bar/`、`utils/`、`services/`（`ai.js` 是唯一 AI 调用入口）、`config/`（模型、模板、预设、工具）、`test/`、`scripts/`。
English: `pages/` (each page is `index.*` plus pure logic in `logic.js`), `components/dl-*`, `custom-tab-bar/`, `utils/`, `services/` (`ai.js` is the only AI entry point), `config/` (models, templates, presets, tools), `test/` and `scripts/`.

## 演示模式与双语 / Demo & i18n
**演示模式 / Demo mode**（已实现 / implemented）

- 判定：`utils/config.isDemo()`，环境 ID 为空或占位符即演示模式。`services/ai.js` 在演示模式下不调用云开发：`stream`/`chat` 返回 `services/demo.js` 选出的预置回复（打字机分块输出，可停止，重新生成轮转到下一条），`image` 返回 `assets/demo/` 下的本地 PNG 占位图（由 `scripts/gen-demo-assets.js` 生成，无第三方素材），演示调用不计入用量。
  Detection: `utils/config.isDemo()`. In demo mode `services/ai.js` never calls CloudBase: chat streams a canned reply in chunks (stoppable, regenerate rotates), image returns a local PNG placeholder, and nothing is counted as usage.
- 回复选择：按最后一条用户消息匹配，文案模板提示词命中模板结果，含代码关键词返回代码块，其余通用回复轮转；提问不含中文时回英文。
  Reply choice: copy-template prompts get their own result, code keywords get a code block, other input rotates general replies. Input without CJK characters gets English.
- 示例数据：`services/demo.seed` 在演示模式首次启动预置 3 个会话和 4 张图片，带 `demo: true`。只有「没有 `demoSeeded` 标记且没有任何会话和图片」才预置，不覆盖用户数据；配置说明页可一键清除。
  Seed data: 3 sessions and 4 images flagged `demo: true`, written only when no data exists. The setup page can clear them.
- 界面：`components/demo-banner` 提示条（首页、对话、生图、文案工坊、工具箱、我的）点击进入 `pages/setup/index` 配置说明页。
- 提示条和配置说明页的界面文案在 `locales` 的 `demoUi` 分区；演示回复、示例会话、文案工坊示例成稿（中英各一套）在 `config/demo.js`。英文提示词得到英文成稿（`matchEn`），中文提示词得到中文成稿。语言判定统一走 `utils/i18n.js`，`config/demo.js` 的 `detectLang` 只是转调。
  The banner and setup-page strings live in the `demoUi` section of the locales. Demo replies, sample chats and Copy Studio results (one set per language) stay in `config/demo.js`. Language detection is only in `utils/i18n.js`; `detectLang` in `config/demo.js` just calls it.

**中英文界面 / Bilingual UI**（已实现 / implemented，FEAT-003）

- 取词：`utils/i18n.js` 提供 `t(key, params)`（`{name}` 占位符；当前语言缺 key 回退中文，再缺返回 key）、`setLang(pref)`、`getLang()`、`getPref()`、`detectLang()`、`dict(sections)`、`localized()`。语言偏好 `pref` 为 `auto | zh | en`，`auto` 按 `wx.getAppBaseInfo().language` 判断（`zh` 开头为中文，否则英文，读不到用中文），生效语言 `lang` 只有 `zh | en`。
  `t()` falls back to Chinese, then to the key itself. `auto` follows the system language (`zh*` is Chinese, anything else English, unreadable defaults to Chinese).
- 语言包：`locales/zh.js`、`locales/en.js` 各自合并 `locales/<lang>/*.js`（core、cfg、pages、chat、image、tools、copy、demo），key 一一对应，由单测和 `scripts/check.js` 规则 11 检查。
  Two locale files merge per-area files and must have identical keys (unit test and check rule 11).
- 偏好存储：`settings.lang`（默认 `auto`），纳入备份导出；导入校验只接受三个取值，旧备份没有该字段时按 `auto`。
  The preference is `settings.lang` (default `auto`), part of backups. Old backups without it import as `auto`.
- 页面：`createPage({ i18n: ['分区'] })` 往 `data.t` 放 common 加所列分区的文案，WXML 用 `{{t.xxx}}`；导航栏标题由 `wx.setNavigationBarTitle` 设置（取分区里的 `navTitle`，工具页用 `navTitleKey` 指向工具名称），`.json` 里的标题只是英文占位。JS 里拼出来的文案（模型行、清空项、选项名等）由页面的 `onLangChange` 重新生成。
  Pages put the chosen sections into `data.t`; WXML uses `{{t.xxx}}`. Titles are set at runtime. Text built in JS is rebuilt in the page's `onLangChange`.
- 立即生效：`app.langListeners` 与主题监听同一模式，页面、自定义组件（`utils/i18n-behavior.js`）、自定义 tabBar 在创建时注册、卸载时移除。设置页「语言 / Language」调用 `app.setLang(pref)`：写设置、重算语言、通知所有监听。备份导入后调用 `app.refreshLang()`。
  `app.setLang` saves the setting, recomputes the language and notifies every listener, so open pages, components and the tab bar update at once.
- 配置类文案：模型、工具、预设、快捷提问、生图风格、12 个模板用 getter（`localized()`）读取，调用方照常写 `item.name`。模板的字段标签、占位、选项和 `buildPrompt` 提示词都在语言包里，英文界面发给模型的系统提示词、写作要求、模板提示词、风格词都是英文，模型被要求用英文回复。
  Config items read their text through getters. In English mode the system prompts, writing rules, template prompts and style words sent to the model are English.
- 存下来的数据：会话默认标题（「新对话」）显示时按当前语言换；文案草稿里下拉选项按序号换成当前语言；最近使用里的工具和模板名按当前语言取。用户自己输入的内容和已生成的回复不翻译。
  Stored data: the default chat title is shown in the current language, Copy Studio draft options are mapped by index, recent tool and template names follow the language; user input and generated replies are never translated.
- 例外 / Exceptions：`config/tools.js` 的搜索关键词中英文都放；`services/ai-core.js` 的错误匹配正则含中文关键字；`services/ai.js` 的 `MOCK_TEXT` 只用于测试；语言选项「中文」「English」用各自文字显示。
  Search keywords in `config/tools.js` hold both languages, the error-matching patterns in `services/ai-core.js` include Chinese keywords, `MOCK_TEXT` in `services/ai.js` is test-only, and the language options show their own names.
- 未验证 / Not verified：WXML 渲染、`wx.setNavigationBarTitle` 在各页的实际表现、自定义 tabBar 随语言刷新、英文长文案在小程序里的排版、`wx.showModal` 英文按钮文字长度限制（代码里英文按 8 个字符截取，限制值未实测）。没有微信开发者工具。
