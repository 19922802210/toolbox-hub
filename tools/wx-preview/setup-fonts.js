#!/usr/bin/env node
'use strict';
/**
 * 下载截图用的中文字体 Noto Sans SC（SIL OFL 1.1）到 tools/wx-preview/.cache/fonts/。
 * 字体不进仓库（.gitignore 已排除 .cache/）。已存在且校验通过就跳过；--force 重新下载。
 *
 * 地址固定到 google/fonts 仓库的一个提交，下载后校验 SHA-256；只跟随到 GitHub 自己的域名（审查 U-10）。
 * 来源：https://github.com/google/fonts/tree/main/ofl/notosanssc
 */
const fs = require('fs');
const path = require('path');
const https = require('https');
const crypto = require('crypto');

const COMMIT = '2894aab31764f10f29c421bdfd2340d3b382d384';
const URL_FONT = `https://raw.githubusercontent.com/google/fonts/${COMMIT}/ofl/notosanssc/NotoSansSC%5Bwght%5D.ttf`;
const SHA256 = 'a3041811a78c361b1de50f953c805e0244951c21c5bd412f7232ef0d899af0da';
const ALLOWED_HOSTS = new Set([
  'raw.githubusercontent.com',
  'github.com',
  'objects.githubusercontent.com',
  'media.githubusercontent.com'
]);
const DIR = path.join(__dirname, '.cache', 'fonts');
const FILE = path.join(DIR, 'NotoSansSC.ttf');

function sha256(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

function download(url, dest, redirects = 5) {
  return new Promise((resolve, reject) => {
    const host = new URL(url).hostname;
    if (!ALLOWED_HOSTS.has(host)) {
      reject(new Error('拒绝跳转到非 GitHub 域名 / refusing to follow a redirect off GitHub: ' + host));
      return;
    }
    https
      .get(url, (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && redirects > 0) {
          res.resume();
          resolve(download(new URL(res.headers.location, url).href, dest, redirects - 1));
          return;
        }
        if (res.statusCode !== 200) {
          res.resume();
          reject(new Error('下载失败 / download failed: HTTP ' + res.statusCode));
          return;
        }
        const tmp = dest + '.part';
        const out = fs.createWriteStream(tmp);
        res.pipe(out);
        out.on('finish', () => out.close(() => fs.rename(tmp, dest, (e) => (e ? reject(e) : resolve(dest)))));
        out.on('error', reject);
      })
      .on('error', reject);
  });
}

async function main() {
  if (fs.existsSync(FILE) && !process.argv.includes('--force')) {
    if (sha256(FILE) === SHA256) {
      console.log('字体已存在且校验通过 / font present and verified: ' + path.relative(process.cwd(), FILE));
      return;
    }
    console.log('已有字体校验不通过，重新下载 / existing font failed the check, downloading again');
  }
  fs.mkdirSync(DIR, { recursive: true });
  console.log('下载 / downloading Noto Sans SC …');
  await download(URL_FONT, FILE);
  const actual = sha256(FILE);
  if (actual !== SHA256) {
    fs.rmSync(FILE, { force: true });
    throw new Error(
      `字体 SHA-256 不匹配，已删除 / font SHA-256 mismatch, file deleted. 期望 expected ${SHA256}，实际 actual ${actual}`
    );
  }
  console.log(
    `✓ ${path.relative(process.cwd(), FILE)}（${(fs.statSync(FILE).size / 1024 / 1024).toFixed(1)} MB，SHA-256 校验通过 verified）`
  );
}

main().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
