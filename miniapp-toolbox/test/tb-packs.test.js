// 综合工具箱 · 模板包：结构、文案、提示词、演示成稿、预设分包、文案工坊分组、首页入口
const test = require('node:test');
const assert = require('node:assert');
const i18n = require('../utils/i18n');
const packs = require('../config/template-packs');
const { TEMPLATES } = require('../config/copy-templates');
const { PROMPT_PRESETS } = require('../config/chat-presets');
const copy = require('../pages/copy/logic');
const chat = require('../pages/chat/logic');
const home = require('../pages/home/logic');
const demoService = require('../services/demo');
const { ICONS } = require('../utils/icons');

const CJK = /[\u3400-\u9fff]/;

test.afterEach(() => i18n.setLang('zh'));

test('包结构：通用办公包始终开启且就是底座的 12 个模板和 5 个预设；可选包 3 个；模板 id 全局唯一', () => {
  assert.deepStrictEqual(
    packs.PACKS.map((p) => p.id),
    ['general', 'property', 'ecommerce', 'media']
  );
  const general = packs.getPack('general');
  assert.strictEqual(general.always, true);
  assert.deepStrictEqual(
    general.templateIds,
    TEMPLATES.map((t) => t.id)
  );
  assert.deepStrictEqual(
    general.presetIds,
    PROMPT_PRESETS.map((p) => p.id)
  );
  assert.deepStrictEqual(packs.OPTIONAL_IDS, ['property', 'ecommerce', 'media']);
  assert.deepStrictEqual(packs.getPack('property').templateIds, [
    'safety',
    'schedule',
    'patrol',
    'repair',
    'drill',
    'tenant'
  ]);
  assert.deepStrictEqual(packs.getPack('ecommerce').templateIds, ['selling', 'cs', 'review', 'promo']);
  assert.deepStrictEqual(packs.getPack('media').templateIds, ['xhs', 'mptitle', 'live', 'channels']);
  const ids = packs.ALL_TEMPLATES.map((t) => t.id);
  assert.strictEqual(ids.length, 26);
  assert.strictEqual(new Set(ids).size, ids.length);
  packs.PACKS.forEach((p) => {
    assert.ok(ICONS[p.icon], p.id + ' 图标');
    assert.ok(p.name && p.desc);
  });
  packs.PACK_TEMPLATES.forEach((t) => {
    assert.ok(ICONS[t.icon], t.id + ' 图标 ' + t.icon);
    assert.ok(['office', 'marketing', 'language'].includes(t.categoryKey), t.id);
  });
});

test('信息安全审查预设在物业安保包；每个可选包带 1 个预设；预设 id 不重复', () => {
  assert.deepStrictEqual(packs.getPack('property').presetIds, ['infosec']);
  assert.deepStrictEqual(packs.getPack('ecommerce').presetIds, ['ecom']);
  assert.deepStrictEqual(packs.getPack('media').presetIds, ['creator']);
  const ids = packs.ALL_PRESETS.map((p) => p.id);
  assert.strictEqual(new Set(ids).size, ids.length);
  ['zh', 'en'].forEach((lang) => {
    i18n.setLang(lang);
    packs.PACK_PRESETS.forEach((p) => {
      assert.ok(p.name && p.text.length > 40 && p.text.length <= 2000, lang + p.id);
      if (lang === 'en') {
        assert.ok(!CJK.test(p.name + p.text), p.id);
        assert.match(p.text, /Reply in English/);
      }
    });
  });
  i18n.setLang('zh');
  assert.match(packs.ALL_PRESETS.find((p) => p.id === 'infosec').text, /手机号、身份证号/);
  assert.match(packs.ALL_PRESETS.find((p) => p.id === 'infosec').text, /不协助任何攻击/);
});

test('14 个行业模板：中英文的名称、字段、占位、选项齐全，选项数量两种语言一致', () => {
  packs.PACK_TEMPLATES.forEach((t) => {
    const rows = {};
    ['zh', 'en'].forEach((lang) => {
      i18n.setLang(lang);
      assert.ok(t.name && t.desc && t.category, lang + t.id);
      rows[lang] = t.fields.map((f) => {
        assert.ok(f.label, `${lang} ${t.id}.${f.key} label`);
        if (f.type === 'select') {
          assert.ok(Array.isArray(f.options) && f.options.length >= 2, `${lang} ${t.id}.${f.key} options`);
          return f.options.length;
        }
        assert.ok(f.placeholder && f.placeholder.length > 3, `${lang} ${t.id}.${f.key} placeholder`);
        return f.required;
      });
      if (lang === 'en') {
        assert.ok(!CJK.test(t.name + t.desc + t.category), t.id);
        t.fields.forEach((f) =>
          assert.ok(!CJK.test(f.label + f.placeholder + (f.options || []).join('')), t.id + f.key)
        );
      }
    });
    assert.deepStrictEqual(rows.zh, rows.en, t.id);
    assert.ok(
      t.fields.some((f) => f.required),
      t.id + ' 至少一个必填项'
    );
  });
});

test('提示词：中英文都带入每个字段、没有未替换的占位符；空表单也能生成；英文提示词无中文', () => {
  ['zh', 'en'].forEach((lang) => {
    i18n.setLang(lang);
    packs.PACK_TEMPLATES.forEach((t) => {
      const values = {};
      t.fields.forEach((f) => {
        values[f.key] = 'VAL_' + f.key;
      });
      const prompt = t.buildPrompt(values);
      t.fields.forEach((f) => assert.ok(prompt.includes('VAL_' + f.key), `${lang} ${t.id} 缺 ${f.key}`));
      assert.ok(!/\{\w+\}/.test(prompt), `${lang} ${t.id} 有未替换的占位符`);
      const empty = t.buildPrompt({});
      assert.ok(empty.length > 40, `${lang} ${t.id} 空表单`);
      assert.ok(!/\{\w+\}/.test(empty));
      if (lang === 'en') {
        assert.ok(!CJK.test(empty), t.id + ' 英文提示词含中文');
        assert.match(empty, /^Please write\b/, t.id);
      } else assert.match(empty, /^请写/, t.id);
      // 发给模型的系统提示词随语言
      const msgs = copy.buildMessages(t, values);
      assert.strictEqual(msgs.length, 2);
      assert.strictEqual(msgs[1].content, prompt);
    });
  });
  i18n.setLang('zh');
  assert.match(
    packs.getAnyTemplate('safety').buildPrompt({}),
    /请根据问题给出建议的整改措施/,
    '缺省时用语言包 fb 文案'
  );
  assert.match(packs.getAnyTemplate('selling').buildPrompt({}), /共 5 条/, 'select 缺省用 def 指定的选项');
});

test('演示模式：每个行业模板都有自己的示例成稿，中文提示词回中文、英文回英文', () => {
  packs.PACK_TEMPLATES.forEach((t) => {
    i18n.setLang('zh');
    const zh = demoService.createReplier().pick([{ role: 'user', content: t.buildPrompt({}) }]);
    assert.strictEqual(zh.kind, 'copy:' + t.id, 'zh ' + t.id);
    assert.ok(CJK.test(zh.text));
    i18n.setLang('en');
    const en = demoService.createReplier().pick([{ role: 'user', content: t.buildPrompt({}) }]);
    assert.strictEqual(en.kind, 'copy:' + t.id, 'en ' + t.id);
    assert.ok(!/[\u4e00-\u9fff]{2}/.test(en.text), 'en 成稿含中文 ' + t.id);
  });
  // 底座模板的示例成稿不受影响
  i18n.setLang('zh');
  TEMPLATES.forEach((t) => {
    const r = demoService.createReplier().pick([{ role: 'user', content: t.buildPrompt({}) }]);
    assert.strictEqual(r.kind, 'copy:' + t.id, t.id);
  });
});

test('开关规整：只认识可选包 id、去重、固定顺序；旧数据没有字段时只开通用办公包', () => {
  assert.deepStrictEqual(packs.normalizePackIds(undefined), []);
  assert.deepStrictEqual(packs.normalizePackIds('property'), []);
  assert.deepStrictEqual(packs.normalizePackIds(['media', 'nope', 'property', 'media', 'general']), [
    'property',
    'media'
  ]);
  assert.deepStrictEqual(packs.enabledPackIds(['media']), ['general', 'media']);
  assert.deepStrictEqual(packs.enabledPackIds(null), ['general']);
  assert.strictEqual(packs.templatesFor().length, 12);
  assert.strictEqual(packs.templatesFor(['general', 'property']).length, 18);
  assert.strictEqual(packs.templatesFor(packs.enabledPackIds(packs.OPTIONAL_IDS)).length, 26);
  assert.deepStrictEqual(
    packs.presetsFor(['general', 'property']).map((p) => p.id),
    ['general', 'office', 'reviewer', 'translator', 'coder', 'infosec']
  );
  assert.strictEqual(packs.isTemplateEnabled('safety', ['general']), false);
  assert.strictEqual(packs.isTemplateEnabled('weekly', ['general']), true);
  assert.strictEqual(packs.packOfTemplate('xhs'), 'media');
  assert.strictEqual(packs.packOfTemplate('nope'), null);
  assert.strictEqual(packs.packOfPreset('ecom'), 'ecommerce');
  assert.ok(packs.getAnyTemplate('channels'));
  assert.strictEqual(packs.getAnyTemplate('nope'), null);
});

test('对话预设分包：列表只含开启的包；关闭包后用到的预设回落到通用助手，重新开启恢复', () => {
  assert.strictEqual(chat.promptList([], 'general').length, 5, '默认与开源模板一致');
  const on = ['general', 'property'];
  const list = chat.promptList([{ id: 'c_1', name: '客服', text: '你是客服' }], 'infosec', on);
  assert.deepStrictEqual(
    list.map((x) => x.id),
    ['general', 'office', 'reviewer', 'translator', 'coder', 'infosec', 'c_1']
  );
  assert.deepStrictEqual(
    list.filter((x) => x.selected).map((x) => x.id),
    ['infosec']
  );
  assert.strictEqual(chat.resolvePromptId('infosec', [], on), 'infosec');
  assert.strictEqual(chat.resolvePromptId('infosec', []), 'general', '包关闭时回落');
  assert.match(chat.systemPromptText('infosec', [], on), /信息安全/);
  assert.match(chat.systemPromptText('infosec', []), /靠谱的中文助手/);
  i18n.setLang('en');
  assert.match(chat.systemPromptText('creator', [], ['general', 'media']), /Reply in English/);
});

test('文案工坊：按包分组、关闭的包不出现、只看某个包；按 id 能打开任意包里的模板', () => {
  const on = ['general', 'property', 'media'];
  const rows = copy.filterTemplates({}, copy.sourceTemplates(on));
  assert.strictEqual(rows.length, 22);
  const groups = copy.groupRows(rows, on);
  assert.deepStrictEqual(
    groups.map((g) => [g.key, g.count]),
    [
      ['general', 12],
      ['property', 6],
      ['media', 4]
    ]
  );
  assert.strictEqual(groups[1].name, '物业安保包');
  const marketing = copy.filterTemplates({ category: 'marketing' }, copy.sourceTemplates(on));
  assert.deepStrictEqual(
    copy.groupRows(marketing, on).map((g) => g.key),
    ['general', 'media'],
    '没有营销类模板的物业安保包不显示空分组'
  );
  const focus = copy.filterTemplates({}, copy.sourceTemplates(on, 'property'));
  assert.deepStrictEqual(
    copy.groupRows(focus, on, 'property').map((g) => g.key),
    ['property']
  );
  assert.deepStrictEqual(
    copy.filterTemplates({ keyword: '巡查' }, copy.sourceTemplates(on)).map((x) => x.id),
    ['patrol']
  );
  assert.strictEqual(copy.getTemplate('safety').name, '安全检查报告');
  assert.strictEqual(copy.recentEntry(copy.getTemplate('safety')).path, '/pages/copy/editor/index?id=safety');
  // 草稿里的下拉值跨语言换算同样适用于行业模板
  const tpl = copy.getTemplate('tenant');
  i18n.setLang('en');
  assert.deepStrictEqual(copy.normalizeSelects(tpl, { audience: '商户 / 租户', tone: '温馨' }), {
    audience: 'Shop tenants',
    tone: 'Warm'
  });
});

test('首页功能入口随模板包变化：每个开启的可选包多一个直达入口', () => {
  assert.strictEqual(home.mainEntries().length, 4);
  const entries = home.mainEntries(['general', 'property', 'ecommerce']);
  assert.deepStrictEqual(
    entries.slice(4).map((e) => [e.id, e.path, e.icon]),
    [
      ['pack:property', '/pages/copy/index?pack=property', 'shield'],
      ['pack:ecommerce', '/pages/copy/index?pack=ecommerce', 'cart']
    ]
  );
  assert.strictEqual(entries[4].name, '物业安保包');
  // 最近使用：所在包关闭的模板不显示，开启后显示且标题按当前语言
  const recent = [
    { key: 'copy:safety', type: 'copy', title: '旧标题', path: '/pages/copy/editor/index?id=safety', ts: 2 },
    { key: 'tool:rmb', type: 'tool', title: 'x', path: '/pages/tools/rmb/index', ts: 1 }
  ];
  assert.deepStrictEqual(
    home.recentRows(recent, 6, ['general']).map((r) => r.key),
    ['tool:rmb']
  );
  const shown = home.recentRows(recent, 6, ['general', 'property']);
  assert.deepStrictEqual(
    shown.map((r) => r.title),
    ['安全检查报告', '人民币大写']
  );
  assert.strictEqual(home.recentRows(recent).length, 2, '不传开关时与底座行为一致');
});
