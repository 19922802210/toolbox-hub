// 云函数共享模块（权威版本在 scripts/cloud-shared/，改完运行 node scripts/sync-cloud-shared.js）。
//
// 单实例内的突发限制：每个用户在 60 秒滑动窗口内最多 perMinute 次。
// 只在同一个云函数实例里有效（实例之间不共享内存），作用是零成本地挡住短时间连点或脚本刷接口；
// 跨实例的准确限制靠 hub_usage 里的每日配额，必要时再在控制台给函数配置「客户端维度限频」。
'use strict';

const WINDOW_MS = 60 * 1000;
const MAX_KEYS = 5000; // 防止内存无限增长

/**
 * @param {{perMinute: number, now?: Function}} o
 * @returns {{hit: (key: string) => boolean, size: () => number}}
 */
function createBurstLimiter(o) {
  const now = o.now || Date.now;
  const hits = new Map();
  function prune(t) {
    if (hits.size <= MAX_KEYS) return;
    for (const [k, list] of hits) {
      if (!list.length || t - list[list.length - 1] > WINDOW_MS) hits.delete(k);
      if (hits.size <= MAX_KEYS / 2) break;
    }
  }
  return {
    /** 记一次；返回 false 表示本分钟已超限（超限的这次不计入） */
    hit(key) {
      const t = now();
      const list = (hits.get(key) || []).filter((x) => t - x < WINDOW_MS);
      if (list.length >= o.perMinute) {
        hits.set(key, list);
        return false;
      }
      list.push(t);
      hits.set(key, list);
      prune(t);
      return true;
    },
    size: () => hits.size
  };
}

/** 同一用户同时进行中的请求数（AI 调用较慢，避免一个用户占满环境的 AI 并发） */
function createConcurrency(max) {
  const running = new Map();
  return {
    enter(key) {
      const n = running.get(key) || 0;
      if (n >= max) return false;
      running.set(key, n + 1);
      return true;
    },
    leave(key) {
      const n = (running.get(key) || 1) - 1;
      if (n <= 0) running.delete(key);
      else running.set(key, n);
    },
    count: (key) => running.get(key) || 0
  };
}

module.exports = { createBurstLimiter, createConcurrency, WINDOW_MS };
