/* 商场物业经营模拟 · 手写 SVG 折线图（不依赖任何图表库）。颜色用 CSS 类，深浅主题自动跟随。 */
(function (root) {
  'use strict';

  const Mall = (root.Mall = root.Mall || {});
  const UI = (Mall.UI = Mall.UI || {});

  const esc = (s) => UI.escapeHtml(s);

  /** 给定区间挑「好看」的刻度（1、2、5 × 10^n） */
  function niceTicks(min, max, count) {
    if (!(max > min)) {
      max = min + 1;
    }
    const span = max - min;
    const step0 = span / Math.max(1, count);
    const mag = Math.pow(10, Math.floor(Math.log10(step0)));
    const norm = step0 / mag;
    const step = (norm >= 5 ? 10 : norm >= 2 ? 5 : norm >= 1 ? 2 : 1) * mag;
    const lo = Math.floor(min / step) * step;
    const hi = Math.ceil(max / step) * step;
    const ticks = [];
    for (let v = lo; v <= hi + step * 0.001; v += step) ticks.push(Math.round(v / step) * step);
    return { lo, hi, ticks };
  }

  /**
   * 折线图。
   * @param {{title:string, months:number[], series:{name:string, cls:string, values:number[]}[],
   *          format:(v:number)=>string, yMin?:number, yMax?:number, height?:number, zero?:boolean}} o
   * @returns {string} 图（figure，含图例）
   */
  function lineChart(o) {
    const W = 560;
    const H = o.height || 220;
    const pad = { l: 56, r: 14, t: 12, b: 26 };
    const months = o.months;
    const all = [];
    for (const s of o.series) for (const v of s.values) if (Number.isFinite(v)) all.push(v);
    if (!months.length || !all.length) {
      return '<div class="chart-empty">' + esc(UI.t('chart.empty')) + '</div>';
    }
    let min = o.yMin !== undefined ? o.yMin : Math.min(...all);
    let max = o.yMax !== undefined ? o.yMax : Math.max(...all);
    if (o.zero) {
      min = Math.min(0, min);
      max = Math.max(0, max);
    }
    if (min === max) {
      min -= 1;
      max += 1;
    }
    const nt = niceTicks(min, max, 4);
    const lo = o.yMin !== undefined ? o.yMin : nt.lo;
    const hi = o.yMax !== undefined ? o.yMax : nt.hi;
    const ticks = nt.ticks.filter((v) => v >= lo - 1e-9 && v <= hi + 1e-9);
    const n = months.length;
    const x = (i) => pad.l + (n === 1 ? (W - pad.l - pad.r) / 2 : (i * (W - pad.l - pad.r)) / (n - 1));
    const y = (v) => pad.t + ((hi - v) * (H - pad.t - pad.b)) / (hi - lo || 1);
    let svg =
      '<svg class="chart" viewBox="0 0 ' +
      W +
      ' ' +
      H +
      '" role="img" aria-label="' +
      esc(UI.t('chart.aria', { title: o.title, n })) +
      '"><title>' +
      esc(o.title) +
      '</title>';
    for (const tv of ticks) {
      const yy = y(tv).toFixed(1);
      svg +=
        '<line class="grid' +
        (tv === 0 ? ' zero' : '') +
        '" x1="' +
        pad.l +
        '" x2="' +
        (W - pad.r) +
        '" y1="' +
        yy +
        '" y2="' +
        yy +
        '"/>';
      svg +=
        '<text class="tick" x="' +
        (pad.l - 6) +
        '" y="' +
        yy +
        '" dy="0.32em" text-anchor="end">' +
        esc(o.format(tv)) +
        '</text>';
    }
    const every = Math.max(1, Math.ceil(n / 9));
    months.forEach((m, i) => {
      if (i % every === 0 || i === n - 1) {
        svg +=
          '<text class="tick" x="' +
          x(i).toFixed(1) +
          '" y="' +
          (H - 8) +
          '" text-anchor="middle">' +
          esc(m) +
          '</text>';
      }
    });
    for (const s of o.series) {
      const pts = s.values
        .map((v, i) => (Number.isFinite(v) ? x(i).toFixed(1) + ',' + y(v).toFixed(1) : null))
        .filter(Boolean);
      if (!pts.length) continue;
      svg += '<polyline class="line ' + esc(s.cls) + '" points="' + pts.join(' ') + '"/>';
      const last = pts[pts.length - 1].split(',');
      svg += '<circle class="dot ' + esc(s.cls) + '" cx="' + last[0] + '" cy="' + last[1] + '" r="3.5"/>';
    }
    svg += '</svg>';
    const legend = o.series
      .map((s) => {
        const lastV = s.values.length ? s.values[s.values.length - 1] : NaN;
        return (
          '<span class="legend-item"><span class="swatch ' +
          esc(s.cls) +
          '"></span>' +
          esc(s.name) +
          (Number.isFinite(lastV) ? ' <b>' + esc(o.format(lastV)) + '</b>' : '') +
          '</span>'
        );
      })
      .join('');
    return '<figure class="chart-fig">' + svg + '<figcaption class="legend">' + legend + '</figcaption></figure>';
  }

  /**
   * 边际递减曲线：x = 投入，y = 客流提升；标出当前投入的点。
   * @param {{title:string, maxSpend:number, fn:(x:number)=>number, current:number, cls:string, formatX:Function, formatY:Function}} o
   */
  function curveChart(o) {
    const W = 260;
    const H = 120;
    const pad = { l: 40, r: 10, t: 10, b: 22 };
    const N = 40;
    const ys = [];
    for (let i = 0; i <= N; i++) ys.push(o.fn((o.maxSpend * i) / N));
    const hi = Math.max(0.01, ...ys) * 1.1;
    const x = (v) => pad.l + (v / o.maxSpend) * (W - pad.l - pad.r);
    const y = (v) => pad.t + (1 - v / hi) * (H - pad.t - pad.b);
    const pts = ys.map((v, i) => x((o.maxSpend * i) / N).toFixed(1) + ',' + y(v).toFixed(1)).join(' ');
    const cx = x(Math.min(o.maxSpend, o.current));
    const cy = y(o.fn(Math.min(o.maxSpend, o.current)));
    return (
      '<svg class="chart curve" viewBox="0 0 ' +
      W +
      ' ' +
      H +
      '" role="img" aria-label="' +
      esc(o.title) +
      '"><title>' +
      esc(o.title) +
      '</title>' +
      '<line class="grid" x1="' +
      pad.l +
      '" x2="' +
      (W - pad.r) +
      '" y1="' +
      y(0) +
      '" y2="' +
      y(0) +
      '"/>' +
      '<text class="tick" x="' +
      (pad.l - 4) +
      '" y="' +
      y(hi / 1.1) +
      '" dy="0.32em" text-anchor="end">' +
      esc(o.formatY(hi / 1.1)) +
      '</text>' +
      '<text class="tick" x="' +
      (pad.l - 4) +
      '" y="' +
      y(0) +
      '" dy="0.32em" text-anchor="end">0</text>' +
      '<text class="tick" x="' +
      x(0) +
      '" y="' +
      (H - 6) +
      '" text-anchor="start">0</text>' +
      '<text class="tick" x="' +
      x(o.maxSpend) +
      '" y="' +
      (H - 6) +
      '" text-anchor="end">' +
      esc(o.formatX(o.maxSpend)) +
      '</text>' +
      '<polyline class="line ' +
      esc(o.cls) +
      '" points="' +
      pts +
      '"/>' +
      '<line class="marker" x1="' +
      cx.toFixed(1) +
      '" x2="' +
      cx.toFixed(1) +
      '" y1="' +
      y(0) +
      '" y2="' +
      cy.toFixed(1) +
      '"/>' +
      '<circle class="dot ' +
      esc(o.cls) +
      '" cx="' +
      cx.toFixed(1) +
      '" cy="' +
      cy.toFixed(1) +
      '" r="4"/>' +
      '</svg>'
    );
  }

  /** 迷你走势线（仪表盘卡片用） */
  function sparkline(values, cls) {
    const vals = values.filter((v) => Number.isFinite(v));
    if (vals.length < 2) return '';
    const W = 120;
    const H = 32;
    const min = Math.min(...vals);
    const max = Math.max(...vals);
    const span = max - min || 1;
    const pts = vals
      .map((v, i) => ((i * W) / (vals.length - 1)).toFixed(1) + ',' + (H - 3 - ((v - min) / span) * (H - 6)).toFixed(1))
      .join(' ');
    return (
      '<svg class="spark" viewBox="0 0 ' +
      W +
      ' ' +
      H +
      '" aria-hidden="true" focusable="false"><polyline class="line ' +
      esc(cls) +
      '" points="' +
      pts +
      '"/></svg>'
    );
  }

  Object.assign(UI, { lineChart, curveChart, sparkline, niceTicks });
})(typeof self !== 'undefined' ? self : this);
