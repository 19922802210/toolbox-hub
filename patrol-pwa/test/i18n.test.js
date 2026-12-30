'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const I18n = require('../js/core/i18n.js');
const zh = require('../js/i18n/zh.js');
const en = require('../js/i18n/en.js');

const ROOT = path.join(__dirname, '..');

function sources() {
  const out = [];
  const walk = (dir) => {
    for (const name of fs.readdirSync(dir)) {
      const p = path.join(dir, name);
      if (fs.statSync(p).isDirectory()) walk(p);
      else if (name.endsWith('.js')) out.push(p);
    }
  };
  walk(path.join(ROOT, 'js'));
  return out.filter((p) => !p.includes(path.join('js', 'i18n')));
}

// 动态拼接的 key：前缀 → 全部可能的后缀
const DYNAMIC = {
  'nav.': ['today', 'tickets', 'stats', 'setup', 'settings'],
  'result.': ['ok', 'abnormal', 'na', 'unset'],
  'run.method.': ['scan', 'manual', 'code'],
  'settings.count.': ['areas', 'points', 'routes', 'people', 'runs', 'checkins', 'tickets', 'photos'],
  'settings.sw.': ['none', 'file', 'unsupported', 'registered', 'failed'],
  'settings.theme.': ['system', 'light', 'dark'],
  'setup.tab.': ['points', 'areas', 'items', 'templates', 'routes', 'people', 'labels'],
  'stats.by.': ['day', 'week'],
  'stats.chart.': ['completion', 'outcomes', 'byPoint', 'byItem', 'byArea', 'heatmap', 'ticketTrend', 'ticketPriority'],
  'stats.chartNote.': [
    'completion',
    'outcomes',
    'byPoint',
    'byItem',
    'byArea',
    'heatmap',
    'ticketTrend',
    'ticketPriority'
  ],
  'stats.def.': ['completion', 'onTime', 'late', 'missed', 'abnormal', 'heatmap', 'handle', 'overdue'],
  'stats.preset.': ['7d', '30d', '90d', 'month', 'lastMonth', 'custom'],
  'task.status.': ['pending', 'active', 'done', 'late', 'missed', 'overdue'],
  'ticket.action.': ['start', 'submit', 'close', 'reject', 'sendBack'],
  'ticket.transitioned.': ['start', 'submit', 'close', 'reject', 'sendBack'],
  'ticket.notePlaceholder.': ['start', 'submit', 'close', 'reject', 'sendBack'],
  'ticket.event.': ['create', 'start', 'submit', 'close', 'reject', 'sendBack', 'edit'],
  'ticket.field.': ['title', 'description', 'location', 'areaId', 'pointId', 'priority', 'assignee', 'dueAt'],
  'ticket.filter.': ['active', 'open', 'processing', 'review', 'closed', 'all'],
  'ticket.priority.': ['low', 'medium', 'high', 'urgent'],
  'ticket.sortBy.': ['created_desc', 'created_asc', 'due_asc', 'priority_desc', 'updated_desc'],
  'ticket.status.': ['open', 'processing', 'review', 'closed'],
  'labels.layout.': ['l', 'm', 's'],
  'weekday.': ['1', '2', '3', '4', '5', '6', '7'],
  'warn.': ['backup_dangling', 'backup_no_photos'],
  'error.': []
};

test('中英文语言包 key 一一对应、没有空值、占位符一致', () => {
  const r = I18n.compare(zh, en);
  assert.deepEqual(r.onlyA, [], '只在中文里有的 key');
  assert.deepEqual(r.onlyB, [], '只在英文里有的 key');
  assert.deepEqual(r.emptyA, [], '中文空值');
  assert.deepEqual(r.emptyB, [], '英文空值');
  assert.deepEqual(r.placeholderMismatch, [], '占位符不一致');
  assert.ok(Object.keys(zh).length > 500);
});

test('代码里用到的每个 key 都在语言包里', () => {
  const missing = [];
  const dynamicPrefixes = new Set();
  for (const file of sources()) {
    const s = fs.readFileSync(file, 'utf8');
    for (const m of s.matchAll(/(?<![\w.])(?:App\.)?t\(\s*'([^']+)'(\s*\+)?/g)) {
      if (m[2]) dynamicPrefixes.add(m[1]);
      else if (!(m[1] in zh)) missing.push(path.relative(ROOT, file) + ': ' + m[1]);
    }
    for (const m of s.matchAll(/'(ticket\.event\.)'\s*\+/g)) dynamicPrefixes.add(m[1]);
  }
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  for (const m of html.matchAll(/data-i18n(?:-aria)?="([^"]+)"/g))
    if (!(m[1] in zh)) missing.push('index.html: ' + m[1]);
  assert.deepEqual(missing, []);
  for (const p of dynamicPrefixes) assert.ok(p in DYNAMIC, '动态 key 前缀没有登记：' + p);
  for (const [prefix, list] of Object.entries(DYNAMIC)) {
    for (const k of list) assert.ok(prefix + k in zh, '缺少 ' + prefix + k);
  }
});

test('业务代码抛出的每个错误码都有中英文文案', () => {
  const codes = new Set();
  for (const file of sources()) {
    const s = fs.readFileSync(file, 'utf8');
    for (const m of s.matchAll(/makeError\(\s*'([a-z_]+)'/g)) codes.add(m[1]);
    for (const m of s.matchAll(/\bcode:\s*'([a-z_]+)'/g)) codes.add(m[1]);
    for (const m of s.matchAll(/(?:fieldError|fail|push)\(\s*'[\w]*',?\s*'([a-z_]+)'/g)) codes.add(m[1]);
    for (const m of s.matchAll(/(?:fail|push)\(\s*'([a-z_]+)'/g)) codes.add(m[1]);
    for (const m of s.matchAll(/return '(range_[a-z_]+)'/g)) codes.add(m[1]);
  }
  // 导入备份时的提示（warnings）用 warn.<code>，其余都是 error.<code>
  const covered = (c) => ['error.', 'warn.'].some((p) => p + c in zh && p + c in en);
  const missing = Array.from(codes).filter((c) => !covered(c));
  assert.deepEqual(missing, []);
  assert.ok(codes.size > 60, '错误码数量 ' + codes.size);
});

test('翻译函数：格式化、回退、未知 key 原样返回', () => {
  const t = I18n.createTranslator({ zh: { a: '你好 {name}', b: '仅中文' }, en: { a: 'Hi {name}' } }, 'en');
  assert.equal(t('a', { name: 'Zhang San' }), 'Hi Zhang San');
  assert.equal(t('b'), '仅中文', '英文缺失时回退中文');
  assert.equal(t('nope'), 'nope');
  assert.equal(t.lang, 'en');
  assert.equal(t.has('b'), false);
  assert.equal(I18n.format('{a}-{b}', { a: 1 }), '1-{b}');
  assert.deepEqual(I18n.placeholders('{b} {a} {b}'), ['a', 'b']);
  assert.equal(I18n.createTranslator({ zh: {} }, 'fr').lang, 'zh');
});

test('初始语言：已保存的优先，否则默认中文（不跟随浏览器语言）', () => {
  assert.equal(I18n.pickLang('en'), 'en');
  assert.equal(I18n.pickLang('zh'), 'zh');
  assert.equal(I18n.pickLang(''), 'zh');
  assert.equal(I18n.pickLang('xx'), 'zh');
  assert.equal(I18n.pickLang(undefined), 'zh');
});
