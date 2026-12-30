'use strict';
/** 长跑：固定种子跑完 36 个月不出错，关键指标在合理范围（三种难度 × 两种简单策略） */
const test = require('node:test');
const assert = require('node:assert/strict');
const { E, play, badNumbers } = require('./helpers/play.js');

for (const difficulty of ['easy', 'standard', 'hard']) {
  for (const policy of ['balanced', null]) {
    const label = difficulty + ' · ' + (policy || '只处理事件 / events only');
    test('长跑 36 个月：' + label, () => {
      const s = E.newGame({ seed: 'longrun-2026', difficulty });
      const reports = play(E, s, policy, 40);
      assert.equal(s.phase, 'over');
      assert.ok(['completed', 'bankrupt', 'accident'].includes(s.ended.reason));
      for (const r of reports) {
        assert.ok(r.index > 0.05 && r.index < 3, 'index ' + r.index);
        assert.ok(r.occupancy >= 0 && r.occupancy <= 1);
        assert.ok(r.score >= 0 && r.score <= 100);
        assert.ok(Number.isFinite(r.cashEnd));
        assert.ok(r.traffic > 10000 && r.traffic < 1000000, 'traffic ' + r.traffic);
      }
      assert.deepEqual(badNumbers(s), []);
      if (policy === 'balanced' && difficulty !== 'hard') {
        assert.equal(s.ended.reason, 'completed');
        assert.ok(reports[reports.length - 1].occupancy > 0.6, '均衡经营到期末出租率应 > 60%');
        assert.ok(s.ended.score > 50, 'score ' + s.ended.score);
      }
      assert.ok(s.log.length > 20 && s.log.length <= 400);
    });
  }
}
