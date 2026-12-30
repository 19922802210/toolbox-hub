# 二期部署步骤（仅文档，不要自动执行）

简体中文 | [English](deploy.en.md)

> ## ⚠️ 需仓库所有者确认后手动执行
>
> 下面的步骤会在你的云开发环境里创建集合、部署云函数，部署后每次使用都会消耗资源点。本仓库的开发过程**没有在任何真实环境执行过这些步骤**（没有部署、没有登录任何腾讯云或微信账号），所以每一步的界面位置、按钮名称都可能与你看到的不同，以官方控制台为准。执行前先读完 [resource-estimate.md](resource-estimate.md) 和本文第 12 节的费用自查清单。

> **English summary.** Manual deployment guide for the optional phase-2 cloud features — **to be executed by the repository owner only after review**; nothing here has been run by the project. Steps: check the environment uses Cloud Functions **V1** and the classic document database; configure the mini program for real mode; create the collections `hub_items`, `hub_usage`, `hub_meta` with the recommended indexes; set each collection's security rule to `{"read": false, "write": false}` (or "no permission" on `database_v2`); upload `hub-sync`, `hub-usage` and `hub-ai` with "install dependencies in the cloud"; set timeout and memory (10 s / 256 MB, 5 s / 128 MB, 160 s / 128 MB); confirm no HTTP access or gateway route points to these functions; verify on a test or trial build with the in-app diagnostics; know how to roll back; go through the cost checklist.

核对日期：2026-12-30。

## 1. 前置条件

| 条件 | 说明 |
|---|---|
| 自己的小程序 AppID | 游客模式 `touristappid` 不能用云开发 |
| 已开通的云开发环境 | 建议个人版或以上。免费体验版的云函数超时固定 3 秒，`hub-ai` 基本不可用；同步可以用，但每月只有 3,000 点 |
| 微信开发者工具 | 稳定版即可，用来上传云函数和体验版 |
| 小程序端已能在真实模式运行 | 按模块 [README「快速开始 → 第 3 步：填配置，真实调用 AI」](../../README.md#第-3-步填配置真实调用-ai)配置好 `config.js` 与 `project.config.json` 的 AppID |
| 时间 | 第一次部署加验证大约 30~60 分钟 |

本方案只需要上面这些，不需要任何密钥、API Key 或额外的付费服务。

## 2. 先判断环境类型（不符合就不要部署）

1. **云函数版本**：云开发控制台 → 云函数 → 新建云函数，看「配置信息 → 环境配置」：显示「内存配置」的是云函数 V1（可以部署）；显示「实例规格（0.5 核 1 GB 等）」的是云函数 V2（**不要部署**：V2 按实例运行时长计费，每次零星调用约 1.83 点，开发者工具也不能部署，见 [云函数 V2 说明](https://docs.cloudbase.net/cloud-function/v2)）。看完取消，不用真的新建。
2. **数据库类型**：控制台「数据库」里能新建集合、权限设置里有「自定义安全规则」的，是原有的云数据库（`database`）；使用 PostgreSQL 的环境（`database_v2`）只有基础权限，第 5 步改用「无权限」（[说明](https://docs.cloudbase.net/database/introduce)）。
3. **计费模式**：控制台「套餐用量」里确认是资源点计费，记下当月剩余资源点。

## 3. 小程序端

1. 确认真实模式：编译后页面顶部没有「演示模式」提示条，「我的 → 关于」里显示了环境 ID。
2. `project.config.json` 已包含 `"cloudfunctionRoot": "cloudfunctions/"`（本仓库已加）。开发者工具左侧的 `cloudfunctions` 目录会显示当前环境名；如果显示「未选择环境」，右键它选择你的环境。
3. `cloudfunctions/database-rules/` **不是云函数**，不要对它点上传。

## 4. 创建集合与索引

云开发控制台 → 数据库 → 新建集合，依次创建（名字必须一致）：

| 集合 | 索引（索引管理 → 新建） |
|---|---|
| `hub_items` | 组合索引：`_openid` 升序 + `serverAt` 升序 |
| `hub_usage` | 组合索引：`_openid` 升序 + `day` 降序 |
| `hub_meta` | 不需要额外索引 |

预期结果：三个集合都是空的。漏建集合时，小程序诊断会提示「云数据库集合还没建」（错误码 `E_DB`，原因 `collection`）。

## 5. 配置安全规则

每个集合 → 权限设置 → 自定义安全规则，粘贴（与 `cloudfunctions/database-rules/*.json` 相同）：

```json
{
  "read": false,
  "write": false
}
```

- 含义：小程序端、Web 端不能直接读写；云函数不受影响（[安全规则](https://docs.cloudbase.net/database/security-rules)）。
- `database_v2` 环境：集合权限选「无权限」。
- 为什么不用「仅创建者可读写」：见 [database-rules/README.md](../../cloudfunctions/database-rules/README.md)。

## 6. 上传并部署云函数

在开发者工具里，对 `cloudfunctions` 下的三个目录依次操作：

1. 右键 `hub-sync` → **上传并部署：云端安装依赖（不上传 node_modules）**。
2. 右键 `hub-usage` → 同上。
3. 右键 `hub-ai` → 同上。`hub-ai` 是可选能力，不需要服务端生成可以不部署（诊断里它会显示「云函数还没部署」，不影响同步）。

依赖说明：`package.json` 里写的是 `wx-server-sdk: ^4.0.3`（官方要求 4.0.3-beta.2 及以上才能以用户身份调用 AI；截至核对日期 npm 上 4.0.3 是正式版），`hub-ai` 另外显式声明 `@cloudbase/ai: ^2.32.0`（调用 `hy-image-v3.5-preview` 需要 ≥ 2.32.0，[官方说明](https://docs.cloudbase.net/ai/image-model/wx-server-sdk)）。云端安装依赖时会按这两个范围取最新的兼容版本。

预期结果：控制台「云函数」列表里出现三个函数，状态正常。

## 7. 超时、内存与环境变量

控制台 → 云函数 → 选中函数 → 函数配置 → 编辑：

| 函数 | 超时 | 内存 | 说明 |
|---|---|---|---|
| `hub-sync` | 10 秒 | 256 MB | 每次只做几次数据库读写，正常在 1 秒内 |
| `hub-usage` | 5 秒 | 128 MB | |
| `hub-ai` | 160 秒 | 128 MB | 生图最长等 150 秒；内存小，等待模型时计费也少 |

`config.json` 里也写了相同的 `timeout`、`memorySize`，但开发者工具上传时是否读取这两个字段**没有核实**，以控制台显示为准。V1 普通云函数的超时范围是 1~900 秒、内存 64~3072 MB（[基础配置](https://docs.cloudbase.net/cloud-function/function-configuration/config)）。

环境变量（可选，同一页面）：

- 调整上限：`HUB_LIMIT_AI_TEXT=30` 之类，完整列表见 [design.md §12](design.md)。
- 体验版验证完成、准备给更多人用时，可以设 `HUB_ALLOWED_SOURCES=wx_client`，只接受小程序客户端调用（开发者工具的调用会被拒绝）。

## 8. 确认没有开启 HTTP 访问

三个函数都只应被小程序通过 `wx.cloud.callFunction` 调用：

1. 控制台 → 云函数 → 每个函数的「触发管理 / HTTP 访问服务」里没有任何触发器或访问路径。
2. 控制台 → HTTP 访问服务 / HTTP 网关（名称以控制台为准）里没有指向 `hub-sync`、`hub-usage`、`hub-ai` 的路由。
3. 即使将来误配了，云函数也会拒绝 `SOURCE` 不是小程序的调用（`E_SOURCE_DENIED`），但不要依赖这一点。

可选加固（设置后务必按第 9 步重新验证，出问题就改回）：

- **客户端维度限频**：控制台 → 环境配置 → 安全管控 → 云函数限频，对三个函数选「客户端维度：UserID」，阈值 1~5 QPS（[限频设置](https://docs.cloudbase.net/envconfig/ratelimit/intro)）。
- **函数级权限控制**：控制台 → 云函数 → 权限控制。官方说明里的表达式（如 `auth != null`）对小程序用户调用是否生效**未核实**，不确定时保持默认（[访问控制](https://docs.cloudbase.net/cloud-function/security-rules)）。

## 9. 用测试号 / 体验版验证

先在开发者工具里验证，再上传体验版用真机验证（真机才能看到真实的网络与身份行为）。每一步的预期结果：

| # | 操作 | 预期 |
|---|---|---|
| 1 | 我的 → 设置 → 「云同步（实验）」 | 进入云同步页，状态「未开启」，没有任何云端调用（控制台云函数调用次数不变） |
| 2 | 打开开关 → 确认 | 提示「云同步已开启」，随后「同步完成：下载 0，上传 N」（N = 你的会话、收藏、画廊、草稿数 + 1 份设置） |
| 3 | 诊断 → 检查云函数连接 | 三行都「正常（xx 毫秒）」。对照：`E_NOT_DEPLOYED` 未部署；「集合还没建」见第 4 步；`E_SOURCE_DENIED` 调用来源不在允许列表（若你设置过 `HUB_ALLOWED_SOURCES`，开发者工具会被拒，这是预期）；`E_NO_USER` 取不到 OPENID（开发者工具「云端测试」不带用户身份，会出现这个，属正常） |
| 4 | 控制台 → 数据库 → `hub_items` | 有文档；`_openid` 是你的 OPENID；`body` 是 JSON 文本；`hub_meta` 有 1 条，`hub_usage` 有今天 1 条 |
| 5 | 在开发者工具调试器 Console 执行 `wx.cloud.database().collection('hub_items').get()` | 报权限错误或返回空列表（安全规则禁止直连） |
| 6 | 用同一个微信号在第二台设备打开体验版，开启同步 | 拉到第一台设备的数据（画廊显示为缺文件，可复用提示词）；在任一台修改后另一台同步即收到 |
| 7 | 让另一位体验成员开启同步 | 看不到你的数据；控制台里出现第二个 `_openid` |
| 8 | 两台设备离线时改同一个会话标题，再分别同步 | 较晚的修改胜出；页面「最近的冲突」有提示 |
| 9 | 一次删除 10 条以上收藏后同步 | 提示「要同步删除吗？」；选「从云端恢复」后收藏回来 |
| 10 | 对话两三次 → 立即同步 → 我的云端用量 → 刷新 | 今天的调用次数增加（数字是估算） |
| 11 | 诊断 → 测试云端生成（部署了 hub-ai 时） | 「云端回复：云端生成正常」；控制台「AI 模型用量」里成长计划 Token 有增加，说明是以用户身份、按小程序来源调用的。`E_AI_IDENTITY` 说明依赖版本不对：查看云端安装后的 `wx-server-sdk` 版本 |
| 12 | 我的云端数据 → 导出 → 复制 JSON | 剪贴板里是 `"kind":"cloud-export"` 的 JSON，包含你的条目 |
| 13 | 我的云端数据 → 删除 → 两次确认 | 提示已删除、开关关闭；控制台三个集合里你的文档都消失，本机数据不变 |
| 14 | 关闭开关后切到后台再回来几次 | 控制台云函数调用次数不再增加 |
| 15 | 一两天后看控制台「套餐用量」「用量明细」 | 与 [resource-estimate.md](resource-estimate.md) 的估算对比，偏差大时按[计费分析](https://docs.cloudbase.net/logger/billing-usage)逐项核对 |

## 10. 可选：开启内容安全检查（hub-ai）

1. 在 `cloudfunctions/hub-ai/config.json` 的 `permissions.openapi` 里加入 `"security.msgSecCheck"`，重新「上传并部署」（权限配置有约 10 分钟缓存）。
2. 控制台给 `hub-ai` 加环境变量 `HUB_AI_CONTENT_CHECK=1`。
3. 验证：诊断 → 测试云端生成仍然正常。检查接口不可用时，生成会被拒绝而不是放行（错误码 `E_INTERNAL`）。
4. 该接口的参数与额度以官方文档为准（本次核对时官方页面地址无法访问，未能核实最新参数）。

## 11. 回滚与关闭

| 目的 | 做法 | 影响 |
|---|---|---|
| 单个用户不用了 | 用户在云同步页关闭开关 | 不再调用云端；本机与云端数据都保留 |
| 用户删除自己的云端数据 | 云同步页 → 删除我的云端数据 | 只删这个用户的数据 |
| 全局暂停（保留数据） | 控制台删除三个云函数 | 客户端收到「云函数还没部署」后暂停自动同步，不再产生调用费用；之后可重新部署恢复 |
| 回滚云函数代码 | 用上一个版本的代码重新「上传并部署」 | 数据结构 `schema: 1` 不变时可以直接回滚 |
| 回滚小程序端 | 上传上一个版本的体验版 / 正式版 | 旧版本没有云同步入口，不会调用云端 |
| 彻底移除 | 先导出（控制台数据库导出或让用户自行导出），再删除三个云函数和三个集合 | 不可恢复 |

## 12. 费用自查清单

- [ ] 环境是资源点计费；用 `hub-ai` 时是个人版或以上（不是免费体验版）
- [ ] **没有**开启「超限按量付费」（否则超出部分直接计费）
- [ ] 确认能收到资源点余额告警（官方在余额低于 10% 时通过邮件和控制台告警）
- [ ] 云函数是 V1（第 2 步）
- [ ] 三个函数没有 HTTP 访问服务或网关路由（第 8 步）
- [ ] 没有为这三个函数开启预置并发（会产生闲置费用）
- [ ] 没有开启高级日志或投递 CLS（或已了解其计费）
- [ ] 内存与超时按第 7 步设置（`hub-ai` 128 MB）
- [ ] 每日上限按你的用户规模调整过（默认值见 design.md §12）
- [ ] 部署后第一周每天看一次「套餐用量」，与估算对比
- [ ] 不再需要时按第 11 节暂停或移除

## 13. 常见问题

**上传时报 ResourceNotFound.Namespace？** 你的环境是云函数 V2，开发者工具不能部署，本方案也不适配 V2（第 2 步）。

**诊断里 hub-ai 显示未部署，同步正常？** 正常。`hub-ai` 是可选的，不部署不影响同步与用量。

**为什么开发者工具「云端测试」调不通？** 云端测试不带小程序用户身份，云函数取不到 OPENID 会拒绝（`E_NO_USER`）。请在小程序里通过云同步页的诊断验证。

**能不能让网页或别的系统也调用这些函数？** 不能，也不应该。本项目不提供网关、反向代理或 token 转发；成长计划额度只认小程序来源。

**每天的同步次数用完了怎么办？** 当天暂停，第二天北京时间 0 点后自动恢复；本机照常使用。需要的话调高 `HUB_LIMIT_SYNC_CALLS`，并重新估算费用。
