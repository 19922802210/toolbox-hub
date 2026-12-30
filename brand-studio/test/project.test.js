'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Project = require('../js/core/project.js');
const Templates = require('../js/core/templates.js');
const Doc = require('../js/core/doc.js');

function sampleProject() {
  const { doc, palette } = Templates.instantiate('cafe-badge', { lang: 'zh' });
  return Project.createProject({ name: '示例咖啡', doc, palette, now: Date.UTC(2026, 11, 30) });
}

test('新建项目：格式、版本、时间戳', () => {
  const p = sampleProject();
  assert.equal(p.format, Project.FORMAT);
  assert.equal(p.version, Project.VERSION);
  assert.equal(p.createdAt, '2026-12-30T00:00:00.000Z');
  assert.match(p.id, /^p[a-z0-9]+$/);
});

test('导出再导入（往返）：内容不变', () => {
  const p = sampleProject();
  const r = Project.parseImport(Project.serialize(p));
  assert.equal(r.ok, true);
  assert.equal(r.kind, 'project');
  assert.deepEqual(r.warnings, []);
  assert.deepEqual(r.migratedFrom, [1]);
  assert.deepEqual(r.projects[0], p);
});

test('版本 0（最小手写格式）迁移到版本 1', () => {
  const v0 = {
    name: '手写项目',
    width: 300,
    height: 200,
    background: '#ffffff',
    elements: [{ type: 'rect', x: 10, y: 10, w: 50, h: 50, fill: { type: 'solid', color: '#ff0000' } }],
    colors: ['#112233', '#445566', '#778899', '#AABBCC', '#DDEEFF']
  };
  const r = Project.parseImport(JSON.stringify(v0));
  assert.equal(r.ok, true);
  assert.deepEqual(r.migratedFrom, [0]);
  const p = r.projects[0];
  assert.equal(p.version, 1);
  assert.equal(p.name, '手写项目');
  assert.equal(p.doc.width, 300);
  assert.equal(p.doc.background, '#FFFFFF');
  assert.equal(p.doc.elements[0].fill.color, '#FF0000');
  assert.equal(p.palette.base, '#112233');
  assert.equal(p.palette.colors.find((c) => c.id === 'secondary').hex, '#445566');
  assert.equal(p.palette.colors.find((c) => c.id === 'neutral').hex, '#AABBCC');
  assert.equal(p.palette.colors.find((c) => c.role === 'custom').hex, '#DDEEFF');
});

test('拒绝：不是 JSON、不是项目、版本更新、版本非法、文件过大', () => {
  const codes = (text) => Project.parseImport(text).error.code;
  assert.equal(codes('{ not json'), 'badJson');
  assert.equal(codes('[]'), 'notProject');
  assert.equal(codes(JSON.stringify({ hello: 1 })), 'notProject');
  assert.equal(codes(JSON.stringify({ format: Project.FORMAT, version: 99, doc: {} })), 'newerVersion');
  assert.equal(codes(JSON.stringify({ format: Project.FORMAT, version: 'x' })), 'badVersion');
  assert.equal(codes(JSON.stringify({ format: Project.FORMAT, version: 1, doc: { elements: 3 } })), 'noElements');
  assert.equal(codes('x'.repeat(Project.MAX_FILE_CHARS + 1)), 'tooLarge');
  assert.equal(Project.parseImport(null).error.code, 'notText');
  // 带 BOM 的文件也能读
  assert.equal(Project.parseImport('\uFEFF' + Project.serialize(sampleProject())).ok, true);
});

test('导入时修正可修复的问题并给出警告', () => {
  const p = sampleProject();
  const raw = JSON.parse(JSON.stringify(p));
  raw.name = '';
  raw.createdAt = 'yesterday';
  raw.meta = { preset: 'weird', cropPreview: 'yes' };
  raw.palette.colors.push({ id: 'BAD ID', role: 'custom', name: 'x', hex: '#12345' });
  raw.palette.colors.shift(); // 去掉主色
  raw.doc.elements[0].opacity = 7;
  const r = Project.parseImport(JSON.stringify(raw));
  assert.equal(r.ok, true);
  const q = r.projects[0];
  assert.equal(q.name, '示例咖啡', '名称为空时取品牌名');
  assert.ok(!isNaN(Date.parse(q.createdAt)));
  assert.equal(q.meta.preset, 'custom');
  assert.equal(q.meta.cropPreview, false);
  assert.ok(q.palette.colors.some((c) => c.role === 'primary'));
  assert.equal(q.doc.elements[0].opacity, 1);
  const codes = r.warnings.map((w) => w.code);
  assert.ok(codes.includes('paletteFixed'));
  assert.ok(codes.includes('invalidColor'));
  assert.ok(codes.includes('clamped'));
});

test('备份文件：多个项目，坏项目跳过并给出警告，全坏则报错', () => {
  const a = sampleProject();
  const b = Project.duplicate(a, ' 副本');
  assert.notEqual(a.id, b.id);
  assert.equal(b.name, '示例咖啡 副本');
  const text = Project.serializeBackup([a, b, { junk: true }], Date.UTC(2026, 11, 30));
  const r = Project.parseImport(text);
  assert.equal(r.ok, true);
  assert.equal(r.kind, 'backup');
  assert.equal(r.projects.length, 2);
  assert.ok(r.warnings.some((w) => w.code === 'skippedProject' && w.index === 3));
  const bad = Project.parseImport(JSON.stringify({ format: Project.BACKUP_FORMAT, version: 1, projects: [{}] }));
  assert.equal(bad.ok, false);
  assert.equal(bad.error.code, 'emptyBackup');
  const newer = Project.parseImport(JSON.stringify({ format: Project.BACKUP_FORMAT, version: 2, projects: [] }));
  assert.equal(newer.error.code, 'newerVersion');
});

test('规范化后的文档仍满足不变量：id 唯一、nextId 足够大', () => {
  const p = sampleProject();
  p.doc.nextId = 1;
  const r = Project.normalizeProject(JSON.parse(JSON.stringify(p)));
  const ids = [];
  Doc.walk(r.project.doc.elements, (e) => ids.push(e.id));
  assert.equal(new Set(ids).size, ids.length);
  const el = Doc.createElement(r.project.doc, 'rect', {});
  assert.ok(!ids.includes(el.id));
});
