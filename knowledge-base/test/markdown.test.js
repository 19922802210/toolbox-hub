'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const MD = require('../js/core/kb-markdown.js');

const opts = {
  resolveLink: (t) => ({ exists: t !== '不存在', title: t }),
  resolveAttachment: (id) => (id === 'att_ok' ? 'blob:null/1234' : null),
  resolveAttachmentByName: (name) => (name === 'pic.png' ? { url: 'blob:null/pic', id: 'att_pic' } : null)
};
const html = (md, o) => MD.render(md, Object.assign({}, opts, o || {})).html;

test('标题：ATX、结尾 #、setext、id 去重', () => {
  assert.match(html('# 一级 #'), /<h1 id="h-一级" data-line="0">一级<\/h1>/);
  assert.match(html('###### 六级'), /<h6 [^>]*>六级<\/h6>/);
  // 没有空格的是标签，不是标题
  assert.match(html('#没空格是标签'), /^<p data-line="0"><a href="#" class="tag" data-tag="没空格是标签">/);
  assert.match(html('标题\n===\n\n副标题\n---'), /<h1[^>]*>标题<\/h1><h2[^>]*>副标题<\/h2>/);
  const r = MD.render('## 重复\n## 重复');
  assert.deepEqual(
    r.headings.map((h) => h.id),
    ['h-重复', 'h-重复-1']
  );
  assert.equal(r.headings[1].line, 1);
});

test('段落与换行：单个换行渲染为 <br>，空行分段', () => {
  assert.equal(html('第一行\n第二行'), '<p data-line="0">第一行<br>第二行</p>');
  assert.equal(html('a\n\nb'), '<p data-line="0">a</p><p data-line="2">b</p>');
  assert.equal(html('a\\\nb'), '<p data-line="0">a<br>b</p>');
});

test('强调：粗体、斜体、嵌套、删除线、高亮、中文标点', () => {
  assert.match(html('**粗** *斜* ~~删~~ ==亮=='), /<strong>粗<\/strong> <em>斜<\/em> <del>删<\/del> <mark>亮<\/mark>/);
  assert.match(html('***都有***'), /<em><strong>都有<\/strong><\/em>/);
  assert.match(html('**外 *内* 外**'), /<strong>外 <em>内<\/em> 外<\/strong>/);
  // CommonMark 原规则下这里不会加粗，本实现放宽后可以
  assert.match(html('**注意：**后面的字'), /<strong>注意：<\/strong>后面的字/);
  assert.match(html('snake_case_name 和 _下划线_'), /snake_case_name 和 <em>下划线<\/em>/);
  assert.equal(html('2 * 3 * 4'), '<p data-line="0">2 * 3 * 4</p>');
  assert.equal(html('\\*不是斜体\\*'), '<p data-line="0">*不是斜体*</p>');
  assert.equal(html('单个 ~ 波浪'), '<p data-line="0">单个 ~ 波浪</p>');
});

test('行内代码：不同长度的反引号、内部不解析', () => {
  assert.match(html('`a **b**`'), /<code>a \*\*b\*\*<\/code>/);
  assert.match(html('``含 ` 反引号``'), /<code>含 ` 反引号<\/code>/);
  assert.match(html('`<script>`'), /<code>&lt;script&gt;<\/code>/);
  assert.equal(html('`未闭合'), '<p data-line="0">`未闭合</p>');
});

test('代码块：围栏、语言、复制按钮、高亮、缩进代码块、未闭合围栏', () => {
  const out = html('```js\nconst a = 1; // 注释\n```');
  assert.match(out, /<span class="code-lang">js<\/span>/);
  assert.match(out, /data-action="copy-code"/);
  assert.match(out, /<code class="language-js"><span class="tk-k">const<\/span>/);
  assert.match(out, /<span class="tk-c">\/\/ 注释<\/span>/);
  assert.match(html('~~~\n**原样**\n~~~'), /<code>\*\*原样\*\*<\/code>/);
  assert.match(html('    缩进代码'), /<pre><code>缩进代码<\/code><\/pre>/);
  assert.match(html('```\n没有结尾'), /<code>没有结尾<\/code>/);
  assert.match(html('```python\n# c\nprint("x")\n```'), /<span class="tk-c"># c<\/span>/);
  assert.match(html('```json\n{"k": 1}\n```'), /<span class="tk-a">&quot;k&quot;<\/span>/);
});

test('列表：无序、有序起始号、嵌套、宽松列表', () => {
  assert.equal(html('- a\n- b'), '<ul data-line="0"><li data-line="0">a</li><li data-line="1">b</li></ul>');
  assert.match(html('3. 三\n4. 四'), /<ol start="3" data-line="0">/);
  assert.match(
    html('- 父\n  - 子\n    - 孙'),
    /<li data-line="0">父<ul data-line="1"><li data-line="1">子<ul data-line="2"><li data-line="2">孙<\/li><\/ul><\/li><\/ul><\/li>/
  );
  assert.match(html('1. 一\n   - 子项'), /<ol data-line="0"><li data-line="0">一<ul/);
  assert.match(html('- a\n\n- b'), /<li data-line="0"><p data-line="0">a<\/p><\/li>/);
  // 换了符号就是新列表
  assert.equal((html('- a\n+ b').match(/<ul/g) || []).length, 2);
});

test('任务列表：复选框带源码行号，可回写源码', () => {
  const out = html('- [ ] 待办\n- [x] 完成');
  assert.match(out, /<ul class="task-list"/);
  assert.match(
    out,
    /<input type="checkbox" class="task-check" data-action="toggle-task" data-line="0" aria-label="[^"]+">/
  );
  assert.match(out, /data-line="1" checked/);
  const r = MD.render('- [ ] a\n- [X] b');
  assert.deepEqual(r.tasks, { total: 2, done: 1 });
  assert.equal(MD.toggleTask('- [ ] a\n- [x] b', 0), '- [x] a\n- [x] b');
  assert.equal(MD.toggleTask('- [ ] a\n- [x] b', 1), '- [ ] a\n- [ ] b');
  assert.equal(MD.toggleTask('> 1. [ ] 引用里', 0), '> 1. [x] 引用里');
  assert.equal(MD.toggleTask('普通行', 0), '普通行');
  assert.equal(MD.toggleTask('a', 5), 'a');
  assert.match(html('- [ ] 只读', { readonly: true }), / disabled/);
});

test('引用：嵌套、懒续行、Callout', () => {
  assert.match(
    html('> 一\n继续\n> > 二'),
    /<blockquote data-line="0"><p data-line="0">一<br>继续<\/p><blockquote data-line="2">/
  );
  assert.match(
    html('> [!warning] 注意\n> 内容'),
    /<div class="callout callout-warning" data-line="0"><div class="callout-title">注意<\/div>/
  );
  assert.match(
    html('> [!tip]- 折叠\n> 内容'),
    /<details class="callout callout-success" data-line="0"><summary class="callout-title">折叠<\/summary>/
  );
  assert.match(html('> [!unknown]\n> x'), /callout-info/);
});

test('表格：对齐、行内语法、转义竖线、代码里的竖线、补齐单元格', () => {
  const out = html('| 左 | 中 | 右 |\n|:--|:-:|--:|\n| **a** | `x|y` | [[笔记\\|别名]] |\n| 只有一格 |');
  assert.match(out, /<th class="al-l">左<\/th><th class="al-c">中<\/th><th class="al-r">右<\/th>/);
  assert.match(out, /<td class="al-l"><strong>a<\/strong><\/td>/);
  assert.match(out, /<code>x\|y<\/code>/);
  assert.match(out, /data-note="笔记">别名<\/a>/);
  assert.match(out, /<tr><td class="al-l">只有一格<\/td><td class="al-c"><\/td><td class="al-r"><\/td><\/tr>/);
  assert.equal(html('a | b\n--- | ---\n1 | 2').includes('<table>'), true);
  assert.equal(html('不是 | 表格').includes('<table>'), false);
});

test('分割线', () => {
  assert.equal(html('---'), '<hr data-line="0">');
  assert.equal(html('* * *'), '<hr data-line="0">');
  assert.equal(html('___'), '<hr data-line="0">');
});

test('链接：标题、括号、引用式、自动链接、裸网址、.md 链接、页内锚点', () => {
  assert.match(
    html('[示例](https://example.com "提示")'),
    /<a href="https:\/\/example.com" class="ext-link" target="_blank" rel="noopener noreferrer" title="提示">示例<\/a>/
  );
  assert.match(html('[w](https://example.com/a_(b))'), /href="https:\/\/example.com\/a_\(b\)"/);
  assert.match(html('[文字][ref]\n\n[ref]: https://example.com/r'), /href="https:\/\/example.com\/r"/);
  assert.match(html('<https://example.com>'), /<a href="https:\/\/example.com"/);
  assert.match(html('<zhangsan@example.com>'), /href="mailto:zhangsan@example.com"/);
  assert.match(
    html('访问https://example.com/x。然后'),
    /访问<a href="https:\/\/example.com\/x"[^>]*>https:\/\/example.com\/x<\/a>。然后/
  );
  assert.match(html('见 https://example.com/a.'), /example.com\/a<\/a>\./);
  assert.match(html('[另一篇](另一篇%20笔记.md#小节)'), /class="wikilink" data-note="另一篇 笔记" data-heading="小节"/);
  assert.match(html('[跳到](<#第二 节>)'), /class="anchor-link" data-anchor="第二-节">跳到<\/a>/);
  assert.match(html('[跳到](#第二节)'), /class="anchor-link" data-anchor="第二节"/);
  assert.match(html('[相对](docs/a.pdf)'), /<span class="link-relative"/);
});

test('图片：内部附件、按名嵌入、外链占位、安全的 data:image、缺失占位', () => {
  assert.match(
    html('![图](attachment:att_ok)'),
    /<img src="blob:null\/1234" alt="图" loading="lazy" data-attachment="att_ok">/
  );
  assert.match(html('![图](attachment:att_missing)'), /<span class="img-missing"/);
  assert.match(html('![[pic.png]]'), /<img src="blob:null\/pic" alt="pic.png"/);
  assert.match(html('![外链](https://example.com/a.png)'), /<a class="ext-image" href="https:\/\/example.com\/a.png"/);
  assert.equal(html('![外链](https://example.com/a.png)').includes('<img'), false);
  assert.match(html('![d](data:image/png;base64,iVBORw0KGgo=)'), /<img src="data:image\/png;base64,iVBORw0KGgo="/);
  assert.equal(html('![d](data:image/svg+xml;base64,PHN2Zz4=)').includes('<img'), false);
});

test('脚注：编号、回链、未定义的不渲染', () => {
  const out = html('正文[^a]，再次[^a]，未定义[^b]。\n\n[^a]: 脚注内容');
  assert.match(out, /<sup class="fn-ref"><a href="#fn-1" id="fnref-1" class="anchor-link">1<\/a><\/sup>/);
  assert.match(out, /id="fnref-1-1"/);
  assert.match(out, /\[\^b\]/);
  assert.match(
    out,
    /<section class="footnotes"><hr><ol><li id="fn-1"><p data-line="2">脚注内容<\/p><a href="#fnref-1" class="fn-back anchor-link"/
  );
});

test('wiki 链接：普通、别名、标题锚点、本篇标题、不存在的笔记、转义', () => {
  assert.match(html('[[示例笔记]]'), /<a href="#" class="wikilink" data-note="示例笔记">示例笔记<\/a>/);
  assert.match(html('[[示例笔记|显示文字]]'), /data-note="示例笔记">显示文字<\/a>/);
  assert.match(html('[[示例笔记#第二节]]'), /data-note="示例笔记" data-heading="第二节">示例笔记 &gt; 第二节<\/a>/);
  assert.match(html('[[#本篇标题]]'), /class="anchor-link" data-anchor="本篇标题">本篇标题<\/a>/);
  assert.match(html('[[不存在]]'), /class="wikilink is-dangling" data-note="不存在" title="[^"]+"/);
  assert.match(html('[[文件夹/子笔记]]'), /data-note="子笔记">子笔记<\/a>/);
  assert.match(html('[[示例笔记.md]]'), /data-note="示例笔记"/);
  assert.equal(html('\\[[不是链接]]'), '<p data-line="0">[[不是链接]]</p>');
  assert.equal(html('`[[代码里]]`'), '<p data-line="0"><code>[[代码里]]</code></p>');
  const r = MD.render('[[A]] [[B|b]] [[不存在]]', opts);
  assert.deepEqual(
    r.links.map((l) => [l.title, l.exists]),
    [
      ['A', true],
      ['B', true],
      ['不存在', false]
    ]
  );
});

test('嵌入 ![[笔记]]：渲染内容、按标题截取、防循环、限制层级', () => {
  const notes = {
    甲: { id: 'a', title: '甲', markdown: '---\ntitle: 甲\n---\n甲的内容\n\n## 小节\n小节内容\n\n## 其他\n其他内容' },
    乙: { id: 'b', title: '乙', markdown: '乙引用甲：\n\n![[甲#小节]]\n\n![[丙]]' },
    丙: { id: 'c', title: '丙', markdown: '![[乙]]' },
    自己: { id: 'self', title: '自己', markdown: '![[自己]]' }
  };
  const o = { resolveEmbed: (t) => notes[t] || null };
  const out = html('![[甲]]', o);
  assert.match(out, /<div class="embed" data-note="甲"><div class="embed-head">/);
  assert.match(out, /甲的内容/);
  assert.equal(out.includes('frontmatter'), false);
  const sec = html('![[甲#小节]]', o);
  assert.match(sec, /小节内容/);
  assert.equal(sec.includes('其他内容'), false);
  // 乙 → 丙 → 乙：循环被截断
  const loop = html('![[乙]]', o);
  assert.match(loop, /class="embed is-loop"/);
  assert.match(html('![[自己]]', Object.assign({ selfId: 'self' }, o)), /is-loop/);
  assert.match(html('![[没有这篇]]', o), /class="embed is-missing"/);
  // 嵌入里的标题 id 带前缀，不与正文冲突
  assert.match(sec, /id="e1-h-小节"/);
});

test('标签：#标签、层级、排除 C#、纯数字、网址片段', () => {
  const r = MD.render('#读书 #父/子 C#语言 #123 https://example.com/#frag 中文#不是');
  assert.deepEqual(r.tags, ['读书', '父/子']);
  assert.match(r.html, /<a href="#" class="tag" data-tag="父\/子">#父\/子<\/a>/);
});

test('front matter：渲染为属性表，可隐藏', () => {
  const out = html('---\ntitle: 测试\ntags: [甲, 乙]\n---\n正文');
  assert.match(out, /<details class="frontmatter" data-line="0" open><summary>/);
  assert.match(out, /data-tag="甲"/);
  assert.equal(html('---\ntitle: x\n---\n正文', { frontMatter: 'hide' }), '<p data-line="3">正文</p>');
  // 没闭合的不算 front matter
  assert.match(html('---\n不是\n'), /<hr/);
});

test('HTML 实体与白名单标签', () => {
  assert.equal(html('&copy; &#x41; &#66; &nbsp;x &unknown;'), '<p data-line="0">© A B \u00a0x &amp;unknown;</p>');
  assert.equal(
    html('<kbd>Ctrl</kbd>+<kbd>P</kbd> H<sub>2</sub>O'),
    '<p data-line="0"><kbd>Ctrl</kbd>+<kbd>P</kbd> H<sub>2</sub>O</p>'
  );
  assert.equal(html('<b>未闭合'), '<p data-line="0"><b>未闭合</b></p>');
  assert.equal(html('多余</b>'), '<p data-line="0">多余&lt;/b&gt;</p>');
});

test('辅助函数：extractSection、toPlainText、slugify、classifyUrl', () => {
  const md = '# A\n内容 A\n## A1\n内容 A1\n# B\n内容 B';
  assert.equal(MD.extractSection(md, 'A'), '# A\n内容 A\n## A1\n内容 A1');
  assert.equal(MD.extractSection(md, 'a1'), '## A1\n内容 A1');
  assert.equal(MD.extractSection(md, '没有'), null);
  assert.equal(MD.extractSection('```\n# 代码里\n```\n# 真的\nx', '代码里'), null);
  assert.equal(
    MD.toPlainText('---\ntitle: x\n---\n# 标题\n- [ ] **任务** [[笔记|别名]] [链接](https://example.com)'),
    '标题\n任务 别名 链接'
  );
  assert.equal(MD.slugify('Hello World！中文 标题'), 'hello-world中文-标题');
  assert.equal(MD.classifyUrl('JaVaScRiPt' + ':alert(1)').kind, 'blocked');
  assert.equal(MD.classifyUrl(' java\tscript:alert(1)').kind, 'blocked');
  assert.equal(MD.classifyUrl('attachment:att_1').kind, 'attachment');
  assert.equal(MD.classifyUrl('笔记.md').kind, 'note');
});

// ---------- XSS ----------

const ALLOWED_TAGS = new Set(
  'p br h1 h2 h3 h4 h5 h6 strong em del mark code pre div span button a img ul ol li input blockquote table thead tbody tr th td hr section sup sub kbd small b i u s ins details summary'.split(
    ' '
  )
);
const ALLOWED_ATTRS = new Set(
  'id class href target rel title src alt loading data-line data-note data-heading data-anchor data-tag data-attachment data-action type aria-label checked disabled start open'.split(
    ' '
  )
);

/** 逐个检查输出里的标签和属性：只允许白名单，链接与图片地址只允许安全协议。 */
function assertSafe(out, label) {
  const tagRe = /<\/?([a-zA-Z][\w-]*)([^>]*)>/g;
  let m;
  while ((m = tagRe.exec(out))) {
    const tag = m[1].toLowerCase();
    assert.ok(ALLOWED_TAGS.has(tag), `${label}: 不允许的标签 <${tag}> in ${out}`);
    const attrs = m[2];
    const attrRe = /\s([^\s=/>]+)(?:="([^"]*)")?/g;
    let a;
    let consumed = '';
    while ((a = attrRe.exec(attrs))) {
      const name = a[1].toLowerCase();
      consumed += a[0];
      assert.ok(ALLOWED_ATTRS.has(name), `${label}: 不允许的属性 ${name} in ${m[0]}`);
      const val = (a[2] || '').replace(/&amp;/g, '&');
      if (name === 'href') assert.ok(/^(https?:|mailto:|tel:|#)/i.test(val), `${label}: 不安全的 href ${val}`);
      if (name === 'src')
        assert.ok(
          /^(blob:|data:image\/(png|jpe?g|gif|webp|bmp|avif);base64,)/i.test(val),
          `${label}: 不安全的 src ${val}`
        );
    }
    assert.equal(
      attrs.replace(/\s*\/?$/, '').length,
      consumed.length,
      `${label}: 属性解析异常（可能有未加引号的属性）${m[0]}`
    );
  }
}

const XSS = [
  '<script>alert(1)</script>',
  '<img src=x onerror=alert(1)>',
  '<svg/onload=alert(1)>',
  '<iframe src="javascript:alert(1)"></iframe>',
  '<a href="javascript:alert(1)">x</a>',
  '<b onclick="alert(1)">x</b>',
  '<style>body{display:none}</style>',
  '<!-- 注释 --><details open ontoggle=alert(1)>',
  '[x](javascript:alert(1))',
  '[x](JAVASCRIPT:alert(1))',
  '[x]( javascript:alert(1))',
  '[x](java\nscript:alert(1))',
  '[x](&#106;avascript:alert(1))',
  '[x](javascript&colon;alert(1))',
  '[x](vbscript:msgbox(1))',
  '[x](data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==)',
  '[x](//evil.example.com)',
  '[x](https://example.com" onmouseover="alert(1))',
  '[x](<https://example.com" onmouseover="alert(1)>)',
  '[x](https://example.com "title\\" onmouseover=\\"alert(1)")',
  '![x" onerror="alert(1)](attachment:att_ok)',
  '![x](javascript:alert(1))',
  '![x](data:image/svg+xml;base64,PHN2ZyBvbmxvYWQ9YWxlcnQoMSk+)',
  '![x](data:text/html,<script>alert(1)</script>)',
  '[[" onmouseover="alert(1)]]',
  '[[笔记|<img src=x onerror=alert(1)>]]',
  '[[笔记#" onclick="alert(1)]]',
  '![[" onload="alert(1).png]]',
  '#"onmouseover=alert(1)',
  '```js" onload="alert(1)\ncode\n```',
  '```<script>\nx\n```',
  '# 标题"><script>alert(1)</script>',
  '[^"><script>]: 脚注\n\n正文[^"><script>]',
  '<https://example.com/"onmouseover="alert(1)>',
  'https://example.com/"onmouseover="alert(1)',
  '<zhang"onmouseover="x@example.com>',
  '| <script> | b |\n|---|---|\n| <img src=x onerror=1> | [x](javascript:1) |',
  '> [!note] <script>alert(1)</script>\n> x',
  '---\n"<script>": "<img src=x onerror=alert(1)>"\ntags: ["<b onclick=1>"]\n---\n',
  '<kbd onclick="alert(1)">x</kbd>',
  '<kbd >x</kbd><KBD>y</KBD>',
  '&lt;script&gt;alert(1)&lt;/script&gt;',
  '&#60;script&#62;alert(1)&#60;/script&#62;',
  '[x][r]\n\n[r]: javascript:alert(1)',
  '- [ ] <script>alert(1)</script>',
  '`</code><script>alert(1)</script>`'
];

test('XSS：所有用例的输出只含白名单标签、属性和安全地址', () => {
  const embedOpts = {
    resolveEmbed: () => ({
      id: 'x',
      title: '"><script>alert(1)</script>',
      markdown: '<script>alert(1)</script> [x](javascript:alert(1))'
    })
  };
  for (const c of XSS) {
    assertSafe(html(c), JSON.stringify(c));
    assertSafe(html(c, embedOpts), JSON.stringify(c) + ' (embed)');
    assert.equal(/<script/i.test(html(c)), false, c);
  }
  assertSafe(html('![[恶意]]', embedOpts), 'embed');
});

test('XSS：解析器给出的 blob 之外的附件地址不会被使用', () => {
  const evil = {
    resolveAttachment: () => 'java' + 'script:alert(1)',
    resolveAttachmentByName: () => ({ url: 'https://evil.example.com/a.png' })
  };
  const out = html('![a](attachment:att_ok) ![[pic.png]]', evil);
  assert.equal(out.includes('<img'), false);
  assertSafe(out, 'evil resolver');
});

test('健壮性：随机输入不抛异常、输出安全', () => {
  const pieces = [
    '*',
    '_',
    '`',
    '[',
    ']',
    '(',
    ')',
    '!',
    '#',
    '>',
    '-',
    '|',
    '\n',
    ' ',
    '\\',
    '<',
    '&',
    'a',
    '中',
    '[[',
    ']]',
    '~~',
    '==',
    '```',
    '1.',
    '[^1]',
    'http://x.y',
    '"',
    "'"
  ];
  let seed = 42;
  const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  for (let i = 0; i < 400; i++) {
    let s = '';
    const n = 1 + Math.floor(rnd() * 40);
    for (let k = 0; k < n; k++) s += pieces[Math.floor(rnd() * pieces.length)];
    assertSafe(html(s), JSON.stringify(s));
  }
});
