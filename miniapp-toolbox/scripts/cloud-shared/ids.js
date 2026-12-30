// 云函数共享模块（权威版本在 scripts/cloud-shared/，改完运行 node scripts/sync-cloud-shared.js）。
//
// 文档 ID 规则：全部由「服务端取到的 OPENID + 业务键」做 SHA-256 得到。
// 好处：1）同一个业务键在不同用户之间不会撞 ID；2）客户端没法通过传参指到别人的文档；
// 3）ID 里看不出 OPENID 原文。查询时仍然同时带 _openid 条件，双重保险。
'use strict';

const crypto = require('crypto');

const sha = (text) => crypto.createHash('sha256').update(String(text), 'utf8').digest('hex');

/** 用户摘要键（32 位十六进制），用于拼文档 ID */
const userKey = (openid) => sha('hub:user:' + openid).slice(0, 32);

/** 日志里只出现 8 位摘要，便于排查同一用户的连续请求，又不暴露 OPENID */
const logKey = (openid) => userKey(openid).slice(0, 8);

/** hub_items 文档 ID：同一用户的同一种数据的同一个键唯一 */
const itemId = (openid, kind, key) => 'i_' + sha('hub:item:' + openid + '\u0000' + kind + '\u0000' + key).slice(0, 40);

/** hub_usage 文档 ID：每个用户每天一条 */
const usageId = (openid, day) => 'u_' + userKey(openid) + '_' + day;

/** hub_meta 文档 ID：每个用户一条（云端占用统计） */
const metaId = (openid) => 'm_' + userKey(openid);

module.exports = { sha, userKey, logKey, itemId, usageId, metaId };
