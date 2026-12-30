'use strict';
// 接入体检：用临时目录搭一个「没接入」和「接入完」的模块，看结果对不对
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { doctor, main } = require('../scripts/doctor');
const { sync } = require('../scripts/sync');

function tmpdir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'dl-doctor-'));
}
function write(dir, rel, text) {
  fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
  fs.writeFileSync(path.join(dir, rel), text);
}
const fails = (res) => res.items.filter((i) => i.level === 'fail').map((i) => i.text);
function quiet(fn) {
  const log = console.log;
  const err = console.error;
  console.log = () => {};
  console.error = () => {};
  try {
    return fn();
  } finally {
    console.log = log;
    console.error = err;
  }
}

function legacyMiniprogram(dir) {
  write(
    dir,
    'app.json',
    JSON.stringify({
      pages: ['pages/home/index'],
      window: { navigationBarBackgroundColor: '#FFF7EE', backgroundColor: '#FFF7EE' },
      tabBar: { custom: true, list: [{ pagePath: 'pages/home/index', text: '首页' }] }
    })
  );
  write(dir, 'app.wxss', '@import "./styles/theme.wxss";\npage { background: #FFF7EE; }\n');
  write(dir, 'styles/theme.wxss', '.theme-light { --bg: #FFF7EE; }\n');
  write(dir, 'custom-tab-bar/index.wxml', '<view class="bar"></view>\n');
  write(dir, 'pages/home/index.wxml', '<view class="page">首页</view>\n');
  write(dir, 'utils/theme.js', "wx.setNavigationBarColor({ frontColor: '#000000', backgroundColor: '#FFF7EE' });\n");
}

test('小程序：没接入时列出同步、色板、深色、导航栏颜色、tabBar 五项，退出码 1', () => {
  const dir = tmpdir();
  try {
    legacyMiniprogram(dir);
    const res = doctor(dir);
    assert.equal(res.kind, 'mp');
    const f = fails(res).join('\n');
    for (const want of [
      '还没有同步',
      'dl-tokens.wxss',
      'darkmode',
      'navigationBarBackgroundColor = #FFF7EE',
      '自定义 tabBar'
    ]) {
      assert.match(f, new RegExp(want), want);
    }
    assert.ok(
      res.items.some((i) => i.level === 'hint' && /utils\/theme\.js/.test(i.text)),
      '提示写死的导航栏颜色'
    );
    assert.equal(
      quiet(() => main([dir])),
      1
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('小程序：按接入指南做完后没有需要处理的项，退出码 0；组件改过会被发现', () => {
  const dir = tmpdir();
  try {
    legacyMiniprogram(dir);
    sync('mp', dir, { themeJson: true });
    write(dir, 'styles/theme.wxss', '@import "./dl-tokens.wxss";\n');
    const app = JSON.parse(fs.readFileSync(path.join(dir, 'app.json'), 'utf8'));
    Object.assign(app, { darkmode: true, themeLocation: 'theme.json' });
    Object.assign(app.window, { navigationBarBackgroundColor: '@navBg', backgroundColor: '@bg' });
    write(dir, 'app.json', JSON.stringify(app));
    write(dir, 'custom-tab-bar/index.wxml', '<dl-tabbar list="{{list}}" selected="{{selected}}" />\n');
    write(dir, 'utils/theme.js', "require('./dl-ui').applyWindow('light');\n");
    assert.deepEqual(fails(doctor(dir)), []);
    assert.equal(
      quiet(() => main([dir])),
      0
    );
    fs.appendFileSync(path.join(dir, 'components/dl-button/index.wxss'), '\n.x { color: red; }\n');
    assert.match(fails(doctor(dir)).join('\n'), /1 个文件和设计系统不一致：components\/dl-button\/index\.wxss/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('网页：样式顺序、dl-ui.js、theme.init、CSP 的 data: 都会检查；适配层模式下 dl-ui.js 只是提示', () => {
  const dir = tmpdir();
  try {
    sync('web', dir, {});
    write(
      dir,
      'index.html',
      `<meta http-equiv="Content-Security-Policy" content="default-src 'self'; img-src 'self'">
<link rel="stylesheet" href="css/style.css">
<link rel="stylesheet" href="vendor/dl-ui/dl-tokens.css">
<link rel="stylesheet" href="vendor/dl-ui/dl-ui.css">
<script src="js/app.js"></script>`
    );
    write(dir, 'js/app.js', "DlUI.toast('hi');\n");
    write(dir, 'css/style.css', '.a { color: #333; }\n');
    const f = fails(doctor(dir)).join('\n');
    assert.match(f, /模块自己的样式写在设计系统前面/);
    assert.match(f, /没有引入 vendor\/dl-ui\/dl-ui\.js/);
    assert.match(f, /img-src 不允许 data:/);

    write(
      dir,
      'index.html',
      `<meta http-equiv="Content-Security-Policy" content="default-src 'self'; img-src 'self' data:">
<link rel="stylesheet" href="vendor/dl-ui/dl-tokens.css">
<link rel="stylesheet" href="vendor/dl-ui/dl-ui.css">
<link rel="stylesheet" href="vendor/dl-ui/dl-icons.css">
<link rel="stylesheet" href="css/style.css">
<script src="vendor/dl-ui/dl-ui.js"></script>
<script src="js/app.js"></script>`
    );
    write(dir, 'js/app.js', "DlUI.theme.init();\nDlUI.toast('hi');\n");
    assert.deepEqual(fails(doctor(dir)), []);

    // 适配层模式：模块不用 DlUI，只换外观；适配层必须在模块样式之后（打印样式不算）
    sync('web', dir, { adapter: true });
    write(
      dir,
      'index.html',
      `<link rel="stylesheet" href="vendor/dl-ui/dl-tokens.css">
<link rel="stylesheet" href="vendor/dl-ui/dl-ui.css">
<link rel="stylesheet" href="css/style.css">
<link rel="stylesheet" href="vendor/dl-ui/dl-adapter.css">
<link rel="stylesheet" href="css/print.css" media="print">`
    );
    write(dir, 'js/app.js', "document.documentElement.dataset.theme = 'dark';\n");
    const res = doctor(dir);
    assert.deepEqual(fails(res), []);
    assert.ok(res.items.some((i) => i.level === 'hint' && /没有用 dl-ui\.js/.test(i.text)));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('参数写错或认不出模块类型时退出码 2', () => {
  const dir = tmpdir();
  try {
    assert.equal(
      quiet(() => main([])),
      2
    );
    assert.equal(
      quiet(() => main([dir])),
      2
    );
    assert.equal(
      quiet(() => main([dir, '--nope'])),
      2
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('英文输出：每一项都有英文说明和修复办法，--lang en 的输出里没有中文', () => {
  const dir = tmpdir();
  try {
    legacyMiniprogram(dir);
    const lines = [];
    const log = console.log;
    console.log = (s) => lines.push(String(s));
    let code;
    try {
      code = main([dir, '--lang', 'en']);
    } finally {
      console.log = log;
    }
    assert.equal(code, 1);
    const out = lines.join('\n');
    assert.match(out, /Integration doctor/);
    assert.doesNotMatch(out, /[\u4e00-\u9fff]/);
    for (const it of doctor(dir).items) {
      assert.ok(it.textEn, it.text);
      if (it.fix && it.level !== 'ok') assert.ok(it.fixEn, it.text);
    }
    assert.equal(
      quiet(() => main([dir, '--lang', 'fr'])),
      2
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
