/**
 * 把一个小程序目录打成浏览器可以直接执行的 bundle（预览器用）。
 * 每次请求现编译，项目小、几十毫秒，不做缓存。
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const wxml = require('./wxml');
const wxss = require('./wxss');

const SKIP = new Set(['node_modules', '.git', '.kiro', '.preview', 'test', 'tests', '__tests__']);

function walk(dir, base, out) {
  for (const name of fs.readdirSync(dir)) {
    // test / tests 只在根目录跳过：pages/test/index 是正常页面
    if (name.startsWith('.') || name === 'node_modules' || (dir === base && SKIP.has(name))) continue;
    const full = path.join(dir, name);
    const st = fs.statSync(full);
    if (st.isDirectory()) walk(full, base, out);
    else out.push(path.relative(base, full).split(path.sep).join('/'));
  }
  return out;
}

function normalize(p) {
  const parts = [];
  for (const seg of p.split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') parts.pop();
    else parts.push(seg);
  }
  return parts.join('/');
}

function resolvePath(from, rel) {
  if (rel.startsWith('/')) return normalize(rel);
  const dir = from.includes('/') ? from.slice(0, from.lastIndexOf('/')) : '';
  return normalize(dir + '/' + rel);
}

function build(root) {
  const files = walk(root, root, []);
  const read = (p) => {
    const full = path.join(root, p);
    return fs.existsSync(full) ? fs.readFileSync(full, 'utf8') : null;
  };
  read.resolve = resolvePath;
  const warnings = [];
  const chunks = [];
  const J = JSON.stringify;

  for (const f of files) {
    const ext = path.extname(f);
    try {
      if (ext === '.js') {
        const code = read(f);
        chunks.push(
          `__wx.def(${J(f)}, function(require, module, exports, App, Page, Component, Behavior, getApp, getCurrentPages, wx, requirePlugin, __wxConfig, global){\n${code}\n});`
        );
      } else if (ext === '.wxs') {
        chunks.push(`__wx.def(${J(f)}, function(require, module, exports, getRegExp, getDate){\n${read(f)}\n});`);
      } else if (ext === '.json') {
        const text = read(f);
        let data = {};
        try {
          data = JSON.parse(text);
        } catch (e) {
          warnings.push(`${f}: JSON 解析失败 ${e.message}`);
        }
        chunks.push(`__wx.json(${J(f)}, ${J(data)});`);
      } else if (ext === '.wxml') {
        const code = wxml.compile(read(f), f, read);
        // 单个文件生成的代码有语法错误时只丢这个文件（进 catch 给警告），不让整个 bundle 解析失败
        new vm.Script('(' + code + ')', { filename: f });
        chunks.push(`__wx.wxml(${J(f)}, ${code});`);
      } else if (ext === '.wxss') {
        const res = wxss.transform(read(f), f, resolvePath, read);
        warnings.push(...res.warnings);
        chunks.push(`__wx.wxss(${J(f)}, ${J(res.css)});`);
      }
    } catch (e) {
      warnings.push(`${f}: 编译失败 ${e.message}`);
      chunks.push(`__wx.warn(${J(f + ' 编译失败：' + e.message)});`);
    }
  }
  chunks.push(`__wx.warnings = ${J(warnings)};`);
  return { code: chunks.join('\n'), warnings, files };
}

module.exports = { build, resolvePath, normalize };
