'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const BrandGuide = require('../js/core/brand-guide.js');
const Templates = require('../js/core/templates.js');
const Svg = require('../js/core/svg.js');
const I18n = require('../js/core/i18n.js');
const zh = require('../js/i18n/zh.js');
const en = require('../js/i18n/en.js');

function build(lang, name) {
  const { doc, palette } = Templates.instantiate('cafe-badge', { lang });
  const t = I18n.create({ zh, en }, lang).t;
  return {
    palette,
    html: BrandGuide.build({
      name,
      lang,
      t,
      logoSvg: Svg.toSvg(doc),
      palette,
      fonts: ['yuan'],
      files: ['logo.svg', 'png/logo-512.png', 'tokens.json'],
      date: '2026-12-30',
      minWidth: 96
    })
  };
}

test('品牌规范页：包含品牌名（已转义）、色值、字体栈、文件清单、日期', () => {
  const { html, palette } = build('zh', '示例 <咖啡> & 茶');
  assert.ok(html.startsWith('<!DOCTYPE html>'));
  assert.ok(html.includes('示例 &lt;咖啡&gt; &amp; 茶'));
  assert.ok(!html.includes('<咖啡>'));
  for (const c of palette.colors) assert.ok(html.includes(c.hex), c.hex);
  assert.ok(html.includes('Yuanti SC'));
  assert.ok(html.includes('png/logo-512.png'));
  assert.ok(html.includes('2026-12-30'));
  assert.ok(html.includes('96'));
});

test('品牌规范页：不含脚本和外部资源，有 CSP，Logo 以 data URL 内嵌', () => {
  for (const lang of ['zh', 'en']) {
    const { html } = build(lang, 'Sample Coffee');
    assert.doesNotMatch(html, /<script/i);
    assert.doesNotMatch(html, /\son\w+=/i, '内联事件');
    assert.doesNotMatch(html.replace(/http:\/\/www\.w3\.org\/2000\/svg/g, ''), /https?:\/\//);
    assert.match(html, /Content-Security-Policy/);
    assert.match(html, /<img src="data:image\/svg\+xml;charset=utf-8,/);
    assert.match(html, new RegExp('<html lang="' + (lang === 'en' ? 'en' : 'zh-CN') + '">'));
  }
});

test('svgDataUrl 去掉 XML 声明并编码', () => {
  const u = BrandGuide.svgDataUrl('<?xml version="1.0"?>\n<svg xmlns="http://www.w3.org/2000/svg"/>');
  assert.ok(u.startsWith('data:image/svg+xml;charset=utf-8,%3Csvg'));
});
