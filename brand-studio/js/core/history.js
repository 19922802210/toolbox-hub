/* 品牌设计生成器 · 撤销 / 重做（纯逻辑）
 * 快照式：每次提交保存「文档 + 色卡 + 选区」的 JSON 字符串。Logo 文档通常只有几 KB，
 * 200 步也只占一两 MB，换来的是实现简单、不会因为某个操作漏写逆操作而出错。
 * 连续的同类操作（方向键微调、拖动滑块）在 coalesceMs 内合并成一步。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else (root.BrandStudio = root.BrandStudio || {}).History = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const DEFAULT_LIMIT = 200;

  /**
   * @param {object} initial 初始快照
   * @param {{limit?:number}} [opts]
   */
  function create(initial, opts) {
    const limit = Math.max(2, (opts && opts.limit) || DEFAULT_LIMIT);
    return { stack: [JSON.stringify(initial)], labels: [''], index: 0, limit, lastKey: null, lastTime: 0 };
  }

  /**
   * 记录一步。与当前快照完全相同时不记录。
   * @param {object} h
   * @param {object} snapshot
   * @param {{label?:string, key?:string, now?:number, coalesceMs?:number}} [opts]
   * @returns {boolean} 是否产生了新的一步（合并也算 true）
   */
  function push(h, snapshot, opts) {
    const o = opts || {};
    const s = JSON.stringify(snapshot);
    if (s === h.stack[h.index]) return false;
    const now = o.now === undefined ? Date.now() : o.now;
    const window = o.coalesceMs === undefined ? 800 : o.coalesceMs;
    const canMerge =
      o.key && o.key === h.lastKey && now - h.lastTime <= window && h.index === h.stack.length - 1 && h.index > 0;
    if (canMerge) {
      h.stack[h.index] = s;
      h.lastTime = now;
      return true;
    }
    h.stack.splice(h.index + 1);
    h.labels.splice(h.index + 1);
    h.stack.push(s);
    h.labels.push(o.label || '');
    if (h.stack.length > h.limit) {
      const drop = h.stack.length - h.limit;
      h.stack.splice(0, drop);
      h.labels.splice(0, drop);
    }
    h.index = h.stack.length - 1;
    h.lastKey = o.key || null;
    h.lastTime = now;
    return true;
  }

  function canUndo(h) {
    return h.index > 0;
  }

  function canRedo(h) {
    return h.index < h.stack.length - 1;
  }

  /** 撤销：返回上一步快照（对象），不能撤销时返回 null */
  function undo(h) {
    if (!canUndo(h)) return null;
    h.index -= 1;
    h.lastKey = null;
    return JSON.parse(h.stack[h.index]);
  }

  function redo(h) {
    if (!canRedo(h)) return null;
    h.index += 1;
    h.lastKey = null;
    return JSON.parse(h.stack[h.index]);
  }

  function current(h) {
    return JSON.parse(h.stack[h.index]);
  }

  /** 撤销 / 重做按钮的提示文字用：即将撤销的那一步的名称 */
  function undoLabel(h) {
    return canUndo(h) ? h.labels[h.index] : '';
  }

  function redoLabel(h) {
    return canRedo(h) ? h.labels[h.index + 1] : '';
  }

  /** 可撤销的步数 */
  function depth(h) {
    return h.index;
  }

  function reset(h, snapshot) {
    h.stack = [JSON.stringify(snapshot)];
    h.labels = [''];
    h.index = 0;
    h.lastKey = null;
    h.lastTime = 0;
  }

  /** 打断合并（例如拖动结束后，下一次微调应当另起一步） */
  function seal(h) {
    h.lastKey = null;
  }

  return {
    DEFAULT_LIMIT,
    create,
    push,
    canUndo,
    canRedo,
    undo,
    redo,
    current,
    undoLabel,
    redoLabel,
    depth,
    reset,
    seal
  };
});
