'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { checkProject, main } = require('../check-miniprogram.js');

/** 在临时目录里写一个最小小程序，overrides 里的文件覆盖默认内容（值为 null 表示删除） */
function makeProject(overrides = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mp-check-'));
  const files = {
    'project.config.json': JSON.stringify({ appid: '', compileType: 'miniprogram' }),
    'app.json': JSON.stringify({
      pages: ['pages/index/index'],
      tabBar: {
        list: [
          { pagePath: 'pages/index/index', text: 'a' },
          { pagePath: 'pages/index/index', text: 'b' }
        ]
      },
      sitemapLocation: 'sitemap.json'
    }),
    'sitemap.json': '{}',
    'app.js': 'App({});',
    'pages/index/index.js': "const u = require('../../utils/u.js'); Page({ u });",
    'pages/index/index.wxml': '<view>{{ a }}</view>',
    'pages/index/index.json': '{"usingComponents":{"c":"/components/c/index"}}',
    'components/c/index.js': 'Component({});',
    'components/c/index.wxml': '<view/>',
    'components/c/index.json': '{"component":true}',
    'utils/u.js': 'module.exports = {};',
    ...overrides
  };
  for (const [f, content] of Object.entries(files)) {
    if (content === null) continue;
    fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true });
    fs.writeFileSync(path.join(dir, f), content);
  }
  return dir;
}
const rules = (dir, io) => checkProject(dir, io).map((p) => p.rule);

test('小程序检查：合格的最小项目没有问题 / a valid minimal project has no problems', () => {
  assert.deepEqual(rules(makeProject()), []);
});

test('小程序检查：appid、compileType、miniprogramRoot / appid, compileType, miniprogramRoot', () => {
  const cfg = (o) => ({
    'project.config.json': JSON.stringify({ appid: '', compileType: 'miniprogram', ...o })
  });
  assert.deepEqual(rules(makeProject(cfg({ appid: 'wx123' }))), ['appid']);
  assert.deepEqual(
    rules(makeProject(cfg({ appid: 'touristappid' }))),
    ['appid'],
    '不写死游客号 / no hard-coded tourist id'
  );
  assert.deepEqual(rules(makeProject(cfg({ appid: ['wx', '0123456789', 'abcdef'].join('') }))), []);
  assert.deepEqual(rules(makeProject(cfg({ compileType: 'plugin' }))), ['compile-type']);
  assert.deepEqual(rules(makeProject(cfg({ miniprogramRoot: 'nope/' }))), ['miniprogram-root']);
  assert.deepEqual(rules(makeProject({ 'project.config.json': '{oops' })), ['project-config']);
  assert.deepEqual(rules(makeProject({ 'app.json': '{oops' })), ['app-json']);
});

test('小程序检查：页面、tabBar、sitemap / pages, tabBar, sitemap', () => {
  const app = (o) => ({ 'app.json': JSON.stringify({ pages: ['pages/index/index'], ...o }) });
  assert.deepEqual(rules(makeProject(app({ pages: [] }))), ['pages']);
  assert.ok(rules(makeProject({ ...app({}), 'pages/index/index.wxml': null })).includes('page-files'));
  assert.deepEqual(rules(makeProject(app({ tabBar: { list: [{ pagePath: 'pages/index/index' }] } }))), ['tabbar']);
  const tabs = { list: [{ pagePath: 'pages/nope/x', iconPath: 'i.png' }, { pagePath: 'pages/index/index' }] };
  assert.deepEqual(rules(makeProject(app({ tabBar: tabs }))), ['tabbar', 'tabbar']);
  assert.deepEqual(rules(makeProject(app({ sitemapLocation: 'missing.json' }))), ['sitemap']);
});

test('小程序检查：json、组件、js 语法、require / json, components, js syntax, require', () => {
  assert.ok(rules(makeProject({ 'utils/bad.json': '{oops' })).includes('json'));
  assert.deepEqual(
    rules(
      makeProject({ 'pages/index/index.json': '{"usingComponents":{"c":"/components/none/index","p":"plugin://x/y"}}' })
    ),
    ['component']
  );
  assert.deepEqual(rules(makeProject({ 'components/c/index.json': '{}' })), ['component']);
  assert.deepEqual(rules(makeProject({ 'utils/u.js': 'const = ;' })), ['js-syntax']);
  assert.deepEqual(
    rules(makeProject({ 'utils/u.js': "const demo = wx.getAccountInfoSync().miniProgram.appId === 'touristappid';" })),
    ['tourist-appid']
  );
  assert.deepEqual(rules(makeProject({ 'utils/u.js': "require('./gone');" })), ['require']);
  assert.deepEqual(
    rules(makeProject({ 'utils/u.js': "require('./v'); module.exports = {};", 'utils/v/index.js': '' })),
    []
  );
});

test('小程序检查：编译警告和包大小 / compile warnings and package size', () => {
  const io = { build: () => ({ warnings: ['pages/index/index.wxml: 编译失败 boom'], files: [] }) };
  assert.deepEqual(rules(makeProject(), io), ['compile']);
  const big = makeProject({ 'assets/big.png': 'x'.repeat(2 * 1024 * 1024 + 1) });
  assert.deepEqual(rules(big), ['package-size']);
  const cfg = {
    appid: '',
    compileType: 'miniprogram',
    packOptions: {
      ignore: [
        { type: 'folder', value: 'assets' },
        { type: 'suffix', value: '.md' },
        { type: 'file', value: 'x.txt' },
        { type: 'other' }
      ]
    }
  };
  fs.writeFileSync(path.join(big, 'project.config.json'), JSON.stringify(cfg));
  assert.deepEqual(rules(big), []);
});

test('小程序检查：命令行 / command line', () => {
  const lines = [];
  const io = { out: (s) => lines.push(s), err: (s) => lines.push(s) };
  assert.equal(main([makeProject()], io), 0);
  assert.equal(main(['--json', makeProject({ 'utils/u.js': 'const = ;' })], io), 1);
  assert.equal(main(['--nope'], io), 2);
  assert.equal(main([], { ...io, findProjects: () => [] }), 0);
  const text = lines.join('\n');
  assert.match(text, /小程序检查 \/ mini program check: 1 个/);
  assert.match(text, /"rule": "js-syntax"/);
  assert.match(text, /unknown argument/);
  assert.match(text, /no mini program found/);
});
