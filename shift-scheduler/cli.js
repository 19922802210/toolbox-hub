#!/usr/bin/env node
/* 命令行：批量排班与自动化测试用，复用网页里同一套纯逻辑（js/core/）。
 *
 *   node cli.js project.json --out result.json [--xlsx out.xlsx] [--csv out.csv] [--seed 42]
 *   node cli.js --sample security-12 --out result.json
 *   node cli.js --help
 *
 * 退出码：0 = 排出来了；2 = 排不出来（结果里带诊断）或时限内没找到；1 = 参数或输入文件有误。
 */
/* global process, __dirname, Buffer */
'use strict';

const fs = require('fs');
const path = require('path');

const core = (name) => require(path.join(__dirname, 'js', 'core', name));
const M = core('model.js');
const Solver = core('solver.js');
const V = core('validator.js');
const Dg = core('diagnose.js');
const Score = core('score.js');
const IO = core('io.js');
const Samples = core('samples.js');
const Desc = core('describe.js');
const Xlsx = core('xlsx-export.js');
const I18N = require(path.join(__dirname, 'js', 'i18n', 'i18n.js'));
const PACKS = {
  'zh-CN': require(path.join(__dirname, 'js', 'i18n', 'zh-CN.js')),
  en: require(path.join(__dirname, 'js', 'i18n', 'en.js'))
};
const VERSION = require(path.join(__dirname, 'package.json')).version;

const HELP = `智能排班求解器 命令行 / Shift Scheduler CLI ${VERSION}

用法 / Usage:
  node cli.js <project.json> [选项]
  node cli.js --sample <示例ID> [选项]
  node cli.js --list-samples

选项 / Options:
  --out <file>          结果写入 JSON 文件（默认打印到标准输出）
  --xlsx <file>         同时导出 Excel（排班表、统计、规则与冲突说明、人员与班次）
  --csv <file>          同时导出 CSV 排班表
  --seed <n>            随机种子（默认用项目里的设置）
  --effort <level>      优化强度：quick | standard | thorough
  --time-limit <s>      求解时间上限（秒，默认用项目里的设置）
  --diagnose-time <s>   排不出来时的诊断时间上限（秒，默认 20）
  --lang <zh-CN|en>     说明文字的语言（默认 zh-CN）
  --quiet               不打印摘要
  --help                显示帮助

退出码 / Exit codes: 0 = ok, 2 = no roster (diagnosis included), 1 = bad input.
`;

function parseArgs(argv) {
  const a = {
    input: null,
    out: null,
    xlsx: null,
    csv: null,
    seed: undefined,
    effort: undefined,
    timeLimit: undefined,
    diagTime: 20,
    lang: 'zh-CN',
    quiet: false,
    sample: null,
    help: false,
    list: false
  };
  const need = (i) => {
    if (i >= argv.length) throw new Error('missing value for ' + argv[i - 1]);
    return argv[i];
  };
  for (let i = 0; i < argv.length; i++) {
    const x = argv[i];
    if (x === '--out') a.out = need(++i);
    else if (x === '--xlsx') a.xlsx = need(++i);
    else if (x === '--csv') a.csv = need(++i);
    else if (x === '--seed') a.seed = need(++i);
    else if (x === '--effort') a.effort = need(++i);
    else if (x === '--time-limit') a.timeLimit = Number(need(++i));
    else if (x === '--diagnose-time') a.diagTime = Number(need(++i));
    else if (x === '--lang') a.lang = need(++i);
    else if (x === '--sample') a.sample = need(++i);
    else if (x === '--quiet') a.quiet = true;
    else if (x === '--help' || x === '-h') a.help = true;
    else if (x === '--list-samples') a.list = true;
    else if (x.startsWith('--')) throw new Error('unknown option ' + x);
    else if (!a.input) a.input = x;
    else throw new Error('unexpected argument ' + x);
  }
  if (a.seed !== undefined && /^\d{1,9}$/.test(a.seed)) a.seed = Number(a.seed);
  if (a.effort !== undefined && !Object.prototype.hasOwnProperty.call(M.EFFORTS, a.effort))
    throw new Error('invalid --effort ' + a.effort);
  if (a.timeLimit !== undefined && !(a.timeLimit > 0)) throw new Error('invalid --time-limit');
  if (!(a.diagTime > 0)) throw new Error('invalid --diagnose-time');
  if (!I18N.LANGS.includes(a.lang)) throw new Error('invalid --lang ' + a.lang);
  return a;
}

function loadProject(a) {
  if (a.sample) {
    const p = Samples.build(a.sample, a.lang);
    if (!p) throw new Error('unknown sample ' + a.sample + ' (see --list-samples)');
    return p;
  }
  if (!a.input) throw new Error('missing project file (see --help)');
  const text = fs.readFileSync(a.input, 'utf8');
  const r = IO.parseProject(text);
  if (!r.ok) throw new Error('invalid project file: ' + r.errors.join(', '));
  return r.project;
}

/**
 * 求解并（排不出来时）诊断，返回可写进 JSON 的结果对象。命令行和单测共用。
 * @param {object} project 已规范化的项目
 * @param {{seed?: *, effort?: string, timeLimitSec?: number, diagTimeSec?: number, lang?: string}} opts
 */
function run(project, opts) {
  const o = opts || {};
  const i18n = I18N.create(PACKS, o.lang || 'zh-CN');
  const desc = Desc.createDescriber(project, i18n);
  const solveOpts = {};
  if (o.seed !== undefined) solveOpts.seed = o.seed;
  if (o.effort) solveOpts.effort = o.effort;
  if (o.timeLimitSec) solveOpts.timeLimitMs = o.timeLimitSec * 1000;
  const res = Solver.runSync(Solver.solve(project, solveOpts));
  const out = {
    tool: 'shift-scheduler',
    version: VERSION,
    status: res.status,
    project: {
      name: project.meta.name,
      start: project.period.start,
      days: project.period.days,
      people: project.people.length,
      shifts: project.shifts.length
    },
    meta: res.meta
  };
  if (res.status === 'ok') {
    const inst = M.compile(project, { ignoreLocks: true });
    const violations = V.validate(project, res.masks);
    const stats = Score.statistics(project, inst, res.masks);
    out.score = res.score.total;
    out.scoreParts = res.score.parts;
    out.violations = violations.map((v) => ({ rule: v.rule, text: desc.violation(v) }));
    out.schedule = {
      dates: inst.dates,
      shifts: project.shifts.map((s) => ({ id: s.id, name: s.name, code: s.code, start: s.start, end: s.end })),
      rows: project.people.map((per) => ({ id: per.id, name: per.name, shifts: res.rows[per.id] }))
    };
    out.stats = stats.people;
    out._masks = res.masks;
  } else if (res.status === 'error') {
    out.error = res.error;
  } else {
    const dg = Solver.runSync(Dg.diagnose(project, { timeLimitMs: (o.diagTimeSec || 20) * 1000 }));
    out.diagnosis = {
      status: dg.status,
      timedOut: dg.timedOut,
      elapsedMs: dg.elapsedMs,
      oracleCalls: dg.oracleCalls,
      checks: dg.checks.map((c) => ({
        type: c.type,
        text: desc.check(c),
        groups: c.groups,
        suggestions: c.suggestions.map((s) => ({ text: desc.suggestion(s), effect: s.effect, patches: s.patches }))
      })),
      mus: dg.mus
        ? {
            minimal: dg.mus.minimal,
            groups: dg.mus.groups,
            summary: desc.groupsSummary(dg.mus.groups).map((l) => l.text),
            suggestions: dg.mus.suggestions.map((s) => ({
              text: desc.suggestion(s),
              effect: s.effect,
              patches: s.patches
            }))
          }
        : null
    };
    out._diagnosis = dg;
  }
  return out;
}

function summary(out, i18n) {
  const t = i18n.t;
  const lines = [];
  lines.push(
    (out.project.name || t('app.untitled')) +
      ' · ' +
      out.project.start +
      ' +' +
      out.project.days +
      'd · ' +
      out.project.people +
      ' people'
  );
  if (out.status === 'ok') {
    lines.push(
      'OK  penalty=' +
        out.score +
        '  time=' +
        out.meta.elapsedMs +
        'ms  iterations=' +
        out.meta.iterations +
        '  violations=' +
        out.violations.length
    );
  } else if (out.diagnosis) {
    lines.push(out.status.toUpperCase() + '  ' + t('diag.title'));
    // 时限内没排出来（unknown）时，诊断可能找到了解或也证明不了：照实说，不能只留一句「为什么排不出来」
    if (out.diagnosis.status === 'feasible' || out.diagnosis.status === 'unknown')
      lines.push('  ' + t('diag.status.' + out.diagnosis.status));
    for (const c of out.diagnosis.checks) {
      lines.push('  - ' + c.text);
      for (const s of c.suggestions) lines.push('      * ' + s.text + ' [' + s.effect + ']');
    }
    if (out.diagnosis.mus) {
      lines.push('  - ' + t('diag.musLead', { n: out.diagnosis.mus.groups.length }));
      for (const l of out.diagnosis.mus.summary) lines.push('      ' + l);
      for (const s of out.diagnosis.mus.suggestions) lines.push('      * ' + s.text + ' [' + s.effect + ']');
    }
    if (out.diagnosis.timedOut) lines.push('  ' + t('diag.timedOut'));
  } else lines.push('ERROR ' + (out.error || out.status));
  return lines.join('\n');
}

function main(argv) {
  let a;
  try {
    a = parseArgs(argv);
  } catch (e) {
    process.stderr.write('error: ' + e.message + '\n\n' + HELP);
    return 1;
  }
  if (a.help) {
    process.stdout.write(HELP);
    return 0;
  }
  if (a.list) {
    for (const s of Samples.list(a.lang))
      process.stdout.write(s.id.padEnd(18) + (s.feasible ? 'feasible   ' : 'infeasible ') + s.name + '\n');
    process.stdout.write('perf-20           feasible   ' + Samples.build('perf-20', a.lang).meta.name + '\n');
    return 0;
  }
  let project;
  try {
    project = loadProject(a);
  } catch (e) {
    process.stderr.write('error: ' + e.message + '\n');
    return 1;
  }
  const out = run(project, {
    seed: a.seed,
    effort: a.effort,
    timeLimitSec: a.timeLimit,
    diagTimeSec: a.diagTime,
    lang: a.lang
  });
  const i18n = I18N.create(PACKS, a.lang);
  const masks = out._masks;
  const dg = out._diagnosis;
  delete out._masks;
  delete out._diagnosis;
  const json = JSON.stringify(out, null, 2) + '\n';
  // 输出路径写不进去（目录不存在、是个目录、没有权限）时给出明确错误，不打印调用栈
  let target = a.out;
  try {
    if (a.out) fs.writeFileSync(a.out, json);
    else if (a.quiet) process.stdout.write(json);
    if (a.xlsx) {
      if (!masks) process.stderr.write('note: no roster, --xlsx skipped\n');
      else {
        target = a.xlsx;
        const XLSX = require(path.join(__dirname, 'lib', 'xlsx.full.min.js'));
        const plan = {
          start: project.period.start,
          days: project.period.days,
          edited: false,
          meta: Object.assign({}, out.meta)
        };
        fs.writeFileSync(
          a.xlsx,
          Buffer.from(
            Xlsx.writeXlsx(XLSX, project, masks, i18n, {
              plan,
              diagnosis: dg || null,
              exportedAt: new Date().toISOString()
            })
          )
        );
      }
    }
    if (a.csv) {
      if (!masks) process.stderr.write('note: no roster, --csv skipped\n');
      else {
        target = a.csv;
        fs.writeFileSync(a.csv, IO.toCsv(project, masks, { t: i18n.t }));
      }
    }
  } catch (e) {
    process.stderr.write('error: 无法写入输出文件 / cannot write output file ' + target + ': ' + e.message + '\n');
    return 1;
  }
  if (!a.quiet) {
    process.stderr.write(summary(out, i18n) + '\n');
    if (!a.out) process.stdout.write(json);
  }
  if (out.status === 'ok') return 0;
  if (out.status === 'error') return 1;
  return 2;
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));

module.exports = { run, parseArgs, main, summary };
