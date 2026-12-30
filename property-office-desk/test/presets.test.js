'use strict';
// 场景预设：4 套 × 2 种语言结构一致、班次可读、演示周期有效、示例名称虚构
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../js/core.js');
const P = require('../js/presets.js');

test('有 4 套预设：商场安全部、写字楼物业、小区物业、保洁班组', () => {
  assert.deepEqual(P.IDS, ['mall-security', 'office-building', 'residential', 'cleaning']);
  assert.deepEqual(
    P.list('zh-CN').map((p) => p.label),
    ['商场安全部', '写字楼物业', '小区物业', '保洁班组']
  );
  assert.equal(P.get('unknown', 'zh-CN').id, P.DEFAULT_ID);
  assert.equal(P.pickLang('fr'), 'zh-CN');
});

for (const id of P.IDS) {
  test('预设 ' + id + '：中英文结构一致、班次有效、对比度足够', () => {
    const zh = P.get(id, 'zh-CN');
    const en = P.get(id, 'en');
    assert.deepEqual(
      zh.shiftTypes.map((t) => [t.id, t.kind, t.color]),
      en.shiftTypes.map((t) => [t.id, t.kind, t.color])
    );
    assert.equal(zh.points.length, en.points.length);
    assert.deepEqual(zh.slots, en.slots);
    for (const p of [zh, en]) {
      assert.ok(p.label && p.desc);
      assert.ok(p.settings.orgName && p.settings.deptName && p.settings.inspectionTitle);
      for (const k of Object.keys(p.settings.templates)) assert.match(p.settings.templates[k], /\{org\}/);
      const seen = [];
      for (const t of p.shiftTypes) {
        assert.deepEqual(C.validateShiftType(seen, t, null), [], t.name);
        seen.push(t);
        assert.ok(C.contrastRatio(t.color, C.readableTextColor(t.color)) >= 4.5, t.name + ' 文字对比度不足');
      }
      // 每个统计类别里至少要有出勤类和休息类
      assert.ok(p.shiftTypes.some((t) => t.kind === 'rest'));
      assert.ok(p.shiftTypes.some((t) => t.kind === 'work' || t.kind === 'night'));
      p.demoCycle.forEach((sid) => assert.ok(C.shiftById(p.shiftTypes, sid), 'demoCycle 引用了不存在的班次 ' + sid));
      for (const n of p.points) assert.ok(n && C.charLen(n) <= C.LIMITS.pointName);
      for (const s of p.slots) assert.ok(s && C.charLen(s) <= C.LIMITS.slotName);
      assert.equal(new Set(p.points).size, p.points.length);
    }
  });
}

test('示例名称只用约定的虚构名', () => {
  const zhOrgs = P.IDS.map((id) => P.get(id, 'zh-CN').settings.orgName);
  zhOrgs.forEach((o) => assert.ok(['示例公司', '示例广场', '示例物业'].indexOf(o) >= 0, o));
  assert.deepEqual(P.DEMO_STAFF['zh-CN'], ['张三', '李四', '王五', '赵六', '钱七', '孙八']);
  P.IDS.forEach((id) => assert.match(P.get(id, 'en').settings.orgName, /^Sample /));
});
