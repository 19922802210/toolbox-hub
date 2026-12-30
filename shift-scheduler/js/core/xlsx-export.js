/* Excel 导出（UMD）：内容用 SheetJS 生成；班次颜色等样式用 SheetJS 自带的 CFB（ZIP）工具补进 styles.xml。
 * 为什么要补：SheetJS 社区版写文件时忽略单元格样式（.s），而排班表需要按班次着色、表头加粗、周末高亮。
 * 做法：先让 SheetJS 写出标准 xlsx，再解开 ZIP，追加字体 / 填充 / 边框 / 单元格格式，给对应单元格加 s 属性，
 * 同时加上冻结窗格和「A4 横向」打印设置，最后用同一个 CFB 工具重新打包。只改 XML 属性，不改单元格内容。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports)
    module.exports = factory(
      require('./time.js'),
      require('./model.js'),
      require('./score.js'),
      require('./validator.js'),
      require('./describe.js')
    );
  else
    root.ShiftXlsx = factory(root.ShiftTime, root.ShiftModel, root.ShiftScore, root.ShiftValidator, root.ShiftDescribe);
})(typeof self !== 'undefined' ? self : this, function (T, M, Score, V, Desc) {
  'use strict';

  const FIXED = {
    title: { bold: true, size: 14 },
    section: { bold: true, size: 12 },
    header: { bold: true, fill: 'E5E7EB', border: true, center: true },
    headerWeekend: { bold: true, fill: 'FDE68A', border: true, center: true },
    headerHoliday: { bold: true, fill: 'FCA5A5', border: true, center: true },
    name: { bold: true, border: true },
    cell: { border: true, center: true },
    off: { border: true, center: true, color: '9CA3AF' },
    leave: { border: true, center: true, fill: 'E5E7EB', color: '6B7280' },
    bad: { border: true, center: true, fill: 'FECACA', bold: true },
    ok: { border: true, center: true, fill: 'D1FAE5' },
    wrap: { wrap: true },
    plain: {}
  };

  /** 班次颜色与白色混合，得到浅色底（黑字可读） */
  function tint(hex, ratio) {
    const h = String(hex || '#999999').replace('#', '');
    const r = parseInt(h.slice(0, 2), 16);
    const g = parseInt(h.slice(2, 4), 16);
    const b = parseInt(h.slice(4, 6), 16);
    const mix = (c) =>
      Math.round(c * ratio + 255 * (1 - ratio))
        .toString(16)
        .padStart(2, '0');
    return (mix(r) + mix(g) + mix(b)).toUpperCase();
  }

  function colName(c) {
    let s = '';
    let n = c + 1;
    while (n > 0) {
      const m = (n - 1) % 26;
      s = String.fromCharCode(65 + m) + s;
      n = Math.floor((n - 1) / 26);
    }
    return s;
  }
  function addr(r, c) {
    return colName(c) + (r + 1);
  }

  function sheetName(s) {
    return (
      String(s)
        .replace(/[\\/?*[\]:]/g, '_')
        .slice(0, 31) || 'Sheet'
    );
  }

  /**
   * 生成全部工作表的内容（二维数组 + 样式表），不依赖 SheetJS，便于单测核对。
   * @param {object} project 已规范化的项目
   * @param {Uint16Array} masks 与项目对齐的排班
   * @param {object} i18n 翻译器
   * @param {{diagnosis?: object, plan?: object, exportedAt?: string}} [extra]
   * @returns {Array<{name: string, aoa: Array<Array<*>>, styles: Object<string, string>, cols: number[], merges: object[], freeze?: {x: number, y: number}, landscape?: boolean}>}
   */
  function buildSheets(project, masks, i18n, extra) {
    const ex = extra || {};
    const t = i18n.t;
    const desc = Desc.createDescriber(project, i18n);
    const inst = M.compile(project, { ignoreLocks: true });
    const dates = inst.dates;
    const D = inst.D;
    const S = inst.S;
    const stats = Score.statistics(project, inst, masks);
    const score = Score.evaluate(inst, masks, project.weights);
    const violations = V.validate(project, masks);
    const skillName = (id) => desc.skillName(id);
    const title = [project.meta.org, project.meta.name].filter(Boolean).join(' · ') || t('app.title');
    const periodText = i18n.fmtDate(dates[0], 'long') + ' ~ ' + i18n.fmtDate(dates[D - 1], 'long');
    const sheets = [];

    // ---- 1. 排班表 ----
    {
      const aoa = [];
      const styles = {};
      const lastCol = 2 + D + 3;
      aoa.push([t('xlsx.scheduleTitle', { title, period: periodText })]);
      styles[addr(0, 0)] = 'title';
      const h1 = [t('xlsx.col.name'), t('xlsx.col.skills')];
      const h2 = ['', ''];
      dates.forEach((d, i) => {
        h1.push(i18n.fmtDate(d, 'md'));
        const type = inst.dayType[i];
        h2.push(i18n.weekday(T.weekday(d)) + (type === 2 ? t('xlsx.holidayMark') : ''));
        const st = type === 2 ? 'headerHoliday' : type === 1 ? 'headerWeekend' : 'header';
        styles[addr(1, 2 + i)] = st;
        styles[addr(2, 2 + i)] = st;
      });
      h1.push(t('xlsx.col.total'), t('xlsx.col.nights'), t('xlsx.col.weekends'), t('xlsx.col.hours'));
      h2.push('', '', '', '');
      aoa.push(h1, h2);
      for (let c = 0; c < 2; c++) {
        styles[addr(1, c)] = 'header';
        styles[addr(2, c)] = 'header';
      }
      for (let c = 2 + D; c < 2 + D + 4; c++) {
        styles[addr(1, c)] = 'header';
        styles[addr(2, c)] = 'header';
      }
      const cellViol = V.cellSet(violations);
      project.people.forEach((per, p) => {
        const r = aoa.length;
        const row = [per.name, per.skills.map(skillName).join(' ')];
        styles[addr(r, 0)] = 'name';
        styles[addr(r, 1)] = 'cell';
        for (let d = 0; d < D; d++) {
          const m = masks[p * D + d];
          const a = addr(r, 2 + d);
          if (m) {
            const ids = [];
            for (let s = 0; s < S; s++) if (m & (1 << s)) ids.push(s);
            row.push(ids.map((s) => project.shifts[s].code).join('+'));
            styles[a] = cellViol.has(p + ',' + d) ? 'bad' : 'shift:' + project.shifts[ids[0]].id;
          } else if (project.rules.leave.on && per.leave.includes(dates[d])) {
            row.push(t('cell.leaveShort'));
            styles[a] = 'leave';
          } else {
            row.push(t('cell.offShort'));
            styles[a] = 'off';
          }
        }
        const st = stats.people[p];
        row.push(st.total, st.nights, st.weekends, st.hours);
        for (let c = 2 + D; c < 2 + D + 4; c++) styles[addr(r, c)] = 'cell';
        aoa.push(row);
      });
      aoa.push([]);
      const secRow = aoa.length;
      aoa.push([t('xlsx.coverage')]);
      styles[addr(secRow, 0)] = 'section';
      project.shifts.forEach((sh, s) => {
        const rA = aoa.length;
        const rowA = [sh.name, t('xlsx.actual')];
        const rowN = [sh.name, t('xlsx.need')];
        for (let d = 0; d < D; d++) {
          const cv = stats.coverage[d][s];
          rowA.push(cv.count);
          rowN.push(cv.need);
          const bad = cv.count < cv.need || (project.rules.noOverstaff.on && cv.count > cv.need);
          styles[addr(rA, 2 + d)] = bad ? 'bad' : 'cell';
          styles[addr(rA + 1, 2 + d)] = 'cell';
        }
        styles[addr(rA, 0)] = 'shift:' + sh.id;
        styles[addr(rA + 1, 0)] = 'shift:' + sh.id;
        styles[addr(rA, 1)] = 'cell';
        styles[addr(rA + 1, 1)] = 'cell';
        aoa.push(rowA, rowN);
      });
      aoa.push([]);
      const legRow = aoa.length;
      aoa.push([t('xlsx.legend')]);
      styles[addr(legRow, 0)] = 'section';
      project.shifts.forEach((sh) => {
        const info = M.shiftInfo(sh);
        const r = aoa.length;
        aoa.push([
          sh.code,
          t('xlsx.legendLine', {
            name: sh.name,
            start: sh.start,
            end: sh.end,
            hours: T.hours(info.durMin),
            night: info.isNight ? t('shifts.nightYes') : ''
          })
        ]);
        styles[addr(r, 0)] = 'shift:' + sh.id;
      });
      const r2 = aoa.length;
      aoa.push([t('cell.offShort'), t('xlsx.offLegend')]);
      styles[addr(r2, 0)] = 'off';
      const r3 = aoa.length;
      aoa.push([t('cell.leaveShort'), t('xlsx.leaveLegend')]);
      styles[addr(r3, 0)] = 'leave';
      const cols = [10, 12].concat(new Array(D).fill(5)).concat([7, 7, 7, 8]);
      sheets.push({
        name: sheetName(t('xlsx.sheet.schedule')),
        aoa,
        styles,
        cols,
        merges: [{ s: { r: 0, c: 0 }, e: { r: 0, c: Math.min(lastCol, 20) } }],
        freeze: { x: 2, y: 3 },
        landscape: true
      });
    }

    // ---- 2. 统计 ----
    {
      const aoa = [];
      const styles = {};
      aoa.push([t('xlsx.statsTitle', { title })]);
      styles.A1 = 'title';
      aoa.push([]);
      aoa.push([t('xlsx.perPerson')]);
      styles[addr(2, 0)] = 'section';
      const head = [t('xlsx.col.name')]
        .concat(project.shifts.map((s) => s.name))
        .concat([
          t('xlsx.col.total'),
          t('xlsx.col.nights'),
          t('xlsx.col.weekends'),
          t('xlsx.col.hours'),
          t('xlsx.col.workDays'),
          t('xlsx.col.offDays'),
          t('xlsx.col.prefs')
        ]);
      const hr = aoa.length;
      aoa.push(head);
      head.forEach((_, c) => (styles[addr(hr, c)] = 'header'));
      for (const st of stats.people) {
        const r = aoa.length;
        const row = [st.name]
          .concat(st.byShift)
          .concat([
            st.total,
            st.nights,
            st.weekends,
            st.hours,
            st.workDays,
            st.offDays,
            st.prefTotal ? st.prefOk + '/' + st.prefTotal : '—'
          ]);
        aoa.push(row);
        styles[addr(r, 0)] = 'name';
        for (let c = 1; c < row.length; c++) styles[addr(r, c)] = 'cell';
      }
      aoa.push([]);
      const cr = aoa.length;
      aoa.push([t('xlsx.dailyCoverage')]);
      styles[addr(cr, 0)] = 'section';
      const head2 = [t('xlsx.col.date'), t('xlsx.col.weekday'), t('xlsx.col.dayType')];
      project.shifts.forEach((s) =>
        head2.push(t('xlsx.actualOf', { shift: s.name }), t('xlsx.needOf', { shift: s.name }))
      );
      head2.push(t('xlsx.col.status'));
      const hr2 = aoa.length;
      aoa.push(head2);
      head2.forEach((_, c) => (styles[addr(hr2, c)] = 'header'));
      for (let d = 0; d < D; d++) {
        const r = aoa.length;
        const row = [dates[d], i18n.weekday(T.weekday(dates[d])), t('dayType.' + M.DAY_TYPES[inst.dayType[d]])];
        let bad = 0;
        for (let s = 0; s < S; s++) {
          const cv = stats.coverage[d][s];
          row.push(cv.count, cv.need);
          if (cv.count < cv.need || (project.rules.noOverstaff.on && cv.count > cv.need)) bad++;
        }
        row.push(bad ? t('xlsx.statusBad', { n: bad }) : t('xlsx.statusOk'));
        aoa.push(row);
        for (let c = 0; c < row.length; c++) styles[addr(r, c)] = 'cell';
        styles[addr(r, row.length - 1)] = bad ? 'bad' : 'ok';
      }
      aoa.push([]);
      const sr = aoa.length;
      aoa.push([t('xlsx.scoreTitle', { total: score.total })]);
      styles[addr(sr, 0)] = 'section';
      const hr3 = aoa.length;
      aoa.push([
        t('xlsx.col.item'),
        t('xlsx.col.raw'),
        t('xlsx.col.weight'),
        t('xlsx.col.weighted'),
        t('xlsx.col.note')
      ]);
      for (let c = 0; c < 5; c++) styles[addr(hr3, c)] = 'header';
      for (const k of Score.PARTS) {
        const part = score.parts[k];
        const r = aoa.length;
        aoa.push([t('obj.' + k + '.title'), part.raw, part.weight, part.weighted, t('obj.' + k + '.desc')]);
        for (let c = 0; c < 4; c++) styles[addr(r, c)] = 'cell';
        styles[addr(r, 4)] = 'wrap';
      }
      const cols = [14].concat(new Array(Math.max(10, 3 + 2 * S)).fill(10));
      cols[4] = Math.max(cols[4], 12);
      sheets.push({ name: sheetName(t('xlsx.sheet.stats')), aoa, styles, cols, merges: [], freeze: { x: 1, y: 0 } });
    }

    // ---- 3. 规则与冲突说明 ----
    {
      const aoa = [];
      const styles = {};
      const sec = (text) => {
        aoa.push([]);
        styles[addr(aoa.length, 0)] = 'section';
        aoa.push([text]);
      };
      aoa.push([t('xlsx.rulesTitle', { title })]);
      styles.A1 = 'title';
      sec(t('xlsx.projectInfo'));
      const info = [
        [t('period.name'), project.meta.name],
        [t('period.org'), project.meta.org],
        [t('xlsx.period'), periodText],
        [t('xlsx.peopleCount'), project.people.length],
        [t('xlsx.shiftCount'), project.shifts.length],
        [t('xlsx.exportedAt'), ex.exportedAt || new Date().toISOString()]
      ];
      if (ex.plan && ex.plan.meta) {
        const pm = ex.plan.meta;
        info.push([
          t('xlsx.planInfo'),
          t('xlsx.planMeta', {
            seed: pm.seed,
            effort: t('solve.effort.' + (pm.effort || 'standard')),
            seconds: i18n.num((pm.elapsedMs || 0) / 1000, 1),
            iterations: pm.iterations || 0,
            edited: ex.plan.edited ? t('plan.edited') : ''
          })
        ]);
      }
      for (const row of info) aoa.push(row);
      sec(t('xlsx.hardRules'));
      for (const row of desc.ruleLines()) aoa.push(row);
      if (project.demand.skillRules.length) {
        sec(t('xlsx.skillRules'));
        for (const r of project.demand.skillRules) {
          aoa.push([
            r.shiftId === '*' ? t('demand.eachShift') : desc.shiftName(r.shiftId),
            t('xlsx.skillRuleLine', { min: r.min, skill: skillName(r.skillId), scope: t('scope.' + r.scope) })
          ]);
        }
      }
      sec(t('xlsx.softWeights'));
      for (const k of Score.PARTS) aoa.push([t('obj.' + k + '.title'), project.weights[k]]);
      sec(t('xlsx.violations'));
      if (!violations.length) aoa.push([t('xlsx.noViolations')]);
      for (const v of violations.slice(0, 500)) {
        const r = aoa.length;
        aoa.push([t('rule.' + v.rule), desc.violation(v)]);
        styles[addr(r, 0)] = 'bad';
      }
      const dg = ex.diagnosis;
      if (dg) {
        sec(t('xlsx.diagnosis'));
        if (dg.timedOut) aoa.push([t('diag.timedOut')]);
        for (const c of dg.checks || []) {
          aoa.push([t('diag.reason'), desc.check(c)]);
          for (const line of desc.groupsSummary(c.groups)) aoa.push(['', t('diag.related') + '：' + line.text]);
          for (const s of c.suggestions || [])
            aoa.push(['', t('diag.suggestion') + '：' + desc.suggestion(s) + '（' + desc.effect(s.effect) + '）']);
        }
        if (dg.mus) {
          aoa.push([t('diag.musTitle'), t('diag.musLead', { n: dg.mus.groups.length })]);
          for (const line of desc.groupsSummary(dg.mus.groups)) aoa.push(['', line.text]);
          for (const s of dg.mus.suggestions || [])
            aoa.push(['', t('diag.suggestion') + '：' + desc.suggestion(s) + '（' + desc.effect(s.effect) + '）']);
        }
        if (!dg.mus && !(dg.checks || []).length) aoa.push([t('diag.status.' + dg.status)]);
      } else {
        sec(t('xlsx.diagnosis'));
        aoa.push([t('xlsx.noDiagnosis')]);
      }
      sheets.push({ name: sheetName(t('xlsx.sheet.rules')), aoa, styles, cols: [26, 90], merges: [] });
    }

    // ---- 4. 人员与班次 ----
    {
      const aoa = [];
      const styles = {};
      aoa.push([t('xlsx.setupTitle', { title })]);
      styles.A1 = 'title';
      aoa.push([]);
      aoa.push([t('nav.shifts')]);
      styles.A3 = 'section';
      const sh = [
        t('shifts.name'),
        t('shifts.code'),
        t('shifts.start'),
        t('shifts.end'),
        t('xlsx.col.hours'),
        t('shifts.crosses'),
        t('shifts.night'),
        t('shifts.category'),
        t('shifts.color')
      ];
      const hr = aoa.length;
      aoa.push(sh);
      sh.forEach((_, c) => (styles[addr(hr, c)] = 'header'));
      for (const s of project.shifts) {
        const info = M.shiftInfo(s);
        const r = aoa.length;
        aoa.push([
          s.name,
          s.code,
          s.start,
          s.end,
          T.hours(info.durMin),
          info.crossesMidnight ? t('common.yes') : t('common.no'),
          info.isNight ? t('common.yes') : t('common.no'),
          s.category,
          s.color
        ]);
        styles[addr(r, 0)] = 'shift:' + s.id;
      }
      aoa.push([]);
      const pr = aoa.length;
      aoa.push([t('nav.people')]);
      styles[addr(pr, 0)] = 'section';
      const ph = [
        t('people.name'),
        t('people.skills'),
        t('people.minShifts'),
        t('people.maxShifts'),
        t('people.maxConsecutive'),
        t('people.maxNights'),
        t('people.dayOnly'),
        t('people.leave'),
        t('people.wantShifts'),
        t('people.avoidShifts'),
        t('people.wantDates'),
        t('people.avoidDates'),
        t('people.note')
      ];
      const hr2 = aoa.length;
      aoa.push(ph);
      ph.forEach((_, c) => (styles[addr(hr2, c)] = 'header'));
      const dl = (arr) => arr.join(' ');
      for (const p of project.people) {
        aoa.push([
          p.name,
          p.skills.map(skillName).join(' '),
          p.minShifts === null ? '' : p.minShifts,
          p.maxShifts === null ? '' : p.maxShifts,
          p.maxConsecutive === null ? '' : p.maxConsecutive,
          p.maxNights === null ? '' : p.maxNights,
          p.dayOnly ? t('common.yes') : '',
          dl(p.leave),
          p.wantShifts.map(desc.shiftName).join(' '),
          p.avoidShifts.map(desc.shiftName).join(' '),
          dl(p.wantDates),
          dl(p.avoidDates),
          p.note
        ]);
      }
      sheets.push({
        name: sheetName(t('xlsx.sheet.setup')),
        aoa,
        styles,
        cols: [12, 16, 8, 8, 10, 8, 8, 30, 14, 14, 24, 24, 20],
        merges: []
      });
    }
    return sheets;
  }

  /** 用 SheetJS 把 buildSheets 的结果变成工作簿对象 */
  function toWorkbook(XLSX, sheets) {
    const wb = XLSX.utils.book_new();
    for (const sh of sheets) {
      const ws = XLSX.utils.aoa_to_sheet(sh.aoa);
      ws['!cols'] = sh.cols.map((w) => ({ wch: w }));
      if (sh.merges && sh.merges.length) ws['!merges'] = sh.merges;
      ws['!margins'] = { left: 0.3, right: 0.3, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 };
      XLSX.utils.book_append_sheet(wb, ws, sh.name);
    }
    wb.Props = { Title: sheets[0] ? String(sheets[0].aoa[0][0] || '') : '', Author: 'shift-scheduler' };
    return wb;
  }

  function xmlEscape(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  /**
   * 生成追加样式所需的 XML 片段，返回 {fonts, fills, borders, xfs, index}。
   * index：样式键 → cellXfs 下标（在原有 xf 之后追加）。
   */
  function buildStyleParts(styleKeys, shiftColors, baseFonts, baseFills, baseBorders, baseXfs) {
    const fonts = [];
    const fills = [];
    const borders = [
      '<border><left style="thin"><color rgb="FFD1D5DB"/></left><right style="thin"><color rgb="FFD1D5DB"/></right><top style="thin"><color rgb="FFD1D5DB"/></top><bottom style="thin"><color rgb="FFD1D5DB"/></bottom><diagonal/></border>'
    ];
    const xfs = [];
    const fontIdx = new Map();
    const fillIdx = new Map();
    const index = {};
    const fontOf = (st) => {
      const key = (st.bold ? 'b' : '') + (st.size || 11) + (st.color || '');
      if (!fontIdx.has(key)) {
        fontIdx.set(key, baseFonts + fonts.length);
        fonts.push(
          '<font>' +
            (st.bold ? '<b/>' : '') +
            '<sz val="' +
            (st.size || 11) +
            '"/>' +
            (st.color ? '<color rgb="FF' + st.color + '"/>' : '<color theme="1"/>') +
            '<name val="Calibri"/><family val="2"/><scheme val="minor"/></font>'
        );
      }
      return fontIdx.get(key);
    };
    const fillOf = (hex) => {
      if (!hex) return 0;
      if (!fillIdx.has(hex)) {
        fillIdx.set(hex, baseFills + fills.length);
        fills.push(
          '<fill><patternFill patternType="solid"><fgColor rgb="FF' +
            hex +
            '"/><bgColor indexed="64"/></patternFill></fill>'
        );
      }
      return fillIdx.get(hex);
    };
    for (const key of styleKeys) {
      let st = FIXED[key];
      if (!st && key.startsWith('shift:')) {
        const color = shiftColors[key.slice(6)] || '#999999';
        st = { border: true, center: true, bold: true, fill: tint(color, 0.45) };
      }
      if (!st) continue;
      const f = fontOf(st);
      const fill = fillOf(st.fill);
      const b = st.border ? baseBorders : 0;
      const align =
        st.center || st.wrap
          ? '<alignment' +
            (st.center ? ' horizontal="center"' : '') +
            ' vertical="' +
            (st.wrap ? 'top' : 'center') +
            '"' +
            (st.wrap ? ' wrapText="1"' : '') +
            '/>'
          : '';
      index[key] = baseXfs + xfs.length;
      xfs.push(
        '<xf numFmtId="0" fontId="' +
          f +
          '" fillId="' +
          fill +
          '" borderId="' +
          b +
          '" xfId="0" applyFont="1"' +
          (fill ? ' applyFill="1"' : '') +
          (b ? ' applyBorder="1"' : '') +
          (align ? ' applyAlignment="1">' + align + '</xf>' : '/>')
      );
    }
    return { fonts, fills, borders, xfs, index };
  }

  function countOf(xml, tag) {
    const m = new RegExp('<' + tag + ' count="(\\d+)"').exec(xml);
    return m ? Number(m[1]) : 0;
  }

  /** 在 styles.xml 的某个集合末尾追加元素并更新 count */
  function appendTo(xml, tag, items) {
    if (!items.length) return xml;
    const re = new RegExp('<' + tag + ' count="(\\d+)"([^>]*)>([\\s\\S]*?)</' + tag + '>');
    return xml.replace(
      re,
      (m, n, attrs, body) =>
        '<' +
        tag +
        ' count="' +
        (Number(n) + items.length) +
        '"' +
        attrs +
        '>' +
        body +
        items.join('') +
        '</' +
        tag +
        '>'
    );
  }

  /**
   * 给 SheetJS 写出的 xlsx 加样式。
   * @param {object} XLSX SheetJS 全局对象（需要 XLSX.CFB）
   * @param {Uint8Array} data SheetJS 写出的 xlsx 字节
   * @param {object[]} sheets buildSheets 的结果（按顺序对应 sheet1.xml、sheet2.xml…）
   * @param {object} project
   * @returns {Uint8Array}
   */
  function patchStyles(XLSX, data, sheets, project) {
    const CFB = XLSX.CFB;
    const cfb = CFB.read(data, { type: 'array' });
    const dec = new TextDecoder('utf-8');
    const enc = new TextEncoder();
    const stEntry = CFB.find(cfb, '/xl/styles.xml');
    if (!stEntry) return data;
    let styles = dec.decode(stEntry.content);
    const keys = new Set();
    for (const sh of sheets) for (const k of Object.values(sh.styles)) keys.add(k);
    const shiftColors = {};
    for (const s of project.shifts) shiftColors[s.id] = s.color;
    const baseFonts = countOf(styles, 'fonts');
    const baseFills = countOf(styles, 'fills');
    const baseBorders = countOf(styles, 'borders');
    const baseXfs = countOf(styles, 'cellXfs');
    const parts = buildStyleParts([...keys], shiftColors, baseFonts, baseFills, baseBorders, baseXfs);
    styles = appendTo(styles, 'fonts', parts.fonts);
    styles = appendTo(styles, 'fills', parts.fills);
    styles = appendTo(styles, 'borders', parts.borders);
    styles = appendTo(styles, 'cellXfs', parts.xfs);
    stEntry.content = enc.encode(styles);

    sheets.forEach((sh, i) => {
      const entry = CFB.find(cfb, '/xl/worksheets/sheet' + (i + 1) + '.xml');
      if (!entry) return;
      let xml = dec.decode(entry.content);
      xml = xml.replace(/<c r="([A-Z]+\d+)"(?![^>]*\ss=")/g, (m, a) => {
        const k = sh.styles[a];
        return k !== undefined && parts.index[k] !== undefined ? '<c r="' + a + '" s="' + parts.index[k] + '"' : m;
      });
      if (sh.freeze && (sh.freeze.x || sh.freeze.y)) {
        const x = sh.freeze.x || 0;
        const y = sh.freeze.y || 0;
        const pane =
          '<pane' +
          (x ? ' xSplit="' + x + '"' : '') +
          (y ? ' ySplit="' + y + '"' : '') +
          ' topLeftCell="' +
          addr(y, x) +
          '" activePane="' +
          (x && y ? 'bottomRight' : x ? 'topRight' : 'bottomLeft') +
          '" state="frozen"/>';
        xml = xml.replace(
          /<sheetView workbookViewId="0"\s*\/>/,
          '<sheetView workbookViewId="0">' + pane + '</sheetView>'
        );
      }
      if (sh.landscape) {
        const setup = '<pageSetup paperSize="9" orientation="landscape"/>';
        if (/<pageMargins[^>]*\/>/.test(xml)) xml = xml.replace(/(<pageMargins[^>]*\/>)/, '$1' + setup);
        else if (xml.includes('<ignoredErrors')) xml = xml.replace('<ignoredErrors', setup + '<ignoredErrors');
        else xml = xml.replace('</worksheet>', setup + '</worksheet>');
      }
      entry.content = enc.encode(xml);
    });
    const out = CFB.write(cfb, { fileType: 'zip', type: 'array', compression: true });
    return out instanceof Uint8Array ? out : new Uint8Array(out);
  }

  /**
   * 生成完整的 xlsx 文件字节。
   * @returns {Uint8Array}
   */
  function writeXlsx(XLSX, project, masks, i18n, extra) {
    const sheets = buildSheets(project, masks, i18n, extra);
    const wb = toWorkbook(XLSX, sheets);
    const raw = XLSX.write(wb, { type: 'array', bookType: 'xlsx', compression: true });
    return patchStyles(XLSX, new Uint8Array(raw), sheets, project);
  }

  return { buildSheets, toWorkbook, patchStyles, writeXlsx, tint, addr, sheetName, xmlEscape };
});
