# 设计说明

简体中文 | [English](design.en.md)

## 结构

- `js/core/`：纯逻辑，UMD 写法，浏览器里挂到全局 `BrandStudio`，Node 里 `require` 后直接单测。
  `util`（转义、种子随机数、文件名）、`color`（颜色空间、WCAG）、`palette`（配色、梯度、导出）、`fonts`（系统字体栈、文字排版）、`path`（SVG 路径解析与变换）、`geometry`（包围盒、缩放手柄、对齐、吸附）、`icons`（60 个图标）、`doc`（文档模型）、`svg`（序列化）、`history`（撤销栈）、`zip`（ZIP 写入 / 读取）、`templates`（版式与模板）、`generator`（一键生成）、`project`（项目文件与迁移）、`store-core`（存储逻辑）、`brand-guide`（品牌规范页）、`i18n`。
- `js/ui/`：界面。`app`（状态、操作注册表、提交 / 撤销、自动保存、快捷键、项目生命周期）、`canvas`（画布渲染与指针交互）、`panels`（图层、属性、插入、模板）、`palette-view`、`projects-view`、`export`、`generate`、`tour`（引导、快捷键、设置、关于）、`dialogs`、`dom`（安全的 HTML 模板、图标、下载）、`platform`（IndexedDB、文字测量、SVG 栅格化）。
- `js/i18n/zh.js`、`en.js`：扁平 key 的语言包，key 与占位符一一对应（`test/i18n.test.js` 检查）。
- 所有按钮都写 `data-action`，由 `app.js` 的全局点击分发找到处理函数；`test/ui-actions.test.js` 静态检查、e2e 在页面里再查一遍，保证没有假按钮。
- CSP 不允许内联 `style` 属性，动态颜色写成 `data-bg` / `data-fg`，渲染后用 CSSOM 设置；用户内容一律经 `html` 标签模板转义。

## 文档模型

```text
doc = { width, height, background: '#RRGGBB' | null, elements: [...], nextId }
element = { id, type, name, x, y, w, h, rotation, opacity, locked, hidden,
            fill: { type: 'none' | 'solid' | 'linear', color, color2, angle },
            stroke: { color, width, dash: 'solid' | 'dashed' | 'dotted' },
            shadow: { enabled, color, opacity, blur, dx, dy }, ...按类型的字段 }
```

- **类型**：`rect`（`radius`）、`ellipse`、`polygon`（`sides` 3~12）、`star`（`points` 3~24、`innerRatio`）、`line`（一条水平线段，`h` 等于描边宽度，斜线靠旋转）、`path`（`d`、图标在 24 网格里的源框 `src`、`iconId`、`fillRule`）、`text`（`text: {content, family, size, weight, letterSpacing, lineHeight, align}`）、`arctext`（环形文字，`w = h`，`arc.position` 顶部 / 底部）、`group`（`children`）。模板里的文字带 `role`（`brand` / `slogan` / `initials`），「一键替换」靠它找文字。
- **元素树**：数组顺序就是叠放顺序，下标越大越靠上；图层面板倒序显示。组合只是容器：子元素的坐标仍是画布坐标，组合自己的框等于子元素包围盒的并集（`refreshGroups` 自底向上维护），旋转恒为 0。最多 2000 个元素、8 层嵌套。
- **坐标系**：单位是画布像素，原点在左上角，y 向下。每个元素是「未旋转的框 `{x, y, w, h}` + 绕框中心顺时针的旋转角（度）」。轴对齐包围盒由四个角旋转后求得；组合的包围盒是子元素的并集。
- **变换**：
  - 单个元素缩放：`Geom.resizeBox` 在元素自己的旋转坐标系里移动被拖的边 / 角，对边或对角保持不动（Shift 等比、Alt 以中心为锚）；
  - 多选和组合：`scaleAbout` 让每个子元素的中心按比例移动、框按比例缩放，描边、圆角、阴影可选一起缩放；旋转过的元素在非等比缩放下按近似计算（等比或 90° 倍数时精确）；
  - 旋转：单个元素直接改角度；多选和组合用 `rotateAbout`，子元素中心绕选区中心转，自身角度累加；
  - 文字：框的大小由内容决定（`fitText`），拖角手柄等于按比例改字号；改字后按对齐方式固定左 / 中 / 右边缘；
  - 图标：路径数据先规范化成绝对坐标的 M / L / C / Z（圆弧、二次曲线都转成三次贝塞尔），再用 `fitMatrix` 从 24 网格的源框映射到元素框，所以任意缩放都是精确的，包围盒用三次曲线的极值精确求出。
- **文字测量**：浏览器里用 canvas `measureText` 按 100px 测一次再线性缩放并缓存；Node 测试里用按字符类别估算的宽度表。字距加在每个字符之后，居中 / 右对齐时补偿最后一个字距，保证可见字形贴合包围盒。
- **画布交互**：文档层和导出用同一套 `Svg.renderContent`（编辑器模式会给每个元素包 `<g data-id>`，并给细线、文字、空心图形加透明热区）；选择框和手柄画在屏幕坐标的覆盖层里，线宽不随缩放变化。拖动时每次指针移动都从拖动开始时的快照重新计算，避免误差累积，松手才提交一步撤销。按下时画布会捕获指针，浏览器随后把 click / dblclick 派发给画布容器，所以双击改字和进入组合时按坐标（`elementFromPoint`）重新查元素。
- **校验**：导入或读取存储时 `normalizeDoc` 逐个修正非法值（越界的数值夹回范围、非法颜色换成默认值、重复 id 重新分配、坏路径和空组合丢弃），每处都记一条警告；结构错误（不是对象、没有 `elements`、嵌套太深、元素太多）直接报错。

## 撤销栈

- 快照式：每次提交把 `{doc, palette, meta, selection}` 序列化成 JSON 字符串入栈。Logo 文档通常只有几 KB，200 步也只有一两 MB；换来的是实现简单，不会因为某个操作漏写逆操作而出错。
- 与当前快照完全相同时不记录；新操作会丢弃重做分支；超过 200 步时丢弃最早的。
- 合并：带同一个 `key` 的连续提交在 800ms 内合并成一步（方向键微调、拖滑块、输入数值）。改变选择会 `seal`，下一次微调另起一步。
- 拖动、滑块拖动、取色器拖动过程中只做「实时刷新」（每帧最多一次），不入栈；松手或 `change` 时提交。
- 色卡也在快照里，所以「改色卡并让 Logo 跟着变」可以一步撤销。

## 导出管线

1. **SVG**：`Svg.toSvg(doc, opts)` 用导出模式序列化：根元素带 `xmlns`、`width`、`height`、`viewBox`，可选 `<title>` 和背景矩形；渐变写进 `<defs>`（`objectBoundingBox` 坐标，随元素一起旋转）；阴影是 `feGaussianBlur + feOffset + feFlood + feComposite + feMerge` 组合的滤镜，滤镜区域用画布坐标，细线也不会被裁掉；文字写成 `<text>`（系统字体栈、`xml:space="preserve"`，多行用 `<tspan>`），环形文字逐字输出并绕圆心旋转。数字最多保留两位小数；文本先去掉 XML 不允许的控制字符再转义。导出模式不输出 `data-*`、热区和隐藏元素。
2. **范围**：整个画布 / 内容边界 / 选中元素。后两种按包围盒算 `viewBox`，并按最粗的描边和阴影向外留边，避免被裁。
3. **PNG**：同一份 SVG 把 `width` / `height` 设成目标像素 → data URL → `<img>` → canvas `drawImage` → `toBlob('image/png')`。浏览器按矢量直接栅格化，边缘清晰。单边最大 8192 像素、总共最多 4000 万像素，超出的倍率不可选。背景色作为 SVG 里的矩形画进去。
4. **方形图标**：`squareViewBox` 把内容框等比放进正方形并按比例留白，每个尺寸单独栅格化，另附 `icon.svg` 和说明。
5. **品牌包**：Logo SVG + 可用的 1× / 2× / 4× PNG + 6 个尺寸的图标 + 色卡（`Palette.cardSvg` 生成 SVG，再按 2× 栅格化成 PNG）+ `tokens.json` / `colors.css` / Tailwind 片段 + `brand-guide.html` + `README.txt`，全部放进 `<品牌名>-brand-kit/` 后打成一个 ZIP，导出时显示进度。
6. **brand-guide.html**：由 `BrandGuide.build` 拼出的单页 HTML，Logo 以 data URL 内嵌；自带 `default-src 'none'; style-src 'unsafe-inline'; img-src data:` 的 CSP，不含脚本，可离线打开和打印。文案按当前界面语言生成。
7. **色卡文件**：CSS 变量（`--brand-<id>` 与 `--brand-<id>-50…900`）、Design Tokens（W3C DTCG 格式，颜色值为 `{colorSpace: 'srgb', components, hex}`）、Tailwind v4 `@theme` 与 v3 `tailwind.config.js` 片段；用到的字体栈一起写进去。

## 配色算法

- **颜色空间**：HEX / RGB / HSL 互转；OKLab / OKLCH 按 Björn Ottosson（2020）的矩阵；超出 sRGB 色域时保持明度和色相，二分降低彩度（CSS Color 4 的做法）。颜色差异用 OKLab 欧氏距离 ×100（ΔE_OK）。
- **方案**：在 OKLCH 里由主色推导辅助色、点缀色、中性色（互补：点缀色色相 +180°，辅助色同色相换明度；类似 ±30°；三角 +120° / +240°；分裂互补 +150° / +210°；单色只改明度和彩度；中性色明度 0.42、彩度 ≤ 0.025、带主色色相）。种子不为 0 时在色相 ±10°、明度 ±0.05、彩度 ±15% 内做可复现的扰动。
- **锁定**：重新生成只改未锁定的核心颜色；锁定色与自定义色不变；手动改辅助 / 点缀 / 中性色会自动锁定；改主色等于换 base 后重算未锁定色。
- **梯度**：10 档目标明度（50 = 0.975、100 = 0.94、200 = 0.885、300 = 0.81、400 = 0.715、500 = 0.63、600 = 0.55、700 = 0.47、800 = 0.39、900 = 0.31）。主色放在明度最接近的一档原样保留，两侧分段线性插值到两端；浅色端彩度乘 `1 − 0.6·t^1.25`，深色端乘 `1 − 0.25·t`；最后映射进色域，明度严格单调。
- **Logo 跟随色卡**：比较新旧色卡，得到「旧 HEX → 新 HEX」的对应表（含每个颜色的 10 档梯度），按精确匹配替换文档里的填充、渐变、描边、阴影和背景颜色。
- **对比度**：WCAG 2.x 相对亮度（sRGB 解码阈值 0.04045）与 `(L1 + 0.05) / (L2 + 0.05)`；判定不四舍五入，显示向下截断到两位小数。最近合格色保持 OKLCH 的色相和彩度，沿明度两个方向各扫 120 步找到第一个达标点，再二分 30 次逼近边界，并修正 8 位量化可能带来的掉线，取 ΔE 更小的方向；都达不到时给出黑或白并标记 `reachable = false`。

## 一键生成

- 输入：品牌名、标语、行业、风格关键词（自由文本或风格 id，中英文同义词都认）、种子。
- 随机数：把 `gen|品牌名|行业|风格|种子` 用 cyrb53 的 32 位变体哈希成种子，再用 mulberry32 生成序列，所以结果完全可复现（单测和 e2e 都检查）。
- 规则：版式按风格权重不放回抽取（尽量 6 个各不相同）；图标从行业标签对应的图标池里打乱后依次取；字体、字重、配色方案从风格允许的集合里挑；主色的色相取行业（或风格）给的色相范围，明度和彩度取风格范围；最后交给与起步模板相同的版式构建函数排版，长品牌名会自动缩小字号。

## ZIP 写入器与 CRC32

- 依据 PKWARE APPNOTE 6.3.x，只用「存储」方式（method 0）：每个文件写本地文件头（30 字节 + 文件名）和原始数据，最后写中央目录（每条 46 字节 + 文件名）和中央目录结束记录（22 字节）。CRC 和大小直接写在本地头里，不用数据描述符。
- 通用标志位第 11 位置 1，文件名按 UTF-8 编码；时间写 MS-DOS 格式（本地时间、2 秒精度、1980~2107 年）；解压所需版本 2.0。
- 中央目录的「创建者」写 Unix（高字节 3），外部属性写普通文件权限 `0644`。写成 MS-DOS 时，Linux 上的 Info-ZIP unzip 会把 UTF-8 文件名再按 DOS 代码页转换一次，中文文件名解压出来是乱码；写成 Unix 却不带权限时，解压出来的文件没有任何读写权限。
- 文件名统一成正斜杠，去掉开头的 `/`、`.`、`..`，防止解压到目标目录之外；同名文件报错。
- 不支持 ZIP64：单个文件和总大小要小于 4 GB、条目少于 65535 个，超出时报错（品牌包远小于这个限制）。
- CRC-32 用 IEEE 802.3 多项式 `0xEDB88320` 的查表实现（ZIP / PNG / gzip 通用），表在第一次使用时生成；单测与已知值比对（例如 `"123456789"` → `0xCBF43926`）。
- 同一文件里还有一个只认「存储」方式的读取器，用来在单测里按格式解析回来，逐项核对签名、偏移、大小、CRC 和本地头与中央目录的一致性。e2e 另外用独立的解析代码、Python `zipfile.testzip()` 和 Info-ZIP `unzip -t` / `unzip -Z1`（核对中文文件名）检查浏览器里真实下载的 ZIP。

## 存储与迁移

- `StoreCore` 只依赖注入的两个接口：`kv`（与 localStorage 同签名）和可选的 `blobs`（IndexedDB 的 get / put / del / clear 封装，在 `platform.js`），所以全部逻辑都能在 Node 里用模拟对象测试。
- 键：`brand-studio:meta`（设置、引导是否完成、上次打开的项目）、`brand-studio:index`（项目列表：名称、时间、位置、大小、元素数）、`brand-studio:project:<id>`、`brand-studio:thumb:<id>`、`brand-studio:backup:<what>:<时间>`。IndexedDB 数据库 `brand-studio` 有 `projects`、`thumbs` 两个仓库。
- 位置：项目正文优先放 localStorage；超过约 400K 字符或 localStorage 写满时改存 IndexedDB，并在索引里记下位置。缩略图（240px PNG data URL）有 IndexedDB 就放 IndexedDB，否则只在小于 60KB 时放 localStorage；项目页发现缺缩略图的项目会逐个补画。
- 版本：存储结构 v1。元数据 v0（设置平铺在根上）→ v1；索引 v0（纯数组）→ v1（`{v: 1, items}`）。项目文件 `.brand.json` 当前是 v1（`format: 'brand-studio-project'`）；v0 是不带 `format` / `version` 的最小手写格式（`width`、`height`、`elements`、可选的 `colors` 数组），导入时自动迁移到 v1。备份文件是 `format: 'brand-studio-backup'`，里面是多个项目，坏的项目跳过并给出警告。比当前版本新的文件直接拒绝。
- 损坏：读到坏的元数据或索引时，原文先复制到 backup 键，再用默认设置或按现有项目键重建索引，并在页面顶部提示（可下载原始数据）；读到坏的项目正文不删除，弹窗让用户导出原文或删除。
- 降级：localStorage 不可用时进入内存模式（顶部常驻提示，关闭页面前用「导出 JSON」保存）；IndexedDB 不可用时只用 localStorage；写满时抛出 `quota` 错误，界面提示并提供「重试」和「导出 JSON」。
- 自动保存：提交后 700ms 防抖保存，缩略图 2 秒后更新；切到后台（`visibilitychange`）和关闭页面前（`beforeunload`）会立即保存，仍有未保存的修改时浏览器会弹出离开确认。

## 取舍

- **只用系统字体**：不加载网络字体、也不内置字体文件，模块保持很小且完全离线；代价是 SVG 里的文字依赖对方设备的字体，所以导出时给出提示和替代方案（PNG、转轮廓、品牌规范页写明字体）。
- **快照式撤销**而不是命令模式：文档很小，快照简单可靠，色卡和文档能一起撤销。
- **仅存储的 ZIP**：PNG 已经压缩，SVG / JSON 很小，不实现 Deflate 换来更少的代码和更容易验证的格式。
- **OKLCH 而不是 HSL** 做配色：同一方案里的颜色亮度一致，梯度更均匀；代价是要做色域映射。
- **工具栏按中栏宽度收起重复的开关**（容器查询）：画布尺寸、网格、吸附、安全边距、圆形裁切在属性面板里都有，窄屏时收起它们，保证缩放按钮始终可见；最窄时工具栏换成两行。
