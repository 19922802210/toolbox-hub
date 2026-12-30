// 静态自检脚本（design.md §14）：node scripts/check.js [项目根目录]
// 不依赖任何第三方包；任一规则失败退出码为 1。
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

// .tmp 等是开发时的临时目录（预览截图、草稿），不属于小程序代码
const SKIP_DIRS = new Set(['node_modules', '.git', '.kiro', 'test', 'scripts', '.tmp', 'tmp', 'coverage']);
// 规则 5/6/7/10 只扫源码：排除 README、.kiro、test、第三方库 utils/qrcode.js
const SOURCE_EXT = new Set(['.js', '.json', '.wxml', '.wxss', '.wxs']);
const THIRD_PARTY = new Set(['utils/qrcode.js']);
// 模型白名单：文本模型从被检查项目的 config/models.js 读取（以配置为准），再加上生图模型
const IMAGE_MODELS = ['hy-image-v3.5-preview'];
function modelWhitelist(root) {
  const file = path.join(root, 'config', 'models.js');
  const ids = new Set(IMAGE_MODELS);
  // 被检查的目录里没有模型配置（例如单测的最小样例）时，用本模板当前的模型清单
  if (!fs.existsSync(file)) {
    ['hy4-flash', 'hy4', 'deepseek-v4.1-flash-1214', 'deepseek-v4.1-flash', 'deepseek-v4.1-flash-1017'].forEach((id) =>
      ids.add(id)
    );
  } else {
    const re = /\bid:\s*'([^']+)'/g;
    const text = fs.readFileSync(file, 'utf8');
    let m;
    while ((m = re.exec(text))) ids.add(m[1]);
  }
  return ids;
}
// 自定义组件上允许直接绑定的原生事件
const NATIVE_EVENTS = new Set([
  'tap',
  'longpress',
  'longtap',
  'touchstart',
  'touchmove',
  'touchend',
  'touchcancel',
  'transitionend',
  'animationstart',
  'animationiteration',
  'animationend'
]);

const SECRET_PATTERNS = [
  /AppSecret/i,
  /secret/i,
  /api[_-]?key/i,
  /access_token/i,
  /sk-[A-Za-z0-9]{16,}/,
  /password\s*[:=]\s*['"][^'"]+/i,
  /Bearer\s+[A-Za-z0-9]/
];
const FAKE_DATA_PATTERNS = [
  { name: '手机号', re: /(?<!\d)1[3-9]\d{9}(?!\d)/ },
  { name: '身份证号', re: /(?<!\d)\d{17}[\dXx](?!\d)/ },
  { name: '邮箱', re: /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+\.[A-Za-z]{2,}/ }
];

function read(file) {
  return fs.readFileSync(file, 'utf8');
}

function exists(file) {
  return fs.existsSync(file);
}

function rel(root, file) {
  return path.relative(root, file).split(path.sep).join('/');
}

function walk(dir, out = [], skip = SKIP_DIRS) {
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name);
    const st = fs.statSync(full);
    if (st.isDirectory()) {
      if (!skip.has(name)) walk(full, out, skip);
    } else {
      out.push(full);
    }
  }
  return out;
}

function lineOf(text, index) {
  let n = 1;
  for (let i = 0; i < index && i < text.length; i += 1) if (text.charCodeAt(i) === 10) n += 1;
  return n;
}

// 解析 wxml 的标签与属性，返回 [{tag, attrs:[{name,value,index}], index}]
function parseWxml(text) {
  const tags = [];
  const tagRe = /<([a-zA-Z][\w-]*)((?:"[^"]*"|'[^']*'|[^>"'])*)>/g;
  let m;
  while ((m = tagRe.exec(text))) {
    const attrs = [];
    const attrRe = /([\w:.-]+)(?:\s*=\s*("([^"]*)"|'([^']*)'))?/g;
    const body = m[2];
    const bodyStart = m.index + 1 + m[1].length;
    let a;
    while ((a = attrRe.exec(body))) {
      attrs.push({ name: a[1], value: a[3] !== undefined ? a[3] : a[4], index: bodyStart + a.index });
    }
    tags.push({ tag: m[1], attrs, index: m.index });
  }
  return tags;
}

const EVENT_ATTR = /^(capture-bind|capture-catch|mut-bind|bind|catch)(:?)([\w-]+)$/;

function parseEvent(attr) {
  const m = EVENT_ATTR.exec(attr.name);
  return m ? { kind: m[1], event: m[3], handler: attr.value } : null;
}

// 文件里是否定义了名为 name 的方法或属性（对象方法、name: 、async name()）
function definesMember(jsText, name) {
  const esc = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp('(^|[\\s,{])(async\\s+)?' + esc + '\\s*[(:]', 'm').test(jsText);
}

function triggeredEvents(jsText) {
  const set = new Set();
  const re = /triggerEvent\(\s*['"]([\w-]+)['"]/g;
  let m;
  while ((m = re.exec(jsText))) set.add(m[1]);
  return set;
}

function resolveComponent(root, fromFile, ref) {
  const base = ref.startsWith('/') ? path.join(root, ref) : path.resolve(path.dirname(fromFile), ref);
  return base;
}

function readJson(file) {
  try {
    return { ok: true, data: JSON.parse(read(file)) };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

function isSourceFile(root, file) {
  const r = rel(root, file);
  return SOURCE_EXT.has(path.extname(file)) && !THIRD_PARTY.has(r);
}

function sourceFiles(root) {
  return walk(root).filter((f) => isSourceFile(root, f));
}

// 路径是否被 git 忽略：优先用 git check-ignore；不在 git 仓库里（如解压的 zip）时退回解析 .gitignore。
function isGitIgnored(root, file) {
  const r = spawnSync('git', ['check-ignore', '-q', '--no-index', '--', file], { cwd: root });
  if (!r.error && (r.status === 0 || r.status === 1)) return r.status === 0;
  const ignore = path.join(root, '.gitignore');
  const lines = exists(ignore)
    ? read(ignore)
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l && !l.startsWith('#'))
    : [];
  const base = path.posix.basename(file);
  return lines.some((l) => {
    const t = l.replace(/^\//, '');
    if (l.startsWith('/') || t.includes('/')) return t === file;
    return t === base || t === '*.js' || t === '**/' + base;
  });
}

// 每条规则返回 {id, name, errors: string[], count}
function runChecks(root) {
  const results = [];
  const add = (id, name, count, errors) => results.push({ id, name, count, errors });

  const appPath = path.join(root, 'app.json');
  const appRes = exists(appPath) ? readJson(appPath) : { ok: false, error: '缺少 app.json' };
  if (!appRes.ok) {
    add(1, 'app.json 可解析', 0, ['app.json 无法读取：' + appRes.error]);
    return results;
  }
  const app = appRes.data;
  const pages = app.pages || [];

  // 规则 1：页面 4 文件、usingComponents 路径存在
  {
    const errors = [];
    let count = 0;
    for (const p of pages) {
      for (const ext of ['js', 'json', 'wxml', 'wxss']) {
        count += 1;
        if (!exists(path.join(root, p + '.' + ext))) errors.push(`${p}.${ext} 不存在`);
      }
    }
    const jsonFiles = walk(root).filter(
      (f) => f.endsWith('.json') && !['project.config.json', 'package.json', 'sitemap.json'].includes(path.basename(f))
    );
    for (const jf of jsonFiles) {
      const r = readJson(jf);
      if (!r.ok) {
        errors.push(`${rel(root, jf)} 不是合法 JSON：${r.error}`);
        continue;
      }
      const uc = r.data.usingComponents || {};
      for (const key of Object.keys(uc)) {
        count += 1;
        const base = resolveComponent(root, jf, uc[key]);
        for (const ext of ['js', 'json', 'wxml', 'wxss']) {
          if (!exists(base + '.' + ext)) errors.push(`${rel(root, jf)} 的组件 ${key} 缺少 ${rel(root, base)}.${ext}`);
        }
      }
    }
    add(1, '页面 4 文件齐全，usingComponents 路径存在', count, errors);
  }

  // 收集 wxml（页面、组件、自定义 tabBar）
  const wxmlFiles = walk(root).filter((f) => f.endsWith('.wxml'));

  // 规则 2、3、9：事件绑定
  {
    const e2 = [];
    const e3 = [];
    const e9 = [];
    let c2 = 0;
    let c3 = 0;
    let c9 = 0;
    for (const wf of wxmlFiles) {
      const text = read(wf);
      const jsFile = wf.replace(/\.wxml$/, '.js');
      const jsText = exists(jsFile) ? read(jsFile) : null;
      const jsonFile = wf.replace(/\.wxml$/, '.json');
      const local = exists(jsonFile) && readJson(jsonFile).ok ? readJson(jsonFile).data.usingComponents || {} : {};
      const usings = Object.assign({}, app.usingComponents, local);
      const name = rel(root, wf);
      for (const t of parseWxml(text)) {
        let hasBind = false;
        for (const attr of t.attrs) {
          const ev = parseEvent(attr);
          if (!ev) continue;
          hasBind = true;
          const line = lineOf(text, attr.index);
          const value = (attr.value || '').trim();
          c9 += 1;
          if (!value) {
            e9.push(`${name}:${line} ${attr.name} 值为空（假按钮）`);
            continue;
          }
          if (!value.includes('{{')) {
            c2 += 1;
            if (jsText === null) e2.push(`${name}:${line} ${value} 没有同名 js 文件`);
            else if (!definesMember(jsText, value))
              e2.push(`${name}:${line} ${value} 在 ${rel(root, jsFile)} 中没有对应方法`);
          }
          // 规则 3：自定义组件事件必须被该组件 triggerEvent
          if (usings[t.tag] && !NATIVE_EVENTS.has(ev.event)) {
            c3 += 1;
            const cBase = resolveComponent(root, exists(jsonFile) && local[t.tag] ? jsonFile : appPath, usings[t.tag]);
            const cJs = cBase + '.js';
            if (!exists(cJs)) e3.push(`${name}:${line} <${t.tag}> 的组件脚本不存在`);
            else if (!triggeredEvents(read(cJs)).has(ev.event))
              e3.push(`${name}:${line} <${t.tag}> 绑定了 ${ev.event}，组件没有 triggerEvent('${ev.event}')`);
          }
        }
        if (t.tag === 'button' && !hasBind) {
          const hasNative = t.attrs.some((a) => a.name === 'open-type' || a.name === 'form-type');
          c9 += 1;
          if (!hasNative) e9.push(`${name}:${lineOf(text, t.index)} <button> 没有任何绑定`);
        }
      }
    }
    add(2, 'WXML 事件绑定在 js 中有对应方法', c2, e2);
    add(3, '组件事件都有 triggerEvent', c3, e3);
    add(9, '无假按钮（绑定非空，button 有绑定）', c9, e9);
  }

  // 规则 4：wxml/wxss 无网络图片地址
  {
    const errors = [];
    let count = 0;
    const files = walk(root).filter((f) => f.endsWith('.wxml') || f.endsWith('.wxss'));
    for (const f of files) {
      const text = read(f);
      const re = /(src\s*=\s*["']\s*https?:\/\/|url\(\s*["']?\s*https?:\/\/)/g;
      count += 1;
      let m;
      while ((m = re.exec(text))) errors.push(`${rel(root, f)}:${lineOf(text, m.index)} 出现网络图片地址`);
    }
    add(4, 'wxml/wxss 无 http(s) 图片地址', count, errors);
  }

  const sources = sourceFiles(root);

  // 规则 5：密钥字样
  {
    const errors = [];
    for (const f of sources) {
      const text = read(f);
      const lines = text.split('\n');
      lines.forEach((ln, i) => {
        for (const re of SECRET_PATTERNS) {
          if (re.test(ln)) {
            errors.push(`${rel(root, f)}:${i + 1} 命中 ${re}`);
            break;
          }
        }
      });
    }
    add(5, '源码无密钥字样', sources.length, errors);
  }

  // 规则 6：环境 ID 不得写进源码；config.example.js 全是占位符；根 config.js 被忽略，utils/config.js 不被忽略
  {
    const errors = [];
    const { isPlaceholder } = require('../utils/config');
    const KEY_RE = /\b(envId|appid)\s*[:=]\s*['"]([^'"]*)['"]/g;
    const example = path.join(root, 'config.example.js');
    if (!exists(example)) errors.push('缺少 config.example.js');
    if (!exists(path.join(root, 'utils/config.js'))) errors.push('缺少 utils/config.js');
    if (!isGitIgnored(root, 'config.js')) errors.push('.gitignore 没有忽略根目录 config.js');
    if (isGitIgnored(root, 'utils/config.js'))
      errors.push('utils/config.js 被 .gitignore 忽略（会导致 clone 后缺文件）；请把规则写成 /config.js');
    let count = 0;
    for (const f of sources) {
      const name = rel(root, f);
      if (name === 'config.js') continue; // 本地真实配置，不进仓库
      const text = read(f);
      let m;
      KEY_RE.lastIndex = 0;
      while ((m = KEY_RE.exec(text))) {
        count++;
        if (!isPlaceholder(m[2])) errors.push(`${name} 含非占位符的 ${m[1]}`);
      }
    }
    add(6, '配置全为占位符，根 config.js 被忽略且 utils/config.js 未被忽略', count, errors);
  }

  // 规则 7：模型名白名单（来自 config/models.js）
  {
    const MODEL_WHITELIST = modelWhitelist(root);
    const errors = [];
    let count = 0;
    for (const f of sources) {
      const text = read(f);
      const re = /\bhy(?:\d|-image)[a-z0-9.-]*|\bdeepseek-[a-z0-9.-]+/g;
      let m;
      while ((m = re.exec(text))) {
        const name = m[0].replace(/[.-]+$/, '');
        count += 1;
        const bad = /^hy3/.test(name) || /^hy4-preview/.test(name);
        if (bad || !MODEL_WHITELIST.has(name))
          errors.push(`${rel(root, f)}:${lineOf(text, m.index)} 模型名 ${name} 不在白名单`);
      }
    }
    add(7, '模型名在白名单内', count, errors);
  }

  // 规则 8：themeClass 与 tabIndex
  {
    const errors = [];
    let count = 0;
    for (const p of pages) {
      const wx = path.join(root, p + '.wxml');
      count += 1;
      if (exists(wx) && !read(wx).includes('themeClass')) errors.push(`${p}.wxml 缺少 themeClass`);
    }
    const tabs = (app.tabBar && app.tabBar.list) || [];
    for (const t of tabs) {
      const js = path.join(root, t.pagePath + '.js');
      count += 1;
      if (exists(js) && !/\btabIndex\b/.test(read(js))) errors.push(`${t.pagePath}.js 缺少 tabIndex`);
    }
    add(8, '页面含 themeClass，tab 页含 tabIndex', count, errors);
  }

  // 规则 10：假数据（手机号、身份证号、邮箱）
  {
    const errors = [];
    for (const f of sources) {
      const text = read(f);
      for (const p of FAKE_DATA_PATTERNS) {
        const m = p.re.exec(text);
        if (m) errors.push(`${rel(root, f)}:${lineOf(text, m.index)} 疑似${p.name}：${m[0]}`);
      }
    }
    add(10, '无手机号/身份证号/邮箱', sources.length, errors);
  }

  // 规则 11：中英文语言包的 key 完全一致，且没有空值（locales/zh.js、locales/en.js）
  {
    const errors = [];
    const zhFile = path.join(root, 'locales', 'zh.js');
    const enFile = path.join(root, 'locales', 'en.js');
    let count = 0;
    if (exists(zhFile) && exists(enFile)) {
      const flat = (obj, prefix = '', out = {}) => {
        Object.keys(obj).forEach((k) => {
          const v = obj[k];
          const key = prefix ? `${prefix}.${k}` : k;
          if (v !== null && typeof v === 'object') flat(v, key, out);
          else out[key] = v;
        });
        return out;
      };
      const zh = flat(require(zhFile));
      const en = flat(require(enFile));
      count = Object.keys(zh).length;
      Object.keys(zh).forEach((k) => {
        if (!(k in en)) errors.push(`en.js 缺少 ${k}`);
      });
      Object.keys(en).forEach((k) => {
        if (!(k in zh)) errors.push(`zh.js 缺少 ${k}`);
      });
      [
        ['zh', zh],
        ['en', en]
      ].forEach(([name, dict]) => {
        Object.keys(dict).forEach((k) => {
          if (dict[k] === undefined || dict[k] === null || String(dict[k]).trim() === '')
            errors.push(`${name}.js 的 ${k} 为空`);
        });
      });
    }
    add(11, '中英文语言包 key 一致且无空值', count, errors);
  }

  // 规则 12：WXML 和 json 里不硬编码中文（界面文字都走语言包）；注释不算
  {
    const errors = [];
    const CJK = /[\u3400-\u9fff]/;
    const files = walk(root).filter(
      (f) =>
        (f.endsWith('.wxml') || f.endsWith('.json')) &&
        !['project.config.json', 'package.json', 'sitemap.json'].includes(path.basename(f))
    );
    for (const f of files) {
      const text = read(f).replace(/<!--[\s\S]*?-->/g, (c) => c.replace(/[^\n]/g, ' '));
      text.split('\n').forEach((ln, i) => {
        if (CJK.test(ln)) errors.push(`${rel(root, f)}:${i + 1} 含硬编码中文`);
      });
    }
    add(12, 'WXML 和 json 无硬编码中文', files.length, errors);
  }

  results.sort((a, b) => a.id - b.id);
  return results;
}

function main() {
  const root = path.resolve(process.argv[2] || path.join(__dirname, '..'));
  const results = runChecks(root);
  let failed = 0;
  for (const r of results) {
    const ok = r.errors.length === 0;
    if (!ok) failed += 1;
    console.log(`${ok ? '通过' : '失败'}  规则${r.id} ${r.name}（检查 ${r.count} 项）`);
    for (const e of r.errors) console.log('    ' + e);
  }
  console.log(failed ? `\n共 ${failed} 条规则失败` : '\n全部规则通过');
  process.exit(failed ? 1 : 0);
}

if (require.main === module) main();

module.exports = { runChecks, parseWxml, definesMember };
