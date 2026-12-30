/**
 * JSON 备份：格式定义、校验、版本迁移、合并规则、Base64 编解码。
 *
 * 备份文件结构：
 * {
 *   format: 'patrol-pwa-backup', schemaVersion: 1, appVersion, exportedAt, scope: 'all'|'base',
 *   includesPhotos: boolean, demo: boolean,
 *   data: { areas, items, templates, points, routes, people, runs, checkins, tickets, settings },
 *   photos: [{ id, mime, width, height, size, createdAt, ownerType, ownerId, data: base64 }]
 * }
 * 导入前先校验；校验不通过不动现有数据。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports)
    module.exports = factory(require('./util.js'), require('./store.js'), require('./workorder.js'));
  else root.PatrolBackup = factory(root.PatrolUtil, root.PatrolStore, root.PatrolTickets);
})(typeof self !== 'undefined' ? self : this, function (U, Store, T) {
  'use strict';

  const FORMAT = 'patrol-pwa-backup';
  const COLLECTIONS = ['areas', 'items', 'templates', 'points', 'routes', 'people', 'runs', 'checkins', 'tickets'];
  const MAX_ERRORS = 20;

  /**
   * 版本迁移表：MIGRATIONS[n] 把 schemaVersion n 的备份升级到 n + 1。
   * 目前只有版本 1；以后改数据结构时在这里加函数，并补单测。
   */
  const MIGRATIONS = {};

  // ---------- Base64（不依赖 Buffer / btoa，浏览器和 Node 通用） ----------

  const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const B64_LOOKUP = (() => {
    const t = new Int16Array(128).fill(-1);
    for (let i = 0; i < B64.length; i++) t[B64.charCodeAt(i)] = i;
    return t;
  })();

  /** @param {Uint8Array} bytes @returns {string} */
  function bytesToBase64(bytes) {
    const parts = [];
    let chunk = '';
    let i = 0;
    for (; i + 2 < bytes.length; i += 3) {
      const n = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
      chunk += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + B64[(n >> 6) & 63] + B64[n & 63];
      if (chunk.length >= 8192) {
        parts.push(chunk);
        chunk = '';
      }
    }
    const rest = bytes.length - i;
    if (rest === 1) {
      const n = bytes[i] << 16;
      chunk += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + '==';
    } else if (rest === 2) {
      const n = (bytes[i] << 16) | (bytes[i + 1] << 8);
      chunk += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + B64[(n >> 6) & 63] + '=';
    }
    parts.push(chunk);
    return parts.join('');
  }

  /**
   * @param {string} str
   * @returns {Uint8Array}
   * @throws {Error} code = 'backup_bad_base64'
   */
  function base64ToBytes(str) {
    const s = String(str || '').replace(/\s+/g, '');
    if (s.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(s)) throw U.makeError('backup_bad_base64');
    const pad = s.endsWith('==') ? 2 : s.endsWith('=') ? 1 : 0;
    const out = new Uint8Array((s.length / 4) * 3 - pad);
    let o = 0;
    for (let i = 0; i < s.length; i += 4) {
      const a = B64_LOOKUP[s.charCodeAt(i)];
      const b = B64_LOOKUP[s.charCodeAt(i + 1)];
      const c = s[i + 2] === '=' ? 0 : B64_LOOKUP[s.charCodeAt(i + 2)];
      const d = s[i + 3] === '=' ? 0 : B64_LOOKUP[s.charCodeAt(i + 3)];
      const n = (a << 18) | (b << 12) | (c << 6) | d;
      if (o < out.length) out[o++] = (n >> 16) & 255;
      if (o < out.length) out[o++] = (n >> 8) & 255;
      if (o < out.length) out[o++] = n & 255;
    }
    return out;
  }

  // ---------- 校验 ----------

  const isStr = (v) => typeof v === 'string' && v.length > 0;
  const isNum = (v) => typeof v === 'number' && isFinite(v);
  const isStrOrNull = (v) => v == null || typeof v === 'string';
  const isNumOrNull = (v) => v == null || isNum(v);
  const isStrArray = (v) => Array.isArray(v) && v.every((x) => typeof x === 'string');

  /** 每类记录的必填字段与类型检查：[字段, 检查函数, 说明 key] */
  const FIELD_RULES = {
    areas: [
      ['id', isStr],
      ['name', isStr]
    ],
    items: [
      ['id', isStr],
      ['name', isStr]
    ],
    templates: [
      ['id', isStr],
      ['name', isStr],
      ['itemIds', isStrArray]
    ],
    points: [
      ['id', isStr],
      ['name', isStr],
      ['code', (v) => isStr(v) && U.isValidCode(v)],
      ['areaId', isStrOrNull],
      ['templateId', isStrOrNull],
      ['itemIds', isStrArray]
    ],
    routes: [
      ['id', isStr],
      ['name', isStr],
      ['pointIds', isStrArray],
      ['plans', (v) => Array.isArray(v) && v.every((p) => p && isNum(p.effectiveAt) && isStrArray(p.times))]
    ],
    people: [
      ['id', isStr],
      ['name', isStr]
    ],
    runs: [
      ['id', isStr],
      ['routeId', isStr],
      ['startedAt', isNum],
      ['finishedAt', isNumOrNull],
      ['status', (v) => ['active', 'finished', 'cancelled'].includes(v)],
      ['pointIds', isStrArray]
    ],
    checkins: [
      ['id', isStr],
      ['runId', isStr],
      ['pointId', isStr],
      ['checkedAt', isNum],
      [
        'results',
        (v) =>
          Array.isArray(v) &&
          v.every(
            (r) =>
              r &&
              typeof r.itemName === 'string' &&
              (r.status == null || ['ok', 'abnormal', 'na'].includes(r.status)) &&
              (r.photoIds == null || isStrArray(r.photoIds))
          )
      ]
    ],
    tickets: [
      ['id', isStr],
      ['no', isStr],
      ['title', isStr],
      ['status', (v) => T.STATUSES.includes(v)],
      ['priority', (v) => T.PRIORITIES.includes(v)],
      ['createdAt', isNum],
      ['dueAt', isNumOrNull],
      ['events', (v) => Array.isArray(v) && v.every((e) => e && isNum(e.at) && typeof e.action === 'string')],
      ['photoIds', (v) => v == null || isStrArray(v)]
    ]
  };

  const PHOTO_RULES = [
    ['id', isStr],
    ['mime', (v) => typeof v === 'string' && /^image\/[a-z0-9.+-]+$/i.test(v)],
    ['ownerId', isStrOrNull],
    ['data', (v) => typeof v === 'string' && /^[A-Za-z0-9+/\s]*={0,2}$/.test(v)]
  ];

  /**
   * 解析备份文本（JSON）。
   * @throws {Error} code = 'backup_not_json'
   */
  function parse(text) {
    try {
      return JSON.parse(String(text).replace(/^\ufeff/, ''));
    } catch (e) {
      throw U.makeError('backup_not_json');
    }
  }

  /**
   * 迁移到当前版本（不修改入参）。
   * @param {object} backup
   * @param {object} [migrations] 默认 MIGRATIONS（单测会传入假的迁移表）
   * @param {number} [target] 默认当前 SCHEMA_VERSION
   * @throws {Error} code = 'backup_no_migration'
   */
  function migrate(backup, migrations, target) {
    const table = migrations || MIGRATIONS;
    const to = target || Store.SCHEMA_VERSION;
    let cur = JSON.parse(JSON.stringify(backup));
    let v = cur.schemaVersion;
    while (v < to) {
      const fn = table[v];
      if (typeof fn !== 'function') throw U.makeError('backup_no_migration', { from: v });
      cur = fn(cur);
      v++;
      cur.schemaVersion = v;
    }
    return cur;
  }

  /**
   * 校验并迁移备份对象。
   * @param {object} obj 已解析的 JSON
   * @param {{migrations?:object, target?:number}} [opts]
   * @returns {{ok:boolean, backup:object|null, errors:{code:string, params?:object}[],
   *   warnings:{code:string, params?:object}[], counts:object, fromVersion:number|null}}
   */
  function validate(obj, opts) {
    const o = opts || {};
    const target = o.target || Store.SCHEMA_VERSION;
    const errors = [];
    const warnings = [];
    const fail = (code, params) => ({ ok: false, backup: null, errors: [{ code, params }], warnings, counts: {} });
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return fail('backup_not_object');
    if (obj.format !== FORMAT) return fail('backup_bad_format');
    const fromVersion = obj.schemaVersion;
    if (!Number.isInteger(fromVersion) || fromVersion < 1) return fail('backup_bad_version');
    if (fromVersion > target) return fail('backup_too_new', { version: fromVersion, current: target });
    if (!obj.data || typeof obj.data !== 'object') return fail('backup_no_data');

    let backup;
    try {
      backup = migrate(obj, o.migrations, target);
    } catch (e) {
      return fail(e.code || 'backup_migration_failed', e.params);
    }

    const push = (code, params) => {
      if (errors.length < MAX_ERRORS) errors.push({ code, params });
    };
    const counts = {};
    const data = backup.data;
    const ids = {};
    for (const name of COLLECTIONS) {
      const list = data[name] == null ? [] : data[name];
      if (!Array.isArray(list)) {
        push('backup_not_array', { name });
        continue;
      }
      data[name] = list;
      counts[name] = list.length;
      ids[name] = new Set();
      list.forEach((rec, i) => {
        if (!rec || typeof rec !== 'object') {
          push('backup_bad_record', { name, index: i });
          return;
        }
        for (const [field, check] of FIELD_RULES[name]) {
          if (!check(rec[field])) push('backup_bad_field', { name, index: i, field });
        }
        if (typeof rec.id === 'string') {
          if (ids[name].has(rec.id)) push('backup_dup_id', { name, id: rec.id });
          ids[name].add(rec.id);
        }
      });
    }
    if (data.settings != null && (typeof data.settings !== 'object' || Array.isArray(data.settings))) {
      push('backup_bad_settings');
    }

    // 唯一约束：点位编码、工单号
    const codes = new Set();
    for (const p of data.points || []) {
      const c = U.normalizeCode(p && p.code);
      if (c && codes.has(c)) push('backup_dup_code', { code: c });
      codes.add(c);
    }
    const nos = new Set();
    for (const t of data.tickets || []) {
      if (t && nos.has(t.no)) push('backup_dup_no', { no: t.no });
      if (t) nos.add(t.no);
    }

    const photos = backup.photos == null ? [] : backup.photos;
    if (!Array.isArray(photos)) push('backup_not_array', { name: 'photos' });
    else {
      backup.photos = photos;
      counts.photos = photos.length;
      const pids = new Set();
      photos.forEach((ph, i) => {
        for (const [field, check] of PHOTO_RULES) {
          if (!ph || !check(ph[field])) push('backup_bad_field', { name: 'photos', index: i, field });
        }
        if (ph && pids.has(ph.id)) push('backup_dup_id', { name: 'photos', id: ph.id });
        if (ph) pids.add(ph.id);
      });
    }

    // 引用关系只给警告：合并导入时，引用的对象可能已经在本机
    if (!errors.length) {
      const dangling = (name, list, field, target2) => {
        let n = 0;
        for (const r of list) {
          const v = r[field];
          if (v && !ids[target2].has(v)) n++;
        }
        if (n) warnings.push({ code: 'backup_dangling', params: { name, field, count: n } });
      };
      dangling('points', data.points, 'areaId', 'areas');
      dangling('checkins', data.checkins, 'runId', 'runs');
      dangling('runs', data.runs, 'routeId', 'routes');
      if (
        backup.includesPhotos === false &&
        data.checkins.some((c) => c.results.some((r) => (r.photoIds || []).length))
      )
        warnings.push({ code: 'backup_no_photos' });
    }

    return { ok: errors.length === 0, backup: errors.length ? null : backup, errors, warnings, counts, fromVersion };
  }

  /**
   * 合并一类记录：本机没有的新增；ID 相同时 updatedAt 更新的覆盖本机，一样新或更旧则保留本机。
   * @returns {{put:object[], added:number, updated:number, skipped:number}}
   */
  function mergeCollection(existing, incoming) {
    const local = new Map((existing || []).map((r) => [r.id, r]));
    const put = [];
    let added = 0;
    let updated = 0;
    let skipped = 0;
    for (const rec of incoming || []) {
      const ex = local.get(rec.id);
      if (!ex) {
        put.push(rec);
        added++;
      } else if ((Number(rec.updatedAt) || 0) > (Number(ex.updatedAt) || 0)) {
        put.push(rec);
        updated++;
      } else skipped++;
    }
    return { put, added, updated, skipped };
  }

  /**
   * 合并时的唯一约束检查与工单重新编号。
   * - 点位编码与本机其他点位重复：报错（不同的点位不能共用编码）；
   * - 工单号与本机其他工单重复：给导入的工单重新编号（多台手机各自建单时很常见）。
   * @returns {{errors:object[], tickets:object[], renumbered:number}}
   */
  function resolveMergeConflicts(localPoints, localTickets, incomingPoints, incomingTickets) {
    const errors = [];
    const codeOwner = new Map(localPoints.map((p) => [U.normalizeCode(p.code), p.id]));
    for (const p of incomingPoints) {
      const owner = codeOwner.get(U.normalizeCode(p.code));
      if (owner && owner !== p.id) errors.push({ code: 'backup_code_conflict', params: { code: p.code } });
    }
    const usedNos = new Map(localTickets.map((t) => [t.no, t.id]));
    const allNos = localTickets.map((t) => t.no).concat(incomingTickets.map((t) => t.no));
    let renumbered = 0;
    const tickets = incomingTickets.map((t) => {
      const owner = usedNos.get(t.no);
      if (!owner || owner === t.id) {
        usedNos.set(t.no, t.id);
        return t;
      }
      const no = T.nextNo(allNos, U.dateKey(t.createdAt));
      allNos.push(no);
      usedNos.set(no, t.id);
      renumbered++;
      return Object.assign({}, t, { no, renumberedFrom: t.no });
    });
    return { errors, tickets, renumbered };
  }

  return {
    FORMAT,
    COLLECTIONS,
    MIGRATIONS,
    bytesToBase64,
    base64ToBytes,
    parse,
    migrate,
    validate,
    mergeCollection,
    resolveMergeConflicts
  };
});
