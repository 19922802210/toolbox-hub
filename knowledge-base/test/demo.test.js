'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Demo = require('../js/core/kb-demo.js');
const LK = require('../js/core/kb-links.js');
const MD = require('../js/core/kb-markdown.js');
const NT = require('../js/core/kb-notes.js');
const U = require('../js/core/kb-util.js');
const { LinkIndex } = require('../js/core/kb-index.js');

const DANGLING = {
  'zh-CN': ['还没写的笔记', '灵感收集箱', '年度计划'],
  en: ['A note not written yet', 'Idea inbox', 'Yearly plan']
};

for (const lang of ['zh-CN', 'en']) {
  test(`示例知识库（${lang}）：约 20 篇、标题合法且不重名、都带示例标记`, () => {
    const kb = Demo.build(lang, new Date(2026, 11, 30, 10).getTime());
    assert.ok(kb.notes.length >= 18 && kb.notes.length <= 25, String(kb.notes.length));
    const keys = new Set();
    for (const n of kb.notes) {
      assert.equal(NT.validateTitle(n.title).ok, true, n.title);
      assert.ok(!keys.has(U.titleKey(n.title)), '重名：' + n.title);
      keys.add(U.titleKey(n.title));
      assert.equal(n.demo, true);
      assert.ok(n.updated >= n.created);
      assert.ok(n.folder === '' || kb.folders.includes(n.folder));
    }
    assert.equal(kb.notes.filter((n) => n.pinned).length, 1);
    // 正文不重复标题
    for (const n of kb.notes) assert.equal(n.body.startsWith('# ' + n.title + '\n'), false, n.title);
  });

  test(`示例知识库（${lang}）：链接都能解析（除了故意留的虚线链接），标题锚点存在，图谱没有孤立点`, () => {
    const kb = Demo.build(lang, new Date(2026, 11, 30, 10).getTime());
    const idx = new LinkIndex();
    kb.notes.forEach((n, i) => idx.setNote('n' + i, n.title, LK.extractLinks(n.body)));
    assert.deepEqual(
      idx
        .unresolved()
        .map((u) => u.title)
        .sort(),
      DANGLING[lang].slice().sort()
    );
    kb.notes.forEach((n, i) => {
      assert.ok(idx.degree('n' + i) > 0, '孤立：' + n.title);
      for (const l of LK.extractLinks(n.body)) {
        if (!l.heading) continue;
        const target = kb.notes.find((x) => U.titleKey(x.title) === l.key);
        assert.ok(MD.extractSection(target.body, l.heading), `${n.title} → ${l.title}#${l.heading}`);
      }
    });
    assert.ok(idx.edges().length >= 40, '链接要丰富：' + idx.edges().length);
    // 有标签、有层级标签、有任务、有附件引用
    const tags = new Set(kb.notes.flatMap((n) => LK.extractTags(n.body)));
    assert.ok(tags.size >= 8);
    assert.ok([...tags].some((t) => t.includes('/')));
    assert.ok(kb.notes.some((n) => n.body.includes('attachment:' + Demo.ROUTE_ID)));
    // 未链接的提及：至少有一处可演示
    const ideas = kb.notes.find((n) => n.title === (lang === 'en' ? 'Ideas to sort out' : '待整理的想法'));
    const procedure = lang === 'en' ? 'Safety patrol procedure' : '安全巡检规程';
    assert.ok(LK.findMentions(ideas.body, procedure).length >= 1);
  });

  test(`示例知识库（${lang}）：示例数据只用化名、掩码电话和 example.com 邮箱`, () => {
    const kb = Demo.build(lang);
    const text = kb.notes.map((n) => n.body).join('\n') + kb.attachments.map((a) => a.text).join('\n');
    assert.equal(/(?<![\d*])1[3-9]\d{9}(?!\d)/.test(text), false, '不能有完整手机号');
    for (const m of text.match(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g) || []) assert.match(m, /@example\.com$/);
    assert.equal(/<script/i.test(text), false);
    const svg = kb.attachments[0];
    assert.equal(svg.type, 'image/svg+xml');
    assert.match(svg.text, /^<svg xmlns="http:\/\/www.w3.org\/2000\/svg"/);
    assert.equal(/on\w+=/i.test(svg.text), false);
  });
}

test('每日笔记默认模板：中英都有，变量能被替换', () => {
  const now = new Date(2026, 11, 30).getTime();
  for (const lang of ['zh-CN', 'en']) {
    const out = NT.renderTemplate(Demo.DAILY_TEMPLATE[lang], { now, title: 'x' });
    assert.match(out, /^(周三|Wed) · /);
    assert.match(out, /\[\[2026-12-29\]\]/);
    assert.equal(out.includes('{{'), false);
    assert.ok(Demo.DAILY_FOLDER[lang]);
  }
});
