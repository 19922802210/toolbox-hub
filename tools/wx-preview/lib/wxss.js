'use strict';
/**
 * WXSS → CSS（预览器用，只依赖 Node 内置模块）。
 *
 * 做三件事：
 *   1. 展开 @import（相对路径、以 / 开头的根路径）；
 *   2. 选择器里的内置组件标签加前缀：view → wx-view，page → wx-page（@keyframes 里的 from / to 不动）；
 *   3. 其余原样保留。rpx、env(safe-area-inset-*)、vh、prefers-color-scheme 留给浏览器端按设备参数替换。
 */

// 小程序内置组件（预览器里渲染成 wx-xxx 自定义元素）
const BUILTIN = new Set(
  (
    'page view text image button input textarea scroll-view swiper swiper-item navigator icon progress rich-text ' +
    'switch slider checkbox checkbox-group radio radio-group label form picker picker-view picker-view-column canvas ' +
    'video map cover-view cover-image movable-area movable-view web-view editor camera audio live-player live-pusher ' +
    'ad official-account open-data functional-page-navigator page-meta navigation-bar match-media root-portal ' +
    'share-element grid-view list-view sticky-header sticky-section keyboard-accessory channel-video block'
  ).split(' ')
);

const NESTED_PSEUDO = new Set(['not', 'is', 'where', 'has', 'matches', '-webkit-any', 'host', 'host-context']);
const isIdentChar = (c) => /[A-Za-z0-9_\-\u00a0-\uffff]/.test(c);
const isIdentStart = (c) => /[A-Za-z_\-\u00a0-\uffff]/.test(c);

// 跳过字符串，返回结束位置（指向结束引号之后）
function skipString(s, i) {
  const q = s[i];
  let j = i + 1;
  while (j < s.length && s[j] !== q) j += s[j] === '\\' ? 2 : 1;
  return j + 1;
}

// 找到与 s[i]（开括号）匹配的闭括号位置
function matchBracket(s, i, open, close) {
  let depth = 0;
  for (let j = i; j < s.length; j += 1) {
    const c = s[j];
    if (c === '"' || c === "'") {
      j = skipString(s, j) - 1;
      continue;
    }
    if (c === open) depth += 1;
    else if (c === close) {
      depth -= 1;
      if (depth === 0) return j;
    }
  }
  return s.length - 1;
}

/** 选择器里的内置组件标签名加 wx- 前缀 */
function transformSelector(sel) {
  let out = '';
  let i = 0;
  let expectType = true;
  const n = sel.length;
  while (i < n) {
    const c = sel[i];
    if (c === '"' || c === "'") {
      const e = skipString(sel, i);
      out += sel.slice(i, e);
      i = e;
      expectType = false;
    } else if (c === '\\') {
      out += sel.slice(i, i + 2);
      i += 2;
    } else if (c === '[') {
      const e = matchBracket(sel, i, '[', ']');
      out += sel.slice(i, e + 1);
      i = e + 1;
      expectType = false;
    } else if (c === ',' || c === '>' || c === '+' || c === '~' || /\s/.test(c)) {
      out += c;
      i += 1;
      expectType = true;
    } else if (c === '.' || c === '#') {
      let j = i + 1;
      while (j < n && (isIdentChar(sel[j]) || sel[j] === '\\')) j += sel[j] === '\\' ? 2 : 1;
      out += sel.slice(i, j);
      i = j;
      expectType = false;
    } else if (c === ':') {
      let j = i + 1;
      if (sel[j] === ':') j += 1;
      const nameStart = j;
      while (j < n && isIdentChar(sel[j])) j += 1;
      const name = sel.slice(nameStart, j).toLowerCase();
      out += sel.slice(i, j);
      i = j;
      if (sel[i] === '(') {
        const e = matchBracket(sel, i, '(', ')');
        const inner = sel.slice(i + 1, e);
        out += '(' + (NESTED_PSEUDO.has(name) ? transformSelector(inner) : inner) + ')';
        i = e + 1;
      }
      expectType = false;
    } else if (isIdentStart(c) && expectType) {
      let j = i;
      while (j < n && isIdentChar(sel[j])) j += 1;
      const name = sel.slice(i, j);
      out += BUILTIN.has(name) ? 'wx-' + name : name;
      i = j;
      expectType = false;
    } else {
      out += c;
      i += 1;
      if (c !== '*' && c !== '&' && c !== '|') expectType = false;
    }
  }
  return out;
}

// 去掉注释（字符串里的 /* 不算）
function stripComments(css) {
  let out = '';
  let i = 0;
  while (i < css.length) {
    const c = css[i];
    if (c === '"' || c === "'") {
      const e = skipString(css, i);
      out += css.slice(i, e);
      i = e;
    } else if (c === '/' && css[i + 1] === '*') {
      const e = css.indexOf('*/', i + 2);
      i = e === -1 ? css.length : e + 2;
    } else {
      out += c;
      i += 1;
    }
  }
  return out;
}

const BLOCK_AT = /^@(media|supports|container|layer|document|-moz-document)\b/i;

/**
 * @param {string} css     wxss 源文本
 * @param {string} file    文件路径（相对小程序根目录）
 * @param {(from:string, rel:string)=>string} resolve  路径解析
 * @param {(path:string)=>string|null} readFile
 * @param {Set<string>} [seen]  防止循环 import
 * @returns {{css:string, warnings:string[]}}
 */
function transform(css, file, resolve, readFile, seen = new Set()) {
  const warnings = [];
  seen.add(file);
  const src = stripComments(String(css || ''));

  function block(text) {
    let out = '';
    let i = 0;
    const n = text.length;
    while (i < n) {
      // 读前导：直到 { 或 ;
      let j = i;
      while (j < n && text[j] !== '{' && text[j] !== ';' && text[j] !== '}') {
        if (text[j] === '"' || text[j] === "'") j = skipString(text, j);
        else if (text[j] === '(') j = matchBracket(text, j, '(', ')') + 1;
        else j += 1;
      }
      const prelude = text.slice(i, j).trim();
      if (j >= n) {
        // 文件末尾的 @import 可以不写分号（CSS 语法里 EOF 也结束 at-rule）
        if (/^@import\b/i.test(prelude)) out += importRule(prelude);
        else if (prelude) out += prelude;
        break;
      }
      if (text[j] === '}') {
        i = j + 1;
        continue;
      }
      if (text[j] === ';') {
        if (/^@import\b/i.test(prelude)) out += importRule(prelude);
        else if (prelude) out += prelude + ';\n';
        i = j + 1;
        continue;
      }
      const end = matchBracket(text, j, '{', '}');
      const inner = text.slice(j + 1, end);
      if (prelude.startsWith('@')) {
        if (BLOCK_AT.test(prelude)) out += `${prelude} {\n${block(inner)}}\n`;
        else out += `${prelude} {${inner}}\n`;
      } else if (prelude) {
        out += `${transformSelector(prelude)} {${inner}}\n`;
      }
      i = end + 1;
    }
    return out;
  }

  function importRule(prelude) {
    const m = /^@import\s+(?:url\()?\s*["']?([^"')]+)["']?\s*\)?/i.exec(prelude);
    if (!m) return '';
    let target = m[1].trim();
    if (!/\.wxss$/.test(target)) target += '.wxss';
    const abs = resolve(file, target);
    if (seen.has(abs)) return '';
    const text = readFile(abs);
    if (text == null) {
      warnings.push(`${file}: @import 找不到 ${m[1]}`);
      return '';
    }
    const sub = transform(text, abs, resolve, readFile, seen);
    warnings.push(...sub.warnings);
    return sub.css;
  }

  const result = { css: block(src), warnings };
  // seen 只记录当前 import 链（防循环）；同一个文件被两个兄弟文件各自 import 时要各插一份
  seen.delete(file);
  return result;
}

module.exports = { transform, transformSelector, stripComments, BUILTIN };
