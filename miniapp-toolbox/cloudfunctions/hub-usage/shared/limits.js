// 云函数共享模块（权威版本在 scripts/cloud-shared/，改完运行 node scripts/sync-cloud-shared.js）。
//
// 每个用户的上限（按北京时间自然日计）。默认值偏保守，目的是让个人版套餐的资源点不会被
// 少数用户或被改过的客户端耗光。需要调整时不用改代码：在云开发控制台给云函数加环境变量，
// 变量名是 HUB_LIMIT_ 加下面键名的大写下划线形式，例如 HUB_LIMIT_AI_TEXT=30。
// 估算依据见 docs/phase2/resource-estimate.md。
'use strict';

const { DEFAULT_SOURCES } = require('./caller');

const MB = 1024 * 1024;

const DEFAULTS = {
  // hub-sync：每天调用次数、写入条数、写入字节
  syncCalls: 200,
  syncWrites: 1500,
  syncBytes: 8 * MB,
  // 每个用户云端最多占用的字节数与文档数（含墓碑），超出后拒绝新增
  userBytes: 10 * MB,
  userItems: 2000,
  // hub-usage：每天上报次数
  usageReports: 100,
  // hub-ai：每天服务端生文次数、生图张数、服务端生文 Token
  aiText: 50,
  aiImage: 10,
  aiTokens: 300000,
  // 小程序端直接调用 AI（基础库的 AI 扩展接口）的每日提示线：只能提示，不能强制
  clientCalls: 300,
  clientTokens: 1000000,
  clientImages: 30,
  // 单个云函数实例内的突发限制（每用户每分钟），挡住短时间刷接口
  burstPerMinute: 30,
  aiBurstPerMinute: 6,
  aiConcurrent: 2
};

// 每个键允许的取值范围，环境变量超出范围时用默认值
const RANGES = {
  syncCalls: [1, 5000],
  syncWrites: [1, 50000],
  syncBytes: [1024, 200 * MB],
  userBytes: [MB, 500 * MB],
  userItems: [100, 100000],
  usageReports: [1, 5000],
  aiText: [0, 5000],
  aiImage: [0, 1000],
  aiTokens: [0, 100000000],
  clientCalls: [0, 100000],
  clientTokens: [0, 1000000000],
  clientImages: [0, 10000],
  burstPerMinute: [1, 600],
  aiBurstPerMinute: [1, 120],
  aiConcurrent: [1, 10]
};

const envName = (key) => 'HUB_LIMIT_' + key.replace(/[A-Z]/g, (c) => '_' + c).toUpperCase();

/**
 * 读取上限：默认值 + 环境变量覆盖。
 * @param {object} [env] 环境变量对象（入口文件传 require('process').env）
 */
function readLimits(env = {}) {
  const out = Object.assign({}, DEFAULTS);
  Object.keys(DEFAULTS).forEach((key) => {
    const raw = env[envName(key)];
    if (raw === undefined || raw === '') return;
    const n = Number(raw);
    const [min, max] = RANGES[key];
    if (Number.isInteger(n) && n >= min && n <= max) out[key] = n;
  });
  // 允许的调用来源，逗号分隔；只能在默认集合里收窄，不能放开到 wx_http 等来源
  const src = String(env.HUB_ALLOWED_SOURCES || '')
    .split(',')
    .map((s) => s.trim())
    .filter((s) => DEFAULT_SOURCES.includes(s));
  out.allowedSources = src.length ? src : DEFAULT_SOURCES.slice();
  return out;
}

/** 返回给小程序展示用的上限（不含内部参数） */
function publicLimits(limits) {
  const pick = (keys) => keys.reduce((o, k) => Object.assign(o, { [k]: limits[k] }), {});
  return pick([
    'syncCalls',
    'syncWrites',
    'syncBytes',
    'userBytes',
    'userItems',
    'aiText',
    'aiImage',
    'aiTokens',
    'clientCalls',
    'clientTokens',
    'clientImages'
  ]);
}

module.exports = { DEFAULTS, RANGES, readLimits, publicLimits, envName };
