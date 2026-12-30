// 界面语言（中英双语）：取词、语言偏好、系统语言判定。纯函数，Node 里可直接测试。
// 语言偏好 pref：'auto'（跟随系统）| 'zh' | 'en'；当前生效语言 lang 只有 'zh' | 'en'。
// 全项目只有这里一处语言判定，config/demo.js 的 detectLang 也转调这里。
const zh = require('../locales/zh');
const en = require('../locales/en');

const LOCALES = { zh, en };
const LANGS = ['zh', 'en'];
const PREFS = ['auto', 'zh', 'en'];

// 系统语言：以 zh 开头为中文，否则英文；读不到时用中文（原项目默认语言）
function detectLang(getWx) {
  try {
    const w = getWx ? getWx() : typeof wx !== 'undefined' ? wx : null;
    const info = w && (w.getAppBaseInfo ? w.getAppBaseInfo() : w.getSystemInfoSync());
    const lang = info && info.language;
    if (!lang) return 'zh';
    return /^zh/i.test(lang) ? 'zh' : 'en';
  } catch (e) {
    return 'zh';
  }
}

const normalizePref = (p) => (PREFS.includes(p) ? p : 'auto');

let pref = 'auto';
let lang = 'zh';

// 设置语言偏好并返回生效语言。getWx 仅供测试注入
function setLang(next, getWx) {
  pref = normalizePref(next);
  lang = pref === 'auto' ? detectLang(getWx) : pref;
  return lang;
}

const getLang = () => lang;
const getPref = () => pref;

// 按路径取值：'home.title' → LOCALES[lang].home.title
function lookup(dict, key) {
  let cur = dict;
  const parts = String(key).split('.');
  for (let i = 0; i < parts.length; i += 1) {
    if (cur === null || typeof cur !== 'object') return undefined;
    cur = cur[parts[i]];
  }
  return cur;
}

// 把 {name} 占位符换成参数
function fill(text, params) {
  if (typeof text !== 'string' || !params) return text;
  return text.replace(/\{(\w+)\}/g, (m, k) => (params[k] === undefined || params[k] === null ? m : String(params[k])));
}

// 取词：当前语言缺 key 时回退中文，再缺则返回 key 本身。值可以是字符串、数组或对象
function t(key, params, forceLang) {
  const useLang = forceLang && LOCALES[forceLang] ? forceLang : lang;
  let v = lookup(LOCALES[useLang], key);
  if (v === undefined) v = lookup(LOCALES.zh, key);
  if (v === undefined) return String(key);
  return fill(v, params);
}

// 给 WXML 用的文案对象：common 加上指定分区（后者覆盖前者）。WXML 里写 {{t.xxx}}
function dict(sections = []) {
  const out = Object.assign({}, LOCALES.zh.common, LOCALES[lang].common);
  [].concat(sections).forEach((s) => {
    Object.assign(out, LOCALES.zh[s], LOCALES[lang][s]);
  });
  return out;
}

// 把嵌套对象展开成 {'a.b.0': 值}，用于检查 zh/en 的 key 是否一致
function flatten(obj, prefix = '', out = {}) {
  Object.keys(obj).forEach((k) => {
    const v = obj[k];
    const key = prefix ? `${prefix}.${k}` : k;
    if (v !== null && typeof v === 'object') flatten(v, key, out);
    else out[key] = v;
  });
  return out;
}

// 给配置对象加「随语言变化」的字段：读取时才取词，页面和测试照常用 item.name
function localized(base, prefix, fields) {
  const o = Object.assign({}, base);
  fields.forEach((f) =>
    Object.defineProperty(o, f, { enumerable: true, configurable: true, get: () => t(`${prefix}.${f}`) })
  );
  return o;
}

module.exports = {
  localized,
  LOCALES,
  LANGS,
  PREFS,
  detectLang,
  normalizePref,
  setLang,
  getLang,
  getPref,
  t,
  fill,
  dict,
  flatten
};
