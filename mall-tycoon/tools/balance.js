#!/usr/bin/env node
'use strict';
// 本目录不在根 ESLint 配置的 Node 目录列表里，这里声明用到的 Node 全局变量
/* global __dirname, process */
/**
 * 平衡脚本 / balance tool：4 种策略各跑 N 局，统计胜率、平均评分、破产率与各指标分布。
 *
 * 用法 / usage:
 *   node tools/balance.js                    标准难度，每种策略 200 局 / standard, 200 games each
 *   node tools/balance.js --games 50         每种策略 50 局 / 50 games each
 *   node tools/balance.js --difficulty hard  easy | standard | hard
 *   node tools/balance.js --seed abc         种子前缀（第 i 局的种子是 abc-i）/ seed prefix
 *   node tools/balance.js --markdown zh      输出可以直接贴进 docs/game-design.md 的表格（zh 或 en）
 *   node tools/balance.js --json             输出 JSON
 *
 * 所有策略用同一组种子（共同随机数），差别只来自策略本身。
 * 退出码：0 正常；2 参数错误。
 */

const path = require('path');
const { BALANCE } = require(path.join(__dirname, '..', 'js', 'core', 'balance.js'));
const Engine = require(path.join(__dirname, '..', 'js', 'core', 'engine.js'));
const { STRATEGY_IDS, runGame } = require(path.join(__dirname, 'strategies.js'));

const NAMES = {
  conservative: { zh: '保守', en: 'Conservative' },
  aggressive: { zh: '激进营销', en: 'Aggressive marketing' },
  cheap: { zh: '只省钱', en: 'Cost-cutting only' },
  balanced: { zh: '均衡', en: 'Balanced' }
};

function quantile(values, p) {
  if (!values.length) return 0;
  const a = values.slice().sort((x, y) => x - y);
  const pos = (a.length - 1) * p;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return a[lo] + (a[hi] - a[lo]) * (pos - lo);
}

function mean(values) {
  return values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0;
}

function stdev(values) {
  const m = mean(values);
  return values.length > 1 ? Math.sqrt(values.reduce((a, b) => a + (b - m) * (b - m), 0) / (values.length - 1)) : 0;
}

/**
 * 跑模拟并汇总。
 * @param {{games?:number, difficulty?:string, seed?:string, strategies?:string[], balance?:object}} [opts]
 * @returns {{difficulty:string, games:number, seed:string, rows:object[]}}
 */
function simulate(opts) {
  const o = opts || {};
  const games = o.games || 200;
  const difficulty = o.difficulty || 'standard';
  const seed = o.seed || 'balance';
  const E = Engine.create(o.balance || BALANCE);
  const rows = [];
  for (const id of o.strategies || STRATEGY_IDS) {
    const results = [];
    for (let i = 0; i < games; i++) results.push(runGame(E, id, seed + '-' + i, { difficulty }));
    const pick = (f) => results.map(f);
    const scores = pick((r) => r.score);
    const dist = (values) => ({
      mean: mean(values),
      p10: quantile(values, 0.1),
      p50: quantile(values, 0.5),
      p90: quantile(values, 0.9)
    });
    rows.push({
      strategy: id,
      games,
      passRate: results.filter((r) => r.passed).length / games,
      bankruptRate: results.filter((r) => r.reason === 'bankrupt').length / games,
      disasterRate: results.filter((r) => r.reason === 'accident').length / games,
      avgScore: mean(scores),
      scoreStd: stdev(scores),
      score: dist(scores),
      cumNet: dist(pick((r) => r.cumNet)),
      occupancy: dist(pick((r) => r.avgOccupancy)),
      traffic: dist(pick((r) => r.avgIndex)),
      satisfaction: dist(pick((r) => r.avgSat)),
      security: dist(pick((r) => r.avgSecurity)),
      reputation: dist(pick((r) => r.finalRep)),
      incidents: mean(pick((r) => r.incidents)),
      accidents: mean(pick((r) => r.accidents)),
      inspectionsFailed: mean(pick((r) => r.inspectionsFailed)),
      results
    });
  }
  return { difficulty, games, seed, rows };
}

// ———————————————————— 输出 ————————————————————

const pct = (x) => (x * 100).toFixed(0) + '%';
const f1 = (x) => x.toFixed(1);
const f2 = (x) => x.toFixed(2);
const wan = (x) => (x / 10000).toFixed(0);
const range = (d, f) => `${f(d.p10)} / ${f(d.p50)} / ${f(d.p90)}`;

const COLUMNS = [
  { zh: '策略', en: 'Strategy', get: (r, lang) => NAMES[r.strategy][lang] },
  { zh: '胜率', en: 'Pass rate', get: (r) => pct(r.passRate) },
  { zh: '平均评分', en: 'Avg score', get: (r) => f1(r.avgScore) },
  { zh: '评分标准差', en: 'Score SD', get: (r) => f1(r.scoreStd) },
  { zh: '破产率', en: 'Bankrupt', get: (r) => pct(r.bankruptRate) },
  { zh: '安全事故出局', en: 'Safety disaster', get: (r) => pct(r.disasterRate) }
];

const DIST_COLUMNS = [
  { zh: '策略', en: 'Strategy', get: (r, lang) => NAMES[r.strategy][lang] },
  { zh: '评分 P10/P50/P90', en: 'Score P10/P50/P90', get: (r) => range(r.score, f1) },
  { zh: '累计净利润（万元）', en: 'Cumulative profit (10k CNY)', get: (r) => range(r.cumNet, wan) },
  { zh: '平均出租率', en: 'Avg occupancy', get: (r) => range(r.occupancy, pct) },
  { zh: '平均客流指数', en: 'Avg footfall index', get: (r) => range(r.traffic, f2) },
  { zh: '平均安全指数', en: 'Avg safety index', get: (r) => range(r.security, f1) },
  { zh: '期末口碑', en: 'Final reputation', get: (r) => range(r.reputation, f1) },
  { zh: '治安事件 / 局', en: 'Incidents / game', get: (r) => f1(r.incidents) },
  { zh: '消防不合格 / 局', en: 'Failed inspections / game', get: (r) => f2(r.inspectionsFailed) }
];

function textTable(rows, cols) {
  const head = cols.map((c) => c.zh + ' / ' + c.en);
  const body = rows.map((r) => cols.map((c) => String(c.get(r, 'zh'))));
  const width = (s) => Array.from(s).reduce((w, ch) => w + (/[\u3000-\u9fff\uff00-\uffef]/.test(ch) ? 2 : 1), 0);
  const widths = head.map((h, i) => Math.max(width(h), ...body.map((b) => width(b[i]))));
  const pad = (s, w) => s + ' '.repeat(Math.max(0, w - width(s)));
  const line = (cells) => cells.map((c, i) => pad(c, widths[i])).join('  ');
  return [line(head), widths.map((w) => '-'.repeat(w)).join('  '), ...body.map(line)].join('\n');
}

function markdownTable(rows, cols, lang) {
  const head = '| ' + cols.map((c) => c[lang]).join(' | ') + ' |';
  const sep = '|' + cols.map(() => '---').join('|') + '|';
  const body = rows.map((r) => '| ' + cols.map((c) => c.get(r, lang)).join(' | ') + ' |');
  return [head, sep, ...body].join('\n');
}

function parseArgs(argv) {
  const args = { games: 200, difficulty: 'standard', seed: 'balance', markdown: null, json: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => {
      const v = argv[++i];
      if (v === undefined) throw new Error('参数缺少取值 / missing value for ' + a);
      return v;
    };
    if (a === '--games') {
      args.games = Number(next());
      if (!Number.isInteger(args.games) || args.games < 1 || args.games > 100000) {
        throw new Error('--games 要是 1~100000 的整数 / --games must be an integer 1-100000');
      }
    } else if (a === '--difficulty') {
      args.difficulty = next();
      if (!BALANCE.difficulty[args.difficulty]) {
        throw new Error('--difficulty 只能是 easy / standard / hard');
      }
    } else if (a === '--seed') args.seed = next();
    else if (a === '--markdown') {
      args.markdown = next();
      if (!['zh', 'en'].includes(args.markdown)) throw new Error('--markdown 只能是 zh 或 en');
    } else if (a === '--json') args.json = true;
    else if (a === '-h' || a === '--help') args.help = true;
    else throw new Error('不认识的参数 / unknown argument: ' + a);
  }
  return args;
}

function main(argv) {
  let args;
  try {
    args = parseArgs(argv);
  } catch (e) {
    console.error(e.message);
    return 2;
  }
  if (args.help) {
    console.log(
      'node tools/balance.js [--games N] [--difficulty easy|standard|hard] [--seed prefix] [--markdown zh|en] [--json]'
    );
    return 0;
  }
  const t0 = Date.now();
  const res = simulate(args);
  if (args.json) {
    const slim = Object.assign({}, res, { rows: res.rows.map((r) => Object.assign({}, r, { results: undefined })) });
    console.log(JSON.stringify(slim, null, 2));
    return 0;
  }
  if (args.markdown) {
    console.log(markdownTable(res.rows, COLUMNS, args.markdown));
    console.log('');
    console.log(markdownTable(res.rows, DIST_COLUMNS, args.markdown));
    return 0;
  }
  const diffName = { easy: '轻松 / easy', standard: '标准 / standard', hard: '困难 / hard' }[res.difficulty];
  console.log(
    `平衡模拟 / balance simulation：难度 / difficulty ${diffName}，每种策略 / games per strategy ${res.games}，`
  );
  console.log(`种子 / seeds ${res.seed}-0 … ${res.seed}-${res.games - 1}`);
  console.log('');
  console.log(textTable(res.rows, COLUMNS));
  console.log('');
  console.log('分布（P10 / P50 / P90）/ distributions (P10 / P50 / P90)');
  console.log(textTable(res.rows, DIST_COLUMNS));
  console.log('');
  console.log(`用时 / elapsed ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  return 0;
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));

module.exports = { simulate, markdownTable, COLUMNS, DIST_COLUMNS, NAMES, quantile, stdev };
