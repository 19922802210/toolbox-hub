'use strict';
/**
 * 单测辅助：假的 fetch 与可控的 ReadableStream 响应。不发任何真实网络请求。
 * 文件名不以 .test.js 结尾，不会被当成测试运行。
 */

const encoder = new TextEncoder();

/**
 * 生成一个流式响应：按顺序吐出 chunks（字符串或 Uint8Array），每块之间可延迟；
 * 请求的 signal 被中断时，像真实 fetch 一样让读取抛出 AbortError。
 * @param {Array<string|Uint8Array>} chunks
 * @param {{status?: number, headers?: object, delayMs?: number, signal?: AbortSignal, hangAfter?: number}} [opts]
 *   hangAfter：吐出这么多块之后不再返回数据（用于测试超时 / 停止）
 */
function streamResponse(chunks, opts) {
  const o = opts || {};
  let i = 0;
  const body = new ReadableStream({
    start(controller) {
      if (o.signal) {
        const onAbort = () => {
          try {
            controller.error(new DOMException('The operation was aborted.', 'AbortError'));
          } catch (e) {
            // 已关闭
          }
        };
        if (o.signal.aborted) onAbort();
        else o.signal.addEventListener('abort', onAbort, { once: true });
      }
    },
    async pull(controller) {
      if (o.hangAfter !== undefined && i >= o.hangAfter) {
        await new Promise(() => {}); // 永远不返回，等 abort
      }
      if (o.delayMs) await new Promise((r) => setTimeout(r, o.delayMs));
      if (o.signal && o.signal.aborted) return;
      if (i >= chunks.length) {
        controller.close();
        return;
      }
      const c = chunks[i++];
      controller.enqueue(typeof c === 'string' ? encoder.encode(c) : c);
    }
  });
  return new Response(body, {
    status: o.status || 200,
    headers: Object.assign({ 'content-type': 'text/event-stream' }, o.headers || {})
  });
}

function jsonResponse(obj, status, headers) {
  return new Response(typeof obj === 'string' ? obj : JSON.stringify(obj), {
    status: status || 200,
    headers: Object.assign({ 'content-type': 'application/json' }, headers || {})
  });
}

/**
 * 假 fetch：handler(url, init, callIndex) 返回 Response（或抛异常模拟网络错误）。
 * 记录每次调用，方便断言请求体和请求头。
 */
function fakeFetch(handler) {
  const calls = [];
  const fn = async (url, init) => {
    const call = {
      url,
      init,
      body: init && init.body ? JSON.parse(init.body) : undefined,
      headers: (init && init.headers) || {}
    };
    calls.push(call);
    return handler(url, init, calls.length - 1);
  };
  fn.calls = calls;
  return fn;
}

/** OpenAI 风格的 SSE 文本 */
function openaiChunks(pieces, usage) {
  const out = pieces.map(
    (p) => 'data: ' + JSON.stringify({ choices: [{ index: 0, delta: { content: p }, finish_reason: null }] }) + '\n\n'
  );
  out.push('data: ' + JSON.stringify({ choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] }) + '\n\n');
  if (usage) out.push('data: ' + JSON.stringify({ choices: [], usage }) + '\n\n');
  out.push('data: [DONE]\n\n');
  return out;
}

/** 测试用的「看起来像 Key」的值：运行时拼出来，仓库文件里没有完整的敏感形态 */
function fakeKey(tag) {
  return ['sk', 'test' + (tag || '') + 'Abc123def456ghi789jkl'].join('-');
}

module.exports = { streamResponse, jsonResponse, fakeFetch, openaiChunks, fakeKey };
