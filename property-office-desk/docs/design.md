# 设计说明（v2）

简体中文 | [English](design.en.md)

## 1 技术选型

纯静态网页：经典 `<script>`（UMD 写法，浏览器里挂全局变量，Node 里可以 `require` 做单测），不用 ES 模块、不需要构建、不加载外链，双击 `index.html` 即可运行。Excel 读写用 SheetJS 社区版 0.20.3（`lib/`）。CSP：`default-src 'self'`，代码里不用 `style` 属性（会被 CSP 拦截），改用 CSSOM。

## 2 目录

```
index.html            入口与 CSP
css/style.css         设计 token（颜色、间距、圆角、阴影）、布局、深浅主题
css/print.css         打印样式（A4 横向、隐藏导航按钮、深色主题按白底打印、表头重复）
i18n/zh-CN.js en.js   语言包（key 一一对应，有一致性测试）
js/core.js            日期、班次统计、考勤微调、复制上月、轮换填充等纯逻辑
js/boxes.js           档案盒校验、导入解析（表头识别、编号格式、日期单元格）、借还记录、限制
js/data.js            数据结构 v2、空数据、预设应用、备份校验与 v1 → v2 迁移
js/presets.js         4 套场景预设（商场安全部、写字楼物业、小区物业、保洁班组）
js/store.js           localStorage 读写、降级为内存模式、旧键迁移
js/xlsx-io.js         Excel 导出（补冻结窗格、A4 横向、按页宽缩放、打印标题、页码）与导入（编码识别）
js/ui.js editors.js   通用界面：toast、确认框、菜单、表单编辑器
js/page-*.js          各页面；js/wizard.js 首次设置向导；js/app.js 路由、主题、语言
lib/                  SheetJS 原文、许可证、来源说明（SOURCE.md 含校验值）
test/*.test.js        node:test 单测；test/e2e/run.js 浏览器端到端测试
```

## 3 数据模型

- 存储键：`property-office-desk:data`（全部业务数据，一个 JSON）；`property-office-desk:prefs`（主题、语言）。`file://` 下所有本地网页共用一个存储源，所以键名带模块名前缀避免冲突。
- 结构（v2）：`settings`（单位、部门、标题、打印表头、签字栏、抽查时间段与点位等）、`staff`（含 `archived` 停用标记）、`shifts`、`schedule[年月][人员 id][日] = 班次 id`、`adjustments[年月][人员 id]`（微调与标注）、`holidays`、`fill`（轮换填充参数）、`boxes`（状态代码 `in / out / pending / fixed`，`history` 借还记录）、`inspections[日期]`（行含 `result`）、`meta`（`rev`、`setupDone`、`demo`）。
- 迁移：读到旧键 `pm_toolbox_v1`（v1）时转换为 v2（中文状态名改为代码、补新字段），新键写入并校验成功后才删除旧键。读到损坏的数据不覆盖，提示用户导出或清空。

## 4 关键逻辑

- **统计**：每个班次有统计类别（白班类 / 夜班类 / 休息 / 请假），改名不影响统计；出勤 = 白班类 + 夜班类；夜班次数 = 夜班类天数。
- **考勤微调**：每项可加减天数，必须写标注；最终值不低于 0，合计不超过当月天数。
- **复制上月**：按日号对应，目标月更短时丢弃多出的日号；目标月已有数据时先确认。
- **轮换填充**：按周期（例如「白、白、夜、休」）为每人错开起点填充，跨月时接着上月的位置继续。
- **档案盒导入**：先按表头名识别列（容忍星号、括号、标题行在上、序号列），没有表头按固定顺序；编号去空格、保留前导零；状态接受中英文；日期接受文本和 Excel 日期单元格；重复编号可跳过或覆盖；文件 5MB、5000 行、粘贴 100 万字、台账 2 万盒的上限。
- **Excel 导出**：SheetJS 写出后再用 `XLSX.CFB` 修改 zip 里的 XML，补上社区版不写的冻结窗格、A4 横向、按页宽缩放、打印标题行与页码；表头跟随界面语言。

## 5 打印

`css/print.css` 单独维护：A4 横向；隐藏导航、按钮和提示；深色主题下也按白底黑字打印；排班表固定列宽保证 31 天一页；表格行不跨页断开；多页时用 `thead` 重复表头；页脚页码。e2e 测试用 Chromium 的 `page.pdf()` 生成 PDF 检查页数与文字位置，并渲染成 PNG 存进 `docs/screenshots/`。

## 6 界面与无障碍

设计 token 集中在 `css/style.css` 的 CSS 变量里（之后可以整体换成仓库的设计系统）；深浅主题默认跟随系统；按钮防重复点击；危险操作二次确认；键盘可操作排班格子（方向键、回车、数字键、Delete）；手机上长按格子弹出菜单，底部导航；对比度有测试。

## 7 降级

localStorage 不可用或写满时提示并降级为内存模式；SheetJS 加载失败时导出与导入按钮给出错误提示，其余功能照常使用。
