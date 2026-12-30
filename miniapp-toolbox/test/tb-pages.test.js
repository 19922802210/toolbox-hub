// 综合工具箱 · 模板包页、首页个性化页、首页、设置页、文案工坊的页面流程（假 wx，Node 模拟，不是真机）
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { ROOT, load, ev, input, lastToast, cleanup } = require('./tb-harness');
const prefs = require('../utils/prefs');

const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const NEW_PAGES = ['pages/packs/index', 'pages/personalize/index'];

test.afterEach(cleanup);

test('新页面：已注册、四件套、themeClass、三个公共节点、三态、事件都有方法、无空绑定', () => {
  const app = JSON.parse(read('app.json'));
  NEW_PAGES.forEach((p) => {
    assert.ok(app.pages.includes(p), p);
    ['js', 'json', 'wxml', 'wxss', 'js'].forEach((ext) => assert.ok(fs.existsSync(path.join(ROOT, `${p}.${ext}`))));
    const wxml = read(p + '.wxml');
    const js = read(p + '.js');
    assert.match(wxml, /class="page \{\{themeClass\}\}"/);
    ['dl-toast', 'dl-menu', 'dl-loading'].forEach((id) => assert.match(wxml, new RegExp(`id="${id}"`), p + id));
    assert.match(wxml, /<dl-skeleton/);
    assert.match(wxml, /<dl-error[^>]*bindretry="onRetry"/);
    assert.match(js, /createPage\(/);
    assert.ok(!/(bind|catch)[a-z:-]*=""/.test(wxml));
    const names = [...wxml.matchAll(/\b(?:bind|catch)(?::)?[a-z-]+="([^"{}]+)"/g)].map((m) => m[1]);
    assert.ok(names.length > 2);
    names.forEach((n) => assert.match(js, new RegExp(`(^|\\n)\\s*(async\\s+)?${n}\\s*\\(`), `${p}: 缺少方法 ${n}`));
  });
});

test('模板包页：通用办公包始终开启；打开物业安保包 → 设置保存、提示；关闭时提示首页常用里会隐藏几个模板', async () => {
  const env = load('pages/packs/index', {
    storage: { settings: { pins: ['tool:rmb', 'copy:safety', 'copy:patrol'] } }
  });
  assert.strictEqual(env.inst.data.state, 'ready');
  const rows = env.inst.data.rows;
  assert.deepStrictEqual(
    rows.map((r) => [r.id, r.always, r.on]),
    [
      ['general', true, true],
      ['property', false, false],
      ['ecommerce', false, false],
      ['media', false, false]
    ]
  );
  assert.ok(rows[1].templates.includes('安全检查报告'));
  assert.deepStrictEqual(rows[1].presets, ['信息安全审查']);
  await env.inst.onToggle(ev({ id: 'property' }, { value: true }));
  assert.deepStrictEqual(env.get('settings').packs, ['property']);
  assert.strictEqual(env.inst.data.rows[1].on, true);
  assert.match(lastToast(env), /已开启物业安保包/);
  await env.inst.onToggle(ev({ id: 'media' }, { value: true }));
  assert.deepStrictEqual(env.get('settings').packs, ['property', 'media']);
  await env.inst.onToggle(ev({ id: 'property' }, { value: false }));
  assert.deepStrictEqual(env.get('settings').packs, ['media']);
  assert.match(lastToast(env), /2 个模板暂时隐藏/);
  await env.inst.onToggle(ev({ id: 'general' }, { value: false }));
  assert.match(lastToast(env), /始终开启/);
  env.inst.onOpenCopy();
  assert.deepStrictEqual(env.log.nav, ['/pages/copy/index']);
});

test('模板包页：保存失败时提示，开关回到保存前', async () => {
  const env = load('pages/packs/index');
  global.wx.setStorageSync = () => {
    throw new Error('full');
  };
  await env.inst.onToggle(ev({ id: 'ecommerce' }, { value: true }));
  assert.match(lastToast(env), /存储空间不足/);
  assert.strictEqual(env.inst.data.rows.find((r) => r.id === 'ecommerce').on, false);
});

test('首页个性化：称呼保存 / 超长 / 清除；常用排序、移除、添加、满 8 个、恢复默认（二次确认）', async () => {
  const env = load('pages/personalize/index');
  assert.strictEqual(env.inst.data.pins.length, 7);
  assert.strictEqual(env.inst.data.preview, require('../pages/home/logic').greetingInfo(new Date()).greeting);
  env.inst.onNameInput(input('张三'));
  assert.match(env.inst.data.preview, /，张三$/);
  await env.inst.onSaveName();
  assert.strictEqual(env.get('settings').nickname, '张三');
  env.inst.onNameInput(input('一二三四五六七八九十一二三'));
  await env.inst.onSaveName();
  assert.match(lastToast(env), /最多 12 个字/);
  assert.strictEqual(env.get('settings').nickname, '张三');
  await env.inst.onClearName();
  assert.strictEqual(env.get('settings').nickname, '');
  // 排序与移除
  const keys = () => env.inst.data.pins.map((p) => p.key);
  const first = keys()[0];
  env.inst.onMoveDown(ev({ key: first }));
  assert.strictEqual(keys()[1], first);
  env.inst.onMoveUp(ev({ key: first }));
  assert.strictEqual(keys()[0], first);
  env.inst.onMoveUp(ev({ key: first }));
  assert.strictEqual(keys()[0], first, '到头不动');
  env.inst.onRemove(ev({ key: first }));
  assert.strictEqual(keys().length, 6);
  assert.deepStrictEqual(env.get('settings').pins, keys());
  // 添加：候选 chip 再点一次移除
  env.inst.onToggleCandidate(ev({ key: 'tool:diff' }));
  env.inst.onToggleCandidate(ev({ key: 'tool:json' }));
  assert.strictEqual(keys().length, 8);
  assert.strictEqual(env.inst.data.full, true);
  env.inst.onToggleCandidate(ev({ key: 'tool:color' }));
  assert.match(lastToast(env), /最多 8 个/);
  assert.strictEqual(keys().length, 8);
  env.inst.onToggleCandidate(ev({ key: 'tool:json' }));
  assert.strictEqual(keys().length, 7, '已固定的再点一次就移除');
  assert.ok(env.inst.data.groups[0].items.find((x) => x.key === 'tool:diff').on);
  // 文案模板候选：只列已开启的包
  env.inst.onPickTab(ev({ key: 'copy' }));
  assert.deepStrictEqual(
    env.inst.data.groups.map((g) => g.key),
    ['general']
  );
  // 恢复默认：取消不变，确认后恢复
  env.log.confirm = false;
  await env.inst.onReset();
  assert.strictEqual(keys().length, 7);
  assert.notDeepStrictEqual(keys(), prefs.DEFAULT_PINS);
  env.log.confirm = true;
  await env.inst.onReset();
  assert.deepStrictEqual(keys(), prefs.DEFAULT_PINS);
  env.inst.onOpenPacks();
  assert.deepStrictEqual(env.log.nav, ['/pages/packs/index']);
});

test('首页个性化：所在包关闭的模板标为「暂不显示」', () => {
  const env = load('pages/personalize/index', { storage: { settings: { pins: ['copy:safety', 'tool:rmb'] } } });
  assert.deepStrictEqual(
    env.inst.data.pins.map((p) => [p.key, p.hidden]),
    [
      ['copy:safety', true],
      ['tool:rmb', false]
    ]
  );
});

test('首页：称呼问候、倒数日卡片、随模板包变化的功能入口、常用宫格与「添加」、点击跳转', () => {
  const settings = { packs: ['property'], nickname: '张三', pins: ['tool:rmb', 'copy:safety', 'copy:xhs'] };
  const countdowns = {
    v: 1,
    items: [
      {
        id: 'cd_1',
        title: '示例公司周年庆',
        date: '2099-01-01',
        repeat: 'none',
        pinned: true,
        createdAt: 1,
        updatedAt: 1
      }
    ]
  };
  const env = load('pages/home/index', { storage: { settings, countdowns } });
  const d = env.inst.data;
  assert.strictEqual(d.state, 'ready');
  assert.match(d.greeting, /，张三$/);
  assert.strictEqual(d.countdowns.length, 1);
  assert.strictEqual(d.countdowns[0].label, '还有');
  assert.deepStrictEqual(
    d.mainEntries.map((e) => e.id),
    ['chat', 'image', 'copy', 'tools', 'pack:property']
  );
  assert.deepStrictEqual(
    d.pins.map((p) => p.key),
    ['tool:rmb', 'copy:safety'],
    '自媒体包没开，小红书笔记暂不显示'
  );
  assert.strictEqual(d.pinsFull, false);
  env.inst.onEditPins();
  env.inst.onOpenCountdown();
  env.inst.onOpenEntry(ev({ path: '/pages/copy/index?pack=property' }));
  assert.deepStrictEqual(env.log.nav, ['/pages/personalize/index']);
  // $go 自带 200ms 节流，连续点击只认第一次；这里分别验证每个入口的方法存在即可
  assert.match(read('pages/home/index.wxml'), /bindtap="onOpenCountdown"/);
  assert.match(read('pages/home/index.wxml'), /bindtap="onEditPins"/);
});

test('首页：没有任何设置（旧版本升级上来）时显示默认常用，不显示称呼和倒数日', () => {
  const env = load('pages/home/index');
  const d = env.inst.data;
  assert.strictEqual(d.state, 'ready');
  assert.ok(!/，/.test(d.greeting));
  assert.deepStrictEqual(d.countdowns, []);
  assert.deepStrictEqual(
    d.pins.map((p) => p.key),
    prefs.DEFAULT_PINS
  );
  assert.strictEqual(d.mainEntries.length, 4);
});

test('设置页：个性化卡片的摘要与入口', () => {
  const env = load('pages/settings/index', { storage: { settings: { packs: ['ecommerce'], nickname: '李四' } } });
  assert.strictEqual(env.inst.data.packsSummary, '已开启：通用办公包、电商运营包');
  assert.strictEqual(env.inst.data.homeSummary, '称呼「李四」 · 常用 7/8');
  env.inst.onOpenPacks();
  assert.deepStrictEqual(env.log.nav, ['/pages/packs/index']);
  cleanup();
  const env2 = load('pages/settings/index');
  assert.strictEqual(env2.inst.data.homeSummary, '未填称呼 · 常用 7/8');
  env2.inst.onOpenPersonalize();
  assert.deepStrictEqual(env2.log.nav, ['/pages/personalize/index']);
});

test('文案工坊：按包分组；只看某个包；关闭的包不能被 ?pack= 打开；从模板包页回来时刷新', () => {
  const env = load('pages/copy/index', {
    storage: { settings: { packs: ['property', 'media'] } },
    query: { pack: 'property' }
  });
  assert.strictEqual(env.inst.data.focus, 'property');
  assert.strictEqual(env.inst.data.focusName, '物业安保包');
  assert.deepStrictEqual(
    env.inst.data.groups.map((g) => g.key),
    ['property']
  );
  env.inst.onClearFocus();
  assert.deepStrictEqual(
    env.inst.data.groups.map((g) => [g.key, g.count]),
    [
      ['general', 12],
      ['property', 6],
      ['media', 4]
    ]
  );
  assert.strictEqual(env.inst.data.list.length, 22);
  assert.strictEqual(env.inst.data.packSummary, '已开启 3/4 个模板包');
  // 关掉自媒体包后回到页面
  env.set('settings', Object.assign(env.get('settings'), { packs: ['property'] }));
  env.inst.onShow();
  assert.deepStrictEqual(
    env.inst.data.groups.map((g) => g.key),
    ['general', 'property']
  );
  env.inst.onManagePacks();
  assert.deepStrictEqual(env.log.nav, ['/pages/packs/index']);
  cleanup();
  const env2 = load('pages/copy/index', { query: { pack: 'media' } });
  assert.strictEqual(env2.inst.data.focus, '', '没开启的包不能直达');
  assert.strictEqual(env2.inst.data.list.length, 12);
});

test('文案填写页：能打开行业模板，生成用演示成稿，最近使用记下模板', async () => {
  const ai = require('../services/ai');
  ai.setDemo(true);
  const env = load('pages/copy/editor/index', {
    storage: { settings: { packs: ['property'] } },
    query: { id: 'safety' }
  });
  assert.strictEqual(env.inst.data.state, 'ready');
  assert.strictEqual(env.inst.data.tplName, '安全检查报告');
  assert.deepStrictEqual(env.log.titles.slice(-1), ['安全检查报告']);
  assert.strictEqual(env.get('recent')[0].key, 'copy:safety');
  env.inst.onFieldInput(ev({ key: 'site' }, { value: '示例广场 B1 停车场' }));
  env.inst.onFieldInput(ev({ key: 'date' }, { value: '2026 年 3 月 12 日' }));
  env.inst.onFieldInput(ev({ key: 'inspector' }, { value: '李四' }));
  env.inst.onFieldInput(ev({ key: 'found' }, { value: '灭火器过期 2 具' }));
  await env.inst.onGenerate();
  assert.strictEqual(env.inst.data.hasResult, true);
  assert.match(env.inst.data.result, /安全检查报告/);
  assert.match(env.inst.data.result, /演示模式示例/);
});

test('品牌：我的页、关于页显示「综合工具箱」，app.json 与 project.config.json 已改名', () => {
  assert.match(read('pages/mine/index.wxml'), /\{\{t\.appName\}\}/);
  assert.match(read('pages/about/index.wxml'), /\{\{t\.appName\}\}/);
  const i18n = require('../utils/i18n');
  assert.strictEqual(i18n.t('common.appName', null, 'zh'), '综合工具箱');
  assert.strictEqual(i18n.t('common.appName', null, 'en'), 'All-in-One Toolbox');
  assert.strictEqual(JSON.parse(read('app.json')).window.navigationBarTitleText, 'All-in-One Toolbox');
  const cfg = JSON.parse(read('project.config.json'));
  assert.deepStrictEqual([cfg.projectname, cfg.appid], ['miniapp-toolbox', 'touristappid']);
  const pkg = JSON.parse(read('package.json'));
  assert.deepStrictEqual([pkg.name, pkg.version, pkg.private, pkg.license], ['miniapp-toolbox', '0.1.0', true, 'MIT']);
  assert.strictEqual(pkg.devDependencies, undefined);
  assert.strictEqual(pkg.scripts.lint, undefined);
  assert.match(read('app.js'), /version: '0\.1\.0'/);
  // 可单独拆仓用的开源文件由仓库根统一提供，模块里不再放
  [
    'LICENSE',
    'CONTRIBUTING.md',
    '.github',
    'eslint.config.js',
    'package-lock.json',
    'docs/仓库设置建议.md',
    'docs/脱敏自查.md'
  ].forEach((f) => assert.ok(!fs.existsSync(path.join(ROOT, f)), f + ' 应已删除'));
  assert.ok(!fs.readdirSync(path.join(ROOT, 'docs')).some((f) => /^RELEASE-/.test(f)));
  // 界面文件里不再出现模板的品牌名（关于页说明「基于开源模板 cloudbase-miniapp-ai-starter」除外）
  const files = [];
  const walk = (dir) =>
    fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).forEach((e) => {
      const rel = path.posix.join(dir, e.name);
      if (e.isDirectory()) walk(rel);
      else if (/\.(wxml|json)$/.test(e.name)) files.push(rel);
    });
  ['pages', 'components', 'custom-tab-bar'].forEach(walk);
  files.concat(['app.json']).forEach((f) => assert.ok(!/CloudBase AI Starter/.test(read(f)), f));
  assert.strictEqual(require('../locales/zh').common.appName, '综合工具箱');
});
