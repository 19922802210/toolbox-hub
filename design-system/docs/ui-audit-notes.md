## 人工确认 / Checked by hand

- **⚠ 组件页「中」**：分段控件里点已经选中的那一项，不触发 change，这是分段控件的标准行为，不是假按钮。
  **⚠ Components page, “M”**: tapping the segment that is already selected does not fire `change`. That is standard segmented-control behavior, not a dead button.
- **· 总览页「全部功能」面板里的 12 个入口**：面板默认收起，巡检时不可见。人工打开面板逐个点过，都会跳到对应的详情页；处理函数 `onSheetModule` 的存在由 `npm test` 的静态检查保证。
  **· The 12 entries in the overview “All features” sheet**: the sheet is closed by default, so the audit cannot see them. Each was opened and tapped by hand and goes to its detail page; `npm test` checks statically that `onSheetModule` exists.
- **· 其余未点击项**：都在条件渲染的区域里（例如三态切换后才出现的按钮），对应状态的截图见 `docs/screenshots/`。
  **· Other elements not clicked**: they live in conditionally rendered areas (for example buttons that only appear after switching states). Screenshots of those states are in `docs/screenshots/`.
- 巡检按中文界面跑；英文界面用的是同一套页面和处理函数，只换了文案（`data/i18n.js`），文案的中英 key 对应和 WXML 里引用的 key 由 `npm test` 检查。
  The audit runs on the Chinese UI. The English UI uses the same pages and handlers with different strings (`data/i18n.js`); `npm test` checks that the Chinese and English keys match and that every key used in WXML exists.
