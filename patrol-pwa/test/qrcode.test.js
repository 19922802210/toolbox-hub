'use strict';
/**
 * 二维码：用 lib/qrcode.js 生成，再用测试里的规范解码器（test/helpers/qr-decode.js）读回来，
 * 确认格式信息、纠错码字和数据都正确；标签页的 SVG 路径也还原成矩阵再解一次。
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const qrcode = require('../lib/qrcode.js');
const { decodeMatrix, matrixFromSvgPath, formatCodeword, evalAt } = require('./helpers/qr-decode.js');
const U = require('../js/core/util.js');

function matrixOf(text, ec) {
  const qr = qrcode(0, ec || 'M');
  qr.addData(text, 'Byte');
  qr.make();
  const n = qr.getModuleCount();
  return Array.from({ length: n }, (_, r) => Array.from({ length: n }, (_, c) => qr.isDark(r, c)));
}

test('解码器自检：格式信息 BCH 已知值、RS 伴随式', () => {
  // ISO/IEC 18004 附录 C 的例子：M 级、掩码 5 → 100000011001110
  assert.equal(
    formatCodeword((0 << 3) | 5)
      .toString(2)
      .padStart(15, '0'),
    '100000011001110'
  );
  // 全 0 码字的伴随式为 0
  assert.equal(evalAt([0, 0, 0, 0], 3), 0);
});

test('点位编码生成的二维码能被规范解码器读回（多个版本、全部掩码都会用到）', () => {
  const samples = [
    'B1-01',
    'EQ-02',
    'PA-RF',
    'A',
    'abc_123.x-9',
    'Z'.repeat(32),
    'PATROL:B2-01',
    '0123456789',
    'A-very-long-code-to-reach-version-four-and-five_0123456789-abcdefghij'
  ];
  const seen = new Set();
  for (const text of samples) {
    for (const ec of ['L', 'M', 'Q', 'H']) {
      const m = matrixOf(text, ec);
      const r = decodeMatrix(m);
      assert.equal(r.text, text, text + ' / ' + ec);
      assert.equal(r.ec, ec);
      seen.add(r.version);
    }
  }
  assert.ok(seen.size >= 4, '覆盖了多个版本：' + Array.from(seen).join(','));
});

test('解码器能发现损坏：翻转一个数据模块后 RS 校验失败', () => {
  const m = matrixOf('B1-01', 'M');
  const n = m.length;
  // 右下角是数据区的起点
  m[n - 1][n - 1] = !m[n - 1][n - 1];
  assert.throws(() => decodeMatrix(m), /Reed–Solomon/);
  const m2 = matrixOf('B1-01', 'M');
  m2[8][0] = !m2[8][0];
  assert.throws(() => decodeMatrix(m2), /格式信息/);
});

test('标签页的 SVG 二维码（按行合并的路径）还原后同样能解码', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'ui', 'view-labels.js'), 'utf8');
  const ctx = {
    PatrolApp: { view() {}, on() {} },
    PatrolUI: { html() {}, icon() {}, raw() {} },
    PatrolUtil: U,
    qrcode
  };
  ctx.self = ctx;
  vm.createContext(ctx);
  vm.runInContext(src, ctx, { filename: 'view-labels.js' });
  for (const code of ['B1-01', 'EQ-04', 'PA-3F', 'X9.Y_Z-12345678901234567890']) {
    const svg = ctx.PatrolLabels.qrSvg(code, 'QR ' + code);
    const vb = /viewBox="-4 -4 (\d+) (\d+)"/.exec(svg);
    assert.ok(vb, '四个模块宽的静区');
    const n = Number(vb[1]) - 8;
    const d = /<path d="([^"]+)"/.exec(svg)[1];
    const r = decodeMatrix(matrixFromSvgPath(d, n));
    assert.equal(r.text, code);
    assert.equal(r.ec, 'M');
    assert.match(svg, /shape-rendering="crispEdges"/);
  }
});

test('扫码文本解析与生成内容一致：标签里只放编码本身', () => {
  for (const code of ['B1-01', 'eq-02']) {
    const r = decodeMatrix(matrixOf(code, 'M'));
    assert.equal(U.parseScanText(r.text), U.normalizeCode(code));
  }
});
