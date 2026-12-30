/**
 * Token 粗估与上下文裁剪。
 *
 * 不同模型的分词器差别很大，浏览器里也不适合塞一个几 MB 的词表，所以这里只做粗估：
 * - 中日韩字符：每字约 1 token；
 * - 连续的拉丁字母 / 数字（一个词）：约 字符数 / 4（四舍五入，至少 1）；
 * - 其他可见符号：每个约 1 token；空白不计；
 * - 每条消息额外约 4 token（角色、分隔符）。
 * 结果只用于提示「大概多长」和按 Token 上限裁剪上下文，界面上都标了「约」。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else (root.AIWBCore = root.AIWBCore || {}).tokens = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const PER_MESSAGE = 4;
  // 中日韩统一表意文字、扩展 A、兼容表意、假名、谚文、中文标点
  const CJK_RE = /[\u3000-\u303f\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uffef]/;

  /**
   * 粗估一段文本的 token 数。
   * @param {string} text
   * @returns {number}
   */
  function estimateTokens(text) {
    const s = String(text || '');
    if (!s) return 0;
    let tokens = 0;
    let word = 0;
    const flushWord = () => {
      if (word) tokens += Math.max(1, Math.round(word / 4));
      word = 0;
    };
    for (const ch of s) {
      if (/[A-Za-z0-9]/.test(ch)) {
        word++;
        continue;
      }
      flushWord();
      if (/\s/.test(ch)) continue;
      if (CJK_RE.test(ch)) tokens += 1;
      else if (ch.codePointAt(0) > 0xffff)
        tokens += 2; // 表情等补充平面字符
      else tokens += 1;
    }
    flushWord();
    return tokens;
  }

  /**
   * 粗估一组消息（含系统提示词）的 token 数。
   * @param {Array<{content: string}>} messages
   * @param {string} [system]
   * @returns {number}
   */
  function estimateMessages(messages, system) {
    let total = 0;
    if (system && String(system).trim()) total += estimateTokens(system) + PER_MESSAGE;
    (messages || []).forEach((m) => {
      total += estimateTokens(m && m.content) + PER_MESSAGE;
    });
    return total;
  }

  /**
   * 判断一条历史消息能不能进上下文：用户消息有内容即可；
   * 助手消息要有内容（出错且没内容的不发，停止时已生成的部分照发）。
   */
  function usable(m) {
    if (!m || typeof m.content !== 'string' || !m.content.trim()) return false;
    if (m.role === 'user') return true;
    if (m.role === 'assistant') return m.status !== 'streaming';
    return false;
  }

  /**
   * 选出要发送的上下文。
   * @param {Array<object>} history 会话里的全部消息（按时间顺序，最后一条通常是刚发的用户消息）
   * @param {{limit?: number, tokenLimit?: number, system?: string}} [opts]
   *   limit：最多带几条历史消息（0 = 不限）；tokenLimit：粗估 token 上限（0 = 不限）
   * @returns {{messages: Array<{role: string, content: string}>, dropped: number, tokens: number}}
   */
  function selectContext(history, opts) {
    const o = opts || {};
    const all = (history || []).filter(usable).map((m) => ({ role: m.role, content: m.content }));
    let picked = all;
    const limit = Number(o.limit) || 0;
    if (limit > 0 && picked.length > limit) picked = picked.slice(picked.length - limit);
    const tokenLimit = Number(o.tokenLimit) || 0;
    if (tokenLimit > 0) {
      // 从最早的开始丢，最后一条（当前问题）始终保留
      while (picked.length > 1 && estimateMessages(picked, o.system) > tokenLimit) picked = picked.slice(1);
    }
    // 上下文不能以助手消息开头（部分接口要求第一条是用户）
    while (picked.length > 1 && picked[0].role !== 'user') picked = picked.slice(1);
    return { messages: picked, dropped: all.length - picked.length, tokens: estimateMessages(picked, o.system) };
  }

  return { estimateTokens, estimateMessages, selectContext, PER_MESSAGE };
});
