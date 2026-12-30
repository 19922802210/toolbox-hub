#!/usr/bin/env node
'use strict';
/**
 * 下载截图用的中文字体 Noto Sans SC（SIL OFL 1.1）到 tools/wx-preview/.cache/fonts/。
 * 字体不进仓库（.gitignore 已排除 .cache/）。已存在就跳过；--force 重新下载。
 *
 * 来源：Google Fonts 官方仓库 https://github.com/google/fonts/tree/main/ofl/notosanssc
 */
const fs = require('fs');
const path = require('path');
const https = require('https');

const URL_FONT = 'https://github.com/google/fonts/raw/main/ofl/notosanssc/NotoSansSC%5Bwght%5D.ttf';
const DIR = path.join(__dirname, '.cache', 'fonts');
const FILE = path.join(DIR, 'NotoSansSC.ttf');

function download(url, dest, redirects = 5) {
  return new Promise((resolve, reject) => {
    https
      .get(url, (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && redirects > 0) {
          res.resume();
          resolve(download(new URL(res.headers.location, url).href, dest, redirects - 1));
          return;
        }
        if (res.statusCode !== 200) {
          res.resume();
          reject(new Error('下载失败：HTTP ' + res.statusCode));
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
    console.log('字体已存在：' + path.relative(process.cwd(), FILE));
    return;
  }
  fs.mkdirSync(DIR, { recursive: true });
  console.log('下载 Noto Sans SC …');
  await download(URL_FONT, FILE);
  const size = fs.statSync(FILE).size;
  if (size < 1024 * 1024) throw new Error('文件太小，可能下载不完整：' + size + ' 字节');
  console.log(`✓ ${path.relative(process.cwd(), FILE)}（${(size / 1024 / 1024).toFixed(1)} MB）`);
}

main().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
