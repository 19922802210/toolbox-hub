// hub-ai 云函数入口（可选能力）：只做依赖注入和路由，业务逻辑在 ai.js（Node 里可直接单测）。
// 只允许小程序通过 wx.cloud.callFunction 调用；不要为它开启 HTTP 访问服务（见 docs/phase2/deploy.md），
// 不要把它包装成对外接口——本项目不提供网关、反向代理或 token 转发。
'use strict';

const { createHandler } = require('./ai');

/**
 * @param {Function} loadSdk 返回已 init 的 wx-server-sdk；单测注入假对象
 */
function createMain(loadSdk) {
  let cloud = null;
  let handler = null;
  return async function main(event, context) {
    if (!cloud) cloud = loadSdk();
    if (!handler) {
      handler = createHandler({
        db: cloud.database(),
        env: require('process').env,
        openapi: cloud.openapi,
        // 以本次调用的用户身份创建实例（wx-server-sdk 4.0.3-beta.2 及以上才生效）；每次调用各建一个
        createUserAI: (ev, ctx, timeout) =>
          cloud.createNewInstance({ env: cloud.DYNAMIC_CURRENT_ENV, user: { event: ev, context: ctx }, timeout }).ai()
      });
    }
    return handler(event, { getWXContext: () => cloud.getWXContext(), context });
  };
}

// 懒加载 wx-server-sdk：单测不需要安装它。生图耗时长，单次 HTTP 超时放宽到 150 秒
function loadWxServerSdk() {
  const sdk = require('wx-server-sdk');
  sdk.init({ env: sdk.DYNAMIC_CURRENT_ENV, timeout: 150000 });
  return sdk;
}

exports.main = createMain(loadWxServerSdk);
exports.createMain = createMain;
