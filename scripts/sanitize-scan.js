#!/usr/bin/env node
'use strict';
/**
 * 脱敏扫描：在提交和发布前查找不该进仓库的内容。
 *
 * 查的东西：小程序原始 ID / AppID、形似真实云开发环境 ID 的字符串、各类密钥与令牌、
 * 私钥块、URL 里的账号密码、群机器人 webhook、手机号、身份证号、个人邮箱、本机用户目录路径，
 * 以及「私有精确词表」里的词。文件内容、文件路径、提交说明、标签说明、提交者信息都查。
 *
 * 用法：
 *   node scripts/sanitize-scan.js                 扫描工作区（git 已跟踪 + 未忽略的新文件）
 *   node scripts/sanitize-scan.js some/dir file   只扫描指定路径（明确指定的文件即使被 .gitignore 忽略也扫描）
 *   --history            另外扫描 git 历史：当前分支能到达的每个提交里出现过的每个文件版本（按它出现过的每个路径）、
 *                        提交说明、作者 / 提交者信息。账号信息只警告、不算命中：作者 / 提交者的邮箱和名字，
 *                        以及 GitHub 合并提交标题「Merge pull request #N from 账号名/分支」里的账号名
 *                        （标题里的分支名和说明正文照常扫描，私有词表照常查原文）
 *   --all-refs           与 --history 一起用：扫描所有分支和标签（含附注标签的说明、引用名），而不只是当前分支
 *   --allow-shallow      允许在浅克隆或部分克隆里做历史扫描（默认报错，因为看不到完整历史）
 *   --deny-file <文件>   私有精确词表，一行一个词（真实环境 ID、姓名等），文件本身不要放进仓库
 *   --json               输出 JSON
 *   --no-git             不用 git 列文件，直接遍历目录（不在 git 仓库里时自动使用）
 *   --list-rules         列出全部规则
 *   -h, --help           显示帮助
 *
 * 环境变量 SANITIZE_DENY_FILE 与 --deny-file 等价。
 * 退出码：0 = 没有命中；1 = 有命中；2 = 用法或配置错误、或者扫描没能完成（参数写错、词表不存在或编码不对、
 * 放过清单格式不对、git 命令失败等）。参数写错一律报错退出，不会「什么都没扫就显示通过」。
 *
 * 不同内容怎么查：
 *   - 文本：UTF-8；带 BOM 或看得出来的 UTF-16 按 UTF-16 解码；不是合法 UTF-8 的文本另按 GB18030 再查一遍私有词表。
 *   - zip 类压缩包（含 xlsx / docx / pptx）和 gzip：展开后逐个条目扫描，有大小、条目数、嵌套层数上限；
 *     7z、rar 等无法展开的格式、加密条目会列在「跳过」里，只查私有词表。
 *   - 其他二进制文件：规则只查其中连续 16 个字符以上的文字片段（像 strings 命令），避免压缩数据里的随机字节凑出误报；
 *     私有词表按多种编码查全部内容。
 *   - 符号链接：查链接本身的内容（git 提交的就是它），不跟着读目标文件。
 *
 * 误报处理：
 *   1. 在命中内容后面写注释 `sanitize-allow: 原因`（原因至少 4 个字符），同一行、注释前面的规则命中会被放过
 *      （私有词表命中不放过）；
 *   2. 在仓库根目录 .sanitize-allow.json 里登记文件 + 规则 + 片段 + 原因，格式在读取时校验，
 *      没再用到的登记项会提示清理。
 * 输出里所有命中内容都做了掩码，日志里不会出现完整的敏感值；私有词表的命中只报序号，不露出词的任何部分，
 * 输出的文件路径、作者信息里出现私有词或规则命中时同样掩码。
 */

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { execFileSync } = require('child_process');

const BINARY_EXT = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.gif',
  '.webp',
  '.ico',
  '.bmp',
  '.pdf',
  '.zip',
  '.gz',
  '.7z',
  '.xlsx',
  '.xls',
  '.docx',
  '.pptx',
  '.woff',
  '.woff2',
  '.ttf',
  '.otf',
  '.eot',
  '.mp3',
  '.mp4',
  '.wav',
  '.mov',
  '.db',
  '.sqlite',
  '.sqlite3'
]);
// 文本文件（或压缩包里的单个条目）超过这个大小只查私有词表
const MAX_TEXT_BYTES = 32 * 1024 * 1024;
// 二进制文件超过这个大小只查私有词表（规则要按三种解码各查一遍，太大时耗内存）
const MAX_BINARY_BYTES = 16 * 1024 * 1024;
// 压缩包：展开后的总大小、条目数、嵌套层数上限，防止压缩炸弹
const ARCHIVE_LIMITS = { totalBytes: 64 * 1024 * 1024, entries: 10000, depth: 3 };
// 二进制文件里，规则只查连续这么多个字符以上的文字片段。图片、音视频、字体、PDF 大部分是压缩数据，
// 随机字节偶尔会凑出像邮箱的短片段（实测见 docs/QUALITY.md 的 Q-18），要求 16 个字符；
// 数据库、旧版 xls 等结构化文件里一个手机号前后就是字段分隔字节，要求 8 个字符才查得到
const MEDIA_EXT = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.gif',
  '.webp',
  '.ico',
  '.bmp',
  '.pdf',
  '.mp3',
  '.mp4',
  '.wav',
  '.mov',
  '.woff',
  '.woff2',
  '.ttf',
  '.otf',
  '.eot'
]);
const BINARY_MIN_RUN = { media: 16, other: 8 };
// 历史扫描时每批从 git 读出的内容上限，避免一次把整个仓库读进内存
const HISTORY_CHUNK_BYTES = 64 * 1024 * 1024;

const UTF8 = new TextDecoder('utf-8', { fatal: true });
const UTF8_LOSSY = new TextDecoder('utf-8');
const GB18030 = new TextDecoder('gb18030');

/** 用法或配置错误：退出码 2，只打印说明，不打印调用栈 */
class UsageError extends Error {
  constructor(message) {
    super(message);
    this.name = 'UsageError';
  }
}

/** git 命令失败：只保留命令名和 git 报错的第一行，不把 git 的标准输出（文件列表等）带进日志 */
class GitError extends Error {
  constructor(message, status) {
    super(message);
    this.name = 'GitError';
    this.status = status;
  }
}

// ---------------------------------------------------------------------------
// 中英双语输出（约定 §0）：中文在前，英文在后，用「 / 」隔开。路径、列表、参数这类结尾只写一次，放在英文后面；
// 说明以位置（文件路径、提交号）开头时，位置也只写一次。
// ---------------------------------------------------------------------------

/** 一条说明的中英两种写法；两种写法一样时（例如 AWS Access Key）只写一遍 */
function bi(zh, en) {
  return zh === en ? zh : `${zh} / ${en}`;
}

/** 英文的数量写法：1 file、2 files */
const count = (n, noun) => `${n} ${noun}${n === 1 ? '' : 's'}`;

/** 带中英两种说明的错误：嵌进别的说明里时（例如压缩包为什么展开不了），中文、英文各放各的位置 */
function biError(zh, en) {
  return Object.assign(new Error(bi(zh, en)), { zh, en });
}

// 压缩包展开后超过大小上限：[中文, 英文]
const TOO_LARGE = ['展开后超过大小上限', 'over the size limit once unpacked'];

// ---------------------------------------------------------------------------
// 值的判断
// ---------------------------------------------------------------------------

// 占位符：空值、your-xxx、<xxx>、xxx、example、placeholder、changeme 等都视为未填写
const PLACEHOLDER_RE =
  /^(?:|your[-_ ].*|.*[<>{}].*|x{3,}.*|.*placeholder.*|.*example.*|changeme|todo|tbd|none|null|undefined|\*+|-+|demo|test|dummy|fake|sample|mock.*|.*here)$/i;

function isPlaceholder(value) {
  return PLACEHOLDER_RE.test(String(value).trim());
}

// 变量引用而不是真实值：${VAR}、$VAR、%(var)s、{{ var }}、process.env.X
function isReference(value) {
  return /^(?:\$\{\{|\$\{?[A-Za-z_]|%\(|\{\{|process\.env\.)/.test(String(value).trim());
}

const hasLetter = (s) => /[a-z]/i.test(s);
const hasDigit = (s) => /\d/.test(s);

// 明显的假号码：6 位以上相同数字，或 6 位以上连续 0
function isFakeNumber(num) {
  return /(\d)\1{5,}/.test(num) || /0{6,}/.test(num);
}

/**
 * 命中的是不是一长串十六进制字符（提交 SHA、文件哈希）里的一段数字。
 * 随机的 40 位 SHA-1 里约有 0.19% 含一段形似手机号的 11 位数字（实测 100 万个），
 * CI 扫描的 PR 合并提交说明「Merge <SHA> into <SHA>」、Dependabot 写进 ci.yml 的新 SHA 都会因此随机失败。
 * 只有命中本身全是数字、并且和前后的十六进制字符连起来不少于 minLength 位（MD5 是 32 位）时才算；
 * 号码前后是中文、普通单词、空格时都不算哈希。向两边最多各看 minLength 个字符，长行上也是常数时间。
 */
function insideHexToken(line, start, end, minLength = 32) {
  if (!/^\d+$/.test(line.slice(start, end))) return false;
  const isHex = (ch) => ch !== undefined && /[0-9a-f]/i.test(ch);
  let left = start;
  while (left > 0 && start - left < minLength && isHex(line[left - 1])) left--;
  let right = end;
  while (right < line.length && right - end < minLength && isHex(line[right])) right++;
  return right - left >= minLength;
}

// 手机号命中里只保留 11 位号码本身（去掉 +86 / 0086 前缀和分隔符）
function mobileDigits(hit) {
  const digits = hit.replace(/\D/g, '');
  return digits.length > 11 ? digits.slice(-11) : digits;
}

// 身份证 18 位校验码
function validIdCard(id) {
  const w = [7, 9, 10, 5, 8, 4, 2, 1, 6, 3, 7, 9, 10, 5, 8, 4, 2];
  const codes = '10X98765432';
  let sum = 0;
  for (let i = 0; i < 17; i++) sum += Number(id[i]) * w[i];
  return codes[sum % 11] === id[17].toUpperCase();
}

// RFC 2606 / 6761 保留域名可放心用于示例；GitHub 的 noreply 地址不是个人邮箱
// （网页上创建的提交，提交者就是 noreply@github.com）
function isSafeEmail(email) {
  const lower = email.toLowerCase();
  if (lower === 'noreply@github.com') return true;
  const domain = lower.split('@')[1] || '';
  return (
    /^(?:[a-z0-9-]+\.)*example\.(?:com|org|net)$/.test(domain) ||
    /\.(?:example|test|invalid|localhost)$/.test(domain) ||
    domain === 'localhost' ||
    domain === 'users.noreply.github.com'
  );
}

// 邮箱规则的命中其实是 URL 里的「用户:密码@主机」（交给 url-credentials 规则）
function isUrlUserinfo(line, index) {
  return /[a-z][a-z0-9+.-]*:\/\/[^\s/@'"`<>]*:$/i.test(line.slice(Math.max(0, index - 256), index));
}

// 邮箱规则的命中其实是 git@host:owner/repo 这种 SSH 地址（冒号后面直接跟路径）
function isSshRemote(line, end) {
  return /^:[\w~.-]/.test(line.slice(end, end + 2));
}

// 环境 ID 形态：最后一段 10~24 位小写字母数字混合，且不是纯十六进制（排除哈希、UUID）
function looksLikeEnvId(value) {
  const m = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*-([a-z0-9]{10,24})$/.exec(value);
  if (!m) return false;
  const tail = m[1];
  return hasLetter(tail) && hasDigit(tail) && !/^[0-9a-f]+$/.test(tail);
}

/**
 * 密码 / 令牌的「真实形态」：可打印字符、无空格、字母数字都有、不是占位符或变量引用。
 * 不含 [ ] < > { } 和空白：这些多半是正则、模板或说明文字；URL 交给 url-credentials 规则；相对路径不算。
 */
function looksLikeSecretValue(value) {
  return (
    /^[A-Za-z0-9+/=_.~!@#$%^&*?;,()|:-]{8,}$/.test(value) &&
    hasLetter(value) &&
    hasDigit(value) &&
    !isPlaceholder(value) &&
    !isReference(value) &&
    !/^[a-z][a-z0-9+.-]*:\/\//i.test(value) &&
    !/^(?:\.{1,2}|~)\//.test(value)
  );
}

// 名字里带这些词的字段视为密钥类字段（不分大小写）。
// mch_key（微信支付商户密钥）、apiV3Key、session_key、sign_key、appKey 是本项目会接触到的平台密钥。
const SECRET_WORD_RE =
  /secret|password|passwd|pwd|token|api[_-]?key|access[_-]?key|private[_-]?key|(?:mch|app|sign|session)[_-]?key|api[_-]?v3[_-]?key/i;

/** 字段名是不是密钥类：另外认 DB_PASS、smtp.pass、smtpPass 这类以 pass 结尾的名字（不认 bypass、compass） */
function isSecretKeyName(name) {
  return (
    SECRET_WORD_RE.test(name) || /(?:^|[_.-])pass(?:wd|word)?$/i.test(name) || /[a-z0-9]Pass(?:wd|word)?$/.test(name)
  );
}

// 只有这些配置类文件才检查「不带引号的赋值」，在代码里 `token = getToken()` 之类的写法太常见
const CONFIG_EXT = new Set([
  '.env',
  '.yml',
  '.yaml',
  '.ini',
  '.toml',
  '.properties',
  '.conf',
  '.cfg',
  '.sh',
  '.bash',
  '.zsh',
  '.bat',
  '.cmd',
  '.dockerfile'
]);
const CONFIG_NAMES = new Set(['.env', '.envrc', '.npmrc', '.pypirc', 'dockerfile']);
function isConfigFile(file) {
  const base = path.posix.basename(file).toLowerCase();
  return (
    CONFIG_NAMES.has(base) ||
    base.startsWith('.env.') ||
    base.startsWith('dockerfile.') ||
    CONFIG_EXT.has(path.posix.extname(base))
  );
}

// ---------------------------------------------------------------------------
// 规则
// ---------------------------------------------------------------------------

/**
 * 规则表：id、说明、正则（必须带 g）、可选的二次校验 check(match)、可选的文件过滤 appliesTo(file)。
 * check 拿到的 match 带 index 与 input（整行），可以看命中前后的字符。
 *
 * 正则里的可变长度部分一律写上限：没有上限时，匹配失败会从每个起点一路回溯到行尾，
 * 耗时随行长平方增长（行长翻倍、耗时翻四倍），一个几 MB 的单行压缩文件能让扫描跑上很久。
 * 「关键字 + 赋值」类规则先取出完整的标识符，再在 check 里判断关键字，避免嵌套量词来回回溯。
 */
const RULES = [
  { id: 'wechat-original-id', desc: '小程序原始 ID（gh_ 开头）', re: /\bgh_[0-9a-f]{12}\b/g },
  { id: 'wechat-appid', desc: '小程序 / 公众号 AppID（wx 开头 18 位）', re: /\bwx[0-9a-f]{16}\b/g },
  {
    id: 'cloudbase-env-assign',
    desc: '配置里写了非占位的环境 ID',
    re: /\b(?:env|envId|env_id|ENV_ID|ENV|TCB_ENV|cloudEnv|CLOUD_ENV)\b["']?[ \t]{0,32}[:=][ \t]{0,32}['"`]([^'"`\s]{4,256})['"`]/g,
    check: (m) => !isPlaceholder(m[1]) && !/DYNAMIC_CURRENT_ENV|SYMBOL_CURRENT_ENV/.test(m[1]) && /\d/.test(m[1])
  },
  {
    id: 'cloudbase-env-shape',
    desc: '形似云开发环境 ID 的字符串',
    re: /(?<![\w.-])[a-z][a-z0-9]{0,62}(?:-[a-z0-9]{1,63}){0,8}-[a-z0-9]{10,24}(?![\w-])/g,
    check: (m) => looksLikeEnvId(m[0])
  },
  { id: 'openai-style-key', desc: 'sk- 开头的 API Key', re: /\bsk-(?:proj-|ant-)?[A-Za-z0-9_-]{20,256}/g },
  { id: 'tencent-secret-id', desc: '腾讯云 SecretId（AKID 开头）', re: /\bAKID[A-Za-z0-9]{13,40}\b/g },
  { id: 'aliyun-access-key', desc: '阿里云 AccessKey ID（LTAI 开头）', re: /\bLTAI[A-Za-z0-9]{12,20}\b/g },
  { id: 'aws-access-key', desc: 'AWS Access Key', re: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g },
  {
    id: 'github-token',
    desc: 'GitHub 令牌',
    re: /\b(?:gh[pousr]_[A-Za-z0-9]{30,255}|github_pat_[A-Za-z0-9_]{40,255})\b/g
  },
  { id: 'slack-token', desc: 'Slack 令牌', re: /\bxox[abprs]-[A-Za-z0-9-]{10,255}/g },
  // Key 本身可以以 - 结尾，所以结尾不用 \b
  { id: 'google-api-key', desc: 'Google API Key', re: /\bAIza[0-9A-Za-z_-]{35}(?![\w-])/g },
  {
    id: 'private-key',
    desc: '私钥块',
    re: new RegExp('-----BEGIN ' + '(?:[A-Z]{1,16} )?PRIVATE KEY(?: BLOCK)?-----', 'g')
  },
  {
    id: 'jwt',
    desc: 'JWT 令牌',
    // 头部是 {"alg":...,"typ":...} 的 base64url，几百个字符以内；上限放小，避免在 eyJ- 反复出现的长行上回溯
    re: /\beyJ[A-Za-z0-9_-]{10,512}\.eyJ[A-Za-z0-9_-]{10,8192}\.[A-Za-z0-9_-]{10,4096}/g
  },
  {
    id: 'secret-assign',
    desc: '密码 / 密钥 / 令牌赋值了真实形态的值',
    // 支持 key: 'v'、key = "v"、"key": "v"、PHP 的 'key' => 'v'
    re: /\b([A-Za-z_][A-Za-z0-9_-]{0,127})["']?[ \t]{0,32}(?:=>|[:=])[ \t]{0,32}['"`]([^'"`\n]{8,1024})['"`]/g,
    check: (m) => isSecretKeyName(m[1]) && looksLikeSecretValue(m[2])
  },
  {
    id: 'secret-assign-unquoted',
    desc: '配置文件里不带引号的密码 / 密钥 / 令牌',
    // 行首可以有 # 或 ; 注释（注释掉的真实密钥一样是泄露）、YAML 列表的 -（docker-compose 的 environment），
    // 以及 export / ENV / ARG / set 前缀
    re: /^[ \t]{0,40}(?:[#;][ \t]{0,8})?(?:-[ \t]{1,8})?(?:(?:export|ENV|ARG|set|SET)[ \t]{1,8})?["']?([A-Za-z0-9_.-]{1,128})["']?[ \t]{0,32}[:=][ \t]{0,32}([^\s'"#][^\s#]{0,1023})/g,
    appliesTo: isConfigFile,
    check: (m) => isSecretKeyName(m[1]) && looksLikeSecretValue(m[2])
  },
  {
    id: 'url-credentials',
    desc: 'URL 里写了账号密码',
    re: /\b[a-z][a-z0-9+.-]{1,15}:\/\/[^\s:/@'"`<>]{0,128}:([^\s@/'"`<>]{1,256})@[^\s/'"`<>]{1,256}/gi,
    // 文档里的占位写法不算：<password>、${DB_PASS}、****、password、纯中文的「密码」
    check: (m) =>
      /[A-Za-z0-9]/.test(m[1]) &&
      !isPlaceholder(m[1]) &&
      !isReference(m[1]) &&
      !/\*/.test(m[1]) &&
      !/^(?:pass(?:word)?|passwd|pwd|secret|user(?:name)?)$/i.test(m[1])
  },
  {
    id: 'chat-webhook',
    desc: '企业微信 / 钉钉 / 飞书 / Slack 群机器人 webhook（带真实 key）',
    re: /\b(?:qyapi\.weixin\.qq\.com\/cgi-bin\/webhook\/send\?key=|oapi\.dingtalk\.com\/robot\/send\?access_token=|open\.(?:feishu\.cn|larksuite\.com)\/open-apis\/bot\/v2\/hook\/)([0-9a-f-]{20,128})|\bhooks\.slack\.com\/services\/(T[0-9A-Z]{1,32}\/B[0-9A-Z]{1,32}\/[A-Za-z0-9]{10,64})/g,
    // 文档里常见的占位写法（全 0、全 X）不算：只看真正的密钥段
    check: (m) => !/^(.)\1*$/i.test((m[1] || m[2].split('/').pop()).replace(/-/g, ''))
  },
  { id: 'npm-token', desc: 'npm 访问令牌', re: /\bnpm_[A-Za-z0-9]{36}\b/g },
  {
    id: 'bearer-token',
    desc: 'Authorization: Bearer 后跟真实令牌',
    re: /\bBearer[ \t]{1,8}([A-Za-z0-9._~+/-]{20,4096}={0,2})/g,
    check: (m) => hasLetter(m[1]) && hasDigit(m[1]) && !isPlaceholder(m[1])
  },
  {
    id: 'cn-mobile',
    desc: '中国大陆手机号',
    // 支持 +86 / 0086 / 86 前缀，以及按 3-4-4 位用空格或短横线分隔的写法
    re: /(?<![\d.])(?:(?:\+|00)?86[- ]?)?1[3-9]\d(?:[- ]?\d{4}){2}(?!\d)/g,
    check: (m) => !isFakeNumber(mobileDigits(m[0])) && !insideHexToken(m.input, m.index, m.index + m[0].length)
  },
  {
    id: 'cn-id-card',
    desc: '身份证号（18 位且校验码正确）',
    re: /(?<!\d)[1-9]\d{5}(?:18|19|20)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])\d{3}[\dXx](?![\dXx])/g,
    check: (m) => validIdCard(m[0])
  },
  {
    id: 'email',
    desc: '邮箱地址（example.com 等保留域名除外）',
    // 长度上限按 RFC 5321：本地部分最多 64 个字符，每段域名最多 63 个
    re: /\b[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9-]{1,63}(?:\.[A-Za-z0-9-]{1,63}){0,8}\.[A-Za-z]{2,24}\b/g,
    check: (m) => !isSafeEmail(m[0]) && !isUrlUserinfo(m.input, m.index) && !isSshRemote(m.input, m.index + m[0].length)
  },
  {
    id: 'windows-user-path',
    desc: '本机用户目录路径',
    // 反斜杠、JSON 里转义成两个的反斜杠、正斜杠三种写法
    re: /\b[A-Za-z]:(?:\\{1,2}|\/)(?:Users|用户)(?:\\{1,2}|\/)[^\\/\s'"]{1,64}/g
  }
];
const RULE_IDS = new Set(RULES.map((r) => r.id));

// 规则说明的英文写法，和 RULES 里的 desc 一一对应（单测检查每条规则都有）
const RULE_DESC_EN = {
  'wechat-original-id': 'Mini Program original ID (starts with gh_)',
  'wechat-appid': 'Mini Program or Official Account AppID (18 characters, starts with wx)',
  'cloudbase-env-assign': 'environment ID in a config that is not a placeholder',
  'cloudbase-env-shape': 'string that looks like a CloudBase environment ID',
  'openai-style-key': 'API key starting with sk-',
  'tencent-secret-id': 'Tencent Cloud SecretId (starts with AKID)',
  'aliyun-access-key': 'Alibaba Cloud AccessKey ID (starts with LTAI)',
  'aws-access-key': 'AWS Access Key',
  'github-token': 'GitHub token',
  'slack-token': 'Slack token',
  'google-api-key': 'Google API Key',
  'private-key': 'private key block',
  jwt: 'JWT',
  'secret-assign': 'password, key or token set to a real-looking value',
  'secret-assign-unquoted': 'unquoted password, key or token in a config file',
  'url-credentials': 'user name and password in a URL',
  'chat-webhook': 'WeCom, DingTalk, Feishu or Slack group bot webhook (with a real key)',
  'npm-token': 'npm access token',
  'bearer-token': 'Authorization: Bearer followed by a real token',
  'cn-mobile': 'Chinese mainland phone number',
  'cn-id-card': 'Chinese ID card number (18 digits, valid check digit)',
  email: 'email address (reserved domains such as example.com excluded)',
  'windows-user-path': 'local user folder path'
};

/** 英文里提到规则：the rule "A"，多条时 the rules "A", "B" */
function rulesEn(rules) {
  return `the rule${rules.length > 1 ? 's' : ''} ${rules.map((r) => `"${RULE_DESC_EN[r.id]}"`).join(', ')}`;
}

/** 一条规则在一行里的全部命中（已过二次校验）：[{ index, text }] */
function ruleHits(rule, line) {
  const hits = [];
  rule.re.lastIndex = 0;
  let m;
  while ((m = rule.re.exec(line))) {
    if (m[0].length === 0) {
      rule.re.lastIndex++;
      continue;
    }
    if (!rule.check || rule.check(m)) hits.push({ index: m.index, text: m[0] });
  }
  return hits;
}

/** 一段文本会命中哪些规则（只看规则，不看放过清单；只对特定文件生效的规则不算） */
function matchingRules(text) {
  return RULES.filter((rule) => !rule.appliesTo && ruleHits(rule, String(text)).length > 0);
}

// ---------------------------------------------------------------------------
// 掩码
// ---------------------------------------------------------------------------

/**
 * 掩码：只露头尾少量字符，星号数量封顶，不暴露原始长度。
 * 11 位手机号只露首尾各 1 位；13 位以上的值露首尾各 2 位。
 */
function mask(text) {
  const s = String(text);
  if (s.length <= 6) return '*'.repeat(s.length);
  const keep = s.length <= 12 ? 1 : 2;
  return s.slice(0, keep) + '*'.repeat(Math.min(12, s.length - keep * 2)) + s.slice(-keep);
}

/** 邮箱掩码：本地部分只留首尾各 1 个字符，域名保留（便于判断是哪类邮箱） */
function maskEmail(email) {
  const at = String(email).lastIndexOf('@');
  if (at < 0) return mask(email);
  const local = email.slice(0, at);
  const shown = local.length <= 2 ? '*'.repeat(local.length) : local[0] + '***' + local[local.length - 1];
  return shown + email.slice(at);
}

/** 私有词在一行里出现的位置：[[开始, 结束)]；转小写后长度变了（极少数字符）时返回 null，调用方按「整行都算」处理 */
function denyRanges(ctx, line) {
  if (!ctx.denyLower.length) return [];
  const lower = line.toLowerCase();
  if (lower.length !== line.length) return ctx.denyLower.some((w) => lower.includes(w)) ? null : [];
  const ranges = [];
  for (const word of ctx.denyLower) {
    for (let i = lower.indexOf(word); i >= 0; i = lower.indexOf(word, i + 1)) ranges.push([i, i + word.length]);
  }
  return ranges;
}

const overlaps = (ranges, start, end) => ranges === null || ranges.some(([a, b]) => a < end && start < b);

/**
 * 把一段要输出的文字（文件路径、作者信息、引用名）里的私有词换成 ***、规则命中换成掩码。
 * 文件内容的命中另有掩码；这里管的是「命中位置」本身会泄露内容的情况。
 * @param {{rules?: boolean}} [opts] rules: false 时只遮私有词（用于已经掩码过的邮箱，避免再被邮箱规则掩一遍）
 */
function maskSensitive(ctx, text, opts = {}) {
  let s = String(text);
  if (ctx.denyLower.length) {
    const ranges = denyRanges(ctx, s);
    if (ranges === null) return '***';
    ranges.sort((a, b) => b[0] - a[0]);
    let lastStart = Infinity;
    for (const [a, b] of ranges) {
      if (b > lastStart) continue;
      s = s.slice(0, a) + '***' + s.slice(b);
      lastStart = a;
    }
  }
  if (opts.rules === false) return s;
  const spans = [];
  for (const rule of RULES) {
    if (rule.appliesTo) continue;
    for (const h of ruleHits(rule, s)) spans.push([h.index, h.index + h.text.length]);
  }
  spans.sort((a, b) => b[0] - a[0]);
  let lastStart = Infinity;
  for (const [a, b] of spans) {
    if (b > lastStart) continue;
    s = s.slice(0, a) + mask(s.slice(a, b)) + s.slice(b);
    lastStart = a;
  }
  return s;
}

// ---------------------------------------------------------------------------
// 放过清单与私有词表
// ---------------------------------------------------------------------------

/**
 * 简单 glob，匹配相对仓库根目录的完整路径（不含 / 的模式只匹配根目录下的文件）：
 * `**\/` 匹配零到多级完整目录，结尾的 `/**` 匹配目录下的全部内容，`*` 不跨目录，`?` 单个字符。
 */
function globToRegExp(glob) {
  let re = '';
  for (let i = 0; i < glob.length; i++) {
    const ch = glob[i];
    if (ch === '*') {
      if (glob[i + 1] === '*') {
        const atSegmentStart = i === 0 || glob[i - 1] === '/';
        if (atSegmentStart && glob[i + 2] === '/') {
          // 「**/」只能吞掉完整的目录段，避免 **/lib/ 误匹配 mylib/
          re += '(?:[^/]*/)*';
          i += 2;
        } else {
          re += '.*';
          i++;
        }
      } else re += '[^/]*';
    } else if (ch === '?') re += '[^/]';
    else re += ch.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp('^' + re + '$');
}

const ALLOW_TOP_KEYS = new Set(['$comment', 'skipPatternRules', 'allow']);
const ALLOW_ENTRY_KEYS = new Set(['file', 'rule', 'text', 'reason']);

/**
 * 校验并编译放过清单。格式不对时抛 UsageError，而不是静默忽略：
 * 写错的登记项要么让扫描失效，要么让人以为已经放过。
 */
function compileAllowConfig(raw, source = '.sanitize-allow.json') {
  const fail = (zh, en) => {
    throw new UsageError(`${source}：${zh} / ${en}`);
  };
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) fail('顶层必须是对象', 'the top level must be an object');
  for (const key of Object.keys(raw)) {
    if (!ALLOW_TOP_KEYS.has(key)) fail(`不认识的字段「${key}」`, `unknown field "${key}"`);
  }
  const skip = raw.skipPatternRules === undefined ? [] : raw.skipPatternRules;
  if (!Array.isArray(skip) || skip.some((g) => typeof g !== 'string' || !g.trim())) {
    fail('skipPatternRules 必须是非空字符串数组', 'skipPatternRules must be an array of non-empty strings');
  }
  const allow = raw.allow === undefined ? [] : raw.allow;
  if (!Array.isArray(allow)) fail('allow 必须是数组', 'allow must be an array');
  const entries = allow.map((a, i) => {
    const where = `allow[${i}]`;
    if (!a || typeof a !== 'object' || Array.isArray(a)) fail(`${where} 必须是对象`, `${where} must be an object`);
    for (const key of Object.keys(a)) {
      if (!ALLOW_ENTRY_KEYS.has(key)) fail(`${where} 不认识的字段「${key}」`, `${where}: unknown field "${key}"`);
    }
    if (typeof a.file !== 'string' || !a.file.trim()) {
      fail(`${where}.file 必填（文件路径或 glob）`, `${where}.file is required (a file path or glob)`);
    }
    if (typeof a.reason !== 'string' || !a.reason.trim()) {
      fail(`${where}.reason 必填，写明为什么是误报`, `${where}.reason is required: say why this is a false positive`);
    }
    if (a.rule !== undefined) {
      if (a.rule === 'deny-list') {
        fail(`${where}.rule 不能放过私有词表命中`, `${where}.rule cannot allow hits on the private word list`);
      }
      if (!RULE_IDS.has(a.rule)) {
        fail(
          `${where}.rule「${a.rule}」不是已知规则（node scripts/sanitize-scan.js --list-rules）`,
          `${where}.rule "${a.rule}" is not a known rule (see --list-rules)`
        );
      }
    }
    if (a.text !== undefined && (typeof a.text !== 'string' || !a.text)) {
      fail(`${where}.text 必须是非空字符串`, `${where}.text must be a non-empty string`);
    }
    if (a.rule === undefined && a.text === undefined) {
      fail(
        `${where} 至少要写 rule 或 text 之一；整份文件不查规则请放进 skipPatternRules`,
        `${where} needs rule or text; to skip the rules for a whole file, use skipPatternRules`
      );
    }
    return { ...a, fileRe: globToRegExp(a.file) };
  });
  return { skipPatterns: skip.map((g) => globToRegExp(g)), allow: entries };
}

/** 读文本配置：认 UTF-8 / UTF-16 的 BOM；没有 BOM 时必须是合法 UTF-8 */
function readTextConfig(file, what, whatEn) {
  let st;
  try {
    st = fs.statSync(file);
  } catch (e) {
    throw new UsageError(`${what}不存在 / ${whatEn} not found: ${file}`);
  }
  if (!st.isFile()) throw new UsageError(`${what}不是普通文件 / ${whatEn} is not a regular file: ${file}`);
  const buf = fs.readFileSync(file);
  if (buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) return UTF8_LOSSY.decode(buf.subarray(3));
  if (buf[0] === 0xff && buf[1] === 0xfe) return decodeUtf16(buf.subarray(2), false);
  if (buf[0] === 0xfe && buf[1] === 0xff) return decodeUtf16(buf.subarray(2), true);
  try {
    return UTF8.decode(buf);
  } catch (e) {
    throw new UsageError(
      `${what}不是 UTF-8 编码（例如用 GBK 保存的）：请另存为 UTF-8 后再用 / ` +
        `${whatEn} is not UTF-8 (for example saved as GBK); save it as UTF-8 and try again: ${file}`
    );
  }
}

function loadAllowConfig(root) {
  const file = path.join(root, '.sanitize-allow.json');
  if (!fs.existsSync(file)) return { skipPatterns: [], allow: [] };
  const text = readTextConfig(file, '放过清单', 'allow list');
  let raw;
  try {
    raw = JSON.parse(text);
  } catch (e) {
    throw new UsageError(`.sanitize-allow.json 不是合法的 JSON / .sanitize-allow.json is not valid JSON: ${e.message}`);
  }
  return compileAllowConfig(raw);
}

/**
 * 读私有词表。编码不对、读出来一个词都没有时报错：
 * 词表悄悄失效比没有词表更危险，因为输出里仍会写「已启用私有词表」。
 */
function loadDenyList(file) {
  if (!file) return [];
  const words = readTextConfig(file, '私有词表', 'private word list')
    .split(/\r\n|\r|\n/)
    .map((s) => s.trim())
    .filter((s) => s && !s.startsWith('#'));
  if (!words.length) {
    throw new UsageError(
      `私有词表里一个词都没有（空文件或全是注释） / the private word list has no words (empty file or only comments): ${file}`
    );
  }
  const bad = words.findIndex((w) => /[\0\uFFFD]/.test(w));
  if (bad >= 0) {
    throw new UsageError(
      `私有词表第 ${bad + 1} 个词里有无法识别的字符，请检查文件编码 / ` +
        `word ${bad + 1} of the private word list has characters that cannot be read; check the file encoding: ${file}`
    );
  }
  return words;
}

// ---------------------------------------------------------------------------
// 解码：文本、UTF-16、压缩包、二进制
// ---------------------------------------------------------------------------

function decodeUtf16(buf, bigEndian) {
  const even = buf.subarray(0, buf.length - (buf.length % 2));
  return bigEndian ? Buffer.from(even).swap16().toString('utf16le') : even.toString('utf16le');
}

/**
 * 没有 BOM 的 UTF-16：ASCII 字符在 UTF-16 里是「字符 + 0x00」，NUL 会集中出现在奇数位（LE）或偶数位（BE）。
 * 压缩数据、图片里 NUL 很少；可执行文件、数据库里 NUL 很多但两种位置都有，都不会被认成 UTF-16。
 */
function guessUtf16(buf) {
  const n = Math.min(buf.length, 8000) & ~1;
  if (n < 4) return null;
  let even = 0;
  let odd = 0;
  for (let i = 0; i < n; i += 2) {
    if (buf[i] === 0) even++;
    if (buf[i + 1] === 0) odd++;
  }
  const pairs = n / 2;
  if (odd >= pairs * 0.3 && even <= pairs * 0.05) return 'le';
  if (even >= pairs * 0.3 && odd <= pairs * 0.05) return 'be';
  return null;
}

/** 按文件头识别压缩格式；zip（含 xlsx / docx）和 gzip 能展开，其余只能跳过 */
function sniffArchive(buf) {
  const at = (bytes, offset = 0) => buf.length >= offset + bytes.length && bytes.every((b, i) => buf[offset + i] === b);
  if (at([0x50, 0x4b, 0x03, 0x04]) || at([0x50, 0x4b, 0x05, 0x06])) return 'zip';
  if (at([0x1f, 0x8b])) return 'gzip';
  if (at([0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c])) return '7z';
  if (at([0x52, 0x61, 0x72, 0x21, 0x1a, 0x07])) return 'rar';
  if (at([0xfd, 0x37, 0x7a, 0x58, 0x5a, 0x00])) return 'xz';
  if (at([0x28, 0xb5, 0x2f, 0xfd])) return 'zstd';
  if (at([0x42, 0x5a, 0x68]) && at([0x31, 0x41, 0x59, 0x26, 0x53, 0x59], 4)) return 'bzip2';
  if (at([0x77, 0x4f, 0x46, 0x46])) return 'woff';
  if (at([0x77, 0x4f, 0x46, 0x32])) return 'woff2';
  return null;
}

/**
 * 把内容解码成要扫描的文字。
 * @returns {{kind: 'text'|'binary'|'archive', text?: string, denyTexts?: string[], archive?: string}}
 *   text：跑规则用；denyTexts：额外查私有词表用的其他解码
 */
function decodeContent(file, buf) {
  if (buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) {
    return { kind: 'text', text: UTF8_LOSSY.decode(buf.subarray(3)), denyTexts: [] };
  }
  if (buf[0] === 0xff && buf[1] === 0xfe)
    return { kind: 'text', text: decodeUtf16(buf.subarray(2), false), denyTexts: [] };
  if (buf[0] === 0xfe && buf[1] === 0xff)
    return { kind: 'text', text: decodeUtf16(buf.subarray(2), true), denyTexts: [] };
  const archive = sniffArchive(buf);
  if (archive) return { kind: 'archive', archive };
  const u16 = guessUtf16(buf);
  if (u16) return { kind: 'text', text: decodeUtf16(buf, u16 === 'be'), denyTexts: [] };
  if (BINARY_EXT.has(path.extname(file).toLowerCase()) || buf.subarray(0, Math.min(buf.length, 8000)).includes(0)) {
    return { kind: 'binary' };
  }
  try {
    return { kind: 'text', text: UTF8.decode(buf), denyTexts: [] };
  } catch (e) {
    // 不是合法 UTF-8：多半是 GBK 保存的中文。规则（都是 ASCII 形态）照常查；私有词表另按 GB18030 再查一遍
    return { kind: 'text', text: UTF8_LOSSY.decode(buf), denyTexts: [GB18030.decode(buf)] };
  }
}

/** 兼容旧接口：{ text, binary } */
function decodeText(file, buf) {
  const d = decodeContent(file, buf);
  return d.kind === 'text' ? { text: d.text, binary: false } : { text: buf.toString('latin1'), binary: true };
}

function isBinary(file, buf) {
  return decodeText(file, buf).binary;
}

// 二进制里的「文字片段」：可打印 ASCII、制表符和合法的非 ASCII 字符（不含替换字符、代理项、控制字符）
const TEXT_RUN_CLASS = '[\\t\\x20-\\x7e\\u00a0-\\ud7ff\\ue000-\\ufffc\\u{10000}-\\u{10ffff}]';
const TEXT_RUN_RE = {
  media: new RegExp(`${TEXT_RUN_CLASS}{${BINARY_MIN_RUN.media},}`, 'gu'),
  other: new RegExp(`${TEXT_RUN_CLASS}{${BINARY_MIN_RUN.other},}`, 'gu')
};

/** 二进制文件里可能藏着文字的几种解码：UTF-8、UTF-16LE（两种对齐） */
function binaryDecodings(buf) {
  return [UTF8_LOSSY.decode(buf), decodeUtf16(buf, false), decodeUtf16(buf.subarray(1), false)];
}

/**
 * 二进制里的命中再过一道：压缩数据里的随机字节偶尔会凑出邮箱形状的片段，特征是顶级域名里有大写字母。
 * 在 610 个图片、字体、音频文件（52MB）上实测：这类误报 11 处，全在字体的压缩数据里；
 * 嵌在图片注释、PDF 属性、数据库里的真实邮箱，顶级域名都是小写。其他规则在这批文件上没有误报（Q-18）。
 */
function plausibleInBinary(ruleId, hit) {
  if (ruleId !== 'email') return true;
  const tld = hit.slice(hit.lastIndexOf('.') + 1);
  return tld === tld.toLowerCase();
}

/** 文字片段；file 决定最短长度（见 BINARY_MIN_RUN） */
function textRuns(text, file = '') {
  const re = MEDIA_EXT.has(path.extname(file).toLowerCase()) ? TEXT_RUN_RE.media : TEXT_RUN_RE.other;
  return text.match(re) || [];
}

function findEndOfCentralDirectory(buf) {
  const min = Math.max(0, buf.length - 22 - 0xffff);
  for (let i = buf.length - 22; i >= min; i--) if (buf.readUInt32LE(i) === 0x06054b50) return i;
  return -1;
}

/** zip 里没有 UTF-8 标记的文件名：先当 UTF-8，不行再当 GB18030（中文 Windows 打包的常见情况） */
function decodeZipName(raw, utf8Flag) {
  if (utf8Flag) return UTF8_LOSSY.decode(raw);
  try {
    return UTF8.decode(raw);
  } catch (e) {
    return GB18030.decode(raw);
  }
}

/**
 * 读出 zip 里的文件条目（只支持不压缩和 deflate，这已经覆盖 xlsx / docx 与常见 zip）。
 * @param {{left: number}} budget 剩余可展开字节数，跨嵌套共用
 * @returns {{entries: {name: string, data: Buffer}[], problems: string[]}}
 */
function readZip(buf, budget) {
  const need = (offset, length) => {
    if (offset < 0 || offset + length > buf.length)
      throw biError('文件不完整或已损坏', 'the file is incomplete or damaged');
  };
  const eocd = findEndOfCentralDirectory(buf);
  if (eocd < 0) {
    throw biError('找不到 zip 目录，文件不完整或已损坏', 'zip directory not found; the file is incomplete or damaged');
  }
  const total = buf.readUInt16LE(eocd + 10);
  const cdOffset = buf.readUInt32LE(eocd + 16);
  if (total === 0xffff || cdOffset === 0xffffffff) throw biError('zip64 格式暂不支持', 'zip64 is not supported');
  if (total > ARCHIVE_LIMITS.entries) {
    throw biError(`条目超过 ${ARCHIVE_LIMITS.entries} 个`, `more than ${ARCHIVE_LIMITS.entries} entries`);
  }
  const entries = [];
  const problems = [];
  let p = cdOffset;
  for (let i = 0; i < total; i++) {
    need(p, 46);
    if (buf.readUInt32LE(p) !== 0x02014b50) throw biError('zip 目录损坏', 'damaged zip directory');
    const flags = buf.readUInt16LE(p + 8);
    const method = buf.readUInt16LE(p + 10);
    const compressed = buf.readUInt32LE(p + 20);
    const nameLength = buf.readUInt16LE(p + 28);
    const extraLength = buf.readUInt16LE(p + 30);
    const commentLength = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    need(p + 46, nameLength);
    const name = decodeZipName(buf.subarray(p + 46, p + 46 + nameLength), flags & 0x800);
    p += 46 + nameLength + extraLength + commentLength;
    if (name.endsWith('/')) continue;
    if (flags & 0x1) {
      problems.push(`${name}：加密条目，无法检查 / encrypted entry, cannot be checked`);
      continue;
    }
    need(local, 30);
    if (buf.readUInt32LE(local) !== 0x04034b50) throw biError('zip 条目损坏', 'damaged zip entry');
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    need(start, compressed);
    const raw = buf.subarray(start, start + compressed);
    if (budget.left <= 0) {
      problems.push(
        `${name} 及之后的条目：展开后的总大小超过上限，没有检查 / ` +
          `${name} and later entries: the total unpacked size is over the limit, not checked`
      );
      break;
    }
    let data;
    if (method === 0) data = raw;
    else if (method === 8) {
      try {
        data = zlib.inflateRawSync(raw, { maxOutputLength: budget.left });
      } catch (e) {
        const [zh, en] =
          e.code === 'ERR_BUFFER_TOO_LARGE'
            ? TOO_LARGE
            : [`解压失败（${e.message}）`, `cannot be decompressed (${e.message})`];
        problems.push(`${name}：${zh}，没有检查 / ${en}, not checked`);
        continue;
      }
    } else {
      problems.push(
        `${name}：压缩方式 ${method} 不支持，无法检查 / compression method ${method} is not supported, cannot be checked`
      );
      continue;
    }
    budget.left -= data.length;
    entries.push({ name, data });
  }
  return { entries, problems };
}

// ---------------------------------------------------------------------------
// 扫描
// ---------------------------------------------------------------------------

/** 新建一次扫描的上下文：放过清单的使用次数要跨文件、跨历史累计，才能找出没用到的登记项 */
function createContext({ denyList = [], allowConfig = { skipPatterns: [], allow: [] } } = {}) {
  return {
    denyList,
    denyLower: denyList.map((d) => d.toLowerCase()),
    allowConfig,
    allowUsed: new Array(allowConfig.allow.length).fill(0),
    allowed: 0
  };
}

/**
 * 私有精确词表：命中只报序号，不露出词本身的任何字符。
 * @param {string[]} hay 要查的文本（可以是同一份内容的多种解码）
 * @param {string[] | null} lines 文本行，用来报行号；传 null 时行号记 0
 * @param {[string, string]} [suffix] 说明后面补充的位置：[中文, 英文]，例如「（文件路径里）」
 */
function denyListFindings(ctx, display, hay, lines, extra = {}, suffix = ['', '']) {
  const findings = [];
  if (!ctx.denyLower.length) return findings;
  const lowered = hay.map((h) => h.toLowerCase());
  ctx.denyLower.forEach((word, idx) => {
    if (!lowered.some((h) => h.includes(word))) return;
    const line = lines ? lines.findIndex((l) => l.toLowerCase().includes(word)) + 1 : 0;
    findings.push({
      file: display,
      line,
      rule: 'deny-list',
      desc: bi(`命中私有词表第 ${idx + 1} 项${suffix[0]}`, `hits item ${idx + 1} of the private word list${suffix[1]}`),
      snippet: '***',
      ...extra
    });
  });
  return findings;
}

/** 这个命中有没有登记在 .sanitize-allow.json 里（登记项的使用次数一并累计） */
function allowListed(ctx, file, ruleId, hit) {
  let listed = false;
  ctx.allowConfig.allow.forEach((a, idx) => {
    if (a.fileRe.test(file) && (!a.rule || a.rule === ruleId) && (!a.text || hit.includes(a.text))) {
      ctx.allowUsed[idx]++;
      listed = true;
    }
  });
  return listed;
}

/**
 * 按规则扫描若干行文字。
 * @param {string} file 真实路径（判断规则适用范围、放过清单用）
 * @param {string} display 输出用的路径（已掩码）
 * @param {{inlineAllow?: boolean, lineNumbers?: boolean, descSuffix?: [string, string], filter?: (ruleId: string, hit: string) => boolean}} [opts]
 *   descSuffix：说明后面补充的位置，[中文, 英文]
 */
function scanLines(ctx, file, display, lines, extra = {}, opts = {}) {
  const findings = [];
  const rules = RULES.filter((r) => !r.appliesTo || r.appliesTo(file));
  const [suffixZh, suffixEn] = opts.descSuffix || ['', ''];
  lines.forEach((line, i) => {
    // 行内放过只管写在注释前面的命中：同一行里注释后面的内容（例如单行压缩文件的其余部分）照常查
    const marker = opts.inlineAllow === false ? null : /sanitize-allow:\s*\S.{3,}/.exec(line);
    let ranges;
    for (const rule of rules) {
      for (const hit of ruleHits(rule, line)) {
        if (opts.filter && !opts.filter(rule.id, hit.text)) continue;
        const end = hit.index + hit.text.length;
        if ((marker && end <= marker.index) || allowListed(ctx, file, rule.id, hit.text)) {
          ctx.allowed++;
          continue;
        }
        if (ranges === undefined) ranges = denyRanges(ctx, line);
        findings.push({
          file: display,
          line: opts.lineNumbers === false ? 0 : i + 1,
          rule: rule.id,
          desc: bi(rule.desc + suffixZh, RULE_DESC_EN[rule.id] + suffixEn),
          // 命中和私有词重叠时不露出任何字符（Q-12）
          snippet: overlaps(ranges, hit.index, end) ? '***' : mask(hit.text),
          ...extra
        });
      }
    }
  });
  return findings;
}

// 命中在文件路径里、在分支或标签名里：说明后面补上位置 [中文, 英文]
const IN_PATH = ['（文件路径里）', ' (in a file path)'];
const IN_REF = ['（分支或标签名里）', ' (in a branch or tag name)'];

/** 扫描路径本身：文件名、目录名里出现手机号、私有词等同样是泄露 */
function scanPathName(ctx, file, extra = {}) {
  const display = maskSensitive(ctx, file);
  return [
    ...denyListFindings(ctx, display, [file], null, extra, IN_PATH),
    ...scanLines(ctx, file, display, [file], extra, {
      inlineAllow: false,
      lineNumbers: false,
      descSuffix: IN_PATH
    })
  ];
}

// skipPatternRules 登记的第三方文件跳过时的说明
const SKIP_LISTED = bi(
  '.sanitize-allow.json 登记的第三方文件，仅查私有词表',
  'third-party file listed in .sanitize-allow.json; only the private word list was checked'
);

/**
 * 扫描一份内容（工作区文件、历史里的某个版本、压缩包里的条目、提交说明都走这里）。
 * @param {object} [options]
 * @param {boolean} [options.denyList=true] 是否查私有词表（调用方已经单独查过原文时传 false）
 * @param {number} [options.depth=0] 压缩包嵌套层数（内部使用）
 * @param {{left: number}} [options.budget] 压缩包展开预算（内部使用）
 * @returns {{findings: object[], skipped: string[], skippedReason: string}}
 *   skipped：跳过或没能完整检查的部分（已掩码）；skippedReason：整份内容只查了私有词表时的原因
 */
function scanContent(ctx, file, buf, extra = {}, options = {}) {
  const display = options.display || maskSensitive(ctx, file);
  const findings = [];
  const skipped = [];
  const result = (reason = '') => {
    if (reason) skipped.push(`${display}（${reason}）`);
    return { findings, skipped, skippedReason: reason };
  };
  const checkDeny = options.denyList !== false;
  const decoded = decodeContent(file, buf);

  if (decoded.kind === 'archive') {
    const depth = options.depth || 0;
    const budget = options.budget || { left: ARCHIVE_LIMITS.totalBytes };
    let entries = [];
    let problems = [];
    let reason = '';
    if (!['zip', 'gzip'].includes(decoded.archive)) {
      reason = bi(
        `${decoded.archive} 格式无法展开，只查了私有词表`,
        `${decoded.archive} files cannot be unpacked; only the private word list was checked`
      );
    } else if (depth >= ARCHIVE_LIMITS.depth) {
      reason = bi(
        `压缩包嵌套超过 ${ARCHIVE_LIMITS.depth} 层，只查了私有词表`,
        `archives nested more than ${ARCHIVE_LIMITS.depth} levels deep; only the private word list was checked`
      );
    } else {
      try {
        if (decoded.archive === 'zip') ({ entries, problems } = readZip(buf, budget));
        else {
          const data = zlib.gunzipSync(buf, { maxOutputLength: Math.max(1, budget.left) });
          budget.left -= data.length;
          entries = [{ name: path.posix.basename(file).replace(/\.t?gz$/i, '') || '(gunzip)', data }];
        }
      } catch (e) {
        // readZip 的错误带中英两种说明；zlib 自己的错误只有英文，两边都用它
        const [zh, en] = e.code === 'ERR_BUFFER_TOO_LARGE' ? TOO_LARGE : [e.zh || e.message, e.en || e.message];
        reason = bi(
          `${decoded.archive} 无法展开（${zh}），只查了私有词表`,
          `${decoded.archive} cannot be unpacked (${en}); only the private word list was checked`
        );
      }
    }
    if (reason) {
      if (checkDeny)
        findings.push(...denyListFindings(ctx, display, [buf.toString('latin1'), UTF8_LOSSY.decode(buf)], null, extra));
      return result(reason);
    }
    for (const problem of problems) skipped.push(`${display}!${maskSensitive(ctx, problem)}`);
    for (const entry of entries) {
      const inner = `${file}!${entry.name}`;
      const res = scanContent(ctx, inner, entry.data, extra, {
        ...options,
        display: undefined,
        depth: depth + 1,
        budget
      });
      findings.push(...res.findings);
      skipped.push(...res.skipped);
    }
    return result();
  }

  if (decoded.kind === 'binary') {
    if (buf.length > MAX_BINARY_BYTES) {
      if (checkDeny)
        findings.push(...denyListFindings(ctx, display, [buf.toString('latin1'), UTF8_LOSSY.decode(buf)], null, extra));
      return result(
        bi(
          `二进制文件超过 ${MAX_BINARY_BYTES / 1024 / 1024}MB，只查了私有词表`,
          `binary file larger than ${MAX_BINARY_BYTES / 1024 / 1024}MB; only the private word list was checked`
        )
      );
    }
    const decodings = binaryDecodings(buf);
    if (checkDeny) {
      findings.push(
        ...denyListFindings(ctx, display, [...decodings, buf.toString('latin1'), GB18030.decode(buf)], null, extra)
      );
    }
    if (ctx.allowConfig.skipPatterns.some((re) => re.test(file))) {
      return result(SKIP_LISTED);
    }
    const runs = decodings.flatMap((d) => textRuns(d, file));
    findings.push(
      ...scanLines(ctx, file, display, runs, extra, {
        inlineAllow: false,
        lineNumbers: false,
        filter: plausibleInBinary
      })
    );
    return result();
  }

  const lines = decoded.text.split(/\r\n|\r|\n/);
  if (checkDeny) findings.push(...denyListFindings(ctx, display, [decoded.text, ...decoded.denyTexts], lines, extra));
  if (buf.length > MAX_TEXT_BYTES) {
    return result(
      bi(
        `超过 ${MAX_TEXT_BYTES / 1024 / 1024}MB，仅查私有词表`,
        `larger than ${MAX_TEXT_BYTES / 1024 / 1024}MB; only the private word list was checked`
      )
    );
  }
  if (ctx.allowConfig.skipPatterns.some((re) => re.test(file))) {
    return result(SKIP_LISTED);
  }
  findings.push(...scanLines(ctx, file, display, lines, extra));
  return result();
}

function unusedAllowEntries(ctx) {
  return ctx.allowConfig.allow
    .filter((_, idx) => ctx.allowUsed[idx] === 0)
    .map(({ file, rule, text, reason }) => ({ file, rule, text: text === undefined ? undefined : mask(text), reason }));
}

// ---------------------------------------------------------------------------
// 工作区
// ---------------------------------------------------------------------------

/** 仓库根目录；不在 git 仓库里时返回 null */
function findGitRoot(cwd) {
  try {
    return execFileSync('git', ['rev-parse', '--show-toplevel'], {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore']
    }).trim();
  } catch (e) {
    return null;
  }
}

function splitNul(buf) {
  const parts = [];
  let start = 0;
  for (let i = 0; i < buf.length; i++) {
    if (buf[i] === 0) {
      if (i > start) parts.push(buf.subarray(start, i));
      start = i + 1;
    }
  }
  if (start < buf.length) parts.push(buf.subarray(start));
  return parts;
}

/** 文件条目：path 是给人看、给规则用的路径；文件名不是合法 UTF-8 时 raw 保存原始字节，用来读文件 */
function entryAbs(root, entry) {
  return entry.raw ? Buffer.concat([Buffer.from(root + path.sep), entry.raw]) : path.join(root, entry.path);
}

function lstatOrNull(abs) {
  try {
    return fs.lstatSync(abs);
  } catch (e) {
    return null;
  }
}

/**
 * 列出要扫描的文件。
 * @returns {{entries: {path: string, raw?: Buffer}[], notes: string[]}} notes：没有扫描的路径及原因
 */
function listEntries(root, targets, useGit) {
  const entries = [];
  const notes = [];
  if (useGit) {
    let out;
    try {
      out = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', ...targets], {
        cwd: root,
        maxBuffer: 1024 * 1024 * 1024,
        stdio: ['ignore', 'pipe', 'ignore']
      });
    } catch (e) {
      out = null; // 不是 git 仓库：回退到目录遍历
    }
    if (out) {
      const seen = new Set();
      for (const raw of splitNul(out)) {
        const key = raw.toString('latin1');
        if (seen.has(key)) continue;
        seen.add(key);
        let entry;
        try {
          entry = { path: UTF8.decode(raw) };
        } catch (e) {
          entry = { path: UTF8_LOSSY.decode(raw), raw: Buffer.from(raw) };
        }
        // 工作区里已经删掉的已跟踪文件：没有内容可扫（提交过的版本由 --history 检查）
        if (lstatOrNull(entryAbs(root, entry))) entries.push(entry);
      }
      // 明确指定的文件即使被 .gitignore 忽略也扫描；指定的目录里全被忽略时提示
      for (const t of targets) {
        if (t === '.') continue;
        const st = lstatOrNull(path.join(root, t));
        if (!st) continue;
        const prefix = t.replace(/\/+$/, '') + '/';
        if (st.isDirectory()) {
          if (!entries.some((e) => e.path.startsWith(prefix)))
            notes.push(
              `${t}（目录里的文件都被 .gitignore 忽略，没有扫描 / every file in this folder is ignored by .gitignore, not scanned）`
            );
        } else if (!entries.some((e) => e.path === t)) entries.push({ path: t });
      }
      return { entries, notes };
    }
  }
  const walk = (rel) => {
    const st = lstatOrNull(path.join(root, rel));
    const shown = rel.split(path.sep).join('/');
    if (!st) notes.push(`${shown}（读取失败 / could not be read）`);
    else if (st.isDirectory()) {
      const base = path.basename(path.join(root, rel));
      if (base === 'node_modules' || base === '.git') return;
      for (const name of fs.readdirSync(path.join(root, rel))) walk(rel ? path.join(rel, name) : name);
    } else if (st.isFile() || st.isSymbolicLink()) entries.push({ path: shown });
    else notes.push(`${shown}（不是普通文件，没有扫描 / not a regular file, not scanned）`);
  };
  for (const t of targets.length ? targets : ['']) walk(t === '.' ? '' : t);
  return { entries, notes };
}

/** 兼容旧接口：只返回路径 */
function listFiles(root, targets, useGit) {
  return listEntries(root, targets, useGit).entries.map((e) => e.path);
}

/**
 * 读一个工作区条目。符号链接读链接本身（git 提交的就是这段文字），不跟着读目标：
 * 目标可能在仓库外，也可能是 /dev/zero 这种读不完的东西。
 */
function readEntry(root, entry) {
  const abs = entryAbs(root, entry);
  const st = fs.lstatSync(abs);
  if (st.isSymbolicLink()) return { buf: fs.readlinkSync(abs, { encoding: 'buffer' }) };
  if (st.isDirectory()) return { skip: '子模块或目录，内容没有扫描 / submodule or folder, contents not scanned' };
  if (!st.isFile()) return { skip: '不是普通文件，没有扫描 / not a regular file, not scanned' };
  return { buf: fs.readFileSync(abs) };
}

/**
 * 扫描一组工作区文件。
 * @param {object} opts
 * @param {string} opts.root 仓库根目录
 * @param {(string|{path: string, raw?: Buffer})[]} opts.files 相对 root 的文件路径
 * @param {string[]} [opts.denyList] 私有精确词表
 * @param {{skipPatterns: RegExp[], allow: object[]}} [opts.allowConfig]
 * @param {object} [opts.context] 与历史扫描共用的上下文（内部使用）
 * @param {string} [opts.objectFormat] 需要记录 git blob ID 时传 sha1 / sha256（历史扫描去重用）
 * @returns {{findings: object[], allowed: number, skipped: string[], scanned: number, unusedAllow: object[],
 *   blobIds: Set<string>, scannedKeys: Set<string>, scannedPaths: Set<string>}}
 */
function scan({ root, files, denyList = [], allowConfig = { skipPatterns: [], allow: [] }, context, objectFormat }) {
  const ctx = context || createContext({ denyList, allowConfig });
  const findings = [];
  const skipped = [];
  const blobIds = new Set();
  const scannedKeys = new Set();
  const scannedPaths = new Set();
  for (const item of files) {
    const entry = typeof item === 'string' ? { path: item } : item;
    const file = entry.path;
    scannedPaths.add(file);
    findings.push(...scanPathName(ctx, file));
    let read;
    try {
      read = readEntry(root, entry);
    } catch (e) {
      skipped.push(maskSensitive(ctx, file) + '（读取失败 / could not be read）');
      continue;
    }
    if (read.skip) {
      skipped.push(`${maskSensitive(ctx, file)}（${read.skip}）`);
      continue;
    }
    if (objectFormat) {
      const id = gitBlobId(read.buf, objectFormat);
      blobIds.add(id);
      scannedKeys.add(id + '\0' + file);
    }
    const res = scanContent(ctx, file, read.buf);
    findings.push(...res.findings);
    skipped.push(...res.skipped);
  }
  return {
    findings,
    allowed: ctx.allowed,
    skipped,
    scanned: files.length,
    unusedAllow: context ? [] : unusedAllowEntries(ctx),
    blobIds,
    scannedKeys,
    scannedPaths
  };
}

// ---------------------------------------------------------------------------
// git 历史扫描
// ---------------------------------------------------------------------------

// 固定住会影响输出的 git 配置：提交说明一律按 UTF-8 输出、不附带签名信息、根提交照常列出文件、不着色
const GIT_CONFIG_ARGS = [
  '-c',
  'i18n.logOutputEncoding=UTF-8',
  '-c',
  'log.showSignature=false',
  '-c',
  'log.showRoot=true',
  '-c',
  'color.ui=false',
  '-c',
  'core.quotePath=false'
];

function git(root, args, opts = {}) {
  try {
    return execFileSync('git', [...GIT_CONFIG_ARGS, ...args], {
      cwd: root,
      maxBuffer: 1024 * 1024 * 1024,
      stdio: ['pipe', 'pipe', 'pipe'],
      // 忽略 git replace：被替换掉的原始提交在 push 时仍会发出去，必须扫描原始内容。
      // 部分克隆缺对象时不偷偷联网补拉（结果要确定、可复现），缺什么就报什么
      env: { ...process.env, GIT_NO_REPLACE_OBJECTS: '1', GIT_NO_LAZY_FETCH: '1', GIT_TERMINAL_PROMPT: '0' },
      ...opts
    });
  } catch (e) {
    const stderr = String(e.stderr || '')
      .trim()
      .split('\n')[0];
    throw new GitError(`git ${args[0]} 失败 / git ${args[0]} failed${stderr ? ': ' + stderr : ''}`, e.status);
  }
}

/** 与 git 计算方式一致的 blob 对象 ID，用来跳过「工作区里已经扫过的同一份内容」 */
function gitBlobId(buf, objectFormat = 'sha1') {
  return crypto.createHash(objectFormat).update(`blob ${buf.length}\0`).update(buf).digest('hex');
}

function objectFormatOf(root) {
  try {
    const fmt = git(root, ['rev-parse', '--show-object-format'], { encoding: 'utf8' }).trim();
    return fmt === 'sha256' ? 'sha256' : 'sha1';
  } catch (e) {
    return 'sha1';
  }
}

/**
 * 有没有历史可扫。只有「HEAD 指向一个还没有提交的分支」（新仓库）才算没有：
 * rev-parse --verify 只解析引用、不读对象，新仓库返回 1；仓库损坏（引用在、对象没了）时照样成功，
 * 让后面的 git 命令报错，而不是当成 0 个提交悄悄通过。其他错误原样抛出。
 * --all-refs 时只要有任何引用就算有（HEAD 还没有提交、但别的分支有提交）。
 */
function hasCommits(root, revs) {
  if (revs.includes('--all')) {
    const any = git(root, ['for-each-ref', '--count=1', '--format=%(refname)'], { encoding: 'utf8' }).trim();
    if (any) return true;
  }
  try {
    git(root, ['rev-parse', '--verify', '-q', 'HEAD'], { encoding: 'utf8' });
    return true;
  } catch (e) {
    if (e instanceof GitError && e.status === 1) return false;
    throw e;
  }
}

/**
 * 列出 revs 历史里出现过的全部 blob，以及每个 blob 出现过的全部路径。
 * 用 `git log --raw -m`：每个提交（合并提交对每个父提交各算一次）新增或修改的每个文件版本都会列出，
 * 改名、换路径之后的路径也在。-z 输出里路径原样以 NUL 结尾，含换行的路径也不会被截断。
 */
function listHistoryBlobs(root, revs) {
  const out = git(root, ['log', '--raw', '-z', '-m', '--no-renames', '--no-abbrev', '--format=%x01%H', ...revs]);
  const paths = new Map();
  const tokens = splitNul(out).map((t) => t.toString('utf8'));
  for (let i = 0; i < tokens.length; i++) {
    const m = /^\n?:(\d{6}) (\d{6}) ([0-9a-f]+) ([0-9a-f]+) ([A-Z])\d*$/.exec(tokens[i]);
    if (!m) continue;
    const file = tokens[i + 1];
    i++;
    if (file === undefined || m[2] === '000000' || m[2] === '160000' || /^0+$/.test(m[4])) continue;
    if (!paths.has(m[4])) paths.set(m[4], new Set());
    paths.get(m[4]).add(file);
  }
  const blobs = [];
  const missing = [];
  if (!paths.size) return { blobs, missing };
  // 缺失的对象输出「<ID> missing」：部分克隆（--filter=blob:none）里很常见，不能悄悄跳过
  const check = git(root, ['cat-file', '--batch-check=%(objectname) %(objecttype) %(objectsize)'], {
    input: [...paths.keys()].join('\n') + '\n',
    encoding: 'utf8'
  });
  for (const line of check.split('\n')) {
    const [id, type, size] = line.split(' ');
    if (!paths.has(id)) continue;
    if (type === 'blob') blobs.push({ id, size: Number(size), paths: [...paths.get(id)] });
    else if (type === 'missing') missing.push({ id, paths: [...paths.get(id)] });
  }
  return { blobs, missing };
}

/** 分批读出 blob 内容，逐个回调 */
function readBlobs(root, blobs, onBlob, onMissing) {
  let i = 0;
  while (i < blobs.length) {
    const batch = [];
    let total = 0;
    while (i < blobs.length && (batch.length === 0 || total + blobs[i].size <= HISTORY_CHUNK_BYTES)) {
      batch.push(blobs[i]);
      total += blobs[i].size;
      i++;
    }
    const out = git(root, ['cat-file', '--batch'], { input: batch.map((b) => b.id).join('\n') + '\n' });
    let pos = 0;
    for (const blob of batch) {
      const nl = out.indexOf(0x0a, pos);
      const header = out.toString('latin1', pos, nl).split(' ');
      if (header[1] !== 'blob') {
        if (onMissing) onMissing(blob);
        pos = nl + 1;
        continue;
      }
      const size = Number(header[2]);
      onBlob(blob, out.subarray(nl + 1, nl + 1 + size));
      pos = nl + 1 + size + 1;
    }
  }
}

const COMMIT_FIELDS = 7;

/** 列出提交：-z 让各字段与各提交之间都用 NUL 分隔，提交说明里出现任何字符都不会打乱解析 */
function listCommits(root, revs) {
  const out = git(root, ['log', '-z', '--format=%H%x00%P%x00%an%x00%ae%x00%cn%x00%ce%x00%B', ...revs], {
    encoding: 'utf8'
  });
  const fields = out.split('\0');
  const commits = [];
  for (let i = 0; i + COMMIT_FIELDS <= fields.length; i += COMMIT_FIELDS) {
    const [id, parents, authorName, authorEmail, committerName, committerEmail, message] = fields.slice(
      i,
      i + COMMIT_FIELDS
    );
    if (!/^[0-9a-f]{40,64}$/.test(id)) break;
    commits.push({
      id,
      parents: parents.split(' ').filter(Boolean),
      authorName,
      authorEmail,
      committerName,
      committerEmail,
      message
    });
  }
  return commits;
}

/** 附注标签对象（--all-refs 时扫描）：标签说明和打标签的人 */
function listTagObjects(root) {
  const refs = git(root, ['for-each-ref', '--format=%(objectname)%00%(objecttype)', 'refs/tags'], { encoding: 'utf8' });
  const queue = refs
    .split('\n')
    .filter(Boolean)
    .map((l) => l.split('\0'))
    .filter(([, type]) => type === 'tag')
    .map(([id]) => id);
  const seen = new Set();
  const tags = [];
  while (queue.length && tags.length < 100000) {
    const id = queue.shift();
    if (seen.has(id)) continue;
    seen.add(id);
    const raw = git(root, ['cat-file', 'tag', id], { encoding: 'utf8' });
    const split = raw.indexOf('\n\n');
    const head = split < 0 ? raw : raw.slice(0, split);
    const message = split < 0 ? '' : raw.slice(split + 2);
    const header = (key) => (new RegExp(`^${key} (.*)$`, 'm').exec(head) || [])[1] || '';
    const tagger = /^(.*?) <([^>]*)>/.exec(header('tagger')) || [];
    tags.push({ id, name: header('tag'), taggerName: tagger[1] || '', taggerEmail: tagger[2] || '', message });
    if (header('type') === 'tag') queue.push(header('object'));
  }
  return tags;
}

/**
 * GitHub 网页上点「Merge pull request」生成的合并提交，标题固定是
 * `Merge pull request #12 from <账号名>/<分支名>`。账号名是 GitHub 按来源仓库的所有者自动填的，
 * 和作者邮箱一样属于账号信息（决策 Q-06、Q-15）：合并之后才产生，任何 PR 都改不了它，只能改账号或改写历史。
 * 只认真正的合并提交（两个以上父提交）；GitHub 账号名最长 39 位，只含字母、数字和短横线。
 */
const GITHUB_MERGE_SUBJECT_RE = /^(Merge pull request #\d{1,10} from )([A-Za-z0-9][A-Za-z0-9-]{0,38})(\/\S{1,255})$/;
const GITHUB_LOGIN_PLACEHOLDER = '<github-login>';

/**
 * 找出合并提交标题里的 GitHub 账号名。
 * @returns {{login: string, message: string} | null} message 是把账号名换成占位符之后的完整说明
 */
function githubMergeLogin(commit) {
  if (commit.parents.length < 2) return null;
  const nl = commit.message.indexOf('\n');
  const subject = nl < 0 ? commit.message : commit.message.slice(0, nl);
  const m = GITHUB_MERGE_SUBJECT_RE.exec(subject.replace(/\r$/, ''));
  if (!m) return null;
  const rest = nl < 0 ? '' : commit.message.slice(nl);
  return { login: m[2], message: m[1] + GITHUB_LOGIN_PLACEHOLDER + m[3] + rest };
}

/** 汇总账号信息类警告：同一个值只报一次，带出现次数和一个示例 */
class WarningSet {
  constructor() {
    this.items = new Map();
  }
  add(key, make, example) {
    const seen = this.items.get(key);
    if (seen) seen.count++;
    else this.items.set(key, { ...make(), count: 1, example });
  }
  values() {
    return [...this.items.values()];
  }
}

/**
 * 提交者信息（名字、邮箱）：私有词表命中算命中；规则命中、非 noreply 邮箱只警告（Q-06）。
 * 输出里的名字和邮箱一律掩码。
 */
function checkIdentity(ctx, label, short, people, findings, warnings) {
  // field 是中文的「作者」「提交者」「打标签的人」（JSON 里原样输出），fieldEn 是对应的英文
  for (const [field, fieldEn, name, email] of people) {
    for (const value of [name, email]) {
      if (!value) continue;
      findings.push(
        ...denyListFindings(ctx, label, [value], null, { commit: short }, [`（${field}信息）`, ` (${fieldEn} info)`])
      );
    }
    if (email && email.includes('@')) {
      if (!isSafeEmail(email)) {
        const shown = maskSensitive(ctx, maskEmail(email), { rules: false });
        warnings.add(
          `email\0${field}\0${email.toLowerCase()}`,
          () =>
            warningText(
              { type: 'commit-email', field, email: shown },
              `${field}邮箱不是 noreply 地址`,
              `the ${fieldEn} email is not a noreply address`
            ),
          short
        );
      }
    } else if (email && matchingRules(email).length) {
      warnings.add(
        `id\0${field}\0${email}`,
        () => identityWarning(ctx, [field, fieldEn], ['邮箱', 'email'], email),
        short
      );
    }
    if (name && matchingRules(name).length) {
      warnings.add(
        `id\0${field}\0name\0${name}`,
        () => identityWarning(ctx, [field, fieldEn], ['名字', 'name'], name),
        short
      );
    }
  }
}

/** field、part 都是 [中文, 英文] */
function identityWarning(ctx, [field, fieldEn], [part, partEn], value) {
  const rules = matchingRules(value);
  return warningText(
    { type: 'commit-identity', field, value: maskSensitive(ctx, value) },
    `${field}${part}会命中「${rules.map((r) => r.desc).join('、')}」规则`,
    `the ${fieldEn} ${partEn} hits ${rulesEn(rules)}`
  );
}

/**
 * 警告的说明：what 是中英双语（JSON 里输出），whatZh / whatEn 只用来拼 desc，输出前去掉。
 * desc 要把次数拼进去，中文、英文的次数位置不一样，所以两种写法分开存。
 */
function warningText(warning, whatZh, whatEn) {
  return { ...warning, what: bi(whatZh, whatEn), whatZh, whatEn };
}

/**
 * 扫描 git 历史。工作区里同一路径、同一内容的文件已经扫过，这里跳过，避免重复报告。
 * @param {object} opts
 * @param {Set<string>} [opts.skipKeys] 工作区已经扫过的「blob ID + NUL + 路径」
 * @param {Set<string>} [opts.skipPaths] 工作区已经扫过的路径（路径本身不再重复扫描）
 * @returns {{findings: object[], warnings: object[], commits: number, blobs: number, skipped: string[]}}
 */
function scanHistory({
  root,
  allRefs = false,
  allowShallow = false,
  context,
  skipKeys = new Set(),
  skipPaths = new Set()
}) {
  const revs = allRefs ? ['--all'] : ['HEAD'];
  if (!hasCommits(root, revs)) return { findings: [], warnings: [], commits: 0, blobs: 0, skipped: [] };
  const shallow = git(root, ['rev-parse', '--is-shallow-repository'], { encoding: 'utf8' }).trim() === 'true';
  if (shallow && !allowShallow) {
    throw new UsageError(
      '当前是浅克隆，历史不完整。CI 里请给 actions/checkout 加 fetch-depth: 0，或加 --allow-shallow / ' +
        'this is a shallow clone, so the history is incomplete. In CI, give actions/checkout fetch-depth: 0, ' +
        'or pass --allow-shallow'
    );
  }
  const ctx = context;
  const findings = [];
  const skipped = [];
  const warnings = new WarningSet();

  // 文件内容：同一个 blob 在不同路径下，规则适用范围、跳过清单、放过清单可能不同，按路径分组各扫一次
  const profile = (file) =>
    [
      isConfigFile(file),
      BINARY_EXT.has(path.extname(file).toLowerCase()),
      ctx.allowConfig.skipPatterns.some((re) => re.test(file)),
      ctx.allowConfig.allow.map((a) => a.fileRe.test(file)).join(',')
    ].join('|');
  const { blobs, missing } = listHistoryBlobs(root, revs);
  if (missing.length && !allowShallow) {
    throw new UsageError(
      `历史里有 ${missing.length} 个文件版本在本地缺失（部分克隆或对象损坏），无法完整扫描。` +
        '请用完整克隆（不要加 --filter），或运行 git fetch --refetch；确实只想扫描已有部分时加 --allow-shallow / ' +
        `the history has ${count(missing.length, 'file version')} missing locally (partial clone or damaged objects), ` +
        'so it cannot be fully scanned. Use a full clone (without --filter) or run git fetch --refetch; ' +
        'to scan only what is there, pass --allow-shallow'
    );
  }
  for (const m of missing) {
    skipped.push(
      `${maskSensitive(ctx, m.paths[0])} @${m.id.slice(0, 12)}` +
        '（本地缺少这个文件版本，没有检查 / this file version is missing locally, not checked）'
    );
  }
  const pending = blobs
    .map((b) => ({ ...b, paths: b.paths.filter((p) => !skipKeys.has(b.id + '\0' + p)) }))
    .filter((b) => b.paths.length);
  const blobFindings = [];
  readBlobs(
    root,
    pending,
    (blob, buf) => {
      const done = new Set();
      for (const file of blob.paths) {
        const key = profile(file);
        if (done.has(key)) continue;
        done.add(key);
        const res = scanContent(ctx, file, buf, { blob: blob.id.slice(0, 12) });
        blobFindings.push(...res.findings);
        skipped.push(...res.skipped.map((s) => `${s} @${blob.id.slice(0, 12)}`));
      }
    },
    (blob) =>
      skipped.push(
        `${maskSensitive(ctx, blob.paths[0])} @${blob.id.slice(0, 12)}` +
          '（读不到这个文件版本，没有检查 / this file version could not be read, not checked）'
      )
  );
  // 文件路径本身
  const pathsSeen = new Set(skipPaths);
  for (const blob of blobs) {
    for (const file of blob.paths) {
      if (pathsSeen.has(file)) continue;
      pathsSeen.add(file);
      blobFindings.push(
        ...scanPathName(ctx, file, { blob: blob.id.slice(0, 12) }).map((f) => ({ ...f, pathOf: file }))
      );
    }
  }
  // 每个 blob、每个路径只查一次「最早出现在哪个提交」：命中再多也不会反复跑 git log
  const firstCommit = new Map();
  const fullId = new Map(blobs.map((b) => [b.id.slice(0, 12), b.id]));
  for (const f of blobFindings) {
    const key = f.pathOf === undefined ? 'blob\0' + f.blob : 'path\0' + f.pathOf;
    if (!firstCommit.has(key)) {
      firstCommit.set(
        key,
        f.pathOf === undefined
          ? firstCommitWithBlob(root, revs, fullId.get(f.blob))
          : firstCommitWithPath(root, revs, f.pathOf)
      );
    }
    f.commit = firstCommit.get(key);
    delete f.pathOf;
  }
  findings.push(...blobFindings);

  // 提交说明与提交者信息
  const commits = listCommits(root, revs);
  for (const c of commits) {
    const short = c.id.slice(0, 12);
    // where 决定规则的适用范围、放过清单怎么匹配，保持原来的写法；label 是输出用的中英双语写法
    const where = `提交说明 ${short}`;
    const label = `提交说明 / commit message ${short}`;
    const display = maskSensitive(ctx, label);
    const merge = githubMergeLogin(c);
    if (!merge) {
      findings.push(
        ...scanContent(ctx, where, Buffer.from(c.message, 'utf8'), { commit: short }, { display }).findings
      );
    } else {
      // 私有词表照常查原文：账号名在词表里时，公开前必须知道历史里有它，由所有者决定怎么处理（D-04）
      findings.push(...denyListFindings(ctx, label, [c.message], c.message.split(/\r\n|\r|\n/), { commit: short }));
      // 规则查换掉账号名之后的说明：标题里的分支名、PR 标题和正文照常查
      const res = scanContent(
        ctx,
        where,
        Buffer.from(merge.message, 'utf8'),
        { commit: short },
        { denyList: false, display }
      );
      findings.push(...res.findings);
      const rules = matchingRules(merge.login);
      if (rules.length) {
        warnings.add(
          `login\0${merge.login}`,
          () => ({
            ...warningText(
              { type: 'merge-login', login: mask(merge.login) },
              `GitHub 合并提交的标题里，账号名会命中「${rules.map((r) => r.desc).join('、')}」规则`,
              `the account name hits ${rulesEn(rules)}`
            ),
            hint:
              '这是 GitHub 按账号名自动生成的，PR 里改不了；处理办法见 / ' +
              'GitHub generates the title from the account name, so no PR can change it; how to fix: ' +
              'docs/repo-settings.md (docs/repo-settings.en.md)'
          }),
          short
        );
      }
    }
    checkIdentity(
      ctx,
      `提交者信息 / author and committer ${short}`,
      short,
      [
        ['作者', 'author', c.authorName, c.authorEmail],
        ['提交者', 'committer', c.committerName, c.committerEmail]
      ],
      findings,
      warnings
    );
  }

  // 附注标签与引用名（只在扫描全部分支时）
  if (allRefs) {
    for (const t of listTagObjects(root)) {
      const short = t.id.slice(0, 12);
      const display = maskSensitive(ctx, `标签说明 / tag message ${short}`);
      findings.push(
        ...scanContent(ctx, `标签说明 ${short}`, Buffer.from(t.message, 'utf8'), { commit: short }, { display })
          .findings
      );
      checkIdentity(
        ctx,
        `标签信息 / tagger ${short}`,
        short,
        [['打标签的人', 'tagger', t.taggerName, t.taggerEmail]],
        findings,
        warnings
      );
    }
    const refs = git(root, ['for-each-ref', '--format=%(refname)'], { encoding: 'utf8' }).split('\n').filter(Boolean);
    for (const ref of refs) {
      const label = `引用名 / ref name ${maskSensitive(ctx, ref)}`;
      findings.push(
        ...denyListFindings(ctx, label, [ref], null, {}, IN_REF),
        ...scanLines(ctx, ref, label, [ref], {}, { inlineAllow: false, lineNumbers: false, descSuffix: IN_REF })
      );
    }
  }

  const list = warnings.values().map(({ whatZh, whatEn, ...w }) => {
    const shown = w.email || w.value || w.login;
    const merge = w.type === 'merge-login';
    return {
      ...w,
      desc: bi(
        merge ? `${w.count} 个 ${whatZh}` : `${w.count} 个提交的${whatZh}`,
        `${whatEn} in ${count(w.count, merge ? 'GitHub merge commit title' : 'commit')}`
      ),
      detail: `${shown}（例如 / e.g. ${w.example}）${w.hint ? '。' + w.hint : ''}`
    };
  });
  if (shallow) {
    list.push({
      type: 'shallow',
      desc: '浅克隆：只扫描了已下载的部分历史 / shallow clone: only the downloaded part of the history was scanned'
    });
  }
  return { findings, warnings: list, commits: commits.length, blobs: blobs.length, skipped };
}

/** 最早出现某个路径的提交（短 ID），找不到时返回空串 */
function firstCommitWithPath(root, revs, file) {
  try {
    const out = git(root, ['log', '--format=%h', ...revs, '--', ':(literal)' + file], { encoding: 'utf8' });
    const list = out.split('\n').filter(Boolean);
    return list[list.length - 1] || '';
  } catch (e) {
    return '';
  }
}

/** 最早引入某个 blob 的提交（短 ID），找不到时返回空串 */
function firstCommitWithBlob(root, revs, blobId) {
  try {
    const out = git(root, ['log', '--format=%h', '--find-object=' + blobId, ...revs], { encoding: 'utf8' });
    const list = out.split('\n').filter(Boolean);
    return list[list.length - 1] || '';
  } catch (e) {
    return '';
  }
}

// ---------------------------------------------------------------------------
// 命令行
// ---------------------------------------------------------------------------

const HELP = `用法：node scripts/sanitize-scan.js [选项] [路径...]

  --history          另外扫描 git 历史（每个提交里的每个文件版本、提交说明、提交者信息）
  --all-refs         与 --history 一起用：扫描所有分支和标签
  --allow-shallow    允许在浅克隆或部分克隆里做历史扫描（只扫已下载的部分）
  --deny-file <文件>  私有精确词表（也可用环境变量 SANITIZE_DENY_FILE）
  --json             输出 JSON
  --no-git           不用 git 列文件，直接遍历目录
  --list-rules       列出全部规则
  -h, --help         显示帮助

退出码：0 没有命中，1 有命中，2 用法或配置错误、或扫描没能完成。

Usage: node scripts/sanitize-scan.js [options] [paths...]

  --history          also scan git history (every file version in every commit, commit messages, author and committer info)
  --all-refs         with --history: scan all branches and tags
  --allow-shallow    allow history scans in shallow or partial clones (only the downloaded part is scanned)
  --deny-file <file> private word list, matched exactly (or use the SANITIZE_DENY_FILE environment variable)
  --json             print JSON
  --no-git           walk directories instead of listing files with git
  --list-rules       list all rules
  -h, --help         show this help

Exit codes: 0 no hits, 1 hits found, 2 usage or configuration error, or the scan did not finish.`;

function parseArgs(argv, env = process.env) {
  const args = {
    targets: [],
    denyFile: env.SANITIZE_DENY_FILE || '',
    json: false,
    git: true,
    listRules: false,
    history: false,
    allRefs: false,
    allowShallow: false,
    help: false
  };
  const flags = {
    '--json': 'json',
    '--list-rules': 'listRules',
    '--history': 'history',
    '--all-refs': 'allRefs',
    '--allow-shallow': 'allowShallow',
    '--help': 'help',
    '-h': 'help'
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--deny-file' || a.startsWith('--deny-file=')) {
      const value = a === '--deny-file' ? argv[++i] : a.slice('--deny-file='.length);
      if (!value || value.startsWith('-')) {
        throw new UsageError('--deny-file 后面要跟词表文件路径 / --deny-file needs the path of a word list file');
      }
      args.denyFile = value;
    } else if (a === '--no-git') args.git = false;
    else if (Object.prototype.hasOwnProperty.call(flags, a)) args[flags[a]] = true;
    else if (a === '--') {
      args.targets.push(...argv.slice(i + 1));
      break;
    } else if (a.startsWith('-')) {
      throw new UsageError(`不认识的参数：${a}（--help 查看用法） / unknown argument: ${a} (see --help)`);
    } else args.targets.push(a);
  }
  if (args.allRefs && !args.history) {
    throw new UsageError('--all-refs 需要和 --history 一起用 / --all-refs only works with --history');
  }
  if (args.allowShallow && !args.history) {
    throw new UsageError('--allow-shallow 需要和 --history 一起用 / --allow-shallow only works with --history');
  }
  if (args.history && !args.git) {
    throw new UsageError(
      '--history 需要 git，不能与 --no-git 同时使用 / --history needs git and cannot be used with --no-git'
    );
  }
  return args;
}

function printText(out, result, args) {
  for (const f of result.findings) {
    const where = f.blob ? `${f.file}:${f.line} @${f.commit || f.blob}` : `${f.file}:${f.line}`;
    out(`${where}  [${f.rule}] ${f.desc}  ${f.snippet}`);
  }
  const h = result.history;
  const zh =
    `${result.scanned} 个文件，命中 ${result.findings.length} 处，已登记放过 ${result.allowed} 处，` +
    `跳过或未完整检查 ${result.skipped.length} 项${args.denyFile ? '，已启用私有词表' : '，未启用私有词表'}` +
    (h ? `；历史：${h.commits} 个提交、${h.blobs} 个文件版本。` : '。');
  const en =
    `${count(result.scanned, 'file')}, ${count(result.findings.length, 'hit')}, ${result.allowed} allowed, ` +
    `${result.skipped.length} skipped or not fully checked, ` +
    `private word list ${args.denyFile ? 'enabled' : 'not enabled'}` +
    (h ? `; history: ${count(h.commits, 'commit')}, ${count(h.blobs, 'file version')}.` : '.');
  out(`\n脱敏扫描 / sanitize scan: ${zh} / ${en}`);
  result.skipped.forEach((s) => out('  - ' + s));
  for (const w of result.warnings) {
    out(`警告 / warning: ${w.desc}${w.detail ? `: ${w.detail}` : ''}`);
  }
  for (const u of result.unusedAllow) {
    out(
      '提示 / note: .sanitize-allow.json 的登记项没有再用到，可以删除 / ' +
        `this .sanitize-allow.json entry is no longer used and can be removed: file=${u.file} rule=${u.rule || '*'}`
    );
  }
}

/**
 * 命令行入口，返回退出码。输出通过 io 注入，便于测试。
 * @param {string[]} argv
 * @param {{cwd?: string, env?: object, out?: (s: string) => void, err?: (s: string) => void}} [io]
 */
function main(argv = process.argv.slice(2), io = {}) {
  const out = io.out || ((s) => console.log(s));
  const err = io.err || ((s) => console.error(s));
  const cwd = io.cwd || process.cwd();
  const env = io.env || process.env;
  try {
    const args = parseArgs(argv, env);
    if (args.help) {
      out(HELP);
      return 0;
    }
    if (args.listRules) {
      RULES.forEach((r) => out(r.id.padEnd(24) + bi(r.desc, RULE_DESC_EN[r.id])));
      out(
        'deny-list'.padEnd(24) + bi('私有精确词表（--deny-file）', 'private word list, matched exactly (--deny-file)')
      );
      return 0;
    }
    const gitRoot = args.git ? findGitRoot(cwd) : null;
    if (args.history && !gitRoot) {
      throw new UsageError('--history 只能在 git 仓库里使用 / --history only works inside a git repository');
    }
    const root = gitRoot || cwd;
    const targets = args.targets.map((t) => {
      const abs = path.resolve(cwd, t);
      if (!lstatOrNull(abs)) throw new UsageError(`路径不存在 / path not found: ${t}`);
      const rel = path.relative(root, abs);
      if (rel.startsWith('..') || path.isAbsolute(rel)) {
        throw new UsageError(`路径不在仓库里 / path is outside the repository: ${t}`);
      }
      return rel.split(path.sep).join('/') || '.';
    });
    const denyList = loadDenyList(args.denyFile ? path.resolve(cwd, args.denyFile) : '');
    const ctx = createContext({ denyList, allowConfig: loadAllowConfig(root) });
    const { entries, notes } = listEntries(root, targets, Boolean(gitRoot));
    const objectFormat = args.history ? objectFormatOf(root) : undefined;
    const work = scan({ root, files: entries, context: ctx, objectFormat });
    const result = {
      findings: work.findings,
      allowed: 0,
      skipped: [...notes.map((n) => maskSensitive(ctx, n)), ...work.skipped],
      scanned: work.scanned,
      warnings: [],
      unusedAllow: [],
      history: null
    };
    if (args.history) {
      const h = scanHistory({
        root,
        allRefs: args.allRefs,
        allowShallow: args.allowShallow,
        context: ctx,
        skipKeys: work.scannedKeys,
        skipPaths: work.scannedPaths
      });
      result.findings.push(...h.findings);
      result.skipped.push(...h.skipped);
      result.warnings.push(...h.warnings);
      result.history = { commits: h.commits, blobs: h.blobs };
    }
    result.allowed = ctx.allowed;
    // 只扫了部分路径时，没用到的登记项可能属于别的文件，不提示
    if (!targets.length) result.unusedAllow = unusedAllowEntries(ctx);
    if (args.json) out(JSON.stringify(result, null, 2));
    else printText(out, result, args);
    return result.findings.length ? 1 : 0;
  } catch (e) {
    if (e instanceof UsageError) {
      err('脱敏扫描 / sanitize scan: ' + e.message);
      return 2;
    }
    // 其他错误（git 失败、读文件出错、程序缺陷）：扫描没有完成，结果不可信。
    // 只打印一行说明；需要调用栈时设置 SANITIZE_DEBUG=1
    const first = String((e && e.message) || e).split('\n')[0];
    err(
      '脱敏扫描 / sanitize scan: 扫描没有完成，结果不可信 / ' +
        `the scan did not finish, so the result cannot be trusted: ${first}`
    );
    if (env.SANITIZE_DEBUG) err(String(e && e.stack));
    return 2;
  }
}

if (require.main === module) process.exitCode = main();

module.exports = {
  scan,
  scanHistory,
  scanContent,
  scanPathName,
  createContext,
  githubMergeLogin,
  matchingRules,
  main,
  parseArgs,
  RULES,
  UsageError,
  GitError,
  ARCHIVE_LIMITS,
  mask,
  maskEmail,
  maskSensitive,
  isPlaceholder,
  isReference,
  looksLikeEnvId,
  looksLikeSecretValue,
  isSecretKeyName,
  isFakeNumber,
  validIdCard,
  isSafeEmail,
  isConfigFile,
  isUrlUserinfo,
  isSshRemote,
  insideHexToken,
  globToRegExp,
  compileAllowConfig,
  loadAllowConfig,
  listFiles,
  listEntries,
  loadDenyList,
  decodeText,
  decodeContent,
  isBinary,
  gitBlobId,
  readZip,
  textRuns
};
