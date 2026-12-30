/* 品牌设计生成器 · 一页品牌规范 brand-guide.html（纯逻辑，输出 HTML 字符串）
 * 生成的文件不含脚本、不引用任何外部资源（Logo 以 data URL 内嵌），带自己的 CSP，可离线打开和打印。
 * 文案通过 t(key, params) 传入，跟随界面语言。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(
      require('./util.js'),
      require('./color.js'),
      require('./fonts.js'),
      require('./palette.js')
    );
  } else {
    const BS = (root.BrandStudio = root.BrandStudio || {});
    BS.BrandGuide = factory(BS.Util, BS.Color, BS.Fonts, BS.Palette);
  }
})(typeof self !== 'undefined' ? self : this, function (Util, Color, Fonts, Palette) {
  'use strict';

  const esc = Util.escapeHtml;

  function svgDataUrl(svg) {
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(String(svg).replace(/^<\?xml[^>]*\?>\s*/, ''));
  }

  function badge(ok, label) {
    return '<span class="b ' + (ok ? 'ok' : 'no') + '">' + esc(label) + (ok ? ' ✓' : ' ✕') + '</span>';
  }

  const CSS = [
    '*{box-sizing:border-box}',
    'body{margin:0;background:#f6f7f9;color:#1f2937;font:15px/1.6 ' + Fonts.stackCss('hei').replace(/'/g, '"') + '}',
    'main{max-width:960px;margin:0 auto;padding:40px 24px 64px}',
    'header{display:flex;justify-content:space-between;align-items:flex-end;gap:16px;border-bottom:3px solid var(--brand);padding-bottom:16px;margin-bottom:32px}',
    'h1{font-size:34px;margin:0;line-height:1.2}',
    'h2{font-size:22px;margin:40px 0 12px}',
    'h3{font-size:16px;margin:20px 0 8px}',
    '.muted{color:#6b7280}',
    '.card{background:#fff;border:1px solid #e5e7eb;border-radius:14px;padding:20px;margin:12px 0}',
    '.logos{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px}',
    '.logos figure{margin:0;border-radius:12px;border:1px solid #e5e7eb;display:flex;flex-direction:column;align-items:center;justify-content:center;min-height:200px;padding:20px}',
    '.logos img{max-width:100%;max-height:150px}',
    '.logos figcaption{font-size:12px;margin-top:10px;opacity:.75}',
    '.swatches{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:12px}',
    '.sw{border-radius:12px;overflow:hidden;border:1px solid #e5e7eb;background:#fff}',
    '.sw .chip{height:96px;padding:12px;font-weight:700}',
    '.sw .v{padding:10px 12px;font:13px/1.7 ' + Fonts.stackCss('mono').replace(/'/g, '"') + '}',
    '.ramp{display:flex;height:28px}.ramp span{flex:1;font-size:10px;display:flex;align-items:center;justify-content:center}',
    'table{border-collapse:collapse;width:100%;background:#fff}',
    'th,td{border:1px solid #e5e7eb;padding:8px 10px;text-align:left;font-size:14px}',
    'th{background:#f9fafb}',
    '.b{display:inline-block;border-radius:6px;padding:0 6px;margin:0 4px 2px 0;font-size:12px}',
    '.b.ok{background:#dcfce7;color:#166534}.b.no{background:#fee2e2;color:#991b1b}',
    'code{background:#f3f4f6;border-radius:6px;padding:2px 6px;font-size:12px;word-break:break-all}',
    'ul{padding-left:20px}',
    '.dont li::marker{content:"✕  ";color:#b91c1c}',
    '.do li::marker{content:"✓  ";color:#15803d}',
    'footer{margin-top:48px;font-size:12px;color:#9ca3af}',
    '@media print{body{background:#fff}main{padding:0}.card{break-inside:avoid}h2{break-after:avoid}}'
  ].join('\n');

  /**
   * @param {{name:string, lang:string, t:Function, logoSvg:string, palette:object, fonts:string[], files:string[], date:string, minWidth?:number}} o
   * @returns {string}
   */
  function build(o) {
    const t = o.t;
    const primary = (o.palette.colors.find((c) => c.role === 'primary') || o.palette.colors[0]).hex;
    const logo = svgDataUrl(o.logoSvg);
    const name = esc(o.name);
    const out = [];
    out.push('<!DOCTYPE html>');
    out.push('<html lang="' + (o.lang === 'en' ? 'en' : 'zh-CN') + '">');
    out.push('<head>');
    out.push('<meta charset="utf-8">');
    out.push('<meta name="viewport" content="width=device-width, initial-scale=1">');
    out.push(
      '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; img-src data:">'
    );
    out.push('<title>' + esc(t('guide.docTitle', { name: o.name })) + '</title>');
    out.push('<style>:root{--brand:' + primary + '}\n' + CSS + '</style>');
    out.push('</head>');
    out.push('<body><main>');
    out.push(
      '<header><div><div class="muted">' +
        esc(t('guide.kicker')) +
        '</div><h1>' +
        name +
        '</h1></div><div class="muted">' +
        esc(o.date) +
        '</div></header>'
    );

    // 1. Logo
    out.push('<h2>1. ' + esc(t('guide.logo')) + '</h2>');
    out.push('<div class="logos">');
    const bgs = [
      ['#FFFFFF', t('guide.onLight')],
      ['#F3F4F6', t('guide.onGray')],
      [primary, t('guide.onBrand')],
      ['#111827', t('guide.onDark')]
    ];
    for (const [bg, label] of bgs) {
      out.push(
        '<figure style="background:' +
          bg +
          ';color:' +
          Color.bestTextColor(bg) +
          '"><img src="' +
          logo +
          '" alt="' +
          name +
          '"><figcaption>' +
          esc(label) +
          '</figcaption></figure>'
      );
    }
    out.push('</div>');
    out.push('<div class="card"><h3>' + esc(t('guide.usage')) + '</h3><ul class="do">');
    out.push('<li>' + esc(t('guide.clearSpace')) + '</li>');
    out.push('<li>' + esc(t('guide.minSize', { px: o.minWidth || 120 })) + '</li>');
    out.push('<li>' + esc(t('guide.contrastRule')) + '</li>');
    out.push('<li>' + esc(t('guide.fileRule')) + '</li>');
    out.push('</ul><h3>' + esc(t('guide.donts')) + '</h3><ul class="dont">');
    ['guide.dont1', 'guide.dont2', 'guide.dont3', 'guide.dont4', 'guide.dont5'].forEach((k) =>
      out.push('<li>' + esc(t(k)) + '</li>')
    );
    out.push('</ul></div>');

    // 2. 色卡
    out.push('<h2>2. ' + esc(t('guide.colors')) + '</h2><div class="swatches">');
    for (const c of o.palette.colors) {
      const on = Color.bestTextColor(c.hex);
      out.push(
        '<div class="sw"><div class="chip" style="background:' + c.hex + ';color:' + on + '">' + esc(c.name) + '</div>'
      );
      out.push(
        '<div class="v">HEX ' + c.hex + '<br>' + Color.formatRgb(c.hex) + '<br>' + Color.formatHsl(c.hex) + '</div>'
      );
      out.push('<div class="ramp">');
      for (const r of Palette.ramp(c.hex)) {
        out.push(
          '<span style="background:' +
            r.hex +
            ';color:' +
            Color.bestTextColor(r.hex) +
            '" title="' +
            r.step +
            ' ' +
            r.hex +
            '">' +
            r.step +
            '</span>'
        );
      }
      out.push('</div></div>');
    }
    out.push('</div>');

    // 3. 字体
    out.push('<h2>3. ' + esc(t('guide.type')) + '</h2>');
    const fonts = o.fonts && o.fonts.length ? o.fonts : ['hei'];
    const body = fonts.some((f) => Fonts.getFamily(f).cjk) || o.lang !== 'en' ? 'hei' : 'sans';
    const list = fonts.concat(fonts.includes(body) ? [] : [body]);
    list.forEach((f, i) => {
      const fam = Fonts.getFamily(f);
      const label = o.lang === 'en' ? fam.en : fam.zh;
      const role =
        i === 0 ? t('guide.heading') : f === body && !fonts.includes(body) ? t('guide.body') : t('guide.secondary');
      out.push('<div class="card"><h3>' + esc(role) + ' · ' + esc(label) + '</h3>');
      out.push(
        '<div style="font-family:' +
          esc(Fonts.stackCss(f).replace(/'/g, '"')) +
          ';font-size:30px;font-weight:700">' +
          name +
          '</div>'
      );
      out.push(
        '<div style="font-family:' +
          esc(Fonts.stackCss(f).replace(/'/g, '"')) +
          ';font-size:16px">' +
          esc(t('guide.sample')) +
          '</div>'
      );
      out.push('<p class="muted">' + esc(t('guide.stack')) + ' <code>' + esc(Fonts.stackCss(f)) + '</code></p></div>');
    });
    out.push('<p class="muted">' + esc(t('guide.fontNote')) + '</p>');

    // 4. 对比度
    out.push('<h2>4. ' + esc(t('guide.contrast')) + '</h2>');
    out.push(
      '<table><thead><tr><th>' +
        esc(t('guide.color')) +
        '</th><th>' +
        esc(t('guide.whiteText')) +
        '</th><th>' +
        esc(t('guide.darkText')) +
        '</th></tr></thead><tbody>'
    );
    for (const row of Palette.textOnColors(o.palette)) {
      const c = o.palette.colors.find((x) => x.id === row.id);
      const cell = (ratio) => {
        const ch = Color.wcagChecks(ratio);
        return (
          esc(Color.formatRatio(ratio)) +
          '<br>' +
          badge(ch.aaNormal, 'AA') +
          badge(ch.aaaNormal, 'AAA') +
          badge(ch.aaLarge, t('guide.large'))
        );
      };
      out.push(
        '<tr><td><span class="b" style="background:' +
          c.hex +
          ';color:' +
          Color.bestTextColor(c.hex) +
          '">' +
          esc(c.name) +
          '</span> ' +
          c.hex +
          '</td><td>' +
          cell(row.white) +
          '</td><td>' +
          cell(row.dark) +
          '</td></tr>'
      );
    }
    out.push('</tbody></table>');
    out.push('<p class="muted">' + esc(t('guide.contrastNote')) + '</p>');

    // 5. 文件
    if (o.files && o.files.length) {
      out.push('<h2>5. ' + esc(t('guide.files')) + '</h2><div class="card"><ul>');
      o.files.forEach((f) => out.push('<li><code>' + esc(f) + '</code></li>'));
      out.push('</ul></div>');
    }
    out.push('<footer>' + esc(t('guide.footer', { date: o.date })) + '</footer>');
    out.push('</main></body></html>');
    return out.join('\n') + '\n';
  }

  return { build, svgDataUrl };
});
