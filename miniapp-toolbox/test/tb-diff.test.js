// 综合工具箱 · 文本对比（纯函数：Myers 差分、选项、上限、折叠）
const test = require('node:test');
const assert = require('node:assert');
const L = require('../pages/tools/diff/logic');

// 参照实现：动态规划求最长公共子序列长度
function lcs(a, b) {
  const dp = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i -= 1)
    for (let j = b.length - 1; j >= 0; j -= 1)
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  return dp[0][0];
}

function seeded(seed) {
  let s = seed;
  return () => {
    s = (s * 1103515245 + 12345) % 2147483648;
    return s / 2147483648;
  };
}

test('拆行：空文本 0 行，末尾换行不多算，兼容 \\r\\n', () => {
  assert.deepStrictEqual(L.splitLines(''), []);
  assert.deepStrictEqual(L.splitLines('a\nb\n'), ['a', 'b']);
  assert.deepStrictEqual(L.splitLines('a\r\nb\rc'), ['a', 'b', 'c']);
  assert.deepStrictEqual(L.splitLines('\n'), ['']);
});

test('随机 600 组：结果能还原两段文本，且改动行数最少（与 LCS 动态规划一致）', () => {
  const rnd = seeded(42);
  for (let trial = 0; trial < 600; trial += 1) {
    const make = () => Array.from({ length: Math.floor(rnd() * 25) }, () => 'abcde'[Math.floor(rnd() * 5)]);
    const a = make();
    const b = make();
    if (!a.length && !b.length) continue;
    const r = L.diffLines(a.join('\n'), b.join('\n'));
    assert.ok(r.ok);
    assert.deepStrictEqual(
      r.rows.filter((x) => x.type !== 'add').map((x) => x.text),
      a
    );
    assert.deepStrictEqual(
      r.rows.filter((x) => x.type !== 'del').map((x) => x.text),
      b
    );
    assert.strictEqual(
      r.stats.added + r.stats.removed,
      a.length + b.length - 2 * lcs(a, b),
      a.join('') + '|' + b.join('')
    );
    assert.strictEqual(r.approx, false);
  }
});

test('行号、统计、完全相同、一边为空', () => {
  const r = L.diffLines('示例公司周报\n负责人：张三\n下周计划', '示例公司周报\n负责人：李四\n下周计划\n备注');
  assert.deepStrictEqual(
    r.rows.map((x) => [x.type, x.a, x.b]),
    [
      ['eq', 1, 1],
      ['del', 2, ''],
      ['add', '', 2],
      ['eq', 3, 3],
      ['add', '', 4]
    ]
  );
  assert.deepStrictEqual(r.stats, { added: 2, removed: 1, same: 2 });
  assert.match(L.statsText(r.stats), /新增 2 行，删除 1 行，相同 2 行（共变化 3 行）/);
  const same = L.diffLines('a\nb', 'a\nb\n');
  assert.strictEqual(same.identical, true);
  const onlyNew = L.diffLines('', 'x\ny');
  assert.deepStrictEqual(onlyNew.stats, { added: 2, removed: 0, same: 0 });
  assert.strictEqual(L.diffLines('', '').ok, false);
});

test('选项：忽略首尾空格、忽略大小写', () => {
  assert.strictEqual(L.diffLines('  Hello ', 'hello').identical, false);
  assert.strictEqual(L.diffLines('  Hello ', 'Hello', { ignoreSpace: true }).identical, true);
  assert.strictEqual(L.diffLines('Hello', 'HELLO', { ignoreCase: true }).identical, true);
  assert.strictEqual(L.diffLines(' A', 'a ', { ignoreCase: true, ignoreSpace: true }).identical, true);
});

test('防卡死：行数和字数上限；改动太多时降级为整段替换，仍然正确', () => {
  const many = Array.from({ length: L.MAX_LINES + 1 }, (_, i) => 'l' + i).join('\n');
  assert.strictEqual(L.diffLines(many, 'x').ok, false);
  assert.strictEqual(L.diffLines('x'.repeat(L.MAX_CHARS + 1), 'x').ok, false);
  const a = Array.from({ length: 3000 }, (_, i) => 'line ' + i).join('\n');
  const b = Array.from({ length: 3000 }, (_, i) => 'other ' + i).join('\n');
  const t0 = Date.now();
  const r = L.diffLines(a, b);
  assert.ok(Date.now() - t0 < 3000, '应在几秒内返回');
  assert.strictEqual(r.approx, true);
  assert.deepStrictEqual(r.stats, { added: 3000, removed: 3000, same: 0 });
  // 降级阈值可调：小阈值下也能还原
  const small = L.diffLines('a\nb\nc\nd', 'x\ny\nc\nz', { maxEdit: 2 });
  assert.strictEqual(small.approx, true);
  assert.deepStrictEqual(
    small.rows.filter((x) => x.type !== 'add').map((x) => x.text),
    ['a', 'b', 'c', 'd']
  );
  assert.deepStrictEqual(
    small.rows.filter((x) => x.type !== 'del').map((x) => x.text),
    ['x', 'y', 'c', 'z']
  );
  // 开头结尾相同的大文本：只对中间做差分，很快
  const big = Array.from({ length: 3000 }, (_, i) => (i === 1500 ? 'changed' : 'line ' + i)).join('\n');
  const r2 = L.diffLines(a, big);
  assert.strictEqual(r2.approx, false);
  assert.deepStrictEqual(r2.stats, { added: 1, removed: 1, same: 2999 });
});

test('只看差异：前后各留 2 行，其余折叠；渲染最多 1500 行；复制文字带前缀', () => {
  const a = Array.from({ length: 20 }, (_, i) => 'l' + i);
  const b = a.slice();
  b[10] = 'changed';
  const r = L.diffLines(a.join('\n'), b.join('\n'));
  const folded = L.foldRows(r.rows);
  assert.deepStrictEqual(
    folded.map((x) => (x.type === 'fold' ? 'fold' + x.n : x.type)),
    ['fold8', 'eq', 'eq', 'del', 'add', 'eq', 'eq', 'fold7']
  );
  const view = L.viewRows(r.rows, { onlyChanges: true });
  assert.strictEqual(view.list[0].type, 'fold');
  assert.match(view.list[0].text, /省略 8 行/);
  assert.strictEqual(view.list.find((x) => x.type === 'add').mark, '+');
  assert.strictEqual(new Set(view.list.map((x) => x.key)).size, view.list.length, 'key 不重复');
  const long = L.diffLines('', Array.from({ length: 2000 }, (_, i) => 'n' + i).join('\n'));
  const v2 = L.viewRows(long.rows);
  assert.strictEqual(v2.list.length, L.MAX_RENDER);
  assert.strictEqual(v2.more, 2000 - L.MAX_RENDER);
  const text = L.toText(r);
  assert.ok(text.includes('- l10'));
  assert.ok(text.includes('+ changed'));
  assert.ok(text.includes('  l9'));
});
