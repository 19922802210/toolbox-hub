#!/usr/bin/env node
/**
 * 从 Phosphor Icons（MIT）挑选图标，内联写入 design/icons.js。
 *
 * 只有在增删图标时才需要运行：
 *   npm i --no-save @phosphor-icons/core@2   （或用环境变量 PHOSPHOR_DIR 指向已安装的包目录）
 *   node design-system/scripts/icons-pick.js
 *   node design-system/scripts/build.js
 *
 * 平时构建只读 design-system/icons.js，不需要安装任何包。
 */
const fs = require('fs');
const path = require('path');

// 本项目名 → Phosphor 名（不写后缀即 regular；-fill / -duotone 取对应字重）
const PICK = {
  // 底部导航（线性 + 实心各一套，选中态用实心）
  home: 'house',
  'home-fill': 'house-fill',
  apps: 'squares-four',
  'apps-fill': 'squares-four-fill',
  chart: 'chart-bar',
  'chart-fill': 'chart-bar-fill',
  assistant: 'sparkle',
  'assistant-fill': 'sparkle-fill',
  user: 'user',
  'user-fill': 'user-fill',
  chat: 'chat-circle-dots',
  'chat-fill': 'chat-circle-dots-fill',
  briefcase: 'briefcase',
  'briefcase-fill': 'briefcase-fill',
  // dinglaoban-toolbox 系列小程序的 tab 用 image / toolbox，选中态需要实心
  'image-fill': 'image-fill',
  'toolbox-fill': 'toolbox-fill',
  // 方向与基础操作
  'chevron-right': 'caret-right',
  'chevron-left': 'caret-left',
  'chevron-down': 'caret-down',
  'chevron-up': 'caret-up',
  'arrow-right': 'arrow-right',
  'arrow-left': 'arrow-left',
  'arrow-up-right': 'arrow-up-right',
  'arrow-up': 'arrow-up',
  'arrow-down': 'arrow-down',
  plus: 'plus',
  minus: 'minus',
  close: 'x',
  check: 'check',
  more: 'dots-three',
  'more-vertical': 'dots-three-vertical',
  search: 'magnifying-glass',
  filter: 'funnel-simple',
  sort: 'sort-ascending',
  edit: 'pencil-simple',
  trash: 'trash',
  copy: 'copy',
  share: 'share-network',
  download: 'download-simple',
  upload: 'upload-simple',
  refresh: 'arrow-clockwise',
  sync: 'arrows-clockwise',
  external: 'arrow-square-out',
  link: 'link-simple',
  send: 'paper-plane-tilt',
  'send-fill': 'paper-plane-tilt-fill',
  stop: 'stop',
  'stop-fill': 'stop-fill',
  play: 'play',
  pause: 'pause',
  list: 'list',
  'list-checks': 'list-checks',
  // 状态
  info: 'info',
  'info-fill': 'info-fill',
  warning: 'warning',
  'warning-fill': 'warning-fill',
  'warning-circle': 'warning-circle',
  'check-circle': 'check-circle',
  'check-circle-fill': 'check-circle-fill',
  'x-circle': 'x-circle',
  'x-circle-fill': 'x-circle-fill',
  question: 'question',
  bell: 'bell',
  'bell-fill': 'bell-fill',
  'wifi-off': 'wifi-slash',
  'cloud-off': 'cloud-slash',
  cloud: 'cloud',
  lock: 'lock-simple',
  unlock: 'lock-simple-open',
  eye: 'eye',
  'eye-off': 'eye-slash',
  shield: 'shield-check',
  key: 'key',
  // 业务常用
  calendar: 'calendar-blank',
  'calendar-check': 'calendar-check',
  clock: 'clock',
  alarm: 'alarm',
  timer: 'timer',
  hourglass: 'hourglass-medium',
  star: 'star',
  'star-fill': 'star-fill',
  heart: 'heart',
  'heart-fill': 'heart-fill',
  bookmark: 'bookmark-simple',
  'bookmark-fill': 'bookmark-simple-fill',
  tag: 'tag',
  flag: 'flag',
  target: 'target',
  rocket: 'rocket-launch',
  lightning: 'lightning',
  'lightning-fill': 'lightning-fill',
  fire: 'fire',
  wallet: 'wallet',
  coins: 'coins',
  yuan: 'currency-cny',
  receipt: 'receipt',
  invoice: 'invoice',
  bank: 'bank',
  'credit-card': 'credit-card',
  bag: 'shopping-bag',
  store: 'storefront',
  package: 'package',
  truck: 'truck',
  cart: 'shopping-cart-simple',
  users: 'users',
  'user-plus': 'user-plus',
  'user-circle': 'user-circle',
  contacts: 'address-book',
  phone: 'phone',
  mail: 'envelope-simple',
  'chat-text': 'chat-text',
  robot: 'robot',
  'magic-wand': 'magic-wand',
  lightbulb: 'lightbulb',
  megaphone: 'megaphone-simple',
  buildings: 'buildings',
  building: 'building-office',
  'map-pin': 'map-pin',
  globe: 'globe-simple',
  'trend-up': 'trend-up',
  'trend-down': 'trend-down',
  'chart-line': 'chart-line-up',
  'chart-pie': 'chart-pie-slice',
  presentation: 'presentation-chart',
  file: 'file',
  'file-text': 'file-text',
  files: 'files',
  folder: 'folder-simple',
  'folder-open': 'folder-open',
  clipboard: 'clipboard-text',
  note: 'note-pencil',
  notebook: 'notebook',
  book: 'book-open',
  article: 'article',
  newspaper: 'newspaper',
  printer: 'printer',
  'file-xls': 'file-xls',
  inbox: 'tray',
  archive: 'archive',
  database: 'database',
  'cloud-upload': 'cloud-arrow-up',
  export: 'export',
  'qr-code': 'qr-code',
  scan: 'scan',
  camera: 'camera',
  image: 'image',
  images: 'images',
  toolbox: 'toolbox',
  wrench: 'wrench',
  calculator: 'calculator',
  code: 'code',
  terminal: 'terminal-window',
  cpu: 'cpu',
  plug: 'plugs-connected',
  gear: 'gear-six',
  sliders: 'sliders-horizontal',
  palette: 'palette',
  moon: 'moon',
  sun: 'sun',
  monitor: 'monitor',
  translate: 'translate',
  keyboard: 'keyboard',
  microphone: 'microphone',
  gift: 'gift',
  medal: 'medal',
  crown: 'crown-simple',
  confetti: 'confetti',
  smiley: 'smiley',
  'smiley-sad': 'smiley-sad',
  coffee: 'coffee',
  'hand-wave': 'hand-waving',
  'sun-horizon': 'sun-horizon',
  'moon-stars': 'moon-stars',
  'sign-out': 'sign-out',
  fingerprint: 'fingerprint',
  kanban: 'kanban',
  'check-square': 'check-square',
  square: 'square',
  circle: 'circle',
  ghost: 'ghost',
  compass: 'compass',
  'device-mobile': 'device-mobile',
  stack: 'stack',
  'squares-plus': 'squares-four',
  // 双色（模块宫格大图标）
  'home-duo': 'house-duotone',
  'chart-duo': 'chart-bar-duotone',
  'wallet-duo': 'wallet-duotone',
  'users-duo': 'users-duotone',
  'calendar-duo': 'calendar-check-duotone',
  'note-duo': 'note-pencil-duotone',
  'robot-duo': 'robot-duotone',
  'toolbox-duo': 'toolbox-duotone',
  'package-duo': 'package-duotone',
  'receipt-duo': 'receipt-duotone',
  'store-duo': 'storefront-duotone',
  'file-duo': 'file-text-duotone',
  'folder-duo': 'folder-simple-duotone',
  'target-duo': 'target-duotone',
  'bell-duo': 'bell-duotone',
  'gear-duo': 'gear-six-duotone',
  'chat-duo': 'chat-circle-dots-duotone',
  'sparkle-duo': 'sparkle-duotone',
  'megaphone-duo': 'megaphone-simple-duotone',
  'book-duo': 'book-open-duotone',
  'briefcase-duo': 'briefcase-duotone',
  'contacts-duo': 'address-book-duotone',
  'clipboard-duo': 'clipboard-text-duotone',
  'kanban-duo': 'kanban-duotone',
  'shield-duo': 'shield-check-duotone',
  'lightbulb-duo': 'lightbulb-duotone',
  'calculator-duo': 'calculator-duotone',
  'image-duo': 'image-duotone',
  'database-duo': 'database-duotone',
  'lightning-duo': 'lightning-duotone',
  'buildings-duo': 'buildings-duotone',
  'truck-duo': 'truck-duotone',
  'coins-duo': 'coins-duotone',
  // 旧项目图标名别名（dinglaoban-toolbox 系列的 dl-icon 用这些名字），保证替换组件后页面不用改
  sparkle: 'sparkle',
  'sparkle-fill': 'sparkle-fill',
  'image-plus': 'image',
  menu: 'list',
  doc: 'file-text',
  alert: 'warning',
  settings: 'gear-six',
  wand: 'magic-wand',
  backup: 'cloud-arrow-up',
  qr: 'qr-code',
  ruler: 'ruler',
  type: 'text-t',
  text: 'text-align-left'
};

function weightOf(name) {
  if (name.endsWith('-fill')) return 'fill';
  if (name.endsWith('-duotone')) return 'duotone';
  return 'regular';
}

// 压缩路径：d 属性按「命令 + 数字」切词，数字保留 1 位小数后重新拼接。
// 不能直接对字符串做正则替换：像 c1-.27 这种写法，负号同时充当分隔符，四舍五入成 0 后会和前一个数粘成 10。
const NUM_RE = /[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/gi;
function tokenizePath(d) {
  const tokens = [];
  const re = /([MmZzLlHhVvCcSsQqTtAa])|([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)/g;
  let m;
  while ((m = re.exec(d))) tokens.push(m[1] ? { cmd: m[1] } : { num: parseFloat(m[2]) });
  return tokens;
}
function fmtNum(n) {
  let s = String(Math.round(n * 10) / 10);
  if (s === '-0') s = '0';
  return s.replace(/^(-?)0\./, '$1.');
}
function roundPath(d) {
  const tokens = tokenizePath(d);
  let out = '';
  let prev = null;
  for (const t of tokens) {
    if (t.cmd) {
      out += t.cmd;
      prev = 'cmd';
      continue;
    }
    const s = fmtNum(t.num);
    // 前一个是数字时要加分隔符；负号本身就能分隔
    if (prev === 'num' && !s.startsWith('-')) out += ',';
    out += s;
    prev = 'num';
  }
  // 自检：数字个数不变，否则说明切词出了问题
  const before = (d.match(NUM_RE) || []).length;
  const after = (out.match(NUM_RE) || []).length;
  if (before !== after) throw new Error(`路径压缩后数字个数不一致（${before} → ${after}）：${d.slice(0, 60)}…`);
  return out;
}

function minify(svg) {
  return svg
    .replace(/\s+/g, ' ')
    .replace(/ d="([^"]+)"/g, (m, d) => ` d="${roundPath(d)}"`)
    .replace(/<rect width="256" height="256" fill="none"\s*\/>/g, '')
    .replace(/ fill="currentColor"/g, '')
    .replace(/>\s+</g, '><')
    .trim();
}

function main() {
  const base = process.env.PHOSPHOR_DIR || path.join(process.cwd(), 'node_modules/@phosphor-icons/core');
  const assets = path.join(base, 'assets');
  if (!fs.existsSync(assets)) {
    console.error('找不到 @phosphor-icons/core，请先 npm i --no-save @phosphor-icons/core@2，或设置 PHOSPHOR_DIR');
    process.exit(1);
  }
  const version = JSON.parse(fs.readFileSync(path.join(base, 'package.json'), 'utf8')).version;
  const out = {};
  const missing = [];
  for (const [name, src] of Object.entries(PICK)) {
    const w = weightOf(src);
    const file = path.join(assets, w, src + '.svg');
    if (!fs.existsSync(file)) {
      missing.push(src);
      continue;
    }
    // 遮罩只看透明度，颜色写死黑色即可
    out[name] = minify(fs.readFileSync(file, 'utf8')).replace('<svg ', '<svg fill="#000" ');
  }
  if (missing.length) {
    console.error('缺少图标：' + missing.join(', '));
    process.exit(1);
  }
  const body =
    '/**\n' +
    ' * 图标源（自动生成：node design-system/scripts/icons-pick.js）。\n' +
    ` * 来源：Phosphor Icons v${version}，https://phosphoricons.com ，MIT License，Copyright (c) 2023 Phosphor Icons。\n` +
    ' * 许可证全文见 design-system/licenses/phosphor-icons.txt。\n' +
    ' * 命名：无后缀为线性，-fill 为实心（选中态），-duo 为双色（模块宫格）。\n' +
    ' */\n' +
    'module.exports = {\n  source: ' +
    JSON.stringify({ name: 'Phosphor Icons', version, license: 'MIT', url: 'https://phosphoricons.com' }) +
    ',\n' +
    '  svgs: {\n' +
    Object.entries(out)
      .map(([k, v]) => `    ${JSON.stringify(k)}: ${JSON.stringify(v)}`)
      .join(',\n') +
    '\n  }\n};\n';
  const dsRoot = path.join(__dirname, '..');
  fs.writeFileSync(path.join(dsRoot, 'icons.js'), body);
  fs.mkdirSync(path.join(dsRoot, 'licenses'), { recursive: true });
  fs.copyFileSync(path.join(base, 'LICENSE'), path.join(dsRoot, 'licenses/phosphor-icons.txt'));
  console.log(`✓ design-system/icons.js：${Object.keys(out).length} 个图标`);
}

main();
