// 综合工具箱 · 人民币大写与千分位（纯函数）
const test = require('node:test');
const assert = require('node:assert');
const L = require('../pages/tools/rmb/logic');

const upper = (text, opts) => {
  const p = L.parse(text);
  assert.ok(p.ok, text + ' 应能解析');
  const r = L.toUpper(p, opts);
  return r.ok ? r.text : 'ERR:' + r.code;
};

test('《正确填写票据和结算凭证的基本规定》里的例子', () => {
  // 规定允许两种写法的地方，统一取不额外加「零」的写法
  assert.strictEqual(upper('1680.32'), '壹仟陆佰捌拾元叁角贰分');
  assert.strictEqual(upper('107000.53'), '壹拾万零柒仟元伍角叁分');
  assert.strictEqual(upper('1004.56'), '壹仟零肆元伍角陆分');
  assert.strictEqual(upper('16409.02'), '壹万陆仟肆佰零玖元零贰分');
  assert.strictEqual(upper('325.04'), '叁佰贰拾伍元零肆分');
  assert.strictEqual(upper('6007.14'), '陆仟零柒元壹角肆分');
  // 到「角」为止不写「整」
  assert.strictEqual(upper('1409.50'), '壹仟肆佰零玖元伍角');
});

test('边界：0、0.01、到元为止写整、壹拾不省略', () => {
  assert.strictEqual(upper('0'), '零元整');
  assert.strictEqual(upper('0.00'), '零元整');
  assert.strictEqual(upper('0.01'), '壹分');
  assert.strictEqual(upper('0.1'), '壹角');
  assert.strictEqual(upper('.5'), '伍角');
  assert.strictEqual(upper('1.'), '壹元整');
  assert.strictEqual(upper('10'), '壹拾元整');
  assert.strictEqual(upper('15'), '壹拾伍元整');
  assert.strictEqual(upper('1000'), '壹仟元整');
});

test('含零的读法：节内、跨节、整节为零', () => {
  assert.strictEqual(upper('100000'), '壹拾万元整');
  assert.strictEqual(upper('100001'), '壹拾万零壹元整');
  assert.strictEqual(upper('1000001'), '壹佰万零壹元整');
  assert.strictEqual(upper('10100'), '壹万零壹佰元整');
  assert.strictEqual(upper('100000000'), '壹亿元整');
  assert.strictEqual(upper('100010000'), '壹亿零壹万元整');
  assert.strictEqual(upper('101000000'), '壹亿零壹佰万元整');
  assert.strictEqual(upper('110000000'), '壹亿壹仟万元整');
  assert.strictEqual(upper('100000001.01'), '壹亿零壹元零壹分');
  assert.strictEqual(upper('20000.10'), '贰万元壹角');
});

test('最大值：整数 12 位（9999 亿），再大就拒绝', () => {
  assert.strictEqual(upper('999999999999.99'), '玖仟玖佰玖拾玖亿玖仟玖佰玖拾玖万玖仟玖佰玖拾玖元玖角玖分');
  assert.strictEqual(upper('100000000000'), '壹仟亿元整');
  assert.strictEqual(upper('1000000000000'), 'ERR:max');
  const r = L.analyze('1000000000000');
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.upper, '');
  assert.match(r.upperError, /999,999,999,999\.99/);
  assert.strictEqual(r.grouped, '1,000,000,000,000', '千分位不受大写上限影响');
});

test('负数、人民币前缀、负零', () => {
  assert.strictEqual(upper('-100'), '负壹佰元整');
  assert.strictEqual(upper('-0.5'), '负伍角');
  assert.strictEqual(upper('-0'), '零元整');
  assert.strictEqual(upper('−8'), '负捌元整'); // 全角减号也认
  assert.strictEqual(upper('100', { prefix: true }), '人民币壹佰元整');
  assert.strictEqual(L.analyze('-1234.5').money, '-¥1,234.50');
  assert.strictEqual(L.analyze('-0').grouped, '0');
});

test('解析：货币符号、千分位逗号、空格、全角数字；非法输入有提示', () => {
  assert.strictEqual(upper('¥ 1,234.50'), '壹仟贰佰叁拾肆元伍角');
  assert.strictEqual(upper('￥12'), '壹拾贰元整');
  assert.strictEqual(upper('RMB 5'), '伍元整');
  assert.strictEqual(upper('１２３．４'), '壹佰贰拾叁元肆角');
  assert.strictEqual(upper('00012'), '壹拾贰元整');
  for (const bad of ['', '   ', 'abc', '1.2.3', '12元', '.', '-', '1e5']) {
    const p = L.parse(bad);
    assert.strictEqual(p.ok, false, JSON.stringify(bad));
    assert.ok(p.message);
  }
  assert.strictEqual(L.parse('1'.repeat(41)).code, 'long');
});

test('小数超过两位：多出的全是 0 时接受，否则只给千分位', () => {
  assert.strictEqual(upper('1.500'), '壹元伍角');
  assert.strictEqual(upper('1.234'), 'ERR:decimals');
  const r = L.analyze('1234567.891');
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.upper, '');
  assert.ok(r.upperError);
  assert.strictEqual(r.grouped, '1,234,567.891');
  assert.strictEqual(r.money, '');
});

test('千分位与金额写法、复制全部的文字', () => {
  const r = L.analyze('1234567.8');
  assert.strictEqual(r.grouped, '1,234,567.8');
  assert.strictEqual(r.money, '¥1,234,567.80');
  assert.strictEqual(L.analyze('999').grouped, '999');
  assert.strictEqual(L.analyze('1000').grouped, '1,000');
  const text = L.toText(r);
  assert.strictEqual(text.split('\n').length, 3);
  assert.ok(text.includes('壹佰贰拾叁万肆仟伍佰陆拾柒元捌角'));
  assert.ok(text.includes('¥1,234,567.80'));
});
