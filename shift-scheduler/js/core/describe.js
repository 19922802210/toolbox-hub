/* 把诊断、违规、约束组、建议等结构化结果变成人能看懂的句子（UMD）
 * 界面、Excel 导出、命令行共用，保证三处说法一致。依赖翻译器（i18n.create 的返回值）。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports)
    module.exports = factory(require('./model.js'), require('./diagnose.js'), require('./time.js'));
  else root.ShiftDescribe = factory(root.ShiftModel, root.ShiftDiagnose, root.ShiftTime);
})(typeof self !== 'undefined' ? self : this, function (M, Dg, T) {
  'use strict';

  /**
   * @param {object} project 已规范化的项目
   * @param {{t: function, fmtDate: function, fmtRange: function, list: function, num: function}} i18n
   */
  function createDescriber(project, i18n) {
    const t = i18n.t;
    const people = new Map(project.people.map((p) => [p.id, p]));
    const shifts = new Map(project.shifts.map((s) => [s.id, s]));
    const skills = new Map(project.skills.map((k) => [k.id, k]));
    const personName = (pid) => (people.get(pid) || {}).name || pid;
    const shiftName = (sid) => (shifts.get(sid) || {}).name || sid;
    const skillName = (kid) => (skills.get(kid) || {}).name || kid;
    const date = (d) => i18n.fmtDate(d, 'short');
    const shiftList = (ids) =>
      ids && ids.length
        ? i18n.list(
            String(Array.isArray(ids) ? ids.join('+') : ids)
              .split('+')
              .filter(Boolean)
              .map(shiftName)
          )
        : t('cell.off');

    function group(gid) {
      const g = Dg.parseGroupId(gid);
      switch (g.kind) {
        case 'maxPerDay':
          return t('grp.maxPerDay', { value: project.rules.maxPerDay.value });
        case 'minRest':
          return t('grp.minRest', { value: project.rules.minRest.hours });
        case 'noOverstaff':
          return t('grp.noOverstaff');
        case 'consec':
        case 'nights':
        case 'minShifts':
        case 'maxShifts': {
          const per = people.get(g.pid);
          const lim = per ? M.personLimits(project, per) : {};
          const value = {
            consec: lim.maxConsecutive,
            nights: lim.maxNights,
            minShifts: lim.minShifts,
            maxShifts: lim.maxShifts
          }[g.kind];
          return t('grp.' + g.kind, { name: personName(g.pid), value });
        }
        case 'dayOnly':
          return t('grp.dayOnly', { name: personName(g.pid) });
        case 'leave':
          return t('grp.leave', { name: personName(g.pid), date: date(g.date) });
        case 'lock':
          return t('grp.lock', {
            name: personName(g.pid),
            date: date(g.date),
            value: shiftList(project.locks[g.pid + '|' + g.date])
          });
        case 'demand':
          return t('grp.demand', {
            date: date(g.date),
            shift: shiftName(g.sid),
            value: M.demandFor(project, g.date, g.sid)
          });
        case 'skill': {
          const r = project.demand.skillRules.find((x) => x.id === g.ruleId);
          return t('grp.skill', {
            date: date(g.date),
            shift: shiftName(g.sid),
            value: r ? r.min : '',
            skill: r ? skillName(r.skillId) : ''
          });
        }
        default:
          return gid;
      }
    }

    /** 把连续日期压成区间：[{from, to, value}] */
    function runs(items) {
      const sorted = items.slice().sort((a, b) => (a.date < b.date ? -1 : 1));
      const out = [];
      for (const it of sorted) {
        const last = out[out.length - 1];
        if (last && T.diffDays(last.to, it.date) === 1 && last.value === it.value) last.to = it.date;
        else out.push({ from: it.date, to: it.date, value: it.value });
      }
      return out;
    }

    /**
     * 约束组按类别汇总成几行文字（几十条需求时折叠成日期区间）。
     * @returns {Array<{kind: string, count: number, text: string}>}
     */
    function groupsSummary(ids) {
      const lines = [];
      for (const sec of Dg.summarizeGroups(ids)) {
        const k = sec.kind;
        if (k === 'demand') {
          const by = new Map();
          for (const g of sec.items) {
            if (!by.has(g.sid)) by.set(g.sid, []);
            by.get(g.sid).push({ date: g.date, value: M.demandFor(project, g.date, g.sid) });
          }
          for (const [sid, items] of by) {
            const parts = runs(items).map((r) =>
              t('sum.range', { range: i18n.fmtRange(r.from, r.to), value: r.value })
            );
            lines.push({
              kind: k,
              count: items.length,
              text: t('sum.demand', { shift: shiftName(sid), list: i18n.list(parts) })
            });
          }
        } else if (k === 'leave' || k === 'lock') {
          const by = new Map();
          for (const g of sec.items) {
            if (!by.has(g.pid)) by.set(g.pid, []);
            by.get(g.pid).push({ date: g.date, value: 0 });
          }
          for (const [pid, items] of by) {
            const parts = runs(items).map((r) => i18n.fmtRange(r.from, r.to));
            lines.push({
              kind: k,
              count: items.length,
              text: t('sum.' + k, { name: personName(pid), list: i18n.list(parts) })
            });
          }
        } else if (k === 'skill') {
          const by = new Map();
          for (const g of sec.items) {
            const key = g.sid + '|' + g.ruleId;
            if (!by.has(key)) by.set(key, { sid: g.sid, ruleId: g.ruleId, items: [] });
            by.get(key).items.push({ date: g.date, value: 0 });
          }
          for (const v of by.values()) {
            const r = project.demand.skillRules.find((x) => x.id === v.ruleId);
            const parts = runs(v.items).map((x) => i18n.fmtRange(x.from, x.to));
            lines.push({
              kind: k,
              count: v.items.length,
              text: t('sum.skill', {
                shift: shiftName(v.sid),
                skill: r ? skillName(r.skillId) : '',
                value: r ? r.min : '',
                list: i18n.list(parts)
              })
            });
          }
        } else {
          for (const g of sec.items) lines.push({ kind: k, count: 1, text: group(g.id) });
        }
      }
      return lines;
    }

    function blockerText(gid) {
      const g = Dg.parseGroupId(gid);
      return t('blk.' + g.kind, { name: personName(g.pid), date: g.date ? date(g.date) : '' });
    }

    function unavailText(list) {
      if (!list || !list.length) return '';
      return i18n.list(
        list.map((u) =>
          t('chk.because', {
            name: u.name,
            reasons: i18n.list(u.blockers.map((b) => t('blkShort.' + Dg.parseGroupId(b).kind)))
          })
        )
      );
    }

    function namesInParens(names) {
      return names && names.length ? t('chk.names', { names: i18n.list(names) }) : '';
    }

    /** 必要条件检查的说明句 */
    function check(c) {
      const p = c.params;
      const base = {
        date: p.date ? date(p.date) : '',
        nextDate: p.nextDate ? date(p.nextDate) : '',
        from: p.from ? date(p.from) : '',
        to: p.to ? date(p.to) : '',
        shift: p.sid ? shiftName(p.sid) : '',
        shifts: p.sids ? i18n.list(p.sids.map(shiftName)) : '',
        nextShifts: p.nextSids ? i18n.list(p.nextSids.map(shiftName)) : '',
        skill: p.skillId ? skillName(p.skillId) : '',
        name: p.name || (p.pid ? personName(p.pid) : ''),
        avail: namesInParens(p.availNames),
        unavail: unavailText(p.unavailable)
      };
      const params = Object.assign({}, p, base);
      let s = t('chk.' + c.type, params);
      if (base.unavail && ['shiftShort', 'dayShort', 'skillShort', 'skillDayShort', 'restGap'].includes(c.type))
        s += t('chk.unavailTail', { list: base.unavail });
      return s;
    }

    /** 放宽建议的说明句 */
    function suggestion(s) {
      const p = s.params || {};
      switch (s.type) {
        case 'lowerDemand':
        case 'raiseDemand':
          return t('sug.' + s.type, { date: date(p.date), shift: shiftName(p.sid), from: p.from, to: p.to });
        case 'unblock':
          return t('sug.unblock', { list: i18n.list((p.blockers || []).map(blockerText)) });
        case 'ruleChange':
          return t('sug.rule.' + p.rule + '.' + p.field, { from: p.from, to: p.to });
        case 'setNights':
        case 'setMax':
        case 'setMin':
        case 'setConsec':
          return p.from === undefined || p.from === null
            ? t('sug.' + s.type + 'To', { name: personName(p.pid), value: p.value })
            : t('sug.' + s.type, { name: personName(p.pid), from: p.from, value: p.value });
        case 'raiseMaxShifts':
        case 'raiseNights':
          return (
            t('sug.' + s.type, { count: p.count, add: p.add }) +
            t('chk.names', {
              names: i18n.list(s.patches.map((x) => t('sug.personValue', { name: personName(x.pid), value: x.value })))
            })
          );
        case 'allowNights':
          return t('sug.allowNights', { names: i18n.list((p.pids || []).map(personName)) });
        case 'skillExcept':
          return t('sug.skillExcept', { date: date(p.date), shift: shiftName(p.sid), skill: skillName(p.skillId) });
        case 'unlock':
          return t('sug.unlock', { name: personName(p.pid), date: date(p.date) });
        default:
          return s.type;
      }
    }

    function effect(e) {
      return t('effect.' + (e || 'unverified'));
    }

    /** 违规说明句 */
    function violation(v) {
      const p = v.params || {};
      return t('viol.' + v.rule, {
        name: v.pid ? personName(v.pid) : '',
        date: v.date ? date(v.date) : '',
        shift: v.sid ? shiftName(v.sid) : '',
        prevDate: p.prevDate ? date(p.prevDate) : '',
        prevShift: p.prevSid ? shiftName(p.prevSid) : '',
        nextShift: p.sid ? shiftName(p.sid) : '',
        from: p.from ? date(p.from) : '',
        to: p.to ? date(p.to) : '',
        count: p.count,
        limit: p.limit,
        need: p.need,
        min: p.min,
        gap: p.gapHours,
        skill: p.skillId ? skillName(p.skillId) : '',
        value: p.value !== undefined ? shiftList(p.value) : ''
      });
    }

    /** 规则清单（导出「规则与冲突说明」用）：[[名称, 状态/参数]] */
    function ruleLines() {
      const r = project.rules;
      const onOff = (x) => (x ? t('common.on') : t('common.off'));
      const dash = (v) => (v === null || v === undefined ? t('common.unlimited') : v);
      return [
        [
          t('rules.maxPerDay.title'),
          onOff(r.maxPerDay.on) + ' · ' + t('rules.maxPerDay.param', { value: r.maxPerDay.value })
        ],
        [t('rules.minRest.title'), onOff(r.minRest.on) + ' · ' + t('rules.minRest.param', { value: r.minRest.hours })],
        [
          t('rules.maxConsecutive.title'),
          onOff(r.maxConsecutive.on) + ' · ' + t('rules.maxConsecutive.param', { value: r.maxConsecutive.days })
        ],
        [
          t('rules.maxNights.title'),
          onOff(r.maxNights.on) + ' · ' + t('rules.maxNights.param', { value: dash(r.maxNights.value) })
        ],
        [
          t('rules.shiftBounds.title'),
          onOff(r.shiftBounds.on) +
            ' · ' +
            t('rules.shiftBounds.param', { min: dash(r.shiftBounds.min), max: dash(r.shiftBounds.max) })
        ],
        [t('rules.leave.title'), onOff(r.leave.on)],
        [t('rules.dayOnly.title'), onOff(r.dayOnly.on)],
        [t('rules.skills.title'), onOff(r.skills.on)],
        [t('rules.noOverstaff.title'), onOff(r.noOverstaff.on)]
      ];
    }

    return {
      group,
      groupsSummary,
      check,
      suggestion,
      effect,
      violation,
      ruleLines,
      personName,
      shiftName,
      skillName,
      shiftList
    };
  }

  return { createDescriber };
});
