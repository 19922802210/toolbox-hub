'use strict';
/**
 * 不留假按钮（静态检查）：界面里所有按钮都走 data-action，由 app.js 的全局点击分发找到处理函数；
 * 输入框和下拉框走 data-input，由 registerInputs 找到处理函数。这里从源码里取出
 *   - 用到的操作名：index.html 与 js/ui/*.js 里的 data-action="…"、data-action="${… '字面量' …}"、
 *     提醒项的 action: '…'、dataset.action = … '字面量'；
 *   - 注册的操作名：registerActions({ … }) / registerInputs({ … }) 对象的顶层 key；
 * 确认每个用到的都注册过、注册过的都有人用。e2e 测试还会在页面里逐个检查渲染出来的 [data-action]。
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const UI_DIR = path.join(ROOT, 'js/ui');
const uiFiles = fs
  .readdirSync(UI_DIR)
  .filter((f) => f.endsWith('.js'))
  .map((f) => ({ name: 'js/ui/' + f, src: fs.readFileSync(path.join(UI_DIR, f), 'utf8') }));
const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

/** 跳过字符串（含模板字符串里的 ${…} 嵌套），返回结束位置之后的下标 */
function skipString(src, i) {
  const q = src[i];
  i++;
  while (i < src.length) {
    const c = src[i];
    if (c === '\\') {
      i += 2;
      continue;
    }
    if (q === '`' && c === '$' && src[i + 1] === '{') {
      i = skipBlock(src, i + 1);
      continue;
    }
    if (c === q) return i + 1;
    i++;
  }
  throw new Error('字符串没有结束');
}

/** 从 { / ( / [ 开始跳过一个平衡的块 */
function skipBlock(src, i) {
  let depth = 0;
  while (i < src.length) {
    const c = src[i];
    if (c === "'" || c === '"' || c === '`') {
      i = skipString(src, i);
      continue;
    }
    if (c === '/' && src[i + 1] === '/') {
      i = src.indexOf('\n', i);
      continue;
    }
    if (c === '/' && src[i + 1] === '*') {
      i = src.indexOf('*/', i) + 2;
      continue;
    }
    if (c === '{' || c === '(' || c === '[') depth++;
    else if (c === '}' || c === ')' || c === ']') {
      depth--;
      if (depth === 0) return i + 1;
    }
    i++;
  }
  throw new Error('括号不平衡');
}

/** 对象字面量（src[start] === '{'）的顶层 key */
function objectKeys(src, start) {
  const keys = [];
  let i = start + 1;
  let expectKey = true;
  const end = skipBlock(src, start) - 1;
  while (i < end) {
    const c = src[i];
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    if (c === '/' && src[i + 1] === '/') {
      i = src.indexOf('\n', i);
      continue;
    }
    if (expectKey) {
      if (c === "'" || c === '"') {
        const close = skipString(src, i);
        keys.push(src.slice(i + 1, close - 1));
        i = close;
      } else {
        const m = /^(?:async\s+)?([A-Za-z_$][\w$]*)/.exec(src.slice(i, i + 80));
        if (!m) throw new Error('读不出 key：' + src.slice(i, i + 30));
        keys.push(m[1]);
        i += m[0].length;
      }
      expectKey = false;
      continue;
    }
    if (c === "'" || c === '"' || c === '`') {
      i = skipString(src, i);
      continue;
    }
    if (c === '{' || c === '(' || c === '[') {
      i = skipBlock(src, i);
      continue;
    }
    if (c === ',') expectKey = true;
    i++;
  }
  return keys;
}

function registered(fnName) {
  const out = new Map();
  for (const f of uiFiles) {
    for (const m of f.src.matchAll(new RegExp(fnName + '\\(\\s*\\{', 'g'))) {
      const brace = m.index + m[0].length - 1;
      for (const k of objectKeys(f.src, brace)) out.set(k, f.name);
    }
  }
  return out;
}

function used(attr) {
  const list = [];
  const scan = (src, file) => {
    for (const m of src.matchAll(new RegExp(attr + '="([^"]*)"', 'g'))) {
      const v = m[1];
      if (!v.includes('${')) list.push({ name: v, where: file });
      else for (const s of v.matchAll(/'([a-z][a-z0-9-]*)'/g)) list.push({ name: s[1], where: file });
    }
    if (attr === 'data-action') {
      for (const m of src.matchAll(/\baction:\s*'([a-z][a-z0-9-]*)'/g)) list.push({ name: m[1], where: file });
      for (const m of src.matchAll(/dataset\.action = ([^;]+);/g)) {
        for (const s of m[1].matchAll(/'([a-z][a-z0-9-]*)'/g)) list.push({ name: s[1], where: file });
      }
    }
  };
  scan(indexHtml, 'index.html');
  uiFiles.forEach((f) => scan(f.src, f.name));
  return list;
}

test('解析 registerActions / registerInputs：能取出注册的操作', () => {
  const acts = registered('registerActions');
  assert.ok(acts.size >= 45, '只解析到 ' + acts.size + ' 个操作');
  for (const k of [
    'end-month',
    'tab',
    'open-unit',
    'negotiate',
    'event-choose',
    'slot-save',
    'slot-load',
    'export-save',
    'import-save'
  ]) {
    assert.ok(acts.has(k), '缺少 ' + k);
  }
  for (const k of acts.keys()) assert.match(k, /^[a-z][a-z0-9-]*$/, '操作名格式：' + k);
  assert.ok(registered('registerInputs').size >= 7);
});

test('每个 data-action 都有处理函数', () => {
  const acts = registered('registerActions');
  const u = used('data-action');
  assert.ok(u.length > 60, '只找到 ' + u.length + ' 处 data-action');
  const missing = u.filter((x) => !acts.has(x.name)).map((x) => x.where + ': ' + x.name);
  assert.deepEqual([...new Set(missing)], []);
});

test('注册过的操作都有地方用（没有死代码按钮）', () => {
  const names = new Set(used('data-action').map((x) => x.name));
  const unused = [...registered('registerActions').keys()].filter((k) => !names.has(k));
  assert.deepEqual(unused, []);
});

test('每个 data-input 都有处理函数', () => {
  const inputs = registered('registerInputs');
  const u = used('data-input');
  assert.ok(u.length >= 7);
  assert.deepEqual(
    u.filter((x) => !inputs.has(x.name)).map((x) => x.where + ': ' + x.name),
    []
  );
});

test('index.html 里的按钮都是 type="button" 且带 data-action', () => {
  const buttons = Array.from(indexHtml.matchAll(/<button\b([^>]*)>/g)).map((m) => m[1]);
  assert.ok(buttons.length >= 15);
  for (const attrs of buttons) {
    assert.match(attrs, /type="button"/, '缺少 type="button"：' + attrs.trim().slice(0, 80));
    assert.match(attrs, /data-action="[a-z]/, '没有 data-action：' + attrs.trim().slice(0, 80));
  }
});

test('界面脚本生成的按钮都带 data-action 和 type="button"', () => {
  let n = 0;
  for (const f of uiFiles) {
    for (const m of f.src.matchAll(/<button\b([\s\S]*?)>/g)) {
      const attrs = m[1];
      if (/\$\{[^}]*$/.test(attrs)) continue; // 属性里的插值被截断（> 来自箭头函数），下一个正则匹配会覆盖
      n++;
      assert.match(attrs, /data-action=/, f.name + ' 里有没有 data-action 的按钮：' + attrs.trim().slice(0, 80));
      assert.match(attrs, /type="button"/, f.name + ' 按钮缺少 type="button"：' + attrs.trim().slice(0, 80));
    }
  }
  assert.ok(n > 40, '只找到 ' + n + ' 个按钮模板');
});

test('index.html 只用经典脚本，CSP 只允许本地资源，不发网络请求', () => {
  assert.doesNotMatch(indexHtml, /type="module"/);
  assert.doesNotMatch(indexHtml, /(?:src|href)="(?:https?:)?\/\//);
  const csp = /http-equiv="Content-Security-Policy"\s+content="([^"]+)"/.exec(indexHtml);
  assert.ok(csp, '缺少 CSP');
  assert.match(csp[1], /default-src 'self'/);
  assert.match(csp[1], /connect-src 'none'/);
  for (const f of uiFiles) {
    assert.doesNotMatch(
      f.src,
      /\bfetch\(|XMLHttpRequest|WebSocket|new Audio\(/,
      f.name + ' 不应访问网络或加载音频文件'
    );
  }
});
