'use strict';
/** 测试共用：创建引擎、按策略推进月份、处理待决事件、深度检查数值 */
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const { BALANCE, PARAM_DOCS } = require(path.join(ROOT, 'js/core/balance.js'));
const Engine = require(path.join(ROOT, 'js/core/engine.js'));
const Strategies = require(path.join(ROOT, 'tools/strategies.js'));

const E = Engine.create(BALANCE);

/** 每个待决事件选第一个可选的选项 */
function resolveFirst(engine, s) {
  let guard = 0;
  while (s.pending.length && guard++ < 20) {
    const ev = s.pending[0];
    const opt = engine.eventOptions(s, ev).find((x) => x.av.ok);
    const r = engine.respondEvent(s, ev.uid, opt.opt.id);
    if (!r.ok) throw new Error('respondEvent failed: ' + r.error);
  }
}

/**
 * 按策略推进 n 个月（或直到结束），返回每月报表。
 * @param {string|null} policy 策略名；null 表示什么都不做，只处理事件
 */
function play(engine, s, policy, n) {
  const reports = [];
  for (let i = 0; i < n && s.phase === 'decision'; i++) {
    if (policy) Strategies.POLICIES[policy](engine, s);
    resolveFirst(engine, s);
    const r = engine.endMonth(s);
    if (!r.ok) throw new Error('endMonth failed: ' + r.error);
    reports.push(r.report);
  }
  return reports;
}

/** 深度遍历：找出所有 NaN / Infinity / undefined 的位置 */
function badNumbers(obj, at, out) {
  out = out || [];
  at = at || '$';
  if (typeof obj === 'number') {
    if (!Number.isFinite(obj)) out.push(at);
  } else if (obj === undefined) out.push(at + ' (undefined)');
  else if (Array.isArray(obj)) obj.forEach((x, i) => badNumbers(x, at + '[' + i + ']', out));
  else if (obj && typeof obj === 'object') for (const k of Object.keys(obj)) badNumbers(obj[k], at + '.' + k, out);
  return out;
}

module.exports = { ROOT, BALANCE, PARAM_DOCS, Engine, E, Strategies, resolveFirst, play, badNumbers };
