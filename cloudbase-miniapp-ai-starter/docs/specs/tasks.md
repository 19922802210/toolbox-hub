# 任务（开源版）/ Tasks

- [x] T1 复制自用版为 cloudbase-miniapp-ai-starter，写 docs/specs 与进度记录（现已并入 CHANGELOG）
- [x] T2 新增 config.example.js、utils/config.js（含演示模式判定）与单测
- [x] T3 app.js 改读统一配置，演示模式不调用 wx.cloud.init；scripts/check.js 规则 6 改为新机制
- [x] T4 project.config.json 占位 appid；.gitignore；package.json 改名、0.1.0、MIT
- [x] T5 脱敏：名字、环境 ID、工作痕迹文案（模板改为邮件草稿、活动策划；预设改为文字审校），测试同步
- [x] T6 `node --test` 与 `node scripts/check.js` 通过，提交
- [x] T7 演示模式：预置回复、打字机、占位图、提示条、示例数据
- [x] T8 中英双语界面：utils/i18n.js、locales、各页面与组件、设置页语言选项、备份兼容、单测与 check.js 规则 11/12
- [x] T9 开源标配文件、ESLint、CI、README / Open-source files, ESLint, CI, README
- [x] T10 0.2.0：带日期的模型清单、单次输入长度保护、并发超限错误码、游客模式演示、预览审查回归修复（演示消息 id、按钮宽度、禁用态、首页宫格、check.js 跳过 .tmp）/ Dated model list, input guard, concurrency errors, tourist-mode demo, preview-review regression fixes
- [ ] T11 在微信开发者工具和真机上验证 / Verify in WeChat DevTools and on a device (needs DevTools)

English: T1–T8 cover copying and sanitizing the base, the unified config with demo-mode detection, the demo mode itself and the zh / en UI; T9 adds the open-source files; T10 is the 0.2.0 maturity work; T11 needs DevTools and a real device.
