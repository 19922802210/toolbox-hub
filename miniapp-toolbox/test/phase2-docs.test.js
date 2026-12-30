// 二期文档：四篇文档齐全（中英文各一份）、中文版开头有英文摘要、两种语言都有语言切换；部署文档醒目提示需人工确认；
// 估算表（中英文）与估算脚本的输出一致
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const DIR = path.join(__dirname, '..', 'docs', 'phase2');
const read = (f) => fs.readFileSync(path.join(DIR, f), 'utf8');
const head = (text, n) => text.split('\n').slice(0, n).join('\n');
const DOCS = ['design.md', 'resource-estimate.md', 'deploy.md', 'test-plan.md'];
const enName = (f) => f.replace(/\.md$/, '.en.md');
// Markdown 链接里指向二期中文版文档的目标（design.md、deploy.md#… 等）
const ZH_DOC_LINK = /\]\(((?:design|resource-estimate|deploy|test-plan)\.md)[)#]/g;

test('四篇文档齐全（中英文各一份）：中文版开头（前 12 行内）有英文摘要，两种语言开头都有语言切换，并写明核对日期', () => {
  DOCS.forEach((f) => {
    const text = read(f);
    assert.match(head(text, 12), /\*\*English summary\.\*\*/, f);
    assert.match(text, /核对日期：2026-12-30/, f);
    assert.ok(head(text, 3).includes(`简体中文 | [English](${enName(f)})`), f + ' 开头缺少语言切换');

    const en = enName(f);
    assert.ok(fs.existsSync(path.join(DIR, en)), '缺少英文版：' + en);
    const english = read(en);
    assert.ok(head(english, 3).includes(`[简体中文](${f}) | English`), en + ' 开头缺少语言切换');
    assert.ok(english.includes('Checked on 2026-12-30'), en + ' 缺少核对日期');
    assert.ok(!english.includes('**English summary.**'), en + ' 全文是英文，不需要英文摘要');
    // 英文版里指向二期其他文档的链接都用 .en.md；唯一链到中文版的是开头的语言切换
    const zhLinks = [...english.matchAll(ZH_DOC_LINK)].map((m) => m[1]);
    assert.deepStrictEqual(zhLinks, [f], en + ' 除语言切换外不应链到中文版文档');
  });
});

test('部署文档（中英文）：开头醒目写明需仓库所有者确认后手动执行，并包含关键步骤', () => {
  const text = read('deploy.md');
  assert.match(head(text, 6), /需仓库所有者确认后手动执行/);
  [
    'hub_items',
    'hub_usage',
    'hub_meta',
    '"read": false',
    '云端安装依赖',
    'HTTP',
    '回滚',
    '费用自查清单',
    '体验版'
  ].forEach((s) => assert.ok(text.includes(s), '缺少：' + s));

  const english = read('deploy.en.md');
  const top = head(english, 8);
  assert.match(top, /⚠/);
  assert.match(top, /repository owner/);
  assert.match(top, /by hand/);
  [
    'hub_items',
    'hub_usage',
    'hub_meta',
    '"read": false',
    'install dependencies in the cloud',
    'HTTP',
    'trial version'
  ].forEach((s) => assert.ok(english.includes(s), 'deploy.en.md 缺少：' + s));
  assert.match(english, /^## \d+\. Rollback/m, 'deploy.en.md 缺少回滚一节');
  assert.match(english, /^## \d+\. Cost checklist/m, 'deploy.en.md 缺少费用自查清单一节');
});

test('资源点估算（中英文）：结论表与 scripts/resource-estimate.js 的输出逐字一致，引用官方计费页面', () => {
  const { renderMarkdown, estimate } = require('../scripts/resource-estimate');
  const text = read('resource-estimate.md');
  assert.ok(
    text.includes(renderMarkdown()),
    '估算表与脚本输出不一致：请运行 node scripts/resource-estimate.js 并更新文档'
  );
  [
    'https://cloud.tencent.com/document/product/876/140498',
    '40,000',
    '可能超出免费 / 套餐额度的情形',
    'AI Token'
  ].forEach((s) => assert.ok(text.includes(s), '缺少：' + s));

  // 中文表是默认输出；旧写法 renderMarkdown(result) 也是中文表；英文表只换表头和画像名，数字相同
  const zh = renderMarkdown();
  assert.strictEqual(renderMarkdown('zh'), zh);
  assert.strictEqual(renderMarkdown(estimate()), zh);
  assert.throws(() => renderMarkdown('fr'), RangeError);
  const en = renderMarkdown('en');
  assert.doesNotMatch(en, /[\u4e00-\u9fff]/, '英文表里有中文：PROFILES 是否缺 nameEn？');
  const numbers = (table) =>
    table
      .split('\n')
      .slice(2)
      .map((row) => row.split('|').slice(2).join('|'));
  assert.deepStrictEqual(numbers(en), numbers(zh));

  const english = read('resource-estimate.en.md');
  assert.ok(
    english.includes(en),
    '英文估算表与脚本输出不一致：请运行 node scripts/resource-estimate.js --en 并更新 resource-estimate.en.md'
  );
  ['https://cloud.tencent.com/document/product/876/140498', '40,000'].forEach((s) =>
    assert.ok(english.includes(s), 'resource-estimate.en.md 缺少：' + s)
  );
});

test('设计文档（中英文）覆盖要求的主题', () => {
  const text = read('design.md');
  [
    '目标与非目标',
    'mermaid',
    '不同步',
    '数据模型',
    '墓碑',
    '最后写入者胜',
    '退避',
    'getWXContext().OPENID',
    '安全规则',
    '原子',
    '每日上限',
    '不开放 HTTP',
    '日志不记录用户内容',
    '内容安全',
    '隐私',
    '降级'
  ].forEach((s) => assert.ok(text.includes(s), '缺少：' + s));

  const english = read('design.en.md');
  [
    'Goals and non-goals',
    'mermaid',
    'Not synced',
    'Data model',
    'tombstone',
    'last writer wins',
    'backoff',
    'getWXContext().OPENID',
    'security rules',
    'atomic',
    'Daily limits',
    'No HTTP access',
    'Logs record no user content',
    'Content security',
    'Privacy',
    'degradation'
  ].forEach((s) => assert.ok(english.includes(s), 'design.en.md 缺少：' + s));
});
