# 任务（综合工具箱）/ Tasks

简体中文 | [English](tasks.en.md)

需求对照见 [requirements.md](requirements.md)，设计见 [design.md](design.md)。

- [x] T1 品牌与身份：app.json、语言包品牌名、关于页品牌卡片、我的页标题、project.config、package.json；删除模块内的 LICENSE、CONTRIBUTING、`.github/`、ESLint 配置、lock 文件和发布草稿（R1）
- [x] T2 文案扩展层 `locales/merge.js` 与 `toolbox-*.js`；新图标 `utils/icons-toolbox.js`
- [x] T3 8 个工具的纯函数与单测：rmb、loan、countdown、diff、radix、color、regex、random（R2）
- [x] T4 8 个工具页面，注册到 `config/tools.js` 与 `app.json`；页面流程测试（R2）
- [x] T5 `config/template-packs.js`：14 个行业模板、3 个行业预设、中英文案、演示成稿（R3、R3.1）
- [x] T6 文案工坊按包分组、对话预设按包过滤、首页功能入口随包变化（R3.2）
- [x] T7 `utils/prefs.js`；模板包页、首页个性化页；设置页「个性化」卡片（R3.2、R4）
- [x] T8 首页：称呼问候、倒数日卡片、常用工具宫格（R4）
- [x] T9 备份扩展：倒数日、个性化设置校验、旧备份与模板备份兼容（R3.2、R4）
- [x] T10 底座测试按新数量更新（工具 11 → 19、项目名、备份标识）；`node --test`、`scripts/check.js` 通过（R5）
- [x] T11 README 中英文、CHANGELOG、docs/specs（R6）
- [x] T12 仓库根 ESLint、Prettier、脱敏扫描通过（R7）
- [x] T13 预览审查问题的回归修复：演示消息补 id、style v2 下按钮撑满、禁用按钮可读、`check.js` 跳过 `.tmp/`、首页宫格去掉重复的「我的」
- [ ] T14 在微信开发者工具和真机上验证（需要开发者工具；README 截图是近似渲染）
