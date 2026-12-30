/* 导入导出：JSON 项目文件、CSV（纯逻辑，UMD）
 * 项目文件就是规范化后的项目对象，外加 exportedAt；旧版或手写的「裸项目」也能导入（见 storage.js 的迁移）。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports)
    module.exports = factory(require('./time.js'), require('./model.js'), require('./storage.js'));
  else root.ShiftIO = factory(root.ShiftTime, root.ShiftModel, root.ShiftStorage);
})(typeof self !== 'undefined' ? self : this, function (T, M, Store) {
  'use strict';

  const MAX_IMPORT_BYTES = 5 * 1024 * 1024;

  /**
   * 导出项目文件（JSON 文本）。
   * @param {object} project
   * @returns {string}
   */
  function exportProject(project) {
    const data = Object.assign({}, M.normalizeProject(project), { exportedAt: new Date().toISOString() });
    return JSON.stringify(data, null, 2);
  }

  /**
   * 解析导入的文本。校验不过时不返回项目，调用方保持现有数据不变。
   * @param {string} text
   * @returns {{ok: boolean, project?: object, errors: string[], migratedFrom?: number}}
   */
  function parseProject(text) {
    if (typeof text !== 'string' || !text.trim()) return { ok: false, errors: ['empty'] };
    if (text.length > MAX_IMPORT_BYTES) return { ok: false, errors: ['tooLarge'] };
    let data;
    try {
      data = JSON.parse(text.replace(/^\uFEFF/, ''));
    } catch (e) {
      return { ok: false, errors: ['badJson'] };
    }
    // 兼容：本地存储格式的整份数据（{v, project}）也可以直接导入
    let migratedFrom;
    if (data && typeof data === 'object' && typeof data.v === 'number' && data.project) {
      const m = Store.migrate(data);
      if (!m.ok) return { ok: false, errors: [m.error] };
      migratedFrom = m.from;
      data = m.data.project;
    }
    const v = M.validateProjectData(data);
    if (!v.ok) return { ok: false, errors: v.errors };
    return { ok: true, project: M.normalizeProject(data), errors: [], migratedFrom };
  }

  /** CSV 单元格：需要时加引号；以 = + - @ 开头的加单引号，防止表格软件当成公式执行 */
  function csvCell(v) {
    let s = v === null || v === undefined ? '' : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    if (/[",\r\n]/.test(s)) s = '"' + s.replace(/"/g, '""') + '"';
    return s;
  }

  /**
   * 排班表导出为 CSV（带 BOM，Excel 双击打开中文不乱码）。
   * @param {object} project
   * @param {Uint16Array} masks 与项目对齐的排班
   * @param {{t: function, fmtDateShort: function}} ctx 文案函数
   * @returns {string}
   */
  function toCsv(project, masks, ctx) {
    const dates = T.periodDates(project.period.start, project.period.days);
    const D = dates.length;
    const S = project.shifts.length;
    const rows = [];
    rows.push([ctx.t('csv.name')].concat(dates).concat([ctx.t('csv.total'), ctx.t('csv.nights'), ctx.t('csv.hours')]));
    const infos = project.shifts.map((s) => M.shiftInfo(s));
    project.people.forEach((per, pi) => {
      const row = [per.name];
      let total = 0;
      let nights = 0;
      let minutes = 0;
      for (let d = 0; d < D; d++) {
        const m = masks[pi * D + d];
        const names = [];
        for (let s = 0; s < S; s++) {
          if (!(m & (1 << s))) continue;
          names.push(project.shifts[s].name);
          total++;
          minutes += infos[s].durMin;
          if (infos[s].isNight) nights++;
        }
        if (names.length) row.push(names.join('+'));
        else row.push(project.rules.leave.on && per.leave.includes(dates[d]) ? ctx.t('cell.leave') : ctx.t('cell.off'));
      }
      row.push(total, nights, Math.round((minutes / 60) * 10) / 10);
      rows.push(row);
    });
    return '\uFEFF' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
  }

  /** 安全的文件名：去掉路径和保留字符 */
  function safeFileName(name, fallback) {
    const s = M.stripControl(String(name || ''))
      .replace(/[\\/:*?"<>|]/g, '_')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 60);
    return s || fallback || 'shift-scheduler';
  }

  return { exportProject, parseProject, toCsv, csvCell, safeFileName, MAX_IMPORT_BYTES };
});
