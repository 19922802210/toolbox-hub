# 更新日志 / Changelog

格式参考 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，版本号遵循 [语义化版本](https://semver.org/lang/zh-CN/)。

## [未发布] / Unreleased

### 新增 / Added

- 仓库开源底座：MIT 许可证、中英文 README、贡献指南、行为准则、安全策略、Issue / PR 模板、CI（lint、格式检查、脱敏扫描、单测）、工程约定与合规说明。
- 脱敏扫描脚本 `scripts/sanitize-scan.js`：识别小程序原始 ID / AppID、环境 ID 形态、各类密钥、手机号、身份证号、个人邮箱、本机路径，支持仓库外的私有词表。
- 子项目测试汇总脚本 `scripts/run-tests.js`。
