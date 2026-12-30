#!/usr/bin/env node
'use strict';
/**
 * 脱敏扫描：在提交和发布前查找不该进仓库的内容。
 *
 * 查的东西：小程序原始 ID / AppID、形似真实云开发环境 ID 的字符串、各类密钥与令牌、
 * 私钥块、URL 里的账号密码、群机器人 webhook、手机号、身份证号、个人邮箱、本机用户目录路径，
 * 以及「私有精确词表」里的词。
 *
 * 用法：
 *   node scripts/sanitize-scan.js                 扫描工作区（git 已跟踪 + 未忽略的新文件）
 *   node scripts/sanitize-scan.js some/dir file   只扫描指定路径
 *   --history            另外扫描 git 历史：当前分支能到达的每个提交里出现过的每个文件版本、提交说明，
 *                        并检查作者 / 提交者邮箱。账号信息只警告、不算命中：作者 / 提交者邮箱，
 *                        以及 GitHub 合并提交标题「Merge pull request #N from 账号名/分支」里的账号名
 *                        （标题里的分支名和说明正文照常扫描，私有词表照常查原文）
 *   --all-refs           与 --history 一起用：扫描所有分支和标签，而不只是当前分支
 *   --allow-shallow      允许在浅克隆里做历史扫描（默认报错，因为浅克隆看不到完整历史）
 *   --deny-file <文件>   私有精确词表，一行一个词（真实环境 ID、姓名等），文件本身不要放进仓库
 *   --json               输出 JSON
 *   --no-git             不用 git 列文件，直接遍历目录（不在 git 仓库里时自动使用）
 *   --list-rules         列出全部规则
 *   -h, --help           显示帮助
 *
 * 环境变量 SANITIZE_DENY_FILE 与 --deny-file 等价。
 * 退出码：0 = 没有命中；1 = 有命中；2 = 用法或配置错误（参数写错、词表不存在、放过清单格式不对等）。
 * 参数写错一律报错退出，不会「什么都没扫就显示通过」。
 *
 * 误报处理：
 *   1. 同一行写注释 `sanitize-allow: 原因`（原因至少 4 个字符），该行的规则命中会被放过（私有词表命中不放过）；
 *   2. 在仓库根目录 .sanitize-allow.json 里登记文件 + 规则 + 片段 + 原因，格式在读取时校验，
 *      没再用到的登记项会提示清理。
 * 输出里所有命中内容都做了掩码，日志里不会出现完整的敏感值；私有词表的命中只报序号，不露出词的任何部分。
 */

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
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
  '.mov'
]);
const MAX_TEXT_BYTES = 5 * 1024 * 1024;
// 历史扫描时每批从 git 读出的内容上限，避免一次把整个仓库读进内存
const HISTORY_CHUNK_BYTES = 64 * 1024 * 1024;

/** 用法或配置错误：退出码 2，只打印说明，不打印调用栈 */
class UsageError extends Error {
  constructor(message) {
    super(message);
    this.name = 'UsageError';
  }
}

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
  const domain = lower.split('@')[1];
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

// 密码 / 令牌的「真实形态」：常见可打印字符、无空格、字母数字都有、不是占位符或变量引用
function looksLikeSecretValue(value) {
  return (
    /^[A-Za-z0-9+/=_.~!@#$%^&*-]{8,}$/.test(value) &&
    hasLetter(value) &&
    hasDigit(value) &&
    !isPlaceholder(value) &&
    !isReference(value)
  );
}

// 名字里带这些词的字段视为密钥类字段（不分大小写）
const SECRET_KEY_RE = /secret|password|passwd|pwd|token|api[_-]?key|access[_-]?key|private[_-]?key/i;

// 只有这些配置文件才检查「不带引号的赋值」，在代码里 `token = getToken()` 之类的写法太常见
const CONFIG_EXT = new Set(['.env', '.yml', '.yaml', '.ini', '.toml', '.properties', '.conf', '.cfg']);
function isConfigFile(file) {
  const base = path.posix.basename(file).toLowerCase();
  return base === '.env' || base.startsWith('.env.') || CONFIG_EXT.has(path.posix.extname(base));
}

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
  { id: 'aws-access-key', desc: 'AWS Access Key', re: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g },
  {
    id: 'github-token',
    desc: 'GitHub 令牌',
    re: /\b(?:gh[pousr]_[A-Za-z0-9]{30,255}|github_pat_[A-Za-z0-9_]{40,255})\b/g
  },
  { id: 'slack-token', desc: 'Slack 令牌', re: /\bxox[abprs]-[A-Za-z0-9-]{10,255}/g },
  { id: 'google-api-key', desc: 'Google API Key', re: /\bAIza[0-9A-Za-z_-]{35}\b/g },
  { id: 'private-key', desc: '私钥块', re: new RegExp('-----BEGIN ' + '(?:[A-Z]{1,16} )?PRIVATE KEY-----', 'g') },
  {
    id: 'jwt',
    desc: 'JWT 令牌',
    re: /\beyJ[A-Za-z0-9_-]{10,4096}\.eyJ[A-Za-z0-9_-]{10,8192}\.[A-Za-z0-9_-]{10,4096}/g
  },
  {
    id: 'secret-assign',
    desc: '密码 / 密钥 / 令牌赋值了真实形态的值',
    re: /\b([A-Za-z_][A-Za-z0-9_-]{0,127})["']?[ \t]{0,32}[:=][ \t]{0,32}['"`]([^'"`\n]{8,1024})['"`]/g,
    check: (m) => SECRET_KEY_RE.test(m[1]) && looksLikeSecretValue(m[2])
  },
  {
    id: 'secret-assign-unquoted',
    desc: '配置文件里不带引号的密码 / 密钥 / 令牌',
    // 行首允许 # 注释：注释掉的真实密钥一样是泄露
    re: /^[ \t]{0,40}(?:[#;][ \t]{0,8})?(?:export[ \t]{1,8})?["']?([A-Za-z0-9_.-]{1,128})["']?[ \t]{0,32}[:=][ \t]{0,32}([^\s'"#][^\s#]{0,1023})/g,
    appliesTo: isConfigFile,
    check: (m) => SECRET_KEY_RE.test(m[1]) && looksLikeSecretValue(m[2])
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
  { id: 'windows-user-path', desc: '本机用户目录路径', re: /\b[A-Za-z]:\\(?:Users|用户)\\[^\\\s'"]{1,64}/g }
];
const RULE_IDS = new Set(RULES.map((r) => r.id));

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
  const fail = (msg) => {
    throw new UsageError(`${source}：${msg}`);
  };
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) fail('顶层必须是对象');
  for (const key of Object.keys(raw)) if (!ALLOW_TOP_KEYS.has(key)) fail(`不认识的字段「${key}」`);
  const skip = raw.skipPatternRules === undefined ? [] : raw.skipPatternRules;
  if (!Array.isArray(skip) || skip.some((g) => typeof g !== 'string' || !g.trim())) {
    fail('skipPatternRules 必须是非空字符串数组');
  }
  const allow = raw.allow === undefined ? [] : raw.allow;
  if (!Array.isArray(allow)) fail('allow 必须是数组');
  const entries = allow.map((a, i) => {
    const where = `allow[${i}]`;
    if (!a || typeof a !== 'object' || Array.isArray(a)) fail(`${where} 必须是对象`);
    for (const key of Object.keys(a)) if (!ALLOW_ENTRY_KEYS.has(key)) fail(`${where} 不认识的字段「${key}」`);
    if (typeof a.file !== 'string' || !a.file.trim()) fail(`${where}.file 必填（文件路径或 glob）`);
    if (typeof a.reason !== 'string' || !a.reason.trim()) fail(`${where}.reason 必填，写明为什么是误报`);
    if (a.rule !== undefined) {
      if (a.rule === 'deny-list') fail(`${where}.rule 不能放过私有词表命中`);
      if (!RULE_IDS.has(a.rule))
        fail(`${where}.rule「${a.rule}」不是已知规则（node scripts/sanitize-scan.js --list-rules）`);
    }
    if (a.text !== undefined && (typeof a.text !== 'string' || !a.text)) fail(`${where}.text 必须是非空字符串`);
    if (a.rule === undefined && a.text === undefined) {
      fail(`${where} 至少要写 rule 或 text 之一；整份文件不查规则请放进 skipPatternRules`);
    }
    return { ...a, fileRe: globToRegExp(a.file) };
  });
  return { skipPatterns: skip.map((g) => globToRegExp(g)), allow: entries };
}

function loadAllowConfig(root) {
  const file = path.join(root, '.sanitize-allow.json');
  if (!fs.existsSync(file)) return { skipPatterns: [], allow: [] };
  let raw;
  try {
    raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    throw new UsageError(`.sanitize-allow.json 不是合法的 JSON：${e.message}`);
  }
  return compileAllowConfig(raw);
}

function loadDenyList(file) {
  if (!file) return [];
  if (!fs.existsSync(file)) throw new UsageError('私有词表不存在：' + file);
  return fs
    .readFileSync(file, 'utf8')
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter((s) => s && !s.startsWith('#'));
}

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

function listFiles(root, targets, useGit) {
  if (useGit) {
    try {
      const out = execFileSync(
        'git',
        ['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', ...targets],
        {
          cwd: root,
          encoding: 'utf8',
          maxBuffer: 64 * 1024 * 1024,
          stdio: ['ignore', 'pipe', 'ignore']
        }
      );
      return [...new Set(out.split('\0').filter(Boolean))].filter((f) => fs.existsSync(path.join(root, f)));
    } catch (e) {
      // 不是 git 仓库：回退到目录遍历
    }
  }
  const files = [];
  const walk = (rel) => {
    const abs = path.join(root, rel);
    const st = fs.statSync(abs);
    if (st.isDirectory()) {
      const base = path.basename(abs);
      if (base === 'node_modules' || base === '.git') return;
      for (const name of fs.readdirSync(abs)) walk(rel ? path.join(rel, name) : name);
    } else if (st.isFile()) files.push(rel.split(path.sep).join('/'));
  };
  for (const t of targets.length ? targets : ['']) walk(t === '.' ? '' : t);
  return files;
}

/**
 * 把文件内容解码成文本。带 BOM 的 UTF-16（Excel、记事本另存的 CSV / TXT 常见）按 UTF-16 解码，
 * 否则含 NUL 字节就当二进制。返回 { text, binary }。
 */
function decodeText(file, buf) {
  if (buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe) {
    return { text: buf.subarray(2).toString('utf16le'), binary: false };
  }
  if (buf.length >= 2 && buf[0] === 0xfe && buf[1] === 0xff) {
    // 复制出偶数长度的一段再交换字节序，末尾多出的半个字符丢掉
    const body = Buffer.from(buf.subarray(2, buf.length - (buf.length % 2)));
    return { text: body.swap16().toString('utf16le'), binary: false };
  }
  if (BINARY_EXT.has(path.extname(file).toLowerCase()) || buf.subarray(0, Math.min(buf.length, 8000)).includes(0)) {
    return { text: buf.toString('latin1'), binary: true };
  }
  const start = buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf ? 3 : 0;
  return { text: buf.subarray(start).toString('utf8'), binary: false };
}

function isBinary(file, buf) {
  return decodeText(file, buf).binary;
}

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
 * 私有精确词表：二进制文件和第三方压缩文件也查；命中只报序号，不露出词本身的任何字符。
 * @param {string[]} hay 要查的文本（二进制文件会同时给 latin1 与 utf8 两种解码）
 * @param {string[] | null} lines 文本行，用来报行号；二进制文件传 null，行号记 0
 */
function denyListFindings(ctx, file, hay, lines, extra = {}) {
  const findings = [];
  const lowered = hay.map((h) => h.toLowerCase());
  ctx.denyLower.forEach((word, idx) => {
    if (!lowered.some((h) => h.includes(word))) return;
    const line = lines ? lines.findIndex((l) => l.toLowerCase().includes(word)) + 1 : 0;
    findings.push({
      file,
      line,
      rule: 'deny-list',
      desc: '命中私有词表第 ' + (idx + 1) + ' 项',
      snippet: '***',
      ...extra
    });
  });
  return findings;
}

/**
 * 扫描一份内容（工作区文件、历史里的某个版本、提交说明都走这里）。
 * @param {object} [options]
 * @param {boolean} [options.denyList=true] 是否查私有词表（调用方已经单独查过原文时传 false）
 * @returns {{findings: object[], skippedReason: string}} skippedReason 非空表示只查了私有词表
 */
function scanContent(ctx, file, buf, extra = {}, options = {}) {
  const findings = [];
  const { text, binary } = decodeText(file, buf);
  const lines = text.split(/\r?\n/);

  if (ctx.denyLower.length && options.denyList !== false) {
    const hay = binary ? [text, buf.toString('utf8')] : [text];
    findings.push(...denyListFindings(ctx, file, hay, binary ? null : lines, extra));
  }

  if (binary) return { findings, skippedReason: '' };
  if (buf.length > MAX_TEXT_BYTES) return { findings, skippedReason: '超过 5MB，仅查私有词表' };
  if (ctx.allowConfig.skipPatterns.some((re) => re.test(file))) {
    return { findings, skippedReason: '.sanitize-allow.json 登记的第三方文件，仅查私有词表' };
  }

  const rules = RULES.filter((r) => !r.appliesTo || r.appliesTo(file));
  lines.forEach((line, i) => {
    const inlineAllow = /sanitize-allow:\s*\S.{3,}/.test(line);
    for (const rule of rules) {
      rule.re.lastIndex = 0;
      let m;
      while ((m = rule.re.exec(line))) {
        if (rule.check && !rule.check(m)) continue;
        const hit = m[0];
        let listed = false;
        ctx.allowConfig.allow.forEach((a, idx) => {
          if (a.fileRe.test(file) && (!a.rule || a.rule === rule.id) && (!a.text || hit.includes(a.text))) {
            ctx.allowUsed[idx]++;
            listed = true;
          }
        });
        if (inlineAllow || listed) {
          ctx.allowed++;
          continue;
        }
        findings.push({ file, line: i + 1, rule: rule.id, desc: rule.desc, snippet: mask(hit), ...extra });
      }
    }
  });
  return { findings, skippedReason: '' };
}

function unusedAllowEntries(ctx) {
  return ctx.allowConfig.allow
    .filter((_, idx) => ctx.allowUsed[idx] === 0)
    .map(({ file, rule, text, reason }) => ({ file, rule, text: text === undefined ? undefined : mask(text), reason }));
}

/**
 * 扫描一组工作区文件。
 * @param {object} opts
 * @param {string} opts.root 仓库根目录
 * @param {string[]} opts.files 相对 root 的文件路径
 * @param {string[]} [opts.denyList] 私有精确词表
 * @param {{skipPatterns: RegExp[], allow: object[]}} [opts.allowConfig]
 * @param {object} [opts.context] 与历史扫描共用的上下文（内部使用）
 * @returns {{findings: object[], allowed: number, skipped: string[], scanned: number, unusedAllow: object[], blobIds: Set<string>}}
 */
function scan({ root, files, denyList = [], allowConfig = { skipPatterns: [], allow: [] }, context, objectFormat }) {
  const ctx = context || createContext({ denyList, allowConfig });
  const findings = [];
  const skipped = [];
  const blobIds = new Set();
  for (const file of files) {
    let buf;
    try {
      buf = fs.readFileSync(path.join(root, file));
    } catch (e) {
      skipped.push(file + '（读取失败）');
      continue;
    }
    if (objectFormat) blobIds.add(gitBlobId(buf, objectFormat));
    const res = scanContent(ctx, file, buf);
    findings.push(...res.findings);
    if (res.skippedReason) skipped.push(`${file}（${res.skippedReason}）`);
  }
  return {
    findings,
    allowed: ctx.allowed,
    skipped,
    scanned: files.length,
    unusedAllow: context ? [] : unusedAllowEntries(ctx),
    blobIds
  };
}

// ---------------------------------------------------------------------------
// git 历史扫描
// ---------------------------------------------------------------------------

function git(root, args, opts = {}) {
  return execFileSync('git', args, {
    cwd: root,
    maxBuffer: 1024 * 1024 * 1024,
    stdio: ['pipe', 'pipe', 'pipe'],
    ...opts
  });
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

function hasCommits(root) {
  try {
    git(root, ['rev-parse', '--verify', '--quiet', 'HEAD'], { encoding: 'utf8' });
    return true;
  } catch (e) {
    return false;
  }
}

/** 列出 revs 能到达的全部 blob（去重），附带首次见到的路径与大小 */
function listHistoryBlobs(root, revs) {
  const objects = git(root, ['rev-list', '--objects', ...revs], { encoding: 'utf8' });
  const pathOf = new Map();
  for (const line of objects.split('\n')) {
    if (!line) continue;
    const sp = line.indexOf(' ');
    const id = sp < 0 ? line : line.slice(0, sp);
    if (!pathOf.has(id)) pathOf.set(id, sp < 0 ? '' : line.slice(sp + 1));
  }
  if (!pathOf.size) return [];
  const check = git(root, ['cat-file', '--batch-check=%(objecttype) %(objectname) %(objectsize)'], {
    input: [...pathOf.keys()].join('\n') + '\n',
    encoding: 'utf8'
  });
  const blobs = [];
  for (const line of check.split('\n')) {
    const [type, id, size] = line.split(' ');
    if (type === 'blob') blobs.push({ id, size: Number(size), path: pathOf.get(id) || '' });
  }
  return blobs;
}

/** 分批读出 blob 内容，逐个回调 */
function readBlobs(root, blobs, onBlob) {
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
        pos = nl + 1;
        continue;
      }
      const size = Number(header[2]);
      onBlob(blob, out.subarray(nl + 1, nl + 1 + size));
      pos = nl + 1 + size + 1;
    }
  }
}

function listCommits(root, revs) {
  const out = git(root, ['log', '--format=%H%x00%P%x00%ae%x00%ce%x00%B%x1e', ...revs], { encoding: 'utf8' });
  return out
    .split('\x1e')
    .map((rec) => rec.replace(/^\n+/, ''))
    .filter(Boolean)
    .map((rec) => {
      const [id, parents, authorEmail, committerEmail, ...rest] = rec.split('\0');
      return { id, parents: parents.split(' ').filter(Boolean), authorEmail, committerEmail, message: rest.join('\0') };
    });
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

/** 一段文本会命中哪些规则（只看规则，不看放过清单；只对特定文件生效的规则不算） */
function matchingRules(text) {
  return RULES.filter((rule) => {
    if (rule.appliesTo) return false;
    rule.re.lastIndex = 0;
    let m;
    while ((m = rule.re.exec(text))) if (!rule.check || rule.check(m)) return true;
    return false;
  });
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

/**
 * 扫描 git 历史。工作区里内容完全相同的文件版本已经扫过，这里跳过，避免重复报告。
 * @returns {{findings: object[], warnings: object[], commits: number, blobs: number, skipped: string[]}}
 */
function scanHistory({ root, allRefs = false, allowShallow = false, context, skipBlobIds = new Set() }) {
  if (!hasCommits(root)) return { findings: [], warnings: [], commits: 0, blobs: 0, skipped: [] };
  const shallow = git(root, ['rev-parse', '--is-shallow-repository'], { encoding: 'utf8' }).trim() === 'true';
  if (shallow && !allowShallow) {
    throw new UsageError(
      '当前是浅克隆，历史不完整。CI 里请给 actions/checkout 加 fetch-depth: 0，或加 --allow-shallow'
    );
  }
  const revs = allRefs ? ['--all'] : ['HEAD'];
  const findings = [];
  const skipped = [];

  const blobs = listHistoryBlobs(root, revs).filter((b) => !skipBlobIds.has(b.id));
  readBlobs(root, blobs, (blob, buf) => {
    const res = scanContent(context, blob.path || '(无路径)', buf, { blob: blob.id.slice(0, 12) });
    findings.push(...res.findings);
    if (res.skippedReason) skipped.push(`${blob.path}@${blob.id.slice(0, 12)}（${res.skippedReason}）`);
  });
  for (const f of findings) f.commit = firstCommitWithBlob(root, revs, f.blob);

  const commits = listCommits(root, revs);
  const emails = new Map();
  const logins = new Map();
  for (const c of commits) {
    const short = c.id.slice(0, 12);
    const label = `提交说明 ${short}`;
    const merge = githubMergeLogin(c);
    if (!merge) {
      findings.push(...scanContent(context, label, Buffer.from(c.message, 'utf8'), { commit: short }).findings);
    } else {
      // 私有词表照常查原文：账号名在词表里时，公开前必须知道历史里有它，由所有者决定怎么处理（D-04）
      if (context.denyLower.length) {
        findings.push(...denyListFindings(context, label, [c.message], c.message.split(/\r?\n/), { commit: short }));
      }
      // 规则查换掉账号名之后的说明：标题里的分支名、PR 标题和正文照常查
      const res = scanContent(
        context,
        label,
        Buffer.from(merge.message, 'utf8'),
        { commit: short },
        { denyList: false }
      );
      findings.push(...res.findings);
      const rules = matchingRules(merge.login);
      if (rules.length) {
        const seen = logins.get(merge.login);
        if (seen) seen.count++;
        else logins.set(merge.login, { rules: rules.map((r) => r.desc), count: 1, example: short });
      }
    }
    for (const [field, email] of [
      ['作者', c.authorEmail],
      ['提交者', c.committerEmail]
    ]) {
      if (!email || !email.includes('@') || isSafeEmail(email)) continue;
      const key = field + email.toLowerCase();
      const seen = emails.get(key);
      if (seen) seen.count++;
      else emails.set(key, { field, email: maskEmail(email), count: 1, example: c.id.slice(0, 12) });
    }
  }
  const warnings = [...emails.values()].map((e) => ({
    type: 'commit-email',
    desc: `${e.count} 个提交的${e.field}邮箱不是 noreply 地址`,
    email: e.email,
    example: e.example,
    detail: `${e.email}（例如 ${e.example}）`
  }));
  for (const [login, l] of logins) {
    warnings.push({
      type: 'merge-login',
      desc: `${l.count} 个 GitHub 合并提交的标题里，账号名会命中「${l.rules.join('、')}」规则`,
      login: mask(login),
      example: l.example,
      detail:
        `${mask(login)}（例如 ${l.example}）。这是 GitHub 按账号名自动生成的，PR 里改不了；` +
        '处理办法见 docs/repo-settings.md'
    });
  }
  if (shallow) warnings.push({ type: 'shallow', desc: '浅克隆：只扫描了已下载的部分历史' });
  return { findings, warnings, commits: commits.length, blobs: blobs.length, skipped };
}

// ---------------------------------------------------------------------------
// 命令行
// ---------------------------------------------------------------------------

const HELP = `用法：node scripts/sanitize-scan.js [选项] [路径...]

  --history          另外扫描 git 历史（每个提交里的每个文件版本、提交说明、作者邮箱）
  --all-refs         与 --history 一起用：扫描所有分支和标签
  --allow-shallow    允许在浅克隆里做历史扫描
  --deny-file <文件>  私有精确词表（也可用环境变量 SANITIZE_DENY_FILE）
  --json             输出 JSON
  --no-git           不用 git 列文件，直接遍历目录
  --list-rules       列出全部规则
  -h, --help         显示帮助

退出码：0 没有命中，1 有命中，2 用法或配置错误。`;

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
      if (!value || value.startsWith('-')) throw new UsageError('--deny-file 后面要跟词表文件路径');
      args.denyFile = value;
    } else if (a === '--no-git') args.git = false;
    else if (Object.prototype.hasOwnProperty.call(flags, a)) args[flags[a]] = true;
    else if (a === '--') {
      args.targets.push(...argv.slice(i + 1));
      break;
    } else if (a.startsWith('-')) throw new UsageError(`不认识的参数：${a}（--help 查看用法）`);
    else args.targets.push(a);
  }
  if (args.allRefs && !args.history) throw new UsageError('--all-refs 需要和 --history 一起用');
  if (args.allowShallow && !args.history) throw new UsageError('--allow-shallow 需要和 --history 一起用');
  if (args.history && !args.git) throw new UsageError('--history 需要 git，不能与 --no-git 同时使用');
  return args;
}

function printText(out, result, args) {
  for (const f of result.findings) {
    const where = f.blob ? `${f.file}:${f.line} @${f.commit || f.blob}` : `${f.file}:${f.line}`;
    out(`${where}  [${f.rule}] ${f.desc}  ${f.snippet}`);
  }
  const h = result.history;
  out(
    `\n脱敏扫描：${result.scanned} 个文件，命中 ${result.findings.length} 处，已登记放过 ${result.allowed} 处，` +
      `仅查词表 ${result.skipped.length} 个${args.denyFile ? '，已启用私有词表' : '，未启用私有词表'}` +
      (h ? `；历史：${h.commits} 个提交、${h.blobs} 个文件版本。` : '。')
  );
  result.skipped.forEach((s) => out('  - ' + s));
  for (const w of result.warnings) {
    out(`警告：${w.desc}${w.detail ? `：${w.detail}` : ''}`);
  }
  for (const u of result.unusedAllow) {
    out(`提示：.sanitize-allow.json 的登记项没有再用到，可以删除：file=${u.file} rule=${u.rule || '*'}`);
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
  try {
    const args = parseArgs(argv, io.env || process.env);
    if (args.help) {
      out(HELP);
      return 0;
    }
    if (args.listRules) {
      RULES.forEach((r) => out(r.id.padEnd(24) + r.desc));
      out('deny-list'.padEnd(24) + '私有精确词表（--deny-file）');
      return 0;
    }
    const gitRoot = args.git ? findGitRoot(cwd) : null;
    if (args.history && !gitRoot) throw new UsageError('--history 只能在 git 仓库里使用');
    const root = gitRoot || cwd;
    const targets = args.targets.map((t) => {
      const abs = path.resolve(cwd, t);
      if (!fs.existsSync(abs)) throw new UsageError(`路径不存在：${t}`);
      const rel = path.relative(root, abs);
      if (rel.startsWith('..') || path.isAbsolute(rel)) throw new UsageError(`路径不在仓库里：${t}`);
      return rel.split(path.sep).join('/') || '.';
    });
    const denyList = loadDenyList(args.denyFile ? path.resolve(cwd, args.denyFile) : '');
    const ctx = createContext({ denyList, allowConfig: loadAllowConfig(root) });
    const files = listFiles(root, targets, Boolean(gitRoot));
    const objectFormat = args.history ? objectFormatOf(root) : undefined;
    const work = scan({ root, files, context: ctx, objectFormat });
    const result = {
      findings: work.findings,
      allowed: 0,
      skipped: work.skipped,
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
        skipBlobIds: work.blobIds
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
      err('脱敏扫描：' + e.message);
      return 2;
    }
    throw e;
  }
}

if (require.main === module) process.exitCode = main();

module.exports = {
  scan,
  scanHistory,
  scanContent,
  createContext,
  githubMergeLogin,
  matchingRules,
  main,
  parseArgs,
  RULES,
  UsageError,
  mask,
  maskEmail,
  isPlaceholder,
  isReference,
  looksLikeEnvId,
  looksLikeSecretValue,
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
  loadDenyList,
  decodeText,
  isBinary,
  gitBlobId
};
