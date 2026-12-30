#!/usr/bin/env node
'use strict';
/**
 * 计算应用外壳的内容指纹，写进 sw.js 的 BUILD 常量。
 * 外壳文件（sw.js 里 SHELL 列出的文件）有任何改动，都要运行一次，让浏览器拿到新的缓存版本：
 *   npm run stamp            写入
 *   node scripts/stamp-sw.js --check   只检查，不一致时退出码 1（单测也会检查）
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.resolve(__dirname, '..');
const SW = path.join(ROOT, 'sw.js');

function shellList() {
  // 每次重新读取 sw.js（require 有缓存）
  const src = fs.readFileSync(SW, 'utf8');
  const m = /const SHELL = \[([\s\S]*?)\];/.exec(src);
  if (!m) throw new Error('sw.js 里找不到 SHELL 列表');
  return Array.from(m[1].matchAll(/'([^']+)'/g)).map((x) => x[1]);
}

/** 按文件路径排序后，把「路径 + 内容」依次做 SHA-256，取前 10 位 */
function computeBuild(root) {
  const base = root || ROOT;
  const hash = crypto.createHash('sha256');
  const files = shellList()
    .filter((u) => u !== './')
    .map((u) => u.replace(/^\.\//, ''))
    .sort();
  for (const rel of files) {
    hash.update(rel + '\0');
    // 统一换行，避免 Windows 检出（CRLF）时指纹不同
    const buf = fs.readFileSync(path.join(base, rel));
    const isText = /\.(js|css|html|webmanifest|json)$/.test(rel);
    hash.update(isText ? Buffer.from(buf.toString('utf8').replace(/\r\n/g, '\n'), 'utf8') : buf);
    hash.update('\0');
  }
  return hash.digest('hex').slice(0, 10);
}

function currentBuild() {
  const m = /const BUILD = '([0-9a-f]+)';/.exec(fs.readFileSync(SW, 'utf8'));
  return m ? m[1] : null;
}

function main() {
  const want = computeBuild();
  const have = currentBuild();
  if (process.argv.includes('--check')) {
    if (want !== have) {
      console.error('sw.js 的 BUILD（' + have + '）与外壳文件不一致（应为 ' + want + '），请运行 npm run stamp');
      return 1;
    }
    console.log('sw.js BUILD 正确：' + want);
    return 0;
  }
  if (want === have) {
    console.log('sw.js BUILD 已是最新：' + want);
    return 0;
  }
  const src = fs.readFileSync(SW, 'utf8').replace(/const BUILD = '[0-9a-f]*';/, "const BUILD = '" + want + "';");
  fs.writeFileSync(SW, src);
  console.log('sw.js BUILD：' + have + ' → ' + want);
  return 0;
}

if (require.main === module) process.exitCode = main();

module.exports = { computeBuild, currentBuild, shellList };
