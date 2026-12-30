# 合规说明

简体中文 | [English](COMPLIANCE.en.md)

本文说明本仓库各模块怎样调用 AI、额度从哪里扣、哪些事情本项目明确不做。规则会变化，**一律以腾讯云 / 微信官方文档为准**；本文的核对日期写在末尾。

## 1. 本项目明确不做的事

- 不提供 API 网关、反向代理、access token 转发。
- 不把小程序的 AI 额度包装成外部可调用的接口（例如「OpenAI 兼容接口」）。
- 不在任何代码、文档、示例里写真实的密钥、AppID、环境 ID。
- 不替用户开通付费服务、不开启自动续费或超额按量计费。

相关的 Issue 和 PR 会被直接关闭。

## 2. 小程序成长计划的额度来源规则

官方自 2026-12-24 起对成长计划 AI 资源包执行来源治理。赠送的 Token 与生图额度只认三类来源：

| 来源 | 说明 |
|---|---|
| 小程序基础库 | 小程序端 `wx.cloud.extend.AI`。生文需基础库 3.15.1+，生图需 3.17.4+ |
| 小程序调用的云函数 / 云托管 | 必须**以本次调用的用户身份**发起 AI 请求（`wx-server-sdk` 的 `cloud.createNewInstance({ user: { event, context } })`）；`wx-server-sdk` 需 4.0.3-beta.2+（4.x）。不带用户身份时按管理员身份发出，不算小程序来源 |
| 云开发控制台 | 控制台里的在线调试等 |

其他来源（例如拿 API Key 直接请求 HTTP API、OpenAI SDK 直连）不消耗赠送额度，改从云开发套餐扣除；模型未启用或套餐不能抵扣时直接失败。

## 3. 可抵扣的模型（截至核对日期）

| 期次 | 时间 | 文本模型 | 生图模型 |
|---|---|---|---|
| 二期 | 2026-07-01 ~ 2026-12-31 | hy4-flash、hy4、deepseek-v4.1-flash、deepseek-v4.1-flash-1017 | hy-image-v3.5-preview |
| 三期 | 2027-01-01 ~ 2027-06-30 | hy4-flash、hy4、deepseek-v4.1-flash-1214 | hy-image-v3.5 |

另外：deepseek-v4.1-flash 与 deepseek-v4.1-flash-1017 计划于 2027-01-22 下线；生文模型单次输入不能超过 50k Token，否则会触发风控暂停使用。小程序模块把模型清单做成了带日期的配置，到期自动提示并切换，具体见模块 README。

> **生图模型需要仓库所有者在 2027-01-01 前核对。** 官方成长计划页（核对日期 2026-12-30）三期的生图模型只列了 `hy-image-v3.5`，二期是 `hy-image-v3.5-preview`；本文件之前把两者都写成三期可用，已更正。使用指南目前只给出 `hy-image-v3.5-preview` 的调用方式（`modelPath`、返回结构），两个小程序和二期云函数都还在调用它，生图模型也没有做成带日期的配置。三期开始后 `-preview` 是否还能使用赠送的生图额度、`hy-image-v3.5` 怎么调用，要等官方文档更新后确认；生图额度用完后云开发套餐暂不支持抵扣，调用会失败。确认后一起改：两个小程序的 `services/ai-core.js`（`IMAGE_MODEL`）与 `scripts/check.js`（白名单），以及 `miniapp-toolbox/scripts/cloud-shared/models.js`（改完运行 `node scripts/sync-cloud-shared.js`）。

## 4. 各模块的调用方式

| 模块 | AI 调用 | 额度 |
|---|---|---|
| 综合工具箱、CloudBase AI 小程序模板 | 小程序端 `wx.cloud.extend.AI`；二期可选的云函数以用户身份调用 | 你自己环境的成长计划额度 / 套餐 |
| AI 聊天工作台（网页） | 浏览器直接请求你在设置页填写的接口，Key 只存在本机浏览器 | 与成长计划无关，由对应服务商计费 |
| 其他网页模块 | 不调用 AI | — |

## 5. 上线前请自行确认

- 小程序的服务类目、主体资质（个人主体不能使用部分 AI 类目）、内容安全审核、生成式 AI 相关的备案要求；
- 云开发套餐、资源点余量，以及是否开启了你不想要的按量计费；
- 隐私协议与用户告知。

## 参考资料

- [小程序成长计划](https://docs.cloudbase.net/ai/ai-inspire-plan)
- [小程序成长计划使用指南](https://docs.cloudbase.net/ai/ai-inspire-plan-guide)
- [小程序端 wx.cloud.extend.AI](https://developers.weixin.qq.com/miniprogram/dev/wxcloudservice/wxcloud/reference-sdk-api/extend/ai/client.html)
- [云函数 cloud.ai](https://developers.weixin.qq.com/miniprogram/dev/wxcloudservice/wxcloud/reference-sdk-api/extend/ai/server.html)
- [已下线模型列表](https://docs.cloudbase.net/ai/deprecated-models)

核对日期：2026-12-30。以上内容根据官方文档整理改写，如有出入以官方为准。
