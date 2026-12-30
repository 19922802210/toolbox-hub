// C2 文案工坊：模板配置与 logic 纯函数
const test = require('node:test');
const assert = require('node:assert');
const { memory } = require('./helpers');
const { createAi } = require('../services/ai');
const { TEMPLATES, CATEGORY_KEYS, getTemplate } = require('../config/copy-templates');
const L = require('../pages/copy/logic');

const REQUIRED_NAMES = [
  '工作周报',
  '通知公告',
  '邮件草稿',
  '活动策划',
  '会议纪要',
  '请假条',
  '工作总结',
  '朋友圈文案',
  '商品标题',
  '短视频脚本',
  '中英翻译',
  '文章润色'
];

test('恰含指定的 12 个模板，id 不重复，分类都在清单里', () => {
  assert.deepStrictEqual(TEMPLATES.map((t) => t.name).sort(), REQUIRED_NAMES.slice().sort());
  assert.strictEqual(new Set(TEMPLATES.map((t) => t.id)).size, 12);
  TEMPLATES.forEach((t) => assert.ok(CATEGORY_KEYS.includes(t.categoryKey) && t.category, t.name));
  assert.strictEqual(getTemplate('weekly').name, '工作周报');
  assert.strictEqual(getTemplate('nope'), null);
});

test('字段结构完整：key 不重复，必填项有示例，select 有选项', () => {
  TEMPLATES.forEach((t) => {
    assert.ok(t.fields.length >= 3, t.name);
    assert.strictEqual(new Set(t.fields.map((f) => f.key)).size, t.fields.length, t.name);
    assert.ok(
      t.fields.some((f) => f.required),
      t.name
    );
    t.fields.forEach((f) => {
      assert.ok(['text', 'textarea', 'select'].includes(f.type), `${t.name}.${f.key}`);
      assert.ok(f.label, `${t.name}.${f.key}`);
      if (f.type === 'select') assert.ok(f.options.length >= 2, `${t.name}.${f.key}`);
      else assert.ok(f.placeholder && f.placeholder.startsWith('例如'), `${t.name}.${f.key}`);
    });
  });
});

test('示例数据不含真实个人信息：无手机号、邮箱、证件号、网址，人名只用张三李四', () => {
  const text = JSON.stringify(TEMPLATES.map((t) => t.fields.map((f) => [f.label, f.placeholder])));
  assert.ok(!/1[3-9]\d{9}/.test(text), '手机号');
  assert.ok(!/[\w.+-]+@[\w-]+\.[\w.]+/.test(text), '邮箱');
  assert.ok(!/\d{17}[\dXx]/.test(text), '身份证号');
  assert.ok(!/https?:\/\//.test(text), '网址');
  assert.ok(text.includes('张三') && text.includes('李四') && text.includes('示例公司'));
  // 示例里出现的人名只能是张三、李四（「王五」「赵六」等常见假名也不放，保持统一）
  assert.ok(!/王五|赵六|刘[一二三]/.test(text));
});

test('每个模板：必填校验、buildPrompt 带入填写内容', () => {
  TEMPLATES.forEach((t) => {
    const empty = L.validate(t, {});
    assert.strictEqual(empty.ok, false, t.name);
    assert.strictEqual(empty.missing.length, t.fields.filter((f) => f.required).length, t.name);

    const values = {};
    t.fields.forEach((f) => {
      values[f.key] = f.type === 'select' ? f.options[0] : `内容-${f.key}`;
    });
    assert.strictEqual(L.validate(t, values).ok, true, t.name);
    const prompt = t.buildPrompt(values);
    t.fields.filter((f) => f.required).forEach((f) => assert.ok(prompt.includes(values[f.key]), `${t.name}.${f.key}`));
    // 选填项留空也能拼出提示词，不出现 undefined
    const onlyRequired = {};
    t.fields
      .filter((f) => f.required)
      .forEach((f) => {
        onlyRequired[f.key] = values[f.key];
      });
    assert.ok(!/undefined|null/.test(t.buildPrompt(onlyRequired)), t.name);
  });
});

test('必填校验：纯空白算没填，超长拦下', () => {
  const t = getTemplate('leave');
  const r = L.validate(t, { name: '   ', kind: '事假', range: '3 月 1 日', reason: '家中有事' });
  assert.strictEqual(r.ok, false);
  assert.deepStrictEqual(r.missing, ['姓名']);
  assert.ok(r.message.includes('姓名'));
  const long = L.validate(t, { name: '张三', kind: '事假', range: 'x', reason: '字'.repeat(2001) });
  assert.strictEqual(long.ok, false);
  assert.ok(long.message.includes('2000'));
});

test('列表筛选：分类、关键词、无结果', () => {
  assert.strictEqual(L.filterTemplates().length, 12);
  assert.ok(L.filterTemplates({ category: 'marketing' }).every((t) => t.category === '营销'));
  assert.deepStrictEqual(
    L.filterTemplates({ keyword: ' 周报 ' }).map((t) => t.id),
    ['weekly']
  );
  assert.strictEqual(L.filterTemplates({ category: 'marketing', keyword: '周报' }).length, 0);
  assert.strictEqual(L.filterTemplates({ keyword: '不存在的模板' }).length, 0);
  assert.strictEqual(L.categoryRows('office').filter((c) => c.selected).length, 1);
  assert.strictEqual(L.categoryRows(L.ALL)[0].name, '全部');
});

test('界面字段：带当前值，select 标出选中项', () => {
  const rows = L.fieldRows(getTemplate('leave'), { kind: '病假', name: '张三' });
  assert.strictEqual(rows.find((r) => r.key === 'name').value, '张三');
  const kind = rows.find((r) => r.key === 'kind');
  assert.deepStrictEqual(
    kind.choices.filter((c) => c.selected).map((c) => c.name),
    ['病假']
  );
});

test('下拉项默认选第一个，不会因为没点选而校验失败', () => {
  const t = getTemplate('leave');
  assert.deepStrictEqual(L.defaultValues(t), { kind: '事假' });
  assert.strictEqual(
    L.validate(t, Object.assign(L.defaultValues(t), { name: '张三', range: '3 月 1 日', reason: '家中有事' })).ok,
    true
  );
});

test('草稿：只恢复模板里有的字符串字段', () => {
  const t = getTemplate('weekly');
  assert.deepStrictEqual(L.restoreDraft(t, { name: '张三', bad: 'x', done: 5 }), { name: '张三' });
  assert.deepStrictEqual(L.restoreDraft(t, null), {});
  assert.strictEqual(L.hasValues({ a: '  ' }), false);
  assert.strictEqual(L.hasValues({ a: 'x' }), true);
  const { storage } = memory();
  storage.setDraft(L.draftName('weekly'), { name: '张三' });
  assert.deepStrictEqual(L.restoreDraft(t, storage.getDraft('copy:weekly')), { name: '张三' });
});

test('收藏载荷与最近使用', () => {
  const t = getTemplate('weekly');
  const p = L.favPayload(t, '  本周完成：整理考勤表\n下周计划：盘点  ');
  assert.strictEqual(p.type, 'copy');
  assert.strictEqual(p.meta.templateId, 'weekly');
  assert.ok(p.title.startsWith('工作周报：'));
  assert.strictEqual(p.content, '本周完成：整理考勤表\n下周计划：盘点');
  const r = L.recentEntry(t);
  assert.strictEqual(r.type, 'copy');
  assert.strictEqual(r.path, '/pages/copy/editor/index?id=weekly');
  const { storage } = memory();
  assert.strictEqual(storage.pushRecent(r).ok, true);
  assert.strictEqual(storage.listRecent()[0].key, 'copy:weekly');
});

test('mock 生成走通：流式返回示例文本并记用量', async () => {
  const usage = {
    records: [],
    record(x) {
      this.records.push(x);
    }
  };
  const ai = createAi({ usage, isDemo: () => false });
  ai.setMock(true);
  const t = getTemplate('weekly');
  const chunks = [];
  const task = L.startGenerate({
    ai,
    model: 'hy4-flash',
    template: t,
    values: { name: '张三', dept: '示例公司 行政部', done: '整理考勤表', plan: '盘点' },
    onText: (d) => chunks.push(d)
  });
  const res = await task.done;
  assert.ok(res.text.includes('张三'));
  assert.strictEqual(chunks.join(''), res.text);
  assert.strictEqual(usage.records.length, 1);
  const msgs = L.buildMessages(t, { name: '张三', dept: 'x', done: 'y', plan: 'z' });
  assert.strictEqual(msgs[0].role, 'system');
  assert.ok(msgs[1].content.includes('张三'));
});
