// 综合工具箱 · 8 个新工具的页面流程：输入 → 结果 → 复制（假 wx，Node 模拟，不是真机）
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { ROOT, load, ev, input, lastToast, cleanup } = require('./tb-harness');
const { TOOLS } = require('../config/tools');
const { ICONS } = require('../utils/icons');

const NEW = ['rmb', 'loan', 'countdown', 'diff', 'radix', 'color', 'regex', 'random'];
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

test.afterEach(cleanup);

test('注册：8 个新工具在 config/tools.js 末尾、app.json 里有页面、图标存在、有中英文名称和搜索关键词', () => {
  const app = JSON.parse(read('app.json'));
  assert.deepStrictEqual(
    TOOLS.slice(11).map((t) => t.id),
    NEW
  );
  NEW.forEach((id) => {
    const t = TOOLS.find((x) => x.id === id);
    assert.ok(app.pages.includes(`pages/tools/${id}/index`), id);
    assert.ok(ICONS[t.icon], id + ' 图标 ' + t.icon);
    assert.ok(t.keywords.length > 6);
    ['js', 'json', 'wxml', 'wxss'].forEach((ext) =>
      assert.ok(fs.existsSync(path.join(ROOT, `pages/tools/${id}/index.${ext}`)))
    );
    assert.ok(fs.existsSync(path.join(ROOT, `pages/tools/${id}/logic.js`)));
    assert.match(read(`pages/tools/${id}/index.wxss`), /@import ["']\.\.\/tools\.wxss["'];/);
    assert.match(read(`pages/tools/${id}/index.js`), new RegExp(`navTitleKey: 'tools\\.${id}\\.name'`));
  });
});

test('人民币大写：示例 → 三行结果 → 单行复制与复制全部；负数开关；非法输入提示', async () => {
  const env = load('pages/tools/rmb/index');
  assert.deepStrictEqual(env.inst.data.rows, []);
  env.inst.onCopy();
  assert.strictEqual(env.log.clip, null, '没有结果时不写剪贴板');
  env.inst.onExample(ev({ value: '107000.53' }));
  assert.deepStrictEqual(
    env.inst.data.rows.map((r) => r.value),
    ['壹拾万零柒仟元伍角叁分', '107,000.53', '¥107,000.53']
  );
  await env.inst.onCopyRow(ev({ value: env.inst.data.rows[0].value }));
  assert.strictEqual(env.log.clip, '壹拾万零柒仟元伍角叁分');
  env.inst.onToggleSign();
  env.inst.onTogglePrefix();
  assert.strictEqual(env.inst.data.rows[0].value, '人民币负壹拾万零柒仟元伍角叁分');
  await env.inst.onCopy();
  assert.match(env.log.clip, /^大写：人民币负壹拾万零柒仟元伍角叁分\n千分位：-107,000\.53\n金额写法：-¥107,000\.53$/);
  env.inst.onInput(input('12a'));
  assert.ok(env.inst.data.error);
  assert.deepStrictEqual(env.inst.data.rows, []);
  env.inst.onInput(input('1.234'));
  assert.ok(env.inst.data.upperError, '小数超过两位时只给千分位');
  assert.strictEqual(env.inst.data.rows.length, 1);
  env.inst.onClear();
  assert.deepStrictEqual([env.inst.data.input, env.inst.data.negative, env.inst.data.rows.length], ['', false, 0]);
});

test('房贷计算：三项填好自动计算；切换方式；明细条数；复制；清空', async () => {
  const env = load('pages/tools/loan/index');
  assert.strictEqual(env.inst.data.months, '360');
  env.inst.onAmount(input('100'));
  assert.deepStrictEqual(env.inst.data.summary, [], '年利率没填时不计算也不报错');
  assert.strictEqual(env.inst.data.error, '');
  env.inst.onRate(input('3.1'));
  assert.strictEqual(env.inst.data.summary[0].value, '4,270.16 元');
  assert.strictEqual(env.inst.data.schedule.length, 12);
  assert.match(env.inst.data.compare, /少付利息/);
  env.inst.onPickCount(ev({ n: 0 }));
  assert.strictEqual(env.inst.data.schedule.length, 360);
  env.inst.onPickMethod(ev({ key: 'epr' }));
  assert.strictEqual(env.inst.data.summary[0].value, '5,361.11 元');
  env.inst.onPickTerm(ev({ months: '120' }));
  assert.strictEqual(env.inst.data.schedule.length, 120);
  env.inst.onPickUnit(ev({ key: 'yuan' }));
  assert.strictEqual(env.inst.data.error, '', '单位改成元：100 元贷 120 期也能算');
  assert.strictEqual(env.inst.data.summary.find((x) => x.label === '贷款本金').value, '100.00 元');
  env.inst.onAmount(input('abc'));
  assert.match(env.inst.data.error, /大于 0/);
  assert.deepStrictEqual(env.inst.data.summary, []);
  env.inst.onAmount(input('1000000'));
  await env.inst.onCopy();
  assert.match(env.log.clip, /等额本息：每月/);
  env.inst.onClear();
  assert.deepStrictEqual([env.inst.data.amount, env.inst.data.rate, env.inst.data.summary.length], ['', '', 0]);
});

test('倒数日：添加（校验）→ 列表 → 置顶上限 → 修改 → 复制 → 删除（二次确认）', async () => {
  const env = load('pages/tools/countdown/index');
  assert.strictEqual(env.inst.data.state, 'ready');
  assert.deepStrictEqual(env.inst.data.list, []);
  await env.inst.onSave();
  assert.match(env.inst.data.formError, /名称/);
  env.inst.onTitle(input('示例公司周年庆'));
  await env.inst.onSave();
  assert.match(env.inst.data.formError, /日期/);
  env.inst.onPickDate(input('2027-01-11'));
  env.inst.onPickRepeat(ev({ key: 'yearly' }));
  env.inst.onTogglePinForm();
  await env.inst.onSave();
  assert.strictEqual(env.inst.data.formError, '');
  assert.strictEqual(env.inst.data.list.length, 1);
  assert.strictEqual(env.inst.data.list[0].pinned, true);
  assert.deepStrictEqual(env.inst.data.form, { title: '', date: '', repeat: 'none', pinned: false }, '保存后清空表单');
  const stored = env.get('countdowns');
  assert.strictEqual(stored.v, 1);
  assert.strictEqual(stored.items[0].title, '示例公司周年庆');
  // 再加 3 条并都置顶：第 4 个置顶被拒绝
  for (const [title, date] of [
    ['项目截止', '2027-01-20'],
    ['张三生日', '1990-06-01'],
    ['入职纪念', '2023-03-01']
  ]) {
    env.inst.onTitle(input(title));
    env.inst.onPickDate(input(date));
    await env.inst.onSave();
  }
  assert.strictEqual(env.inst.data.list.length, 4);
  const ids = env.inst.data.list.filter((x) => !x.pinned).map((x) => x.id);
  await env.inst.onTogglePin(ev({ id: ids[0] }));
  await env.inst.onTogglePin(ev({ id: ids[1] }));
  await env.inst.onTogglePin(ev({ id: ids[2] }));
  assert.match(lastToast(env), /最多置顶 3 条/);
  assert.strictEqual(env.get('countdowns').items.filter((x) => x.pinned).length, 3);
  // 修改
  const target = env.inst.data.list.find((x) => x.title === '项目截止');
  env.inst.onEdit(ev({ id: target.id }));
  assert.strictEqual(env.inst.data.editingId, target.id);
  assert.strictEqual(env.log.scrolls, 1, '回到页顶的表单');
  env.inst.onTitle(input('项目验收'));
  await env.inst.onSave();
  assert.ok(env.get('countdowns').items.some((x) => x.title === '项目验收'));
  assert.strictEqual(env.inst.data.editingId, '');
  // 复制
  const row = env.inst.data.list.find((x) => x.title === '项目验收');
  await env.inst.onCopyItem(ev({ id: row.id }));
  assert.strictEqual(env.log.clip, row.copy);
  await env.inst.onCopy();
  assert.strictEqual(env.log.clip.split('\n').length, 4);
  // 删除：取消确认不删，确认后删
  env.log.confirm = false;
  await env.inst.onDelete(ev({ id: row.id }));
  assert.strictEqual(env.inst.data.list.length, 4);
  env.log.confirm = true;
  await env.inst.onDelete(ev({ id: row.id }));
  assert.strictEqual(env.inst.data.list.length, 3);
  assert.ok(
    env.log.modals.every((m) => m.confirmColor === '#E5484D'),
    '危险操作红色确认'
  );
});

test('倒数日：读到损坏的数据先显示能识别的部分，保存前另存原值；存储写满时提示', async () => {
  const broken = { v: 1, items: [{ id: 'cd_ok', title: '可读的', date: '2027-01-01', repeat: 'none' }, { id: 'bad' }] };
  const env = load('pages/tools/countdown/index', { storage: { countdowns: broken } });
  assert.ok(env.inst.data.brokenNote);
  assert.strictEqual(env.inst.data.list.length, 1);
  env.inst.onTitle(input('新的'));
  env.inst.onPickDate(input('2027-02-01'));
  await env.inst.onSave();
  assert.deepStrictEqual(env.get('countdowns:broken'), broken, '原值另存了一份');
  assert.strictEqual(env.get('countdowns').items.length, 2);
  assert.strictEqual(env.inst.data.brokenNote, '');
  // 写入失败：提示，列表不变
  global.wx.setStorageSync = () => {
    throw new Error('full');
  };
  env.inst.onTitle(input('写不进去'));
  env.inst.onPickDate(input('2027-03-01'));
  await env.inst.onSave();
  assert.match(lastToast(env), /存储空间不足/);
  assert.strictEqual(env.inst.data.list.length, 2);
});

test('文本对比：对比 → 统计与着色行 → 只看差异 → 交换 → 复制；空输入提示', async () => {
  const env = load('pages/tools/diff/index');
  await env.inst.onRun();
  assert.ok(env.inst.data.error);
  env.inst.onInputA(input('a\nb\nc'));
  env.inst.onInputB(input('a\nB\nc\nd'));
  await env.inst.onRun();
  assert.strictEqual(env.inst.data.done, true);
  assert.deepStrictEqual(env.inst.data.stats, { added: 2, removed: 1, same: 2 });
  assert.deepStrictEqual(
    env.inst.data.rows.map((r) => r.type),
    ['eq', 'del', 'add', 'eq', 'add']
  );
  env.inst.onToggle(ev({ key: 'ignoreCase' }));
  assert.deepStrictEqual(env.inst.data.stats, { added: 1, removed: 0, same: 3 }, '切换选项后自动重算');
  env.inst.onToggleOnly();
  assert.strictEqual(env.inst.data.onlyChanges, true);
  env.inst.onSwap();
  assert.deepStrictEqual([env.inst.data.a, env.inst.data.b], ['a\nB\nc\nd', 'a\nb\nc']);
  assert.deepStrictEqual(env.inst.data.stats, { added: 0, removed: 1, same: 3 });
  await env.inst.onCopy();
  assert.match(env.log.clip, /^文本对比结果/);
  await env.inst.onCopyStats();
  assert.match(env.log.clip, /删除 1 行/);
  env.inst.onClear();
  assert.strictEqual(env.inst.data.done, false);
  env.log.clip = null;
  env.inst.onCopy();
  assert.strictEqual(env.log.clip, null);
});

test('进制转换：输入 → 五种进制；切换原进制重新解释；非法字符提示；单行与全部复制', async () => {
  const env = load('pages/tools/radix/index');
  env.inst.onInput(input('255'));
  assert.deepStrictEqual(
    env.inst.data.rows.map((r) => r.value),
    ['11111111', '377', '255', 'FF', '73']
  );
  assert.match(env.inst.data.bitsText, /8 位/);
  env.inst.onPickFrom(ev({ base: 16 }));
  assert.strictEqual(env.inst.data.rows[2].value, '597');
  env.inst.onToggleUpper();
  env.inst.onInput(input('ff'));
  assert.strictEqual(env.inst.data.rows[3].value, 'ff');
  env.inst.onPickFrom(ev({ base: 8 }));
  assert.match(env.inst.data.error, /不是 8 进制/);
  assert.deepStrictEqual(env.inst.data.rows, []);
  env.inst.onInput(input('777'));
  await env.inst.onCopyRow(ev({ value: env.inst.data.rows[3].value }));
  assert.strictEqual(env.log.clip, '1ff');
  await env.inst.onCopy();
  assert.match(env.log.clip, /^二进制：111111111\n/);
});

test('颜色转换：示例 → 三种写法与对比度；单行复制；非法输入提示', async () => {
  const env = load('pages/tools/color/index');
  env.inst.onSample(ev({ value: '#FF7A1A' }));
  assert.strictEqual(env.inst.data.hex, '#FF7A1A');
  assert.deepStrictEqual(
    env.inst.data.rows.map((r) => r.value),
    ['#FF7A1A', 'rgb(255, 122, 26)', 'hsl(25, 100%, 55%)']
  );
  assert.deepStrictEqual(
    env.inst.data.contrast.map((c) => c.pass),
    [false, true]
  );
  assert.match(env.inst.data.better, /黑色/);
  await env.inst.onCopyRow(ev({ value: 'rgb(255, 122, 26)' }));
  assert.strictEqual(env.log.clip, 'rgb(255, 122, 26)');
  env.inst.onInput(input('not a color'));
  assert.ok(env.inst.data.error);
  assert.strictEqual(env.inst.data.hex, '');
  env.log.clip = null;
  env.inst.onCopy();
  assert.strictEqual(env.log.clip, null);
});

test('正则测试：示例 → 匹配与分组 → 高亮 → 复制；高风险写法被拦下；切换标志位', async () => {
  const env = load('pages/tools/regex/index');
  assert.deepStrictEqual(
    env.inst.data.examples.map((x) => x.key),
    ['date', 'amount', 'cjk'],
    '中文界面的示例'
  );
  env.inst.onExample(ev({ key: 'date' }));
  assert.ok(env.inst.data.text.includes('2026-12-30'), '文本为空时填入示例文本');
  await env.inst.onRun();
  assert.strictEqual(env.inst.data.countText, '共 2 处匹配');
  assert.strictEqual(env.inst.data.matches[0].groups.length, 3);
  assert.ok(env.inst.data.segments.some((s) => s.hit));
  await env.inst.onCopy();
  assert.strictEqual(env.log.clip, '2026-12-30\n2027-01-05');
  await env.inst.onCopyPattern();
  assert.strictEqual(env.log.clip, '/(\\d{4})-(\\d{2})-(\\d{2})/g');
  env.inst.onToggleFlag(ev({ key: 'g' }));
  assert.strictEqual(env.inst.data.flags, '');
  await env.inst.onRun();
  assert.strictEqual(env.inst.data.matches.length, 1);
  assert.match(env.inst.data.limitNote, /只找第一处/);
  env.inst.onToggleFlag(ev({ key: 'i' }));
  env.inst.onToggleFlag(ev({ key: 'g' }));
  assert.strictEqual(env.inst.data.flags, 'gi');
  env.inst.onPattern(input('(a+)+$'));
  env.inst.onText(input('a'.repeat(30) + 'b'));
  await env.inst.onRun();
  assert.match(env.inst.data.error, /已拦下/);
  assert.strictEqual(env.inst.data.done, false);
  env.inst.onPattern(input('(unclosed'));
  await env.inst.onRun();
  assert.match(env.inst.data.error, /写法有误/);
});

test('随机抽签：优先 wx.getRandomValues；名单去重统计；不重复抽取；超过人数提示；复制', async () => {
  let asked = 0;
  const env = load('pages/tools/random/index', {
    wx: {
      getRandomValues: (o) => {
        asked += 1;
        const buf = new Uint8Array(o.length);
        require('node:crypto').randomFillSync(buf);
        o.success({ randomValues: buf.buffer });
      }
    }
  });
  env.inst.onNames(input('张三\n李四\n王五\n张三\n\n赵六'));
  assert.match(env.inst.data.namesInfo, /共 4 人，已去掉重复 1 个/);
  env.inst.onDrawCount(input('5'));
  await env.inst.onGo();
  assert.match(env.inst.data.error, /只有 4 人/);
  assert.strictEqual(asked, 0, '参数不对时不取随机数');
  env.inst.onDrawCount(input('3'));
  await env.inst.onGo();
  assert.strictEqual(asked, 1);
  assert.strictEqual(env.inst.data.result.length, 3);
  assert.strictEqual(new Set(env.inst.data.result).size, 3);
  assert.strictEqual(env.inst.data.sourceNote, '', '系统随机数可用时不提示');
  await env.inst.onCopy();
  assert.strictEqual(env.log.clip.split('\n').length, 3);
  // 随机数
  env.inst.onPickMode(ev({ key: 'number' }));
  assert.deepStrictEqual(env.inst.data.result, [], '切换模式清空结果');
  env.inst.onMin(input('1'));
  env.inst.onMax(input('6'));
  env.inst.onNumCount(input('6'));
  env.inst.onToggleSort();
  await env.inst.onGo();
  assert.deepStrictEqual(env.inst.data.result, ['1', '2', '3', '4', '5', '6']);
  env.inst.onNumCount(input('7'));
  await env.inst.onGo();
  assert.match(env.inst.data.error, /最多取 6 个/);
  // 骰子
  env.inst.onPickMode(ev({ key: 'dice' }));
  env.inst.onPickDice(ev({ n: 3 }));
  env.inst.onPickSides(ev({ n: 20 }));
  await env.inst.onGo();
  assert.strictEqual(env.inst.data.result.length, 3);
  assert.ok(env.inst.data.result.every((v) => Number(v) >= 1 && Number(v) <= 20));
  assert.match(env.inst.data.totalText, /合计/);
});

test('随机抽签：没有 wx.getRandomValues 时退回 Math.random 并提示', async () => {
  const env = load('pages/tools/random/index');
  env.inst.onNames(input('张三\n李四'));
  await env.inst.onGo();
  assert.strictEqual(env.inst.data.result.length, 1);
  assert.match(env.inst.data.sourceNote, /Math\.random/);
});

test('每个新工具：没有结果时点复制只提示不写剪贴板；进入时写最近使用', async () => {
  for (const id of NEW) {
    const env = load(`pages/tools/${id}/index`);
    const before = env.log.toasts.length;
    await env.inst.onCopy();
    assert.strictEqual(env.log.clip, null, id);
    assert.ok(env.log.toasts.length > before, id + ' 没有提示');
    const recent = env.get('recent');
    assert.strictEqual(recent[0].key, 'tool:' + id);
    cleanup();
  }
});
