#!/usr/bin/env node
'use strict';
/**
 * 脱敏扫描：在提交和发布前查找不该进仓库的内容。
 *
 * 查的东西：小程序原始 ID / AppID、形似真实云开发环境 ID 的字符串、各类密钥与令牌、
 * 私钥块、手机号、身份证号、个人邮箱、本机用户目录路径，以及「私有精确词表」里的词。
 *
 * 用法：
 *   node scripts/sanitize-scan.js                 扫描整个仓库（git 已跟踪 + 未忽略的新文件）
 *   node scripts/sanitize-scan.js some/dir file   只扫描指定路径
 *   --deny-file <文件>   私有精确词表，一行一个词（真实环境 ID、姓名等），文件本身不要放进仓库
 *   --json               输出 JSON
 *   --no-git             不用 git 列文件，直接遍历目录（不在 git 仓库里时自动使用）
 *   --list-rules         列出全部规则
 *
 * 环境变量 SANITIZE_DENY_FILE 与 --deny-file 等价。
 * 误报处理：
 *   1. 同一行写注释 `sanitize-allow: 原因`（原因至少 4 个字符），该行的规则命中会被放过（私有词表命中不放过）；
 *   2. 在仓库根目录 .sanitize-allow.json 里登记文件 + 规则 + 片段 + 原因。
 * 输出里所有命中内容都做了掩码，日志里不会出现完整的敏感值。
 */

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

// 占位符：空值、your-xxx、<xxx>、xxx、example、placeholder、changeme 等都视为未填写
const PLACEHOLDER_RE =
  /^(?:|your[-_ ].*|.*[<>{}].*|x{3,}.*|.*placeholder.*|.*example.*|changeme|todo|tbd|none|null|undefined|\*+|-+|demo|test|dummy|fake|sample|mock.*|.*here)$/i;

function isPlaceholder(value) {
  return PLACEHOLDER_RE.test(String(value).trim());
}

const hasLetter = (s) => /[a-z]/i.test(s);
const hasDigit = (s) => /\d/.test(s);

// 明显的假号码：6 位以上相同数字，或 6 位以上连续 0
function isFakeNumber(num) {
  return /(\d)\1{5,}/.test(num) || /0{6,}/.test(num);
}

// 身份证 18 位校验码
function validIdCard(id) {
  const w = [7, 9, 10, 5, 8, 4, 2, 1, 6, 3, 7, 9, 10, 5, 8, 4, 2];
  const codes = '10X98765432';
  let sum = 0;
  for (let i = 0; i < 17; i++) sum += Number(id[i]) * w[i];
  return codes[sum % 11] === id[17].toUpperCase();
}

// RFC 2606 / 6761 保留域名，可放心用于示例
function isSafeEmail(email) {
  const domain = email.split('@')[1].toLowerCase();
  return (
    /^(?:[a-z0-9-]+\.)*example\.(?:com|org|net)$/.test(domain) ||
    /\.(?:example|test|invalid|localhost)$/.test(domain) ||
    domain === 'localhost'
  );
}

// 环境 ID 形态：最后一段 10~24 位小写字母数字混合，且不是纯十六进制（排除哈希、UUID）
function looksLikeEnvId(value) {
  const m = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*-([a-z0-9]{10,24})$/.exec(value);
  if (!m) return false;
  const tail = m[1];
  return hasLetter(tail) && hasDigit(tail) && !/^[0-9a-f]+$/.test(tail);
}

/** 规则表：id、说明、正则（必须带 g）、可选的二次校验 check(match) */
const RULES = [
  { id: 'wechat-original-id', desc: '小程序原始 ID（gh_ 开头）', re: /\bgh_[0-9a-f]{12}\b/g },
  { id: 'wechat-appid', desc: '小程序 / 公众号 AppID（wx 开头 18 位）', re: /\bwx[0-9a-f]{16}\b/g },
  {
    id: 'cloudbase-env-assign',
    desc: '配置里写了非占位的环境 ID',
    re: /\b(?:env|envId|env_id|ENV_ID|ENV|TCB_ENV|cloudEnv|CLOUD_ENV)\b["']?\s*[:=]\s*['"`]([^'"`\s]{4,})['"`]/g,
    check: (m) => !isPlaceholder(m[1]) && !/DYNAMIC_CURRENT_ENV|SYMBOL_CURRENT_ENV/.test(m[1]) && /\d/.test(m[1])
  },
  {
    id: 'cloudbase-env-shape',
    desc: '形似云开发环境 ID 的字符串',
    re: /(?<![\w.-])[a-z][a-z0-9]*(?:-[a-z0-9]+)*-[a-z0-9]{10,24}(?![\w-])/g,
    check: (m) => looksLikeEnvId(m[0])
  },
  { id: 'openai-style-key', desc: 'sk- 开头的 API Key', re: /\bsk-(?:proj-|ant-)?[A-Za-z0-9_-]{20,}/g },
  { id: 'tencent-secret-id', desc: '腾讯云 SecretId（AKID 开头）', re: /\bAKID[A-Za-z0-9]{13,40}\b/g },
  { id: 'aws-access-key', desc: 'AWS Access Key', re: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g },
  { id: 'github-token', desc: 'GitHub 令牌', re: /\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,})\b/g },
  { id: 'slack-token', desc: 'Slack 令牌', re: /\bxox[abprs]-[A-Za-z0-9-]{10,}/g },
  { id: 'google-api-key', desc: 'Google API Key', re: /\bAIza[0-9A-Za-z_-]{35}\b/g },
  { id: 'private-key', desc: '私钥块', re: new RegExp('-----BEGIN ' + '(?:[A-Z]+ )?PRIVATE KEY-----', 'g') },
  { id: 'jwt', desc: 'JWT 令牌', re: /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g },
  {
    id: 'secret-assign',
    desc: '密码 / 密钥 / 令牌赋值了真实形态的值',
    re: /\b[A-Za-z_]*(?:secret|password|passwd|pwd|token|api[_-]?key|access[_-]?key|private[_-]?key)[A-Za-z_]*\b["']?\s*[:=]\s*['"`]([^'"`\n]{8,})['"`]/gi,
    check: (m) => /^[A-Za-z0-9+/=_.~-]{8,}$/.test(m[1]) && hasLetter(m[1]) && hasDigit(m[1]) && !isPlaceholder(m[1])
  },
  {
    id: 'bearer-token',
    desc: 'Authorization: Bearer 后跟真实令牌',
    re: /\bBearer\s+([A-Za-z0-9._~+/-]{20,}=*)/g,
    check: (m) => hasLetter(m[1]) && hasDigit(m[1]) && !isPlaceholder(m[1])
  },
  {
    id: 'cn-mobile',
    desc: '中国大陆手机号',
    re: /(?<![\d.])1[3-9]\d{9}(?![\d])/g,
    check: (m) => !isFakeNumber(m[0])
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
    re: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}\b/g,
    check: (m) => !isSafeEmail(m[0])
  },
  { id: 'windows-user-path', desc: '本机用户目录路径', re: /\b[A-Za-z]:\\(?:Users|用户)\\[^\\\s'"]+/g }
];

/** 掩码：只露头尾少量字符 */
function mask(text) {
  const s = String(text);
  if (s.length <= 4) return '*'.repeat(s.length);
  const keep = s.length <= 10 ? 1 : 3;
  return s.slice(0, keep) + '*'.repeat(Math.min(12, s.length - keep * 2)) + s.slice(-keep);
}

/** 简单 glob：** 任意多级目录，* 不跨目录，? 单个字符 */
function globToRegExp(glob) {
  let re = '';
  for (let i = 0; i < glob.length; i++) {
    const ch = glob[i];
    if (ch === '*') {
      if (glob[i + 1] === '*') {
        re += '.*';
        i++;
        if (glob[i + 1] === '/') i++;
      } else re += '[^/]*';
    } else if (ch === '?') re += '[^/]';
    else re += ch.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp('^' + re + '$');
}

function loadAllowConfig(root) {
  const file = path.join(root, '.sanitize-allow.json');
  if (!fs.existsSync(file)) return { skipPatterns: [], allow: [] };
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  return {
    skipPatterns: (raw.skipPatternRules || []).map((g) => globToRegExp(g)),
    allow: (raw.allow || []).map((a) => ({ ...a, fileRe: globToRegExp(a.file) }))
  };
}

function loadDenyList(file) {
  if (!file) return [];
  if (!fs.existsSync(file)) throw new Error('私有词表不存在：' + file);
  return fs
    .readFileSync(file, 'utf8')
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter((s) => s && !s.startsWith('#'));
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
          maxBuffer: 64 * 1024 * 1024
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

function isBinary(file, buf) {
  if (BINARY_EXT.has(path.extname(file).toLowerCase())) return true;
  const head = buf.subarray(0, Math.min(buf.length, 8000));
  return head.includes(0);
}

/**
 * 扫描一组文件。
 * @param {object} opts
 * @param {string} opts.root 仓库根目录
 * @param {string[]} opts.files 相对 root 的文件路径
 * @param {string[]} [opts.denyList] 私有精确词表
 * @param {{skipPatterns: RegExp[], allow: object[]}} [opts.allowConfig]
 * @returns {{findings: object[], allowed: number, skipped: string[], scanned: number}}
 */
function scan({ root, files, denyList = [], allowConfig = { skipPatterns: [], allow: [] } }) {
  const findings = [];
  const skipped = [];
  let allowed = 0;
  const denyLower = denyList.map((d) => d.toLowerCase());

  for (const file of files) {
    const abs = path.join(root, file);
    let buf;
    try {
      buf = fs.readFileSync(abs);
    } catch (e) {
      skipped.push(file + '（读取失败）');
      continue;
    }
    const binary = isBinary(file, buf);
    const text = buf.toString(binary ? 'latin1' : 'utf8');
    const lines = text.split(/\r?\n/);

    // 私有精确词表：二进制文件和第三方压缩文件也查
    if (denyLower.length) {
      const utf8 = binary ? buf.toString('utf8') : text;
      denyLower.forEach((word, idx) => {
        const hay = [text.toLowerCase(), utf8.toLowerCase()];
        if (!hay.some((h) => h.includes(word))) return;
        let line = 0;
        if (!binary) line = lines.findIndex((l) => l.toLowerCase().includes(word)) + 1;
        findings.push({
          file,
          line,
          rule: 'deny-list',
          desc: '命中私有词表第 ' + (idx + 1) + ' 项',
          snippet: mask(denyList[idx])
        });
      });
    }

    if (binary) continue;
    if (buf.length > MAX_TEXT_BYTES) {
      skipped.push(file + '（超过 5MB，仅查私有词表）');
      continue;
    }
    if (allowConfig.skipPatterns.some((re) => re.test(file))) {
      skipped.push(file + '（.sanitize-allow.json 登记的第三方文件，仅查私有词表）');
      continue;
    }

    lines.forEach((line, i) => {
      const inlineAllow = /sanitize-allow:\s*\S.{3,}/.test(line);
      for (const rule of RULES) {
        rule.re.lastIndex = 0;
        let m;
        while ((m = rule.re.exec(line))) {
          if (rule.check && !rule.check(m)) continue;
          const hit = m[0];
          const listed = allowConfig.allow.some(
            (a) => a.fileRe.test(file) && (!a.rule || a.rule === rule.id) && (!a.text || hit.includes(a.text))
          );
          if (inlineAllow || listed) {
            allowed++;
            continue;
          }
          findings.push({ file, line: i + 1, rule: rule.id, desc: rule.desc, snippet: mask(hit) });
        }
      }
    });
  }
  return { findings, allowed, skipped, scanned: files.length };
}

function parseArgs(argv) {
  const args = {
    targets: [],
    denyFile: process.env.SANITIZE_DENY_FILE || '',
    json: false,
    git: true,
    listRules: false
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--deny-file') args.denyFile = argv[++i];
    else if (a === '--json') args.json = true;
    else if (a === '--no-git') args.git = false;
    else if (a === '--list-rules') args.listRules = true;
    else args.targets.push(a);
  }
  return args;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.listRules) {
    RULES.forEach((r) => console.log(r.id.padEnd(22) + r.desc));
    console.log('deny-list'.padEnd(22) + '私有精确词表（--deny-file）');
    return 0;
  }
  const root = process.cwd();
  const files = listFiles(root, args.targets, args.git);
  const result = scan({ root, files, denyList: loadDenyList(args.denyFile), allowConfig: loadAllowConfig(root) });

  if (args.json) {
    console.log(JSON.stringify(result, null, 2));
  } else {
    for (const f of result.findings) console.log(`${f.file}:${f.line}  [${f.rule}] ${f.desc}  ${f.snippet}`);
    console.log(
      `\n脱敏扫描 / Sanitization scan: ${result.scanned} 个文件 files, 命中 hits ${result.findings.length}, ` +
        `已登记放过 allow-listed ${result.allowed}, 仅查词表 word-list only ${result.skipped.length}, ` +
        `${args.denyFile ? '已启用私有词表 / private word list on' : '未启用私有词表 / private word list off'}`
    );
    if (result.skipped.length) result.skipped.forEach((s) => console.log('  - ' + s));
  }
  return result.findings.length ? 1 : 0;
}

if (require.main === module) process.exitCode = main();

module.exports = {
  scan,
  RULES,
  mask,
  isPlaceholder,
  looksLikeEnvId,
  isFakeNumber,
  validIdCard,
  isSafeEmail,
  globToRegExp,
  listFiles,
  loadDenyList
};
