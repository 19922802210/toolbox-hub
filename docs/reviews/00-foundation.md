# 审查报告 · 0 · 仓库开源底座（`hub/00-foundation`，PR #1）

简体中文 | [English](00-foundation.en.md)

- 审查对象：提交 `cac0f01`，32 个文件。重点是会影响「脱敏是否可信」「CI 是否真的在拦问题」的脚本和配置：`scripts/sanitize-scan.js`、`scripts/run-tests.js`、`.github/workflows/ci.yml`、`eslint.config.js`、`package.json`。
- 方法：先读代码列出疑点，再在临时仓库里用**原版脚本**逐条复现；能复现的都写成回归测试（`scripts/test/*.hardening.test.js`、`run-tests.args.test.js`），修复后测试通过。第二轮对扫描器做了长行压测（F-21）。
- 修复位置：`core-quality` 分支。没有改动 `hub/00-foundation`。

## 结论

底座的方向和覆盖面是对的：规则覆盖了小程序原始 ID、AppID、环境 ID、常见密钥和个人信息，输出掩码，CI 只读权限。问题集中在**静默失败**：几种常见的误操作会让扫描什么都没查却显示通过，CI 和本地自查都看不出来。另外 git 历史完全没有扫描，而 D-03 要求「git 历史里一次都不能出现真实 ID」。

## 发现与处理

严重程度：**高** = 会让泄露漏过且没有任何提示；**中** = 某类泄露漏报，或误报干扰正常使用；**低** = 体验、信息暴露面、健壮性。

| # | 级别 | 问题 | 复现（原版） | 处理 |
|---|---|---|---|---|
| F-01 | 高 | 参数拼错（如 `--histroy`）被当成路径，`git ls-files` 返回空，结果是「0 个文件，命中 0 处」，退出码 0 | 放一个含原始 ID 的文件，跑 `node scripts/sanitize-scan.js --histroy` → 退出码 0 | 不认识的参数、不存在的路径一律报错，退出码 2 |
| F-02 | 高 | `.sanitize-allow.json` 里只写 `{"file": "**"}` 的一条登记会放过整个仓库的全部规则命中；登记项不校验 | 同上，加这条登记 → 退出码 0 | 读取时校验：`file`、`reason` 必填，`rule` 或 `text` 至少写一个，`rule` 必须是已知规则，不能放过私有词表；格式不对退出码 2。没再用到的登记项会提示清理 |
| F-03 | 高 | 不扫描 git 历史：提交过又删掉的密钥、提交说明里的手机号都查不到 | 提交泄露 → 下一个提交删除 → 扫描退出码 0 | 新增 `--history`：扫描当前分支每个提交里的每个文件版本（与工作区相同的内容不重复报）、提交说明，并对非 noreply 的作者 / 提交者邮箱给出掩码警告；`--all-refs` 扫描全部分支。浅克隆默认报错，避免「只扫了一部分」。CI 改为 `fetch-depth: 0` 并启用 |
| F-04 | 高 | `glob` 的 `**/` 会匹配半个目录名：`**/lib/*.min.js` 匹配 `mylib/x.min.js`，`**/vendor/**` 匹配 `src/notvendor/a.js`。这些路径会被当成第三方文件跳过规则扫描 | `globToRegExp('**/lib/*.min.js').test('mylib/x.min.js') === true` | `**/` 只匹配完整的目录段 |
| F-05 | 中 | `--deny-file` 后面漏写路径时，私有词表被静默忽略 | `node scripts/sanitize-scan.js --deny-file` | 报错，退出码 2；相对路径按运行目录解析；支持 `--deny-file=路径` |
| F-06 | 中 | 带 `+86` / `0086` 前缀、用空格或短横线分隔的手机号漏报 | `+86` 加 11 位号码、按 3-4-4 位用空格或短横线分隔的号码 | 规则支持这些写法；毫秒时间戳、更长的数字串、掩码号码仍然放过 |
| F-07 | 中 | 配置文件里不带引号的密钥漏报（`.env`、YAML、INI），注释掉的也一样 | `.env.example` 里写 `APP_SECRET=` 加 32 位十六进制 | 新规则 `secret-assign-unquoted`，只对配置文件生效（代码里 `token = getToken()` 太常见）；占位符、空值、`${VAR}` 与 `${{ secrets.X }}` 引用不算 |
| F-08 | 中 | 带 `@ ! #` 等符号的密码漏报 | `password: '...@...!...'` | 放宽字符集 |
| F-09 | 中 | `mongodb://用户:密码@主机` 被报成「邮箱」，真正的问题（URL 里有密码）没有对应规则 | 见左 | 新规则 `url-credentials`；邮箱规则不再命中这类地址 |
| F-10 | 中 | 企业微信 / 钉钉 / 飞书 / Slack 群机器人 webhook、npm 令牌漏报。拿到 webhook 地址就能往群里发消息 | 见左 | 新规则 `chat-webhook`、`npm-token`；全 0 的文档占位不算 |
| F-11 | 低 | 私有词表命中时，输出里露出词的头尾各 3 个字符（例如环境 ID 的前缀和结尾）。CI 日志可能被更多人看到 | 词表里放一个环境 ID，看输出 | 只报「第 N 项」，不露出任何字符 |
| F-12 | 低 | 手机号掩码露出 6 位数字（前 3 后 3） | 见左 | 12 位以内的值只露首尾各 1 位 |
| F-13 | 低 | `git@github.com:owner/repo.git` 被报成邮箱 | 见左 | 排除 SSH 地址 |
| F-14 | 低 | 带 BOM 的 UTF-16 文本（Excel、记事本另存的 CSV / TXT）被当成二进制，只查私有词表 | 见左 | 按 UTF-16 解码后正常扫描 |
| F-15 | 低 | 在子目录里直接运行脚本，只扫描子目录，且读不到根目录的 `.sanitize-allow.json` | `cd docs && node ../scripts/sanitize-scan.js` | 以 git 仓库根目录为准 |
| F-16 | 高 | `run-tests.js --only` 拼错文件夹名时「一个测试都没跑」，退出码 0 | `node scripts/run-tests.js --only nope` | 报错并列出现有子项目，退出码 2；`npm` 启动失败、被信号终止时打出原因 |
| F-17 | 中 | `npm run lint` 有警告时退出码仍是 0，「lint 清零」只能靠人看 | ESLint 默认行为 | `--max-warnings=0`；另加一组只抓真错误的规则（`no-throw-literal`、`no-template-curly-in-string`、`array-callback-return`、`no-unmodified-loop-condition` 等，完整列表见 `eslint.config.js`） |
| F-18 | 中 | CI 里的 Action 用可变标签（`@v7`）；`actions/checkout` 默认把令牌写进 `.git/config` | 见 `ci.yml` | 固定到提交 SHA（注释写版本号），`persist-credentials: false`，Node 版本读 `.nvmrc`；新增 `.github/dependabot.yml` 每月合并升级 |
| F-19 | 中 | 只有一道自研规则扫描，没有覆盖更多服务商令牌格式的第二道检查 | — | CI 增加 gitleaks（官方二进制，校验 SHA256，扫描这次要合并的全部历史） |
| F-20 | 中 | CONVENTIONS 里能机器判定的规则（README、package.json 字段、单测、不加载 CDN、不用 `type="module"`、CSP）没有自动检查，模块合并后才靠人工发现 | — | 新增 `scripts/check-modules.js`（`npm run check:modules`），接入 `npm run check` 与 CI；规则与级别见文件头 |
| F-21 | 中 | 规则正则用了无上限的量词（`+`、`*`、`{n,}`），匹配失败时从每个起点回溯到行尾，耗时随行长平方增长：一行 4 万字符的压缩文件，单是邮箱规则就要 1.1 秒；几 MB 的单行压缩库（`lib/*.min.js` 若没登记跳过）能让扫描卡上很久 | 第二轮压测：行长 2 万 → 4 万，邮箱规则 296ms → 1105ms | 所有可变长度部分加上限（邮箱按 RFC 5321 的长度），「关键字 + 赋值」类规则改为先取完整标识符再判断关键字。现在 8 万字符的行最慢 25ms，随行长线性增长；新增两条测试防止回退（规则里出现无上限量词就失败、20 万字符的单行要在 5 秒内扫完） |

## 仓库全量脱敏自查（2026-12-30）

| 项 | 结果 |
|---|---|
| 工作区规则扫描 | 0 命中 |
| git 历史（全部分支 `--history --all-refs`） | 0 命中 |
| gitleaks 8.30.1（全部分支历史） | 0 命中 |
| 提交元数据 | 1 条警告：首个提交（`28cd013`，GitHub 网页创建）的作者邮箱是个人邮箱，输出已掩码。与 D-04 一致，不改写历史，由所有者决定 |

私有词表扫描需要真实环境 ID 等信息，只能由所有者在本机执行：`npm run sanitize:history -- --deny-file <仓库外的词表文件>`。

## 没有改的（留给所有者或主建设线）

- 仓库所有者的用户名形似手机号。README 里的徽章和链接已经用相对路径（`../../actions/...`），文件内容里没有出现用户名；公开前的处理建议见 [repo-settings.md](../repo-settings.md)。
- `docs/COMPLIANCE.md` 里的模型清单和期次日期来自官方文档，属于主建设线维护的业务内容，本线只检查格式与链接，没有核对内容。
