#!/usr/bin/env node
'use strict';
// 本目录不在根 ESLint 配置的 Node 目录列表里，这里声明用到的 Node 全局变量
/* global __dirname, process */
/**
 * 文档表格生成器 / doc table generator：从数值配置（balance.js）、事件逻辑（events.js）和语言包生成
 * docs/game-design.md 与 docs/game-design.en.md 里的表格，保证文档、游戏内帮助页用的是同一份数字。
 *
 * 文档里用成对的标记圈出生成区：<!-- gen:NAME --> … <!-- /gen:NAME -->，NAME 见 BLOCKS。
 *
 * 用法 / usage:
 *   node tools/docs.js --write           更新两份文档 / update both docs in place
 *   node tools/docs.js --check           检查是否过期，过期时退出码 1 / exit 1 if out of date
 *   --skip-balance                       跳过较慢的平衡模拟表（约 5 秒）/ skip the slow balance table
 */

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const { BALANCE: B, PARAM_DOCS } = require(path.join(ROOT, 'js/core/balance.js'));
const Events = require(path.join(ROOT, 'js/core/events.js'));
const Rules = require(path.join(ROOT, 'js/core/rules.js'));
const Format = require(path.join(ROOT, 'js/core/format.js'));
const I18n = require(path.join(ROOT, 'js/core/i18n.js'));

const DOCS = { zh: path.join(ROOT, 'docs/game-design.md'), en: path.join(ROOT, 'docs/game-design.en.md') };
const BLOCKS = [
  'units',
  'formats',
  'staff',
  'equipment',
  'marketing',
  'insurance',
  'difficulty',
  'params',
  'events',
  'balance'
];

const cell = (s) => String(s).replace(/\|/g, '\\|').replace(/\n/g, ' ');

function table(head, rows) {
  return ['| ' + head.map(cell).join(' | ') + ' |', '|' + head.map(() => '---').join('|') + '|']
    .concat(rows.map((r) => '| ' + r.map(cell).join(' | ') + ' |'))
    .join('\n');
}

const H = {
  zh: {
    unit: ['铺位', '楼层', '面积（㎡）', '位置系数', '类型', '厨房排烟'],
    format: [
      '业态',
      '参考租金（元/㎡·月）',
      '参考坪效（元/㎡·月）',
      '健康租售比',
      '装修期（月）',
      '偏好租期（月）',
      '招商池权重',
      '品质区间',
      '抗风险区间'
    ],
    staff: ['部门', '月薪', '开局人数', '基础需求', '每人负责客流', '其他需求', '曲线系数 k'],
    equip: ['设备', '月劣化', '日常保养 / 月', '大修费用', '大修恢复', '大修当月客流', '状态 < 40 时的客流惩罚'],
    mk: ['渠道', '规模 scale', '上限 max', '单月最多投入', '附加效果'],
    ins: ['档位', '月保费', '赔付比例'],
    diff: ['参数', '轻松', '标准', '困难'],
    params: ['参数', '路径', '当前值', '建议范围', '单位'],
    events: ['事件', '类型', '触发条件与月概率', '冷却 / 上限', '选项与效果'],
    yes: '有',
    no: '—',
    perDining: '每家餐饮 +{v}',
    perAnchor: '每家主力店 +{v}',
    perTenant: '每家开业商户 +{v}',
    perKm2: '每千㎡ +{v}',
    holiday: '节假日 ×{v}；口碑每 5 万元 +{rep}（最多 +{max}）；商户满意度 +{sat}',
    sales: '营业额最多 +{v}',
    cooldown: '冷却 {n} 月',
    max: '每局最多 {n} 次',
    special: '每月单独判定',
    diffRows: {
      cash: '初始资金',
      ownerBase: '业主固定承租费 / 月',
      wtpMul: '商户心理价位倍数',
      salesMul: '营业额倍数',
      badEventMul: '坏事概率倍数',
      goodEventMul: '好事概率倍数',
      accidentMul: '重大事故概率倍数',
      equipStart: '设备初始状态',
      occupancyStart: '初始出租率（按铺位数）',
      anchorsStart: '开局主力店数',
      repStart: '初始口碑',
      competitionStart: '初始周边竞争',
      loanLimit: '贷款额度',
      loanRate: '贷款年利率',
      costMul: '成本倍数（大修、管理费用、事件费用）',
      profitTarget: '盈利满分线（36 个月累计）'
    }
  },
  en: {
    unit: ['Unit', 'Floor', 'Area (m²)', 'Location factor', 'Type', 'Kitchen exhaust'],
    format: [
      'Format',
      'Ref. rent (CNY/m²·mo)',
      'Ref. sales (CNY/m²·mo)',
      'Healthy rent-to-sales',
      'Fit-out (mo)',
      'Preferred term (mo)',
      'Pool weight',
      'Quality range',
      'Resilience range'
    ],
    staff: ['Department', 'Salary', 'Start headcount', 'Base need', 'Footfall per person', 'Other needs', 'Curve k'],
    equip: [
      'Equipment',
      'Wear / mo',
      'Routine / mo',
      'Overhaul cost',
      'Overhaul gain',
      'Footfall in overhaul month',
      'Footfall penalty below 40'
    ],
    mk: ['Channel', 'Scale', 'Max', 'Max spend / mo', 'Extras'],
    ins: ['Tier', 'Premium / mo', 'Cover'],
    diff: ['Parameter', 'Easy', 'Standard', 'Hard'],
    params: ['Parameter', 'Path', 'Value', 'Suggested range', 'Unit'],
    events: ['Event', 'Kind', 'Trigger and monthly chance', 'Cooldown / max', 'Options and effects'],
    yes: 'yes',
    no: '—',
    perDining: '+{v} per dining tenant',
    perAnchor: '+{v} per anchor',
    perTenant: '+{v} per open tenant',
    perKm2: '+{v} per 1,000 m²',
    holiday: '×{v} on holidays; reputation +{rep} per 50k CNY (max +{max}); tenant satisfaction +{sat}',
    sales: 'sales up to +{v}',
    cooldown: 'cooldown {n} mo',
    max: 'max {n} per game',
    special: 'checked separately each month',
    diffRows: {
      cash: 'Starting cash',
      ownerBase: 'Owner fixed fee / month',
      wtpMul: 'Willingness-to-pay multiplier',
      salesMul: 'Sales multiplier',
      badEventMul: 'Bad event multiplier',
      goodEventMul: 'Good event multiplier',
      accidentMul: 'Major accident multiplier',
      equipStart: 'Starting equipment condition',
      occupancyStart: 'Starting occupancy (units)',
      anchorsStart: 'Anchors at start',
      repStart: 'Starting reputation',
      competitionStart: 'Starting competition',
      loanLimit: 'Loan limit',
      loanRate: 'Annual loan rate',
      costMul: 'Cost multiplier (overhauls, overhead, event costs)',
      profitTarget: 'Profit for full marks (36-month total)'
    }
  }
};

/**
 * 生成某种语言的全部表格。
 * @param {'zh'|'en'} lang
 * @param {{skipBalance?: boolean}} [opts]
 * @returns {Object<string, string>}
 */
function blocks(lang, opts) {
  const o = opts || {};
  const packs = { zh: require(path.join(ROOT, 'js/i18n/zh.js')) };
  if (lang === 'en') packs.en = require(path.join(ROOT, 'js/i18n/en.js'));
  const t = I18n.create(packs, lang).t;
  const F = Format.create(lang);
  const h = H[lang];
  const fmt = (s, p) => I18n.format(s, p);
  const rules = Rules.create(B, PARAM_DOCS, Events);
  const out = {};

  out.units = table(
    h.unit,
    B.mall.units.map((u) => [u.id, u.floor, u.area, u.loc, t('unitType.' + u.type), u.kitchen ? h.yes : h.no])
  );
  out.formats = table(
    h.format,
    Object.keys(B.formats).map((k) => {
      const f = B.formats[k];
      return [
        t('format.' + k),
        f.refRent,
        f.salesPerM2,
        F.pct(f.healthy, 0),
        f.fitout,
        f.leasePref,
        f.weight,
        f.quality.join(' ~ '),
        f.resilience.join(' ~ ')
      ];
    })
  );
  out.staff = table(
    h.staff,
    Object.keys(B.staff.depts).map((k) => {
      const d = B.staff.depts[k];
      const other = [];
      if (d.perAnchor) other.push(fmt(h.perAnchor, { v: d.perAnchor }));
      if (d.perDining) other.push(fmt(h.perDining, { v: d.perDining }));
      if (d.perTenant) other.push(fmt(h.perTenant, { v: d.perTenant }));
      if (d.perKm2) other.push(fmt(h.perKm2, { v: d.perKm2 }));
      return [
        t('dept.' + k),
        F.money(d.salary),
        d.start,
        d.needBase,
        d.trafficPerHead ? F.int(d.trafficPerHead) : h.no,
        other.join('; ') || h.no,
        d.k
      ];
    })
  );
  out.equipment = table(
    h.equip,
    Object.keys(B.equipment.items).map((k) => {
      const e = B.equipment.items[k];
      const pen = B.traffic.equipPenalty[k];
      return [
        t('equip.' + k),
        e.wear,
        F.money(e.routineCost),
        F.money(e.overhaulCost),
        '+' + e.overhaulGain,
        e.overhaulTraffic ? F.pctSigned(e.overhaulTraffic, 0) : h.no,
        pen ? F.pct(pen, 0) : h.no
      ];
    })
  );
  out.marketing = table(
    h.mk,
    Object.keys(B.marketing.channels).map((k) => {
      const c = B.marketing.channels[k];
      const extra = [];
      if (c.holidayMul) extra.push(fmt(h.holiday, { v: c.holidayMul, rep: c.repPer50k, max: c.repMax, sat: c.sat }));
      if (c.salesMax) extra.push(fmt(h.sales, { v: F.pct(c.salesMax, 0) }));
      return [t('channel.' + k), F.money(c.scale), F.pct(c.max, 0), F.money(c.maxSpend), extra.join('; ') || h.no];
    })
  );
  out.insurance = table(
    h.ins,
    Object.keys(B.finance.insurance).map((k) => [
      t('ins.' + k),
      F.money(B.finance.insurance[k].premium),
      F.pct(B.finance.insurance[k].cover, 0)
    ])
  );
  const diffs = ['easy', 'standard', 'hard'];
  const dv = (key, v) => {
    if (key === 'cash' || key === 'ownerBase' || key === 'loanLimit' || key === 'profitTarget') return F.money(v);
    if (key === 'loanRate' || key === 'occupancyStart' || key === 'competitionStart') return F.pct(v, 1);
    if (Array.isArray(v)) return v.join(' ~ ');
    return String(v);
  };
  out.difficulty = table(
    h.diff,
    Object.keys(h.diffRows).map((key) => [h.diffRows[key]].concat(diffs.map((d) => dv(key, B.difficulty[d][key]))))
  );
  out.params = rules
    .paramRows(t, F)
    .map(
      (g) =>
        '**' +
        g.title +
        '**\n\n' +
        table(
          h.params,
          g.items.map((it) => [it.label, '`' + it.path + '`', it.value, it.range, it.unit])
        )
    )
    .join('\n\n');
  out.events = table(
    h.events,
    rules.eventRows(t, F).map((r) => {
      const cd = r.special
        ? h.special
        : [r.cooldown ? fmt(h.cooldown, { n: r.cooldown }) : '', r.max ? fmt(h.max, { n: r.max }) : '']
            .filter(Boolean)
            .join('; ') || h.no;
      const opts = r.options
        .map(
          (x) =>
            '**' +
            x.label +
            '**: ' +
            x.effects.join(t('fx.sep')) +
            (x.requires ? t('help.paren', { v: x.requires }) : '')
        )
        .join('<br>');
      return ['**' + r.title + '**', t('event.kind.' + r.kind), r.trigger, cd, opts];
    })
  );
  if (!o.skipBalance) {
    const Bal = require(path.join(__dirname, 'balance.js'));
    const res = Bal.simulate({ games: 200, difficulty: 'standard', seed: 'balance' });
    out.balance =
      Bal.markdownTable(res.rows, Bal.COLUMNS, lang) + '\n\n' + Bal.markdownTable(res.rows, Bal.DIST_COLUMNS, lang);
  }
  return out;
}

/** 把生成的内容写进标记之间；返回新文本和缺少的标记 */
function render(markdown, generated) {
  let text = markdown;
  const missing = [];
  for (const name of Object.keys(generated)) {
    const re = new RegExp('(<!-- gen:' + name + ' -->)[\\s\\S]*?(<!-- /gen:' + name + ' -->)');
    if (!re.test(text)) {
      missing.push(name);
      continue;
    }
    text = text.replace(re, (all, a, b) => a + '\n\n' + generated[name] + '\n\n' + b);
  }
  return { text, missing };
}

function main(argv) {
  const write = argv.includes('--write');
  const check = argv.includes('--check');
  const skipBalance = argv.includes('--skip-balance');
  if (!write && !check) {
    console.log('node tools/docs.js --write | --check [--skip-balance]');
    return 2;
  }
  let stale = 0;
  for (const lang of ['zh', 'en']) {
    const file = DOCS[lang];
    if (!fs.existsSync(file)) {
      console.error('缺少文档 / missing doc: ' + path.relative(ROOT, file));
      stale++;
      continue;
    }
    const src = fs.readFileSync(file, 'utf8');
    const { text, missing } = render(src, blocks(lang, { skipBalance }));
    if (missing.length) {
      console.error(path.relative(ROOT, file) + ' 缺少标记 / missing markers: ' + missing.join(', '));
      stale++;
    }
    if (text !== src) {
      if (write) {
        fs.writeFileSync(file, text);
        console.log('已更新 / updated: ' + path.relative(ROOT, file));
      } else {
        console.error(
          '已过期 / out of date: ' + path.relative(ROOT, file) + '（运行 / run: node tools/docs.js --write）'
        );
        stale++;
      }
    } else console.log('已是最新 / up to date: ' + path.relative(ROOT, file));
  }
  return stale ? 1 : 0;
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));

module.exports = { blocks, render, BLOCKS, DOCS };
