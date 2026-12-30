// 二期云同步的资源点估算（docs/phase2/resource-estimate.md 的计算过程，可复算）。
// 用法：node scripts/resource-estimate.js            输出 Markdown 表格
//       node scripts/resource-estimate.js --en       输出英文 Markdown 表格（docs/phase2/resource-estimate.en.md）
//       node scripts/resource-estimate.js --json     输出 JSON
// 官方单价变化时改 RATES；使用习惯的假设改 PROFILES；每次调用的数据库请求数来自单测
// （test/phase2-sync.test.js、test/phase2-usage.test.js 里「数据库调用次数」两个用例）。

// 资源点单价（1000 点 ≈ 1 元）。来源：云数据库环境计费概述
// https://cloud.tencent.com/document/product/876/140498 ，环境-出流量见 https://cloud.tencent.com/document/product/876/127357
// 核对日期 2026-12-30
const RATES = {
  fnCallPer10k: 13.3, // 云函数调用次数：13.3 点 / 万次
  fnGBs: 0.11108, // 云函数资源使用量：0.11108 点 / GBs
  fnEgressPerGB: 800, // 云函数外网出流量：800 点 / GB
  dbCallPer10k: 200, // 文档型数据库调用次数：200 点 / 万次
  dbStoragePerGBDay: 40, // 文档型数据库容量：40 点 / GB / 天
  mpApiPer10k: 200, // 小程序 API 调用次数：200 点 / 万次（假设每次 callFunction 计 1 次）
  cbApiPer10k: 100, // 云开发 API 调用次数：100 点 / 万次（假设云函数里的每次数据库请求也计 1 次，保守口径才算）
  envEgressPerGB: 800, // 环境-出流量：800 点 / GB（2026-12-21 起计量，假设云函数返回给小程序的数据计入）
  logTrafficPerGB: 350, // 日志流量：350 点 / GB
  aiCallPer10k: 10 // AI 调用次数：10 点 / 万次
};

const PLANS = { free: 3000, personal: 40000, standard: 330000 }; // 每月资源点

// 每次调用的计费时长（秒，含约 10% 冷启动的分摊）与配置内存（GB）。都是假设，未在真实环境测量
const FUNCTIONS = {
  sync: { memoryGB: 0.25, seconds: 0.4 },
  usage: { memoryGB: 0.125, seconds: 0.3 },
  aiText: { memoryGB: 0.125, seconds: 15 },
  aiImage: { memoryGB: 0.125, seconds: 60 }
};

// 每次调用的数据库请求数（单测实测的代码路径）
const DB_OPS = {
  pull: 2, // 每日配额 1 + 查询 1
  pushBase: 4, // 每日配额 1 + 读现状 1 + 读占用 1 + 写占用 1，另加每条 1 次
  report: 2, // 条件累加 1 + 读当天合计 1（当天第一次 3 次，忽略）
  mine: 1,
  stats: 2,
  ai: 2 // 占用额度 1 + 记账 1
};

const KB = 1024;
const GB = 1024 * 1024 * 1024;
const LOG_BYTES_PER_CALL = 1.2 * KB; // 每次调用的系统日志 + 一行业务日志（假设）
const STORAGE_OVERHEAD = 1.5; // 索引、字段名等额外占用（假设）

// 三类用户画像（每个日活用户每天）。nameEn 是英文表里的画像名
const PROFILES = {
  light: {
    name: '轻度',
    nameEn: 'Light',
    pulls: 3, // 每天打开 3 次左右，每次最多自动同步 1 次（间隔 15 分钟以上）
    pushes: 1,
    itemsPerPush: 3,
    reports: 1,
    pageViews: 0, // 打开云同步页查看用量 / 占用（每次 2 个调用）
    pulledItems: 0, // 从别的设备拉下来的条目
    avgItemKB: 4,
    storageMB: 0.5,
    aiText: 0,
    aiImage: 0
  },
  medium: {
    name: '中度',
    nameEn: 'Medium',
    pulls: 8,
    pushes: 3,
    itemsPerPush: 5,
    reports: 2,
    pageViews: 1,
    pulledItems: 15,
    avgItemKB: 8,
    storageMB: 3,
    aiText: 0,
    aiImage: 0
  },
  heavy: {
    name: '重度',
    nameEn: 'Heavy',
    pulls: 20,
    pushes: 10,
    itemsPerPush: 6,
    reports: 4,
    pageViews: 3,
    pulledItems: 60,
    avgItemKB: 15,
    storageMB: 8,
    aiText: 0,
    aiImage: 0
  },
  heavyAi: {
    name: '重度 + 服务端生成',
    nameEn: 'Heavy + server-side generation',
    pulls: 20,
    pushes: 10,
    itemsPerPush: 6,
    reports: 4,
    pageViews: 3,
    pulledItems: 60,
    avgItemKB: 15,
    storageMB: 8,
    aiText: 20, // 每天 20 次 hub-ai 生文
    aiImage: 3 // 每天 3 张 hub-ai 生图
  }
};

const round = (n, d = 2) => Math.round(n * 10 ** d) / 10 ** d;

/**
 * 估算一个画像每个日活用户每天消耗的资源点。
 * @returns {{calls: number, dbOps: number, items: object, minimal: number, conservative: number}}
 */
function estimateProfile(p, rates = RATES) {
  const syncCalls = p.pulls + p.pushes + p.reports + p.pageViews * 2;
  const aiCalls = p.aiText + p.aiImage;
  const calls = syncCalls + aiCalls;
  const dbOps =
    p.pulls * DB_OPS.pull +
    p.pushes * (DB_OPS.pushBase + p.itemsPerPush) +
    p.reports * DB_OPS.report +
    p.pageViews * (DB_OPS.mine + DB_OPS.stats) +
    aiCalls * DB_OPS.ai;
  const gbs =
    (p.pulls + p.pushes + p.pageViews) * FUNCTIONS.sync.memoryGB * FUNCTIONS.sync.seconds +
    (p.reports + p.pageViews) * FUNCTIONS.usage.memoryGB * FUNCTIONS.usage.seconds +
    p.aiText * FUNCTIONS.aiText.memoryGB * FUNCTIONS.aiText.seconds +
    p.aiImage * FUNCTIONS.aiImage.memoryGB * FUNCTIONS.aiImage.seconds;
  // 返回给小程序的数据：拉下来的条目 + 每次响应约 1KB 的外层；AI 生文回复约 2KB
  const responseBytes = p.pulledItems * p.avgItemKB * KB + calls * KB + p.aiText * 2 * KB;
  // 云函数访问外部（AI 请求体，保守算作外网出流量）：生文约 8KB，生图约 1KB
  const fnEgressBytes = p.aiText * 8 * KB + p.aiImage * KB;
  const items = {
    fnCalls: (calls / 10000) * rates.fnCallPer10k,
    fnGBs: gbs * rates.fnGBs,
    dbCalls: (dbOps / 10000) * rates.dbCallPer10k,
    dbStorage: ((p.storageMB * STORAGE_OVERHEAD) / 1024) * rates.dbStoragePerGBDay,
    aiCalls: (aiCalls / 10000) * rates.aiCallPer10k,
    // 以下几项是否计量、怎么计量，官方文档没有写到调用粒度，保守口径才计入
    mpApi: (calls / 10000) * rates.mpApiPer10k,
    cbApi: (dbOps / 10000) * rates.cbApiPer10k,
    envEgress: (responseBytes / GB) * rates.envEgressPerGB,
    fnEgress: (fnEgressBytes / GB) * rates.fnEgressPerGB,
    logs: ((calls * LOG_BYTES_PER_CALL) / GB) * rates.logTrafficPerGB
  };
  const minimal = items.fnCalls + items.fnGBs + items.dbCalls + items.dbStorage + items.aiCalls;
  const conservative = minimal + items.mpApi + items.cbApi + items.envEgress + items.fnEgress + items.logs;
  Object.keys(items).forEach((k) => {
    items[k] = round(items[k], 4);
  });
  return { calls, dbOps, gbs: round(gbs, 3), items, minimal: round(minimal, 3), conservative: round(conservative, 3) };
}

/** 全部画像：每人每天 / 每月，个人版每月 40,000 点按保守口径能支撑的日活 */
function estimate(rates = RATES) {
  const out = {};
  Object.keys(PROFILES).forEach((key) => {
    const r = estimateProfile(PROFILES[key], rates);
    out[key] = Object.assign(r, {
      name: PROFILES[key].name,
      monthMinimal: round(r.minimal * 30, 1),
      monthConservative: round(r.conservative * 30, 1),
      dauPersonal: Math.floor(PLANS.personal / 30 / r.conservative),
      dauFree: Math.floor(PLANS.free / 30 / r.conservative)
    });
  });
  return out;
}

// 结论表的表头：中文表原样嵌入 resource-estimate.md §1，英文表原样嵌入 resource-estimate.en.md §1（单测逐字比对）
const TABLE_HEADERS = {
  zh: '| 画像 | 云函数调用 / 天 | 数据库请求 / 天 | 每人每天（最低口径） | 每人每天（保守口径） | 每人每月（保守口径） | 个人版能支撑的日活 |',
  en: '| Profile | Cloud function calls / day | Database requests / day | Per user per day (minimum basis) | Per user per day (conservative basis) | Per user per month (conservative basis) | Daily active users the personal plan supports |'
};

/**
 * 结论表（Markdown）。renderMarkdown() 是中文表；renderMarkdown('en') 是英文表（数字相同，表头和画像名换成英文）。
 * 第二个参数可以传自己算的结果；旧写法 renderMarkdown(result) 仍然输出中文表。
 */
function renderMarkdown(lang = 'zh', result = estimate()) {
  if (lang && typeof lang === 'object') return renderMarkdown('zh', lang);
  if (!Object.hasOwn(TABLE_HEADERS, lang)) {
    throw new RangeError(`不支持的语言：${lang}（可用 ${Object.keys(TABLE_HEADERS).join('、')}）`);
  }
  const rows = Object.keys(result).map((k) => {
    const r = result[k];
    const name = lang === 'en' && PROFILES[k] && PROFILES[k].nameEn ? PROFILES[k].nameEn : r.name;
    return `| ${name} | ${r.calls} | ${r.dbOps} | ${r.minimal} | ${r.conservative} | ${r.monthConservative} | ${r.dauPersonal} |`;
  });
  return [TABLE_HEADERS[lang], '|---|---|---|---|---|---|---|'].concat(rows).join('\n');
}

if (require.main === module) {
  if (process.argv.includes('--json')) console.log(JSON.stringify(estimate(), null, 2));
  else console.log(renderMarkdown(process.argv.includes('--en') ? 'en' : 'zh'));
}

module.exports = { RATES, PLANS, FUNCTIONS, DB_OPS, PROFILES, estimateProfile, estimate, renderMarkdown };
