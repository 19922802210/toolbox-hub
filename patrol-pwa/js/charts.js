/**
 * 自己实现的 SVG 图表：折线、柱状（分组 / 堆叠）、横向柱状、环形图、热力图，以及导出 PNG。
 * 数学部分在 js/core/chart-math.js（有单测）；这里只负责拼 SVG。
 * 颜色在渲染时从 CSS 变量读出来写成具体色值，所以导出的 PNG 和屏幕上一致。
 */
(function (root, factory) {
  root.PatrolCharts = factory(root.PatrolChartMath, root.PatrolUtil);
})(typeof self !== 'undefined' ? self : this, function (M, U) {
  'use strict';

  const FONT = 'system-ui, -apple-system, "Segoe UI", "PingFang SC", "Microsoft YaHei", "Noto Sans SC", sans-serif';
  const esc = U.escapeHtml;
  const r2 = M.r2;

  /** 从 CSS 变量读取配色 */
  function palette() {
    const cs = getComputedStyle(document.documentElement);
    const v = (n, d) => cs.getPropertyValue(n).trim() || d;
    return {
      text: v('--text', '#0f172a'),
      muted: v('--text-3', '#64748b'),
      grid: v('--chart-grid', '#e5e9f0'),
      surface: v('--surface', '#ffffff'),
      series: [1, 2, 3, 4, 5, 6].map((i) => v('--chart-' + i, '#0f766e')),
      ok: v('--ok', '#15803d'),
      warn: v('--warn', '#b45309'),
      danger: v('--danger', '#dc2626'),
      heatZero: v('--heat-zero', '#f1f5f9'),
      heatLow: v('--heat-low', '#fde7d9'),
      heatHigh: v('--heat-high', '#b91c1c')
    };
  }

  function open(w, h, label) {
    return (
      '<svg class="chart-svg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' +
      w +
      ' ' +
      h +
      '" width="' +
      w +
      '" height="' +
      h +
      '" role="img" aria-label="' +
      esc(label) +
      '" font-family="' +
      esc(FONT) +
      '" font-size="12"><title>' +
      esc(label) +
      '</title>'
    );
  }

  function text(x, y, s, attrs) {
    return '<text x="' + r2(x) + '" y="' + r2(y) + '"' + (attrs || '') + '>' + esc(s) + '</text>';
  }

  function emptyChart(w, h, label, msg, c) {
    return open(w, h, label) + text(w / 2, h / 2, msg, ' text-anchor="middle" fill="' + c.muted + '"') + '</svg>';
  }

  /** 纵轴网格与刻度文字 */
  function yAxis(ticks, y, x0, x1, fmt, c) {
    let s = '';
    for (const t of ticks.ticks) {
      const yy = r2(y(t));
      s +=
        '<line x1="' +
        x0 +
        '" x2="' +
        x1 +
        '" y1="' +
        yy +
        '" y2="' +
        yy +
        '" stroke="' +
        c.grid +
        '" stroke-width="1"/>';
      s += text(x0 - 6, yy + 4, fmt(t), ' text-anchor="end" fill="' + c.muted + '"');
    }
    return s;
  }

  /** 横轴分类标签（太密时隔几个显示一个） */
  function xLabels(labels, xc, y, plotW, c) {
    const longest = labels.reduce((m, l) => Math.max(m, M.textWidth(l.text, 11)), 0);
    const every = M.labelEvery(labels.length, plotW, Math.min(longest, 64));
    let s = '';
    labels.forEach((l, i) => {
      if (i % every !== 0 && i !== labels.length - 1) return;
      s += text(
        xc(l.key),
        y,
        M.truncate(l.text, Math.max(28, (plotW / labels.length) * every - 4), 11),
        ' text-anchor="middle" font-size="11" fill="' + c.muted + '"'
      );
    });
    return s;
  }

  function hasData(values) {
    return values.some((v) => v != null && isFinite(v) && v !== 0);
  }

  /**
   * 折线图。
   * @param {{width:number, height:number, label:string, empty:string, labels:{key:string,text:string}[],
   *   series:{name:string, values:(number|null)[], color?:string}[], yMax?:number, yFormat?:function, valueFormat?:function}} o
   */
  function line(o) {
    const c = o.colors || palette();
    const W = o.width;
    const H = o.height;
    const all = o.series.flatMap((s) => s.values);
    if (!hasData(all) && !all.some((v) => v === 0)) return emptyChart(W, H, o.label, o.empty, c);
    const pad = { l: 48, r: 16, t: 14, b: 30 };
    const fmt = o.yFormat || ((v) => String(v));
    const vfmt = o.valueFormat || fmt;
    const max = o.yMax != null ? o.yMax : Math.max(0, ...all.filter((v) => v != null && isFinite(v)));
    const ticks = M.niceTicks(0, max, 4);
    const y = M.linear([ticks.min, ticks.max], [H - pad.b, pad.t]);
    const band = M.band(
      o.labels.map((l) => l.key),
      [pad.l, W - pad.r],
      { paddingInner: 0, paddingOuter: 0 }
    );
    const xc = (k) => band.center(k);
    let s = open(W, H, o.label) + yAxis(ticks, y, pad.l, W - pad.r, fmt, c);
    s += xLabels(o.labels, xc, H - 10, W - pad.l - pad.r, c);
    o.series.forEach((ser, si) => {
      const color = ser.color || c.series[si % c.series.length];
      const pts = o.labels.map((l, i) => ({ x: xc(l.key), y: ser.values[i] == null ? null : y(ser.values[i]) }));
      s +=
        '<path d="' +
        M.linePath(pts) +
        '" fill="none" stroke="' +
        color +
        '" stroke-width="2.25" stroke-linejoin="round" stroke-linecap="round"/>';
      const dot = o.labels.length <= 45;
      pts.forEach((p, i) => {
        if (p.y == null) return;
        s +=
          '<circle cx="' +
          r2(p.x) +
          '" cy="' +
          r2(p.y) +
          '" r="' +
          (dot ? 3.25 : 1.5) +
          '" fill="' +
          c.surface +
          '" stroke="' +
          color +
          '" stroke-width="2"><title>' +
          esc(o.labels[i].text + ' · ' + ser.name + '：' + vfmt(ser.values[i])) +
          '</title></circle>';
      });
    });
    return s + '</svg>';
  }

  /**
   * 柱状图：分组或堆叠。
   * @param {{width:number, height:number, label:string, empty:string, labels:{key:string,text:string}[],
   *   series:{name:string, values:number[], color?:string}[], stacked?:boolean, yFormat?:function}} o
   */
  function bars(o) {
    const c = o.colors || palette();
    const W = o.width;
    const H = o.height;
    const n = o.labels.length;
    const totals = o.labels.map((_, i) => o.series.reduce((sum, ser) => sum + (Number(ser.values[i]) || 0), 0));
    const maxVal = o.stacked ? Math.max(0, ...totals) : Math.max(0, ...o.series.flatMap((s) => s.values.map(Number)));
    if (!(maxVal > 0)) return emptyChart(W, H, o.label, o.empty, c);
    const pad = { l: 40, r: 12, t: 14, b: 30 };
    const fmt = o.yFormat || ((v) => String(v));
    const ticks = M.niceTicks(0, maxVal, 4);
    const y = M.linear([ticks.min, ticks.max], [H - pad.b, pad.t]);
    const band = M.band(
      o.labels.map((l) => l.key),
      [pad.l, W - pad.r],
      { paddingInner: n > 20 ? 0.15 : 0.3, paddingOuter: 0.15 }
    );
    let s = open(W, H, o.label) + yAxis(ticks, y, pad.l, W - pad.r, fmt, c);
    s += xLabels(o.labels, band.center, H - 10, W - pad.l - pad.r, c);
    o.labels.forEach((l, i) => {
      const x0 = band.x(l.key);
      let acc = 0;
      o.series.forEach((ser, si) => {
        const v = Number(ser.values[i]) || 0;
        const color = ser.color || c.series[si % c.series.length];
        let x;
        let w;
        let top;
        let bottom;
        if (o.stacked) {
          x = x0;
          w = band.bandwidth;
          bottom = y(acc);
          top = y(acc + v);
          acc += v;
        } else {
          w = band.bandwidth / o.series.length;
          x = x0 + w * si;
          bottom = y(0);
          top = y(v);
        }
        if (v <= 0) return;
        const h = Math.max(1, bottom - top);
        s +=
          '<rect x="' +
          r2(x) +
          '" y="' +
          r2(bottom - h) +
          '" width="' +
          r2(Math.max(1, w - (o.stacked ? 0 : 1))) +
          '" height="' +
          r2(h) +
          '" rx="' +
          (w > 8 ? 2 : 0) +
          '" fill="' +
          color +
          '"><title>' +
          esc(l.text + ' · ' + ser.name + '：' + fmt(v)) +
          '</title></rect>';
      });
    });
    return s + '</svg>';
  }

  /**
   * 横向柱状图（分布类，标签较长时用）。高度随条目数变化。
   * @param {{width:number, label:string, empty:string, items:{label:string, value:number, sub?:string}[], color?:string, valueFormat?:function}} o
   * @returns {string}
   */
  function hbars(o) {
    const c = o.colors || palette();
    const W = o.width;
    const rowH = 30;
    const items = o.items || [];
    if (!items.length || !hasData(items.map((i) => i.value))) return emptyChart(W, 120, o.label, o.empty, c);
    const H = items.length * rowH + 12;
    const labelW = Math.min(Math.round(W * 0.42), 200);
    const valueW = 44;
    const max = Math.max(...items.map((i) => i.value));
    const x = M.linear([0, max], [labelW + 8, W - valueW]);
    const fmt = o.valueFormat || ((v) => String(v));
    const color = o.color || c.series[0];
    let s = open(W, H, o.label);
    items.forEach((it, i) => {
      const y0 = 6 + i * rowH;
      const bw = Math.max(2, x(it.value) - x(0));
      s += text(
        labelW,
        y0 + rowH / 2 + 4,
        M.truncate(it.label, labelW - 4, 12),
        ' text-anchor="end" fill="' + c.text + '"'
      );
      s +=
        '<rect x="' +
        r2(x(0)) +
        '" y="' +
        r2(y0 + 6) +
        '" width="' +
        r2(bw) +
        '" height="' +
        (rowH - 12) +
        '" rx="3" fill="' +
        (it.other ? c.muted : color) +
        '"><title>' +
        esc(it.label + (it.sub ? '（' + it.sub + '）' : '') + '：' + fmt(it.value)) +
        '</title></rect>';
      s += text(x(0) + bw + 6, y0 + rowH / 2 + 4, fmt(it.value), ' fill="' + c.muted + '" font-weight="600"');
    });
    return s + '</svg>';
  }

  /**
   * 环形图 + 图例。
   * @param {{width:number, height:number, label:string, empty:string, items:{label:string, value:number, color?:string}[],
   *   centerLabel?:string, valueFormat?:function}} o
   */
  function donut(o) {
    const c = o.colors || palette();
    const W = o.width;
    const H = o.height;
    const items = (o.items || []).filter((i) => i.value > 0);
    if (!items.length) return emptyChart(W, H, o.label, o.empty, c);
    const total = items.reduce((s, i) => s + i.value, 0);
    const narrow = W < 360;
    const size = narrow ? Math.min(W, H) * 0.62 : Math.min(H - 16, W * 0.46);
    const R = size / 2;
    const cx = narrow ? W / 2 : 12 + R;
    const cy = narrow ? R + 8 : H / 2;
    const angles = M.pieAngles(items.map((i) => i.value));
    const fmt = o.valueFormat || ((v) => String(v));
    let s = open(W, H, o.label);
    items.forEach((it, i) => {
      const a = angles[i];
      const color = it.color || c.series[i % c.series.length];
      s +=
        '<path d="' +
        M.arcPath(cx, cy, R, R * 0.6, a.start, a.end) +
        '" fill="' +
        color +
        '" stroke="' +
        c.surface +
        '" stroke-width="2"><title>' +
        esc(it.label + '：' + fmt(it.value) + '（' + U.formatPercent(a.fraction) + '）') +
        '</title></path>';
    });
    s += text(cx, cy - 2, fmt(total), ' text-anchor="middle" font-size="20" font-weight="700" fill="' + c.text + '"');
    if (o.centerLabel)
      s += text(cx, cy + 16, o.centerLabel, ' text-anchor="middle" font-size="11" fill="' + c.muted + '"');
    // 图例
    const lx = narrow ? 12 : cx + R + 24;
    const lw = W - lx - 8;
    const rowH = 22;
    const ly0 = narrow ? cy + R + 18 : Math.max(10, cy - (items.length * rowH) / 2 + 12);
    items.forEach((it, i) => {
      const yy = ly0 + i * rowH;
      const color = it.color || c.series[i % c.series.length];
      s += '<rect x="' + r2(lx) + '" y="' + r2(yy - 10) + '" width="12" height="12" rx="3" fill="' + color + '"/>';
      const pct = U.formatPercent(angles[i].fraction, 0);
      s += text(lx + 18, yy, M.truncate(it.label, lw - 90, 12), ' fill="' + c.text + '"');
      s += text(lx + lw, yy, fmt(it.value) + ' · ' + pct, ' text-anchor="end" fill="' + c.muted + '"');
    });
    return s + '</svg>';
  }

  /** 环形图在窄屏时图例在下方，需要的高度 */
  function donutHeight(width, count) {
    return width < 360 ? Math.round(width * 0.62 + 30 + count * 22) : Math.max(200, count * 22 + 40);
  }

  /**
   * 热力图：行 = 星期，列 = 小时。
   * @param {{width:number, label:string, empty:string, rows:string[], values:number[][], max:number, legend?:[string,string]}} o
   */
  function heatmap(o) {
    const c = o.colors || palette();
    const W = o.width;
    const padL = 40;
    const padT = 22;
    const cols = 24;
    const cell = Math.max(8, Math.floor((W - padL - 8) / cols));
    const H = padT + o.rows.length * cell + 34;
    if (!(o.max > 0)) return emptyChart(W, 140, o.label, o.empty, c);
    let s = open(W, H, o.label);
    for (let h = 0; h < cols; h += cell < 14 ? 3 : 2) {
      s += text(
        padL + h * cell + cell / 2,
        padT - 8,
        String(h),
        ' text-anchor="middle" font-size="10" fill="' + c.muted + '"'
      );
    }
    o.rows.forEach((label, r) => {
      const y0 = padT + r * cell;
      s += text(padL - 6, y0 + cell / 2 + 4, label, ' text-anchor="end" font-size="11" fill="' + c.muted + '"');
      for (let h = 0; h < cols; h++) {
        const v = o.values[r][h];
        const fill = M.heatColor(v, o.max, c.heatLow, c.heatHigh, c.heatZero);
        s +=
          '<rect x="' +
          (padL + h * cell + 1) +
          '" y="' +
          (y0 + 1) +
          '" width="' +
          (cell - 2) +
          '" height="' +
          (cell - 2) +
          '" rx="2" fill="' +
          fill +
          '"><title>' +
          esc(label + ' ' + h + ':00 · ' + v) +
          '</title></rect>';
      }
    });
    // 图例：0 → 最大值
    const ly = padT + o.rows.length * cell + 14;
    const legend = o.legend || ['0', String(o.max)];
    s += text(padL, ly + 9, legend[0], ' font-size="10" fill="' + c.muted + '"');
    for (let i = 0; i < 6; i++) {
      const v = i === 0 ? 0 : (o.max * i) / 5;
      s +=
        '<rect x="' +
        (padL + 16 + i * 16) +
        '" y="' +
        ly +
        '" width="14" height="10" rx="2" fill="' +
        M.heatColor(v, o.max, c.heatLow, c.heatHigh, c.heatZero) +
        '"/>';
    }
    s += text(padL + 16 + 6 * 16 + 4, ly + 9, legend[1], ' font-size="10" fill="' + c.muted + '"');
    return s + '</svg>';
  }

  /**
   * 把图表 SVG 导出为 PNG（2 倍分辨率），上方加标题和副标题。
   * @param {SVGSVGElement} svgEl
   * @param {{title?:string, subtitle?:string, scale?:number}} [opts]
   * @returns {Promise<Blob>}
   */
  function toPng(svgEl, opts) {
    const o = opts || {};
    const c = palette();
    const vb = svgEl.viewBox && svgEl.viewBox.baseVal;
    const w = vb && vb.width ? vb.width : svgEl.clientWidth;
    const h = vb && vb.height ? vb.height : svgEl.clientHeight;
    const pad = 20;
    const head = o.title ? (o.subtitle ? 52 : 34) : 0;
    const W = Math.round(w + pad * 2);
    const H = Math.round(h + pad * 2 + head);
    const inner = new XMLSerializer()
      .serializeToString(svgEl)
      .replace(/^<svg/, '<svg x="' + pad + '" y="' + (pad + head) + '"');
    let xml =
      '<svg xmlns="http://www.w3.org/2000/svg" width="' +
      W +
      '" height="' +
      H +
      '" viewBox="0 0 ' +
      W +
      ' ' +
      H +
      '" font-family="' +
      esc(FONT) +
      '"><rect width="100%" height="100%" fill="' +
      c.surface +
      '"/>';
    if (o.title) xml += text(pad, pad + 16, o.title, ' font-size="16" font-weight="700" fill="' + c.text + '"');
    if (o.subtitle) xml += text(pad, pad + 36, o.subtitle, ' font-size="12" fill="' + c.muted + '"');
    xml += inner + '</svg>';
    const scale = o.scale || 2;
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = W * scale;
        canvas.height = H * scale;
        const ctx = canvas.getContext('2d');
        ctx.scale(scale, scale);
        ctx.drawImage(img, 0, 0, W, H);
        canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('png'))), 'image/png');
      };
      img.onerror = () => reject(new Error('svg'));
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml);
    });
  }

  return { FONT, palette, line, bars, hbars, donut, donutHeight, heatmap, toPng };
});
