# 开发常见问题

简体中文 | [English](DEV-FAQ.en.md)

面向参与开发的人。使用上的问题见 [README 的常见问题](../README.md#常见问题)，合格标准见 [QUALITY.md](QUALITY.md)。

## 检查与 CI

**`npm run check` 都查什么？**
按顺序：ESLint（0 错误 0 警告）→ Prettier 格式 → 脱敏扫描（工作区）→ 模块规范检查 → 仓库脚本单测 + 每个模块的 `npm test`。前一步失败就停下，输出最后几行就是原因。CI 在此基础上多两步：扫描这次要合并的 git 历史、gitleaks。

**各个脚本的退出码是什么意思？**
`sanitize-scan.js`、`check-modules.js`、`run-tests.js` 统一：`0` 通过，`1` 发现问题（命中、规范错误、测试失败或超时），`2` 用法或配置错误（参数拼错、路径不存在、放过清单或词表格式不对），或者扫描没能完成（git 命令失败、仓库损坏、部分克隆缺对象）。看到 `2` 先看报错那一行。

**某个模块的测试卡住了？**
`run-tests.js` 给每个子项目 300 秒，超时算失败并继续跑后面的子项目。确实需要更久时用 `node scripts/run-tests.js --timeout 600`。

**只想跑一个模块的测试？**
`node scripts/run-tests.js --only shift-scheduler`（多个用逗号分隔，名字写错会报错），或者进入模块目录运行 `npm test`。

**怎么看测试覆盖率？**
在模块目录运行 `node --test --experimental-test-coverage "test/*.test.js"`。纯逻辑文件的行覆盖率要求见 QUALITY.md 的 T2。

**`npm test` 报 `line coverage does not meet threshold`？**
仓库根目录 `scripts/*.js` 的覆盖率低于门槛（行 90%、分支 80%、函数 85%）。给新加的脚本在 `scripts/test/` 里补测试；报告表格最后一列是没覆盖到的行号。

**ESLint 报的规则能关掉吗？**
不要为了通过检查关规则。确实是误报时，在那一行上面写明原因：

```js
// eslint-disable-next-line no-template-curly-in-string -- 这里要原样显示 ${name} 给用户看
const hint = '模板里可以写 ${name}';
```

**用哪个 Node 版本？**
`.nvmrc` 里写的 22（最低 22.13）。装了 nvm 的话在仓库根目录运行 `nvm use`。CI 也读这个文件。

**为什么 CI 里的 Action 写成一长串 SHA？怎么升级？**
标签可以被改指到别的代码，提交 SHA 不能，固定 SHA 能防止被篡改的 Action 在 CI 里运行。后面的注释是对应的版本号。`.github/dependabot.yml` 每月提一个 PR 统一升级；手动升级时用 `gh api repos/<owner>/<action>/git/ref/tags/<版本>` 查到提交 SHA，同时改 SHA 和注释。

## 脱敏扫描

**扫描报了误报怎么办？**
先确认真的是误报。然后二选一：

1. 在命中内容**后面**写注释 `sanitize-allow: 原因`（原因至少 4 个字）。只放过同一行里写在注释前面的命中，注释后面的内容照常检查（单行压缩文件也不会被整个放过）；私有词表的命中放不过。
2. 登记到仓库根目录的 `.sanitize-allow.json`：

   ```json
   {
     "allow": [{ "file": "docs/guide.md", "rule": "email", "text": "service@", "reason": "官方客服公开邮箱" }]
   }
   ```

   `file`（路径或 glob）和 `reason` 必填，`rule`（规则 id，`--list-rules` 查看）和 `text`（命中内容的片段）至少写一个。写错字段、规则名不存在时扫描直接报错。登记项不再被用到时，扫描会提示删掉它。

整份第三方文件（压缩过的库等）不查规则，放进 `skipPatternRules`；这些文件仍会查私有词表。

**输出里为什么看不到完整内容？**
所有命中都做了掩码，CI 日志里不会出现完整的敏感值。按输出里的「文件:行号」去看原文。私有词表的命中只报「第 N 项」；文件路径、作者信息里出现私有词或规则命中时，输出的路径和名字里对应部分也会掩码。行号是 `0` 的命中来自文件路径本身、二进制文件或提交者信息。

**扫描器怎么处理压缩包、Excel、二进制文件？**
- zip 类压缩包（含 xlsx、docx、pptx）和 gzip 会展开，逐个条目扫描，输出里写成 `文件!条目`。展开后的总大小、条目数、嵌套层数有上限。
- 7z、rar、加密条目等打不开的内容会列在「跳过或未完整检查」里，只查了私有词表，需要人工确认。
- 其他二进制文件（数据库、图片、PDF 等）：规则只查其中的文字片段，私有词表按多种编码查全部内容。
- 符号链接只查链接本身（git 提交的就是这段路径），不跟着读目标文件。

**私有词表应该用什么编码保存？**
UTF-8，或者带 BOM 的 UTF-16（PowerShell 用 `>` 重定向默认就是这种）。GBK 等其他编码、空文件、只有注释的文件会直接报错，免得词表悄悄失效。

**测试里需要假的密钥、手机号怎么写？**
在运行时拼出来，源码里不出现完整的字面量，例如 `['139', '1234', '5678'].join('')`。参考 `scripts/test/sanitize-scan.test.js`。

**CI 说历史里有敏感内容，可我已经在后面的提交里删掉了？**
删掉只影响最新版本，历史里的那个提交仍然能被任何人看到。

1. 如果是真实的密钥、令牌，**先去对应平台作废或更换**，改写历史不能让已经泄露的值失效。
2. 改写你这个分支的历史，让那个提交消失，例如把分支上的提交合并成一个：`git reset --soft origin/main && git commit`，确认无误后 `git push --force-with-lease`。只改自己的功能分支，不要改 `main`。
3. 输出里 `@` 后面是最早引入这段内容的提交，可以用 `git show <提交>` 查看。

**怎么用私有词表自查？**
把真实环境 ID、小程序原始 ID、AppID、姓名、手机号、邮箱写进一个文本文件，一行一个，`#` 开头是注释。文件放在**仓库外面**。然后：

```bash
npm run sanitize:history -- --deny-file ../my-deny.txt   # 工作区 + 全部分支的历史
```

也可以设置环境变量 `SANITIZE_DENY_FILE`。

**CI 警告「作者邮箱不是 noreply 地址」？**
提交的作者邮箱会随仓库公开。到 GitHub 的 Settings → Emails 勾选 Keep my email addresses private，然后把本机的 `git config user.email` 设成页面上给出的 `<ID>+<用户名>@users.noreply.github.com`。已经推送的提交需要改写历史才能改掉，这一项只警告，不会让 CI 失败。

**CI 的历史扫描失败了，本地却通过？**
CI 扫描的是「这个 PR 合并进最新 `main` 之后」的历史（`refs/pull/<编号>/merge`），本地默认扫描的是你的分支。`main` 上有新提交（例如别的 PR 刚合并）时两者不同。本地复现 CI：

```bash
git fetch origin main
git checkout --detach origin/main && git merge --no-edit <你的分支>
npm run sanitize -- --history
git checkout -   # 回到原来的分支
```

**历史扫描警告「GitHub 合并提交的标题里，账号名会命中……规则」？**
在 GitHub 网页上点「Merge pull request」时，GitHub 把标题写成 `Merge pull request #N from <账号名>/<分支>`。账号名形似手机号时规则会命中，但它是合并之后才产生的，任何 PR 都改不掉，所以只警告、不让 CI 失败（QUALITY.md 的 Q-15）。标题里的分支名、PR 标题和正文仍然照常扫描。以后避免它：仓库设置里把合并提交的默认说明改成「Pull request title」（见 [repo-settings.md](repo-settings.md)）。

**历史扫描报「浅克隆」？**
浅克隆看不到完整历史，扫描结果不可信，所以默认报错。运行 `git fetch --unshallow` 后再扫；CI 里给 `actions/checkout` 加 `fetch-depth: 0`。确实只想扫已下载的部分时加 `--allow-shallow`。

## 模块规范检查

**`check-modules` 报错了怎么办？**
每条错误都对应 [CONVENTIONS.md](CONVENTIONS.md) 里的一条约定，规则 id 和章节写在 `scripts/check-modules.js` 文件头。常见的几条：

| 规则 | 怎么改 |
|---|---|
| `remote-resource` | 把 CDN 上的脚本、样式、字体、图片下载到模块的 `lib/` 或 `assets/`，改成相对路径 |
| `module-script` | 改成经典 `<script src="...">`，用 UMD 写法暴露全局变量（CONVENTIONS §3 有模板） |
| `csp` | 在 `<head>` 里加 `<meta http-equiv="Content-Security-Policy" content="default-src 'self'; img-src 'self' data: blob:">`，按需放开 |
| `test-script` | `"test": "node --test \"test/*.test.js\""`，不要用需要先 `npm install` 的测试框架 |

**警告要不要管？**
章节缺失、许可证文件、截图大小只是警告，不会让 CI 失败；合并前最好处理掉。`node scripts/check-modules.js --strict` 会把警告也当成错误。
