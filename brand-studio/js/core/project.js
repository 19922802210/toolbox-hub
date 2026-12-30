/* 品牌设计生成器 · 项目文件：结构、校验、版本迁移、备份格式（纯逻辑）
 *
 * 项目文件（.brand.json）当前版本 1：
 *   { format: 'brand-studio-project', version: 1, id, name, createdAt, updatedAt, doc, palette, meta }
 * 版本 0：没有 format / version 字段的「最小手写格式」，方便用其他工具或手工生成：
 *   { name?, width, height, background?, elements: [...], colors?: ['#hex', ...] }
 * 备份文件（多个项目）：{ format: 'brand-studio-backup', version: 1, exportedAt, projects: [...] }
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./util.js'), require('./color.js'), require('./doc.js'), require('./palette.js'));
  } else {
    const BS = (root.BrandStudio = root.BrandStudio || {});
    BS.Project = factory(BS.Util, BS.Color, BS.Doc, BS.Palette);
  }
})(typeof self !== 'undefined' ? self : this, function (Util, Color, Doc, Palette) {
  'use strict';

  const FORMAT = 'brand-studio-project';
  const BACKUP_FORMAT = 'brand-studio-backup';
  const VERSION = 1;
  const MAX_FILE_CHARS = 8 * 1024 * 1024;
  const MAX_PROJECTS = 500;
  const MAX_NAME = 60;

  function fail(code, params) {
    const e = new Error(code);
    e.code = code;
    e.params = params || {};
    return e;
  }

  function isoNow(now) {
    return new Date(now === undefined ? Date.now() : now).toISOString();
  }

  /**
   * 新建项目
   * @param {{id?:string, name?:string, doc?:object, palette?:object, meta?:object, now?:number, lang?:string}} [o]
   */
  function createProject(o) {
    const opts = o || {};
    const t = isoNow(opts.now);
    return {
      format: FORMAT,
      version: VERSION,
      id: opts.id || Util.uid('p'),
      name: String(opts.name || (opts.lang === 'en' ? 'Untitled' : '未命名项目')).slice(0, MAX_NAME),
      createdAt: t,
      updatedAt: t,
      doc: opts.doc || Doc.createDoc(),
      palette: opts.palette || Palette.createPalette({ base: '#2F6BFF', lang: opts.lang }),
      meta: Object.assign({ preset: 'square', cropPreview: false }, opts.meta || {})
    };
  }

  function validDate(v, fallback) {
    if (typeof v !== 'string') return fallback;
    const t = Date.parse(v);
    return isNaN(t) ? fallback : new Date(t).toISOString();
  }

  /**
   * 规范化色卡：保证有主色、id 唯一、颜色合法、最多 8 个。
   * @returns {object}
   */
  function normalizePalette(raw, warnings, lang) {
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.colors)) {
      warnings.push({ code: 'paletteReset' });
      return Palette.createPalette({ base: '#2F6BFF', lang });
    }
    const names = Palette.defaultNames(lang);
    const seen = new Set();
    const colors = [];
    for (const c of raw.colors.slice(0, Palette.MAX_COLORS)) {
      if (!c || typeof c !== 'object') continue;
      const hex = Color.normalizeHex(c.hex);
      if (!hex) {
        warnings.push({ code: 'invalidColor', path: 'palette.' + String(c.id).slice(0, 20), value: '-' });
        continue;
      }
      const role = Palette.CORE_ROLES.includes(c.role) ? c.role : 'custom';
      let id = typeof c.id === 'string' && /^[a-z0-9-]{1,32}$/.test(c.id) ? c.id : '';
      if (role !== 'custom') id = role;
      if (!id || seen.has(id)) {
        let n = 1;
        while (seen.has('custom-' + n)) n++;
        id = 'custom-' + n;
      }
      if (role !== 'custom' && colors.some((x) => x.role === role)) continue;
      seen.add(id);
      colors.push({
        id,
        role,
        name:
          typeof c.name === 'string' && c.name.trim()
            ? Util.stripInvalidXmlChars(c.name).slice(0, 30)
            : names[role] || id,
        hex,
        locked: c.locked === true
      });
    }
    const base = Color.normalizeHex(raw.base) || (colors[0] && colors[0].hex) || '#2F6BFF';
    if (!colors.some((c) => c.role === 'primary')) {
      colors.unshift({ id: 'primary', role: 'primary', name: names.primary, hex: base, locked: false });
      warnings.push({ code: 'paletteFixed' });
    }
    const primary = colors.find((c) => c.role === 'primary');
    return {
      base: primary.hex,
      scheme: Palette.SCHEMES.includes(raw.scheme) ? raw.scheme : 'analogous',
      seed: Number.isInteger(raw.seed) && raw.seed >= 0 ? raw.seed : 0,
      colors
    };
  }

  /** 版本 0（最小手写格式）→ 版本 1 */
  function migrateV0(raw, lang) {
    const colors = Array.isArray(raw.colors) ? raw.colors.map((c) => Color.normalizeHex(c)).filter(Boolean) : [];
    const palette = Palette.createPalette({ base: colors[0] || '#2F6BFF', lang });
    ['secondary', 'accent', 'neutral'].forEach((role, i) => {
      const hex = colors[i + 1];
      if (hex) {
        const c = palette.colors.find((x) => x.role === role);
        c.hex = hex;
        c.locked = true;
      }
    });
    let p = palette;
    colors.slice(4, Palette.MAX_COLORS).forEach((hex, i) => {
      p = Palette.addCustomColor(p, hex, (lang === 'en' ? 'Custom ' : '自定义 ') + (i + 1));
    });
    return {
      format: FORMAT,
      version: 1,
      id: typeof raw.id === 'string' ? raw.id : undefined,
      name: typeof raw.name === 'string' ? raw.name : undefined,
      doc: { width: raw.width, height: raw.height, background: raw.background, elements: raw.elements },
      palette: p,
      meta: {}
    };
  }

  /** 识别版本并升级到当前版本。返回 {raw, from}；版本比当前新时抛错。 */
  function migrate(raw, lang) {
    if (raw && raw.format === FORMAT) {
      const v = raw.version;
      if (!Number.isInteger(v) || v < 1) throw fail('badVersion', { version: String(v) });
      if (v > VERSION) throw fail('newerVersion', { version: v, current: VERSION });
      return { raw, from: v };
    }
    if (raw && raw.format === undefined && raw.version === undefined && Array.isArray(raw.elements)) {
      return { raw: migrateV0(raw, lang), from: 0 };
    }
    throw fail('notProject');
  }

  /**
   * 校验并规范化一个项目对象（任意版本）。
   * @param {any} input
   * @param {{lang?:string, now?:number}} [opts]
   * @returns {{project:object, warnings:object[], from:number}}
   * @throws {Error} 带 code：notProject / badVersion / newerVersion / docNotObject / noElements / tooDeep / tooMany
   */
  function normalizeProject(input, opts) {
    const o = opts || {};
    const lang = o.lang === 'en' ? 'en' : 'zh';
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw fail('notProject');
    const { raw, from } = migrate(input, lang);
    const warnings = [];
    const { doc, warnings: dw } = Doc.normalizeDoc(raw.doc, { lang });
    warnings.push(...dw);
    const palette = normalizePalette(raw.palette, warnings, lang);
    const now = isoNow(o.now);
    const meta = raw.meta && typeof raw.meta === 'object' ? raw.meta : {};
    const presetIds = Doc.PRESETS.map((p) => p.id).concat('custom');
    const project = {
      format: FORMAT,
      version: VERSION,
      id: typeof raw.id === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(raw.id) ? raw.id : Util.uid('p'),
      name:
        typeof raw.name === 'string' && raw.name.trim()
          ? Util.stripInvalidXmlChars(raw.name.trim()).slice(0, MAX_NAME)
          : Doc.brandName(doc) || (lang === 'en' ? 'Imported project' : '导入的项目'),
      createdAt: validDate(raw.createdAt, now),
      updatedAt: validDate(raw.updatedAt, now),
      doc,
      palette,
      meta: {
        preset: presetIds.includes(meta.preset) ? meta.preset : 'custom',
        cropPreview: meta.cropPreview === true
      }
    };
    return { project, warnings, from };
  }

  /**
   * 解析导入的文本：单个项目或备份文件。校验失败时不抛错，返回 ok=false 和错误码，调用方据此提示且不动现有数据。
   * @param {string} text
   * @param {{lang?:string, now?:number}} [opts]
   * @returns {{ok:true, kind:'project'|'backup', projects:object[], warnings:object[], migratedFrom:number[]} | {ok:false, error:{code:string, params:object}}}
   */
  function parseImport(text, opts) {
    try {
      if (typeof text !== 'string') throw fail('notText');
      if (text.length > MAX_FILE_CHARS) throw fail('tooLarge', { max: Util.formatBytes(MAX_FILE_CHARS) });
      let data;
      try {
        data = JSON.parse(text.replace(/^\uFEFF/, ''));
      } catch (e) {
        throw fail('badJson');
      }
      if (data && data.format === BACKUP_FORMAT) {
        if (!Number.isInteger(data.version) || data.version < 1)
          throw fail('badVersion', { version: String(data.version) });
        if (data.version > 1) throw fail('newerVersion', { version: data.version, current: 1 });
        if (!Array.isArray(data.projects)) throw fail('notProject');
        if (data.projects.length > MAX_PROJECTS) throw fail('tooManyProjects', { max: MAX_PROJECTS });
        const projects = [];
        const warnings = [];
        const migratedFrom = [];
        data.projects.forEach((p, i) => {
          try {
            const r = normalizeProject(p, opts);
            projects.push(r.project);
            r.warnings.forEach((w) => warnings.push(Object.assign({ project: r.project.name }, w)));
            migratedFrom.push(r.from);
          } catch (e) {
            warnings.push({ code: 'skippedProject', index: i + 1, reason: e.code || 'notProject' });
          }
        });
        if (!projects.length) throw fail('emptyBackup');
        return { ok: true, kind: 'backup', projects, warnings, migratedFrom };
      }
      const r = normalizeProject(data, opts);
      return { ok: true, kind: 'project', projects: [r.project], warnings: r.warnings, migratedFrom: [r.from] };
    } catch (e) {
      return {
        ok: false,
        error: { code: e.code || 'unknown', params: e.params || {}, message: e.code ? '' : String(e.message) }
      };
    }
  }

  /** 导出单个项目的 JSON 文本 */
  function serialize(project) {
    return JSON.stringify(project, null, 2) + '\n';
  }

  function serializeBackup(projects, now) {
    return JSON.stringify({ format: BACKUP_FORMAT, version: 1, exportedAt: isoNow(now), projects }, null, 2) + '\n';
  }

  /** 复制为新项目（新 id、新时间、名称加后缀） */
  function duplicate(project, suffix, now) {
    const p = Util.deepClone(project);
    p.id = Util.uid('p');
    p.name = (project.name + (suffix || ' 副本')).slice(0, MAX_NAME);
    p.createdAt = p.updatedAt = isoNow(now);
    return p;
  }

  return {
    FORMAT,
    BACKUP_FORMAT,
    VERSION,
    MAX_FILE_CHARS,
    MAX_NAME,
    createProject,
    normalizePalette,
    migrate,
    normalizeProject,
    parseImport,
    serialize,
    serializeBackup,
    duplicate
  };
});
