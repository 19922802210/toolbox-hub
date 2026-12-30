/**
 * 启动无头 Chromium（playwright-core）。
 * 浏览器路径：环境变量 WXP_CHROMIUM 优先，否则用 playwright 自带的（先运行 npx playwright-core install chromium）。
 * 中文字体：把 .cache/fonts 加进 fontconfig，截图里的中文不会变成方块（字体用 setup-fonts.js 下载）。
 */
const fs = require('fs');
const path = require('path');

const CACHE = path.join(__dirname, '..', '.cache');

function fontconfig() {
  const dir = path.join(CACHE, 'fonts');
  if (!fs.existsSync(dir)) return null;
  const conf = path.join(CACHE, 'fonts.conf');
  const xml = `<?xml version="1.0"?>
<!DOCTYPE fontconfig SYSTEM "fonts.dtd">
<fontconfig>
  <include ignore_missing="yes">/etc/fonts/fonts.conf</include>
  <dir>${dir}</dir>
  <cachedir>${path.join(CACHE, 'fontcache')}</cachedir>
  <alias><family>PingFang SC</family><prefer><family>Noto Sans SC</family></prefer></alias>
  <alias><family>sans-serif</family><prefer><family>Noto Sans</family><family>Noto Sans SC</family></prefer></alias>
</fontconfig>
`;
  fs.writeFileSync(conf, xml);
  return conf;
}

async function launch() {
  let pw;
  try {
    pw = require('playwright-core');
  } catch (e) {
    throw new Error('缺少 playwright-core：在 tools/wx-preview 下运行 npm install');
  }
  const conf = fontconfig();
  const env = Object.assign({}, process.env);
  if (conf) env.FONTCONFIG_FILE = conf;
  const opts = { headless: true, args: ['--no-sandbox', '--font-render-hinting=none', '--force-color-profile=srgb'], env };
  if (process.env.WXP_CHROMIUM) opts.executablePath = process.env.WXP_CHROMIUM;
  return pw.chromium.launch(opts);
}

module.exports = { launch };
