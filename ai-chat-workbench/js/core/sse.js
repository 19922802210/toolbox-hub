/**
 * 流式响应解析：SSE（text/event-stream）与 NDJSON（每行一个 JSON，Ollama 原生接口用）。
 *
 * SSE 按 WHATWG HTML 规范的「事件流解释」实现：
 * - 行结束符支持 \r\n、\n、\r，块边界落在 \r 和 \n 之间时会等下一块再判断；
 * - 以冒号开头的是注释行（服务商常用来保活），忽略；
 * - 字段名后的第一个空格去掉；多个 data 行用 \n 连接；
 * - 空行派发事件；data 为空时不派发；
 * - 开头的 BOM 去掉。
 * 与规范不同的一点：流结束时如果还有没被空行结束的事件，也派发出去（有的服务器最后不发空行）。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else (root.AIWBCore = root.AIWBCore || {}).sse = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /**
   * 创建增量 SSE 解析器。
   * @param {(event: {type: string, data: string, id: string, retry: number|null}) => void} onEvent
   * @param {{onComment?: (text: string) => void}} [options]
   * @returns {{feed: (text: string) => void, end: () => void}}
   */
  function createSSEParser(onEvent, options) {
    const opts = options || {};
    let buffer = '';
    let scanFrom = 0;
    let started = false;
    let dataLines = [];
    let eventType = '';
    let lastId = '';
    let retry = null;

    function dispatch() {
      if (!dataLines.length) {
        eventType = '';
        return;
      }
      const evt = { type: eventType || 'message', data: dataLines.join('\n'), id: lastId, retry };
      dataLines = [];
      eventType = '';
      onEvent(evt);
    }

    function processLine(line) {
      if (line === '') {
        dispatch();
        return;
      }
      if (line.charCodeAt(0) === 58 /* : */) {
        if (opts.onComment) opts.onComment(line.slice(1).replace(/^ /, ''));
        return;
      }
      const idx = line.indexOf(':');
      let field;
      let value;
      if (idx === -1) {
        field = line;
        value = '';
      } else {
        field = line.slice(0, idx);
        value = line.slice(idx + 1);
        if (value.charCodeAt(0) === 32) value = value.slice(1);
      }
      if (field === 'data') dataLines.push(value);
      else if (field === 'event') eventType = value;
      else if (field === 'id') {
        if (value.indexOf('\u0000') === -1) lastId = value;
      } else if (field === 'retry') {
        if (/^\d+$/.test(value)) retry = parseInt(value, 10);
      }
      // 其他字段按规范忽略
    }

    function drain(final) {
      let start = 0;
      let i = scanFrom;
      const len = buffer.length;
      while (i < len) {
        const ch = buffer.charCodeAt(i);
        if (ch === 10 || ch === 13) {
          if (ch === 13 && i + 1 === len && !final) break; // 可能是被切开的 \r\n，等下一块
          processLine(buffer.slice(start, i));
          if (ch === 13 && buffer.charCodeAt(i + 1) === 10) i++;
          start = i + 1;
        }
        i++;
      }
      buffer = buffer.slice(start);
      scanFrom = Math.max(0, i - start);
      if (scanFrom > buffer.length) scanFrom = buffer.length;
    }

    return {
      /** 喂入一段已解码的文本 */
      feed(text) {
        if (!text) return;
        let chunk = String(text);
        if (!started) {
          started = true;
          if (chunk.charCodeAt(0) === 0xfeff) chunk = chunk.slice(1);
        }
        buffer += chunk;
        drain(false);
      },
      /** 流结束：处理剩余内容 */
      end() {
        drain(true);
        if (buffer.length) {
          processLine(buffer);
          buffer = '';
          scanFrom = 0;
        }
        dispatch();
      }
    };
  }

  /**
   * 一次性解析整段 SSE 文本（不支持 ReadableStream 时的降级路径和测试用）。
   * @param {string} text
   * @returns {Array<{type: string, data: string, id: string, retry: number|null}>}
   */
  function parseSSEText(text) {
    const events = [];
    const p = createSSEParser((e) => events.push(e));
    p.feed(text);
    p.end();
    return events;
  }

  /**
   * 创建增量 NDJSON 解析器：每行一个 JSON 对象，空行忽略。
   * @param {(obj: *) => void} onObject
   * @param {(line: string, error: Error) => void} [onError] 某行不是合法 JSON 时调用
   * @returns {{feed: (text: string) => void, end: () => void}}
   */
  function createNDJSONParser(onObject, onError) {
    let buffer = '';
    function handle(line) {
      const s = line.trim();
      if (!s) return;
      let obj;
      try {
        obj = JSON.parse(s);
      } catch (e) {
        if (onError) onError(s, e);
        return;
      }
      onObject(obj);
    }
    return {
      feed(text) {
        if (!text) return;
        buffer += text;
        let idx;
        while ((idx = buffer.indexOf('\n')) !== -1) {
          handle(buffer.slice(0, idx));
          buffer = buffer.slice(idx + 1);
        }
      },
      end() {
        if (buffer) handle(buffer);
        buffer = '';
      }
    };
  }

  return { createSSEParser, parseSSEText, createNDJSONParser };
});
