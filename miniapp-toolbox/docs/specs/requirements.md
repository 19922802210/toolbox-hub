# 需求（综合工具箱）/ Requirements

简体中文 | [English](requirements.en.md)

## 背景 / Background

「综合工具箱」是面向最终用户的成品小程序（装上就能用），和开源模板 `cloudbase-miniapp-ai-starter` 共用同一套底座（AI 对话、生图、文案工坊、11 个本地工具、演示模式、中英双语、带日期的模型清单、单次输入长度保护）。本模块在底座之上增加工具箱独有的功能；底座修复与模板同步。

English: All-in-One Toolbox is the end-user edition built on the same base as the open-source template. This document lists what the toolbox adds.

## 范围 / Scope

| 编号 | 需求 | 验收 |
|---|---|---|
| R1 | 品牌与身份：显示名「综合工具箱 / All-in-One Toolbox」（app.json、语言包、关于页、我的页）；`projectname` 为 `miniapp-toolbox`，`appid` 为 `touristappid`；`package.json` 名称 `miniapp-toolbox`、版本 0.1.0、无开发依赖与 lint 脚本；去掉可单独拆仓用的开源文件 | `tb-pages.test.js`「品牌」用例 |
| R2 | 8 个纯本地工具：rmb、loan、countdown、diff、radix、color、regex、random。每个都有四件套页面、`logic.js` 纯函数、中英文案、注册到 `config/tools.js` 与 `app.json`、单测；结果可一键复制；输入有校验和清晰的错误提示 | `tb-<工具>.test.js`、`tb-tool-pages.test.js`、底座 `c4-pages.test.js` 对全部工具的静态检查 |
| R2.1 | 人民币大写：到分、含零读法、整、负数、最大值；数字千分位 | 官方示例与边界用例 |
| R2.2 | 房贷：等额本息、等额本金；期数、年利率、前 N 期明细、总利息 | 0 利率、1 期、360 期、600 期 |
| R2.3 | 倒数日：本地增删改、距今 / 已过天数、每年重复、置顶首页 | 2 月 29 日、置顶上限 3、损坏数据另存 |
| R2.4 | 文本对比：按行 LCS / Myers，着色，统计变化行数，输入上限防卡死 | 与 LCS 动态规划对照的最短编辑、上限与降级 |
| R2.5 | 进制：2 / 8 / 10 / 16 / 36，大整数 BigInt，非法输入提示 | BigInt 与逐位两条路径一致、1024 位上限 |
| R2.6 | 颜色：HEX / RGB / HSL 互转、预览、与黑白的 WCAG 对比度 | 已知对比度值、原值判断等级 |
| R2.7 | 正则：表达式 + 标志 + 文本，列出匹配与分组；文本长度与匹配数上限；灾难回溯防护；非法表达式提示 | 高风险写法清单全部拦下、安全写法不误报 |
| R2.8 | 随机：抽签不重复、随机数（范围、个数、是否重复）、骰子；优先 `wx.getRandomValues`，不支持时退回并提示 | 不重复、超过名单人数、降级提示 |
| R3 | 行业模板包：`config/template-packs.js`，通用办公包（12 个，始终开启）+ 物业安保（6）、电商运营（4）、自媒体（4）；字段填空式、占位用虚构数据、中英提示词 | `tb-packs.test.js` |
| R3.1 | 对话预设分包：「信息安全审查」放进物业安保包（理由见 design.md） | `tb-packs.test.js` |
| R3.2 | 设置页「模板包」：开关可选包（默认只开通用办公包）；文案工坊按包分组、关闭的包不显示；首页「功能入口」随之变化；纳入备份，旧备份按默认 | `tb-pages.test.js`、`tb-prefs.test.js` |
| R4 | 首页个性化：常用工具最多 8 个（工具或模板，设置里排序 / 移除），默认一组常用项；问候称呼可选填；倒数日置顶条目显示为首页小卡片；都存本地设置并纳入备份 | `tb-pages.test.js`、`tb-prefs.test.js` |
| R5 | 测试：`node --test` 全部通过；`scripts/check.js` 全部规则通过 | 见 README「自测结果」 |
| R6 | 文档：README 中英文（定位、功能、快速开始、配置、模板包、备份、FAQ、路线图含二期云同步、合规、自测三栏），截图位置预留 | README.md、README.en.md |
| R7 | 工程：仓库根 ESLint、Prettier、脱敏扫描通过 | 交付报告 |

## 非目标 / Non-goals

- 不加云函数或服务端代码（二期另有子任务）；不做 API 网关、反向代理、token 转发。
- 不改底座里与新功能无关的逻辑（模型清单、AI 服务、错误码、存储底层、已有页面的样式）。
- 不引入新的第三方库。
