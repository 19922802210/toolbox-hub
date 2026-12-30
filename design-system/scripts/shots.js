#!/usr/bin/env node
'use strict';
/**
 * 重新生成设计系统 README 里的全部截图和社交预览图：npm run shots（在 design-system/ 下）
 *
 *   1. 组件展示页：桌面 1280 宽、手机 390 宽，浅色停在页首，深色滚到指定分区（按选择器，不按像素，页面变长也不用改）；中英文各一套
 *   2. 示例小程序：docs/shots.config.js（wx-preview 渲染，含英文版 mp-en-*）
 *   3. 社交预览图：social/index.html，1280×640（用到上面两步的截图，所以放最后）
 *
 * 依赖 tools/wx-preview 的 playwright-core（cd tools/wx-preview && npm install），浏览器路径可用 WXP_CHROMIUM 指定。
 * 任何一步失败都会停下并以非 0 退出。
 */
const path = require('path');
const { spawnSync } = require('child_process');

const DS = path.resolve(__dirname, '..');
const TOOLS = path.join(DS, '..', 'tools', 'wx-preview');
const OUT = path.join(DS, 'docs', 'screenshots');
const GALLERY = path.join(DS, 'gallery', 'index.html');

const BASE_SHOTS = [
  { name: 'gallery-desktop-light', width: 1280, height: 900 },
  { name: 'gallery-desktop-dark', width: 1280, height: 900, theme: 'dark', scroll: '#lists' },
  { name: 'gallery-mobile-light', width: 390, height: 844 },
  { name: 'gallery-mobile-dark', width: 390, height: 844, theme: 'dark', scroll: '#cards' }
];
// 中文版给 README.md，英文版（浏览器语言 en-US，展示页跟随浏览器语言）给 README.en.md
const GALLERY_SHOTS = BASE_SHOTS.concat(
  BASE_SHOTS.map((s) => Object.assign({}, s, { name: s.name + '-en', locale: 'en-US' }))
);

/** 一步要执行的命令：[说明, node 参数] */
function steps() {
  const list = GALLERY_SHOTS.map((s) => {
    const args = [path.join(TOOLS, 'web-shot.js'), GALLERY, '--out', path.join(OUT, s.name + '.png')];
    args.push('--width', String(s.width), '--height', String(s.height), '--wait', '1500');
    if (s.theme) args.push('--theme', s.theme);
    if (s.scroll) args.push('--scroll', s.scroll);
    if (s.locale) args.push('--locale', s.locale);
    return ['展示页 ' + s.name, args];
  });
  list.push(['示例小程序', [path.join(TOOLS, 'shoot.js'), '--config', path.join(DS, 'docs', 'shots.config.js')]]);
  list.push([
    '社交预览图',
    [
      path.join(TOOLS, 'web-shot.js'),
      path.join(DS, 'social', 'index.html'),
      '--out',
      path.join(DS, 'docs', 'social-preview.png'),
      '--width',
      '1280',
      '--height',
      '640'
    ]
  ]);
  return list;
}

function main() {
  for (const [label, args] of steps()) {
    console.log('▶ ' + label);
    const r = spawnSync(process.execPath, args, { stdio: 'inherit' });
    if (r.status !== 0) {
      console.error(`✗ ${label} 失败 / failed（退出码 exit code ${r.status}）`);
      return r.status || 1;
    }
  }
  console.log('全部截图已更新 / all screenshots updated: ' + path.relative(process.cwd(), OUT));
  return 0;
}

if (require.main === module) process.exit(main());

module.exports = { steps, GALLERY_SHOTS };
