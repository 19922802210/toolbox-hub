'use strict';
// 本地存储模拟（runtime/storage.js）按微信文档的行为 / storage emulation follows the WeChat docs
// https://developers.weixin.qq.com/miniprogram/dev/api/storage/wx.setStorageSync.html
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { spawnSync } = require('child_process');

const { createStorage, KEY_LIMIT, TOTAL_LIMIT, utf8Bytes } = require('../runtime/storage');

test('读不存在的 key 返回空字符串；存进去和读出来的都是副本 / missing key is "", values are copies', () => {
  const st = createStorage();
  assert.equal(st.get('nope'), '');
  const obj = { n: 1, list: [1, 2] };
  st.set('obj', obj);
  obj.n = 2;
  assert.equal(st.get('obj').n, 1, '存入后改原对象不影响存储');
  st.get('obj').list.push(3);
  assert.deepEqual(st.get('obj').list, [1, 2], '改读出来的对象不影响存储');
});

test('Date 按类型保留；对象里嵌套的 Date 按 JSON 规则变成字符串 / top-level Date stays a Date', () => {
  const st = createStorage();
  st.set('d', new Date(86400000));
  assert.ok(st.get('d') instanceof Date);
  assert.equal(st.get('d').getTime(), 86400000);
  st.set('nested', { at: new Date(0) });
  assert.equal(st.get('nested').at, '1970-01-01T00:00:00.000Z');
  st.set('bad', new Date(NaN));
  assert.ok(isNaN(st.get('bad').getTime()));
});

test('单个 key 超过 1MB 时写入失败，原值不变 / a key over 1MB fails and keeps the old value', () => {
  const st = createStorage();
  st.set('k', 'old');
  assert.throws(() => st.set('k', 'x'.repeat(KEY_LIMIT)), /exceed storage item max length.*1MB/);
  assert.equal(st.get('k'), 'old');
  // 按 UTF-8 字节算：中文一个字 3 字节
  assert.throws(() => st.set('zh', '中'.repeat(Math.ceil(KEY_LIMIT / 3))), /1MB/);
});

test('全部数据超过 10MB 时写入失败；覆盖旧值时按差额计算 / total over 10MB fails; overwrites count the difference', () => {
  const st = createStorage();
  const chunk = 'y'.repeat(KEY_LIMIT - 64);
  for (let i = 0; i < 10; i += 1) st.set('b' + i, chunk);
  assert.throws(() => st.set('b10', chunk), /exceed storage max size.*10MB/);
  assert.equal(st.get('b10'), '');
  st.set('b0', 'small');
  st.set('b10', chunk);
  assert.ok(st.info().currentSize <= TOTAL_LIMIT / 1024);
  st.remove('b1');
  st.set('b11', chunk);
  assert.equal(st.info().keys.length, 11);
});

test('不支持的类型、循环引用、空 key 给出说明清楚的错误 / clear errors for unsupported values and keys', () => {
  const st = createStorage();
  assert.throws(() => st.set('fn', () => 1), /不支持的数据类型 function.*unsupported data type function/);
  assert.throws(() => st.set('sym', Symbol('s')), /symbol/);
  assert.throws(() => st.set('big', BigInt(1)), /bigint/);
  const loop = {};
  loop.self = loop;
  assert.throws(
    () => st.set('loop', loop),
    (e) => /无法序列化/.test(e.message) && e.cause instanceof TypeError
  );
  assert.throws(() => st.set('', 1), /parameter\.key/);
  st.set('u', undefined);
  assert.equal(st.get('u'), null);
});

test('浏览器那边保存失败时只警告一次，内存里的数据照常可用 / persistence failure warns once, data stays in memory', () => {
  const warnings = [];
  const st = createStorage({
    save: () => {
      throw new Error('QuotaExceededError');
    },
    warn: (m) => warnings.push(m)
  });
  st.set('a', 1);
  st.set('b', 2);
  assert.equal(st.get('a'), 1);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /刷新页面后会丢失.*could not be persisted/);
});

test('读取保存过的内容：坏掉的项跳过并警告，预置值按值保存 / saved texts and preset values', () => {
  const warnings = [];
  const saved = [];
  const st = createStorage({
    texts: { ok: '{"n":1}', broken: '{not json' },
    values: { s: '123', t: 'true' },
    save: (items) => saved.push(items),
    warn: (m) => warnings.push(m)
  });
  assert.deepEqual(st.get('ok'), { n: 1 });
  assert.equal(st.get('broken'), '');
  assert.equal(typeof st.get('s'), 'string', '预置的字符串 "123" 不能变成数字');
  assert.equal(st.get('t'), 'true');
  assert.equal(warnings.length, 1);
  st.set('x', 1);
  assert.equal(saved[saved.length - 1].x, '1');
});

test('utf8Bytes 与 Buffer 计算的字节数一致 / utf8Bytes matches Buffer.byteLength', () => {
  for (const s of ['', 'abc', '中文', '😀', 'a中😀b', '\ud800']) {
    assert.equal(utf8Bytes(s), Buffer.byteLength(s, 'utf8'), JSON.stringify(s));
  }
});

test('浏览器启动失败时 audit.js 退出，不会被预览服务挂住 / audit.js exits when the browser cannot launch', () => {
  const script = path.join(__dirname, '..', 'audit.js');
  const mini = path.join(__dirname, '..', 'fixtures', 'mini');
  const started = Date.now();
  const r = spawnSync(process.execPath, [script, mini], {
    encoding: 'utf8',
    timeout: 30000,
    env: { ...process.env, WXP_CHROMIUM: path.join(__dirname, 'no-such-chromium') }
  });
  assert.notEqual(r.error && r.error.code, 'ETIMEDOUT', '进程被预览服务挂住了');
  assert.equal(r.status, 1, r.stderr);
  assert.ok(Date.now() - started < 30000);
});
