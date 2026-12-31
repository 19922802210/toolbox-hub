# 审查报告

简体中文 | [English](README.en.md)

内核质量线（`core-quality` 分支）对各模块的审查结果。审查方法和合格标准见 [QUALITY.md](../QUALITY.md)。

| 编号 | 对象 | 分支 / PR | 报告 | 状态 |
|---|---|---|---|---|
| 0 | 仓库开源底座 | `hub/00-foundation` / #1 | [00-foundation.md](00-foundation.md) | 已审查，修复在 `core-quality` |
| UI | 界面线：设计系统、小程序预览器 | `ui-polish` / #2 | [ui-polish.md](ui-polish.md) | 三轮审查：U-01～U-12 全部已修复并复查 |
| 3 | 仓库工具自审（独立审查） | `core-quality` | [round3-tooling.md](round3-tooling.md) | 27 项（独立审查 26 项，CI 上发现 1 项）：修复 26 项，1 项为已知限制 |
| 4-UI | 界面线第四轮：预览器解析与运行时、存储模拟、设计系统 | `ui-polish` / #8 → #9 | [round4-ui.md](round4-ui.md) | 25 项全部修复，30 项回归测试 |
| 4-A | 综合工具箱（A1）与 CloudBase AI 小程序模板（A2） | `hub/a1…`、`hub/a2…` / #18、#19 | [round4-a1-a2.md](round4-a1-a2.md) | 20 项：修复 17 项，部分修复 1 项，2 项待产品决定 |
| 4-B8 | 智能排班求解器（B8）：独立校验器与穷举对拍 | `main` 上的 `shift-scheduler/` / #32 | [round4-b8.md](round4-b8.md) | 9 项：修复 8 项，1 项是设计取舍；1,663 个可穷举项目与求解器全部一致 |
| 终审 | 内核测试终审：全量单测、覆盖率、lint、脱敏历史扫描、依赖安全 | `main` 的 `32779fb` | [final-audit.md](final-audit.md) | 门槛全部通过；4 个问题修复 3 个，1 个是上游依赖风险 |

## 故障复盘

| 日期 | 事件 | 报告 |
|---|---|---|
| 2026-12-30 | CI 历史扫描失败：GitHub 合并提交标题里的账号名形似手机号 | [incident-2026-12-30-ci.md](incident-2026-12-30-ci.md) |

每份报告包含：审查范围与方法、发现的问题（级别、复现方式、处理）、脱敏自查结果、留给所有者决定的事项。
