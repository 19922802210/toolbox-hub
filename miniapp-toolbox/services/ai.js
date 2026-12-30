// AI 调用唯一入口。页面不得直接访问云开发 AI
const core = require('./ai-core');
const usageService = require('./usage');
const { resolveModel } = require('../config/models');
const config = require('../utils/config');
const demo = require('./demo');

const IMAGE_OPTIONS = {
  modelName: core.IMAGE_MODEL,
  modelPath: 'cloudbase/wand/hunyuan-image/v35-generation',
  extractPath: 'choices.0.delta.image'
};
const FLUSH_MS = 80;
const STOP = {}; // 停止标记

const MOCK_TEXT = '这是示例回复：张三的周报已整理好。';

function createAi(deps = {}) {
  const usage = deps.usage || usageService;
  const now = deps.now || Date.now;
  const later = deps.setTimeout || ((fn, ms) => setTimeout(fn, ms));
  const cancel = deps.clearTimeout || ((t) => clearTimeout(t));
  const noTemperature = {}; // 本次启动内不接受温度的模型
  let mock = null;
  let demoOverride = null; // null：跟随 utils/config.isDemo()；true/false：测试强制指定
  let demoDelay = deps.demoDelay === undefined ? 30 : deps.demoDelay; // 演示打字机每块间隔（毫秒）
  const inputLimit = deps.inputTokenLimit || core.INPUT_TOKEN_LIMIT; // 单次输入估算上限
  const replier = demo.createReplier();
  const isDemo = () => (demoOverride === null ? (deps.isDemo || config.isDemo)() : demoOverride);

  const getWx = () => deps.wx || (typeof wx !== 'undefined' ? wx : null);
  const getAI = () => {
    const w = getWx();
    const AI = w && w.cloud && w.cloud.extend && w.cloud.extend.AI;
    if (!AI) throw core.coded('E_SDK_MISSING', 'no ai');
    return AI;
  };

  function setMock(value) {
    mock = value === true ? {} : value || null;
  }

  // 演示模式开关：传 true/false 强制，传 null 恢复跟随配置
  function setDemo(value) {
    demoOverride = value === null || value === undefined ? null : !!value;
  }

  // 演示打字机的块间隔（毫秒），测试里设为 0 可加速
  function setDemoDelay(ms) {
    demoDelay = Math.max(0, Number(ms) || 0);
  }

  function sdkVersion() {
    const w = getWx();
    try {
      return (w.getAppBaseInfo ? w.getAppBaseInfo() : w.getSystemInfoSync()).SDKVersion || '';
    } catch (e) {
      return '';
    }
  }

  function support() {
    if (mock) return { text: true, image: true, sdkVersion: 'mock' };
    if (isDemo()) return { text: true, image: true, sdkVersion: 'demo', demo: true };
    const version = sdkVersion();
    let text = true;
    try {
      getAI();
    } catch (e) {
      text = false;
    }
    const image = text && (!version || core.compareVersion(version, '3.17.4') >= 0);
    return { text, image, sdkVersion: version, reason: image ? '' : core.ERRORS.E_SDK_MISSING[0] };
  }

  function withTimeout(promise, ms) {
    return new Promise((resolve, reject) => {
      const timer = later(() => reject(core.coded('E_TIMEOUT', 'timeout')), ms);
      Promise.resolve(promise).then(
        (v) => {
          cancel(timer);
          resolve(v);
        },
        (e) => {
          cancel(timer);
          reject(e);
        }
      );
    });
  }

  function pickModel(model, onModelReplaced) {
    const r = resolveModel(model, now());
    if (r.replaced && onModelReplaced) onModelReplaced(model, r.model);
    return r.model;
  }

  const temperatureFor = (model, t) => (noTemperature[model] ? undefined : t);

  function record(model, used) {
    usage.record({
      model,
      kind: 'text',
      promptTokens: used.promptTokens,
      completionTokens: used.completionTokens,
      estimated: used.estimated
    });
  }

  async function chat({ model, messages, temperature, timeoutMs = 60000, onModelReplaced, onTrim }) {
    try {
      // 输入长度保护：超过上限先裁掉最早的对话，单条就超限时直接拒绝
      const fit = core.fitMessages(messages, inputLimit);
      if (fit.tooLong) throw core.coded('E_INPUT_TOO_LONG', 'input too long');
      if (fit.dropped && onTrim) onTrim(fit.dropped);
      messages = fit.messages;
      const id = pickModel(model, onModelReplaced);
      const call = (t) => {
        const req = core.buildChatRequest(id, messages, t);
        if (mock)
          return Promise.resolve(mock.chat ? mock.chat(req) : { choices: [{ message: { content: MOCK_TEXT } }] });
        // 演示模式：不调云开发，返回预置回复（不计入用量）
        if (isDemo()) return Promise.resolve({ choices: [{ message: { content: replier.pick(messages).text } }] });
        return getAI().createModel('cloudbase').generateText(req);
      };
      const t = temperatureFor(id, temperature);
      let res;
      try {
        res = await withTimeout(call(t), timeoutMs);
        if (res && res.error) throw res.error;
      } catch (e) {
        if (t === undefined || !core.isParamError(e)) throw e;
        noTemperature[id] = true;
        res = await withTimeout(call(undefined), timeoutMs);
      }
      const text = core.extractText(res);
      const used = core.extractUsage(res, messages, text);
      if (mock || !isDemo()) record(id, used);
      return { text, usage: used, model: id, trimmed: fit.dropped };
    } catch (e) {
      throw core.normalizeError(e);
    }
  }

  function mockStream() {
    let i = 0;
    const next = () =>
      new Promise((resolve) =>
        later(() => {
          if (i >= MOCK_TEXT.length) return resolve({ done: true });
          const value = MOCK_TEXT.slice(i, i + 3);
          i += 3;
          resolve({ value, done: false });
        }, 30)
      );
    return Promise.resolve({ textStream: { [Symbol.asyncIterator]: () => ({ next }) } });
  }

  function stream({ model, messages, temperature, onText, onDegrade, onModelReplaced, onTrim, timeoutMs = 60000 }) {
    const fit = core.fitMessages(messages, inputLimit);
    if (fit.tooLong) {
      return { done: Promise.reject(core.normalizeError(core.coded('E_INPUT_TOO_LONG', 'input too long'))), stop() {} };
    }
    if (fit.dropped && onTrim) onTrim(fit.dropped);
    messages = fit.messages;
    const trimmed = fit.dropped;
    let stopped = false;
    let fireStop;
    const stopSignal = new Promise((resolve) => {
      fireStop = () => resolve(STOP);
    });
    let iterator = null;
    let full = '';
    let sent = false;
    let pending = '';
    let timer = null;

    const flush = () => {
      if (timer) {
        cancel(timer);
        timer = null;
      }
      if (!pending) return;
      const delta = pending;
      pending = '';
      if (onText) onText(delta, full);
    };
    const close = () => {
      if (iterator && iterator.return) {
        try {
          Promise.resolve(iterator.return()).catch(() => {});
        } catch (e) {
          /* 忽略 */
        }
      }
    };
    const stop = () => {
      if (stopped) return;
      stopped = true;
      fireStop();
      close();
    };

    async function degrade(id, reason) {
      if (onDegrade) onDegrade(reason);
      const res = await Promise.race([chat({ model: id, messages, temperature, timeoutMs }), stopSignal]);
      if (res === STOP)
        return {
          text: '',
          usage: core.extractUsage(null, messages, ''),
          model: id,
          stopped: true,
          degraded: true,
          trimmed
        };
      if (onText) onText(res.text, res.text);
      return Object.assign(res, { stopped: false, degraded: true, trimmed });
    }

    // 首包前：发起请求并取第一块
    async function open(id, t) {
      const req = core.buildStreamInput(id, messages, t);
      let res;
      if (mock) {
        res = await (mock.stream ? mock.stream(req.data) : mockStream());
      } else if (isDemo()) {
        // 演示模式：把预置回复按块吐出，效果与真实流式一致，可停止
        res = { textStream: demo.textStream(replier.pick(messages).text, { delay: demoDelay, later }) };
      } else {
        const m = getAI().createModel('cloudbase');
        if (typeof m.streamText !== 'function' || !Symbol.asyncIterator) return null;
        sent = true;
        res = await m.streamText(req);
      }
      if (res && res.error) throw res.error;
      const source = res && res.textStream;
      if (!source || !source[Symbol.asyncIterator]) return null;
      iterator = source[Symbol.asyncIterator]();
      if (stopped) {
        close();
        return STOP;
      }
      return iterator.next();
    }

    async function run(id) {
      const t = temperatureFor(id, temperature);
      let first;
      let streamError = null;
      try {
        try {
          first = await Promise.race([withTimeout(open(id, t), timeoutMs), stopSignal]);
        } catch (e) {
          if (t === undefined || !core.isParamError(e)) throw e;
          noTemperature[id] = true;
          first = await Promise.race([withTimeout(open(id, undefined), timeoutMs), stopSignal]);
        }
      } catch (e) {
        close();
        throw e;
      }
      if (first === null) return degrade(id, 'no-stream');

      let step = first;
      // stopped 由 stop() 在别处修改，用函数读取，循环每次都拿到最新值
      const isStopped = () => stopped;
      try {
        while (step !== STOP && !isStopped() && !step.done) {
          if (step.value) {
            full += step.value;
            pending += step.value;
            if (!timer) timer = later(flush, FLUSH_MS);
          }
          step = await Promise.race([iterator.next(), stopSignal]);
        }
      } catch (e) {
        if (!full) throw e;
        streamError = core.normalizeError(e); // 保留已生成内容
      }
      flush();
      if (!full && !stopped) throw core.coded('E_EMPTY', 'empty stream');
      const used = core.extractUsage(null, messages, full);
      if (sent || mock) record(id, used);
      const result = { text: full, usage: used, model: id, stopped, degraded: false, trimmed };
      if (streamError) result.error = streamError;
      return result;
    }

    const done = Promise.resolve()
      .then(() => run(pickModel(model, onModelReplaced)))
      .catch((e) => {
        throw core.normalizeError(e);
      });
    return { done, stop };
  }

  async function image({ prompt, size = '1024x1024', seed, timeoutMs = 150000, onSlow } = {}) {
    let slow = null;
    try {
      const req = core.buildImageRequest(prompt, size, seed);
      if (!mock && !support().image) throw core.coded('E_SDK_MISSING', 'sdk too old');
      if (onSlow) slow = later(onSlow, 90000);
      const call = mock
        ? Promise.resolve(
            mock.image
              ? mock.image(req)
              : {
                  choices: [
                    {
                      delta: {
                        image: {
                          url: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWpUWwAAAABJRU5ErkJggg==',
                          width: 1,
                          height: 1
                        }
                      }
                    }
                  ]
                }
          )
        : isDemo()
          ? new Promise((resolve) =>
              later(() => resolve({ choices: [{ delta: { image: demo.pickImage(prompt) } }] }), demoDelay * 10)
            )
          : getAI().createModel(IMAGE_OPTIONS).generateText(req);
      const res = await withTimeout(call, timeoutMs);
      const img = core.extractImage(res);
      if (mock || !isDemo()) usage.record({ model: core.IMAGE_MODEL, kind: 'image' });
      return Object.assign(img, { size, prompt, usage: res.usage });
    } catch (e) {
      throw core.normalizeError(e);
    } finally {
      if (slow) cancel(slow);
    }
  }

  // 下载并永久保存。失败不抛错，返回 persisted:false 和远程地址
  function saveImage(url) {
    const w = getWx();
    const hostMatch = /^https?:\/\/([^/?#]+)/.exec(url);
    const host = hostMatch ? hostMatch[1] : '';
    const bad = (reason) => ({ path: url, persisted: false, reason, host });
    if (mock) return Promise.resolve(bad('mock'));
    // 演示占位图在小程序包内，不需要下载保存
    if (isDemo() || /^\/assets\/demo\//.test(url)) return Promise.resolve({ path: url, persisted: true, demo: true });
    return new Promise((resolve) => {
      w.downloadFile({
        url,
        success: (res) => {
          if (res.statusCode !== 200) return resolve(bad('download'));
          w.getFileSystemManager().saveFile({
            tempFilePath: res.tempFilePath,
            success: (s) => resolve({ path: s.savedFilePath, persisted: true }),
            fail: () => resolve(bad('quota'))
          });
        },
        fail: (e) => resolve(bad(/domain/.test((e && e.errMsg) || '') ? 'domain' : 'download'))
      });
    });
  }

  return { chat, stream, image, saveImage, support, setMock, setDemo, setDemoDelay, isDemo };
}

module.exports = Object.assign(createAi(), { createAi });
