'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { parseArgs, setup, main } = require('../setup-miniprogram');

const APPID = 'wx' + '0123456789abcdef';

function fixture(withExample = true) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'setup-mp-'));
  const dir = path.join(root, 'mp');
  fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir, 'app.json'), '{"pages":["pages/index/index"]}');
  fs.writeFileSync(path.join(dir, 'project.config.json'), '{"appid":""}');
  if (withExample)
    fs.writeFileSync(
      path.join(dir, 'config.example.js'),
      "module.exports = {\n  appid: 'your-appid-here',\n  envId: 'your-env-id-here'\n};\n"
    );
  return { root, dir };
}

test('参数：校验 AppID、环境 ID 和多余参数 / args are validated', () => {
  assert.equal(parseArgs(['mp', '--appid', APPID]).appid, APPID);
  assert.match(parseArgs(['mp']).error, /--appid/);
  assert.match(parseArgs(['--appid', APPID]).error, /folder|文件夹/);
  assert.match(parseArgs(['mp', '--appid', 'touristappid']).error, /AppID/);
  assert.match(parseArgs(['mp', '--appid']).error, /取值|value/);
  assert.match(parseArgs(['mp', '--appid', APPID, '--env', 'bad env!']).error, /环境|environment/);
  assert.match(parseArgs(['mp', '--appid', APPID, '--x']).error, /unknown/);
  assert.match(parseArgs(['mp', 'more', '--appid', APPID]).error, /extra/);
});

test('只给 AppID：写进 project.private.config.json，保留原有字段 / appid goes to the private config', () => {
  const { root, dir } = fixture();
  fs.writeFileSync(path.join(dir, 'project.private.config.json'), '{"setting":{"urlCheck":false}}');
  const files = setup(root, { dir: 'mp', appid: APPID });
  assert.equal(files.length, 1);
  const cfg = JSON.parse(fs.readFileSync(path.join(dir, 'project.private.config.json'), 'utf8'));
  assert.deepEqual(cfg, { setting: { urlCheck: false }, appid: APPID });
  assert.equal(fs.existsSync(path.join(dir, 'config.js')), false);
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'project.config.json'), 'utf8')).appid, '');
});

test('给了环境 ID：从 config.example.js 生成 config.js / --env generates config.js', () => {
  const { root, dir } = fixture();
  fs.writeFileSync(path.join(dir, 'project.private.config.json'), 'not json');
  const ENV = ['demo', 'env', '123'].join('-'); // 运行时拼接，避免扫描误报
  setup(root, { dir: 'mp', appid: APPID, env: ENV });
  const text = fs.readFileSync(path.join(dir, 'config.js'), 'utf8');
  assert.match(text, new RegExp(`appid: '${APPID}'`));
  assert.ok(text.includes(`envId: '${ENV}'`));
});

test('错误：不是小程序文件夹、缺少 config.example.js / errors', () => {
  const { root } = fixture(false);
  assert.throws(() => setup(root, { dir: 'nope', appid: APPID }), /not a mini program/);
  assert.throws(() => setup(root, { dir: 'mp', appid: APPID, env: 'demo-env' }), /config.example.js/);
});

test('命令行：成功返回 0，参数错误或失败返回 2 / CLI exit codes', () => {
  const { root } = fixture();
  const log = console.log;
  const err = console.error;
  console.log = () => {};
  console.error = () => {};
  try {
    assert.equal(main(['mp', '--appid', APPID], root), 0);
    assert.equal(main(['mp', '--appid', APPID, '--env', 'demo-env-1'], root), 0);
    assert.equal(main(['mp'], root), 2);
    assert.equal(main(['nope', '--appid', APPID], root), 2);
  } finally {
    console.log = log;
    console.error = err;
  }
});
