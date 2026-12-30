// 云函数共享模块（权威版本在 scripts/cloud-shared/，改完运行 node scripts/sync-cloud-shared.js）。
//
// 日志：每次调用一行 JSON，只记录函数名、动作、错误码、条数、字节数、耗时和 8 位用户摘要。
// 不记录 OPENID 原文、对话内容、提示词、收藏内容等任何用户数据；字段白名单之外的一律丢弃。
// 注意：日志也计费（日志流量与存储量），所以每次调用只写一行。
'use strict';

const FIELDS = ['action', 'code', 'ms', 'n', 'bytes', 'user', 'source', 'conflicts', 'model'];

function safeEntry(fn, entry) {
  const out = { fn };
  FIELDS.forEach((k) => {
    const v = entry && entry[k];
    if (typeof v === 'number' && Number.isFinite(v)) out[k] = v;
    else if (typeof v === 'string' && v.length <= 48) out[k] = v;
  });
  return out;
}

/**
 * @param {string} fn 云函数名
 * @param {{log: Function}} [sink] 默认 console，单测注入
 */
function createLogger(fn, sink) {
  const target = sink || console;
  return function log(entry) {
    try {
      target.log(JSON.stringify(safeEntry(fn, entry)));
    } catch (e) {
      /* 日志失败不影响业务 */
    }
  };
}

module.exports = { createLogger, safeEntry, FIELDS };
