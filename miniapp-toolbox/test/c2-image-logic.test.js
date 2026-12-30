// C2 生图：logic 纯函数与生成流程（Node 模拟，不是真机）
const test = require('node:test');
const assert = require('node:assert');
const { memory } = require('./helpers');
const { createAi } = require('../services/ai');
const L = require('../pages/image/logic');

test('提示词校验：空、超长、正常', () => {
  assert.strictEqual(L.validatePrompt('   ').ok, false);
  assert.strictEqual(L.validatePrompt('字'.repeat(501)).ok, false);
  assert.strictEqual(L.validatePrompt('字'.repeat(500)).ok, true);
  assert.strictEqual(L.validatePrompt('  一只猫 ').text, '一只猫');
});

test('风格词拼接与取消', () => {
  assert.strictEqual(L.toggleStyle('', 'photo'), 'photo');
  assert.strictEqual(L.toggleStyle('photo', 'photo'), '');
  assert.strictEqual(L.toggleStyle('photo', 'cyber'), 'cyber');
  assert.strictEqual(L.composePrompt('一只猫', ''), '一只猫');
  assert.ok(L.composePrompt('一只猫', 'water').startsWith('一只猫，水彩画风格'));
  assert.strictEqual(L.composePrompt('一只猫', 'nope'), '一只猫');
  assert.strictEqual(L.styleRows('pixel').filter((s) => s.selected).length, 1);
});

test('尺寸预设转 size 字符串', () => {
  assert.strictEqual(L.sizeFor('1:1'), '1024x1024');
  assert.strictEqual(L.sizeFor('9:16'), '720x1280');
  assert.strictEqual(L.sizeFor('未知'), '1024x1024');
  assert.strictEqual(L.aspectOf('960x1280'), '960 / 1280');
  assert.strictEqual(L.aspectOf('坏'), '1 / 1');
});

test('带入的超长文本被截断到 500 字', () => {
  assert.strictEqual(Array.from(L.clampPrompt('字'.repeat(800))).length, 500);
  assert.strictEqual(L.clampPrompt('短'), '短');
});

test('画廊项构造：本地保存与远程保留', () => {
  const image = { url: 'https://img.example.com/a.png', width: 1024, height: 1024 };
  const local = L.buildGalleryItem({
    prompt: 'p',
    size: '1024x1024',
    image,
    saved: { persisted: true, path: 'wxfile://x.png' },
    now: 1000
  });
  assert.strictEqual(local.path, 'wxfile://x.png');
  assert.strictEqual(local.persisted, true);
  assert.strictEqual(local.remoteUrl, undefined);
  const remote = L.buildGalleryItem({
    prompt: 'p',
    size: '1024x1024',
    image,
    saved: { persisted: false, path: image.url },
    now: 1000
  });
  assert.strictEqual(remote.path, image.url);
  assert.strictEqual(remote.remoteUrl, image.url);
  assert.strictEqual(remote.expiresAt, 1000 + L.REMOTE_TTL);
});

test('画廊项状态：missingFile 与过期只留复用和删除', () => {
  const now = 10 * L.REMOTE_TTL;
  const rows = L.decorateGallery(
    [
      { id: 'a', prompt: '好', size: '1024x1024', path: 'wxfile://a', persisted: true },
      { id: 'b', prompt: '丢', size: '1024x1024', missingFile: true, persisted: true },
      {
        id: 'c',
        prompt: '过期',
        size: '1024x1024',
        path: 'https://h.example.com/c.png',
        persisted: false,
        expiresAt: now - 1
      },
      {
        id: 'd',
        prompt: '远程',
        size: '1024x1024',
        path: 'https://h.example.com/d.png',
        persisted: false,
        expiresAt: now + 1
      }
    ],
    now
  );
  assert.deepStrictEqual(
    rows.map((r) => r.status),
    ['ok', 'missing', 'expired', 'ok']
  );
  assert.strictEqual(rows[1].src, '');
  assert.ok(rows[1].notice);
  const keys = (r) => L.menuItems(r, false).map((m) => m.key);
  assert.deepStrictEqual(keys(rows[1]), ['reuse', 'delete']);
  assert.deepStrictEqual(keys(rows[2]), ['reuse', 'delete']);
  assert.deepStrictEqual(keys(rows[0]), ['reuse', 'copy', 'fav', 'save', 'delete']);
  assert.ok(keys(rows[0]).length && L.menuItems(rows[0], true).some((m) => m.key === 'unfav'));
  assert.strictEqual(L.albumPlan(rows[0]), 'local');
  assert.strictEqual(L.albumPlan(rows[3]), 'download');
  assert.strictEqual(L.albumPlan(rows[1]), 'unavailable');
});

test('相册授权拒绝与域名提示', () => {
  assert.strictEqual(L.isAuthDenied('saveImageToPhotosAlbum:fail auth deny'), true);
  assert.strictEqual(L.isAuthDenied('saveImageToPhotosAlbum:fail cancel'), false);
  assert.strictEqual(L.isUserCancel('saveImageToPhotosAlbum:fail cancel'), true);
  assert.strictEqual(L.hostOf('https://img.example.com/a/b.png?x=1'), 'img.example.com');
  const t = L.downloadFailText('downloadFile:fail url not in domain list', 'https://img.example.com/a.png');
  assert.ok(t.includes('img.example.com') && t.includes('合法域名'));
  assert.ok(!L.downloadFailText('timeout', 'https://img.example.com/a.png').includes('合法域名'));
});

test('收藏载荷类型为 image-prompt', () => {
  const p = L.favPayload({ prompt: '示例公司的活动海报' });
  assert.strictEqual(p.type, 'image-prompt');
  assert.strictEqual(p.content, '示例公司的活动海报');
});

// ---------- 生成流程 ----------

const PNG = { url: 'https://img.example.com/x.png', width: 1024, height: 1024 };
const mkAi = (opts = {}) => {
  const usage = {
    records: [],
    record(r) {
      this.records.push(r);
    }
  };
  const calls = [];
  const wx = {
    getAppBaseInfo: () => ({ SDKVersion: opts.sdk || '3.17.4' }),
    cloud: {
      extend: {
        AI: {
          createModel: () => ({
            generateText: async (req) => {
              calls.push(req);
              if (opts.fail) throw opts.fail;
              return { choices: [{ delta: { image: PNG } }] };
            }
          })
        }
      }
    },
    downloadFile: ({ success, fail }) =>
      opts.domainFail
        ? fail({ errMsg: 'downloadFile:fail url not in domain list' })
        : success({ statusCode: 200, tempFilePath: 'tmp://1' }),
    getFileSystemManager: () => ({ saveFile: ({ success }) => success({ savedFilePath: 'wxfile://saved1.png' }) })
  };
  return { ai: createAi({ wx, usage, isDemo: () => false }), usage, calls };
};

test('生成成功：入库并记录用量，保存失败时保留远程地址', async () => {
  const { storage } = memory();
  const a = mkAi();
  const r = await L.generate({ ai: a.ai, storage, prompt: '示例公司海报', size: '960x1280' });
  assert.strictEqual(r.item.path, 'wxfile://saved1.png');
  assert.strictEqual(a.calls[0].size, '960x1280');
  assert.strictEqual(storage.listGallery().length, 1);
  assert.strictEqual(a.usage.records.filter((x) => x.kind === 'image').length, 1);

  const b = mkAi({ domainFail: true });
  const r2 = await L.generate({ ai: b.ai, storage, prompt: '李四的头像', size: '1024x1024' });
  assert.strictEqual(r2.item.persisted, false);
  assert.strictEqual(r2.item.remoteUrl, PNG.url);
  assert.strictEqual(r2.saved.reason, 'domain');
  assert.strictEqual(storage.listGallery().length, 2);
});

test('生成失败不入库，可重试；基础库太旧给 E_SDK_MISSING', async () => {
  const { storage } = memory();
  const a = mkAi({ fail: { message: 'quota exceeded' } });
  await assert.rejects(L.generate({ ai: a.ai, storage, prompt: 'p', size: '1024x1024' }), (e) => e.code === 'E_QUOTA');
  assert.strictEqual(storage.listGallery().length, 0);
  const old = mkAi({ sdk: '3.10.0' });
  assert.strictEqual(old.ai.support().image, false);
  await assert.rejects(
    L.generate({ ai: old.ai, storage, prompt: 'p', size: '1024x1024' }),
    (e) => e.code === 'E_SDK_MISSING'
  );
});

test('超过 100 张时被挤掉的本地文件会被删除', async () => {
  const { storage } = memory();
  for (let i = 0; i < 100; i++)
    storage.addGallery({ prompt: 'p' + i, size: '1024x1024', path: 'wxfile://old' + i, persisted: true, ts: 1000 + i });
  const removed = [];
  const a = mkAi();
  await L.generate({ ai: a.ai, storage, removeFile: (p) => removed.push(p), prompt: '新图', size: '1024x1024' });
  assert.strictEqual(storage.listGallery().length, 100);
  assert.deepStrictEqual(removed, ['wxfile://old0']);
});
