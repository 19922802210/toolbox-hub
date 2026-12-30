// 云同步页纯函数：把 services/cloud-sync.js 的状态与云函数返回值整形成界面数据（Node 里可直接测）
const { t } = require('../../utils/i18n');
const { formatDateTime, formatNumber, formatSize } = require('../../utils/format');

// 每人每月的资源点估算（最低口径–保守口径），与 scripts/resource-estimate.js 的结果一致（单测比对）
const ESTIMATE = { light: '12–19', medium: '40–68' };
const DEFAULT_LIMITS = { syncCalls: 200, syncWrites: 1500, userBytes: 10 * 1024 * 1024 };
const KNOWN_ERRORS = Object.keys(require('../../locales/zh/cloud').cloud.errors);

/** 错误码 → 当前语言的提示；集合不存在单独提示怎么处理 */
function errorText(code, detail) {
  if (code === 'E_DB' && detail && detail.reason === 'collection') return t('cloud.errors.E_DB_COLLECTION');
  if (code && KNOWN_ERRORS.includes(code) && code !== 'unknown') return t('cloud.errors.' + code);
  return t('cloud.errors.unknown', { code: code || '-' });
}

/** 顶部状态标签 */
function badge(view) {
  if (view.running) return { text: t('cloud.badgeBusy'), tone: 'busy' };
  if (!view.enabled) return { text: t('cloud.badgeOff'), tone: 'off' };
  if (view.lastResult && view.lastResult.ok === false && !view.lastResult.skipped)
    return { text: t('cloud.badgeError'), tone: 'error' };
  if (view.demo) return { text: t('cloud.badgeDemo'), tone: 'demo' };
  return { text: t('cloud.badgeOn'), tone: 'ok' };
}

/** 距现在多久（用于「自动重试」） */
function waitText(ms) {
  const s = Math.max(1, Math.round(ms / 1000));
  if (s < 60) return t('cloud.retryAt', { time: s + 's' });
  const m = Math.round(s / 60);
  return t('cloud.retryAt', { time: m < 60 ? m + 'min' : Math.round(m / 60) + 'h' });
}

function resultText(r) {
  if (!r) return t('cloud.never');
  if (r.ok === false) return t('cloud.resultFail', { msg: errorText(r.code, r.detail) });
  let text = t('cloud.resultOk', { pulled: r.pulled || 0, pushed: r.pushed || 0 });
  if (r.conflicts) text += t('cloud.resultConflicts', { n: r.conflicts });
  if (r.skipped) text += t('cloud.resultSkipped', { n: r.skipped });
  if (r.tooBig) text += t('cloud.resultTooBig', { n: r.tooBig });
  return text;
}

/** 同步状态卡的几行 */
function statusRows(view, pending, now = Date.now()) {
  const rows = [
    {
      label: t('cloud.labelLast'),
      value: view.lastSyncAt ? formatDateTime(view.lastSyncAt) : t('cloud.never'),
      tone: ''
    },
    {
      label: t('cloud.labelResult'),
      value: resultText(view.lastResult),
      tone: view.lastResult && view.lastResult.ok === false ? 'bad' : ''
    },
    {
      label: t('cloud.labelPending'),
      value: pending && pending.count ? t('cloud.pendingCount', { n: pending.count }) : t('cloud.pendingNone'),
      tone: ''
    }
  ];
  if (view.stopped) rows.push({ label: t('cloud.labelRetry'), value: t('cloud.stopped'), tone: 'bad' });
  else if (view.nextRetryAt > now)
    rows.push({ label: t('cloud.labelRetry'), value: waitText(view.nextRetryAt - now), tone: 'warn' });
  return rows;
}

/** 冲突提示列表 */
function conflictRows(list) {
  return (list || []).map((c, i) => {
    const kind = t('cloud.kinds.' + c.kind);
    const label = c.label || t('cloud.conflictNoLabel');
    return {
      id: String(c.at) + '_' + i,
      text: t(c.winner === 'local' ? 'cloud.conflictLocal' : 'cloud.conflictRemote', { kind, label }),
      time: formatDateTime(c.at)
    };
  });
}

const pct = (used, limit) => (limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 0);

/** 云端用量：今天三条进度条 + 最近 N 天列表 */
function usageView(data, range = 7) {
  const daysTitle = t('cloud.usageDays', { n: range });
  if (!data || !data.today) return { empty: true, bars: [], days: [], over: false, demo: false, daysTitle };
  const lim = data.limits || {};
  const c = data.today.client || {};
  const bars = [
    {
      key: 'calls',
      text: t('cloud.usageCalls', { used: c.calls || 0, limit: lim.clientCalls }),
      pct: pct(c.calls, lim.clientCalls)
    },
    {
      key: 'tokens',
      text: t('cloud.usageTokens', { used: formatNumber(c.tokens || 0), limit: formatNumber(lim.clientTokens) }),
      pct: pct(c.tokens, lim.clientTokens)
    },
    {
      key: 'images',
      text: t('cloud.usageImages', { used: c.images || 0, limit: lim.clientImages }),
      pct: pct(c.images, lim.clientImages)
    }
  ].map((b) => Object.assign(b, { over: b.pct >= 100 }));
  const days = (data.days || []).map((d) => ({
    day: d.day,
    text: t('cloud.usageDayRow', {
      day: d.day.slice(4, 6) + '-' + d.day.slice(6, 8),
      calls: (d.client && d.client.calls) || 0,
      tokens: formatNumber((d.client && d.client.tokens) || 0),
      images: (d.client && d.client.images) || 0
    })
  }));
  const over = !!(data.over && (data.over.clientCalls || data.over.clientTokens || data.over.clientImages));
  const total = (data.days || []).reduce((n, d) => n + ((d.client && d.client.calls) || 0), 0);
  return { empty: total === 0 && !(c.calls > 0), bars, days, over, demo: !!data.demo, daysTitle };
}

/** 云端占用一行 */
function statsText(stats) {
  if (!stats) return t('cloud.dataIdle');
  const s = stats.storage || stats;
  const live = stats.live !== undefined ? stats.live : s.items;
  const max = s.maxBytes || (stats.limits && stats.limits.userBytes) || DEFAULT_LIMITS.userBytes;
  return t('cloud.dataStats', { live: live || 0, size: formatSize(s.bytes || 0), max: formatSize(max) });
}

/** 「会消耗什么」几段话 */
function costParagraphs(limits) {
  const l = Object.assign({}, DEFAULT_LIMITS, limits);
  return [
    t('cloud.cost1'),
    t('cloud.cost2'),
    t('cloud.cost3', ESTIMATE),
    t('cloud.cost4', { calls: l.syncCalls, writes: l.syncWrites, space: formatSize(l.userBytes) })
  ];
}

const privacyParagraphs = () => [t('cloud.privacy1'), t('cloud.privacy2'), t('cloud.privacy3'), t('cloud.privacy4')];

/** 诊断结果 */
function diagRows(rows) {
  return (rows || []).map((r) => ({
    fn: r.fn,
    ok: r.ok,
    text: r.ok ? t('cloud.diagOk', { ms: r.ms }) : t('cloud.diagFail', { msg: errorText(r.code) })
  }));
}

/** 同步完成后的提示 */
function syncToast(res) {
  if (!res) return null;
  if (res.ok === false) {
    if (res.skipped) return null;
    return { text: errorText(res.code, res.detail), type: res.retryable ? 'warn' : 'error' };
  }
  if (res.deletesHeld) return { text: t('cloud.heldDesc', { n: res.deletesHeld }), type: 'warn' };
  if (res.conflicts) return { text: t('cloud.syncConflictToast', { n: res.conflicts }), type: 'warn' };
  if (res.pulled || res.pushed)
    return { text: t('cloud.syncDoneDetail', { pulled: res.pulled, pushed: res.pushed }), type: 'success' };
  return { text: t('cloud.syncDone'), type: 'success' };
}

/** 设置页入口的状态文字 */
function entryStatus(view) {
  if (view.demo && view.enabled) return t('cloudEntry.cloudEntryDemo');
  return view.enabled ? t('cloudEntry.cloudEntryOn') : t('cloudEntry.cloudEntryOff');
}

module.exports = {
  ESTIMATE,
  errorText,
  badge,
  statusRows,
  resultText,
  conflictRows,
  usageView,
  statsText,
  costParagraphs,
  privacyParagraphs,
  diagRows,
  syncToast,
  entryStatus,
  waitText
};
