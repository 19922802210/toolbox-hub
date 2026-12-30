'use strict';
/** 随机事件：数量与结构、触发条件（多局模拟统计）、选项效果、概率分支、强制可选、后续事件 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { BALANCE: B, E, play } = require('./helpers/play.js');
const Events = require('../js/core/events.js');

// 多局模拟：记下每个事件出现时的月份与当时状态
const SEEN = [];
{
  const policies = ['balanced', 'aggressive', 'cheap', 'conservative'];
  for (let i = 0; i < 16; i++) {
    const s = E.newGame({ seed: 'events-' + i });
    const policy = policies[i % 4];
    while (s.phase === 'decision') {
      for (const ev of s.pending) {
        if (!ev.seen) SEEN.push({ id: ev.id, month: ev.month, cal: E.calOf(ev.month), rep: s.idx.rep, seed: i });
        ev.seen = true;
      }
      for (const ev of s.pending) delete ev.seen;
      play(E, s, policy, 1);
    }
  }
}

test('至少 20 种事件，每个 2~3 个选项且 id 不重复；数值与逻辑一一对应', () => {
  const ids = Object.keys(B.events);
  assert.ok(ids.length >= 20, '只有 ' + ids.length + ' 种');
  assert.deepEqual(Events.LIST.map((e) => e.id).sort(), ids.slice().sort());
  for (const id of ids) {
    const opts = B.events[id].options;
    assert.ok(opts.length >= 2 && opts.length <= 3, id);
    assert.equal(new Set(opts.map((o) => o.id)).size, opts.length, id);
    assert.ok(['good', 'bad'].includes(B.events[id].kind), id);
  }
});

test('除重大事故外，每个事件都有一个不花钱的选项（玩家不会被卡住）', () => {
  for (const id of Object.keys(B.events)) {
    if (B.events[id].special) continue;
    assert.ok(
      B.events[id].options.some((o) => !o.cash || o.cash > 0),
      id + ' 没有免费选项'
    );
  }
});

test('多局模拟里大部分事件都出现过', () => {
  const kinds = new Set(SEEN.map((x) => x.id));
  assert.ok(kinds.size >= 20, '只出现了 ' + kinds.size + ' 种：' + [...kinds].join(','));
});

test('触发条件：节假日高峰只在节假日月份，暴雨渗漏只在雨季，极端天气只在指定月份', () => {
  for (const x of SEEN) {
    if (x.id === 'holidayPeak') assert.ok(B.calendar.holidays.includes(x.cal), 'holidayPeak in ' + x.cal);
    if (x.id === 'rainLeak') assert.ok(B.calendar.rainyMonths.includes(x.cal), 'rainLeak in ' + x.cal);
    if (x.id === 'extremeWeather') assert.ok(B.events.extremeWeather.months.includes(x.cal));
  }
  assert.ok(SEEN.some((x) => x.id === 'holidayPeak'));
});

test('触发条件：竞争开业不早于 minMonth、每局次数有上限；能源涨价每局最多 1 次', () => {
  const per = {};
  for (const x of SEEN) {
    if (x.id === 'competitor') assert.ok(x.month >= B.events.competitor.minMonth);
    if (x.id === 'energyPrice') assert.ok(x.month >= B.events.energyPrice.minMonth);
    const k = x.seed + ':' + x.id;
    per[k] = (per[k] || 0) + 1;
  }
  for (const [k, n] of Object.entries(per)) {
    const id = k.split(':')[1];
    if (B.events[id].max) assert.ok(n <= B.events[id].max, k + ' 出现 ' + n + ' 次');
  }
});

test('概率函数：口碑不够不出现网红打卡；暴雨渗漏概率随给排水变差而上升', () => {
  const s = E.newGame({ seed: 'prob' });
  const def = Events.BY_ID.influencer;
  s.idx.rep = B.events.influencer.minRep - 1;
  assert.equal(def.when(s, {}, B.events.influencer), false);
  s.idx.rep = B.events.influencer.minRep;
  assert.equal(def.when(s, {}, B.events.influencer), true);
  const rain = Events.BY_ID.rainLeak;
  const H = (c) => ({ cond: () => c });
  const P = B.events.rainLeak;
  assert.ok(rain.prob(s, H(30), {}, P) > rain.prob(s, H(90), {}, P));
  assert.equal(rain.prob(s, H(100), {}, P), P.base);
  const theft = Events.BY_ID.theft;
  assert.ok(
    theft.prob(s, { crowd: 0.2 }, {}, B.events.theft) > theft.prob(s, { crowd: 0 }, {}, B.events.theft),
    '拥挤时更容易失窃'
  );
});

test('选项效果：暴雨渗漏「彻底修补」的费用、保险赔付、设备与清洁变化', () => {
  const s = E.newGame({ seed: 'effects' });
  s.insurance = 'basic';
  s.equipment.plumbing.cond = 50;
  const clean = s.idx.clean;
  s.pending.push({ uid: 'e999', id: 'rainLeak', month: s.month, ctx: {} });
  const cash = s.cash;
  const r = E.respondEvent(s, 'e999', 'repair');
  assert.ok(r.ok);
  const cost = Math.round(35000 * B.difficulty.standard.costMul * (1 - B.finance.insurance.basic.cover));
  assert.equal(cash - s.cash, cost);
  assert.equal(s.ledger.expense.events, cost);
  assert.equal(s.equipment.plumbing.cond, 62);
  assert.equal(s.idx.clean, clean - 2);
  assert.equal(s.pending.length, 0);
  assert.equal(E.respondEvent(s, 'e999', 'repair').error, 'badEvent');
});

test('选项效果：临时效果按月份生效，涉事商户的减租只作用于该铺位', () => {
  const s = E.newGame({ seed: 'mods' });
  const x = E.openLeases(s, 1)[0];
  s.pending.push({ uid: 'e998', id: 'tenantArrears', month: 1, ctx: { unitId: x.us.id, tenantUid: x.l.tenant.uid } });
  const sat = x.l.sat;
  assert.ok(E.respondEvent(s, 'e998', 'relief').ok);
  const mod = s.mods.find((m) => m.src === 'tenantArrears');
  assert.deepEqual([mod.type, mod.value, mod.from, mod.until, mod.target], ['rent', -0.4, 1, 3, x.us.id]);
  assert.equal(x.l.sat, Math.min(100, sat + 15));
  s.pending.push({ uid: 'e997', id: 'influencer', month: 1, ctx: {} });
  assert.ok(E.respondEvent(s, 'e997', 'embrace').ok);
  const tm = E.trafficModel(s, { m: 1, cal: 1, mk: E.marketingEffect(s, 1) });
  assert.ok(Math.abs(tm.factors.events - 1.15) < 1e-9);
  assert.ok(
    Math.abs(E.trafficModel(s, { m: 2, cal: 2, mk: E.marketingEffect(s, 2) }).factors.events - 1) < 1e-9,
    '第 2 个月失效'
  );
});

test('概率分支：同一事件同一选项结果可复现；分支结果写进返回值', () => {
  const run = () => {
    const s = E.newGame({ seed: 'branch' });
    s.pending.push({ uid: 'e996', id: 'parkingDispute', month: 1, ctx: {} });
    const r = E.respondEvent(s, 'e996', 'firm');
    return { branch: r.branch, rep: s.idx.rep, forced: s.forced.slice() };
  };
  const a = run();
  assert.deepEqual(a, run());
  assert.ok(['then', 'else'].includes(a.branch));
  if (a.branch === 'then') assert.deepEqual(a.forced, ['mediaExposure']);
});

test('后续事件：预约的事件下个月一定出现', () => {
  const s = E.newGame({ seed: 'follow' });
  s.forced.push('mediaExposure');
  const r = E.endMonth(s);
  assert.ok(r.ok);
  assert.ok(s.pending.some((e) => e.id === 'mediaExposure'));
  assert.ok(r.report.events.includes('mediaExposure'));
});

test('前置条件：不满足时选项不可选并给出原因', () => {
  const s = E.newGame({ seed: 'req' });
  s.idx.clean = 50;
  const ev = { uid: 'e995', id: 'mediaExposure', month: 1, ctx: {} };
  s.pending.push(ev);
  const opt = E.eventOptions(s, ev).find((x) => x.opt.id === 'invite');
  assert.equal(opt.av.ok, false);
  assert.equal(opt.av.reason, 'reqClean');
  assert.equal(E.respondEvent(s, 'e995', 'invite').error, 'reqClean');
});

test('现金不够时：重大事故的两个选项都要花钱 → 改为强制可选，现金可以变负，月末动用贷款', () => {
  const s = E.newGame({ seed: 'forced' });
  s.cash = 1000;
  const ev = { uid: 'e994', id: 'majorAccident', month: 1, ctx: {} };
  s.pending.push(ev);
  const opts = E.eventOptions(s, ev);
  assert.ok(opts.every((x) => x.av.ok && x.av.forced));
  assert.ok(E.respondEvent(s, 'e994', 'legal').ok);
  assert.ok(s.cash < 0);
  const r = E.endMonth(s);
  assert.ok(r.ok);
  assert.ok(r.report.emergency > 0 && s.loan > 0, '月末自动动用贷款额度');
  assert.ok(s.cash >= 0 || s.phase === 'over');
});

test('有不花钱的选项时，花钱的选项因现金不足不可选', () => {
  const s = E.newGame({ seed: 'nocash' });
  s.cash = 100;
  const ev = { uid: 'e993', id: 'rainLeak', month: 1, ctx: {} };
  s.pending.push(ev);
  const opts = E.eventOptions(s, ev);
  assert.equal(opts.find((x) => x.opt.id === 'repair').av.reason, 'cash');
  assert.ok(opts.find((x) => x.opt.id === 'minimal').av.ok);
});
