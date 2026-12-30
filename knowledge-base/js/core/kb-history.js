/**
 * 笔记历史快照的策略（什么时候存、存多少）。存取由界面层的存储模块完成。
 *
 * 规则：
 * - 每篇最多保留 20 个快照，超出时删掉最旧的。
 * - 自动保存很频繁，不能每次都存：只有距上一个快照超过 5 分钟，才把「这次保存之前的内容」存一份，
 *   相当于记录每段编辑开始前的样子；内容和上一个快照相同则不存。
 * - 重命名、恢复旧版本、导入覆盖、批量改写链接之前，无条件先存一份（reason 记录原因）。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./kb-util.js'));
  else root.KBHistory = factory(root.KBUtil);
})(typeof self !== 'undefined' ? self : this, function (U) {
  'use strict';

  const MAX_SNAPSHOTS = 20;
  const MIN_INTERVAL = 5 * 60 * 1000;
  const REASONS = ['edit', 'rename', 'restore', 'import', 'link-update', 'manual', 'mention'];

  /**
   * 自动保存时是否需要先存一个快照。
   * @param {{lastSnapshot?: {time: number, body: string}|null, prevBody: string, newBody: string, now: number, interval?: number}} p
   * @returns {boolean}
   */
  function shouldSnapshot(p) {
    const prev = p.prevBody == null ? '' : String(p.prevBody);
    if (prev === String(p.newBody == null ? '' : p.newBody)) return false;
    if (!prev.trim()) return false;
    const last = p.lastSnapshot;
    if (!last) return true;
    if (last.body === prev) return false;
    return p.now - last.time >= (p.interval == null ? MIN_INTERVAL : p.interval);
  }

  /**
   * 生成快照记录。
   * @param {{id: string, title: string, body: string}} note
   * @param {string} reason
   * @param {number} [now]
   */
  function makeSnapshot(note, reason, now) {
    return {
      id: U.uid('h'),
      noteId: note.id,
      time: now || Date.now(),
      title: note.title,
      body: note.body,
      reason: REASONS.includes(reason) ? reason : 'edit',
      size: (note.body || '').length
    };
  }

  /**
   * 按时间倒序保留最新的 max 个，返回要删除的快照。
   * @param {{id: string, time: number}[]} list
   * @param {number} [max]
   * @returns {{keep: object[], remove: object[]}}
   */
  function prune(list, max) {
    const m = max == null ? MAX_SNAPSHOTS : max;
    const sorted = list.slice().sort((a, b) => b.time - a.time);
    return { keep: sorted.slice(0, m), remove: sorted.slice(m) };
  }

  return { MAX_SNAPSHOTS, MIN_INTERVAL, REASONS, shouldSnapshot, makeSnapshot, prune };
});
