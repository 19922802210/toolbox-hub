'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const IO = require('../js/core/kb-io.js');
const U = require('../js/core/kb-util.js');
const Z = require('../js/core/kb-zip.js');
const { readZip } = require('./helpers/zip-reader.js');

const existing = new Map([[U.titleKey('已有笔记'), { id: 'n_old', title: '已有笔记' }]]);
let counter = 0;
const newId = () => 'n_new' + ++counter;

function files() {
  return [
    { path: '知识库/已有笔记.md', text: '# 新内容', lastModified: 5000 },
    {
      path: '知识库/子目录/a.md',
      text: '---\ntitle: 带标题的笔记\ntags: [甲]\ncreated: 2026-01-02\n---\n![图](../图片/p%20q.png) ![[p q.png]] [[已有笔记]]\n```\n![代码里](../图片/p%20q.png)\n```'
    },
    { path: '知识库/其他/a.md', text: '同名 1' },
    { path: '知识库/再一个/a.md', text: '同名 2' },
    { path: '知识库/.obsidian/workspace.md', text: '配置' },
    { path: '知识库/不合法:名字?.md', text: 'x' },
    { path: '知识库/说明.pdf', text: '' }
  ];
}

test('导入：保留文件夹结构（去掉所选的顶层文件夹）、front matter、忽略隐藏目录', () => {
  const plan = IO.planImport({
    files: files(),
    images: [{ path: '知识库/图片/p q.png', size: 3 }],
    existing,
    policy: 'rename',
    newId
  });
  const byTitle = Object.fromEntries(plan.notes.map((n) => [n.title, n]));
  assert.equal(byTitle['带标题的笔记'].folder, '子目录');
  assert.equal(byTitle['带标题的笔记'].created, new Date(2026, 0, 2).getTime());
  assert.equal(byTitle['不合法 名字'].folder, '');
  assert.deepEqual(plan.ignored.sort(), ['知识库/.obsidian/workspace.md', '知识库/说明.pdf']);
  assert.deepEqual(plan.folders.sort(), ['其他', '子目录', '再一个'].sort());
  // 图片：相对路径改成内部附件引用，代码块里的不改，![[ ]] 写法保持不变
  const body = byTitle['带标题的笔记'].body;
  const att = plan.attachments[0];
  assert.equal(att.path, '图片/p q.png');
  assert.equal(att.type, 'image/png');
  assert.ok(body.includes('![图](attachment:' + att.id + ')'));
  assert.ok(body.includes('![[p q.png]]'));
  assert.ok(body.includes('![代码里](../图片/p%20q.png)'));
  // 导入到指定文件夹
  const p2 = IO.planImport({ files: files().slice(1, 2), existing: new Map(), targetFolder: '导入/2026', newId });
  assert.equal(p2.notes[0].folder, '导入/2026/子目录');
  assert.deepEqual(p2.folders.sort(), ['导入', '导入/2026', '导入/2026/子目录']);
});

test('导入同名处理：跳过 / 覆盖 / 重命名；同一批内的重名总是改名', () => {
  const skip = IO.planImport({ files: files(), existing, policy: 'skip', newId });
  assert.equal(skip.notes[0].action, 'skip');
  assert.equal(skip.conflicts.length, 1);
  assert.equal(skip.conflicts[0].existingId, 'n_old');
  const over = IO.planImport({ files: files(), existing, policy: 'overwrite', newId });
  assert.equal(over.notes[0].action, 'overwrite');
  assert.equal(over.notes[0].id, 'n_old');
  assert.equal(over.notes[0].body, '# 新内容');
  const ren = IO.planImport({ files: files(), existing, policy: 'rename', newId });
  assert.equal(ren.notes[0].action, 'create');
  assert.equal(ren.notes[0].title, '已有笔记 (2)');
  for (const plan of [skip, over, ren]) {
    const as = plan.notes.filter((n) => n.originalTitle === 'a').map((n) => n.title);
    assert.deepEqual(as, ['a', 'a (2)']);
  }
  assert.deepEqual(ren.stats, { create: 5, overwrite: 0, skip: 0, renamed: 2, attachments: 0, ignored: 2 });
  assert.deepEqual(skip.stats.skip, 1);
});

test('resolveRelative / commonRoot / isHiddenPath', () => {
  assert.equal(IO.resolveRelative('a/b', '../img/x%20y.png'), 'a/img/x y.png');
  assert.equal(IO.resolveRelative('a', './x.png'), 'a/x.png');
  assert.equal(IO.resolveRelative('', '../../x.png'), null);
  assert.equal(IO.resolveRelative('a/b', '<c d.png>'), 'a/b/c d.png');
  assert.equal(IO.commonRoot(['v/a.md', 'v/b/c.md']), 'v');
  assert.equal(IO.commonRoot(['v/a.md', 'w/b.md']), '');
  assert.equal(IO.commonRoot(['a.md']), '');
  assert.equal(IO.isHiddenPath('v/.trash/a.md'), true);
  assert.equal(IO.isHiddenPath('v/a.md'), false);
});

test('导出：按文件夹结构、文件名清理与去重、附件相对路径、链接保持 [[ ]]、空文件夹', () => {
  // 用本地时间构造时间戳，期望值才不随本机时区变化（front matter 按本地时间写，不带时区）
  const T = new Date(2026, 0, 15, 9, 30).getTime();
  const plan = IO.planExport({
    notes: [
      { id: '1', title: '根笔记', folder: '', body: '![图](attachment:att_1) [[入职指南]]', created: T, updated: T },
      {
        id: '2',
        title: '入职指南',
        folder: '入职/第一周',
        body: '---\ntitle: 保留\n---\n![图](attachment:att_1) `attachment:att_1`',
        created: 0,
        updated: 0
      },
      { id: '3', title: 'CON', folder: '入职', body: 'x', created: 0, updated: 0 },
      { id: '4', title: 'con', folder: '入职', body: 'y', created: 0, updated: 0 }
    ],
    folders: ['空文件夹/子', '入职/第一周'],
    attachments: [
      { id: 'att_1', name: '粘贴的图片.png' },
      { id: 'att_2', name: '粘贴的图片.png' }
    ]
  });
  const byId = Object.fromEntries(plan.files.map((f) => [f.noteId, f]));
  assert.equal(byId['1'].path, '根笔记.md');
  // 期望值是写死的本地时间：时间戳用本地时间构造，所以任何时区都应该得到同一行（比按实现现算期望值更严）
  // The expected text is a literal local time: the timestamp is built in local time, so every time zone must produce it
  assert.ok(
    byId['1'].text.startsWith('---\ncreated: 2026-01-15T09:30:00\nupdated: 2026-01-15T09:30:00\n---\n'),
    byId['1'].text
  );
  // 本地时间的格式本身也查一下，包括 UTC 以西时区里早于 1970 的时刻（洛杉矶下 0 是 1969-12-31T16:00:00）
  // Also check the local-time format itself, including a moment before 1970 west of UTC (0 is 1969-12-31T16:00:00 in Los Angeles)
  const local = U.localIso(0);
  assert.match(local, /^\d{4}-\d\d-\d\dT\d\d:\d\d:00$/);
  const d0 = new Date(0);
  const pad = (n) => String(n).padStart(2, '0');
  assert.equal(
    local,
    `${d0.getFullYear()}-${pad(d0.getMonth() + 1)}-${pad(d0.getDate())}T${pad(d0.getHours())}:${pad(d0.getMinutes())}:00`
  );
  assert.ok(byId['1'].text.endsWith('![图](attachments/粘贴的图片.png) [[入职指南]]'));
  assert.equal(byId['2'].path, '入职/第一周/入职指南.md');
  assert.equal(byId['2'].text, '---\ntitle: 保留\n---\n![图](../../attachments/粘贴的图片.png) `attachment:att_1`');
  assert.equal(byId['3'].path, '入职/CON_.md');
  assert.match(byId['3'].text, /title: CON/);
  assert.equal(byId['4'].path, '入职/con_ (2).md');
  assert.deepEqual(
    plan.attachments.map((a) => a.path),
    ['attachments/粘贴的图片.png', 'attachments/粘贴的图片 (2).png']
  );
  assert.deepEqual(plan.dirs, ['空文件夹', '空文件夹/子']);
  const noFm = IO.planExport({
    notes: [{ id: '1', title: 'x', folder: '', body: 'b', created: 0, updated: 0 }],
    frontMatter: false
  });
  assert.equal(noFm.files[0].text, 'b');
});

test('导出的 ZIP 可以按格式读回，内容与计划一致', () => {
  const plan = IO.planExport({
    notes: [{ id: '1', title: '安全巡检规程', folder: '规程', body: '[[入职指南]]', created: 0, updated: Date.now() }],
    folders: ['规程', '空'],
    attachments: [{ id: 'a', name: 'x.png' }]
  });
  const entries = plan.files.map((f) => ({ name: f.path, data: f.text, date: f.date }));
  for (const d of plan.dirs) entries.push({ name: d, dir: true });
  for (const a of plan.attachments) entries.push({ name: a.path, data: new Uint8Array([137, 80, 78, 71]) });
  const zip = readZip(Z.createZip(entries));
  assert.deepEqual(
    zip.entries.map((e) => e.name),
    ['规程/安全巡检规程.md', '空/', 'attachments/x.png']
  );
  assert.ok(zip.entries.every((e) => e.crcOk));
  assert.match(zip.entries[0].data.toString('utf8'), /\[\[入职指南\]\]$/);
});

test('单篇导出：只带引用到的附件', () => {
  const p = IO.planNoteExport(
    { id: '1', title: '笔记', folder: '深/层', body: '![a](attachment:att_1)', created: 0, updated: 0 },
    [
      { id: 'att_1', name: 'a.png' },
      { id: 'att_2', name: 'b.png' }
    ],
    false
  );
  assert.equal(p.fileName, '笔记.md');
  assert.equal(p.text, '![a](attachments/a.png)');
  assert.deepEqual(p.attachments, [{ id: 'att_1', path: 'attachments/a.png' }]);
  assert.deepEqual(IO.referencedAttachments('![x](attachment:a1) ![y](attachment:b-2) `attachment:c3`'), ['a1', 'b-2']);
});

test('HTML 导出：独立文档、严格 CSP、无脚本、笔记链接变文字、标题转义', () => {
  const doc = IO.buildHtmlDocument({
    title: '<script>x</script>',
    bodyHtml:
      '<p><a href="#" class="wikilink is-dangling" data-note="甲" title="t">甲</a> <a href="#" class="tag" data-tag="t">#t</a></p>' +
      '<div class="code-block"><div class="code-head"><span class="code-lang">js</span><button type="button" class="code-copy" data-action="copy-code" aria-label="复制代码">复制</button></div></div>',
    lang: 'zh-CN',
    meta: '更新于 2026-12-30'
  });
  assert.match(doc, /^<!doctype html>/);
  assert.match(doc, /Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'"/);
  assert.equal(/<script/i.test(doc), false);
  assert.match(doc, /&lt;script&gt;x&lt;\/script&gt;/);
  assert.match(doc, /<span class="wikilink is-dangling">甲<\/span>/);
  assert.match(doc, /<span class="tag">#t<\/span>/);
  assert.equal(doc.includes('<button'), false);
});
