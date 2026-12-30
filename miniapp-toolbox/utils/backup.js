// 数据备份/恢复。图片文件不进备份
const { LIMITS, byteSize } = require('./storage');
const { t, PREFS } = require('./i18n');
// 综合工具箱：倒数日、个性化设置的导出与校验，以及 app 标识（导入同时接受开源模板的备份）
const ext = require('./backup-ext');

const APP = ext.APP;
const SCHEMA = 1;
const MAX_BYTES = 5 * 1024 * 1024;

function buildBackup(storage, { appVersion = '0.1.0', now = Date.now() } = {}) {
  const sessions = storage.listSessions();
  const messages = {};
  sessions.forEach((s) => {
    messages[s.id] = storage.getMessages(s.id);
  });
  const drafts = {};
  storage
    .allKeys()
    .filter((k) => k.startsWith('draft:'))
    .forEach((k) => {
      drafts[k.slice(6)] = storage.get(k, null);
    });
  const gallery = storage.listGallery().map((g) => {
    const copy = Object.assign({}, g, { missingFile: true });
    delete copy.path;
    delete copy.remoteUrl;
    return copy;
  });
  return {
    app: APP,
    schema: SCHEMA,
    appVersion,
    exportedAt: now,
    data: Object.assign(
      {
        settings: storage.getSettings(),
        sessions,
        messages,
        favs: storage.listFavs(),
        usage: storage.get('usage', null),
        recent: storage.listRecent(LIMITS.recent),
        gallery,
        drafts
      },
      ext.extraData(storage)
    )
  };
}

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const objList = (v, max) => Array.isArray(v) && v.length <= max && v.every(isObj);

function validateBackup(obj) {
  const errors = [];
  if (!isObj(obj) || !ext.ACCEPT_APPS.includes(obj.app) || !isObj(obj.data))
    return { ok: false, errors: [t('backupCheck.notBackup')], summary: null };
  if (obj.schema !== SCHEMA) return { ok: false, errors: [t('backupCheck.schema')], summary: null };
  if (byteSize(obj) > MAX_BYTES) return { ok: false, errors: [t('backupCheck.tooBig')], summary: null };
  const d = obj.data;
  if (!isObj(d.settings)) errors.push(t('backupCheck.settingsMissing'));
  else {
    if (d.settings.customPrompts !== undefined && !objList(d.settings.customPrompts, 5))
      errors.push(t('backupCheck.customPrompts'));
    // 旧版备份没有 lang 字段，导入后按默认 auto；有则必须是合法取值
    if (d.settings.lang !== undefined && !PREFS.includes(d.settings.lang)) errors.push(t('backupCheck.lang'));
  }
  if (!objList(d.sessions, LIMITS.sessions) || !d.sessions.every((s) => /^s_[a-z0-9_]+$/.test(s.id)))
    errors.push(t('backupCheck.sessions'));
  if (
    !isObj(d.messages) ||
    !Object.values(d.messages).every(
      (m) => objList(m, LIMITS.messages) && m.every((x) => typeof x.content === 'string')
    )
  )
    errors.push(t('backupCheck.messages'));
  if (!objList(d.favs, LIMITS.favs) || !d.favs.every((f) => typeof f.content === 'string'))
    errors.push(t('backupCheck.favs'));
  if (!objList(d.gallery, LIMITS.gallery)) errors.push(t('backupCheck.gallery'));
  if (!objList(d.recent, LIMITS.recent)) errors.push(t('backupCheck.recent'));
  if (d.usage !== null && d.usage !== undefined && !(isObj(d.usage) && isObj(d.usage.total) && isObj(d.usage.byModel)))
    errors.push(t('backupCheck.usage'));
  if (!isObj(d.drafts)) errors.push(t('backupCheck.drafts'));
  ext.validateExtra(d).forEach((e) => errors.push(e));
  const summary = errors.length
    ? null
    : Object.assign(
        {
          sessions: d.sessions.length,
          messages: Object.values(d.messages).reduce((n, m) => n + m.length, 0),
          favs: d.favs.length,
          gallery: d.gallery.length,
          exportedAt: obj.exportedAt
        },
        ext.extraSummary(d)
      );
  return { ok: !errors.length, errors, summary };
}

// 覆盖写入；任一步失败回滚到原数据
function applyBackup(storage, backup) {
  const check = validateBackup(backup);
  if (!check.ok) return { ok: false, error: check.errors.join('；') };
  const snapshot = {};
  storage.allKeys().forEach((k) => {
    snapshot[k] = storage.get(k, null);
  });
  const d = backup.data;
  const next = { settings: d.settings, sessions: d.sessions, favs: d.favs, recent: d.recent };
  if (d.usage) next.usage = d.usage;
  // 本机还在的图片保留原文件路径。用 Map 查找：备份里的 id 是外部输入，
  // 普通对象会把 'constructor'、'toString'、'__proto__' 匹配到原型上的成员，写进去变成 null 或空对象
  const local = new Map();
  storage.listGallery().forEach((g) => {
    local.set(g.id, g);
  });
  next.gallery = d.gallery.map((g) => local.get(g.id) || g);
  d.sessions.forEach((s) => {
    next['s:' + s.id] = d.messages[s.id] || [];
  });
  Object.keys(d.drafts).forEach((n) => {
    next['draft:' + n] = d.drafts[n];
  });
  ext.applyExtra(next, d);

  const wipe = () => storage.allKeys().forEach((k) => storage.remove(k));
  wipe();
  for (const key of Object.keys(next)) {
    const res = storage.set(key, next[key]);
    if (!res.ok) {
      wipe();
      Object.keys(snapshot).forEach((k) => storage.set(k, snapshot[k]));
      return { ok: false, error: res.message };
    }
  }
  return { ok: true };
}

// 写成文件并分享到聊天（如文件传输助手）。不支持时返回 ok:false，页面改用复制
function exportToFile(backup) {
  return new Promise((resolve) => {
    if (!wx.shareFileMessage) return resolve({ ok: false, error: t('backupCheck.shareUnsupported') });
    try {
      const name = `toolbox-backup-${backup.exportedAt}.json`;
      // 固定路径、每次覆盖，分享出去的文件名仍带时间（fileName）。以前每次导出都新建一个文件且从不删除，
      // 一直占用本地文件空间（与保存的生图共用 200MB 上限）
      const filePath = `${wx.env.USER_DATA_PATH}/toolbox-backup.json`;
      wx.getFileSystemManager().writeFileSync(filePath, JSON.stringify(backup), 'utf8');
      wx.shareFileMessage({
        filePath,
        fileName: name,
        success: () => resolve({ ok: true }),
        fail: (e) => resolve({ ok: false, error: e.errMsg })
      });
    } catch (e) {
      resolve({ ok: false, error: e.message || t('backupCheck.writeFailed') });
    }
  });
}

// 从聊天里选 .json 文件并读出文本
function readFromChosenFile() {
  return new Promise((resolve) => {
    wx.chooseMessageFile({
      count: 1,
      type: 'file',
      extension: ['json'],
      success: (res) => {
        const file = res.tempFiles[0];
        if (file.size > MAX_BYTES) return resolve({ ok: false, error: t('backupCheck.tooBig') });
        try {
          resolve({ ok: true, text: wx.getFileSystemManager().readFileSync(file.path, 'utf8') });
        } catch (e) {
          resolve({ ok: false, error: t('backupCheck.readFailed') });
        }
      },
      fail: (e) => resolve({ ok: false, error: e.errMsg, cancelled: /cancel/.test(e.errMsg || '') })
    });
  });
}

module.exports = { buildBackup, validateBackup, applyBackup, exportToFile, readFromChosenFile };
