// 预览审查发现的问题的回归测试（演示消息 id、按钮宽度、禁用态）
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { memory } = require('./helpers');

const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

test('演示模式预置的会话消息都有唯一 id（wx:key、复制、收藏、重新生成依赖它）', () => {
  const demo = require('../services/demo');
  const { storage } = memory();
  demo.seed(storage, 'zh', 1700000000000);
  const ids = [];
  storage.listSessions().forEach((s) => storage.getMessages(s.id).forEach((m) => ids.push(m.id)));
  assert.ok(ids.length > 0);
  assert.ok(ids.every(Boolean), '每条消息都要有 id');
  assert.strictEqual(new Set(ids).size, ids.length, 'id 不能重复');
});

test('读取旧数据时给缺 id 的消息补上稳定的 id，已有 id 不变', () => {
  const L = require('../pages/chat/logic');
  const r = L.ensureIds([
    { role: 'user', content: 'a', ts: 5 },
    { id: 'keep', role: 'assistant', content: 'b' },
    { role: 'assistant', content: 'c', ts: 7 }
  ]);
  assert.strictEqual(r.changed, true);
  assert.strictEqual(r.list[1].id, 'keep');
  assert.ok(r.list[0].id && r.list[2].id && r.list[0].id !== r.list[2].id);
  assert.deepStrictEqual(L.ensureIds(r.list), { list: r.list, changed: false });
});

test('按钮：用更高优先级覆盖 style v2 的 184px 限宽，禁用态保留原色', () => {
  const css = read('app.wxss');
  assert.match(css, /\.btn:not\(\[size='mini'\]\)\s*\{[^}]*width:\s*100%/);
  assert.match(css, /\.btn\[disabled\]:not\(\[type\]\)\s*\{[^}]*background:\s*var\(--primary\)/);
  assert.match(read('pages/backup/index.wxss'), /\.btn\.half:not\(\[size='mini'\]\)\s*\{[^}]*width:\s*48%/);
});
