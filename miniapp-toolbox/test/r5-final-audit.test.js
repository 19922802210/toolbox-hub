'use strict';
// 内核质量线终审（FA-02）：云函数共享校验里的 UTF-8 字节数要和真实编码一致。
// 落单的代理项（高位后面不是低位、单独的低位）按 UTF-8 编码时换成 U+FFFD，占 3 字节。
const test = require('node:test');
const assert = require('node:assert/strict');
const { utf8Bytes } = require('../scripts/cloud-shared/validate.js');

test('云函数校验：UTF-8 字节数与 Buffer.byteLength 一致，含落单的代理项 / utf8Bytes matches Buffer.byteLength, lone surrogates included', () => {
  const samples = [
    '',
    'abc',
    'é中😀',
    '\ud800',
    '\udc00',
    '\ud800a',
    '\ud800中',
    '\ud800é',
    '\ud800\ud83d\ude00',
    '\udc00\ud800',
    '中\ud800\udc00中',
    '\u07ff\u0800\uffff'
  ];
  for (const s of samples) {
    assert.equal(utf8Bytes(s), Buffer.byteLength(s, 'utf8'), JSON.stringify(s));
  }
  // 固定种子的随机组合
  const pool = ['a', 'é', '中', '😀', '\ud800', '\udc00', '\u07ff', '\u0800', '\uffff'];
  let seed = 7;
  const next = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed;
  };
  for (let k = 0; k < 2000; k += 1) {
    let s = '';
    const n = 1 + (next() % 12);
    for (let i = 0; i < n; i += 1) s += pool[next() % pool.length];
    assert.equal(utf8Bytes(s), Buffer.byteLength(s, 'utf8'), JSON.stringify(s));
  }
});
