# 进度记录 / PROGRESS

记录规则：每完成一步就更新本文件并提交。状态只写事实：**已验证** = 真的跑过；**模拟验证** = 用假环境跑过；**未验证** = 没有条件验证（例如真机、微信开发者工具）。时间为北京时间。

## 总览

| 编号 | 工作项 | 文件夹 | 分支 | PR | 状态 |
|---|---|---|---|---|---|
| 0 | 仓库开源底座 | 根目录 | `hub/00-foundation` | 待开 | 进行中 |
| A1 | 小程序综合工具箱（成熟版） | `miniapp-toolbox/` | `hub/a1-miniapp-toolbox` | — | 未开始 |
| A2 | 开源模板 cloudbase-miniapp-ai-starter | `cloudbase-miniapp-ai-starter/` | `hub/a2-miniapp-ai-starter` | — | 未开始 |
| A3 | 商场物业办公工具台 | `property-office-desk/` | `hub/a3-property-office-desk` | — | 未开始 |
| B8 | 智能排班求解器 | `shift-scheduler/` | `hub/b08-shift-scheduler` | — | 未开始 |
| B10 | 品牌设计生成器 | `brand-studio/` | `hub/b10-brand-studio` | — | 未开始 |
| B11 | 多模型 AI 聊天工作台 | `ai-chat-workbench/` | `hub/b11-ai-chat-workbench` | — | 未开始 |
| B12 | 物业安全巡检 PWA | `patrol-pwa/` | `hub/b12-patrol-pwa` | — | 未开始 |
| B13 | 个人知识库 | `knowledge-base/` | `hub/b13-knowledge-base` | — | 未开始 |
| B14 | 商场物业经营模拟游戏 | `mall-tycoon/` | `hub/b14-mall-tycoon` | — | 未开始 |
| C | 小程序二期方案（设计 + 云函数） | `miniapp-toolbox/cloudfunctions/` 等 | `hub/c-miniapp-phase2` | — | 未开始 |
| D | 收尾：总览、风格统一、验收报告 | 根目录 | `hub/d-wrap-up` | — | 未开始 |

不在本清单内：任务 3~7 由另一个会话负责，本会话不做、不改它的分支；任务 9 未分配给本会话。

## 合并顺序

分支按上表顺序叠加：每个分支都从上一个分支切出，所有 PR 都指向 `main`。**请按编号顺序合并**；先合并后面的 PR 会把前面的提交一起带进 `main`。只看某个 PR 自己的改动，用 PR 描述里给出的对比链接。

## 决策记录

| # | 决定 | 原因 |
|---|---|---|
| D-01 | 各模块平铺在仓库根目录，文件夹用英文短横线命名，中文名写在 README | 跨平台路径不出问题，方便单独复制某个模块 |
| D-02 | 每个工作项一个分支，按顺序叠加，PR 全部指向 `main` | 根目录的 README、PROGRESS、CHANGELOG 每个 PR 都会改，叠加后彼此不冲突 |
| D-03 | `dinglaoban-toolbox` 仓库只读参考；本仓库的小程序以其中已脱敏的开源版为底座重新整理，自用版里含真实环境 ID 的文件一律不复制 | 本仓库要公开，git 历史里一次都不能出现真实 ID |
| D-04 | 仓库首个提交（GitHub 网页创建）的作者邮箱属于个人信息，不改写历史，只在 `docs/repo-settings.md` 的公开前检查清单里提示 | 改写历史不可逆，需要你本人决定 |
| D-05 | 网页模块用经典脚本 + UMD，不用 ES 模块、不需要构建、不加载 CDN | 双击 `index.html` 就能用，断网可用 |
| D-06 | 所有 README 中英双语；新做的网页模块界面提供中英切换；物业办公台以中文为主 | 开源给大家用，同时照顾主要用户 |
| D-07 | CI 只跑一个 Node 22 任务：lint、格式检查、脱敏扫描、单测；浏览器冒烟测试本地运行，不进 CI | 私有仓库的 Actions 分钟数有限，不产生费用 |
| D-08 | 小程序模型清单做成带生效 / 截止日期的配置：2027-01-01 起成长计划三期只抵扣 hy4-flash、hy4、deepseek-v4.1-flash-1214 | 官方文档的期次表（见 docs/COMPLIANCE.md），避免用户在不知情时从套餐扣费 |
| D-09 | 小程序请求前估算输入 Token，超过安全阈值时裁剪上下文 | 官方规定单次输入超过 50k Token 会触发风控暂停 |
| D-10 | B 组模块和部分 A 组工作交给子代理在仓库外的工作目录并行开发，由本会话审查、集成、自测、提交 | 工作量大，并行能在额度有效期内做完；集成前统一过 lint、脱敏扫描和测试 |

## 工作日志

### 2026-12-30

- 读取参考仓库（只读）：任务 1 自用版、开源版、任务 2 办公工具台的代码、说明书和自测记录。
- 核对官方文档：小程序 `wx.cloud.extend.AI` 生文 / 流式 / 生图接口、`wx-server-sdk` 4.0.3 以用户身份调用、成长计划来源治理与期次模型表、已下线模型列表。
- 建立开源底座分支 `hub/00-foundation`：LICENSE、中英 README、CONTRIBUTING、行为准则、安全策略、工程约定、合规说明、仓库设置建议、Issue / PR 模板、CI、脱敏扫描与测试汇总脚本。
