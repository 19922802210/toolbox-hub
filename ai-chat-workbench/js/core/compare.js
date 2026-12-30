/**
 * 并排对比的纯逻辑：新建对比、增删栏、评分与「最佳」、发送目标、每栏统计、领先者、栏宽调整。
 * 调度（同时发起多个请求、各自停止）在界面层 js/ui/runner.js，这里只放可测试的数据操作。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./util.js'));
  else {
    const ns = (root.AIWBCore = root.AIWBCore || {});
    ns.compare = factory(ns.util);
  }
})(typeof self !== 'undefined' ? self : this, function (util) {
  'use strict';

  const MIN_COLUMNS = 2;
  const MAX_COLUMNS = 4;

  function emptyParams() {
    return { temperature: null, topP: null, maxTokens: null };
  }

  function newColumn(modelKey) {
    return { id: util.uid('col'), modelKey, params: emptyParams(), messages: [], rating: 0, best: false, width: 1 };
  }

  /**
   * 新建对比记录。
   * @param {{modelKeys: string[], presetId?: string, systemPrompt?: string, contextLimit?: number, now?: number}} args
   * @returns {object}
   * @throws {Error} 模型数量不在 2~4 之间
   */
  function createCompare(args) {
    const keys = (args.modelKeys || []).filter(Boolean);
    if (keys.length < MIN_COLUMNS || keys.length > MAX_COLUMNS) throw new Error('columns');
    const now = args.now || Date.now();
    return {
      v: 1,
      id: util.uid('cmp'),
      title: '',
      pinned: false,
      createdAt: now,
      updatedAt: now,
      presetId: args.presetId === undefined ? 'preset-general' : args.presetId,
      systemPrompt: args.systemPrompt || '',
      contextLimit: typeof args.contextLimit === 'number' ? args.contextLimit : 20,
      columns: keys.map(newColumn)
    };
  }

  function findColumn(cmp, colId) {
    return (cmp.columns || []).find((c) => c.id === colId) || null;
  }

  /** 加一栏（最多 4 栏），返回新栏；已满返回 null */
  function addColumn(cmp, modelKey) {
    if (cmp.columns.length >= MAX_COLUMNS) return null;
    const col = newColumn(modelKey);
    cmp.columns.push(col);
    return col;
  }

  /** 删一栏（至少保留 2 栏），成功返回 true */
  function removeColumn(cmp, colId) {
    if (cmp.columns.length <= MIN_COLUMNS) return false;
    const idx = cmp.columns.findIndex((c) => c.id === colId);
    if (idx === -1) return false;
    cmp.columns.splice(idx, 1);
    return true;
  }

  /** 打分 1~5；再点一次同样的分数表示取消（变回 0） */
  function setRating(cmp, colId, rating) {
    const col = findColumn(cmp, colId);
    if (!col) return 0;
    const r = util.clamp(Math.round(Number(rating) || 0), 0, 5);
    col.rating = col.rating === r ? 0 : r;
    return col.rating;
  }

  /** 标记 / 取消「最佳」，同一条对比只能有一栏是最佳 */
  function toggleBest(cmp, colId) {
    const col = findColumn(cmp, colId);
    if (!col) return false;
    const next = !col.best;
    cmp.columns.forEach((c) => (c.best = false));
    col.best = next;
    return next;
  }

  /**
   * 发送目标解析成栏 ID 列表：'all' 表示全部，否则是某一栏的 ID。
   * @returns {string[]}
   */
  function targetColumns(cmp, target) {
    if (!target || target === 'all') return cmp.columns.map((c) => c.id);
    return findColumn(cmp, target) ? [target] : [];
  }

  function latestAssistant(col) {
    for (let i = col.messages.length - 1; i >= 0; i--) if (col.messages[i].role === 'assistant') return col.messages[i];
    return null;
  }

  /** 第一条用户消息（对比的「问题」） */
  function firstQuestion(cmp) {
    for (const col of cmp.columns) {
      const m = col.messages.find((x) => x.role === 'user');
      if (m) return m.content;
    }
    return '';
  }

  /**
   * 某一栏最近一次回复的统计。
   * @returns {{status: string, ttftMs: number|null, totalMs: number|null, chars: number|null, usage: object|null, usageEstimated: boolean, charsPerSec: number|null}|null}
   */
  function columnStats(col) {
    const m = latestAssistant(col);
    if (!m) return null;
    const s = m.stats || {};
    const chars = typeof s.chars === 'number' ? s.chars : util.countChars(m.content);
    const gen = s.totalMs != null && s.ttftMs != null ? s.totalMs - s.ttftMs : null;
    return {
      status: m.status,
      ttftMs: s.ttftMs != null ? s.ttftMs : null,
      totalMs: s.totalMs != null ? s.totalMs : null,
      chars,
      usage: s.usage || null,
      usageEstimated: !!s.usageEstimated,
      charsPerSec: gen && gen > 0 ? (chars / gen) * 1000 : null
    };
  }

  /**
   * 各项指标的领先栏（只统计已完成的回复）：首字最快、总耗时最短。
   * @returns {{ttft: string|null, total: string|null}}
   */
  function leaders(cmp) {
    let ttft = null;
    let total = null;
    let bestTtft = Infinity;
    let bestTotal = Infinity;
    const done = cmp.columns.filter((c) => {
      const s = columnStats(c);
      return s && s.status === 'done';
    });
    if (done.length < 2) return { ttft: null, total: null };
    done.forEach((c) => {
      const s = columnStats(c);
      if (s.ttftMs != null && s.ttftMs < bestTtft) {
        bestTtft = s.ttftMs;
        ttft = c.id;
      }
      if (s.totalMs != null && s.totalMs < bestTotal) {
        bestTotal = s.totalMs;
        total = c.id;
      }
    });
    return { ttft, total };
  }

  /** 等宽 */
  function equalWidths(n) {
    return Array.from({ length: n }, () => 1);
  }

  /**
   * 拖动第 index 与 index+1 栏之间的分隔条。宽度用 fr 单位（相对比例）。
   * @param {number[]} widths 当前各栏的 fr 值
   * @param {number} index 分隔条左侧栏的下标
   * @param {number} deltaPx 拖动距离（向右为正）
   * @param {number} totalPx 所有栏的总像素宽度
   * @param {number} minPx 每栏最小像素宽度
   * @returns {number[]} 新的 fr 值（两栏之和保持不变）
   */
  function resizePair(widths, index, deltaPx, totalPx, minPx) {
    const out = widths.slice();
    if (index < 0 || index >= out.length - 1 || !(totalPx > 0)) return out;
    const sum = out.reduce((a, b) => a + b, 0);
    const frPerPx = sum / totalPx;
    const pair = out[index] + out[index + 1];
    const min = Math.min(pair / 2, (minPx || 0) * frPerPx);
    const left = util.clamp(out[index] + deltaPx * frPerPx, min, pair - min);
    out[index] = Math.round(left * 1000) / 1000;
    out[index + 1] = Math.round((pair - left) * 1000) / 1000;
    return out;
  }

  return {
    MIN_COLUMNS,
    MAX_COLUMNS,
    createCompare,
    findColumn,
    addColumn,
    removeColumn,
    setRating,
    toggleBest,
    targetColumns,
    latestAssistant,
    firstQuestion,
    columnStats,
    leaders,
    equalWidths,
    resizePair
  };
});
