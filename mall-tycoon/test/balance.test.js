'use strict';
/**
 * 平衡结论的回归测试：docs/game-design.md 里写的定性结论要一直成立。
 * 用固定种子跑一个小样本（每种策略 16 局，标准难度，约 1 秒），检查：
 * - 均衡策略大多能过关，平均分最高；
 * - 只省钱策略几乎不能过关，客流和安全指数都明显低于均衡；
 * - 激进营销过关率低于均衡、评分波动（标准差）高于均衡。
 * 样本小，结论按这组种子核对过；改数值后如果这里失败，先跑 node tools/balance.js 看 200 局的结果。
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { simulate } = require('../tools/balance.js');

const res = simulate({ games: 16, difficulty: 'standard', seed: 'unit-test' });
const row = (id) => res.rows.find((r) => r.strategy === id);

test('四种策略都跑完，比例都在 0~1', () => {
  assert.deepEqual(
    res.rows.map((r) => r.strategy),
    ['conservative', 'aggressive', 'cheap', 'balanced']
  );
  for (const r of res.rows) {
    for (const k of ['passRate', 'bankruptRate', 'disasterRate'])
      assert.ok(r[k] >= 0 && r[k] <= 1, r.strategy + ' ' + k);
    assert.equal(r.results.length, 16);
  }
});

test('均衡策略在标准难度下大多能过关，平均分最高', () => {
  const b = row('balanced');
  assert.ok(b.passRate >= 0.75, 'balanced pass ' + b.passRate);
  for (const r of res.rows) if (r !== b) assert.ok(b.avgScore > r.avgScore, r.strategy);
});

test('只省钱策略因安全和客流问题吃亏：几乎不能过关，客流与安全指数都低于均衡', () => {
  const c = row('cheap');
  const b = row('balanced');
  assert.ok(c.passRate <= 0.1, 'cheap pass ' + c.passRate);
  assert.ok(c.traffic.p50 < b.traffic.p50 * 0.8, 'traffic');
  assert.ok(c.security.p50 < b.security.p50 - 10, 'security');
  assert.ok(c.inspectionsFailed > b.inspectionsFailed && c.incidents > b.incidents);
});

test('激进营销风险更高：过关率低于均衡，评分标准差高于均衡', () => {
  const a = row('aggressive');
  const b = row('balanced');
  assert.ok(a.passRate < b.passRate, `pass ${a.passRate} vs ${b.passRate}`);
  assert.ok(a.scoreStd > b.scoreStd, `sd ${a.scoreStd} vs ${b.scoreStd}`);
  assert.ok(a.traffic.p50 > b.traffic.p50, '激进营销客流更高');
});
