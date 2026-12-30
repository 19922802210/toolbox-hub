/**
 * 规则说明（纯逻辑）：把 balance 里的数值和事件数据翻译成可读的文字和表格。
 * 游戏内帮助页、事件弹窗的「选项效果」、tools/docs.js 生成的文档表格都用这里，保证三处说的是同一套数字。
 * 文字来自语言包（t），数字格式来自 format.js（F），本文件不写死任何文案。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.MallRules = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const MOD_KEYS = {
    traffic: 'fx.mod.traffic',
    sales: 'fx.mod.sales',
    rent: 'fx.mod.rent',
    parking: 'fx.mod.parking',
    energy: 'fx.mod.energy',
    hazard: 'fx.mod.hazard',
    inspect: 'fx.mod.inspect',
    eventChance: 'fx.mod.eventChance'
  };

  /**
   * @param {object} B balance
   * @param {object} PARAM_DOCS balance.js 里的文档化参数表
   * @param {object} Events events.js
   */
  function create(B, PARAM_DOCS, Events) {
    /**
     * 一组效果 → 文字列表（不含 chance 分支本身）。
     * @param {object} fx 选项数据（见 balance.events.*.options）
     * @param {Function} t 语言包函数
     * @param {object} F format.js 实例
     */
    function effectTexts(fx, t, F) {
      const out = [];
      if (fx.cash) {
        if (fx.cash < 0) out.push(t(fx.insured ? 'fx.costInsured' : 'fx.cost', { v: F.money(-fx.cash) }));
        else out.push(t('fx.gain', { v: F.money(fx.cash) }));
      }
      for (const k of ['rep', 'clean', 'security', 'service']) {
        if (fx[k]) out.push(t('fx.' + k, { v: F.signed(fx[k], 0) }));
      }
      if (fx.sat) out.push(t('fx.sat', { v: F.signed(fx.sat, 0) }));
      if (fx.ctxSat) out.push(t('fx.ctxSat', { v: F.signed(fx.ctxSat, 0) }));
      if (fx.equip) {
        for (const id of Object.keys(fx.equip)) {
          out.push(t('fx.equip', { equip: t('equip.' + id), v: F.signed(fx.equip[id], 0) }));
        }
      }
      if (fx.mods) {
        for (const md of fx.mods) {
          const [type, value, months, target] = md;
          const params = { months, v: type === 'inspect' ? F.signed(value, 0) : F.pctSigned(value, 0) };
          let key = MOD_KEYS[type];
          if (type === 'rent' || type === 'sales') key += target === 'ctx' ? '.ctx' : '.all';
          if (type === 'eventChance') params.event = t('event.' + target + '.title');
          out.push(t(key, params));
        }
      }
      if (fx.competition) out.push(t('fx.competition', { v: F.pctSigned(fx.competition, 0) }));
      if (fx.energyPrice) out.push(t('fx.energyPrice', { v: F.pctSigned(fx.energyPrice, 0) }));
      if (fx.retrofit) out.push(t('fx.retrofit', { v: F.pct(B.energy.retrofitSaving, 0) }));
      if (fx.vacate) out.push(t('fx.vacate.' + fx.vacate));
      if (fx.staff) out.push(t('fx.staff', { v: F.signed(fx.staff, 0) }));
      if (fx.salary) out.push(t('fx.salary', { v: F.pctSigned(fx.salary, 0) }));
      if (fx.popup) out.push(t('fx.popup', { months: fx.popup }));
      if (fx.prospect) out.push(t('fx.prospect', { n: fx.prospect }));
      if (fx.followUp) out.push(t('fx.followUp', { event: t('event.' + fx.followUp + '.title') }));
      if (fx.incident) out.push(t('fx.incident', { n: fx.incident }));
      return out;
    }

    /** 选项的完整说明：直接效果 + 概率分支 */
    function optionTexts(fx, t, F) {
      const out = effectTexts(fx, t, F);
      if (fx.chance) {
        const then = effectTexts(fx.chance.then || {}, t, F);
        const els = fx.chance.else ? effectTexts(fx.chance.else, t, F) : [];
        out.push(
          t('fx.chance', {
            p: F.pct(fx.chance.p, 0),
            then: then.length ? then.join(t('fx.sep')) : t('fx.nothing')
          }) + (els.length ? t('fx.otherwise', { else: els.join(t('fx.sep')) }) : '')
        );
      }
      if (!out.length) out.push(t('fx.nothing'));
      return out;
    }

    /** 选项的前置条件文字；没有条件返回 null */
    function requiresText(opt, t) {
      const r = opt.requires;
      const parts = [];
      if (r) {
        if (r.clean !== undefined) parts.push(t('req.clean', { v: r.clean }));
        if (r.security !== undefined) parts.push(t('req.security', { v: r.security }));
        if (r.equip)
          for (const id of Object.keys(r.equip))
            parts.push(t('req.equip', { equip: t('equip.' + id), v: r.equip[id] }));
        if (r.noRetrofit) parts.push(t('req.noRetrofit'));
      }
      if (opt.popup) parts.push(t('req.vacant'));
      return parts.length ? parts.join(t('fx.sep')) : null;
    }

    /** 事件表：标题、好坏、触发条件与概率、冷却、每局上限、选项 */
    function eventRows(t, F) {
      return Events.LIST.map((def) => {
        const P = B.events[def.id];
        const docParams = def.doc ? def.doc(P, B) : {};
        return {
          id: def.id,
          kind: P.kind,
          special: !!P.special,
          title: t('event.' + def.id + '.title'),
          desc: t('event.' + def.id + '.desc'),
          trigger: t('event.' + def.id + '.trigger', docParams),
          cooldown: P.cooldown || 0,
          max: P.max || 0,
          options: P.options.map((opt) => ({
            id: opt.id,
            label: t('event.' + def.id + '.opt.' + opt.id),
            effects: optionTexts(opt, t, F),
            requires: requiresText(opt, t)
          }))
        };
      });
    }

    function getPath(obj, path) {
      return String(path)
        .split('.')
        .reduce((o, k) => (o === null || o === undefined ? undefined : o[k]), obj);
    }

    function formatValue(v, unit, F) {
      switch (unit) {
        case 'yuan':
          return F.money(v);
        case 'yuanPerM2':
          return F.money(v);
        case 'prob':
          return F.pct(v, 2);
        case 'visitors':
          return F.int(v);
        default:
          return F.num(v, 3);
      }
    }

    /** 通用参数表（按 PARAM_DOCS 的分组） */
    function paramRows(t, F) {
      return PARAM_DOCS.map((g) => ({
        group: g.group,
        title: t('paramGroup.' + g.group),
        items: g.items.map((it) => {
          const v = getPath(B, it.path);
          return {
            path: it.path,
            label: t('param.' + it.path),
            value: formatValue(v, it.unit, F),
            range: formatValue(it.range[0], it.unit, F) + ' ~ ' + formatValue(it.range[1], it.unit, F),
            unit: t('unit.' + it.unit),
            raw: v,
            inRange: v >= it.range[0] && v <= it.range[1]
          };
        })
      }));
    }

    return { effectTexts, optionTexts, requiresText, eventRows, paramRows, getPath, formatValue };
  }

  return { create };
});
