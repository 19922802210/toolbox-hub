// hub-usage 云函数入口：只做依赖注入和路由，业务逻辑在 usage.js（Node 里可直接单测）。
// 只允许小程序通过 wx.cloud.callFunction 调用；不要为它开启 HTTP 访问服务（见 docs/phase2/deploy.md）。
'use strict';

const { createHandler } = require('./usage');

/**
 * @param {Function} loadSdk 返回已 init 的 wx-server-sdk；单测注入假对象
 */
function createMain(loadSdk) {
  let cloud = null;
  let handler = null;
  return async function main(event, context) {
    if (!cloud) cloud = loadSdk();
    if (!handler) handler = createHandler({ db: cloud.database(), env: require('process').env });
    return handler(event, { getWXContext: () => cloud.getWXContext(), context });
  };
}

// 懒加载 wx-server-sdk：单测不需要安装它
function loadWxServerSdk() {
  const sdk = require('wx-server-sdk');
  sdk.init({ env: sdk.DYNAMIC_CURRENT_ENV });
  return sdk;
}

exports.main = createMain(loadWxServerSdk);
exports.createMain = createMain;
