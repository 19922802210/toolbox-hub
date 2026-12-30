'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const icons = require('../icons');

const ROOT = path.join(__dirname, '..');

function walk(dir, out = []) {
  for (const name of fs.readdirSync(dir)) {
    if (name === 'node_modules' || name.startsWith('.')) continue;
    const full = path.join(dir, name);
    if (fs.statSync(full).isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

test('图标源：都是 256 网格的 SVG，带 xmlns，没有脚本', () => {
  const names = Object.keys(icons.svgs);
  assert.ok(names.length >= 150);
  for (const [name, svg] of Object.entries(icons.svgs)) {
    assert.match(svg, /^<svg [^>]*xmlns="http:\/\/www\.w3\.org\/2000\/svg"/, name);
    assert.match(svg, /viewBox="0 0 256 256"/, name);
    assert.doesNotMatch(svg, /<script|on\w+=/i, name);
  }
});

test('图标源：每条路径命令的参数个数正确（压缩坏了会对不上）', () => {
  const ARITY = { m: 2, l: 2, t: 2, h: 1, v: 1, c: 6, s: 4, q: 4, a: 7, z: 0 };
  for (const [name, svg] of Object.entries(icons.svgs)) {
    for (const m of svg.matchAll(/ d="([^"]+)"/g)) {
      const parts = m[1].match(/[MmZzLlHhVvCcSsQqTtAa]|[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/g);
      let cmd = null;
      let count = 0;
      const flush = () => {
        if (!cmd) return;
        const n = ARITY[cmd.toLowerCase()];
        if (n === 0) assert.equal(count, 0, `${name}: ${cmd} 不应带参数`);
        else assert.ok(count > 0 && count % n === 0, `${name}: ${cmd} 带了 ${count} 个参数`);
      };
      for (const p of parts) {
        if (/[A-Za-z]/.test(p)) {
          flush();
          cmd = p;
          count = 0;
        } else count += 1;
      }
      flush();
    }
  }
});

test('许可证随图标一起提供', () => {
  assert.equal(icons.source.license, 'MIT');
  assert.ok(fs.existsSync(path.join(ROOT, 'licenses', 'phosphor-icons.txt')));
});

test('代码里用到的图标名都存在（网页 i-名称 / 小程序 name="名称" / JS 里的 icon 字段）', () => {
  const known = new Set(Object.keys(icons.svgs));
  const files = walk(ROOT).filter(
    (f) =>
      /\.(js|html|wxml)$/.test(f) &&
      !/icons\.js$|icon-names\.js$|dl-tokens\.js$/.test(f) &&
      !f.includes(path.sep + 'test' + path.sep)
  );
  const missing = [];
  const patterns = [
    /\bi-([a-z0-9-]+)\b/g, // class="dl-icon i-home"
    /<dl-icon[^>]*\sname="([a-z0-9-]+)"/g, // <dl-icon name="home">
    /\bicon:\s*'([a-z0-9-]+)'/g, // { icon: 'home' }
    /UI\.icon\('([a-z0-9-]+)'\)/g,
    /\bicon\('([a-z0-9-]+)'\)/g
  ];
  for (const f of files) {
    const text = fs.readFileSync(f, 'utf8');
    for (const re of patterns) {
      for (const m of text.matchAll(re)) {
        const name = m[1];
        // wx.showToast 的 icon 取值不是图标名
        if (name.includes('{{') || name === 'name' || ['none', 'success', 'error', 'loading'].includes(name)) continue;
        if (!known.has(name)) missing.push(`${path.relative(ROOT, f)}: ${name}`);
      }
    }
  }
  assert.deepEqual(missing, []);
});
