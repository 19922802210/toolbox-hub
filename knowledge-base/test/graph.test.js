'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const G = require('../js/core/kb-graph.js');

function rng(seed) {
  let s = seed;
  return () => (s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
}
function randomGraph(n, m, seed) {
  const r = rng(seed || 1);
  const edges = [];
  for (let k = 0; k < m; k++) edges.push({ source: Math.floor(r() * n), target: Math.floor(r() * n) });
  return { nodes: Array.from({ length: n }, () => ({})), edges };
}
function allFinite(sim) {
  for (let i = 0; i < sim.n; i++) {
    if (!Number.isFinite(sim.x[i]) || !Number.isFinite(sim.y[i]) || !Number.isFinite(sim.vx[i])) return false;
  }
  return true;
}

test('数值稳定：空图、单点、重合点、自环、非法边、极大坐标都不出现 NaN', () => {
  const cases = [
    G.createSimulation([], []),
    G.createSimulation([{}], [{ source: 0, target: 0 }]),
    G.createSimulation(
      Array.from({ length: 30 }, () => ({ x: 1, y: 1 })),
      [
        { source: 0, target: 1 },
        { source: 0, target: 1 },
        { source: 5, target: 99 },
        { source: -1, target: 2 }
      ]
    ),
    G.createSimulation([{ x: 1e12, y: -1e12 }, { x: -1e12, y: 1e12 }, {}], [{ source: 0, target: 1 }])
  ];
  for (const sim of cases) {
    sim.tick(300);
    assert.equal(allFinite(sim), true);
  }
  // 重合点会被推开
  const b = cases[2].bounds();
  assert.ok(b.maxX - b.minX > 10);
  // 重复边、非法边被过滤
  assert.equal(cases[2].m, 1);
});

test('收敛：动能随温度下降而下降，最终稳定；势能低于初始布局', () => {
  const g = randomGraph(60, 90, 7);
  const sim = G.createSimulation(g.nodes, g.edges);
  const p0 = sim.potential();
  const energies = [];
  for (let i = 0; i < 400; i++) {
    sim.tick();
    energies.push(sim.energy());
  }
  const avg = (a, b) => energies.slice(a, b).reduce((s, v) => s + v, 0) / (b - a);
  assert.ok(avg(0, 30) > avg(100, 130), '前期动能应大于中期');
  assert.ok(avg(100, 130) > avg(370, 400), '中期动能应大于后期');
  assert.ok(avg(370, 400) < 0.05, '最终接近静止');
  assert.equal(sim.isStable(), true);
  assert.ok(sim.potential() < p0, '势能下降');
  assert.equal(allFinite(sim), true);
});

test('Barnes-Hut：近似斥力与精确值误差在 15% 以内', () => {
  const g = randomGraph(300, 0, 3);
  const sim = G.createSimulation(g.nodes, g.edges);
  sim.tick(40);
  let worst = 0;
  for (let i = 0; i < 300; i += 5) {
    const a = sim.approxRepulsion(i);
    const e = sim.exactRepulsion(i);
    const rel = Math.hypot(a[0] - e[0], a[1] - e[1]) / Math.max(1e-9, Math.hypot(e[0], e[1]));
    worst = Math.max(worst, rel);
  }
  assert.ok(worst < 0.15, 'worst=' + worst);
});

test('固定节点（拖动中）不动，释放后重新参与模拟', () => {
  const g = randomGraph(20, 30, 9);
  const sim = G.createSimulation(g.nodes, g.edges);
  sim.fix(3, 500, -200);
  sim.tick(50);
  assert.equal(sim.x[3], 500);
  assert.equal(sim.y[3], -200);
  sim.unfix(3);
  sim.reheat(0.8).tick(50);
  assert.notEqual(sim.x[3], 500);
});

test('性能：1000 个节点、2000 条边，每步平均 < 30ms', () => {
  const g = randomGraph(1000, 2000, 5);
  const sim = G.createSimulation(g.nodes, g.edges);
  const t0 = process.hrtime.bigint();
  sim.tick(60);
  const ms = Number(process.hrtime.bigint() - t0) / 1e6 / 60;
  assert.ok(ms < 30, ms + 'ms/tick');
  assert.equal(allFinite(sim), true);
});

test('buildGraph：孤立节点开关、未创建笔记的虚节点、过滤；neighborhood 按度数', () => {
  const notes = [
    { id: 'a', title: '甲', folder: 'x', tags: ['t'] },
    { id: 'b', title: '乙', folder: 'x/y', tags: [] },
    { id: 'c', title: '丙', folder: '', tags: [] },
    { id: 'd', title: '孤立', folder: '', tags: [] }
  ];
  const edges = [
    { source: 'a', target: 'b' },
    { source: 'b', target: 'a' },
    { source: 'b', target: 'c' }
  ];
  const full = G.buildGraph(notes, edges);
  assert.equal(full.nodes.length, 4);
  assert.equal(full.edges.length, 2);
  assert.deepEqual(
    full.nodes.map((n) => n.degree),
    [1, 2, 1, 0]
  );
  const noOrphans = G.buildGraph(notes, edges, { showOrphans: false });
  assert.deepEqual(
    noOrphans.nodes.map((n) => n.id),
    ['a', 'b', 'c']
  );
  assert.ok(noOrphans.edges.every((e) => e.source < 3 && e.target < 3));
  const ghosts = G.buildGraph(notes, edges, { unresolved: [{ key: '未建', title: '未建', sources: ['d'] }] });
  assert.equal(ghosts.nodes[4].ghost, true);
  assert.equal(ghosts.nodes[3].degree, 1);
  const filtered = G.buildGraph(notes, edges, { filter: (n) => n.folder.startsWith('x') });
  assert.equal(filtered.nodes.length, 2);
  const adj = { a: ['b'], b: ['a', 'c'], c: ['b', 'e'], e: ['c'] };
  const nb = (id) => adj[id] || [];
  assert.deepEqual([...G.neighborhood(nb, 'a', 1).keys()], ['a', 'b']);
  assert.deepEqual([...G.neighborhood(nb, 'a', 2).keys()], ['a', 'b', 'c']);
  assert.equal(G.neighborhood(nb, 'a', 3).get('e'), 3);
  assert.ok(G.nodeRadius(9) > G.nodeRadius(1));
});
