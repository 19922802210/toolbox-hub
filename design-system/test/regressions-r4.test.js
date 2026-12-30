'use strict';
// 内核质量线第四轮审查的回归测试 / regression tests from review round 4（只用 Node 内置模块 / Node built-ins only）
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const UI = require('../web/dl-ui.js');
const chart = require('../miniprogram/utils/dl-chart.js');
const DS = path.join(__dirname, '..');

test('formatNumber：缺失值显示 --，不显示成 0 / missing values show "--" instead of "0"', () => {
  for (const v of [null, undefined, '', '   ', true, false, 'abc', NaN, Infinity]) {
    assert.equal(UI.formatNumber(v), '--', String(v));
  }
  assert.equal(UI.formatNumber(0), '0');
  assert.equal(UI.formatNumber(' 12 '), '12');
});

test('formatNumber：十进制四舍五入，不受二进制误差影响 / decimal rounding is not affected by binary error', () => {
  const cases = [
    [1.005, 2, '1.01'],
    [-1.005, 2, '-1.01'],
    [0.615, 2, '0.62'],
    [8.345, 2, '8.35'],
    [2.5, 0, '3'],
    [-2.5, 0, '-3'],
    [1234567.891, 2, '1,234,567.89'],
    [96.456, 1, '96.5']
  ];
  for (const [v, d, want] of cases) assert.equal(UI.formatNumber(v, d), want, `${v}, ${d}`);
});

test('formatNumber：-0.0 显示成 0.0；小数位超出范围按边界；极大极小值不出 NaN / negative zero, out-of-range decimals, huge and tiny values', () => {
  assert.equal(UI.formatNumber(-0.04, 1), '0.0');
  assert.equal(UI.formatNumber(-0.0001, 2), '0.00');
  assert.equal(UI.formatNumber(5, -1), '5');
  assert.equal(UI.formatNumber(5, 1.6), '5.00');
  assert.equal(UI.formatNumber(5, 101).split('.')[1].length, 20);
  assert.equal(UI.formatNumber(1e21), '1e+21');
  assert.equal(UI.formatNumber(-1e22, 2), '-1e+22');
  assert.equal(UI.formatNumber(1e-7, 2), '0.00');
});

test('趋势线：null、空字符串、布尔值按缺失值去掉，不画成 0 / chart: null, "" and booleans are gaps, not zeros', () => {
  const clean = chart.points([10, 30], 100, 40, 2);
  for (const gap of [null, '', '  ', false, true]) {
    assert.deepEqual(chart.points([10, gap, 30], 100, 40, 2), clean, JSON.stringify(gap));
  }
  // 网页版和小程序版对同样的输入画出同一条线
  assert.equal(UI.sparkPath([10, null, 30, '', 20], 120, 36, 2), UI.sparkPath([10, 30, 20], 120, 36, 2));
});

test('趋势线：十几万个点时不会超出调用栈 / chart: large arrays do not overflow the call stack', () => {
  const many = Array.from({ length: 200000 }, (_, i) => Math.sin(i / 100));
  const pts = chart.points(many, 100, 40, 2);
  assert.equal(pts.length, many.length);
  assert.ok(pts.every((p) => p.y >= 2 && p.y <= 38));
  assert.ok(UI.sparkPath(many.slice(0, 150000), 120, 36, 2).startsWith('M'));
});

test('throttle：传 0 不节流；系统时间往回调后不会长时间点不动 / throttle: 0 disables it; a clock moved backwards resets', () => {
  global.wx = { getStorageSync: () => '', setStorageSync() {}, getAppBaseInfo: () => ({ theme: 'light' }) };
  const { throttle } = require('../miniprogram/utils/dl-ui.js');
  const realNow = Date.now;
  let now = 1000000;
  Date.now = () => now;
  try {
    let calls = 0;
    const noWait = throttle(() => (calls += 1), 0);
    noWait();
    noWait();
    assert.equal(calls, 2);
    calls = 0;
    const t = throttle(() => (calls += 1), 500);
    t();
    t();
    assert.equal(calls, 1, '500ms 内只执行一次');
    now -= 3600 * 1000; // 自动校时：时间往回调了一小时
    t();
    assert.equal(calls, 2, '时间倒流后应重新计时');
  } finally {
    Date.now = realNow;
    delete global.wx;
  }
});

test('build --check：比对时忽略 Prettier 的排版差异，但内容不同仍报 / build --check ignores formatting only', () => {
  const { normalizeForCompare: n } = require('../scripts/build.js');
  assert.equal(
    n(':root{--a:#F6F4F1;--b:rgba(1,2,3,0.20)}'),
    n(':root {\n  --a: #f6f4f1;\n  --b: rgba(1, 2, 3, 0.2);\n}\n')
  );
  assert.equal(n("module.exports = {'style': {\"light\": 'x',}};"), n("module.exports = { style: { light: 'x' } };\n"));
  assert.notEqual(n(':root{--sp-4:16px}'), n(':root{--sp-4:18px}'));
  assert.notEqual(n(':root{--a:#F6F4F1}'), n(':root{--a:#F6F4F2}'));
});

test('单独复制 design-system 文件夹（没有仓库根目录的 Prettier）时 build --check 照常通过，改了产物仍会发现 / standalone copy', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ds-standalone-'));
  try {
    const copy = path.join(tmp, 'design-system');
    fs.cpSync(DS, copy, { recursive: true, filter: (src) => !src.includes(`${path.sep}node_modules`) });
    const run = () =>
      spawnSync(process.execPath, [path.join(copy, 'scripts', 'build.js'), '--check'], { encoding: 'utf8' });
    const clean = run();
    assert.equal(clean.status, 0, clean.stdout + clean.stderr);
    assert.match(clean.stdout, /只比对了内容 .*compared content only|compared content only/);
    const css = path.join(copy, 'web', 'dl-tokens.css');
    fs.writeFileSync(css, fs.readFileSync(css, 'utf8').replace(/--sp-4: 16px/, '--sp-4: 18px'));
    const edited = run();
    assert.equal(edited.status, 1);
    assert.match(edited.stderr, /web\/dl-tokens\.css 与令牌不一致/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('sync：--components 为空时报参数错误；设计系统里已删掉的组件在 --check 时报出来 / sync: empty --components, removed components', () => {
  const target = fs.mkdtempSync(path.join(os.tmpdir(), 'ds-sync-'));
  const sync = (...args) =>
    spawnSync(process.execPath, [path.join(DS, 'scripts', 'sync.js'), ...args], { encoding: 'utf8' });
  try {
    fs.writeFileSync(path.join(target, 'app.json'), '{"pages":["pages/index/index"]}');
    const empty = sync('mp', target, '--components', ',');
    assert.equal(empty.status, 2);
    assert.match(empty.stderr, /--components 后面要跟组件名/);
    assert.equal(sync('mp', target).status, 0);
    assert.equal(sync('mp', target, '--check').status, 0);
    fs.mkdirSync(path.join(target, 'components', 'dl-obsolete'), { recursive: true });
    fs.writeFileSync(path.join(target, 'components', 'dl-obsolete', 'index.json'), '{}');
    const check = sync('mp', target, '--check');
    assert.equal(check.status, 1);
    assert.match(check.stderr, /components\/dl-obsolete\//);
    const again = sync('mp', target);
    assert.equal(again.status, 0, '同步不删除，只提示');
    assert.match(again.stderr, /dl-obsolete/);
    assert.ok(fs.existsSync(path.join(target, 'components', 'dl-obsolete')));
  } finally {
    fs.rmSync(target, { recursive: true, force: true });
  }
});
