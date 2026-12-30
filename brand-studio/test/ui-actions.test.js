'use strict';
/**
 * 不留假按钮（静态检查）：界面里所有按钮都走 data-action，由 app.js 的全局点击分发找到处理函数。
 * 这里从源码里取出
 *   - 用到的操作名：index.html 与 js/ui/*.js 里的 data-action="…"、data-action="${… '字面量' …}"、菜单项的 action: '…'；
 *   - 注册的操作名：各文件里 registerActions({ … }) 对象的顶层 key；
 * 确认每个用到的操作都注册过。操作名来自变量的（例如 bgSeg(action, …)）这里查不到，
 * e2e 测试会在页面里逐个检查渲染出来的 [data-action]。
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
    if (c === '/' && src[i + 1] === '*') {
      i = src.indexOf('*/', i) + 2;
      continue;
    }
    if (expectKey) {
      if (c === "'" || c === '"') {
        const close = skipString(src, i);
        keys.push(src.slice(i + 1, close - 1));
        i = close;
      } else {
        const m = /^[A-Za-z_$][\w$]*/.exec(src.slice(i, i + 80));
        if (!m) throw new Error('读不出 key：' + src.slice(i, i + 30));
        keys.push(m[0]);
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

function registeredActions() {
  const out = new Map();
  for (const f of uiFiles) {
    for (const m of f.src.matchAll(/registerActions\(\s*\{/g)) {
      const brace = m.index + m[0].length - 1;
      for (const k of objectKeys(f.src, brace)) out.set(k, f.name);
    }
  }
  return out;
}

function usedActions() {
  const used = [];
  const add = (name, where) => used.push({ name, where });
  const scan = (src, file) => {
    for (const m of src.matchAll(/data-action="([^"]*)"/g)) {
      const v = m[1];
      if (!v.includes('${')) add(v, file);
      else for (const s of v.matchAll(/'([a-z][a-z0-9-]*)'/g)) add(s[1], file);
    }
    for (const m of src.matchAll(/\baction:\s*'([a-z][a-z0-9-]*)'/g)) add(m[1], file);
  };
  scan(indexHtml, 'index.html');
  uiFiles.forEach((f) => scan(f.src, f.name));
  return used;
}

test('解析 registerActions：能取出各文件注册的操作', () => {
  const reg = registeredActions();
  assert.ok(reg.size > 100, '只解析到 ' + reg.size + ' 个操作');
  for (const k of ['undo', 'redo', 'view', 'open-export', 'export-download-pack', 'palette-export', 'project-new']) {
    assert.ok(reg.has(k), '缺少 ' + k);
  }
  for (const k of reg.keys()) assert.match(k, /^[a-z][a-zA-Z0-9-]*$/, '操作名格式：' + k);
});

test('每个 data-action 与菜单项都有处理函数', () => {
  const reg = registeredActions();
  const used = usedActions();
  assert.ok(used.length > 150, '只找到 ' + used.length + ' 处 data-action');
  const missing = used.filter((u) => !reg.has(u.name)).map((u) => u.where + ': ' + u.name);
  assert.deepEqual(Array.from(new Set(missing)), []);
});

test('index.html 里的按钮都是 type="button" 且带 data-action', () => {
  const buttons = Array.from(indexHtml.matchAll(/<button\b([^>]*)>/g)).map((m) => m[1]);
  assert.ok(buttons.length > 20);
  for (const attrs of buttons) {
    assert.match(attrs, /type="button"/, '按钮缺少 type="button"：' + attrs.trim().slice(0, 80));
    assert.match(attrs, /data-action="[a-z]/, '按钮没有 data-action：' + attrs.trim().slice(0, 80));
  }
});

test('界面脚本生成的按钮都带 data-action', () => {
  for (const f of uiFiles) {
    // 只看模板里的 <button …>：第一个 > 之前一定写了 data-action（约定把它写在前几个属性里）
    for (const m of f.src.matchAll(/<button\b([\s\S]*?)>/g)) {
      const attrs = m[1];
      if (attrs.includes('${') && !attrs.includes('data-action')) {
        // 属性里有插值时，> 可能来自箭头函数，取到的片段不完整；这种写法在本模块里不存在
        assert.fail(f.name + ' 里的按钮属性无法静态检查：' + attrs.slice(0, 60));
      }
      assert.match(attrs, /data-action=/, f.name + ' 里有没有 data-action 的按钮：' + attrs.trim().slice(0, 80));
    }
  }
});

test('index.html 只用经典脚本，CSP 只允许本地资源', () => {
  assert.doesNotMatch(indexHtml, /type="module"/);
  assert.doesNotMatch(indexHtml, /(?:src|href)="(?:https?:)?\/\//);
  const csp = /http-equiv="Content-Security-Policy"\s+content="([^"]+)"/.exec(indexHtml);
  assert.ok(csp, '缺少 CSP');
  assert.match(csp[1], /default-src 'self'/);
  assert.match(csp[1], /connect-src 'none'/);
});
