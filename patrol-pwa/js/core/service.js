/**
 * 业务服务层：基础数据、巡检执行、工单、备份导入导出、照片清理。
 *
 * 只依赖 js/core/store.js 定义的存储接口，浏览器里传 IdbStore，单测里传 MemoryStore。
 * 所有写操作串行执行（内部互斥锁），避免「先读后写」在快速连续操作时互相覆盖。
 * 每一步都立即写库：打卡、勾选检查项、写说明、加照片，中途退出不丢数据。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports)
    module.exports = factory(
      require('./util.js'),
      require('./schedule.js'),
      require('./workorder.js'),
      require('./store.js'),
      require('./backup.js')
    );
  else
    root.PatrolService = factory(
      root.PatrolUtil,
      root.PatrolSchedule,
      root.PatrolTickets,
      root.PatrolStore,
      root.PatrolBackup
    );
})(typeof self !== 'undefined' ? self : this, function (U, S, T, Store, B) {
  'use strict';

  const LIMITS = {
    name: 40,
    personName: 20,
    location: 80,
    hint: 80,
    note: 500,
    remark: 500,
    photosPerItem: 6,
    photosPerTicketAction: 6
  };

  const RESULT_STATUSES = ['ok', 'abnormal', 'na'];
  const CHECKIN_METHODS = ['scan', 'manual', 'code'];

  const DEFAULT_SETTINGS = Object.freeze({
    orgName: '',
    labelHint: '',
    currentPersonId: null,
    defaultPriority: 'medium',
    slaHours: Object.freeze(Object.assign({}, T.DEFAULT_SLA_HOURS)),
    purgeDays: 90
  });

  /** 设置规范化：缺省值补齐、非法值退回默认 */
  function normalizeSettings(s) {
    const src = s && typeof s === 'object' ? s : {};
    const sla = {};
    for (const p of T.PRIORITIES) {
      const v = Number(src.slaHours && src.slaHours[p]);
      sla[p] = Number.isFinite(v) && v > 0 && v <= 24 * 90 ? Math.round(v) : DEFAULT_SETTINGS.slaHours[p];
    }
    const days = Number(src.purgeDays);
    return {
      orgName: U.cleanText(src.orgName, LIMITS.name),
      labelHint: U.cleanText(src.labelHint, LIMITS.hint),
      currentPersonId: typeof src.currentPersonId === 'string' ? src.currentPersonId : null,
      defaultPriority: T.PRIORITIES.includes(src.defaultPriority)
        ? src.defaultPriority
        : DEFAULT_SETTINGS.defaultPriority,
      slaHours: sla,
      purgeDays: Number.isInteger(days) && days >= 1 && days <= 3650 ? days : DEFAULT_SETTINGS.purgeDays
    };
  }

  /**
   * 点位的实际检查项：点位类型（模板）的检查项 + 点位自己加的检查项，去重保序。
   * @param {object} point
   * @param {Map} templatesById
   * @param {Map} itemsById
   * @returns {object[]} 检查项对象
   */
  function effectiveItems(point, templatesById, itemsById) {
    const ids = [];
    const tpl = point && point.templateId ? templatesById.get(point.templateId) : null;
    if (tpl) ids.push(...(tpl.itemIds || []));
    ids.push(...((point && point.itemIds) || []));
    const seen = new Set();
    const out = [];
    for (const id of ids) {
      if (seen.has(id)) continue;
      seen.add(id);
      const it = itemsById.get(id);
      if (it) out.push(it);
    }
    return out;
  }

  /** 路线里下一个应该巡的点位（按顺序第一个没打卡的） */
  function expectedNextPoint(run, checkins) {
    const done = new Set((checkins || []).map((c) => c.pointId));
    return (run.pointIds || []).find((id) => !done.has(id)) || null;
  }

  /**
   * 单个点位记录的完整性：未选结果的条数、异常但没写说明的条数。
   */
  function checkinProblems(checkin) {
    let unset = 0;
    let missingNote = 0;
    for (const r of checkin.results || []) {
      if (!r.status) unset++;
      else if (r.status === 'abnormal' && !U.cleanMultiline(r.note)) missingNote++;
    }
    return { unset, missingNote, ok: unset === 0 && missingNote === 0 };
  }

  /**
   * 本次巡检小结。
   * @returns {{durationMs:number, totalPoints:number, checkedPoints:number, completionRate:number,
   *   okCount:number, abnormalCount:number, naCount:number, outOfOrderCount:number, ticketCount:number,
   *   uncheckedPointIds:string[]}}
   */
  function runSummary(run, checkins, endAt) {
    const inRoute = new Set(run.pointIds || []);
    const checked = new Set();
    let ok = 0;
    let abnormal = 0;
    let na = 0;
    let outOfOrder = 0;
    let tickets = 0;
    for (const c of checkins || []) {
      if (inRoute.has(c.pointId)) checked.add(c.pointId);
      if (c.outOfOrder) outOfOrder++;
      for (const r of c.results || []) {
        if (r.status === 'ok') ok++;
        else if (r.status === 'abnormal') abnormal++;
        else if (r.status === 'na') na++;
        if (r.ticketId) tickets++;
      }
    }
    const total = (run.pointIds || []).length;
    const end = run.finishedAt != null ? run.finishedAt : endAt;
    return {
      durationMs: Math.max(0, end - run.startedAt),
      totalPoints: total,
      checkedPoints: checked.size,
      completionRate: total ? checked.size / total : 0,
      okCount: ok,
      abnormalCount: abnormal,
      naCount: na,
      outOfOrderCount: outOfOrder,
      ticketCount: tickets,
      uncheckedPointIds: (run.pointIds || []).filter((id) => !checked.has(id))
    };
  }

  function fieldError(field, code, params) {
    return U.makeError('validation', { errors: [{ field, code, params }] });
  }

  function requireName(value, field, max) {
    const v = U.cleanText(value);
    if (!v) throw fieldError(field, 'required');
    if (v.length > max) throw fieldError(field, 'too_long', { max });
    return v;
  }

  const sameName = (a, b) => U.cleanText(a).toLowerCase() === U.cleanText(b).toLowerCase();

  /** 简单互斥锁：把异步任务排成一队 */
  function createMutex() {
    let tail = Promise.resolve();
    return function run(fn) {
      const next = tail.then(fn, fn);
      tail = next.catch(() => {});
      return next;
    };
  }

  /**
   * 创建业务服务。
   * @param {object} store 实现存储接口的对象（MemoryStore / IdbStore）
   * @param {{now?:function():number, uid?:function(string):string, appVersion?:string}} [opts]
   */
  function createService(store, opts) {
    const o = opts || {};
    const now = o.now || (() => Date.now());
    const uid = o.uid || U.uid;
    const appVersion = o.appVersion || '0.1.0';
    const lock = createMutex();
    const serial =
      (fn) =>
      (...args) =>
        lock(() => fn(...args));

    // ---------- 读取辅助 ----------

    async function must(storeName, id, code) {
      const v = id ? await store.get(storeName, id) : undefined;
      if (!v) throw U.makeError(code || 'not_found', { id: String(id) });
      return v;
    }

    async function getSettings() {
      const rec = await store.get('meta', 'settings');
      return normalizeSettings(rec && rec.value);
    }

    async function saveSettingsRaw(patch) {
      const cur = await getSettings();
      const next = normalizeSettings(
        Object.assign({}, cur, patch, { slaHours: Object.assign({}, cur.slaHours, patch.slaHours) })
      );
      await store.put('meta', { key: 'settings', value: next, updatedAt: now() });
      return next;
    }

    async function isDemo() {
      const rec = await store.get('meta', 'demo');
      return !!(rec && rec.value);
    }

    async function baseMaps() {
      const [areas, items, templates, points] = await Promise.all([
        store.getAll('areas'),
        store.getAll('items'),
        store.getAll('templates'),
        store.getAll('points')
      ]);
      return {
        areas,
        items,
        templates,
        points,
        areasById: U.indexById(areas),
        itemsById: U.indexById(items),
        templatesById: U.indexById(templates),
        pointsById: U.indexById(points)
      };
    }

    // ---------- 区域 ----------

    async function saveArea(input) {
      const name = requireName(input.name, 'name', LIMITS.name);
      const all = await store.getAll('areas');
      if (all.some((a) => a.id !== input.id && sameName(a.name, name))) throw fieldError('name', 'name_dup');
      const ts = now();
      const prev = input.id ? await must('areas', input.id) : null;
      const rec = Object.assign({}, prev, {
        id: prev ? prev.id : uid('area'),
        name,
        note: U.cleanText(input.note, LIMITS.location),
        createdAt: prev ? prev.createdAt : ts,
        updatedAt: ts
      });
      await store.put('areas', rec);
      return rec;
    }

    async function deleteArea(id) {
      await must('areas', id);
      const used = await store.getAllByIndex('points', 'areaId', id, id);
      if (used.length) throw U.makeError('area_in_use', { count: used.length });
      await store.delete('areas', id);
    }

    // ---------- 检查项 ----------

    async function saveItem(input) {
      const name = requireName(input.name, 'name', LIMITS.name);
      const all = await store.getAll('items');
      if (all.some((a) => a.id !== input.id && sameName(a.name, name))) throw fieldError('name', 'name_dup');
      const ts = now();
      const prev = input.id ? await must('items', input.id) : null;
      const rec = Object.assign({}, prev, {
        id: prev ? prev.id : uid('item'),
        name,
        hint: U.cleanText(input.hint, LIMITS.hint),
        createdAt: prev ? prev.createdAt : ts,
        updatedAt: ts
      });
      await store.put('items', rec);
      return rec;
    }

    async function itemUsage(id) {
      const [templates, points] = await Promise.all([store.getAll('templates'), store.getAll('points')]);
      return {
        templates: templates.filter((t) => (t.itemIds || []).includes(id)).length,
        points: points.filter((p) => (p.itemIds || []).includes(id)).length
      };
    }

    async function deleteItem(id, opts2) {
      await must('items', id);
      const [templates, points] = await Promise.all([store.getAll('templates'), store.getAll('points')]);
      const ts = now();
      const tUsed = templates.filter((t) => (t.itemIds || []).includes(id));
      const pUsed = points.filter((p) => (p.itemIds || []).includes(id));
      if ((tUsed.length || pUsed.length) && !(opts2 && opts2.force)) {
        throw U.makeError('item_in_use', { templates: tUsed.length, points: pUsed.length });
      }
      const ops = [{ op: 'delete', store: 'items', key: id }];
      for (const t of tUsed)
        ops.push({
          op: 'put',
          store: 'templates',
          value: Object.assign({}, t, { itemIds: t.itemIds.filter((x) => x !== id), updatedAt: ts })
        });
      for (const p of pUsed)
        ops.push({
          op: 'put',
          store: 'points',
          value: Object.assign({}, p, { itemIds: p.itemIds.filter((x) => x !== id), updatedAt: ts })
        });
      await store.batch(ops);
    }

    // ---------- 点位类型（检查项模板） ----------

    async function saveTemplate(input) {
      const name = requireName(input.name, 'name', LIMITS.name);
      const [all, items] = await Promise.all([store.getAll('templates'), store.getAll('items')]);
      if (all.some((a) => a.id !== input.id && sameName(a.name, name))) throw fieldError('name', 'name_dup');
      const known = new Set(items.map((i) => i.id));
      const itemIds = Array.from(new Set(input.itemIds || [])).filter((x) => known.has(x));
      if (!itemIds.length) throw fieldError('itemIds', 'template_no_items');
      const ts = now();
      const prev = input.id ? await must('templates', input.id) : null;
      const rec = Object.assign({}, prev, {
        id: prev ? prev.id : uid('tpl'),
        name,
        itemIds,
        createdAt: prev ? prev.createdAt : ts,
        updatedAt: ts
      });
      await store.put('templates', rec);
      return rec;
    }

    /**
     * 删除点位类型。被点位使用时需要 force：这些点位改为「无类型」，并把原来的检查项复制到点位自身，
     * 保证点位的检查清单不变。
     */
    async function deleteTemplate(id, opts2) {
      const tpl = await must('templates', id);
      const points = (await store.getAll('points')).filter((p) => p.templateId === id);
      if (points.length && !(opts2 && opts2.force)) throw U.makeError('template_in_use', { count: points.length });
      const ts = now();
      const ops = [{ op: 'delete', store: 'templates', key: id }];
      for (const p of points) {
        const itemIds = Array.from(new Set(tpl.itemIds.concat(p.itemIds || [])));
        ops.push({
          op: 'put',
          store: 'points',
          value: Object.assign({}, p, { templateId: null, itemIds, updatedAt: ts })
        });
      }
      await store.batch(ops);
    }

    // ---------- 点位 ----------

    async function savePoint(input) {
      const name = requireName(input.name, 'name', LIMITS.name);
      const rawCode = U.cleanText(input.code);
      if (!rawCode) throw fieldError('code', 'required');
      if (!U.isValidCode(rawCode)) throw fieldError('code', 'code_format');
      const code = U.normalizeCode(rawCode);
      const m = await baseMaps();
      if (m.points.some((p) => p.id !== input.id && p.code === code)) throw fieldError('code', 'code_dup', { code });
      if (!input.areaId || !m.areasById.has(input.areaId)) throw fieldError('areaId', 'required');
      const templateId = input.templateId && m.templatesById.has(input.templateId) ? input.templateId : null;
      const itemIds = Array.from(new Set(input.itemIds || [])).filter((x) => m.itemsById.has(x));
      const draft = { templateId, itemIds };
      if (!effectiveItems(draft, m.templatesById, m.itemsById).length) throw fieldError('itemIds', 'point_no_items');
      const ts = now();
      const prev = input.id ? await must('points', input.id) : null;
      const rec = Object.assign({}, prev, {
        id: prev ? prev.id : uid('pt'),
        name,
        code,
        areaId: input.areaId,
        location: U.cleanText(input.location, LIMITS.location),
        templateId,
        itemIds,
        createdAt: prev ? prev.createdAt : ts,
        updatedAt: ts
      });
      await store.put('points', rec);
      return rec;
    }

    async function deletePoint(id, opts2) {
      await must('points', id);
      const routes = (await store.getAll('routes')).filter((r) => (r.pointIds || []).includes(id));
      if (routes.length && !(opts2 && opts2.force)) throw U.makeError('point_in_use', { count: routes.length });
      const ts = now();
      const ops = [{ op: 'delete', store: 'points', key: id }];
      for (const r of routes)
        ops.push({
          op: 'put',
          store: 'routes',
          value: Object.assign({}, r, { pointIds: r.pointIds.filter((x) => x !== id), updatedAt: ts })
        });
      await store.batch(ops);
    }

    async function findPointByCode(code) {
      const c = U.normalizeCode(code);
      if (!c) return null;
      const found = await store.getAllByIndex('points', 'code', c, c);
      return found[0] || null;
    }

    // ---------- 路线 ----------

    async function listRoutes(opts2) {
      const all = await store.getAll('routes');
      return opts2 && opts2.includeArchived ? all : all.filter((r) => !r.archived);
    }

    /**
     * 新建 / 修改路线。计划有变化时追加从现在起生效的新版本。
     * @param {{id?:string, name:string, pointIds:string[], plan:object, note?:string}} input
     */
    async function saveRoute(input) {
      const name = requireName(input.name, 'name', LIMITS.name);
      const [all, points] = await Promise.all([store.getAll('routes'), store.getAll('points')]);
      if (all.some((r) => r.id !== input.id && !r.archived && sameName(r.name, name)))
        throw fieldError('name', 'name_dup');
      const known = new Set(points.map((p) => p.id));
      const pointIds = input.pointIds || [];
      if (!pointIds.length) throw fieldError('pointIds', 'route_no_points');
      if (new Set(pointIds).size !== pointIds.length) throw fieldError('pointIds', 'route_dup_point');
      if (pointIds.some((id) => !known.has(id))) throw fieldError('pointIds', 'route_bad_point');
      const rawPlan = input.plan || {};
      const plan = S.normalizePlan(Object.assign({ enabled: true }, rawPlan));
      // 校验规范化后的计划（时间已去重排序），类型用原始输入，避免非法类型被悄悄改成「每天」
      const planErrors = S.validatePlan(Object.assign({}, plan, { type: rawPlan.type }));
      if (planErrors.length)
        throw U.makeError('validation', { errors: planErrors.map((e) => Object.assign({ field: 'plan' }, e)) });
      const ts = now();
      const prev = input.id ? await must('routes', input.id) : null;
      if (prev && prev.archived) throw U.makeError('route_archived');
      const base = prev || { plans: [] };
      const rec = Object.assign({}, prev, {
        id: prev ? prev.id : uid('route'),
        name,
        pointIds: pointIds.slice(),
        note: U.cleanText(input.note, LIMITS.location),
        plans: S.applyPlanChange(base, plan, ts),
        archived: false,
        createdAt: prev ? prev.createdAt : ts,
        updatedAt: ts
      });
      await store.put('routes', rec);
      return rec;
    }

    /**
     * 删除路线。有巡检记录的路线改为归档（从现在起停用并隐藏），保留历史统计；没有记录的直接删除。
     * @returns {{archived:boolean}}
     */
    async function deleteRoute(id) {
      const route = await must('routes', id);
      const runs = (await store.getAll('runs')).filter((r) => r.routeId === id);
      if (runs.some((r) => r.status === 'active')) throw U.makeError('route_has_active_run');
      if (!runs.length) {
        await store.delete('routes', id);
        return { archived: false };
      }
      const ts = now();
      const cur = S.planAt(route, ts) || { type: 'daily', times: [], weekdays: [], graceMinutes: 0 };
      const plans = S.applyPlanChange(route, Object.assign({}, cur, { enabled: false }), ts);
      await store.put('routes', Object.assign({}, route, { plans, archived: true, archivedAt: ts, updatedAt: ts }));
      return { archived: true };
    }

    // ---------- 人员 ----------

    async function savePerson(input) {
      const name = requireName(input.name, 'name', LIMITS.personName);
      const all = await store.getAll('people');
      if (all.some((p) => p.id !== input.id && sameName(p.name, name))) throw fieldError('name', 'name_dup');
      const ts = now();
      const prev = input.id ? await must('people', input.id) : null;
      const rec = Object.assign({}, prev, {
        id: prev ? prev.id : uid('person'),
        name,
        createdAt: prev ? prev.createdAt : ts,
        updatedAt: ts
      });
      await store.put('people', rec);
      return rec;
    }

    async function deletePerson(id) {
      await must('people', id);
      await store.delete('people', id);
      const s = await getSettings();
      if (s.currentPersonId === id) await saveSettingsRaw({ currentPersonId: null });
    }

    // ---------- 巡检执行 ----------

    async function getActiveRun() {
      const list = await store.getAllByIndex('runs', 'status', 'active', 'active');
      list.sort((a, b) => b.startedAt - a.startedAt);
      return list[0] || null;
    }

    /** 近几天的巡检记录（今日任务需要昨天、前天跨日的记录） */
    async function recentRuns(days) {
      const since = U.startOfDay(U.addDays(U.dateKey(now()), -(days || 2)));
      return store.getAllByIndex('runs', 'startedAt', since);
    }

    /**
     * 今日任务列表。
     * @returns {Promise<{tasks:object[], activeRun:object|null, now:number}>}
     */
    async function getTodayTasks() {
      const ts = now();
      const [routes, runs, activeRun] = await Promise.all([store.getAll('routes'), recentRuns(2), getActiveRun()]);
      const runsAll = activeRun && !runs.some((r) => r.id === activeRun.id) ? runs.concat([activeRun]) : runs;
      return { tasks: S.todayTasks(routes, runsAll, ts), activeRun, now: ts };
    }

    /**
     * 开始巡检。
     * @param {{routeId:string, slotKey?:string|null, personId:string}} input slotKey 为空表示临时巡检
     */
    async function startRun(input) {
      const active = await getActiveRun();
      if (active) throw U.makeError('run_active_exists', { runId: active.id });
      const person = input.personId ? await store.get('people', input.personId) : null;
      if (!person) throw U.makeError('person_required');
      const route = await must('routes', input.routeId, 'route_not_found');
      if (route.archived) throw U.makeError('route_archived');
      if (!(route.pointIds || []).length) throw U.makeError('route_no_points');
      const ts = now();
      let slot = null;
      if (input.slotKey) {
        const routes = await store.getAll('routes');
        const runs = await recentRuns(3);
        const found = S.findStartable(routes, runs, input.slotKey, ts);
        if (!found || found.route.id !== route.id) throw U.makeError('slot_not_startable');
        slot = found.slot;
      }
      const run = {
        id: uid('run'),
        routeId: route.id,
        routeName: route.name,
        slotKey: slot ? slot.key : null,
        plannedAt: slot ? slot.plannedAt : null,
        windowEnd: slot ? slot.windowEnd : null,
        cutoff: slot ? slot.cutoff : null,
        personId: person.id,
        personName: person.name,
        pointIds: route.pointIds.slice(),
        startedAt: ts,
        finishedAt: null,
        status: 'active',
        summary: null,
        createdAt: ts,
        updatedAt: ts
      };
      await store.put('runs', run);
      return run;
    }

    async function getRun(runId) {
      const run = await must('runs', runId, 'run_not_found');
      const checkins = (await store.getAllByIndex('checkins', 'runId', runId, runId)).sort(
        (a, b) => a.checkedAt - b.checkedAt
      );
      return { run, checkins };
    }

    async function getCheckin(checkinId) {
      const checkin = await must('checkins', checkinId, 'checkin_not_found');
      const run = await must('runs', checkin.runId, 'run_not_found');
      return { checkin, run };
    }

    async function listRuns(opts2) {
      const limit = (opts2 && opts2.limit) || 50;
      const all = await store.getAllByIndex('runs', 'startedAt');
      return all
        .filter((r) => r.status !== 'cancelled')
        .sort((a, b) => b.startedAt - a.startedAt)
        .slice(0, limit);
    }

    async function activeRunOrThrow(runId) {
      const run = await must('runs', runId, 'run_not_found');
      if (run.status !== 'active') throw U.makeError('run_not_active');
      return run;
    }

    /**
     * 打卡。同一次巡检同一点位重复打卡时返回已有记录。
     * @param {{runId:string, pointId:string, method:'scan'|'manual'|'code'}} input
     * @returns {Promise<{checkin:object, existed:boolean, outOfOrder:boolean, expectedPointId:string|null}>}
     */
    async function checkIn(input) {
      const run = await activeRunOrThrow(input.runId);
      if (!(run.pointIds || []).includes(input.pointId)) throw U.makeError('point_not_in_route');
      const checkins = await store.getAllByIndex('checkins', 'runId', run.id, run.id);
      const existing = checkins.find((c) => c.pointId === input.pointId);
      const expected = expectedNextPoint(run, checkins);
      if (existing) return { checkin: existing, existed: true, outOfOrder: false, expectedPointId: expected };
      const m = await baseMaps();
      const point = m.pointsById.get(input.pointId);
      if (!point) throw U.makeError('point_not_found');
      const area = m.areasById.get(point.areaId);
      const items = effectiveItems(point, m.templatesById, m.itemsById);
      const ts = now();
      const outOfOrder = expected != null && expected !== point.id;
      const checkin = {
        id: uid('ci'),
        runId: run.id,
        routeId: run.routeId,
        pointId: point.id,
        pointName: point.name,
        pointCode: point.code,
        areaId: point.areaId,
        areaName: area ? area.name : '',
        location: point.location || '',
        seq: run.pointIds.indexOf(point.id),
        checkedAt: ts,
        method: CHECKIN_METHODS.includes(input.method) ? input.method : 'manual',
        outOfOrder,
        expectedPointId: outOfOrder ? expected : null,
        results: items.map((it) => ({
          itemId: it.id,
          itemName: it.name,
          hint: it.hint || '',
          status: null,
          note: '',
          photoIds: [],
          ticketId: null
        })),
        remark: '',
        createdAt: ts,
        updatedAt: ts
      };
      await store.batch([
        { op: 'put', store: 'checkins', value: checkin },
        { op: 'put', store: 'runs', value: Object.assign({}, run, { updatedAt: ts }) }
      ]);
      return { checkin, existed: false, outOfOrder, expectedPointId: expected };
    }

    async function editableCheckin(checkinId) {
      const checkin = await must('checkins', checkinId, 'checkin_not_found');
      await activeRunOrThrow(checkin.runId);
      return checkin;
    }

    function resultOf(checkin, itemId) {
      const r = (checkin.results || []).find((x) => x.itemId === itemId);
      if (!r) throw U.makeError('result_not_found');
      return r;
    }

    /**
     * 修改一条检查结果（状态和 / 或说明）。已转工单的结果锁定，不能再改。
     * @param {{checkinId:string, itemId:string, status?:string|null, note?:string}} input
     */
    async function setResult(input) {
      const checkin = await editableCheckin(input.checkinId);
      const r = resultOf(checkin, input.itemId);
      if (r.ticketId) throw U.makeError('result_locked');
      if (input.status !== undefined) {
        if (input.status !== null && !RESULT_STATUSES.includes(input.status)) throw U.makeError('bad_status');
        r.status = input.status;
      }
      if (input.note !== undefined) r.note = U.cleanMultiline(input.note, LIMITS.note);
      checkin.updatedAt = now();
      await store.put('checkins', checkin);
      return checkin;
    }

    /** 把还没选的检查项全部设为「正常」 */
    async function setAllOk(input) {
      const checkin = await editableCheckin(input.checkinId);
      let n = 0;
      for (const r of checkin.results) {
        if (!r.status && !r.ticketId) {
          r.status = 'ok';
          n++;
        }
      }
      checkin.updatedAt = now();
      await store.put('checkins', checkin);
      return { checkin, changed: n };
    }

    async function setRemark(input) {
      const checkin = await editableCheckin(input.checkinId);
      checkin.remark = U.cleanMultiline(input.remark, LIMITS.remark);
      checkin.updatedAt = now();
      await store.put('checkins', checkin);
      return checkin;
    }

    function photoRecord(p, ownerType, ownerId, extra) {
      if (!p || !p.blob) throw U.makeError('photo_invalid');
      return Object.assign(
        {
          id: uid('ph'),
          blob: p.blob,
          mime: p.mime || p.blob.type || 'image/jpeg',
          width: Number(p.width) || 0,
          height: Number(p.height) || 0,
          size: Number(p.blob.size) || 0,
          createdAt: now(),
          ownerType,
          ownerId
        },
        extra || {}
      );
    }

    /**
     * 给检查项加照片（已压缩的 Blob）。照片和检查结果在同一个事务里写入。
     * @param {{checkinId:string, itemId:string, photo:{blob:Blob, width:number, height:number, mime?:string}}} input
     */
    async function addResultPhoto(input) {
      const checkin = await editableCheckin(input.checkinId);
      const r = resultOf(checkin, input.itemId);
      if (r.ticketId) throw U.makeError('result_locked');
      if ((r.photoIds || []).length >= LIMITS.photosPerItem)
        throw U.makeError('photo_limit', { max: LIMITS.photosPerItem });
      const photo = photoRecord(input.photo, 'checkin', checkin.id, { itemId: r.itemId });
      r.photoIds = (r.photoIds || []).concat([photo.id]);
      checkin.updatedAt = now();
      await store.batch([
        { op: 'put', store: 'photos', value: photo },
        { op: 'put', store: 'checkins', value: checkin }
      ]);
      return { checkin, photoId: photo.id };
    }

    async function removeResultPhoto(input) {
      const checkin = await editableCheckin(input.checkinId);
      const r = resultOf(checkin, input.itemId);
      if (r.ticketId) throw U.makeError('result_locked');
      r.photoIds = (r.photoIds || []).filter((id) => id !== input.photoId);
      checkin.updatedAt = now();
      await store.batch([
        { op: 'delete', store: 'photos', key: input.photoId },
        { op: 'put', store: 'checkins', value: checkin }
      ]);
      return checkin;
    }

    /**
     * 结束巡检：所有已打卡点位的检查项必须选完，异常必须写说明；未巡的点位允许留空（计入完成率）。
     */
    async function finishRun(input) {
      const run = await activeRunOrThrow(input.runId);
      const checkins = await store.getAllByIndex('checkins', 'runId', run.id, run.id);
      let badPoints = 0;
      let unset = 0;
      let missingNote = 0;
      for (const c of checkins) {
        const p = checkinProblems(c);
        if (!p.ok) badPoints++;
        unset += p.unset;
        missingNote += p.missingNote;
      }
      if (badPoints) throw U.makeError('run_incomplete', { points: badPoints, unset, missingNote });
      const ts = now();
      const done = Object.assign({}, run, { finishedAt: ts, status: 'finished', updatedAt: ts });
      done.summary = runSummary(done, checkins, ts);
      await store.put('runs', done);
      return done;
    }

    /** 取消巡检：只允许在还没打卡时取消（例如选错路线），已打卡的必须结束 */
    async function cancelRun(input) {
      const run = await activeRunOrThrow(input.runId);
      const checkins = await store.getAllByIndex('checkins', 'runId', run.id, run.id);
      if (checkins.length) throw U.makeError('run_has_checkins');
      await store.delete('runs', run.id);
    }

    // ---------- 照片 ----------

    async function getPhoto(id) {
      return id ? (await store.get('photos', id)) || null : null;
    }

    // ---------- 工单 ----------

    async function listTickets() {
      return store.getAll('tickets');
    }

    async function getTicket(id) {
      return must('tickets', id, 'ticket_not_found');
    }

    async function newTicketNo(ts) {
      const all = await store.getAll('tickets');
      return T.nextNo(
        all.map((t) => t.no),
        U.dateKey(ts)
      );
    }

    /**
     * 手动新建工单。
     * @param {{fields:object, photos?:object[], by:string}} input
     */
    async function createTicket(input) {
      const ts = now();
      const id = uid('wo');
      const photos = (input.photos || [])
        .slice(0, LIMITS.photosPerTicketAction)
        .map((p) => photoRecord(p, 'ticket', id));
      const ticket = T.create(input.fields, {
        id,
        no: await newTicketNo(ts),
        at: ts,
        by: input.by,
        photoIds: photos.map((p) => p.id),
        eventId: uid('ev')
      });
      await store.batch(
        photos
          .map((p) => ({ op: 'put', store: 'photos', value: p }))
          .concat([{ op: 'put', store: 'tickets', value: ticket }])
      );
      return ticket;
    }

    /**
     * 巡检异常一键转工单。已经转过的返回已有工单。
     * @param {{checkinId:string, itemId:string, by:string, priority?:string}} input
     * @returns {Promise<{ticket:object, existed:boolean}>}
     */
    async function createTicketFromResult(input) {
      const checkin = await must('checkins', input.checkinId, 'checkin_not_found');
      const r = resultOf(checkin, input.itemId);
      if (r.ticketId) {
        const existing = await store.get('tickets', r.ticketId);
        if (existing) return { ticket: existing, existed: true };
      }
      if (r.status !== 'abnormal') throw U.makeError('result_not_abnormal');
      if (!U.cleanMultiline(r.note)) throw U.makeError('abnormal_note_required');
      const settings = await getSettings();
      const ts = now();
      const priority = T.PRIORITIES.includes(input.priority) ? input.priority : settings.defaultPriority;
      const where = [checkin.areaName, checkin.pointName].filter(Boolean).join(' · ');
      const ticket = T.create(
        {
          title: (checkin.pointName + ' · ' + r.itemName).slice(0, T.LIMITS.title),
          description: r.note,
          location: (where + (checkin.location ? '（' + checkin.location + '）' : '')).slice(0, T.LIMITS.location),
          areaId: checkin.areaId,
          pointId: checkin.pointId,
          priority,
          assignee: '',
          dueAt: T.defaultDue(priority, ts, settings.slaHours)
        },
        {
          id: uid('wo'),
          no: await newTicketNo(ts),
          at: ts,
          by: input.by,
          photoIds: r.photoIds || [],
          source: { runId: checkin.runId, checkinId: checkin.id, itemId: r.itemId, pointId: checkin.pointId },
          eventId: uid('ev')
        }
      );
      r.ticketId = ticket.id;
      checkin.updatedAt = ts;
      await store.batch([
        { op: 'put', store: 'tickets', value: ticket },
        { op: 'put', store: 'checkins', value: checkin }
      ]);
      return { ticket, existed: false };
    }

    /**
     * 工单流转。photos 为处理后照片（已压缩的 Blob）。
     * @param {{ticketId:string, action:string, by:string, note?:string, photos?:object[]}} input
     */
    async function transitionTicket(input) {
      const ticket = await getTicket(input.ticketId);
      const photos = (input.photos || [])
        .slice(0, LIMITS.photosPerTicketAction)
        .map((p) => photoRecord(p, 'ticket', ticket.id));
      const next = T.transition(ticket, input.action, {
        at: now(),
        by: input.by,
        note: input.note,
        photoIds: photos.map((p) => p.id),
        eventId: uid('ev')
      });
      await store.batch(
        photos
          .map((p) => ({ op: 'put', store: 'photos', value: p }))
          .concat([{ op: 'put', store: 'tickets', value: next }])
      );
      return next;
    }

    async function editTicket(input) {
      const ticket = await getTicket(input.ticketId);
      const next = T.edit(ticket, input.patch, { at: now(), by: input.by, eventId: uid('ev') });
      if (next !== ticket) await store.put('tickets', next);
      return next;
    }

    /**
     * 删除工单：删掉工单自己的照片，巡检记录里共用的现场照片保留，并解除巡检结果上的关联。
     */
    async function deleteTicket(input) {
      const ticket = await getTicket(input.ticketId);
      const owned = await store.getAllByIndex('photos', 'ownerId', ticket.id, ticket.id);
      const ops = owned.map((p) => ({ op: 'delete', store: 'photos', key: p.id }));
      ops.push({ op: 'delete', store: 'tickets', key: ticket.id });
      if (ticket.source && ticket.source.checkinId) {
        const c = await store.get('checkins', ticket.source.checkinId);
        if (c) {
          for (const r of c.results) if (r.ticketId === ticket.id) r.ticketId = null;
          c.updatedAt = now();
          ops.push({ op: 'put', store: 'checkins', value: c });
        }
      }
      await store.batch(ops);
    }

    // ---------- 照片清理 ----------

    async function purgeTargets(days) {
      const n = Number(days);
      if (!Number.isInteger(n) || n < 1) throw fieldError('days', 'purge_bad_days');
      const before = now() - n * U.DAY_MS;
      const tickets = (await store.getAll('tickets')).filter(
        (t) => t.status === 'closed' && t.closedAt != null && t.closedAt < before
      );
      const ids = new Set();
      const byTicket = [];
      for (const t of tickets) {
        const own = T.allPhotoIds(t);
        if (own.length) byTicket.push({ ticket: t, ids: own });
        for (const id of own) ids.add(id);
      }
      const photos = [];
      for (const id of ids) {
        const p = await store.get('photos', id);
        if (p) photos.push(p);
      }
      return { byTicket, photos };
    }

    /** 预览：会删多少张照片、多少字节 */
    async function purgePreview(input) {
      const { byTicket, photos } = await purgeTargets(input.days);
      return { tickets: byTicket.length, photos: photos.length, bytes: photos.reduce((s, p) => s + (p.size || 0), 0) };
    }

    /**
     * 清理 N 天前已关闭工单的照片（含转工单时共用的巡检现场照片），工单与巡检记录本身保留，
     * 并在工单上记下清理了几张。
     */
    async function purgeClosedTicketPhotos(input) {
      const { byTicket, photos } = await purgeTargets(input.days);
      if (!photos.length) return { tickets: 0, photos: 0, bytes: 0 };
      const ts = now();
      const removed = new Set(photos.map((p) => p.id));
      const ops = photos.map((p) => ({ op: 'delete', store: 'photos', key: p.id }));
      const checkinIds = new Set();
      for (const { ticket } of byTicket) {
        const events = (ticket.events || []).map((e) =>
          Object.assign({}, e, { photoIds: (e.photoIds || []).filter((id) => !removed.has(id)) })
        );
        const count = T.allPhotoIds(ticket).filter((id) => removed.has(id)).length;
        ops.push({
          op: 'put',
          store: 'tickets',
          value: Object.assign({}, ticket, {
            photoIds: (ticket.photoIds || []).filter((id) => !removed.has(id)),
            events,
            photosPurged: (ticket.photosPurged || 0) + count,
            photosPurgedAt: ts
          })
        });
        if (ticket.source && ticket.source.checkinId) checkinIds.add(ticket.source.checkinId);
      }
      for (const cid of checkinIds) {
        const c = await store.get('checkins', cid);
        if (!c) continue;
        let changed = false;
        for (const r of c.results) {
          const left = (r.photoIds || []).filter((id) => !removed.has(id));
          if (left.length !== (r.photoIds || []).length) {
            r.photosPurged = (r.photosPurged || 0) + (r.photoIds.length - left.length);
            r.photoIds = left;
            changed = true;
          }
        }
        if (changed) ops.push({ op: 'put', store: 'checkins', value: Object.assign(c, { updatedAt: ts }) });
      }
      await store.batch(ops);
      return { tickets: byTicket.length, photos: photos.length, bytes: photos.reduce((s, p) => s + (p.size || 0), 0) };
    }

    // ---------- 备份 ----------

    async function blobToBase64(blob) {
      const buf = await blob.arrayBuffer();
      return B.bytesToBase64(new Uint8Array(buf));
    }

    /**
     * 导出备份对象。
     * @param {{scope?:'all'|'base', includePhotos?:boolean}} [input]
     */
    async function exportBackup(input) {
      const scope = input && input.scope === 'base' ? 'base' : 'all';
      const includePhotos = !!(input && input.includePhotos) && scope === 'all';
      const data = {};
      for (const name of B.COLLECTIONS) {
        data[name] = scope === 'base' && !Store.BASE_STORES.includes(name) ? [] : await store.getAll(name);
      }
      data.settings = await getSettings();
      const photos = [];
      if (includePhotos) {
        for (const p of await store.getAll('photos')) {
          const blob = p.blob instanceof Blob ? p.blob : new Blob([p.blob], { type: p.mime });
          photos.push({
            id: p.id,
            mime: p.mime,
            width: p.width,
            height: p.height,
            size: p.size,
            createdAt: p.createdAt,
            ownerType: p.ownerType,
            ownerId: p.ownerId,
            itemId: p.itemId || null,
            data: await blobToBase64(blob)
          });
        }
      }
      return {
        format: B.FORMAT,
        schemaVersion: Store.SCHEMA_VERSION,
        appVersion,
        exportedAt: now(),
        scope,
        includesPhotos: includePhotos,
        demo: await isDemo(),
        data,
        photos
      };
    }

    function photoFromBackup(p) {
      const bytes = B.base64ToBytes(p.data);
      const blob = new Blob([bytes], { type: p.mime });
      return {
        id: p.id,
        blob,
        mime: p.mime,
        width: Number(p.width) || 0,
        height: Number(p.height) || 0,
        size: blob.size,
        createdAt: Number(p.createdAt) || now(),
        ownerType: p.ownerType || null,
        ownerId: p.ownerId || null,
        itemId: p.itemId || null
      };
    }

    /**
     * 导入备份。先完整校验，任何一项不通过都不动现有数据；写入在一个事务里完成。
     * @param {object} obj 已解析的备份对象
     * @param {{mode:'merge'|'replace'}} input
     * @returns {Promise<{mode:string, stats:object, renumbered:number, warnings:object[]}>}
     */
    async function importBackup(obj, input) {
      const mode = input && input.mode === 'replace' ? 'replace' : 'merge';
      const v = B.validate(obj);
      if (!v.ok) throw U.makeError('backup_invalid', { errors: v.errors });
      const backup = v.backup;
      const data = backup.data;
      const photos = (backup.photos || []).map(photoFromBackup);
      const stats = {};
      const ops = [];
      let renumbered = 0;
      if (mode === 'replace') {
        for (const name of Store.STORE_NAMES) ops.push({ op: 'clear', store: name });
        for (const name of B.COLLECTIONS) {
          for (const rec of data[name]) ops.push({ op: 'put', store: name, value: rec });
          stats[name] = { added: data[name].length, updated: 0, skipped: 0 };
        }
        for (const p of photos) ops.push({ op: 'put', store: 'photos', value: p });
        stats.photos = { added: photos.length, updated: 0, skipped: 0 };
        ops.push({
          op: 'put',
          store: 'meta',
          value: { key: 'settings', value: normalizeSettings(data.settings), updatedAt: now() }
        });
        ops.push({ op: 'put', store: 'meta', value: { key: 'demo', value: !!backup.demo, updatedAt: now() } });
      } else {
        const [localPoints, localTickets] = await Promise.all([store.getAll('points'), store.getAll('tickets')]);
        const conflicts = B.resolveMergeConflicts(localPoints, localTickets, data.points, data.tickets);
        if (conflicts.errors.length) throw U.makeError('backup_invalid', { errors: conflicts.errors });
        data.tickets = conflicts.tickets;
        renumbered = conflicts.renumbered;
        for (const name of B.COLLECTIONS) {
          const m = B.mergeCollection(await store.getAll(name), data[name]);
          for (const rec of m.put) ops.push({ op: 'put', store: name, value: rec });
          stats[name] = { added: m.added, updated: m.updated, skipped: m.skipped };
        }
        let added = 0;
        for (const p of photos) {
          if (await store.get('photos', p.id)) continue;
          ops.push({ op: 'put', store: 'photos', value: p });
          added++;
        }
        stats.photos = { added, updated: 0, skipped: photos.length - added };
      }
      await store.batch(ops);
      return { mode, stats, renumbered, warnings: v.warnings };
    }

    /** 清空全部数据（基础数据、记录、照片、设置） */
    async function clearAll() {
      await store.batch(Store.STORE_NAMES.map((name) => ({ op: 'clear', store: name })));
    }

    /**
     * 载入演示数据：清空后写入。photoFactory(spec) 返回 Promise<Blob>，用于生成演示照片。
     * @param {object} dataset PatrolDemo.generate() 的结果
     * @param {function(object):Promise<Blob>} [photoFactory]
     */
    async function loadDemo(dataset, photoFactory) {
      const photos = [];
      if (photoFactory) {
        for (const spec of dataset.photos || []) {
          const blob = await photoFactory(spec);
          if (!blob) continue;
          photos.push({
            id: spec.id,
            blob,
            mime: blob.type || 'image/jpeg',
            width: spec.width,
            height: spec.height,
            size: blob.size,
            createdAt: spec.createdAt,
            ownerType: spec.ownerType,
            ownerId: spec.ownerId,
            itemId: spec.itemId || null
          });
        }
      }
      const ops = Store.STORE_NAMES.map((name) => ({ op: 'clear', store: name }));
      for (const name of B.COLLECTIONS)
        for (const rec of dataset[name] || []) ops.push({ op: 'put', store: name, value: rec });
      for (const p of photos) ops.push({ op: 'put', store: 'photos', value: p });
      ops.push({
        op: 'put',
        store: 'meta',
        value: { key: 'settings', value: normalizeSettings(dataset.settings), updatedAt: now() }
      });
      ops.push({ op: 'put', store: 'meta', value: { key: 'demo', value: true, updatedAt: now() } });
      await store.batch(ops);
      return { photos: photos.length };
    }

    // ---------- 统计与概况 ----------

    /**
     * 统计页需要的原始数据。巡检记录多取前后几天，覆盖跨日的班次。
     */
    async function loadStatsData(input) {
      const from = U.startOfDay(U.addDays(input.from, -1));
      const to = U.endOfDay(U.addDays(input.to, 2));
      const [routes, runs, checkins, tickets] = await Promise.all([
        store.getAll('routes'),
        store.getAllByIndex('runs', 'startedAt', from, to),
        store.getAllByIndex('checkins', 'checkedAt', from, to),
        store.getAll('tickets')
      ]);
      const activeRun = await getActiveRun();
      if (activeRun && !runs.some((r) => r.id === activeRun.id)) runs.push(activeRun);
      return { routes, runs, checkins, tickets };
    }

    /** 各仓库条数 */
    async function counts() {
      const out = {};
      for (const name of Store.STORE_NAMES) out[name] = await store.count(name);
      return out;
    }

    /** 各仓库条数和照片总字节数 */
    async function storageSummary() {
      const out = await counts();
      const photos = await store.getAll('photos');
      out.photoBytes = photos.reduce((s, p) => s + (p.size || 0), 0);
      return out;
    }

    return {
      store,
      now,
      /** 等排队中的写操作全部完成 */
      idle: () => lock(() => undefined),
      // 设置
      getSettings,
      saveSettings: serial(saveSettingsRaw),
      isDemo,
      // 基础数据
      baseMaps,
      listAreas: () => store.getAll('areas'),
      saveArea: serial(saveArea),
      deleteArea: serial(deleteArea),
      listItems: () => store.getAll('items'),
      saveItem: serial(saveItem),
      itemUsage,
      deleteItem: serial(deleteItem),
      listTemplates: () => store.getAll('templates'),
      saveTemplate: serial(saveTemplate),
      deleteTemplate: serial(deleteTemplate),
      listPoints: () => store.getAll('points'),
      savePoint: serial(savePoint),
      deletePoint: serial(deletePoint),
      findPointByCode,
      listRoutes,
      saveRoute: serial(saveRoute),
      deleteRoute: serial(deleteRoute),
      listPeople: () => store.getAll('people'),
      savePerson: serial(savePerson),
      deletePerson: serial(deletePerson),
      // 巡检
      getTodayTasks,
      getActiveRun,
      startRun: serial(startRun),
      getRun,
      getCheckin,
      listRuns,
      checkIn: serial(checkIn),
      setResult: serial(setResult),
      setAllOk: serial(setAllOk),
      setRemark: serial(setRemark),
      addResultPhoto: serial(addResultPhoto),
      removeResultPhoto: serial(removeResultPhoto),
      finishRun: serial(finishRun),
      cancelRun: serial(cancelRun),
      getPhoto,
      // 工单
      listTickets,
      getTicket,
      createTicket: serial(createTicket),
      createTicketFromResult: serial(createTicketFromResult),
      transitionTicket: serial(transitionTicket),
      editTicket: serial(editTicket),
      deleteTicket: serial(deleteTicket),
      purgePreview,
      purgeClosedTicketPhotos: serial(purgeClosedTicketPhotos),
      // 数据管理
      exportBackup,
      importBackup: serial(importBackup),
      clearAll: serial(clearAll),
      loadDemo: serial(loadDemo),
      loadStatsData,
      counts,
      storageSummary
    };
  }

  return {
    LIMITS,
    RESULT_STATUSES,
    DEFAULT_SETTINGS,
    normalizeSettings,
    effectiveItems,
    expectedNextPoint,
    checkinProblems,
    runSummary,
    createMutex,
    createService
  };
});
