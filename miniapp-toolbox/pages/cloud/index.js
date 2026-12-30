// 云同步（实验）页：说明会消耗什么、开启 / 关闭、立即同步、上次同步状态、冲突提示、我的云端用量、
// 导出 / 删除我的云端数据（二次确认）、诊断。所有云端调用都经 services/cloud-sync.js。
const { createPage } = require('../../utils/page');
const cloudSync = require('../../services/cloud-sync');
const { t } = require('../../utils/i18n');
const { formatSize } = require('../../utils/format');
const { byteSize } = require('../../utils/storage');
const L = require('./logic');

createPage({
  i18n: ['cloud'],
  data: {
    state: 'loading', // loading | ready | error
    errorInfo: { code: '', message: '' },
    demo: false,
    available: true,
    enabled: false,
    everEnabled: false,
    badge: { text: '', tone: 'off' },
    notice: '',
    saveFailed: false,
    cost: [],
    privacy: [],
    statusRows: [],
    held: null, // { text } 大批量删除待确认
    conflicts: [],
    usage: { state: 'idle', bars: [], days: [], over: false, demo: false, error: '' },
    stats: { state: 'idle', text: '' },
    diag: { state: 'idle', rows: [] },
    aiTest: { state: 'idle', text: '' }
  },

  onShow() {
    this.refresh();
  },

  onLangChange() {
    this.refresh();
  },

  // 从本机状态重建界面（不调用云端）
  refresh() {
    try {
      const view = cloudSync.view();
      const pending = view.enabled ? cloudSync.pending() : null;
      const lastUsage = view.lastUsage && view.lastUsage.today ? view.lastUsage : null;
      const patch = {
        state: 'ready',
        demo: view.demo,
        available: view.available,
        enabled: view.enabled,
        everEnabled: view.everEnabled,
        badge: L.badge(view),
        notice:
          view.notice === 'reset' ? t('cloud.noticeReset') : view.notice === 'deleted' ? t('cloud.noticeDeleted') : '',
        saveFailed: view.saveFailed,
        cost: L.costParagraphs(view.lastUsage && view.lastUsage.limits),
        privacy: L.privacyParagraphs(),
        statusRows: L.statusRows(view, pending),
        held: view.pendingDeletes ? { text: t('cloud.heldDesc', { n: view.pendingDeletes }) } : null,
        conflicts: L.conflictRows(view.conflicts)
      };
      if (lastUsage && this.data.usage.state !== 'loading') {
        const u = L.usageView(lastUsage);
        patch.usage = Object.assign({ state: u.empty ? 'empty' : 'ready', error: '' }, u);
      }
      if (view.lastStats && this.data.stats.state !== 'loading')
        patch.stats = { state: 'ready', text: L.statsText(view.lastStats) };
      this.setData(patch);
    } catch (e) {
      this.setData({ state: 'error', errorInfo: { code: 'E_READ', message: t('cloud.readFailed') } });
    }
  },

  onRetry() {
    this.setData({ state: 'loading' });
    this.refresh();
  },

  // ---------- 开关 ----------

  onToggle(e) {
    const want = !!(e && e.detail && e.detail.value);
    return this.$lock('toggle', async () => {
      if (want) {
        const ok = await this.$confirm({
          title: t('cloud.enableTitle'),
          content: t('cloud.enableContent'),
          confirmText: t('cloud.enableConfirm')
        });
        if (!ok) return this.resetSwitch(false);
        const res = cloudSync.enable();
        if (res && res.ok === false) {
          this.resetSwitch(false);
          return this.$toast(res.message || t('common.saveFailed'), 'error');
        }
        this.$toast(t('cloud.enableDone'), 'success');
        this.refresh();
        await this.runSync('enable');
      } else {
        const ok = await this.$confirm({
          title: t('cloud.disableTitle'),
          content: t('cloud.disableContent'),
          confirmText: t('cloud.disableConfirm')
        });
        if (!ok) return this.resetSwitch(true);
        const res = cloudSync.disable();
        if (res && res.ok === false) {
          this.resetSwitch(true);
          return this.$toast(res.message || t('common.saveFailed'), 'error');
        }
        this.$toast(t('cloud.disableDone'), 'success');
        this.refresh();
      }
    });
  },

  // 取消时把开关拨回去：switch 自己已经切换了，数据没变时 setData 不会重绘，所以先设成相反值再设回来
  resetSwitch(value) {
    this.setData({ enabled: !value });
    this.setData({ enabled: value });
  },

  // ---------- 同步 ----------

  runSync(reason, opts = {}) {
    return this.$lock('sync', async () => {
      this.setData({ badge: { text: t('cloud.badgeBusy'), tone: 'busy' } });
      const res = await cloudSync.sync(Object.assign({ reason }, opts));
      this.refresh();
      const toast = L.syncToast(res);
      if (toast) this.$toast(toast.text, toast.type, 3000);
      if (res && res.ok && res.over && res.over.some((k) => /^client/.test(k)))
        setTimeout(() => this.$toast(t('cloud.overToast'), 'warn', 3000), 3100);
      return res;
    });
  },

  onSyncNow() {
    return this.runSync('manual');
  },

  // 大批量删除：确认后同步删除
  onConfirmHeld() {
    return this.$lock('held', async () => {
      const n = cloudSync.view().pendingDeletes;
      const ok = await this.$confirm({
        title: t('cloud.heldConfirmTitle'),
        content: t('cloud.heldConfirmContent', { n }),
        confirmText: t('cloud.deleteConfirm'),
        danger: true
      });
      if (!ok) return;
      await this.runSync('manual', { confirmDeletes: true });
    });
  },

  // 大批量删除：从云端恢复到本机
  onRestoreHeld() {
    return this.$lock('held', async () => {
      const res = await this.$lock('sync', () => cloudSync.restoreDeletes());
      this.refresh();
      if (res && res.ok) this.$toast(t('cloud.heldRestored'), 'success');
      else if (res) this.$toast(L.errorText(res.code, res.detail), 'error');
    });
  },

  onClearConflicts() {
    cloudSync.clearConflicts();
    this.refresh();
  },

  onDismissNotice() {
    cloudSync.clearNotice();
    this.refresh();
  },

  // 演示模式：模拟另一台设备往云端加一条收藏
  onSimulateRemote() {
    return this.$lock('demo', async () => {
      cloudSync.simulateRemote({ title: t('cloud.demoRemoteTitle'), content: t('cloud.demoRemoteContent') });
      this.$toast(t('cloud.demoRemoteDone'), 'success', 3000);
    });
  },

  onGoSetup() {
    this.$go('/pages/setup/index');
  },

  // ---------- 用量与占用 ----------

  onRefreshUsage() {
    return this.$lock('usage', async () => {
      this.setData({ 'usage.state': 'loading' });
      try {
        const data = await cloudSync.fetchUsage(7);
        const u = L.usageView(data);
        this.setData({ usage: Object.assign({ state: u.empty ? 'empty' : 'ready', error: '' }, u) });
      } catch (e) {
        this.setData({
          usage: { state: 'error', bars: [], days: [], over: false, demo: false, error: L.errorText(e.code, e.detail) }
        });
      }
    });
  },

  onRefreshStats() {
    return this.$lock('stats', async () => {
      this.setData({ 'stats.state': 'loading' });
      try {
        const data = await cloudSync.fetchStats();
        this.setData({ stats: { state: 'ready', text: L.statsText(data) } });
      } catch (e) {
        this.setData({ stats: { state: 'error', text: L.errorText(e.code, e.detail) } });
      }
    });
  },

  // ---------- 导出 / 删除 ----------

  onExport() {
    return this.$lock('export', async () => {
      let data;
      try {
        this.$loading(true);
        data = await cloudSync.exportAll();
      } catch (e) {
        return this.$toast(L.errorText(e.code, e.detail), 'error');
      } finally {
        this.$loading(false);
      }
      const pick = await this.$menu({
        title: t('cloud.exportMenu'),
        items: [
          { key: 'copy', text: t('cloud.exportCopy'), icon: 'copy' },
          { key: 'share', text: t('cloud.exportShare'), icon: 'share' }
        ]
      });
      const text = JSON.stringify(data);
      if (pick === 'copy') {
        const done = await this.$copy(text);
        if (done)
          this.$toast(
            t('cloud.exportCopied', { n: data.items.length, size: formatSize(byteSize(data)) }),
            'success',
            3000
          );
      } else if (pick === 'share') {
        const res = await this.shareFile(text, data.exportedAt);
        if (res) this.$toast(t('cloud.exportShared'), 'success');
        else this.$toast(t('cloud.exportShareFailed'), 'warn', 3000);
      }
    });
  },

  // 写成文件并分享到聊天；不支持时返回 false，提示改用复制
  shareFile(text, ts) {
    return new Promise((resolve) => {
      if (!wx.shareFileMessage || !wx.env) return resolve(false);
      try {
        const fileName = `cloud-export-${ts}.json`;
        const filePath = `${wx.env.USER_DATA_PATH}/${fileName}`;
        wx.getFileSystemManager().writeFileSync(filePath, text, 'utf8');
        wx.shareFileMessage({ filePath, fileName, success: () => resolve(true), fail: () => resolve(false) });
      } catch (e) {
        resolve(false);
      }
    });
  },

  onDelete() {
    return this.$lock('delete', async () => {
      const first = await this.$confirm({
        title: t('cloud.deleteTitle1'),
        content: t('cloud.deleteContent1'),
        confirmText: t('cloud.deleteConfirm'),
        danger: true
      });
      if (!first) return;
      const second = await this.$confirm({
        title: t('cloud.deleteTitle2'),
        content: t('cloud.deleteContent2'),
        confirmText: t('cloud.deleteConfirm'),
        danger: true
      });
      if (!second) return;
      try {
        this.$loading(true);
        await cloudSync.deleteAll();
        this.setData({
          usage: { state: 'idle', bars: [], days: [], over: false, demo: false, error: '' },
          stats: { state: 'idle', text: '' },
          diag: { state: 'idle', rows: [] },
          aiTest: { state: 'idle', text: '' }
        });
        this.$toast(t('cloud.deleteDone'), 'success', 3000);
      } catch (e) {
        this.$toast(L.errorText(e.code, e.detail), 'error');
      } finally {
        this.$loading(false);
        this.refresh();
      }
    });
  },

  // ---------- 诊断 ----------

  onPing() {
    return this.$lock('diag', async () => {
      this.setData({ 'diag.state': 'loading' });
      try {
        const rows = await cloudSync.ping();
        this.setData({ diag: { state: 'ready', rows: L.diagRows(rows) } });
      } catch (e) {
        this.setData({ diag: { state: 'ready', rows: [{ fn: '-', ok: false, text: L.errorText(e.code) }] } });
      }
    });
  },

  onTestAi() {
    return this.$lock('ai', async () => {
      this.setData({ 'aiTest.state': 'loading' });
      try {
        const res = await cloudSync.testAi(t('cloud.aiTestPrompt'));
        const text =
          res && res.demo ? t('cloud.aiTestDemo') : t('cloud.aiTestOk', { text: String(res.text).slice(0, 200) });
        this.setData({ aiTest: { state: 'ready', text } });
      } catch (e) {
        this.setData({ aiTest: { state: 'error', text: L.errorText(e.code, e.detail) } });
      }
    });
  }
});
