'use strict';
// 档案盒：校验、借还记录与逾期、批量导入解析（表头识别、别名、限制）、合并、筛选排序
const test = require('node:test');
const assert = require('node:assert/strict');
const B = require('../js/boxes.js');

const box = (o) =>
  Object.assign(
    { code: 'A1', name: '合同', location: '', status: 'in', borrower: '', borrowDate: '', dueDate: '', remark: '' },
    o
  );
const keys = (errs) => errs.map((e) => e.key);

test('校验：必填、长度、状态、借出必填项、日期先后', () => {
  assert.deepEqual(B.validateBox(box()), []);
  assert.deepEqual(keys(B.validateBox(box({ code: ' ', name: '' }))), ['err.box.codeRequired', 'err.box.nameRequired']);
  assert.deepEqual(keys(B.validateBox(box({ status: '丢了' }))), ['err.box.status']);
  assert.deepEqual(keys(B.validateBox(box({ status: 'out' }))), [
    'err.box.borrowerRequired',
    'err.box.borrowDateRequired'
  ]);
  assert.deepEqual(B.validateBox(box({ status: 'out', borrower: '张三', borrowDate: '2026-12-01' })), []);
  assert.deepEqual(
    keys(B.validateBox(box({ status: 'out', borrower: '张三', borrowDate: '2026-12-10', dueDate: '2026-12-01' }))),
    ['err.box.dueBeforeBorrow']
  );
  assert.deepEqual(keys(B.validateBox(box({ borrowDate: '2026-02-30' }))), ['err.box.dateFormat']);
  assert.deepEqual(keys(B.validateBox(box({ name: '名'.repeat(61) }))), ['err.box.tooLong']);
  assert.deepEqual(keys(B.validateBox(box({ remark: 'r'.repeat(201) }))), ['err.box.tooLong']);
  assert.deepEqual(B.validateBox(box({ name: '名'.repeat(60) })), []);
});

test('规范化：全角转半角；不是借出状态时清掉借出人和日期（回归：上一版归还后旧借出人还留着）', () => {
  const n = B.normalizeBox(box({ code: '　ＤＡ－００１ ', status: 'in', borrower: '张三', borrowDate: '2026-12-01' }));
  assert.equal(n.code, 'DA-001');
  assert.equal(n.borrower, '');
  assert.equal(n.borrowDate, '');
  assert.equal(B.codeKey('da-001'), B.codeKey('ＤＡ－００１'));
  const boxes = [{ id: 'x', code: 'DA-001' }];
  assert.equal(B.codeTaken(boxes, 'da-001', null), true);
  assert.equal(B.codeTaken(boxes, 'da-001', 'x'), false);
});

test('借还记录：借出、改借出信息、归还、再借', () => {
  const b0 = Object.assign({ id: 'b1', history: [] }, box());
  const r1 = B.borrowBox(b0, { borrower: '张三', borrowDate: '2026-12-01', dueDate: '2026-12-15' }, '2026-12-01');
  assert.deepEqual(r1.errors, []);
  assert.equal(r1.box.status, 'out');
  assert.equal(r1.box.history.length, 1);
  assert.equal(r1.box.history[0].returnDate, '');
  assert.equal(b0.status, 'in'); // 不修改原对象
  const r2 = B.returnBox(r1.box, '2026-12-20', '缺页已补');
  assert.equal(r2.status, 'in');
  assert.equal(r2.borrower, '');
  assert.deepEqual([r2.history[0].returnDate, r2.history[0].note], ['2026-12-20', '缺页已补']);
  const r3 = B.borrowBox(r2, { borrower: '李四', borrowDate: '2026-12-21', dueDate: '' }, '2026-12-21');
  assert.equal(r3.box.history.length, 2);
  // 借出中改借出人：视为更正，不新开记录
  const next = B.normalizeBox(Object.assign({}, r3.box, { borrower: '王五' }));
  const h = B.nextHistory(r3.box, next, '2026-12-22');
  assert.equal(h.length, 2);
  assert.equal(h[1].borrower, '王五');
  // 借出时缺借出人：报错，原对象不变
  const bad = B.borrowBox(b0, { borrower: '', borrowDate: '2026-12-01', dueDate: '' }, '2026-12-01');
  assert.deepEqual(keys(bad.errors), ['err.box.borrowerRequired']);
  assert.equal(bad.box, b0);
});

test('借还记录：旧版本迁移来的「借出中但没有记录」，归还时补一条完整记录', () => {
  const legacy = Object.assign(
    { id: 'b', history: [] },
    box({ status: 'out', borrower: '张三', borrowDate: '2026-11-01' })
  );
  const r = B.returnBox(legacy, '2026-12-01');
  assert.equal(r.history.length, 1);
  assert.deepEqual(
    [r.history[0].borrower, r.history[0].outDate, r.history[0].returnDate],
    ['张三', '2026-11-01', '2026-12-01']
  );
  // 记录条数有上限
  let b = Object.assign({ id: 'c', history: [] }, box());
  for (let i = 0; i < 120; i++) {
    b = B.borrowBox(b, { borrower: '张三', borrowDate: '2026-01-01', dueDate: '' }, '2026-01-01').box;
    b = B.returnBox(b, '2026-01-02');
  }
  assert.equal(b.history.length, B.LIMITS.historyPerBox);
});

test('逾期：借出中且过了应还日期；默认应还日期', () => {
  const out = box({ status: 'out', borrower: '张三', borrowDate: '2026-12-01', dueDate: '2026-12-15' });
  assert.equal(B.overdueDays(out, '2026-12-15'), 0);
  assert.equal(B.overdueDays(out, '2026-12-16'), 1);
  assert.equal(B.overdueDays(out, '2027-01-01'), 17);
  assert.equal(B.overdueDays(box({ dueDate: '2026-12-01' }), '2027-01-01'), 0); // 在库不算
  assert.equal(B.overdueDays(box({ status: 'out', borrower: 'a', borrowDate: '2026-12-01' }), '2027-01-01'), 0); // 没有应还日期
  assert.equal(B.defaultDueDate('2026-12-25', 14), '2027-01-08');
  assert.equal(B.defaultDueDate('2026-12-25', 0), '');
  assert.equal(B.defaultDueDate('', 14), '');
});

test('导入：带表头的制表符文本（从 Excel 复制），日期多种写法，重复编号', () => {
  const txt =
    '编号\t名称\t状态\t借出人\t借出日期\nDA-1\t合同\t借出\t张三\t2026/12/3\nDA-2\t台账\t\t\t\nda-1\t重复\t在库\t\t\nDA-3\t\t在库\t\t\n\n';
  const r = B.parseBoxText(txt);
  assert.equal(r.fatal, null);
  assert.deepEqual(r.header, ['code', 'name', 'status', 'borrower', 'borrowDate']);
  assert.equal(r.total, 4);
  assert.equal(r.valid.length, 2);
  assert.equal(r.valid[0].borrowDate, '2026-12-03');
  assert.equal(r.valid[1].status, 'in');
  assert.equal(r.errors.length, 2);
  assert.deepEqual(keys(r.errors[0].errors), ['err.import.duplicateInFile']); // 大小写不同也算重复
  assert.equal(r.errors[0].line, 4);
  assert.deepEqual(keys(r.errors[1].errors), ['err.box.nameRequired']);
});

test('回归：表头带空格、星号、括号说明、英文表头也能识别（上一版只认完全一致的写法）', () => {
  const a = B.parseBoxRows([
    ['序号', ' 编号* ', '名称（必填）', '存放 位置', '状态：'],
    [1, 'A1', '合同', 'A 区', '在库']
  ]);
  assert.deepEqual(a.header, ['code', 'name', 'location', 'status']);
  assert.equal(a.valid[0].location, 'A 区');
  const b = B.parseBoxRows([
    ['Code', 'Name', 'Status', 'Borrower', 'Borrow Date', 'Due Date', 'Notes'],
    ['E1', 'Contracts', 'Out', 'Li Si', '2026-12-05', '2026-12-19', 'x']
  ]);
  assert.deepEqual(b.header, ['code', 'name', 'status', 'borrower', 'borrowDate', 'dueDate', 'remark']);
  assert.equal(b.valid[0].status, 'out');
  assert.equal(b.valid[0].dueDate, '2026-12-19');
});

test('本工具导出的中英文列名都能在导入时识别回对应字段', () => {
  const packs = { zh: require('../i18n/zh-CN.js'), en: require('../i18n/en.js') };
  for (const lang of Object.keys(packs)) {
    for (const f of ['code', 'name', 'location', 'status', 'borrower', 'borrowDate', 'dueDate', 'remark']) {
      const label = packs[lang]['box.col.' + f];
      const r = B.findHeader([[label, packs[lang]['box.col.' + (f === 'code' ? 'name' : 'code')]]]);
      assert.ok(r, lang + ' ' + label);
      assert.equal(r.map[f], 0, lang + ' 列名「' + label + '」没有识别成 ' + f);
    }
    for (const s of B.STATUS) assert.equal(B.statusOf(packs[lang]['box.status.' + s]), s, lang + ' ' + s);
  }
});

test('导入：表头不在第一行（例如本工具导出的台账上面有标题行）', () => {
  const rows = [
    ['示例广场 安全部 档案盒台账（2026-12-30）'],
    ['筛选条件：状态：借出'],
    ['编号', '名称', '存放位置', '状态'],
    ['A1', '合同', '', '借出']
  ];
  const r = B.parseBoxRows(rows);
  assert.deepEqual(r.header, ['code', 'name', 'location', 'status']);
  assert.equal(r.total, 1);
  assert.deepEqual(keys(r.errors[0].errors), ['err.box.borrowerRequired', 'err.box.borrowDateRequired']);
  assert.equal(r.errors[0].line, 4); // 行号对应原表格
});

test('导入：有表头但缺编号或名称列时直接说明缺哪一列（回归：上一版逐行报「编号不能为空」）', () => {
  const r = B.parseBoxRows([
    ['名称', '状态', '备注'],
    ['合同', '在库', '']
  ]);
  assert.equal(r.fatal.key, 'err.import.missingColumns');
  assert.deepEqual(r.fatal.params.fields, ['code']);
  assert.equal(r.valid.length, 0);
});

test('导入：没有表头按默认列序；带引号的 CSV；中文逗号；状态别名；Excel 日期序列号', () => {
  const r = B.parseBoxText(
    'DA-9,"示例公司合同, 一",A区,待整改,,,,"封面""破损"""\nDA-10，李四借阅件，B区，已借出，李四，2026-12-05，2026-12-19，'
  );
  assert.equal(r.header, null);
  assert.equal(r.valid.length, 2);
  assert.equal(r.valid[0].name, '示例公司合同, 一');
  assert.equal(r.valid[0].status, 'pending');
  assert.equal(r.valid[0].remark, '封面"破损"');
  assert.equal(r.valid[1].status, 'out');
  assert.equal(r.valid[1].dueDate, '2026-12-19');
  const x = B.parseBoxRows([
    ['名称', '编号', '状态', '借出人', '日期'],
    ['合同', 'E1', '借出', '张三', 46385],
    ['台账', 'E2', 'In stock', '', '']
  ]);
  assert.equal(x.valid[0].borrowDate, '2026-12-29');
  assert.equal(x.valid[1].status, 'in');
});

test('导入：非借出状态的借出人会被忽略并给出提示', () => {
  const r = B.parseBoxRows([
    ['编号', '名称', '状态', '借出人'],
    ['A1', '合同', '在库', '张三']
  ]);
  assert.equal(r.valid[0].borrower, '');
  assert.deepEqual(
    r.warnings.map((w) => [w.line, w.key]),
    [[2, 'warn.import.borrowerIgnored']]
  );
});

test('导入限制：行数、粘贴长度、空内容', () => {
  const rows = [['编号', '名称']];
  for (let i = 0; i < 12; i++) rows.push(['A' + i, 'n']);
  const r = B.parseBoxRows(rows, { maxRows: 10 });
  assert.equal(r.fatal.key, 'err.import.tooManyRows');
  assert.deepEqual(r.fatal.params, { max: 10, count: 12 });
  assert.equal(B.parseBoxRows(rows, { maxRows: 12 }).valid.length, 12);
  assert.equal(B.parseBoxText('x'.repeat(B.LIMITS.pasteChars + 1)).fatal.key, 'err.import.tooLarge');
  assert.equal(B.parseBoxText('\n \n').fatal.key, 'err.import.empty');
  assert.equal(B.parseBoxRows(null).fatal.key, 'err.import.empty');
  // 默认上限 5000 行
  const big = [['编号', '名称']];
  for (let i = 0; i < 5001; i++) big.push(['B' + i, 'n']);
  assert.equal(B.parseBoxRows(big).fatal.key, 'err.import.tooManyRows');
});

test('合并：跳过 / 覆盖（保留 id 与借还记录）、总数上限', () => {
  const ex = [
    Object.assign(
      {
        id: 'b1',
        history: [{ id: 'l1', borrower: '张三', outDate: '2026-11-01', dueDate: '', returnDate: '2026-11-05' }]
      },
      box({ code: 'A', name: '旧' })
    )
  ];
  const inc = [box({ code: 'a', name: '新' }), box({ code: 'B', name: 'b' })];
  const s = B.mergeBoxes(ex, inc, 'skip', '2026-12-30');
  assert.deepEqual([s.added, s.skipped, s.overwritten], [1, 1, 0]);
  assert.equal(s.boxes[0].name, '旧');
  const o = B.mergeBoxes(ex, inc, 'overwrite', '2026-12-30');
  assert.deepEqual([o.added, o.skipped, o.overwritten], [1, 0, 1]);
  assert.equal(o.boxes[0].name, '新');
  assert.equal(o.boxes[0].id, 'b1');
  assert.equal(o.boxes[0].history.length, 1);
  assert.equal(ex.length, 1); // 不修改原数组
  // 导入借出状态会开一条借出记录
  const out = B.mergeBoxes(
    [],
    [box({ code: 'C', status: 'out', borrower: '李四', borrowDate: '2026-12-01' })],
    'skip',
    '2026-12-30'
  );
  assert.equal(out.boxes[0].history.length, 1);
  const many = [];
  for (let i = 0; i < B.LIMITS.totalBoxes; i++) many.push({ id: 'x' + i, code: 'X' + i });
  const lim = B.mergeBoxes(many, [box({ code: 'NEW' })], 'skip', '2026-12-30');
  assert.equal(lim.fatal.key, 'err.import.totalLimit');
  assert.equal(lim.boxes, many);
});

test('筛选（含逾期）、自然排序、分页、统计', () => {
  const list = [
    box({ code: 'DA-10', name: '合同' }),
    box({
      code: 'DA-2',
      name: '台账',
      status: 'out',
      borrower: '张三',
      borrowDate: '2026-12-01',
      dueDate: '2026-12-10'
    }),
    box({
      code: 'DA-1',
      name: '记录',
      status: 'out',
      borrower: '李四',
      borrowDate: '2026-12-20',
      dueDate: '2027-01-03'
    })
  ];
  assert.equal(B.filterBoxes(list, '张三', '', '2026-12-30').length, 1);
  assert.equal(B.filterBoxes(list, '', 'out', '2026-12-30').length, 2);
  assert.deepEqual(
    B.filterBoxes(list, '', 'overdue', '2026-12-30').map((b) => b.code),
    ['DA-2']
  );
  assert.equal(B.filterBoxes(list, 'ｄａ', '', '2026-12-30').length, 3); // 全角关键字
  assert.deepEqual(
    B.sortBoxes(list, 'code').map((b) => b.code),
    ['DA-1', 'DA-2', 'DA-10']
  );
  assert.deepEqual(
    B.sortBoxes(list, 'due').map((b) => b.code),
    ['DA-2', 'DA-1', 'DA-10']
  );
  assert.deepEqual(
    list.map((b) => b.code),
    ['DA-10', 'DA-2', 'DA-1']
  ); // 排序不改原数组
  const st = B.boxStats(list, '2026-12-30');
  assert.deepEqual([st.in, st.out, st.pending, st.fixed, st.overdue, st.total], [1, 2, 0, 0, 1, 3]);
  const pg = B.paginate([1, 2, 3, 4, 5], 9, 2);
  assert.deepEqual([pg.page, pg.pages, pg.items], [3, 3, [5]]);
  assert.deepEqual(B.paginate([], 1, 50), { items: [], page: 1, pages: 1 });
});
