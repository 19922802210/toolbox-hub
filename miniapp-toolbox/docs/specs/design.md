# 设计（综合工具箱）/ Design

简体中文 | [English](design.en.md)

本文先说明工具箱在底座上的分层方式，再逐项写数据结构、关键算法和取舍。底座本身（配置机制、演示模式、双语、AI 服务）的设计与开源模板相同，摘要见文末。

## 1. 分层：尽量新增文件，少改底座

工具箱独有的内容放在新文件里；必须改的底座文件只做小范围的挂接，方便与模板三方合并。

| 新增 | 作用 |
|---|---|
| `pages/tools/{rmb,loan,countdown,diff,radix,color,regex,random}/` | 8 个工具，每个是 `index.*` 四件套 + `logic.js` 纯函数 |
| `pages/packs/`、`pages/personalize/` | 模板包开关页、首页个性化页 |
| `config/template-packs.js` | 模板包、行业模板结构、预设分包 |
| `config/demo-packs.js` | 行业模板的演示成稿（中英） |
| `utils/prefs.js` | 个性化设置（packs、pins、nickname）的读取、规整、增删改与校验 |
| `utils/backup-ext.js` | 备份里新增的倒数日、个性化设置校验、应用标识 |
| `utils/icons-toolbox.js` | 新图标 |
| `locales/merge.js`、`locales/{zh,en}/toolbox-*.js` | 文案扩展层：新增分区 + 覆盖底座的个别 key |

底座文件的挂接点（逐项改动见交付报告）：`locales/zh.js` / `en.js` 合并扩展层；`utils/icons.js` 合并新图标；`utils/backup.js` 调用 `backup-ext`；`config/tools.js` 追加 8 个工具；`config/copy-templates.js` 导出 `build`；`services/demo.js` 查行业模板的演示成稿；`pages/home|copy|chat|settings|about|mine|backup` 接入模板包与个性化。

## 2. 文案扩展层

`locales/zh.js` = 底座 8 个文件 `Object.assign` 之后，再用 `mergeLocale` 依次叠加 `toolbox-tools`、`toolbox-packs`、`toolbox-ui`。合并规则：普通对象逐层合并、扩展层优先，数组和字符串整体替换，不修改参数。

- 新增分区：`tool_<id>`、`packs`、`packsPage`、`personalize`。
- 同名分区追加：`tools`（8 个工具名）、`tpl`（14 个行业模板）、`presets`（3 个行业预设）、`home`、`settings`、`copy`、`backup`、`backupCheck`、`about`。
- 覆盖：`common.appName`（品牌名）、`home.toolsTitle`（工具直达 → 常用工具）、`home.recentEmptyDesc`、`backup.exportHint`、`about.limitNote`、`about.privacy1`。
- 中英 key 一致由底座的 i18n 单测和 `scripts/check.js` 规则 11 检查（看的是合并后的结果），`tb-i18n.test.js` 再检查扩展文件本身。

取舍：底座语言文件保持与模板一致，工具箱的差异集中在 3 个文件里；代价是读底座文件时看不到被覆盖的值，所以覆盖项在上面列清楚。

## 3. 模板包

```
PACKS = [
  { id: 'general',   always: true,  templateIds: 底座 12 个, presetIds: 底座 5 个 },
  { id: 'property',  templateIds: [safety, schedule, patrol, repair, drill, tenant], presetIds: [infosec] },
  { id: 'ecommerce', templateIds: [selling, cs, review, promo],                     presetIds: [ecom] },
  { id: 'media',     templateIds: [xhs, mptitle, live, channels],                    presetIds: [creator] }
]
```

- 行业模板与底座模板同一结构，用底座的 `build()` 生成；文案在 `tpl.<id>`，所以草稿的跨语言下拉值换算（`normalizeSelects`）、演示模式、收藏、最近使用都直接适用。模板 id 全局唯一。
- 开关存在 `settings.packs`（已开启的可选包 id 数组）。读取时 `normalizePackIds` 只留认识的 id、去重、按固定顺序；缺字段（旧数据）为空数组，即只开通用办公包。
- 「生效的包」= `['general'].concat(packs)`。`templatesFor` / `presetsFor` 按生效的包过滤；`getAnyTemplate` 不看开关（已有的草稿、收藏仍能打开）。
- 文案工坊：`filterTemplates` 照旧做分类和关键词筛选（底座的分类 chip 保留），`groupRows` 再按包分组，空分组不显示；`?pack=<id>` 只看某个已开启的包。
- 对话预设：`promptList` / `resolvePromptId` / `systemPromptText` 多一个 `packIds` 参数（不传时只有通用办公包，与底座行为一致）。关闭包后，用到它的会话回落到通用助手，但会话里存的 `promptId` 不改，重新开启后恢复。
- 首页「功能入口」：每个开启的可选包追加一个入口，路径 `/pages/copy/index?pack=<id>`。
- 「信息安全审查」放进物业安保包：物业安保岗位经常经手住户手机号、证件号、车牌号，发通知、交表格前检查最有用；通用办公包的预设保持与开源模板一致（模板在这个位置用的是「文字审校」）。每个可选包都带 1 个预设，分包机制对三个包一致。

## 4. 个性化设置（utils/prefs.js）

| 字段 | 结构 | 默认 | 规整规则 |
|---|---|---|---|
| `settings.packs` | `string[]` | `[]` | 只留可选包 id，去重，固定顺序 |
| `settings.pins` | `string[]`，`tool:<工具 id>` 或 `copy:<模板 id>` | 7 个默认常用 | 缺字段用默认；空数组表示用户全部移除；去掉不认识的和重复的；最多 8 个 |
| `settings.nickname` | `string` | `''` | 去换行与首尾空格，最多 12 个字（按 Unicode 字符计）；保存时超长给提示，不悄悄截断 |

- 所在包关闭的模板仍留在 `pins` 里，首页暂不显示（`visiblePins`），个性化页标注「暂不显示」。
- 默认常用：人民币大写、房贷计算、倒数日、随机抽签、二维码、单位换算、工作周报。7 个加一个「添加」格正好两行。
- 三项都通过 `storage.patchSettings` 写入，底座的存储模块不用改；备份里本来就有 `settings`。

## 5. 倒数日数据

```
storage key 'countdowns' = { v: 1, items: [ { id: 'cd_xxx', title, date: 'YYYY-MM-DD', repeat: 'none'|'yearly', pinned, createdAt, updatedAt } ] }
```

- 上限：50 条；置顶最多 3 条（首页卡片）；名称最多 20 个字；日期 1900–2100 年。
- `normalize`：空值或格式不对时为空列表；早期直接存数组的数据迁移成 `{v, items}`；丢掉不合法和重复 id 的条目；多出的置顶取消。
- 读到损坏的数据（原值存在但校验不过）：页面先显示能识别的条目并提示，下一次保存前把原值另存到 `countdowns:broken`，不直接覆盖。
- 天数：用 UTC 日期运算本地日历日（与日期间隔工具一致，避开夏令时）；每年重复时取今天或之后最近的一次，平年的 2 月 29 日按 2 月 28 日；`nth` 为第几周年。
- 排序：今天 → 未来（近的在前）→ 已过（近的在前）。

## 6. 数据备份扩展（utils/backup-ext.js）

- 导出：`data.countdowns`（没有数据时为 `null`）；个性化设置已在 `data.settings`。`app` 改为 `miniapp-toolbox`，文件名 `toolbox-backup-<时间>.json`。
- 导入校验：`prefs.validateSettings`（三项的类型与长度）+ `countdown.validateStore`；`app` 接受 `miniapp-toolbox` 与 `cloudbase-miniapp-ai-starter`（模板的备份是子集）。缺字段（旧备份）合法，按默认处理。
- 覆盖导入：备份里没有的 key 等于清空（与底座「覆盖」语义一致）；写入中途失败沿用底座的回滚。
- 摘要多一行「倒数日 N 条」（N 为 0 时不显示，旧备份的摘要与底座一致）。

## 7. 8 个工具的关键算法

**人民币大写（rmb）**：全程按字符串处理，不经过浮点数。整数部分逐位扫描，四位一节，`zero` 标记记录前面没写出的 0，遇到下一个非 0 数字时补一个「零」，节内有非 0 数字才写「万」「亿」。小数：到元为止写「整」，到角为止不写；角位 0 而分位非 0 时元后写「零」。规定允许两种写法的位置（1680.32、107000.53）统一取不额外加「零」的写法。整数最多 12 位，超过时只给千分位。小数超过两位但多出的全是 0 时接受。

**房贷（loan）**：金额换成「分」做整数运算。等额本息 `M = P·r·(1+r)^n / ((1+r)^n − 1)` 取整到分，每期利息 `round(余额 × r)`，本金 = M − 利息，最后一期还清余额；等额本金每期本金 `round(P / n)`，最后一期补齐。这样明细逐行相加正好等于总额；代价是总利息与「M × n − P」的简算差 1 元左右，页面单列「末期（含尾差）」说明。上限：10 亿元、600 期、年利率 36%。

**文本对比（diff）**：先去掉相同的开头和结尾，中间部分用 Myers O((N+M)·D) 求最短编辑脚本，每步只保存 `k ∈ [-d, d]` 的 V 数组用于回溯（内存 O(D²)）。D 超过 1000 时停止，改为「整段删除 + 整段新增」（结果仍正确，只是不够细），并提示。上限：每段 3000 行、60000 字；页面一次最多渲染 1500 行。行先映射成整数 key（按「忽略首尾空格 / 大小写」规整后），比较更快。

**进制（radix）**：有 `BigInt` 时用 `BigInt` 累乘再 `toString(base)`；没有时用「大数 ÷ 目标进制」的逐位除法（O(L²)）。两条路径有随机对照测试。不写 `10n` 这类字面量，避免开发者工具 ES6 转 ES5 不认识。上限按值算：1024 位二进制，这样任何一栏的结果都能再粘回来转换；输入另有 1100 字符的粗上限。

**颜色（color）**：WCAG 2.1 相对亮度（sRGB 线性化后加权）与对比度 `(L1 + 0.05) / (L2 + 0.05)`。等级用原值判断（4.499 不算 AA），显示向下保留两位，避免显示 4.50 却判不达标。HSL 取整显示，与 RGB 往返有几个单位的误差。

**正则（regex）**：JS 正则没有超时，一次 `exec` 卡住就无法打断，所以执行前做静态检查。把表达式解析成「原子 / 分组 / 断言」树，字符集合用 0–127 位图加「非 ASCII」标记近似，然后拦下三类写法：

1. 嵌套量词：会重复多次的分组（`*`、`+`、`{n,}` 或上限 ≥ 10）里，开头或结尾处有次数可变的元素，且它能吃掉相邻一轮的首 / 尾字符，例如 `(a+)+`、`(\w+\s?)*`、`(.*a){20}`；`(\.[\w-]+)+` 每轮以「.」开头，不会混淆，不拦。
2. 重复分组里的分支能匹配同样的字符：分支都由原子组成且能匹配同一个字符（`(a|a)*`、`(\w|\d)+`、`(a|aa)+`），或某个分支能拆成其他单原子分支的重复（`(a|b|ab)*`）。
3. 相邻（中间只隔可选原子）的两个无上限原子能匹配同样的字符：`\d+\d+`、`.*.*`、`\d+\s?\d+`。

另有运行时保护：文本 10000 字、最多列 200 处匹配、全局匹配时每处之间检查 300 毫秒预算；空匹配手动前进一格（u 模式跳过代理对）。检查是启发式的，测试里列了必须拦下的写法和不能误报的常用写法。

**随机（random）**：页面先 `await wx.getRandomValues` 取够字节，纯函数只消费字节。取 `[0, n)` 时每次读 4 个字节组成 32 位无符号数，拒绝 `≥ 2^32 − 2^32 mod n` 的值去掉取模偏差。抽签用部分 Fisher–Yates；不重复随机数在范围不超过 10000 时洗牌，范围大时用集合拒绝；字节不够时提示再点一次。

## 8. 页面状态与无障碍

- 有异步或可能读失败的页面（倒数日、模板包、首页个性化）有加载、空、错误（带重试）三态；纯计算工具没有异步来源，只有空提示和错误提示。
- 防重复点击：保存、删除、复制、生成都走 `$lock`；危险操作（删除倒数日、恢复默认常用）二次确认。
- 输入框、图标按钮带 `aria-label`，开关类 chip 带 `aria-role` / `aria-checked`。
- 样式只用主题变量；颜色工具色块上的示例文字固定用纯白和纯黑（对比度就是按这两个色算的），文本对比的增删底色按深浅主题分别给出。
- 微信 style v2 下 `<button>` 默认宽 184px，新页面的按钮都放在 flex 容器 `.acts` 里撑满。

## 9. 底座设计摘要（与模板相同）

- 配置：`config.example.js`（占位符）→ 用户复制为 `config.js`（被 `/config.js` 忽略）；`utils/config.js` 统一读取，读不到时回退示例文件，进入演示模式。
- 演示模式：`services/ai.js` 不调用云开发，对话与文案返回 `services/demo.js` 选出的预置回复（行业模板命中 `config/demo-packs.js`），生图返回本地占位图。
- 双语：`utils/i18n.js` 的 `t()`、`dict()`、`localized()`；页面 `createPage({ i18n: [分区] })`；语言偏好 `settings.lang`。
- 未验证：WXML 渲染、真机 API（见 README「自测结果」）。
