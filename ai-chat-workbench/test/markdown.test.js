'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { render, sanitizeUrl } = require('../js/core/markdown.js');

/** 生成的 HTML 里只能出现白名单标签和属性 */
const ALLOWED_TAGS = new Set([
  'p',
  'br',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'ul',
  'ol',
  'li',
  'blockquote',
  'pre',
  'code',
  'table',
  'thead',
  'tbody',
  'tr',
  'th',
  'td',
  'a',
  'strong',
  'em',
  'del',
  'hr',
  'span',
  'div',
  'button'
]);
const ALLOWED_ATTRS = new Set([
  'href',
  'title',
  'class',
  'target',
  'rel',
  'start',
  'type',
  'data-action',
  'aria-label',
  'aria-hidden'
]);

function assertSafe(html) {
  const tagRe = /<\/?([a-zA-Z][a-zA-Z0-9-]*)([^>]*)>/g;
  let m;
  while ((m = tagRe.exec(html))) {
    const tag = m[1].toLowerCase();
    assert.ok(ALLOWED_TAGS.has(tag), '出现了不允许的标签 <' + tag + '>：' + html);
    const attrRe = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*"([^"]*)"/g;
    let a;
    while ((a = attrRe.exec(m[2]))) {
      assert.ok(ALLOWED_ATTRS.has(a[1].toLowerCase()), '出现了不允许的属性 ' + a[1] + '：' + html);
      if (a[1] === 'href') assert.match(a[2], /^(https?:\/\/|mailto:)/i, 'href 只能是 http(s) / mailto：' + a[2]);
    }
    // 去掉合法的 key="value" 后不应该还剩别的东西（例如没加引号的 onerror=...）
    const rest = m[2].replace(/([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*"[^"]*"/g, '').trim();
    assert.equal(rest.replace(/\//g, ''), '', '标签里有无法识别的内容：' + m[0]);
  }
  assert.ok(!/javascript:/i.test(html.replace(/&[a-z#0-9]+;/gi, '')) || !/href="javascript:/i.test(html));
}

test('标题、段落、换行、强调、删除线、行内代码', () => {
  const html = render('# 标题\n\n第一行 **粗** *斜* ~~删~~ `code`\n第二行');
  assert.equal(
    html,
    '<h1>标题</h1>\n<p>第一行 <strong>粗</strong> <em>斜</em> <del>删</del> <code>code</code><br>第二行</p>'
  );
});

test('列表：无序、有序（起始编号）、嵌套、任务列表、松散列表', () => {
  assert.equal(render('- a\n- b\n  - c'), '<ul><li>a</li><li>b<ul><li>c</li></ul></li></ul>');
  assert.equal(render('3. x\n4. y'), '<ol start="3"><li>x</li><li>y</li></ol>');
  assert.equal(render('1. one\n\n2. two'), '<ol><li><p>one</p></li><li><p>two</p></li></ol>');
  const task = render('- [ ] todo\n- [x] done');
  assert.match(task, /md-task-item/);
  assert.match(task, /☐<\/span> todo/);
  assert.match(task, /is-done" aria-hidden="true">☑/);
  assert.equal(render('段落\n- 列表'), '<p>段落</p>\n<ul><li>列表</li></ul>');
  assert.equal(render('- - -'), '<hr>');
});

test('引用（嵌套）与分隔线', () => {
  assert.equal(render('> a\n> > b'), '<blockquote><p>a</p>\n<blockquote><p>b</p></blockquote></blockquote>');
  assert.equal(render('***'), '<hr>');
});

test('代码块：语言标签、复制按钮、内容转义、未闭合时也能显示', () => {
  const html = render('```js\nif (a < b && c) alert("x")\n```', { labels: { copy: '复制', copyCode: '复制代码' } });
  assert.match(html, /<span class="md-code-lang">js<\/span>/);
  assert.match(html, /data-action="copy-code" aria-label="复制代码"/);
  assert.match(html, /<code class="language-js">if \(a &lt; b &amp;&amp; c\) alert\(&quot;x&quot;\)<\/code>/);
  const open = render('```python\nprint(1)');
  assert.match(open, /<code class="language-python">print\(1\)<\/code>/);
  const noBtn = render('```\nx\n```', { copyButton: false });
  assert.ok(!/button/.test(noBtn), '导出 HTML 时不带按钮');
  assert.match(noBtn, /md-code-lang">text</);
  const tilde = render('~~~\n```inner\n~~~');
  assert.match(tilde, /<code>&#96;&#96;&#96;inner<\/code>/, '波浪线围栏里的反引号原样显示（已转义）');
});

test('代码块的语言标签不能注入属性', () => {
  const html = render('```"><img src=x onerror=alert(1)>\ncode\n```');
  assertSafe(html);
  assert.ok(!/onerror/.test(html.replace(/&[a-z#0-9]+;/g, '')) || !/<img/.test(html));
});

test('表格：对齐、行内代码里的竖线、单元格转义、缺少的单元格补空', () => {
  const html = render('| 名称 | 值 | 备注 |\n|:---|---:|:---:|\n| a `x\\|y` | 1 |\n| <b>b</b> | 2 | ok |');
  assert.match(html, /<th class="al-l">名称<\/th><th class="al-r">值<\/th><th class="al-c">备注<\/th>/);
  assert.match(html, /<code>x\|y<\/code>/);
  assert.match(html, /<td class="al-c"><\/td>/);
  assert.match(html, /&lt;b&gt;b&lt;\/b&gt;/);
  assert.match(html, /md-table-wrap/);
  assertSafe(html);
});

test('链接：http(s) 新窗口打开并带 noopener noreferrer；自动链接与裸链接；结尾标点不算地址', () => {
  const html = render('[文档](https://example.com/a "标题") <https://example.org> 见 https://example.net/x?y=1。');
  assert.match(
    html,
    /<a href="https:\/\/example.com\/a" title="标题" target="_blank" rel="noopener noreferrer nofollow">文档<\/a>/
  );
  assert.match(html, /<a href="https:\/\/example.org" target="_blank" rel="noopener noreferrer nofollow">/);
  assert.match(html, /href="https:\/\/example.net\/x\?y=1"/);
  assert.match(html, /<\/a>。<\/p>$/);
  const paren = render('(see https://example.com/wiki/A_(b)) and https://example.com/x).');
  assert.match(paren, /href="https:\/\/example.com\/wiki\/A_\(b\)"/);
  assert.match(paren, /href="https:\/\/example.com\/x"/);
  assertSafe(html);
});

test('XSS：<script>、HTML 注入、事件属性都按文字显示', () => {
  const cases = [
    '<script>alert(1)</script>',
    '<img src=x onerror=alert(1)>',
    '<a href="javascript:alert(1)">x</a>',
    '<svg onload=alert(1)>',
    '<iframe src="https://example.com"></iframe>',
    '<div style="background:url(javascript:alert(1))">x</div>',
    '"><script>alert(1)</script>',
    '**<b onmouseover="alert(1)">粗</b>**'
  ];
  cases.forEach((c) => {
    const html = render(c);
    assertSafe(html);
    assert.ok(!/<(script|img|iframe|svg|style)\b/i.test(html), c + ' => ' + html);
  });
  assert.match(render('<script>alert(1)</script>'), /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
});

test('XSS：javascript: / data: / vbscript: 等协议的链接只显示文字', () => {
  const bad = [
    '[x](javascript:alert(1))',
    '[x](JaVaScRiPt:alert(1))',
    '[x](java\tscript:alert(1))',
    '[x]( javascript:alert(1))',
    '[x](&#106;avascript:alert(1))',
    '[x](data:text/html;base64,PHNjcmlwdD4=)',
    '[x](vbscript:msgbox(1))',
    '[x](file:///etc/passwd)',
    '<javascript:alert(1)>',
    '![x](javascript:alert(1))',
    '[x](//example.com)'
  ];
  bad.forEach((c) => {
    const html = render(c);
    assert.ok(!/<a /.test(html), c + ' 不应该生成链接：' + html);
    assertSafe(html);
  });
  assert.equal(sanitizeUrl('java' + 'script:alert(1)'), null);
  assert.equal(sanitizeUrl(' java\nscript:alert(1)'), null);
  assert.equal(sanitizeUrl('https://example.com/a b'), 'https://example.com/ab');
  assert.equal(sanitizeUrl('mailto:someone@example.com'), 'mailto:someone@example.com');
});

test('XSS：链接文字和标题里的引号、尖括号被转义，不能跳出属性', () => {
  const html = render(
    '[<img src=x>](https://example.com "a\\" onmouseover=\\"alert(1)") [y](https://x.example.com" onmouseover="alert(1))'
  );
  assertSafe(html);
  assert.ok(!/ onmouseover="/.test(html));
  const t2 = render('[t](https://example.com \'" onclick="x\')');
  assertSafe(t2);
});

test('图片不加载，只渲染成指向原图的链接', () => {
  const html = render('![示意图](https://example.com/a.png)');
  assert.ok(!/<img/.test(html));
  assert.match(html, /class="md-img-link"/);
  assert.match(html, /示意图<\/a>/);
});

test('反斜杠转义与私用区占位符字符不能伪造', () => {
  assert.equal(render('\\*不是斜体\\*'), '<p>*不是斜体*</p>');
  const forged = render('\uE0000\uE001 正常文字 `x`');
  assert.ok(!forged.includes('\uE000'));
  assert.match(forged, /正常文字 <code>x<\/code>/);
});

test('下划线强调不误伤 snake_case，乘号不误伤', () => {
  assert.equal(render('snake_case_name 2*3*4'), '<p>snake_case_name 2*3*4</p>');
  assert.equal(render('***粗斜*** __粗__'), '<p><strong><em>粗斜</em></strong> <strong>粗</strong></p>');
});

test('流式输出到一半的内容也能安全渲染（不抛异常）', () => {
  const full =
    '# 标题\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n```js\nconst x = "<y>";\n```\n\n- [链接](https://example.com)\n';
  for (let i = 0; i <= full.length; i++) {
    const html = render(full.slice(0, i));
    assertSafe(html);
  }
});

test('长文本渲染性能（100KB 以内应在 1 秒内完成）', () => {
  const block =
    '## 小节\n\n这是一段文字，包含 **加粗**、`代码` 和 [链接](https://example.com)。\n\n- 列表一\n- 列表二\n\n```js\nconsole.log(1);\n```\n\n';
  const text = block.repeat(Math.ceil(100000 / block.length));
  const t0 = Date.now();
  render(text);
  assert.ok(Date.now() - t0 < 1000, '渲染太慢：' + (Date.now() - t0) + 'ms');
});

test('恶意或异常输出不会让渲染退化成平方级（几万个不配对的 [ 或 *、_、~~）', () => {
  const cases = {
    brackets: ['[', 50000],
    stars: ['*a ', 20000],
    underscores: ['_a ', 20000],
    tildes: ['~~a ', 15000],
    doubleStars: ['**a ', 15000]
  };
  // 计的是本进程用掉的 CPU 时间（user + system），不是墙上时间：机器忙的时候（别的进程、并行跑的测试文件）
  // 本进程会被挂起，墙上时间被拉长，但 CPU 时间不会。两种长度交替测 3 轮、各取最快一次，让它们经历同样的机器状态。
  // 曾经的误报：12 个忙进程占满 8 核时，墙上时间版 6 次里失败 2 次（underscores 43ms → 179ms），算法本身是线性的。
  // We count this process's CPU time (user + system), not wall-clock time: on a busy machine (other processes, test
  // files running in parallel) the process gets descheduled and wall-clock time stretches, CPU time does not. The two
  // sizes are measured alternately for 3 rounds, fastest of each, so both see the same machine state. The wall-clock
  // version failed 2 of 6 runs with 12 busy processes on 8 cores (underscores 43 ms → 179 ms) although rendering is linear.
  const cpuMs = (fn) => {
    const t0 = process.cpuUsage();
    fn();
    const d = process.cpuUsage(t0);
    return (d.user + d.system) / 1000;
  };
  const growth = (fn, small, large) => {
    let a = Infinity;
    let b = Infinity;
    for (let i = 0; i < 3; i += 1) {
      a = Math.min(
        a,
        cpuMs(() => fn(small))
      );
      b = Math.min(
        b,
        cpuMs(() => fn(large))
      );
    }
    return { half: a, full: b };
  };
  // 先确认这种测法认得出平方级：一个故意写成平方级的函数，输入翻倍后必须涨到 3 倍以上
  // First make sure this way of measuring does catch quadratic growth: a deliberately quadratic function must exceed 3x
  const quadratic = (s) => {
    let k = 0;
    for (let i = 0; i < s.length; i += 1) for (let j = i; j < s.length; j += 1) k += s.charCodeAt(j) & 1;
    return k;
  };
  const q = growth(quadratic, 'ab'.repeat(1000), 'ab'.repeat(2000));
  assert.ok(
    q.full >= 3 * q.half,
    `测法失效：平方级函数只涨了 ${(q.full / q.half).toFixed(1)} 倍 / the measurement no longer detects quadratic growth`
  );
  for (const [name, [unit, n]] of Object.entries(cases)) {
    // 看输入翻倍后耗时涨了几倍，不看绝对毫秒数：线性约 2 倍，平方级约 4 倍（改进前 brackets 5 万个要 3.8 秒）。
    // 绝对阈值在慢机器和覆盖率插桩（慢十几倍）下会误报（终审 FA-01）
    const small = unit.repeat(n / 2);
    const large = unit.repeat(n);
    const { half, full } = growth(render, small, large);
    assert.ok(
      full < 3 * half + 30,
      `${name} 输入翻倍后 ${half.toFixed(0)}ms → ${full.toFixed(0)}ms，增长超过线性 / grows faster than linear`
    );
    assertSafe(render(large));
  }
});

test('强调和链接文字的长度上限足够日常使用：1000 字以内照常渲染', () => {
  const long = '字'.repeat(900);
  assert.ok(render('**' + long + '**').includes('<strong>' + long + '</strong>'));
  assert.ok(render('[' + long + '](https://example.com)').includes('>' + long + '</a>'));
  // 超过上限的按普通文字显示，内容不丢
  const tooLong = '字'.repeat(1500);
  const html = render('**' + tooLong + '**');
  assert.ok(!html.includes('<strong>') && html.includes(tooLong));
});
