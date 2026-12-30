// hub-sync 云函数入口：只做依赖注入和路由，业务逻辑在 sync.js（Node 里可直接单测）。
// 只允许小程序通过 wx.cloud.callFunction 调用；不要为它开启 HTTP 访问服务（见 docs/phase2/deploy.md）。
// 云函数里不需要任何密钥：环境用 DYNAMIC_CURRENT_ENV，身份用 getWXContext()。
'use strict';

const { createHandler } = require('./sync');

/**
 * @param {Function} loadSdk 返回已 init 的 wx-server-sdk；单测注入假对象
 * @returns {(event: object, context: object) => Promise<object>}
 */
function createMain(loadSdk) {
  let cloud = null;
  let handler = null;
  return async function main(event, context) {
    if (!cloud) cloud = loadSdk();
    if (!handler) handler = createHandler({ db: cloud.database(), env: require('process').env });
    // getWXContext 只能在 main 执行期间调用（官方说明），所以每次调用现取
    return handler(event, { getWXContext: () => cloud.getWXContext(), context });
  };
}

// 懒加载：只有在云端真正运行时才 require('wx-server-sdk')，单测不需要安装它
function loadWxServerSdk() {
  const sdk = require('wx-server-sdk');
  sdk.init({ env: sdk.DYNAMIC_CURRENT_ENV });
  return sdk;
}

exports.main = createMain(loadWxServerSdk);
exports.createMain = createMain;
