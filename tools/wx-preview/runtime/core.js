/* wx-preview 运行时核心：模块、组件实例、setData / observers、虚拟 DOM、事件。
 * 只求“看起来和小程序一致”，不追求完整实现；不支持的能力会在控制台打 [wx-preview] 警告。
 *
 * 关于 new Function / with（docs/CONVENTIONS.md §3 要求开发工具在文件头说明）：
 *   - 编译后的 WXML 模板用 with(作用域) 求值表达式，内联 <wxs> 用 new Function 执行；
 *   - 只在本地预览器里运行，执行的是开发者自己目录里的小程序代码，与小程序包本身无关；
 *   - 预览服务只接受本机 Host（见 serve.js），外部网页无法借它执行代码。
 */
(function () {
  'use strict';
  const W = (window.__wx = window.__wx || {});
  W.modules = {};
  W.jsons = {};
  W.wxmls = {};
  W.wxsss = {};
  W.pageDefs = {};
  W.compDefs = {};
  W.effects = [];
  W.errors = [];
  W.tplCache = {};
  W.sheetCache = {};
  let uidSeq = 0;

  /* ---------------- 工具 ---------------- */
  const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const isObj = (v) => v !== null && typeof v === 'object';
  const isPlain = (v) => Object.prototype.toString.call(v) === '[object Object]';
  function clone(v) {
    if (Array.isArray(v)) return v.map(clone);
    if (isPlain(v)) {
      const o = {};
      for (const k of Object.keys(v)) o[k] = clone(v[k]);
      return o;
    }
    return v;
  }
  function deepMerge(target, src) {
    for (const k of Object.keys(src)) {
      if (isPlain(src[k]) && isPlain(target[k])) deepMerge(target[k], src[k]);
      else target[k] = clone(src[k]);
    }
    return target;
  }
  const camel = (s) => s.replace(/-([a-z])/g, (m, c) => c.toUpperCase());
  const kebab = (s) => s.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase());
  W.util = { clone, camel, kebab, isPlain };

  function normalize(p) {
    const parts = [];
    for (const seg of p.split('/')) {
      if (!seg || seg === '.') continue;
      if (seg === '..') parts.pop();
      else parts.push(seg);
    }
    return parts.join('/');
  }
  function resolve(from, rel) {
    if (rel.startsWith('/')) return normalize(rel);
    const dir = from.includes('/') ? from.slice(0, from.lastIndexOf('/')) : '';
    return normalize(dir + '/' + rel);
  }
  W.resolve = resolve;

  W.warn = function (msg) {
    console.warn('[wx-preview] ' + msg);
  };
  W.reportError = function (where, err) {
    const msg = `${where}: ${err && err.stack ? err.stack : err}`;
    W.errors.push(msg);
    console.error('[wx-preview] ' + msg);
  };
  W.record = function (type, info) {
    W.effects.push({ type, info, t: Date.now(), seq: W.effects.length });
  };

  /* ---------------- 注册（bundle 调用） ---------------- */
  W.def = (p, fn) => (W.modules[p] = { fn });
  W.json = (p, d) => (W.jsons[p] = d);
  W.wxml = (p, f) => (W.wxmls[p] = f);
  W.wxss = (p, css) => (W.wxsss[p] = css);

  /* ---------------- 模块系统 ---------------- */
  const loadingStack = [];
  W.currentModule = () => loadingStack[loadingStack.length - 1];

  function makeRequire(from) {
    return function require(rel) {
      if (typeof rel !== 'string') throw new Error('require 参数必须是字符串');
      const base = rel.startsWith('.') || rel.startsWith('/') ? resolve(from, rel) : normalize(rel);
      const cands = [base, base + '.js', base + '/index.js'];
      if (!rel.startsWith('.') && !rel.startsWith('/')) {
        cands.push(
          'miniprogram_npm/' + base + '/index.js',
          'miniprogram_npm/' + base + '.js',
          'miniprogram_npm/' + base
        );
        cands.push(resolve(from, './' + rel), resolve(from, './' + rel) + '.js');
      }
      for (const c of cands) if (W.modules[c]) return loadModule(c);
      throw new Error(`module "${rel}" is not defined（来自 ${from}）`);
    };
  }

  function loadModule(p) {
    const m = W.modules[p];
    if (!m) throw new Error('模块不存在：' + p);
    if (m.loaded) return m.module.exports;
    m.loaded = true;
    m.module = { exports: {} };
    loadingStack.push(p);
    try {
      if (p.endsWith('.wxs')) {
        m.fn.call(null, makeRequire(p), m.module, m.module.exports, W.wxsGetRegExp, W.wxsGetDate);
      } else {
        const g = W.globals;
        m.fn.call(
          undefined,
          makeRequire(p),
          m.module,
          m.module.exports,
          g.App,
          g.Page,
          g.Component,
          g.Behavior,
          g.getApp,
          g.getCurrentPages,
          g.wx,
          g.requirePlugin,
          g.__wxConfig,
          g.global
        );
      }
    } catch (e) {
      W.reportError('执行 ' + p, e);
    } finally {
      loadingStack.pop();
    }
    return m.module.exports;
  }
  W.loadModule = loadModule;
  W.makeRequire = makeRequire;
  W.wxsGetRegExp = (pattern, flags) => new RegExp(pattern, flags);
  W.wxsGetDate = function () {
    return new (Function.prototype.bind.apply(Date, [null].concat([].slice.call(arguments))))();
  };

  /* ---------------- 构造器 ---------------- */
  let behaviorSeq = 0;
  function Behavior(def) {
    return { __behavior: true, id: 'b' + ++behaviorSeq, def: def || {} };
  }
  function Component(def) {
    const p = W.currentModule();
    if (!p) return W.warn('Component() 只能在模块顶层调用');
    W.compDefs[p.replace(/\.js$/, '')] = def || {};
  }
  function Page(def) {
    const p = W.currentModule();
    if (!p) return W.warn('Page() 只能在模块顶层调用');
    W.pageDefs[p.replace(/\.js$/, '')] = def || {};
  }

  /* ---------------- 定义归一化 ---------------- */
  const LIFETIMES = ['created', 'attached', 'ready', 'moved', 'detached', 'error'];

  function normProps(props) {
    const out = {};
    for (const k of Object.keys(props || {})) {
      let p = props[k];
      if (typeof p === 'function' || p === null) p = { type: p };
      const type = p.type === undefined ? null : p.type;
      let value = p.value;
      if (value === undefined) {
        if (type === String) value = '';
        else if (type === Number) value = 0;
        else if (type === Boolean) value = false;
        else if (type === Array) value = [];
        else value = null;
      }
      out[k] = { type, optionalTypes: p.optionalTypes || [], value, observer: p.observer };
    }
    return out;
  }

  // 把 behaviors 展平，按小程序规则合并
  function normalizeDef(raw, path, kind) {
    const def = {
      path,
      kind,
      data: {},
      properties: {},
      methods: {},
      lifetimes: {},
      pageLifetimes: {},
      observers: [],
      options: Object.assign({}, raw.options || {}),
      externalClasses: (raw.externalClasses || []).slice(),
      behaviors: new Set(),
      exportFn: null,
      extra: {}
    };
    const hooks = (name) => def.lifetimes[name] || (def.lifetimes[name] = []);
    const phooks = (name) => def.pageLifetimes[name] || (def.pageLifetimes[name] = []);
    function apply(d, isRoot) {
      for (const b of d.behaviors || []) {
        if (typeof b === 'string') {
          def.behaviors.add(b);
          continue;
        }
        if (b && b.__behavior) {
          if (def.behaviors.has(b.id)) continue;
          def.behaviors.add(b.id);
          def.behaviors.add(b);
          apply(b.def, false);
        }
      }
      if (d.data) deepMerge(def.data, typeof d.data === 'function' ? d.data() : d.data);
      Object.assign(def.properties, normProps(d.properties));
      Object.assign(def.methods, d.methods || {});
      for (const lt of LIFETIMES) {
        const fn = (d.lifetimes && d.lifetimes[lt]) || d[lt];
        if (typeof fn === 'function') hooks(lt).push(fn);
      }
      for (const k of ['show', 'hide', 'resize', 'routeDone']) {
        const fn = d.pageLifetimes && d.pageLifetimes[k];
        if (typeof fn === 'function') phooks(k).push(fn);
      }
      if (d.observers)
        for (const k of Object.keys(d.observers))
          def.observers.push({
            key: k,
            fields: k
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean),
            fn: d.observers[k]
          });
      if (typeof d.export === 'function') def.exportFn = d.export;
      if (kind === 'page' && isRoot) {
        // Page()：顶层函数都是方法，其他字段深拷贝到实例
        for (const k of Object.keys(d)) {
          if (
            [
              'data',
              'behaviors',
              'options',
              'properties',
              'observers',
              'lifetimes',
              'pageLifetimes',
              'methods'
            ].includes(k)
          )
            continue;
          if (typeof d[k] === 'function') def.methods[k] = d[k];
          else def.extra[k] = d[k];
        }
      }
    }
    apply(raw, true);
    if (raw.options && raw.options.addGlobalClass && !def.options.styleIsolation)
      def.options.styleIsolation = 'apply-shared';
    return def;
  }

  /* ---------------- 模板 ---------------- */
  W.getTemplate = function (file) {
    if (W.tplCache[file]) return W.tplCache[file];
    const f = W.wxmls[file];
    if (!f) return null;
    let t;
    try {
      t = f(H);
    } catch (e) {
      W.reportError('模板 ' + file, e);
      return null;
    }
    // wxs 模块
    const mods = {};
    for (const w of t.wxs || []) {
      try {
        if (w.src) {
          let target = resolve(file, w.src);
          if (!W.modules[target] && W.modules[target + '.wxs']) target += '.wxs';
          mods[w.module] = loadModule(target);
        } else {
          const module = { exports: {} };
          // eslint-disable-next-line no-new-func
          new Function(
            'module',
            'exports',
            'require',
            'getRegExp',
            'getDate',
            w.inline + '\n//# sourceURL=mp:///' + file + '.' + w.module + '.wxs'
          )(module, module.exports, makeRequire(file), W.wxsGetRegExp, W.wxsGetDate);
          mods[w.module] = module.exports;
        }
      } catch (e) {
        W.reportError(`wxs ${file} ${w.module}`, e);
      }
    }
    t.wxsModules = mods;
    W.tplCache[file] = t;
    return t;
  };

  function makeScope(data, wxs) {
    return new Proxy(
      {},
      {
        has: (t, k) => typeof k === 'string' && !k.startsWith('__'),
        get: (t, k) => {
          if (k === Symbol.unscopables) return undefined;
          if (wxs && hasOwn(wxs, k)) return wxs[k];
          return data == null ? undefined : data[k];
        }
      }
    );
  }
  W.makeScope = makeScope;

  function flatten(arr, out = []) {
    for (const v of arr) {
      if (Array.isArray(v)) flatten(v, out);
      else if (v) out.push(v);
    }
    return out;
  }

  // 模板代码里的 __h
  const reported = new Set();
  const H = {
    x(fn) {
      try {
        return fn();
      } catch (e) {
        // 成员访问已在编译期可选链化；走到这里的是真错误（多半在 WXS 函数里），报一次
        const msg = '表达式求值出错 / expression evaluation error: ' + (e && e.message);
        if (!reported.has(msg)) {
          reported.add(msg);
          W.reportError('WXML 表达式 / WXML expression', e);
        }
        return undefined;
      }
    },
    k(id, nodes) {
      const list = flatten([nodes]);
      list.forEach((v, j) => {
        if (v.k === 'e' && v.key === undefined) v.key = '\u0002' + id + (list.length > 1 ? '#' + j : '');
      });
      return list;
    },
    cat(parts) {
      let s = '';
      for (const v of parts) s += v == null ? '' : String(v);
      return s;
    },
    t(v) {
      return { k: 't', text: v == null ? '' : String(v) };
    },
    e(tag, props, events, children, line) {
      return { k: 'e', tag, props, events, children: flatten(children), line };
    },
    f(list, fn, keyName) {
      const out = [];
      const each = (item, index) => {
        let res = fn(item, index);
        res = Array.isArray(res) ? flatten(res) : res ? [res] : [];
        let key;
        if (keyName === '*this') key = isObj(item) ? JSON.stringify(item) : String(item);
        else if (keyName) key = isObj(item) && item[keyName] != null ? String(item[keyName]) : undefined;
        res.forEach((v, j) => {
          if (v.k === 'e' && key !== undefined) v.key = res.length > 1 ? key + '#' + j : key;
          else if (v.k === 'e' && typeof v.key === 'string' && v.key[0] === '\u0002') v.key += '@' + index; // 隐式 key 按项区分
          out.push(v);
        });
      };
      if (Array.isArray(list)) list.forEach(each);
      else if (typeof list === 'number') for (let i = 0; i < list; i += 1) each(i, i);
      else if (typeof list === 'string') Array.from(list).forEach(each);
      else if (isObj(list)) Object.keys(list).forEach((k) => each(list[k], k));
      return out;
    },
    sub(parent, itemName, item, indexName, index) {
      return new Proxy(
        {},
        {
          has: (t, k) => typeof k === 'string' && !k.startsWith('__'),
          get: (t, k) => {
            if (k === Symbol.unscopables) return undefined;
            if (k === itemName) return item;
            if (k === indexName) return index;
            return parent[k];
          }
        }
      );
    },
    tpl(file, name, data) {
      if (!name) return [];
      const own = W.getTemplate(file);
      const tryFile = (f) => {
        const t = W.getTemplate(f);
        return t && t.templates[name] ? t : null;
      };
      let found = own && own.templates[name] ? own : null;
      if (!found && own) {
        for (const imp of own.imports || []) {
          let target = resolve(file, imp);
          if (!/\.wxml$/.test(target)) target += '.wxml';
          found = tryFile(target);
          if (found) break;
        }
      }
      if (!found) {
        W.warn(`${file} 找不到模板 ${name}`);
        return [];
      }
      try {
        return found.templates[name](makeScope(data || {}, found.wxsModules));
      } catch (e) {
        W.reportError(`模板 ${name}`, e);
        return [];
      }
    },
    slot(name) {
      return { k: 'e', tag: 'slot', props: name ? { name } : {}, events: [], children: [] };
    },
    warn(msg) {
      W.warn(msg);
      return [];
    }
  };

  /* ---------------- 样式表 ---------------- */
  // 只换数值记号：跳过字符串和 url(...)，数字前不能紧挨标识符字符（.mt-20rpx、.h-100vh 是类名）
  // 数字写成 \d+(?:\.\d+)?|\.\d+，避免 \d*\.?\d+ 在长数字串上的多项式回溯
  const UNIT_RE =
    /("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|url\([^)]*\))|(?<![\w.-])(-?(?:\d+(?:\.\d+)?|\.\d+))(rpx|vh)\b/g;
  W.convertCss = function (css) {
    const d = W.device;
    return css
      .replace(UNIT_RE, (m, skip, n, unit) =>
        skip
          ? m
          : unit === 'rpx'
            ? +((parseFloat(n) * d.width) / 750).toFixed(3) + 'px'
            : `calc(${n} * var(--wxp-vh, 1vh))`
      )
      .replace(
        /(?:env|constant)\(\s*safe-area-inset-(top|bottom|left|right)\s*(?:,[^)]*)?\)/g,
        (m, side) => (d.safe[side] || 0) + 'px'
      )
      .replace(/\(\s*prefers-color-scheme\s*:\s*(dark|light)\s*\)/g, (m, s) =>
        s === W.theme ? '(min-width: 0px)' : '(max-width: 0px)'
      );
  };
  W.sheet = function (file) {
    if (W.sheetCache[file]) return W.sheetCache[file];
    const css = W.wxsss[file];
    if (css == null) return null;
    const s = new CSSStyleSheet();
    try {
      s.replaceSync(W.convertCss(css));
    } catch (e) {
      W.reportError('样式 ' + file, e);
    }
    W.sheetCache[file] = s;
    return s;
  };
  W.sheetFromText = function (key, css) {
    if (W.sheetCache[key]) return W.sheetCache[key];
    const s = new CSSStyleSheet();
    s.replaceSync(W.convertCss(css));
    W.sheetCache[key] = s;
    return s;
  };

  /* ---------------- 组件解析 ---------------- */
  W.defCache = {};
  W.getDef = function (path, kind) {
    const cacheKey = kind + ':' + path;
    if (W.defCache[cacheKey]) return W.defCache[cacheKey];
    if (!W.modules[path + '.js']) {
      W.warn('找不到脚本 ' + path + '.js');
    } else loadModule(path + '.js');
    let raw = kind === 'page' ? W.pageDefs[path] : W.compDefs[path];
    let realKind = kind;
    if (kind === 'page' && !raw && W.compDefs[path]) {
      raw = W.compDefs[path];
      realKind = 'page-component';
    }
    if (!raw) {
      W.warn(`${path} 没有调用 ${kind === 'page' ? 'Page()' : 'Component()'}`);
      raw = {};
    }
    const def = normalizeDef(raw, path, realKind);
    def.json = W.jsons[path + '.json'] || {};
    def.tplFile = path + '.wxml';
    def.cssFile = path + '.wxss';
    const app = W.jsons['app.json'] || {};
    def.using = {};
    const addUsing = (map, from) => {
      for (const name of Object.keys(map || {})) {
        const ref = map[name];
        if (typeof ref !== 'string' || ref.startsWith('plugin://')) continue;
        let target;
        if (ref.startsWith('/')) target = normalize(ref);
        else if (ref.startsWith('.')) target = resolve(from, ref);
        else
          target = W.modules['miniprogram_npm/' + ref + '.js']
            ? 'miniprogram_npm/' + ref
            : W.modules['miniprogram_npm/' + ref + '/index.js']
              ? 'miniprogram_npm/' + ref + '/index'
              : resolve(from, ref);
        if (W.modules[target + '/index.js'] && !W.modules[target + '.js']) target += '/index';
        def.using[name] = target;
      }
    };
    addUsing(app.usingComponents, 'app.json');
    addUsing(def.json.usingComponents, path + '.json');
    W.defCache[cacheKey] = def;
    return def;
  };

  /* ---------------- 实例 ---------------- */
  // 解析 setData 路径：a.b[1].c → ['a','b',1,'c']
  function parsePath(p) {
    const out = [];
    const re = /([^.[\]]+)|\[(\d+)\]/g;
    let m;
    while ((m = re.exec(p))) out.push(m[2] !== undefined ? +m[2] : m[1]);
    return out;
  }
  function getPath(obj, segs) {
    let cur = obj;
    for (const s of segs) {
      if (cur == null) return undefined;
      cur = cur[s];
    }
    return cur;
  }
  function setPath(obj, segs, value) {
    let cur = obj;
    for (let i = 0; i < segs.length - 1; i += 1) {
      const s = segs[i];
      if (!isObj(cur[s])) cur[s] = typeof segs[i + 1] === 'number' ? [] : {};
      cur = cur[s];
    }
    cur[segs[segs.length - 1]] = value;
  }

  function coerce(prop, v) {
    if (!prop) return v;
    const t = prop.type;
    if (t === String) return v == null ? '' : typeof v === 'string' ? v : isObj(v) ? JSON.stringify(v) : String(v);
    if (t === Number) {
      if (typeof v === 'number') return v;
      const n = Number(v);
      return isNaN(n) ? 0 : n;
    }
    if (t === Boolean) return !!v;
    if (t === Array) return Array.isArray(v) ? v : prop.optionalTypes.length ? v : [];
    if (t === Object) return isObj(v) ? v : prop.optionalTypes.length ? v : null;
    return v;
  }

  class Ctl {
    constructor(def, opts) {
      this.uid = ++uidSeq;
      this.def = def;
      this.kind = def.kind;
      this.isPage = def.kind !== 'component';
      this.parent = opts.parent || null; // 父组件控制器（slot 内容的 owner 是写模板的那一方）
      this.page = opts.page || this; // 所在页面控制器
      this.host = opts.host || null;
      this.root = opts.root; // 渲染容器（shadowRoot 或 wx-page）
      this.vnodes = [];
      this.tpl = W.getTemplate(def.tplFile);
      this.dirty = false;
      this.callbacks = [];
      this.alive = true;
      this.attached = false;
      this.extClassMap = {};
      const inst = (this.instance = {});
      Object.defineProperty(inst, '__ctl', { value: this, enumerable: false });
      const data = clone(def.data);
      for (const k of Object.keys(def.properties)) if (!hasOwn(data, k)) data[k] = clone(def.properties[k].value);
      inst.data = data;
      inst.properties = data;
      inst.is = def.path;
      inst.id = '';
      inst.dataset = {};
      if (this.isPage) {
        inst.route = def.path;
        inst.__route__ = def.path;
        inst.options = {};
        for (const k of Object.keys(def.extra)) inst[k] = clone(def.extra[k]);
      }
      for (const k of Object.keys(def.methods)) {
        const fn = def.methods[k];
        if (typeof fn === 'function') inst[k] = fn;
      }
      const self = this;
      inst.setData = function (obj, cb) {
        self.setData(obj, cb);
      };
      inst.triggerEvent = function (name, detail, options) {
        self.triggerEvent(name, detail, options);
      };
      inst.selectComponent = (sel) => self.selectComponent(sel);
      inst.selectAllComponents = (sel) => self.selectAllComponents(sel);
      inst.selectOwnerComponent = () => (self.parent ? self.parent.publicInstance() : null);
      inst.createSelectorQuery = () => W.createSelectorQuery().in(inst);
      inst.createIntersectionObserver = (opt) => W.createIntersectionObserver(inst, opt);
      inst.createMediaQueryObserver = () => ({ observe() {}, disconnect() {} });
      inst.getRelationNodes = () => [];
      inst.hasBehavior = (b) => def.behaviors.has(b) || (b && def.behaviors.has(b.id));
      inst.groupSetData = (fn) => fn && fn();
      inst.getPageId = () => 'pageId:' + self.page.uid;
      inst.animate = (selector, keyframes, duration, cb) => self.animate(selector, keyframes, duration, cb);
      inst.clearAnimation = (selector, opts, cb) => cb && setTimeout(cb, 0);
      inst.setUpdatePerformanceListener = () => {};
      inst.getOpenerEventChannel = () => self.eventChannel || W.makeEventChannel();
      if (this.isPage) inst.getTabBar = () => (self.tabBar ? self.tabBar.publicInstance() : null);
    }

    publicInstance() {
      if (this.def.exportFn) {
        try {
          return this.def.exportFn.call(this.instance);
        } catch (e) {
          W.reportError('export()', e);
        }
      }
      return this.instance;
    }

    callHook(name, args) {
      const list = this.def.lifetimes[name] || [];
      for (const fn of list) {
        try {
          fn.apply(this.instance, args || []);
        } catch (e) {
          W.reportError(`${this.def.path} ${name}`, e);
        }
      }
    }

    callPageLifetime(name, args) {
      for (const fn of this.def.pageLifetimes[name] || []) {
        try {
          fn.apply(this.instance, args || []);
        } catch (e) {
          W.reportError(`${this.def.path} pageLifetimes.${name}`, e);
        }
      }
    }

    callMethod(name, args) {
      const fn = this.instance[name];
      if (typeof fn !== 'function') return undefined;
      try {
        return fn.apply(this.instance, args || []);
      } catch (e) {
        W.reportError(`${this.def.path} ${name}`, e);
        return undefined;
      }
    }

    // 属性被父级更新
    setProps(changes, initial) {
      const data = this.instance.data;
      const changedPaths = [];
      for (const k of Object.keys(changes)) {
        const prop = this.def.properties[k];
        // 属性按值传递（glass-easel propertyPassingDeepCopy 默认 Simple）：子组件改不到父级的 data
        const v = clone(coerce(prop, changes[k]));
        const old = data[k];
        if (!initial && old === v && !isObj(v)) continue;
        data[k] = v;
        changedPaths.push([k]);
        // 初始值与默认值不同也算“变化”，observer 要触发
        if (prop && prop.observer && old !== v) {
          const fn = typeof prop.observer === 'function' ? prop.observer : this.instance[prop.observer];
          if (typeof fn === 'function') {
            try {
              fn.call(this.instance, v, old, [k]);
            } catch (e) {
              W.reportError(`${this.def.path} 属性 observer ${k}`, e);
            }
          }
        }
      }
      if (changedPaths.length) {
        this.runObservers(changedPaths);
        if (!initial) this.schedule();
      }
      return changedPaths.length;
    }

    setData(obj, cb) {
      if (!this.alive) return;
      if (!isObj(obj)) return;
      const data = this.instance.data;
      const changed = [];
      const propCalls = [];
      for (const key of Object.keys(obj)) {
        const segs = parsePath(key);
        if (!segs.length) continue;
        const v = obj[key];
        const prop = this.def.properties[segs[0]];
        const old = prop && prop.observer ? getPath(data, segs) : undefined;
        setPath(data, segs, v);
        changed.push(segs);
        // 自身 setData 改属性（含子字段）也触发属性 observer（见 component-framework/properties.html）
        if (prop && prop.observer && (segs.length > 1 || old !== data[segs[0]]))
          propCalls.push([prop, getPath(data, segs), old, segs]);
      }
      for (const [prop, nv, ov, segs] of propCalls) {
        const fn = typeof prop.observer === 'function' ? prop.observer : this.instance[prop.observer];
        if (typeof fn !== 'function') continue;
        try {
          fn.call(this.instance, nv, ov, segs);
        } catch (e) {
          W.reportError(`${this.def.path} 属性 observer ${segs[0]}`, e);
        }
      }
      W.record('setData', { path: this.def.path, keys: Object.keys(obj) });
      this.runObservers(changed);
      if (typeof cb === 'function') this.callbacks.push(cb);
      this.schedule();
    }

    runObservers(changed) {
      if (!this.def.observers.length) return;
      for (const ob of this.def.observers) {
        let hit = false;
        for (const f of ob.fields) {
          if (f === '**') {
            hit = true;
            break;
          }
          const deep = f.endsWith('.**');
          const fsegs = parsePath(deep ? f.slice(0, -3) : f);
          for (const c of changed) {
            // 设置的路径是监听路径的前缀（或相等）才触发；更深的子字段只触发带 .** 的监听
            if (!deep && c.length > fsegs.length) continue;
            const n = Math.min(c.length, fsegs.length);
            let same = true;
            for (let i = 0; i < n; i += 1) if (String(c[i]) !== String(fsegs[i])) same = false;
            if (same) hit = true;
          }
          if (hit) break;
        }
        if (!hit) continue;
        const args = ob.fields.map((f) => {
          if (f === '**') return this.instance.data;
          const deep = f.endsWith('.**');
          return getPath(this.instance.data, parsePath(deep ? f.slice(0, -3) : f));
        });
        try {
          ob.fn.apply(this.instance, args);
        } catch (e) {
          W.reportError(`${this.def.path} observers['${ob.key}']`, e);
        }
      }
    }

    schedule() {
      if (this.dirty) return;
      this.dirty = true;
      queueMicrotask(() => this.flush());
    }

    flush() {
      if (!this.alive) return;
      this.dirty = false;
      this.render();
      const cbs = this.callbacks.splice(0);
      for (const cb of cbs) {
        try {
          cb.call(this.instance);
        } catch (e) {
          W.reportError(`${this.def.path} setData 回调`, e);
        }
      }
    }

    render() {
      if (!this.tpl || !this.root) return;
      let vnodes;
      try {
        vnodes = flatten([this.tpl.render(makeScope(this.instance.data, this.tpl.wxsModules))]);
      } catch (e) {
        W.reportError(`${this.def.path} 渲染`, e);
        return;
      }
      patchChildren(this.root, this.vnodes, vnodes, this);
      this.vnodes = vnodes;
    }

    triggerEvent(name, detail, options) {
      if (!this.host) return;
      const o = options || {};
      W.record('triggerEvent', { path: this.def.path, name });
      const ev = new CustomEvent('wx-' + name, {
        bubbles: !!o.bubbles,
        composed: !!o.composed,
        cancelable: true,
        detail: { detail: detail === undefined ? {} : detail, source: this.host }
      });
      ev.__wxTrigger = true;
      this.host.dispatchEvent(ev);
    }

    // 在本组件模板（shadow/page）里找子组件
    selectComponent(sel) {
      const all = this.selectAllComponents(sel);
      return all.length ? all[0] : null;
    }
    selectAllComponents(sel) {
      if (!this.root || !sel) return [];
      let list;
      try {
        list = this.root.querySelectorAll(String(sel).replace(/>>>/g, ' '));
      } catch (e) {
        return [];
      }
      return Array.from(list)
        .filter((el) => el.__wxComp && el.__wxComp.alive)
        .map((el) => el.__wxComp.publicInstance());
    }

    animate(selector, keyframes, duration, cb) {
      const els = this.root ? this.root.querySelectorAll(selector) : [];
      const frames = (keyframes || []).map((f) => {
        const o = Object.assign({}, f);
        if (o.offset !== undefined) o.offset = +o.offset;
        return o;
      });
      let last;
      els.forEach((el) => {
        try {
          last = el.animate(frames, { duration, fill: 'forwards' });
        } catch (e) {
          /* 忽略 */
        }
      });
      if (cb) {
        if (last) last.onfinish = () => cb();
        else setTimeout(cb, duration);
      }
    }

    destroy() {
      if (!this.alive) return;
      destroyChildren(this.vnodes);
      this.alive = false;
      if (this.tabBar) this.tabBar.destroy();
      this.callHook('detached');
    }
  }
  W.Ctl = Ctl;

  /* ---------------- 虚拟 DOM ---------------- */
  const vkey = (v) => (v.k === 'e' && v.key !== undefined ? v.tag + '\u0001' + v.key : null);
  const sameType = (a, b) => a.k === b.k && (a.k === 't' || a.tag === b.tag);

  function hostTag(name) {
    const n = String(name).toLowerCase();
    if (
      n.includes('-') &&
      !/^(annotation-xml|color-profile|font-face|font-face-src|font-face-uri|font-face-format|font-face-name|missing-glyph)$/.test(
        n
      ) &&
      /^[a-z][a-z0-9._-]*$/.test(n)
    )
      return n;
    return 'wx-c-' + n.replace(/[^a-z0-9-]/g, '-');
  }

  function createNode(v, owner) {
    if (v.k === 't') return (v.el = document.createTextNode(v.text));
    const tag = v.tag;
    if (tag === 'slot') {
      const s = document.createElement('slot');
      if (v.props.name) s.name = String(v.props.name);
      v.el = s;
      return s;
    }
    const compPath = owner.def.using[tag];
    if (compPath && !(W.builtins[tag] && !W.modules[compPath + '.js'])) return createComponent(v, owner, compPath);
    const b = W.builtins[tag];
    if (!b) W.warn(`未知标签 <${tag}>（${owner.def.path}.wxml:${v.line}）`);
    const el = document.createElement('wx-' + tag);
    v.el = el;
    el.__wxOwner = owner;
    applyProps(el, {}, v.props, owner);
    bindEvents(el, v.events, owner);
    if (b && b.create) b.create(el, v.props, owner);
    if (!(b && b.void)) patchChildren(el, [], v.children, owner);
    if (b && b.update) b.update(el, v.props, {}, owner, true);
    return el;
  }

  function createComponent(v, owner, compPath) {
    const def = W.getDef(compPath, 'component');
    const host = document.createElement(hostTag(v.tag));
    v.el = host;
    const shadow = host.attachShadow({ mode: 'open' });
    const ctl = new Ctl(def, { host, root: shadow, parent: owner, page: owner.page });
    host.__wxComp = ctl;
    host.__wxOwner = owner;
    ctl.ownerScope = owner;
    // 样式：内置 + （共享时）app 与页面 + 组件自身
    const iso = def.options.styleIsolation || 'isolated';
    const sheets = [W.builtinSheet()];
    if (iso === 'apply-shared' || iso === 'shared' || def.externalClasses.length) {
      const a = W.sheet('app.wxss');
      if (a) sheets.push(a);
      const ps = W.sheet(owner.page.def.cssFile);
      if (ps) sheets.push(ps);
      if (def.externalClasses.length && !owner.isPage) {
        const os = W.sheet(owner.def.cssFile);
        if (os) sheets.push(os);
      }
    }
    const own = W.sheet(def.cssFile);
    if (own) sheets.push(own);
    shadow.adoptedStyleSheets = sheets;
    // virtualHost：宿主不参与布局（小程序里这个节点不存在）
    if (def.options.virtualHost) host.__extraStyle = 'display:contents';
    applyHostProps(host, {}, v.props, ctl, true);
    if (def.options.virtualHost && !host.getAttribute('style')) host.setAttribute('style', 'display:contents');
    bindEvents(host, v.events, owner);
    ctl.callHook('created');
    ctl.attached = true;
    ctl.callHook('attached');
    ctl.render();
    patchChildren(host, [], v.children, owner);
    W.afterRender(() => {
      if (!ctl.alive) return;
      ctl.callHook('ready');
    });
    return host;
  }

  // 自定义组件宿主节点：class/style/id/hidden/slot/data-* 作用在宿主，其余作为属性传入
  function applyHostProps(host, oldP, newP, ctl, initial) {
    applyProps(host, oldP, newP, ctl.parent, true);
    const def = ctl.def;
    const changes = {};
    const ext = {};
    for (const k of Object.keys(newP)) {
      if (
        k === 'class' ||
        k === 'style' ||
        k === 'id' ||
        k === 'hidden' ||
        k === 'slot' ||
        k.startsWith('data-') ||
        k.startsWith('mark:') ||
        k.startsWith('generic:')
      )
        continue;
      if (def.externalClasses.includes(k)) {
        ext[k] = newP[k] == null ? '' : String(newP[k]);
        continue;
      }
      const name = camel(k);
      if (!hasOwn(def.properties, name)) continue;
      // 对象 / 数组按内容比较：父级无关的 setData 不应该重新设置子组件属性
      const snap = isObj(newP[k]) ? JSON.stringify(newP[k]) : undefined;
      const snaps = ctl.propSnap || (ctl.propSnap = {});
      if (initial || (snap !== undefined ? snap !== snaps[name] : newP[k] !== oldP[k])) changes[name] = newP[k];
      snaps[name] = snap;
    }
    ctl.instance.id = newP.id == null ? '' : String(newP.id);
    ctl.instance.dataset = host.__wxData ? host.__wxData.dataset : {};
    const extChanged = JSON.stringify(ext) !== JSON.stringify(ctl.extClassMap);
    ctl.extClassMap = ext;
    if (Object.keys(changes).length) ctl.setProps(changes, initial);
    else if (extChanged && !initial) ctl.schedule();
  }

  function applyProps(el, oldP, newP, owner, isHost) {
    if (newP.id !== oldP.id) {
      if (newP.id != null && newP.id !== '') el.id = String(newP.id);
      else el.removeAttribute('id');
    }
    let cls = newP.class == null ? '' : String(newP.class);
    // 外部样式类：组件模板里的 custom-class 换成父级传入的类名
    if (!isHost && owner && owner.extClassMap && owner.def.externalClasses.length) {
      cls = cls
        .split(/\s+/)
        .map((c) => (hasOwn(owner.extClassMap, c) ? owner.extClassMap[c] : c))
        .join(' ');
    }
    if (el.__cls !== cls) {
      const hov = el.__hoverOn ? ' ' + el.__hoverOn : '';
      el.setAttribute('class', cls + hov);
      el.__cls = cls;
    }
    const st = newP.style == null ? '' : String(newP.style);
    if (el.__st !== st) {
      if (st) el.setAttribute('style', W.convertCss(st) + (el.__extraStyle ? ';' + el.__extraStyle : ''));
      else if (el.__extraStyle) el.setAttribute('style', el.__extraStyle);
      else el.removeAttribute('style');
      el.__st = st;
    }
    const hidden =
      newP.hidden !== undefined &&
      newP.hidden !== false &&
      newP.hidden !== 'false' &&
      newP.hidden !== null &&
      newP.hidden !== '';
    if (hidden) el.setAttribute('hidden', '');
    else el.removeAttribute('hidden');
    if (newP.slot !== oldP.slot) {
      if (newP.slot) el.setAttribute('slot', String(newP.slot));
      else el.removeAttribute('slot');
    }
    const dataset = {};
    const mark = {};
    for (const k of Object.keys(newP)) {
      if (k.startsWith('data-')) dataset[camel(k.slice(5).toLowerCase())] = newP[k];
      else if (k.startsWith('mark:')) mark[camel(k.slice(5))] = newP[k];
    }
    el.__wxData = { id: newP.id == null ? '' : String(newP.id), dataset, mark };
    el.__props = newP;
  }
  W.applyProps = applyProps;

  function bindEvents(el, events, owner) {
    el.__wxEvents = events || [];
    el.__wxEventOwner = owner;
    if (!el.__wxListening) el.__wxListening = new Set();
    for (const [name, , flag] of el.__wxEvents) {
      const capture = flag === 2 || flag === 3;
      const id = name + (capture ? '@c' : '');
      if (el.__wxListening.has(id)) continue;
      el.__wxListening.add(id);
      el.addEventListener('wx-' + name, (e) => handleEvent(el, name, e, capture), capture);
      if (name === 'longtap')
        el.addEventListener('wx-longpress', (e) => handleEvent(el, 'longtap', e, capture), capture);
    }
  }

  function infoOf(node) {
    let n = node;
    while (n && !n.__wxData) n = n.parentNode || n.host;
    if (!n) return { id: '', dataset: {}, offsetLeft: 0, offsetTop: 0 };
    return {
      id: n.__wxData.id,
      dataset: n.__wxData.dataset,
      offsetLeft: n.offsetLeft || 0,
      offsetTop: n.offsetTop || 0
    };
  }

  function handleEvent(el, name, domEv, capture) {
    for (const [evName, handler, flag] of el.__wxEvents) {
      if (evName !== name) continue;
      const isCap = flag === 2 || flag === 3;
      if (isCap !== capture) continue;
      const owner = el.__wxEventOwner;
      const d = domEv.detail || {};
      const ev = {
        type: name,
        timeStamp: Math.round(domEv.timeStamp),
        target: infoOf(domEv.target),
        currentTarget: infoOf(el),
        detail: d.detail !== undefined ? d.detail : {},
        touches: d.touches || [],
        changedTouches: d.changedTouches || d.touches || [],
        mark: collectMarks(domEv, el),
        mut: flag === 4
      };
      const fnName = handler == null ? '' : String(handler);
      // mut-bind 互斥：同一次事件只触发第一个 mut-bind（bind / catch 不受影响）
      if (flag === 4) {
        if (domEv.__wxMutDone) continue;
        domEv.__wxMutDone = true;
      }
      if (!fnName) {
        W.record('emptyHandler', { path: owner && owner.def.path, event: name });
      } else if (!owner || typeof owner.instance[fnName] !== 'function') {
        W.warn(`${owner ? owner.def.path : '?'} 没有方法 ${fnName}（${name}）`);
        W.record('missingHandler', { path: owner && owner.def.path, event: name, handler: fnName });
      } else {
        W.record('handler', { path: owner.def.path, event: name, handler: fnName });
        if (name === 'longpress' || name === 'longtap') W.longpressHandled = true;
        try {
          owner.instance[fnName](ev);
        } catch (e) {
          W.reportError(`${owner.def.path} ${fnName}`, e);
        }
      }
      if (flag === 1 || flag === 3) domEv.stopPropagation();
    }
  }

  // event.mark：合并目标节点到根的整条冒泡路径上的 mark（同一棵 shadow 树内），不在 currentTarget 处截断
  function collectMarks(domEv, el) {
    const out = {};
    const path = domEv.composedPath ? domEv.composedPath() : [];
    const root = el.getRootNode ? el.getRootNode() : null;
    for (const n of path) {
      if (root && n.getRootNode && n.getRootNode() !== root) continue;
      if (n.__wxData && n.__wxData.mark)
        for (const k of Object.keys(n.__wxData.mark)) if (!hasOwn(out, k)) out[k] = n.__wxData.mark[k];
    }
    return out;
  }

  function patchNode(o, n, owner) {
    n.el = o.el;
    if (n.k === 't') {
      if (o.text !== n.text) n.el.data = n.text;
      return;
    }
    if (n.tag === 'slot') {
      if (n.props.name !== o.props.name) n.el.name = n.props.name ? String(n.props.name) : '';
      return;
    }
    const el = n.el;
    if (el.__wxComp) {
      applyHostProps(el, o.props, n.props, el.__wxComp, false);
      bindEvents(el, n.events, owner);
      patchChildren(el, o.children, n.children, owner);
      return;
    }
    const b = W.builtins[n.tag];
    applyProps(el, o.props, n.props, owner);
    bindEvents(el, n.events, owner);
    if (!(b && b.void)) patchChildren(el, o.children, n.children, owner);
    if (b && b.update) b.update(el, n.props, o.props, owner, false);
  }

  function destroyNode(v) {
    if (v.k === 'e') {
      if (v.el && v.el.__wxComp) v.el.__wxComp.destroy();
      destroyChildren(v.children);
      const b = W.builtins[v.tag];
      if (b && b.destroy && v.el) b.destroy(v.el);
    }
  }
  function destroyChildren(list) {
    for (const c of list || []) destroyNode(c);
  }

  function patchChildren(parent, oldCh, newCh, owner) {
    const keyed = new Map();
    const unkeyed = [];
    for (const o of oldCh) {
      const k = vkey(o);
      if (k !== null && !keyed.has(k)) keyed.set(k, o);
      else unkeyed.push(o);
    }
    const used = new Set();
    let u = 0;
    for (const n of newCh) {
      let match = null;
      const k = vkey(n);
      if (k !== null) {
        const o = keyed.get(k);
        if (o && !used.has(o)) match = o;
      } else {
        while (u < unkeyed.length && used.has(unkeyed[u])) u += 1;
        if (u < unkeyed.length && sameType(unkeyed[u], n) && vkey(unkeyed[u]) === null) {
          match = unkeyed[u];
          u += 1;
        }
      }
      if (match) {
        used.add(match);
        patchNode(match, n, owner);
      } else {
        createNode(n, owner);
      }
    }
    for (const o of oldCh) {
      if (used.has(o)) continue;
      destroyNode(o);
      if (o.el && o.el.parentNode === parent) parent.removeChild(o.el);
    }
    let prev = null;
    for (const n of newCh) {
      const expected = prev ? prev.nextSibling : parent.firstChild;
      if (n.el !== expected) parent.insertBefore(n.el, expected);
      prev = n.el;
    }
  }
  W.patchChildren = patchChildren;

  /* ---------------- 渲染后回调 ---------------- */
  let afterQueue = [];
  let afterScheduled = false;
  W.afterRender = function (fn) {
    afterQueue.push(fn);
    if (afterScheduled) return;
    afterScheduled = true;
    setTimeout(() => {
      afterScheduled = false;
      const list = afterQueue;
      afterQueue = [];
      for (const f of list) {
        try {
          f();
        } catch (e) {
          W.reportError('ready', e);
        }
      }
    }, 0);
  };

  W.globalsBase = { Behavior, Component, Page };
  W.H = H;
  W.parsePath = parsePath;
})();
