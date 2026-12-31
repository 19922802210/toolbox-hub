'use strict';
// 展示名回归检查：项目展示名统一用中性名，不再用人名打头。
// 仓库地址（slug）已改成 toolbox-hub，所以旧名一个写法都不放过。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..', '..');
const SELF = path.relative(ROOT, __filename).split(path.sep).join('/');

// [旧写法, 应改成]；正则都是有限长度，没有回溯风险
const OLD_NAMES = [
  [/丁老板数字中枢|数字中枢/u, '工具箱中枢 / Toolbox Hub'],
  [/丁老板设计系统|Dinglaoban Design/iu, '工具箱中枢设计系统 / Toolbox Hub Design System'],
  [/丁老板工具箱|dinglaoban-toolbox/iu, '综合工具箱 / All-in-One Toolbox'],
  [/丁老板|Boss Ding|Ding Laoban/iu, '中性称呼（例如「老板」/ Boss）/ a neutral greeting'],
  [/dinglaoban|ding[-_ ]?laoban/iu, '中性名，仓库地址是 toolbox-hub / neutral names; the repository is toolbox-hub'],
  [/All-in-one Toolbox/u, 'All-in-One Toolbox'],
  [/商场物业办公工具台/u, '物业办公工具台']
];

function trackedTextFiles() {
  const out = execFileSync('git', ['ls-files', '-z'], { cwd: ROOT, maxBuffer: 64 * 1024 * 1024 });
  return out
    .toString('utf8')
    .split('\0')
    .filter((f) => f && f !== SELF && !/\.(png|jpe?g|gif|webp|ico|ttf|woff2?|zip|xlsx|pdf)$/i.test(f));
}

test('展示名：仓库里没有旧的展示名 / display names: no old project names remain', () => {
  const hits = [];
  for (const file of trackedTextFiles()) {
    let text;
    try {
      text = fs.readFileSync(path.join(ROOT, file));
    } catch {
      continue; // 工作区里已删除、还没提交的文件
    }
    if (text.includes(0)) continue; // 二进制
    const lines = text.toString('utf8').split('\n');
    lines.forEach((line, i) => {
      for (const [re, use] of OLD_NAMES) {
        if (re.test(line)) {
          hits.push(`${file}:${i + 1} → ${use}`);
          break;
        }
      }
    });
  }
  assert.deepEqual(hits, [], `旧展示名还在，请改成中性名 / old display names found:\n${hits.join('\n')}`);
});

test('展示名：检查规则能认出旧写法、认得出旧仓库名 / display names: the rules catch old names including the old slug', () => {
  const caught = (s) => OLD_NAMES.some(([re]) => re.test(s));
  const old = ['丁', '老板'].join('');
  assert.ok(caught(`${old}数字中枢`));
  assert.ok(caught(`早上好，${old}`));
  assert.ok(caught('Ding' + 'laoban Design'));
  assert.ok(caught('ding' + 'laoban-toolbox'));
  assert.ok(caught('All-in-' + 'one Toolbox'));
  assert.ok(caught('git clone https://github.com/<owner>/ding' + 'laoban-hub.git'));
  assert.ok(!caught('git clone https://github.com/<owner>/toolbox-hub.git'));
  assert.ok(!caught('工具箱中枢 · Toolbox Hub'));
  assert.ok(!caught('All-in-One Toolbox · 综合工具箱'));
  assert.ok(!caught('物业办公工具台 / Property Office Desk'));
  assert.ok(!caught('早上好，老板'));
});
