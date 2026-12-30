'use strict';
/* 示例数据：只用虚构化名、规范化后不变、可解 / 无解标记和求解结果一致 */
const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('../js/core/model.js');
const Samples = require('../js/core/samples.js');
const Solver = require('../js/core/solver.js');

test('示例数据只用约定的虚构化名和示例单位', () => {
  const allowed = new Set(Samples.NAMES['zh-CN'].concat(Samples.NAMES.en));
  for (const id of Samples.IDS) {
    for (const lang of ['zh-CN', 'en']) {
      const p = Samples.build(id, lang);
      for (const per of p.people) assert.ok(allowed.has(per.name), id + ' 出现了名单外的名字 ' + per.name);
      assert.ok(['示例物业', 'Example Property'].includes(p.meta.org), p.meta.org);
      const text = JSON.stringify(p);
      assert.doesNotMatch(text, /@(?!example\.com)[a-z0-9-]+\.[a-z]/i);
      assert.doesNotMatch(text, /1[3-9]\d{9}/);
    }
  }
});

test('示例已经是规范化后的形态', () => {
  for (const id of Samples.IDS) {
    const p = Samples.build(id, 'zh-CN');
    assert.deepEqual(M.normalizeProject(p), p, id);
    assert.equal(p.meta.sampleId, id);
  }
});

test('界面列出 3 个示例：1 个能排出来、2 个故意无解', () => {
  const list = Samples.list('zh-CN');
  assert.equal(list.length, 3);
  assert.equal(list.filter((x) => x.feasible).length, 1);
  assert.equal(list[0].name, '示例物业安保部 · 12 人 · 31 天');
  for (const s of list) {
    const r = Solver.runSync(Solver.solve(Samples.build(s.id, 'zh-CN'), { effort: 'quick' }));
    assert.equal(r.status === 'ok', s.feasible, s.id + ' → ' + r.status);
  }
  assert.equal(Samples.build('nope'), null);
});
