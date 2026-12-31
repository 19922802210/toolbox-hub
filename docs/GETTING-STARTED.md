# 新手上手与验收

[English](GETTING-STARTED.en.md)

第一次用这个仓库，按下面三步走，十分钟内能看到所有项目、跑完全部验收。需要 Node 22.13 或更高版本；小程序真机预览另需[微信开发者工具](https://developers.weixin.qq.com/miniprogram/dev/devtools/download.html)。

## 1. 看一眼（网页预览）

```bash
git clone <仓库地址> && cd <目录>
bash scripts/preview.sh          # 然后浏览器打开 http://127.0.0.1:8080/
```

首页列出每个项目。网页工具直接点开就能用，数据只存在这台电脑的浏览器里；小程序用 `tools/wx-preview` 在浏览器里近似渲染（先 `cd tools/wx-preview && npm install`），不是真机。在远程机器上看时用 SSH 端口转发，不要把端口直接暴露出去。

## 2. 一条命令验收

```bash
bash scripts/accept.sh                       # 全部项目
bash scripts/accept.sh --only patrol-pwa     # 只测一个
bash scripts/accept.sh --quick               # 只跑单测，不开浏览器
bash scripts/accept.sh --dry-run             # 只列出会跑什么，不执行
bash scripts/accept.sh --no-install          # 缺依赖时只提示怎么装，不自己下载
```

第一次运行会安装 `playwright-core`，并在没有浏览器时下载 Chromium（约 150MB）；没有中文字体时下载 Noto Sans SC。想自己控制就加 `--no-install`，或设置 `WXP_CHROMIUM=/path/to/chrome`。结果写进 `acceptance-report.md`，退出码 0 才算通过。

| 项目类型 | 检查什么 |
|---|---|
| 网页工具（7 个） | 单元测试；浏览器端到端（能打开、能操作、导入导出、每个按钮都有点击处理）；浅色 / 深色 / 跟随系统三档主题，手机 390×844 和电脑 1280×800 各一遍，刷新后设置还在 |
| 小程序（3 个） | 单元测试；`tools/wx-preview` 点一遍每个可点击元素，缺处理函数或报错算失败 |
| 仓库 | 模块规范、脱敏扫描 |

慢机器上的时序问题可以这样复现：`ACCEPT_CPU_THROTTLE=8 npm --prefix design-system run test:theme`（把页面 CPU 放慢 8 倍；响应式检查同理）。

只想跑某一类：网页工具的端到端是各自目录下的 `npm run test:e2e`；主题检查是 `npm --prefix design-system run test:theme`。

## 3. 小程序：下载、导入、填 AppID、运行

1. **下载**：第 1 步里已经克隆了仓库，小程序就在 `miniapp-toolbox/` 和 `cloudbase-miniapp-ai-starter/` 里，不需要 `npm install`，也不需要「构建 npm」。
2. **导入**：微信开发者工具 → 导入项目 → 选其中一个目录（里面有 `app.json`）。仓库里的 `project.config.json` 不写 AppID（不写死游客号）：导入对话框里填你自己的 AppID；还没有就选「测试号」，也能看到全部演示。
3. **填自己的 AppID**：在微信公众平台「开发管理 → 开发设置」里复制你的 AppID，然后

   ```bash
   node scripts/set-appid.js <你的 AppID>            # 换成你自己的；三个小程序都会改
   node scripts/set-appid.js --reset                       # 想改回仓库默认的空 appid 时
   ```

   这个命令只改你本机的 `project.config.json`，并让 git 忽略这个改动，不会把你的 AppID 提交出去。改完在开发者工具里重新打开项目。
4. **运行**：点「编译」。**默认是演示模式**：数据都是本机示例，不调用云开发。想接自己的云开发：复制 `config.example.js` 为 `config.js`，填自己的环境 ID（`config.js` 已在 `.gitignore`，不会被提交）。测试号不支持云开发，这一步必须用自己的 AppID。

## 手机和触摸

所有网页工具在手机（390×844）和电脑（1280×800）上都做过检查：页面不会左右晃，标签栏和导航放不下时可以横向滑动，手机上按钮、标签、下拉框和图标按钮的点按区域不小于 36px。检查命令：`npm --prefix design-system run test:responsive`，也包含在 `bash scripts/accept.sh` 里。

## 主题

所有网页工具和小程序示例都是同一套规则：浅色 / 深色 / 跟随系统三档，**默认跟随系统**，选择保存在本机；跟随系统时，系统切换深浅色页面立刻跟着变。主题按钮在三档之间循环，图标分别是显示器、太阳、月亮。

## 借鉴了什么

只学做法，没有复制代码；这些项目都是 MIT 许可（`awesome-cloudbase-examples` 仓库没有许可证文件，所以只参考了它的文档结构，没有取用任何内容）。

| 项目 | 借鉴的做法 | 我们怎么用 |
|---|---|---|
| [tdesign-miniprogram](https://github.com/Tencent/tdesign-miniprogram)（MIT） | README 里「三步上手」（安装 → 声明 → 使用）、一张「开发 / 构建 / 测试」命令表、示例小程序可直接导入开发者工具并写明 AppID 和插件的前提、深色模式和主题定制单独成文 | 本文的三步结构和检查对照表；导入步骤里写明测试号和演示模式；主题规则单独一节 |
| [ui-ux-pro-max-skill](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill)（MIT） | CLI 提供 `--dry-run` 先预览再动手；不替用户装软件、缺什么就告诉用户；设计数据用带状态（启用 / 补充 / 弃用）的表来管理 | 验收脚本加了 `--dry-run` 和 `--no-install`；下载依赖前先说明大小；设计令牌继续由 `design-system/tokens.js` 一处生成 |

还没有细读的：`vant-weapp`（工程配置）、`weapp-vite`（自动导入和工程化）。我们的小程序没有 npm 依赖、也没有构建步骤，这两项暂时用不上，留给以后需要时再评估。
