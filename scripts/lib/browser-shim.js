'use strict';
/**
 * 让所有 Playwright 脚本都认 WXP_CHROMIUM（已有的 Chromium 路径）：用 NODE_OPTIONS=--require 预加载。
 * 各模块的端到端脚本直接 launch()，没有统一的浏览器路径入口；云电脑上通常是现成的 Chromium，
 * 版本和 playwright-core 要的下载版不一定一致，这里在 launch 时补上 executablePath。
 * 没设置 WXP_CHROMIUM 时什么都不做。
 */
const Module = require('module');

const executablePath = process.env.WXP_CHROMIUM;
if (executablePath) {
  const original = Module._load;
  const patched = new WeakSet();
  Module._load = function (request, ...rest) {
    const exports = original.call(this, request, ...rest);
    if (/(^|[\\/])playwright(-core)?([\\/]|$)/.test(request) && exports && exports.chromium && !patched.has(exports.chromium)) {
      patched.add(exports.chromium);
      const launch = exports.chromium.launch.bind(exports.chromium);
      exports.chromium.launch = (opts = {}) => launch({ executablePath, ...opts });
    }
    return exports;
  };
}
