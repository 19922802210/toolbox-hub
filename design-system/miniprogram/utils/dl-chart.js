/**
 * 工具箱中枢设计系统 · 迷你图表（小程序）：趋势线（sparkline），输出 SVG 的 data URI，直接给 <image> 用。
 *
 *   const chart = require('../../utils/dl-chart');
 *   const uri = chart.sparklineUri([12, 18, 15, 22, 30, 28, 36], { color: '#FFFFFF', fill: true });
 *   <image class="spark" src="{{uri}}" mode="scaleToFill" />
 *
 * 纯函数，不依赖 wx，可以在 Node 里单测。颜色只能传色值（data URI 里用不了 CSS 变量），
 * 需要跟主题走时，在页面的 onDlThemeChange(theme) 里用 utils/dl-ui.js 的 color('primary', theme)
 * 取色并重新生成（behaviors/dl-theme.js 第一次同步和每次换主题都会调用它）。
 * 图片宽度不固定（width: 100%）时传 stretch: true，见 sparklineSvg。
 */

// 只取真正的数：null、空字符串、布尔值在 Number() 里会变成 0 / 1，图上会多出一个假的「跌到 0」，这里当成缺失值去掉
// Only real numbers: Number(null) / Number('') / Number(true) would turn missing values into 0 or 1.
function chartNumbers(values) {
  const out = [];
  for (const v of values || []) {
    if (v === null || v === '' || typeof v === 'boolean' || (typeof v === 'string' && !v.trim())) continue;
    const n = Number(v);
    if (isFinite(n)) out.push(n);
  }
  return out;
}
// 用循环求最小最大：Math.min.apply 在十几万个点时会超出调用栈
function chartRange(list) {
  let min = Infinity;
  let max = -Infinity;
  for (const v of list) {
    if (v < min) min = v;
    if (v > max) max = v;
  }
  return { min, max };
}

/**
 * 把一组数值换算成折线坐标。数值全部相同时画在中线；少于 2 个点时返回空数组。
 * null、空字符串、非数字按缺失值去掉（不当成 0）。
 * @param {number[]} values
 * @param {number} width
 * @param {number} height
 * @param {number} pad  上下留白，避免线条被裁掉
 * @returns {{x:number,y:number}[]}
 */
function points(values, width, height, pad) {
  const list = chartNumbers(values);
  if (list.length < 2) return [];
  const { min, max } = chartRange(list);
  const span = max - min;
  const step = width / (list.length - 1);
  return list.map((v, i) => ({
    x: +(i * step).toFixed(2),
    y: +(span === 0 ? height / 2 : pad + (1 - (v - min) / span) * (height - pad * 2)).toFixed(2)
  }));
}

/** 平滑曲线路径（相邻点之间用三次贝塞尔，控制点取水平中点，不会越过数据的上下界） */
function smoothPath(pts) {
  if (!pts.length) return '';
  let d = `M${pts[0].x},${pts[0].y}`;
  for (let i = 1; i < pts.length; i += 1) {
    const a = pts[i - 1];
    const b = pts[i];
    const mx = +((a.x + b.x) / 2).toFixed(2);
    d += ` C${mx},${a.y} ${mx},${b.y} ${b.x},${b.y}`;
  }
  return d;
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/** UTF-8 字符串转 base64（小程序里没有 btoa） */
function base64(str) {
  const bytes = [];
  for (let i = 0; i < str.length; i += 1) {
    let c = str.charCodeAt(i);
    if (c >= 0xd800 && c <= 0xdbff && i + 1 < str.length) {
      c = 0x10000 + ((c - 0xd800) << 10) + (str.charCodeAt((i += 1)) - 0xdc00);
    }
    if (c < 0x80) bytes.push(c);
    else if (c < 0x800) bytes.push(0xc0 | (c >> 6), 0x80 | (c & 63));
    else if (c < 0x10000) bytes.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    else bytes.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
  }
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | ((bytes[i + 1] || 0) << 8) | (bytes[i + 2] || 0);
    out +=
      B64[(n >> 18) & 63] +
      B64[(n >> 12) & 63] +
      (i + 1 < bytes.length ? B64[(n >> 6) & 63] : '=') +
      (i + 2 < bytes.length ? B64[n & 63] : '=');
  }
  return out;
}

function positive(v, fallback) {
  const n = Number(v);
  return isFinite(n) && n > 0 ? n : fallback;
}

/** 只允许 #rgb / #rrggbb / rgb() / rgba() 这类色值进 SVG，防止把奇怪的字符串拼进去 */
function safeColor(c, fallback) {
  const s = String(c || '').trim();
  return /^#[0-9a-f]{3,8}$/i.test(s) || /^rgba?\([\d\s.,%]+\)$/i.test(s) ? s : fallback;
}

/**
 * 生成趋势线 SVG 文本。
 * stretch：图片宽度不固定（比如 width: 100%）时打开，图形横向拉伸铺满、线宽保持不变；
 *          拉伸会把圆点压扁，所以这时默认不画末端圆点。
 * @param {number[]} values
 * @param {{width?:number,height?:number,color?:string,strokeWidth?:number,fill?:boolean,dot?:boolean,stretch?:boolean}} [opts]
 */
function sparklineSvg(values, opts) {
  const stretch = !!(opts && opts.stretch);
  const o = Object.assign(
    { width: 120, height: 36, color: '#FF7A24', strokeWidth: 2, fill: true, dot: !stretch },
    opts
  );
  // 尺寸也会拼进 SVG，只收正数
  o.width = positive(o.width, 120);
  o.height = positive(o.height, 36);
  o.strokeWidth = positive(o.strokeWidth, 2);
  const color = safeColor(o.color, '#FF7A24');
  const pad = o.strokeWidth + (o.dot ? 2 : 0);
  const keep = stretch ? ' vector-effect="non-scaling-stroke"' : '';
  const pts = points(values, o.width - pad, o.height, pad).map((p) => ({ x: +(p.x + pad / 2).toFixed(2), y: p.y }));
  let body = '';
  if (pts.length) {
    const line = smoothPath(pts);
    if (o.fill) {
      const last = pts[pts.length - 1];
      body +=
        `<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${color}" stop-opacity="0.32"/>` +
        `<stop offset="1" stop-color="${color}" stop-opacity="0"/></linearGradient></defs>` +
        `<path d="${line} L${last.x},${o.height} L${pts[0].x},${o.height} Z" fill="url(#g)"/>`;
    }
    body += `<path d="${line}" fill="none" stroke="${color}" stroke-width="${o.strokeWidth}" stroke-linecap="round" stroke-linejoin="round"${keep}/>`;
    if (o.dot) {
      const last = pts[pts.length - 1];
      body += `<circle cx="${last.x}" cy="${last.y}" r="${o.strokeWidth + 1}" fill="${color}"/>`;
    }
  }
  const ratio = stretch ? ' preserveAspectRatio="none"' : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${o.width}" height="${o.height}" viewBox="0 0 ${o.width} ${o.height}"${ratio}>${body}</svg>`;
}

function sparklineUri(values, opts) {
  return 'data:image/svg+xml;base64,' + base64(sparklineSvg(values, opts));
}

module.exports = { points, smoothPath, sparklineSvg, sparklineUri, base64, safeColor };
