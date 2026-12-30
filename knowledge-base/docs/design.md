# 设计说明

简体中文 | [English](design.en.md)

- **结构**：`js/core/`（纯逻辑，UMD，可在 Node 里单测）：`kb-markdown` 解析与渲染、`kb-links` wiki 链接解析与改写、`kb-index` 正反向链接索引、`kb-search` 搜索索引、`kb-graph` 力导向布局、`kb-zip` ZIP 写入、`kb-io` 导入导出、`kb-frontmatter`、`kb-history` 历史版本与差异（`kb-diff`）、`kb-migrate` 数据迁移、`kb-notes` 笔记与文件夹操作；`js/ui/` 界面与 IndexedDB 存储（`store.js`）。
- **数据模型**：IndexedDB 分六个仓库：notes（笔记：标题、正文、文件夹、标签、置顶、回收站标记、时间）、folders、attachments（Blob 与元数据）、history（历史快照）、index（链接与搜索索引）、meta；界面偏好存 localStorage。库带版本号，升级走 `kb-migrate`。
- **链接索引**：每篇笔记解析出指向的标题集合；保存时只重算这一篇，并更新反向索引（标题 → 引用它的笔记）。不存在的标题作为「悬空链接」保留，用于虚线显示和点击创建。
- **重命名改写**：在源码上定位 `[[旧名]]`、`[[旧名|…]]`、`[[旧名#…]]`、`![[旧名]]`，跳过行内代码与代码块；先给出受影响列表，确认后批量写入并刷新索引。
- **搜索**：标题与正文分别建索引，中文同时建单字与相邻两字（bigram）索引、英文按词，标题命中加权；支持 `tag:`、`folder:`、引号短语；结果给出高亮片段。
- **力导向布局**：斥力（Barnes-Hut 四叉树近似，避免 O(n²)）+ 弹簧 + 向心力 + 阻尼，按能量判定稳定后停止动画；单测检查无 NaN、能量下降。
- **ZIP 写入**：只存储不压缩（store），自己计算 CRC32，写本地文件头、中央目录和结束记录；单测按格式解析回来校验。
- **安全**：渲染时对用户内容转义，链接按协议白名单（`javascript:` 等一律拦截），导出的 HTML 带 `default-src 'none'` 的 CSP 且不含脚本。
