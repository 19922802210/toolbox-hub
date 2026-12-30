// 备份页纯函数：导出文本、解析校验、摘要文案。读写存储的函数都由调用方传入 storage
const backupLib = require('../../utils/backup');
const { formatDateTime, formatSize } = require('../../utils/format');
const { byteSize } = require('../../utils/storage');
const { t } = require('../../utils/i18n');

// 导出：返回 {backup, text, sizeText}
function buildExport(storage, { appVersion, now } = {}) {
  const backup = backupLib.buildBackup(storage, { appVersion, now });
  const text = JSON.stringify(backup);
  return { backup, text, sizeText: formatSize(byteSize(text)) };
}

// 当前数据概况，用于导出区提示
function currentSummary(storage) {
  const { backup } = buildExport(storage);
  return backupLib.validateBackup(backup).summary;
}

// 解析导入文本：不写任何数据。失败返回 {ok:false, error}
function parseImport(text) {
  const raw = String(text || '').trim();
  if (!raw) return { ok: false, error: t('backup.empty') };
  let obj;
  try {
    obj = JSON.parse(raw);
  } catch (e) {
    return { ok: false, error: t('backup.badJson') };
  }
  const check = backupLib.validateBackup(obj);
  if (!check.ok) return { ok: false, error: check.errors.join(t('backup.sep')) };
  return { ok: true, backup: obj, summary: check.summary };
}

function summaryLines(s) {
  if (!s) return [];
  const lines = [
    t('backup.sumSessions', { s: s.sessions, m: s.messages }),
    t('backup.sumFavs', { n: s.favs }),
    t('backup.sumGallery', { n: s.gallery })
  ];
  // 综合工具箱：备份里有倒数日时多一行
  if (s.countdowns) lines.push(t('backup.sumCountdowns', { n: s.countdowns }));
  if (s.exportedAt) lines.push(t('backup.sumExported', { t: formatDateTime(s.exportedAt) }));
  return lines;
}

const confirmContent = (s) => `${summaryLines(s).join('\n')}\n\n${t('backup.confirmTail')}`;

// 覆盖导入：applyBackup 失败会自行回滚，这里只转成统一结果
function runImport(storage, backup) {
  const res = backupLib.applyBackup(storage, backup);
  return res.ok ? { ok: true } : { ok: false, error: res.error || t('backup.importFailed') };
}

module.exports = { buildExport, currentSummary, parseImport, summaryLines, confirmContent, runImport };
