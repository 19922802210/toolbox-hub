/**
 * 存档格式（纯逻辑）：序列化、校验、版本迁移。
 *
 * 存档文件 = 信封 + 游戏状态：
 *   { app: 'mall-tycoon', kind: 'save', version: 1, savedAt, balanceVersion, summary, checksum, state }
 * - version：存档格式版本。比本程序新的拒绝（并说明原因）；旧的按 MIGRATIONS 逐级迁移。
 * - checksum：state 的 JSON 文本的 cyrb128 哈希（前 64 位，16 位十六进制），防止文件被改坏或截断。
 * - state 按 schema 逐字段校验：缺字段、类型不对、取值越界、前后矛盾都拒绝，并给出出错的字段路径。
 *   校验通过的状态一定能被引擎正常读取，改坏的文件不会把游戏搞崩。
 *
 * 校验顺序：JSON → 信封 → 版本 → 迁移 → 字段 → 一致性 → 校验和。字段问题先报，原因更具体。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./rng.js'));
  else root.MallSave = factory(root.MallRng);
})(typeof self !== 'undefined' ? self : this, function (Rng) {
  'use strict';

  const APP = 'mall-tycoon';
  const KIND = 'save';
  const VERSION = 1;
  const MIN_VERSION = 0;
  const MAX_BYTES = 5 * 1024 * 1024;

  const MOD_TYPES = ['traffic', 'sales', 'rent', 'parking', 'energy', 'hazard', 'inspect', 'eventChance'];
  const WORK_KINDS = ['refurb', 'kitchen'];
  const END_REASONS = ['completed', 'bankrupt', 'accident'];
  const LOG_TYPES = ['system', 'leasing', 'ops', 'finance', 'safety', 'event'];
  const NUM_LIMIT = 1e12;

  /** 校验失败：code 是语言包里 save.err.<code> 的后缀，path 是出错的字段路径 */
  class SaveError extends Error {
    constructor(code, path, extra) {
      super(code + (path ? ' @ ' + path : ''));
      this.code = code;
      this.path = path || '';
      this.extra = extra || {};
    }
  }

  function checksumOf(state) {
    const h = Rng.cyrb128(JSON.stringify(state));
    return h[0].toString(16).padStart(8, '0') + h[1].toString(16).padStart(8, '0');
  }

  // ———————————————————— schema ————————————————————

  const T = {
    num: (o) => Object.assign({ t: 'num' }, o),
    int: (o) => Object.assign({ t: 'int' }, o),
    str: (o) => Object.assign({ t: 'str' }, o),
    bool: () => ({ t: 'bool' }),
    enum: (values, o) => Object.assign({ t: 'enum', values }, o),
    obj: (fields, o) => Object.assign({ t: 'obj', fields }, o),
    arr: (item, o) => Object.assign({ t: 'arr', item }, o),
    map: (value, o) => Object.assign({ t: 'map', value }, o),
    any: (o) => Object.assign({ t: 'any' }, o)
  };

  const typeName = (x) => (x === null ? 'null' : Array.isArray(x) ? 'array' : typeof x);

  /** 按 schema 校验 value；出错抛 SaveError */
  function check(value, sc, path) {
    if (value === undefined) {
      if (sc.optional) return;
      throw new SaveError('missing', path);
    }
    if (value === null) {
      if (sc.nullable) return;
      throw new SaveError('type', path, { expected: sc.t, got: 'null' });
    }
    const bad = (expected) => {
      throw new SaveError('type', path, { expected, got: typeName(value) });
    };
    const range = () => {
      throw new SaveError('range', path);
    };
    switch (sc.t) {
      case 'num':
      case 'int':
        if (typeof value !== 'number' || !Number.isFinite(value)) bad(sc.t === 'int' ? 'integer' : 'number');
        if (sc.t === 'int' && !Number.isInteger(value)) bad('integer');
        if (Math.abs(value) > NUM_LIMIT) range();
        if (sc.min !== undefined && value < sc.min) range();
        if (sc.max !== undefined && value > sc.max) range();
        return;
      case 'str':
        if (typeof value !== 'string') bad('string');
        if (value.length > (sc.max || 200)) range();
        if (sc.re && !sc.re.test(value)) range();
        return;
      case 'bool':
        if (typeof value !== 'boolean') bad('boolean');
        return;
      case 'enum':
        if (!sc.values.includes(value)) {
          if (typeof value !== typeof sc.values[0]) bad(typeof sc.values[0]);
          range();
        }
        return;
      case 'obj': {
        if (typeName(value) !== 'object') bad('object');
        for (const k of Object.keys(sc.fields)) check(value[k], sc.fields[k], path ? path + '.' + k : k);
        return;
      }
      case 'arr': {
        if (!Array.isArray(value)) bad('array');
        if (value.length > (sc.max || 1000)) range();
        if (sc.len !== undefined && value.length !== sc.len) throw new SaveError('inconsistent', path);
        value.forEach((x, i) => check(x, sc.item, path + '[' + i + ']'));
        return;
      }
      case 'map': {
        if (typeName(value) !== 'object') bad('object');
        const keys = Object.keys(value);
        if (keys.length > (sc.max || 200)) range();
        if (sc.keys) {
          for (const k of sc.keys) check(value[k], sc.value, path + '.' + k);
          for (const k of keys) if (!sc.keys.includes(k)) throw new SaveError('range', path + '.' + k);
        } else {
          for (const k of keys) {
            if (sc.keyEnum && !sc.keyEnum.includes(k)) throw new SaveError('range', path + '.' + k);
            check(value[k], sc.value, path + '.' + k);
          }
        }
        return;
      }
      case 'any':
        // 只允许 JSON 能表示的简单结构，深度和大小有限
        if (JSON.stringify(value).length > (sc.max || 4000)) range();
        return;
      default:
        throw new Error('unknown schema type ' + sc.t);
    }
  }

  /** 按数值配置生成状态的 schema（枚举值都来自 balance，改配置不用改这里） */
  function schemaFor(B, NAME_NOUNS) {
    const FORMATS = Object.keys(B.formats);
    const DEPTS = Object.keys(B.staff.depts);
    const EQUIP = Object.keys(B.equipment.items);
    const CHANNELS = Object.keys(B.marketing.channels);
    const EVENTS = Object.keys(B.events);
    const UNIT_IDS = B.mall.units.map((u) => u.id);
    const months = B.game.months;
    const pct100 = T.num({ min: 0, max: 100 });
    const name = T.obj({
      f: T.enum(FORMATS),
      p: T.int({ min: -1, max: 5 }),
      n: T.int({ min: 0, max: Math.max(...Object.values(NAME_NOUNS)) - 1 }),
      k: T.int({ min: 1, max: 999, optional: true })
    });
    const lease = T.obj(
      {
        tenant: T.obj({
          uid: T.str({ max: 20 }),
          format: T.enum(FORMATS),
          quality: T.num({ min: 0, max: 1 }),
          resilience: T.num({ min: 0, max: 100 }),
          name
        }),
        rent: T.num({ min: 0, max: 5000 }),
        pct: T.num({ min: 0, max: B.leasing.maxPct + 1e-9 }),
        start: T.int({ min: -120, max: months + 120 }),
        end: T.int({ min: -120, max: months + 120 }),
        free: T.int({ min: 0, max: 12 }),
        opensAt: T.int({ min: -120, max: months + 120 }),
        deposit: T.num({ min: 0 }),
        leasePref: T.int({ min: 1, max: 60 }),
        renewal: T.num({ min: -1, max: 1, nullable: true }),
        sat: pct100,
        lowMonths: T.int({ min: 0, max: 1000 }),
        last: T.obj({
          sales: T.num({ min: 0 }),
          rent: T.num({ min: 0 }),
          pctRent: T.num({ min: 0 }),
          mgmt: T.num({ min: 0 }),
          burden: T.num({ min: 0 }),
          stress: T.num({ min: 0 })
        })
      },
      { nullable: true }
    );
    const unit = T.obj({
      id: T.enum(UNIT_IDS),
      kitchen: T.bool(),
      refurb: T.int({ min: 0, max: B.leasing.refurbMax }),
      works: T.obj({ kind: T.enum(WORK_KINDS), until: T.int({ min: 1, max: months }) }, { nullable: true }),
      lease
    });
    const prospect = T.obj({
      uid: T.str({ max: 20 }),
      format: T.enum(FORMATS),
      quality: T.num({ min: 0, max: 1 }),
      resilience: T.num({ min: 0, max: 100 }),
      wtpNoise: T.num({ min: 0.5, max: 2 }),
      leasePref: T.int({ min: 1, max: 60 }),
      fitout: T.int({ min: 0, max: 12 }),
      patience: T.int({ min: 0, max: 20 }),
      expires: T.int({ min: 0, max: months + 24 }),
      name
    });
    const ctx = T.obj({
      unitId: T.enum(UNIT_IDS, { optional: true }),
      tenantUid: T.str({ max: 20, optional: true }),
      tenant: Object.assign({}, name, { optional: true }),
      format: T.enum(FORMATS, { optional: true }),
      equip: T.enum(EQUIP, { optional: true }),
      dept: T.enum(DEPTS, { optional: true })
    });
    const numMap = (keys) => T.map(T.num(), keys ? { keys } : {});
    const report = T.obj({
      month: T.int({ min: 1, max: months }),
      year: T.int({ min: 1, max: 10 }),
      cal: T.int({ min: 1, max: 12 }),
      traffic: T.num({ min: 0 }),
      index: T.num({ min: 0, max: 10 }),
      factors: numMap(),
      occupancy: T.num({ min: 0, max: 1 }),
      occupancyUnits: T.num({ min: 0, max: 1 }),
      leased: T.int({ min: 0, max: UNIT_IDS.length }),
      satisfaction: pct100,
      security: pct100,
      clean: pct100,
      service: pct100,
      rep: pct100,
      income: numMap(),
      expense: numMap(),
      totalIncome: T.num(),
      totalExpense: T.num(),
      net: T.num(),
      loanFlow: T.num(),
      depositFlow: T.num(),
      cashStart: T.num(),
      cashEnd: T.num(),
      loan: T.num({ min: 0 }),
      deposits: T.num({ min: 0 }),
      needs: numMap(DEPTS),
      coverage: numMap(DEPTS),
      equipment: numMap(EQUIP),
      marketing: T.num(),
      hazard: T.num({ min: 0, max: 1 }),
      signed: T.int({ min: 0, max: 1000 }),
      renewals: T.arr(T.enum(UNIT_IDS), { max: UNIT_IDS.length }),
      exits: T.arr(T.enum(UNIT_IDS), { max: UNIT_IDS.length }),
      events: T.arr(T.enum(EVENTS), { max: 20 }),
      inspection: T.obj(
        { passed: T.bool(), chance: T.num({ min: 0, max: 1 }), deadline: T.int({ optional: true }) },
        { nullable: true }
      ),
      accident: T.obj({ negligent: T.bool() }, { nullable: true }),
      emergency: T.num({ min: 0 }),
      score: T.num({ min: 0, max: 100 })
    });
    const statsKeys = [
      'incidents',
      'accidents',
      'inspections',
      'inspectionsFailed',
      'leasesSigned',
      'renewals',
      'exits',
      'defaults',
      'negotiations',
      'eventsHandled',
      'peakTraffic'
    ];
    return {
      constants: { FORMATS, DEPTS, EQUIP, CHANNELS, EVENTS, UNIT_IDS },
      state: T.obj({
        seed: T.str({ max: 40 }),
        mallName: T.str({ max: 24 }),
        settings: T.obj({
          difficulty: T.enum(Object.keys(B.difficulty)),
          funds: T.enum(Object.keys(B.funds)),
          trafficCond: T.enum(Object.keys(B.trafficCond))
        }),
        month: T.int({ min: 1, max: months }),
        phase: T.enum(['decision', 'over']),
        cash: T.num(),
        monthOpenCash: T.num(),
        loan: T.num({ min: 0 }),
        units: T.arr(unit, { len: UNIT_IDS.length }),
        prospects: T.arr(prospect, { max: 50 }),
        staff: T.map(
          T.obj({
            n: T.int({ min: 0, max: B.staff.maxHeadcount }),
            skill: T.num({ min: 0, max: B.staff.trainMax }),
            trainedAt: T.int({ min: 0, max: months })
          }),
          { keys: DEPTS }
        ),
        salaryMul: T.map(T.num({ min: 0.1, max: 10 }), { keys: DEPTS }),
        equipment: T.map(T.obj({ cond: pct100, mode: T.enum(['defer', 'routine']), overhaul: T.bool() }), {
          keys: EQUIP
        }),
        marketing: T.map(T.num({ min: 0, max: 10000000 }), { keys: CHANNELS }),
        mkt: T.obj({ fatigue: T.num({ min: 0, max: 1 }), lastBoost: T.num({ min: 0, max: 10 }) }),
        insurance: T.enum(Object.keys(B.finance.insurance)),
        insuranceNext: T.enum(Object.keys(B.finance.insurance)),
        idx: T.obj({ security: pct100, clean: pct100, service: pct100, rep: pct100 }),
        competition: T.num({ min: 0, max: 1 }),
        energyPrice: T.num({ min: 0.1, max: 10 }),
        retrofit: T.bool(),
        mods: T.arr(
          T.obj({
            type: T.enum(MOD_TYPES),
            value: T.num({ min: -100, max: 100 }),
            from: T.int(),
            until: T.int(),
            target: T.str({ max: 40, nullable: true }),
            src: T.str({ max: 40, nullable: true })
          }),
          { max: 500 }
        ),
        pending: T.arr(
          T.obj({ uid: T.str({ max: 20 }), id: T.enum(EVENTS), month: T.int({ min: 1, max: months }), ctx }),
          { max: 10 }
        ),
        forced: T.arr(T.enum(EVENTS), { max: 50 }),
        cooldowns: T.map(T.int(), { keyEnum: EVENTS }),
        counts: T.map(T.int({ min: 0 }), { keyEnum: EVENTS }),
        fire: T.obj({ prep: T.bool(), deadline: T.int({ min: 0 }), closed: T.bool() }),
        ledger: T.obj({ income: numMap(), expense: numMap(), loanFlow: T.num(), depositFlow: T.num() }),
        history: T.arr(report, { max: months }),
        log: T.arr(
          T.obj({
            m: T.int({ min: 0, max: months }),
            type: T.enum(LOG_TYPES),
            key: T.str({ max: 80, re: /^[A-Za-z0-9_.]+$/ }),
            params: T.any({ max: 2000 })
          }),
          { max: 2000 }
        ),
        incidentLog: T.arr(T.int(), { max: 500 }),
        stats: T.map(T.num({ min: 0 }), { keys: statsKeys }),
        monthStats: T.obj({ signed: T.int({ min: 0 }) }),
        seq: T.int({ min: 1 }),
        usedNames: T.arr(T.str({ max: 40 }), { max: 2000 }),
        lastTraffic: T.num({ min: 0 }),
        lastIndex: T.num({ min: 0, max: 10 }),
        trend: T.num({ min: 0, max: 10 }),
        baseline: T.obj({ traffic: T.num({ min: 0 }), index: T.num({ min: 0 }), occupancy: T.num({ min: 0, max: 1 }) }),
        ended: T.obj(
          {
            reason: T.enum(END_REASONS),
            month: T.int({ min: 1, max: months }),
            score: T.num({ min: 0, max: 100 }),
            parts: T.map(T.num({ min: 0, max: 100 }), { nullable: true }),
            cumNet: T.num(),
            grade: T.str({ max: 2 }),
            loss: T.bool(),
            passed: T.bool()
          },
          { nullable: true }
        )
      })
    };
  }

  /** 字段之间的一致性（schema 管不到的） */
  function checkConsistency(s, B, C) {
    s.units.forEach((u, i) => {
      if (u.id !== C.UNIT_IDS[i]) throw new SaveError('inconsistent', 'units[' + i + '].id');
      if (u.lease && u.lease.end < u.lease.start) throw new SaveError('inconsistent', 'units[' + i + '].lease.end');
    });
    const done = s.phase === 'over' ? s.month : s.month - 1;
    if (s.history.length !== done) throw new SaveError('inconsistent', 'history');
    s.history.forEach((r, i) => {
      if (r.month !== i + 1) throw new SaveError('inconsistent', 'history[' + i + '].month');
    });
    if ((s.phase === 'over') !== (s.ended !== null)) throw new SaveError('inconsistent', 'ended');
    const uids = new Set();
    for (const p of s.pending) {
      if (uids.has(p.uid)) throw new SaveError('inconsistent', 'pending');
      uids.add(p.uid);
    }
    const prospects = new Set();
    for (const p of s.prospects) {
      if (prospects.has(p.uid)) throw new SaveError('inconsistent', 'prospects');
      prospects.add(p.uid);
    }
  }

  // ———————————————————— 迁移 ————————————————————

  /**
   * 迁移函数：MIGRATIONS[v] 把第 v 版的状态升级到第 v + 1 版（原地修改并返回）。
   * 第 0 版是开发期的草稿格式（没有发布过）：结局里没有 cumNet / loss，待决事件的 month 记的是结算月。
   * 以后格式再变，在这里加一项，并把 VERSION 加 1。
   */
  const MIGRATIONS = {
    0(state) {
      if (state && typeof state === 'object') {
        if (state.ended && typeof state.ended === 'object') {
          const hist = Array.isArray(state.history) ? state.history : [];
          const cumNet = hist.reduce((a, r) => a + (r && Number.isFinite(r.net) ? r.net : 0), 0);
          if (state.ended.cumNet === undefined) state.ended.cumNet = cumNet;
          if (state.ended.loss === undefined) state.ended.loss = cumNet < 0;
        }
        if (Array.isArray(state.pending) && Number.isInteger(state.month)) {
          for (const ev of state.pending) {
            if (ev && Number.isInteger(ev.month) && ev.month < state.month) ev.month = state.month;
          }
        }
      }
      return state;
    }
  };

  function migrate(state, fromVersion) {
    let v = fromVersion;
    let s = state;
    while (v < VERSION) {
      const fn = MIGRATIONS[v];
      if (!fn) throw new SaveError('tooOld', 'version', { version: fromVersion });
      s = fn(s);
      v++;
    }
    return s;
  }

  // ———————————————————— 对外接口 ————————————————————

  /**
   * 创建绑定某份数值配置的存档工具。
   * @param {object} B balance
   * @param {{NAME_NOUNS: object}} engine 引擎实例（取店名词条数量）
   */
  function create(B, engine) {
    const schema = schemaFor(B, engine.NAME_NOUNS);

    /** 校验一份（已迁移到当前版本的）状态；不通过抛 SaveError */
    function validateState(state) {
      check(state, schema.state, '');
      checkConsistency(state, B, schema.constants);
      return state;
    }

    /** 存档摘要：存档位列表里显示 */
    function summaryOf(state) {
      const h = state.history;
      const last = h.length ? h[h.length - 1] : null;
      return {
        month: state.month,
        phase: state.phase,
        cash: Math.round(state.cash),
        score: last ? last.score : 0,
        difficulty: state.settings.difficulty,
        seed: state.seed,
        mallName: state.mallName,
        ended: state.ended ? { reason: state.ended.reason, grade: state.ended.grade } : null
      };
    }

    /**
     * 序列化成存档对象（再 JSON.stringify 就是文件内容）。
     * @param {object} state
     * @param {Date} [now]
     */
    function serialize(state, now) {
      const snapshot = JSON.parse(JSON.stringify(state));
      return {
        app: APP,
        kind: KIND,
        version: VERSION,
        savedAt: (now || new Date()).toISOString(),
        balanceVersion: B.meta.version,
        summary: summaryOf(snapshot),
        checksum: checksumOf(snapshot),
        state: snapshot
      };
    }

    /**
     * 解析并校验存档（字符串或已解析的对象）。
     * @returns {{ok:true, state:object, savedAt:string, version:number, migrated:boolean, summary:object}
     *         | {ok:false, error:string, path:string, extra:object}}
     */
    function parse(input) {
      try {
        let obj = input;
        if (typeof input === 'string') {
          if (input.length > MAX_BYTES) throw new SaveError('tooLarge');
          try {
            obj = JSON.parse(input);
          } catch (e) {
            throw new SaveError('notJson');
          }
        }
        if (typeName(obj) !== 'object') throw new SaveError('notObject');
        if (obj.app !== APP || obj.kind !== KIND) throw new SaveError('notSave');
        if (obj.version === undefined) throw new SaveError('missing', 'version');
        if (!Number.isInteger(obj.version)) throw new SaveError('type', 'version', { expected: 'integer' });
        if (obj.version > VERSION) {
          throw new SaveError('tooNew', 'version', { version: obj.version, supported: VERSION });
        }
        if (obj.version < MIN_VERSION) throw new SaveError('tooOld', 'version', { version: obj.version });
        if (obj.state === undefined) throw new SaveError('missing', 'state');
        if (typeName(obj.state) !== 'object') throw new SaveError('type', 'state', { expected: 'object' });
        if (typeof obj.checksum !== 'string') throw new SaveError('missing', 'checksum');
        const sumOk = checksumOf(obj.state) === obj.checksum;
        const state = migrate(JSON.parse(JSON.stringify(obj.state)), obj.version);
        validateState(state);
        if (!sumOk) throw new SaveError('checksum', 'checksum');
        return {
          ok: true,
          state,
          savedAt: typeof obj.savedAt === 'string' ? obj.savedAt : '',
          version: obj.version,
          migrated: obj.version !== VERSION,
          summary: summaryOf(state)
        };
      } catch (e) {
        if (e instanceof SaveError) return { ok: false, error: e.code, path: e.path, extra: e.extra };
        return { ok: false, error: 'corrupt', path: '', extra: { message: String(e && e.message) } };
      }
    }

    /** 导出文件名：mall-tycoon-第几月-种子.json（只用安全字符） */
    function fileName(state) {
      const seed =
        String(state.seed)
          .replace(/[^A-Za-z0-9_-]+/g, '')
          .slice(0, 16) || 'game';
      return 'mall-tycoon-m' + String(state.month).padStart(2, '0') + '-' + seed + '.json';
    }

    return { serialize, parse, validateState, summaryOf, fileName, schema };
  }

  return { create, checksumOf, migrate, MIGRATIONS, VERSION, MIN_VERSION, APP, KIND, SaveError, MOD_TYPES };
});
