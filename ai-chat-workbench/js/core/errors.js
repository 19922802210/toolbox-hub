/**
 * 错误分类：把 HTTP 状态码、网络异常、流里的错误事件统一成几类「人话」。
 * 界面按 kind 查语言包（err.<kind>），detail 是服务器原话（已做 Key 掩码、截断）。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./util.js'));
  else {
    const ns = (root.AIWBCore = root.AIWBCore || {});
    ns.errors = factory(ns.util);
  }
})(typeof self !== 'undefined' ? self : this, function (util) {
  'use strict';

  /** 全部错误类型；语言包里每个都有 err.<kind> 文案 */
  const KINDS = [
    'aborted',
    'timeout',
    'offline',
    'csp',
    'network',
    'auth',
    'forbidden',
    'not_found',
    'payment',
    'quota',
    'rate_limit',
    'bad_request',
    'too_large',
    'server',
    'overloaded',
    'parse',
    'stream',
    'empty',
    'config',
    'unknown'
  ];

  const MAX_DETAIL = 300;

  /**
   * 带分类信息的错误。
   * kind 见 KINDS；status 是 HTTP 状态码（没有时为 0）；detail 是服务器原话（已掩码）；
   * partial 是出错前已经收到的部分回复（流式中途出错时保留）。
   */
  class ChatError extends Error {
    constructor(info) {
      super(info.detail || info.kind || 'error');
      this.name = 'ChatError';
      this.kind = info.kind || 'unknown';
      this.status = info.status || 0;
      this.detail = info.detail || '';
      this.partial = info.partial || null;
    }
  }

  function truncate(s) {
    const str = String(s == null ? '' : s)
      .replace(/\s+/g, ' ')
      .trim();
    return str.length > MAX_DETAIL ? str.slice(0, MAX_DETAIL) + '…' : str;
  }

  /**
   * 从各种错误响应体里取出服务器给的说明文字。
   * 兼容：{error:{message}}、{error:"..."}、{message}、{detail}、{msg}、{errors:[...]}、纯文本、HTML 错误页。
   * @param {*} body 字符串或已解析的对象
   * @param {string[]} [secrets] 需要掩码的密钥原文
   * @returns {string}
   */
  function extractServerMessage(body, secrets) {
    let obj = body;
    if (typeof body === 'string') {
      const parsed = util.safeJsonParse(body);
      if (parsed.ok) obj = parsed.value;
      else {
        // HTML 错误页只留可读文字
        const text = /<[a-z!/][\s\S]*>/i.test(body) ? body.replace(/<[^>]*>/g, ' ') : body;
        return util.maskSecrets(truncate(text), secrets);
      }
    }
    let msg = '';
    if (obj && typeof obj === 'object') {
      const e = obj.error;
      if (typeof e === 'string') msg = e;
      else if (e && typeof e === 'object') msg = e.message || e.msg || e.detail || e.type || e.code || '';
      if (!msg) msg = obj.message || obj.msg || obj.detail || obj.error_msg || '';
      if (!msg && Array.isArray(obj.errors) && obj.errors.length) {
        const first = obj.errors[0];
        msg = typeof first === 'string' ? first : (first && first.message) || '';
      }
      if (typeof msg !== 'string') msg = JSON.stringify(msg);
      const code = e && typeof e === 'object' && typeof e.code === 'string' && e.code !== msg ? e.code : '';
      if (code && msg) msg = msg + ' (' + code + ')';
    } else if (obj != null) msg = String(obj);
    return util.maskSecrets(truncate(msg), secrets);
  }

  /**
   * HTTP 错误分类。
   * @param {number} status
   * @param {string} detail 已提取的服务器说明
   * @returns {{kind: string, status: number, detail: string}}
   */
  function classifyHttp(status, detail) {
    const d = String(detail || '');
    let kind;
    if (status === 401) kind = 'auth';
    else if (status === 402) kind = 'payment';
    else if (status === 403) kind = 'forbidden';
    else if (status === 404 || status === 405) kind = 'not_found';
    else if (status === 408 || status === 504) kind = 'timeout';
    else if (status === 413) kind = 'too_large';
    else if (status === 429)
      kind = /quota|balance|insufficient|billing|credit|余额|额度/i.test(d) ? 'quota' : 'rate_limit';
    else if (status === 529 || (status === 503 && /overload/i.test(d))) kind = 'overloaded';
    else if (status >= 500) kind = 'server';
    else if (status === 400 || status === 422) {
      if (/context|too long|maximum.*tokens|token.*limit|超出|过长/i.test(d)) kind = 'too_large';
      else if (/insufficient.*(balance|quota)|余额不足/i.test(d)) kind = 'payment';
      else kind = 'bad_request';
    } else kind = 'unknown';
    return { kind, status, detail: d };
  }

  /**
   * fetch 抛出的异常分类（没有拿到 HTTP 响应的情况）。
   * 浏览器出于安全原因不会告诉网页「是 CORS 被拦还是网络不通」，两者都表现为 TypeError，
   * 所以这里统一归为 network，界面上把几种可能都列出来。
   * @param {*} err
   * @param {{aborted?: boolean, timedOut?: boolean, online?: boolean, cspBlocked?: boolean}} ctx
   * @returns {{kind: string, status: number, detail: string}}
   */
  function classifyFetchError(err, ctx) {
    const c = ctx || {};
    if (c.timedOut) return { kind: 'timeout', status: 0, detail: '' };
    if (c.aborted || (err && err.name === 'AbortError')) return { kind: 'aborted', status: 0, detail: '' };
    if (c.online === false) return { kind: 'offline', status: 0, detail: '' };
    if (c.cspBlocked) return { kind: 'csp', status: 0, detail: '' };
    const detail = truncate(err && err.message ? err.message : String(err || ''));
    return { kind: 'network', status: 0, detail };
  }

  /** 服务器拒绝了 stream 参数（不支持流式） */
  function rejectsStream(detail) {
    return /stream/i.test(String(detail || '')) && !rejectsStreamOptions(detail);
  }

  /** 服务器拒绝了 stream_options（不支持流式用量统计） */
  function rejectsStreamOptions(detail) {
    return /stream_options|include_usage/i.test(String(detail || ''));
  }

  return {
    KINDS,
    ChatError,
    extractServerMessage,
    classifyHttp,
    classifyFetchError,
    rejectsStream,
    rejectsStreamOptions
  };
});
