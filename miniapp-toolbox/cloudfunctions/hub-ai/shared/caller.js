// 云函数共享模块（权威版本在 scripts/cloud-shared/，改完运行 node scripts/sync-cloud-shared.js）。
//
// 调用方身份：只信 cloud.getWXContext() 返回的 OPENID，绝不读 event 里的 openid、userId、_openid、
// userInfo 等字段（这些都可能被改过的客户端伪造）。同时检查调用来源 SOURCE：
// 只接受小程序客户端与开发者工具，拒绝 HTTP API（wx_http）、定时触发、跨账号调用等其他来源，
// 这样云函数和里面的 AI 能力不会被小程序以外的调用方使用。
// SOURCE 枚举见 https://developers.weixin.qq.com/miniprogram/dev/wxcloudservice/wxcloud/reference-sdk-api/utils/Cloud.getWXContext.html
'use strict';

const { fail } = require('./errors');
const { userKey, logKey } = require('./ids');

// 默认允许的来源：小程序客户端、微信开发者工具（模拟器）、开发者工具本地调试
const DEFAULT_SOURCES = ['wx_client', 'wx_devtools', 'wx_localdebug'];
const OPENID_RE = /^[A-Za-z0-9_-]{6,64}$/;

/**
 * 解析并校验调用方。
 * @param {object} wxContext cloud.getWXContext() 的返回值
 * @param {{allowedSources?: string[]}} [options]
 * @returns {{openid: string, appid: string, source: string, userKey: string, logKey: string}}
 * @throws {HubError} E_CROSS_ACCOUNT | E_SOURCE_DENIED | E_NO_USER
 */
function resolveCaller(wxContext, options = {}) {
  const ctx = wxContext && typeof wxContext === 'object' ? wxContext : {};
  const allowed = Array.isArray(options.allowedSources) ? options.allowedSources : DEFAULT_SOURCES;
  // 跨账号（环境共享）调用：调用方是别的小程序，不在本方案的服务范围内
  if (ctx.FROM_APPID || ctx.FROM_OPENID) throw fail('E_CROSS_ACCOUNT');
  // SOURCE 必须整串命中（云函数互相调用时会是「wx_client,scf」这样的链路，不接受）
  const source = typeof ctx.SOURCE === 'string' ? ctx.SOURCE : '';
  if (!allowed.includes(source)) throw fail('E_SOURCE_DENIED');
  const openid = ctx.OPENID;
  if (typeof openid !== 'string' || !OPENID_RE.test(openid)) throw fail('E_NO_USER');
  return {
    openid,
    appid: typeof ctx.APPID === 'string' ? ctx.APPID : '',
    source,
    userKey: userKey(openid),
    logKey: logKey(openid)
  };
}

module.exports = { resolveCaller, DEFAULT_SOURCES };
