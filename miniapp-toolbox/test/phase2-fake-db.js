// 内存版云数据库：wx-server-sdk database() 的子集，供二期云函数单测使用（不是真实环境）。
// 语义尽量贴近官方文档：
//   - where 条件：等值、点路径、command（eq/neq/gt/gte/lt/lte/in/nin/exists）、and/or；
//     数组字段的等值 / neq 按「包含 / 不包含」判断（与 MongoDB 一致）
//   - update：普通嵌套对象按点路径合并（不会整体替换），command 支持 inc/set/remove/push(each, slice)
//   - add 指定的 _id 已存在时抛「duplicate key」错误（errCode -502001）
//   - get 默认 100 条，最多 1000 条
// 另外统计每次数据库请求（stats.ops），用来核对资源点估算里的「数据库调用次数」。
const CMD = Symbol('cmd');
const cmd = (op, v) => ({ [CMD]: op, v });
const isCmd = (v) => !!v && typeof v === 'object' && v[CMD] !== undefined;
const isPlain = (v) => !!v && typeof v === 'object' && !Array.isArray(v) && !isCmd(v);
const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));

function createCommand() {
  const list = (a, rest) => (Array.isArray(a) ? a : [a].concat(rest));
  return {
    eq: (v) => cmd('eq', v),
    neq: (v) => cmd('neq', v),
    gt: (v) => cmd('gt', v),
    gte: (v) => cmd('gte', v),
    lt: (v) => cmd('lt', v),
    lte: (v) => cmd('lte', v),
    in: (v) => cmd('in', v),
    nin: (v) => cmd('nin', v),
    exists: (v) => cmd('exists', v),
    and: (a, ...rest) => cmd('and', list(a, rest)),
    or: (a, ...rest) => cmd('or', list(a, rest)),
    inc: (v) => cmd('inc', v),
    set: (v) => cmd('set', v),
    remove: () => cmd('remove'),
    push: (v) => cmd('push', v)
  };
}

function getPath(doc, path) {
  let cur = doc;
  for (const k of path.split('.')) {
    if (cur === null || typeof cur !== 'object') return { exists: false, value: undefined };
    if (!Object.prototype.hasOwnProperty.call(cur, k)) return { exists: false, value: undefined };
    cur = cur[k];
  }
  return { exists: true, value: cur };
}

function setPath(doc, path, value) {
  const parts = path.split('.');
  let cur = doc;
  for (let i = 0; i < parts.length - 1; i++) {
    if (!isPlain(cur[parts[i]])) cur[parts[i]] = {};
    cur = cur[parts[i]];
  }
  cur[parts[parts.length - 1]] = value;
}

function deletePath(doc, path) {
  const parts = path.split('.');
  let cur = doc;
  for (let i = 0; i < parts.length - 1; i++) {
    if (!isPlain(cur[parts[i]])) return;
    cur = cur[parts[i]];
  }
  delete cur[parts[parts.length - 1]];
}

function deepEqual(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

function eq(val, x) {
  if (Array.isArray(val) && !Array.isArray(x)) return val.some((e) => deepEqual(e, x));
  return deepEqual(val, x);
}

function cmp(val, x, fn) {
  if (val === undefined || val === null || typeof val !== typeof x) return false;
  return fn(val, x);
}

function matchField(found, expected) {
  const val = found.value;
  if (isCmd(expected)) {
    const v = expected.v;
    switch (expected[CMD]) {
      case 'eq':
        return eq(val, v);
      case 'neq':
        return !eq(val, v);
      case 'gt':
        return cmp(val, v, (a, b) => a > b);
      case 'gte':
        return cmp(val, v, (a, b) => a >= b);
      case 'lt':
        return cmp(val, v, (a, b) => a < b);
      case 'lte':
        return cmp(val, v, (a, b) => a <= b);
      case 'in':
        return v.some((x) => eq(val, x));
      case 'nin':
        return !v.some((x) => eq(val, x));
      case 'exists':
        return v ? found.exists : !found.exists;
      case 'and':
        return v.every((c) => matchField(found, c));
      case 'or':
        return v.some((c) => matchField(found, c));
      default:
        throw new Error('fake db: unsupported field command ' + String(expected[CMD]));
    }
  }
  if (isPlain(expected)) {
    return isPlain(val) && Object.keys(expected).every((k) => matchField(getPath(val, k), expected[k]));
  }
  return eq(val, expected);
}

function matches(doc, cond) {
  if (!cond) return true;
  if (isCmd(cond)) {
    if (cond[CMD] === 'and') return cond.v.every((c) => matches(doc, c));
    if (cond[CMD] === 'or') return cond.v.some((c) => matches(doc, c));
    throw new Error('fake db: unsupported top-level command ' + String(cond[CMD]));
  }
  return Object.keys(cond).every((k) => matchField(getPath(doc, k), cond[k]));
}

// 把 update 的 data 展开成 {点路径: 值或 command}（普通嵌套对象合并，数组与 command 不展开）
function flattenUpdate(obj, prefix = '', out = {}) {
  Object.keys(obj).forEach((k) => {
    const path = prefix ? prefix + '.' + k : k;
    const v = obj[k];
    if (isPlain(v) && Object.keys(v).length) flattenUpdate(v, path, out);
    else out[path] = v;
  });
  return out;
}

function applyUpdate(doc, data) {
  const ops = flattenUpdate(data);
  Object.keys(ops).forEach((path) => {
    if (path === '_id') return;
    const v = ops[path];
    if (!isCmd(v)) return setPath(doc, path, clone(v));
    const cur = getPath(doc, path);
    switch (v[CMD]) {
      case 'inc':
        setPath(doc, path, (Number(cur.value) || 0) + v.v);
        break;
      case 'set':
        setPath(doc, path, clone(v.v));
        break;
      case 'remove':
        deletePath(doc, path);
        break;
      case 'push': {
        const arr = Array.isArray(cur.value) ? cur.value.slice() : [];
        const spec = Array.isArray(v.v) ? { each: v.v } : v.v;
        let next = arr.concat(clone(spec.each || []));
        if (typeof spec.slice === 'number') next = spec.slice < 0 ? next.slice(spec.slice) : next.slice(0, spec.slice);
        setPath(doc, path, next);
        break;
      }
      default:
        throw new Error('fake db: unsupported update command ' + String(v[CMD]));
    }
  });
}

function dupError(id) {
  const e = new Error('E11000 duplicate key error collection: _id ' + id);
  e.errCode = -502001;
  return e;
}

let autoId = 0;

/**
 * @returns {{database: Function, command: object, stats: object, dump: Function, failNext: Function, store: Map}}
 */
function createFakeDb() {
  const store = new Map(); // 集合名 → Map(_id → doc)
  const stats = { ops: 0, byOp: {}, byCollection: {} };
  const failures = [];
  const command = createCommand();
  const coll = (name) => {
    if (!store.has(name)) store.set(name, new Map());
    return store.get(name);
  };

  // 每次请求计数；有注入的故障时抛出
  function tick(op, name) {
    stats.ops += 1;
    stats.byOp[op] = (stats.byOp[op] || 0) + 1;
    stats.byCollection[name] = (stats.byCollection[name] || 0) + 1;
    const idx = failures.findIndex((f) => !f.op || f.op === op);
    if (idx >= 0) {
      const f = failures[idx];
      f.times -= 1;
      if (f.times <= 0) failures.splice(idx, 1);
      throw f.error;
    }
  }

  function query(name, state) {
    const docs = () => [...coll(name).values()].filter((d) => matches(d, state.cond));
    const sorted = () => {
      const list = docs();
      if (state.order.length) {
        list.sort((a, b) => {
          for (const [field, dir] of state.order) {
            const x = getPath(a, field).value;
            const y = getPath(b, field).value;
            if (x === y) continue;
            const r = x > y ? 1 : -1;
            return dir === 'desc' ? -r : r;
          }
          return 0;
        });
      }
      return list;
    };
    const next = (patch) => query(name, Object.assign({}, state, patch));
    return {
      where: (cond) => next({ cond: state.cond ? command.and([state.cond, cond]) : cond }),
      orderBy: (field, dir) => next({ order: state.order.concat([[field, dir]]) }),
      limit: (n) => next({ limit: n }),
      skip: (n) => next({ skip: n }),
      field: () => next({}),
      async get() {
        tick('get', name);
        const limit = Math.min(state.limit === undefined ? 100 : state.limit, 1000);
        return { data: clone(sorted().slice(state.skip || 0, (state.skip || 0) + limit)) };
      },
      async count() {
        tick('count', name);
        return { total: docs().length };
      },
      async update({ data }) {
        tick('update', name);
        const list = docs();
        list.forEach((d) => applyUpdate(d, data));
        return { stats: { updated: list.length } };
      },
      async remove() {
        tick('remove', name);
        const list = docs();
        list.forEach((d) => coll(name).delete(d._id));
        return { stats: { removed: list.length } };
      }
    };
  }

  function collection(name) {
    const base = query(name, { cond: null, order: [] });
    return Object.assign({}, base, {
      async add({ data }) {
        tick('add', name);
        const doc = clone(data);
        if (doc._id === undefined) doc._id = 'auto_' + (autoId += 1);
        if (coll(name).has(doc._id)) throw dupError(doc._id);
        coll(name).set(doc._id, doc);
        return { _id: doc._id };
      },
      doc(id) {
        return {
          async get() {
            tick('doc.get', name);
            if (!coll(name).has(id)) {
              const e = new Error('document.get:fail document with _id ' + id + ' does not exist');
              e.errCode = -502005;
              throw e;
            }
            return { data: clone(coll(name).get(id)) };
          },
          async update({ data }) {
            tick('doc.update', name);
            const d = coll(name).get(id);
            if (d) applyUpdate(d, data);
            return { stats: { updated: d ? 1 : 0 } };
          },
          async remove() {
            tick('doc.remove', name);
            const had = coll(name).delete(id);
            return { stats: { removed: had ? 1 : 0 } };
          }
        };
      }
    });
  }

  const db = { collection, command, serverDate: () => ({ $date: Date.now() }) };
  return {
    database: () => db,
    db,
    command,
    stats,
    store,
    /** 某集合里的全部文档（深拷贝） */
    dump: (name) => clone([...coll(name).values()]),
    /** 直接改库（模拟控制台或别的写入方），不计入请求数 */
    raw: (name) => coll(name),
    /** 让接下来 times 次（某种）请求失败 */
    failNext(error, { op, times = 1 } = {}) {
      failures.push({ error, op, times });
    },
    resetStats() {
      stats.ops = 0;
      stats.byOp = {};
      stats.byCollection = {};
    }
  };
}

module.exports = { createFakeDb, createCommand, matches, applyUpdate };
