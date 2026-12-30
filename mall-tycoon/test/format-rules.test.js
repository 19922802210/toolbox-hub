'use strict';
/** 数字格式与规则说明（帮助页、事件弹窗、文档表格共用的文字生成） */
const test = require('node:test');
const assert = require('node:assert/strict');
const { BALANCE: B, PARAM_DOCS } = require('./helpers/play.js');
const Format = require('../js/core/format.js');
const Rules = require('../js/core/rules.js');
const Events = require('../js/core/events.js');
const I18n = require('../js/core/i18n.js');
const packs = { zh: require('../js/i18n/zh.js'), en: require('../js/i18n/en.js') };

const MINUS = '\u2212';

test('金额与百分比格式：中文用「万」，英文用 k / M，负数用真正的减号', () => {
  const zh = Format.create('zh');
  const en = Format.create('en');
  assert.equal(zh.money(1234567), '¥1,234,567');
  assert.equal(zh.money(-500), MINUS + '¥500');
  assert.equal(zh.moneyShort(1234567), '¥123万');
  assert.equal(zh.moneyShort(56789), '¥5.7万');
  assert.equal(en.moneyShort(1234567), '¥1.23M');
  assert.equal(en.moneyShort(56789), '¥56.8k');
  assert.equal(zh.moneySigned(10), '+¥10');
  assert.equal(zh.pct(0.1234), '12.3%');
  assert.equal(zh.pct(0.5, 0), '50%');
  assert.equal(zh.pctSigned(-0.05, 0), MINUS + '5%');
  assert.equal(zh.signed(3, 0), '+3');
  assert.equal(zh.signed(-2.5), MINUS + '2.5');
  assert.equal(zh.int(-1234), MINUS + '1,234');
  assert.equal(zh.num(NaN), '0');
});

for (const lang of ['zh', 'en']) {
  const t = I18n.create(packs, lang).t;
  const F = Format.create(lang);
  const rules = Rules.create(B, PARAM_DOCS, Events);

  test(lang + '：参数表覆盖全部文档化参数，当前值都在建议范围内', () => {
    const groups = rules.paramRows(t, F);
    const n = groups.reduce((a, g) => a + g.items.length, 0);
    assert.equal(
      n,
      PARAM_DOCS.reduce((a, g) => a + g.items.length, 0)
    );
    for (const g of groups) {
      assert.ok(g.title && !g.title.startsWith('paramGroup.'));
      for (const it of g.items) {
        assert.ok(it.inRange, it.path + ' = ' + it.raw + ' 不在范围内');
        assert.ok(it.label && !it.label.startsWith('param.'), it.path + ' 缺标签');
      }
    }
  });

  test(lang + '：事件表每行都有触发条件和选项效果，没有残留的占位符', () => {
    const rows = rules.eventRows(t, F);
    assert.equal(rows.length, Object.keys(B.events).length);
    for (const r of rows) {
      for (const text of [r.title, r.desc, r.trigger]) {
        assert.ok(text && !/\{\w+\}/.test(text) && !text.startsWith('event.'), r.id + ': ' + text);
      }
      for (const o of r.options) {
        assert.ok(o.label && !o.label.startsWith('event.'));
        assert.ok(o.effects.length >= 1);
        for (const e of o.effects) assert.ok(!/\{\w+\}/.test(e) && !/^fx\./.test(e), r.id + '.' + o.id + ': ' + e);
      }
    }
  });
}

test('选项效果文字：费用、保险、概率分支、临时效果时长', () => {
  const t = I18n.create(packs, 'zh').t;
  const F = Format.create('zh');
  const rules = Rules.create(B, PARAM_DOCS, Events);
  const repair = rules.optionTexts(B.events.rainLeak.options[0], t, F);
  assert.ok(repair[0].includes('35,000') && repair[0].includes('保险'));
  const minimal = rules.optionTexts(B.events.rainLeak.options[2], t, F).join(' ');
  assert.ok(minimal.includes('40%') && minimal.includes('暴雨渗漏'));
  const embrace = rules.optionTexts(B.events.influencer.options[0], t, F).join(' ');
  assert.ok(embrace.includes('+15%') && embrace.includes('1 个月'));
  assert.equal(rules.requiresText(B.events.mediaExposure.options[1], t), '清洁度 ≥ 70，安全指数 ≥ 70');
  assert.deepEqual(rules.optionTexts({ id: 'x' }, t, F), ['没有直接影响']);
});
