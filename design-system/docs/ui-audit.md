# 无假按钮巡检报告

由 `tools/wx-preview/audit.js` 自动生成：逐个点击页面上绑定了 tap / longpress 的元素，记录有没有可见效果。
✓ 有效果　⚠ 没有可见效果（需要人工确认）　✗ 缺方法或报错　· 当前不可见未点击

## pages/overview/index

| # | 元素 | 文字 | 绑定 | 结果 | 说明 |
|---|---|---|---|---|---|
| 1 | `view.dl-avatar.avatar` | 丁 | `tap:onAvatar` | ✓ | switchTab、setData、navigate |
| 2 | `view.action` | 说明 | `tap:onAction` | ✓ | setData |
| 3 | `view.dl-card.dl-card--hero.hero` | 本月营收（元） 12.4% 128,460 近  | `tap:onHero` | ✓ | setData、navigate |
| 4 | `view.more` | 全部 | `tap:onMore` | ✓ | setData |
| 5 | `view.dl-grid-item.module.dl-fade-up` | 智能排班 | `tap:onModule` | ✓ | setData、navigate |
| 6 | `view.dl-grid-item.module.dl-fade-up` | 安全巡检 | `tap:onModule` | ✓ | setData、navigate |
| 7 | `view.dl-grid-item.module.dl-fade-up` | AI 助手 | `tap:onModule` | ✓ | setData、navigate |
| 8 | `view.dl-grid-item.module.dl-fade-up` | 知识库 | `tap:onModule` | ✓ | setData、navigate |
| 9 | `view.dl-grid-item.module.dl-fade-up` | 客户 | `tap:onModule` | ✓ | setData、navigate |
| 10 | `view.dl-grid-item.module.dl-fade-up` | 收支 | `tap:onModule` | ✓ | setData、navigate |
| 11 | `view.dl-grid-item.module.dl-fade-up` | 物业办公 | `tap:onModule` | ✓ | setData、navigate |
| 12 | `view.dl-grid-item.module.dl-fade-up` | 工具箱 | `tap:onModule` | ✓ | setData、navigate |
| 13 | `view.more` | 查看全部 | `tap:onMore` | ✓ | switchTab、setData、navigate、storage |
| 14 | `view.dl-list-item.todo` | 核对 12 月排班表 今天 18:00 前 ·  | `tap:onTodo` | ✓ | setData、vibrate |
| 15 | `view.dl-list-item.todo` | 夜间巡检 · B 区 李四 · 22:00 进行 | `tap:onTodo` | ✓ | setData、vibrate |
| 16 | `view.dl-list-item.todo.done` | 示例公司 物业费到账确认 ¥ 12,800 ·  | `tap:onTodo` | ✓ | setData、vibrate |
| 17 | `view.dl-list-item.todo` | 地下车库照明报修 待派单 · 赵六上报 紧急 | `tap:onTodo` | ✓ | setData、vibrate |
| 18 | `view.dl-grid-item` | 智能排班 | `tap:onSheetModule` | · | 当前不可见（条件渲染或在弹层里），未点击 |
| 19 | `view.dl-grid-item` | 安全巡检 | `tap:onSheetModule` | · | 当前不可见（条件渲染或在弹层里），未点击 |
| 20 | `view.dl-grid-item` | AI 助手 | `tap:onSheetModule` | · | 当前不可见（条件渲染或在弹层里），未点击 |
| 21 | `view.dl-grid-item` | 知识库 | `tap:onSheetModule` | · | 当前不可见（条件渲染或在弹层里），未点击 |
| 22 | `view.dl-grid-item` | 客户 | `tap:onSheetModule` | · | 当前不可见（条件渲染或在弹层里），未点击 |
| 23 | `view.dl-grid-item` | 收支 | `tap:onSheetModule` | · | 当前不可见（条件渲染或在弹层里），未点击 |
| 24 | `view.dl-grid-item` | 物业办公 | `tap:onSheetModule` | · | 当前不可见（条件渲染或在弹层里），未点击 |
| 25 | `view.dl-grid-item` | 工具箱 | `tap:onSheetModule` | · | 当前不可见（条件渲染或在弹层里），未点击 |
| 26 | `view.dl-grid-item` | 通知公告 | `tap:onSheetModule` | · | 当前不可见（条件渲染或在弹层里），未点击 |
| 27 | `view.dl-grid-item` | 合同 | `tap:onSheetModule` | · | 当前不可见（条件渲染或在弹层里），未点击 |
| 28 | `view.dl-grid-item` | 物料 | `tap:onSheetModule` | · | 当前不可见（条件渲染或在弹层里），未点击 |
| 29 | `view.dl-grid-item` | 数据 | `tap:onSheetModule` | · | 当前不可见（条件渲染或在弹层里），未点击 |
| 30 | `view.item.on` | 总览 | `tap:onTap` | ✓ | pageScrollTo |
| 31 | `view.item` | 组件 | `tap:onTap` | ✓ | vibrate、switchTab、setData、navigate |
| 32 | `view.item` | 状态 | `tap:onTap` | ✓ | vibrate、switchTab、setData、navigate、storage |
| 33 | `view.item` | 我的 | `tap:onTap` | ✓ | vibrate、switchTab、setData、navigate |

## pages/components/index

| # | 元素 | 文字 | 绑定 | 结果 | 说明 |
|---|---|---|---|---|---|
| 1 | `view.item` | 小 | `tap:onTap` | ✓ | setData |
| 2 | `view.item.on` | 中 | `tap:onTap` | ⚠ | 处理函数执行了，但没有可见效果 |
| 3 | `view.item` | 大 | `tap:onTap` | ✓ | setData |
| 4 | `dl-button` | 新建排班 | `tap:onPrimary` | · | 当前不可见（条件渲染或在弹层里），未点击 |
| 5 | `button.btn.primary.md` |  | `tap:onTap` | ✓ | setData |
| 6 | `dl-button` | 导出 | `tap:onSoft` | · | 当前不可见（条件渲染或在弹层里），未点击 |
| 7 | `button.btn.soft.md` |  | `tap:onTap` | ✓ | setData |
| 8 | `dl-button` | 取消 | `tap:onSecondary` | · | 当前不可见（条件渲染或在弹层里），未点击 |
| 9 | `button.btn.secondary.md` |  | `tap:onTap` | ✓ | setData |
| 10 | `dl-button` | 更多 | `tap:onGhost` | · | 当前不可见（条件渲染或在弹层里），未点击 |
| 11 | `button.btn.ghost.md` |  | `tap:onTap` | ✓ | setData |
| 12 | `dl-button` | 删除 | `tap:onDelete` | · | 当前不可见（条件渲染或在弹层里），未点击 |
| 13 | `button.btn.danger-soft.md` |  | `tap:onTap` | ✓ | setData |
| 14 | `dl-button` | 保存（模拟 1.2 秒） | `tap:onSave` | · | 当前不可见（条件渲染或在弹层里），未点击 |
| 15 | `button.btn.primary.lg` |  | `tap:onTap` | ✓ | setData |
| 16 | `view.dl-list-item` | 张 张三 保安主管 · A 区 在岗 | `tap:onPerson` | ✓ | setData |
| 17 | `view.dl-list-item` | 李 李四 巡检员 · B 区 夜班 | `tap:onPerson` | ✓ | setData |
| 18 | `view.dl-list-item` | 王 王五 财务 · 示例公司 调休 | `tap:onPerson` | ✓ | setData |
| 19 | `view.dl-list-item` | 赵 赵六 维修工 · 地下车库 外出 | `tap:onPerson` | ✓ | setData |
| 20 | `dl-cell` |  | `tap:onRemindRow` | ✓ | setData |
| 21 | `view.cell.border` | 提前提醒 交班前 15 分钟 | `tap:onTap` | ✓ | setData |
| 22 | `view.cell.border` | 排班规则 连续夜班 ≤ 2 | `tap:onTap` | ✓ | setData、navigate |
| 23 | `view.cell.border` | 巡检路线 8 个点位 | `tap:onTap` | ✓ | setData、navigate |
| 24 | `dl-button` | 保存 | `tap:onSubmit` | · | 当前不可见（条件渲染或在弹层里），未点击 |
| 25 | `button.btn.primary.md` |  | `tap:onTap` | ✓ | setData |
| 26 | `view.item` | 总览 | `tap:onTap` | ✓ | vibrate、switchTab、setData、navigate |
| 27 | `view.item.on` | 组件 | `tap:onTap` | ✓ | pageScrollTo |
| 28 | `view.item` | 状态 | `tap:onTap` | ✓ | vibrate、switchTab、setData、navigate、storage |
| 29 | `view.item` | 我的 | `tap:onTap` | ✓ | vibrate、switchTab、setData、navigate |

## pages/states/index

| # | 元素 | 文字 | 绑定 | 结果 | 说明 |
|---|---|---|---|---|---|
| 1 | `view.item.on` | 加载 | `tap:onTap` | ✓ | setData |
| 2 | `view.item` | 空 | `tap:onTap` | ✓ | setData |
| 3 | `view.item` | 出错 | `tap:onTap` | ✓ | setData |
| 4 | `view.item` | 断网 | `tap:onTap` | ✓ | setData |
| 5 | `view.item` | 正常 | `tap:onTap` | ✓ | setData |
| 6 | `dl-button` | 成功提示 | `tap:onToastSuccess` | · | 当前不可见（条件渲染或在弹层里），未点击 |
| 7 | `button.btn.secondary.md` |  | `tap:onTap` | ✓ | setData |
| 8 | `dl-button` | 错误提示 | `tap:onToastError` | · | 当前不可见（条件渲染或在弹层里），未点击 |
| 9 | `button.btn.secondary.md` |  | `tap:onTap` | ✓ | setData |
| 10 | `dl-button` | 处理中提示 | `tap:onToastLoading` | · | 当前不可见（条件渲染或在弹层里），未点击 |
| 11 | `button.btn.secondary.md` |  | `tap:onTap` | ✓ | setData |
| 12 | `dl-button` | 危险确认 | `tap:onConfirm` | · | 当前不可见（条件渲染或在弹层里），未点击 |
| 13 | `button.btn.danger-soft.md` |  | `tap:onTap` | ✓ | setData |
| 14 | `dl-button` | 操作菜单 | `tap:onMenu` | · | 当前不可见（条件渲染或在弹层里），未点击 |
| 15 | `button.btn.secondary.md` |  | `tap:onTap` | ✓ | setData |
| 16 | `dl-button` | 底部面板 | `tap:onSheet` | · | 当前不可见（条件渲染或在弹层里），未点击 |
| 17 | `button.btn.secondary.md` |  | `tap:onTap` | ✓ | setData |
| 18 | `dl-button` | 遮罩加载 | `tap:onOverlay` | · | 当前不可见（条件渲染或在弹层里），未点击 |
| 19 | `button.btn.soft.md` |  | `tap:onTap` | ✓ | setData |
| 20 | `view.item.on` | 全部 | `tap:onTap` | · | 当前不可见（条件渲染或在弹层里），未点击 |
| 21 | `view.item` | 待办 | `tap:onTap` | · | 当前不可见（条件渲染或在弹层里），未点击 |
| 22 | `view.item` | 已完成 | `tap:onTap` | · | 当前不可见（条件渲染或在弹层里），未点击 |
| 23 | `dl-button` | 应用筛选 | `tap:onApplyFilter` | · | 当前不可见（条件渲染或在弹层里），未点击 |
| 24 | `button.btn.primary.lg` |  | `tap:onTap` | · | 当前不可见（条件渲染或在弹层里），未点击 |
| 25 | `view.item` | 总览 | `tap:onTap` | ✓ | vibrate、switchTab、setData、navigate |
| 26 | `view.item` | 组件 | `tap:onTap` | ✓ | vibrate、switchTab、setData、navigate |
| 27 | `view.item.on` | 状态 | `tap:onTap` | ✓ | pageScrollTo |
| 28 | `view.item` | 我的 | `tap:onTap` | ✓ | vibrate、switchTab、setData、navigate |

## pages/mine/index

| # | 元素 | 文字 | 绑定 | 结果 | 说明 |
|---|---|---|---|---|---|
| 1 | `dl-cell` |  | `tap:onTheme` | ✓ | setData |
| 2 | `view.cell.border` | 外观 跟随系统 | `tap:onTap` | ✓ | setData |
| 3 | `dl-cell` |  | `tap:onLocale` | ✓ | setData |
| 4 | `view.cell.border` | 组件内置文案 确定、取消、重试等按钮文字 中文 | `tap:onTap` | ✓ | setData |
| 5 | `dl-cell` |  | `tap:onAbout` | ✓ | setData、navigate |
| 6 | `view.cell.border` | 关于设计系统 | `tap:onTap` | ✓ | setData、navigate |
| 7 | `dl-cell` |  | `tap:onReset` | ✓ | setData |
| 8 | `view.cell.border.danger` | 清除本地设置 | `tap:onTap` | ✓ | setData |
| 9 | `view.item` | 总览 | `tap:onTap` | ✓ | vibrate、switchTab、setData、navigate |
| 10 | `view.item` | 组件 | `tap:onTap` | ✓ | vibrate、switchTab、setData、navigate |
| 11 | `view.item` | 状态 | `tap:onTap` | ✓ | vibrate、switchTab、setData、navigate、storage |
| 12 | `view.item.on` | 我的 | `tap:onTap` | ✓ | pageScrollTo |

## pages/chat/index

| # | 元素 | 文字 | 绑定 | 结果 | 说明 |
|---|---|---|---|---|---|
| 1 | `view.model` | 混元 4 Flash | `tap:onModel` | ✓ | setData |
| 2 | `view.new` | 新对话 | `tap:onNew` | ✓ | setData |
| 3 | `view.act` | 复制 | `tap:onCopy` | ✓ | clipboard、toast |
| 4 | `view.act` | 重新生成 | `tap:onRegenerate` | ✓ | setData |
| 5 | `view.act` | 收藏 | `tap:onStar` | ✓ | setData、vibrate |
| 6 | `view.chip` | 写周报 | `tap:onPrompt` | ✓ | setData |
| 7 | `view.chip` | 改通知 | `tap:onPrompt` | ✓ | setData |
| 8 | `view.chip` | 翻译 | `tap:onPrompt` | ✓ | setData |
| 9 | `view.chip` | 起标题 | `tap:onPrompt` | ✓ | setData |
| 10 | `view.send.idle` |  | `tap:onSend` | ✓ | setData |

## pages/detail/index

| # | 元素 | 文字 | 绑定 | 结果 | 说明 |
|---|---|---|---|---|---|
| 1 | `view.btn` |  | `tap:onHome` | ✓ | setData、navigate |
| 2 | `dl-button` | 收藏 | `tap:onStar` | · | 当前不可见（条件渲染或在弹层里），未点击 |
| 3 | `button.btn.secondary.md` |  | `tap:onTap` | ✓ | setData、vibrate、toast |
| 4 | `button.btn.primary.md` |  | `tap:onTap` | ✓ | openType、toast |

## 汇总

共 116 个可点击元素：有效果 83，没有可见效果 1，缺方法 0，报错 0，未点击 32。

## 人工确认

- **⚠ 组件页「中」**：分段控件里点已经选中的那一项，不触发 change，这是分段控件的标准行为，不是假按钮。
- **· 总览页「全部功能」面板里的 12 个入口**：面板默认收起，巡检时不可见。人工打开面板逐个点过，都会跳到对应的详情页；处理函数 `onSheetModule` 的存在由 `npm test` 的静态检查保证。
- **· 其余未点击项**：都在条件渲染的区域里（例如三态切换后才出现的按钮），对应状态的截图见 `docs/screenshots/`。
