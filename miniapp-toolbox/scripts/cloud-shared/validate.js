// 云函数共享模块（权威版本在 scripts/cloud-shared/，改完运行 node scripts/sync-cloud-shared.js）。
//
// 输入校验小工具：类型、长度、范围、可序列化。校验失败一律抛 E_INVALID（带字段名），
// 不把用户传来的值写进错误信息。
'use strict';

const { fail } = require('./errors');

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

/** UTF-8 字节数（不依赖 Buffer，Node 与小程序都能用） */
function utf8Bytes(text) {
  const s = String(text);
  let n = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c < 0x80) n += 1;
    else if (c < 0x800) n += 2;
    else if (c >= 0xd800 && c <= 0xdbff && i + 1 < s.length && (s.charCodeAt(i + 1) & 0xfc00) === 0xdc00) {
      // 只有后面紧跟低位代理时才是一对（4 字节）；落单的代理项按 UTF-8 编码时会换成 U+FFFD（3 字节），与 Buffer.byteLength 一致
      n += 4;
      i++;
    } else n += 3;
  }
  return n;
}

/**
 * 字符串。
 * @param {*} v
 * @param {{field: string, min?: number, max?: number, pattern?: RegExp, optional?: boolean, def?: string}} o
 */
function str(v, o) {
  if (v === undefined || v === null) {
    if (o.optional) return o.def === undefined ? '' : o.def;
    throw fail('E_INVALID', { field: o.field, reason: 'required' });
  }
  if (typeof v !== 'string') throw fail('E_INVALID', { field: o.field, reason: 'type' });
  const min = o.min || 0;
  if (v.length < min) throw fail('E_INVALID', { field: o.field, reason: 'short' });
  if (o.max !== undefined && v.length > o.max) throw fail('E_INVALID', { field: o.field, reason: 'long', max: o.max });
  if (o.pattern && !o.pattern.test(v)) throw fail('E_INVALID', { field: o.field, reason: 'format' });
  return v;
}

/** 整数，范围闭区间 */
function int(v, o) {
  if (v === undefined || v === null) {
    if (o.optional) return o.def;
    throw fail('E_INVALID', { field: o.field, reason: 'required' });
  }
  if (typeof v !== 'number' || !Number.isInteger(v)) throw fail('E_INVALID', { field: o.field, reason: 'type' });
  if (o.min !== undefined && v < o.min) throw fail('E_INVALID', { field: o.field, reason: 'range' });
  if (o.max !== undefined && v > o.max) throw fail('E_INVALID', { field: o.field, reason: 'range', max: o.max });
  return v;
}

/** 有限数字（可带小数），范围闭区间 */
function num(v, o) {
  if (v === undefined || v === null) {
    if (o.optional) return o.def;
    throw fail('E_INVALID', { field: o.field, reason: 'required' });
  }
  if (typeof v !== 'number' || !Number.isFinite(v)) throw fail('E_INVALID', { field: o.field, reason: 'type' });
  if ((o.min !== undefined && v < o.min) || (o.max !== undefined && v > o.max))
    throw fail('E_INVALID', { field: o.field, reason: 'range' });
  return v;
}

function bool(v, o) {
  if (v === undefined || v === null) return !!o.def;
  if (typeof v !== 'boolean') throw fail('E_INVALID', { field: o.field, reason: 'type' });
  return v;
}

function oneOf(v, list, field) {
  if (!list.includes(v)) throw fail('E_INVALID', { field, reason: 'value' });
  return v;
}

/**
 * 检查是否为「纯 JSON 数据」：只含对象、数组、字符串、有限数字、布尔、null，嵌套不超过 depth 层。
 * 返回 JSON 文本，调用方用它算大小、入库。
 */
function jsonText(v, { field, depth = 16 } = {}) {
  const walk = (x, d) => {
    if (d > depth) throw fail('E_INVALID', { field, reason: 'depth' });
    if (x === null || typeof x === 'string' || typeof x === 'boolean') return;
    if (typeof x === 'number') {
      if (!Number.isFinite(x)) throw fail('E_INVALID', { field, reason: 'number' });
      return;
    }
    if (Array.isArray(x)) {
      x.forEach((y) => walk(y, d + 1));
      return;
    }
    if (typeof x === 'object' && Object.getPrototypeOf(x) === Object.prototype) {
      Object.keys(x).forEach((k) => walk(x[k], d + 1));
      return;
    }
    throw fail('E_INVALID', { field, reason: 'type' });
  };
  walk(v, 0);
  return JSON.stringify(v);
}

module.exports = { isObj, utf8Bytes, str, int, num, bool, oneOf, jsonText };
