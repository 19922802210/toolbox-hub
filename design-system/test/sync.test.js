'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { sync, withDeps, listComponents, main } = require('../scripts/sync');

function tmpdir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'dl-sync-'));
}

test('网页模块：复制四个文件和许可证，再次运行没有变化，--check 通过', () => {
  const dir = tmpdir();
  try {
    const first = sync('web', dir, {});
    assert.ok(first.stale.includes('vendor/dl-ui/dl-ui.css'));
    assert.ok(fs.existsSync(path.join(dir, 'vendor/dl-ui/LICENSE-phosphor.txt')));
    assert.match(fs.readFileSync(path.join(dir, 'vendor/dl-ui/VERSION'), 'utf8'), /内容哈希：[0-9a-f]{16}/);
    assert.deepEqual(sync('web', dir, {}).stale, []);
    assert.deepEqual(sync('web', dir, { check: true }).stale, []);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('--adapter 额外复制旧类名适配层', () => {
  const dir = tmpdir();
  try {
    const res = sync('web', dir, { adapter: true });
    assert.ok(res.files.includes('vendor/dl-ui/dl-adapter.css'));
    assert.ok(!sync('web', tmpdir(), {}).files.includes('vendor/dl-ui/dl-adapter.css'));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('--check 发现被改过的文件，且不写入', () => {
  const dir = tmpdir();
  try {
    sync('web', dir, {});
    const f = path.join(dir, 'vendor/dl-ui/dl-ui.js');
    fs.writeFileSync(f, '/* 改坏了 */');
    assert.deepEqual(sync('web', dir, { check: true }).stale, ['vendor/dl-ui/dl-ui.js']);
    assert.equal(fs.readFileSync(f, 'utf8'), '/* 改坏了 */');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('小程序：只选部分组件时自动带上依赖（dl-empty 依赖 dl-icon）', () => {
  assert.deepEqual(withDeps(['dl-empty']), ['dl-empty', 'dl-icon']);
  // 名字先校验再拼路径（U-12）：越界、绝对路径、大写、不是 dl- 开头的都直接报参数错误
  for (const bad of ['../dl-icon', '../../etc', '/tmp/dl-x', 'dl-icon/../../x', 'DL-ICON', 'icon', 'dl-']) {
    assert.throws(() => withDeps([bad]), /组件名只能是/, bad);
  }
  assert.ok(withDeps(['dl-state']).includes('dl-skeleton'));
  assert.ok(listComponents().length >= 18);
});

test('小程序：复制样式、工具、行为和组件，不碰其他文件，theme.json 默认不覆盖', () => {
  const dir = tmpdir();
  try {
    fs.writeFileSync(path.join(dir, 'app.json'), '{"pages":[]}');
    fs.writeFileSync(path.join(dir, 'theme.json'), '{"light":{}}');
    const res = sync('mp', dir, { components: ['dl-toast'] });
    for (const f of [
      'styles/dl-tokens.wxss',
      'utils/dl-ui.js',
      'utils/dl-chart.js',
      'behaviors/dl-theme.js',
      'components/dl-toast/index.js',
      'components/dl-icon/icons.wxss',
      'dl-ui.VERSION'
    ]) {
      assert.ok(res.files.includes(f), f);
    }
    assert.equal(fs.readFileSync(path.join(dir, 'app.json'), 'utf8'), '{"pages":[]}');
    assert.equal(fs.readFileSync(path.join(dir, 'theme.json'), 'utf8'), '{"light":{}}');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('参数写错时退出码 2，不会什么都没做就显示成功', () => {
  const orig = console.error;
  console.error = () => {};
  try {
    assert.equal(main(['oops', '.']), 2);
    assert.equal(main(['web']), 2);
    assert.equal(main(['web', '/不存在的目录']), 2);
    assert.equal(main(['web', '.', '--nope']), 2);
    assert.equal(main(['mp', os.tmpdir()]), 2);
    const dir = tmpdir();
    try {
      fs.writeFileSync(path.join(dir, 'app.json'), '{"pages":[]}');
      assert.equal(main(['mp', dir, '--components', 'dl-toast,../dl-icon']), 2);
      assert.deepEqual(fs.readdirSync(dir), ['app.json'], '参数错误时一个文件都不写');
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  } finally {
    console.error = orig;
  }
});
