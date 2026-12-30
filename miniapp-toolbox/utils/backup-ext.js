// 综合工具箱在数据备份里新增的内容（由 utils/backup.js 调用）：
//   - 倒数日列表（storage 的 'countdowns'，导出到 data.countdowns）
//   - 设置里的模板包开关、首页常用、称呼（本来就在 data.settings 里，这里只负责导入前的类型校验）
// 旧备份（包括开源模板 cloudbase-miniapp-ai-starter 导出的备份）没有这些内容时按默认处理：倒数日为空、只开通用办公包、默认常用、不显示称呼。
const countdown = require('../pages/tools/countdown/logic');
const prefs = require('./prefs');

// 本应用导出的 app 标识，以及导入时也接受的来源（开源模板的备份是本应用的子集，可以直接导入）
const APP = 'miniapp-toolbox';
const ACCEPT_APPS = [APP, 'cloudbase-miniapp-ai-starter'];

/** 导出：附加到 backup.data 的字段 */
function extraData(storage) {
  const raw = storage.get(countdown.STORE_KEY, null);
  return { countdowns: raw === null ? null : countdown.normalize(raw) };
}

/** 导入前校验：返回错误文案数组 */
function validateExtra(data) {
  const errors = prefs.validateSettings(data && data.settings);
  const cd = countdown.validateStore(data && data.countdowns);
  if (cd) errors.push(cd);
  return errors;
}

/** 摘要里附加的数字 */
function extraSummary(data) {
  const cd = data && data.countdowns;
  return { countdowns: cd && Array.isArray(cd.items) ? cd.items.length : 0 };
}

/** 导入：把要写入的 key 加进 next（覆盖导入，备份里没有的就不写，等于清空） */
function applyExtra(next, data) {
  if (data && data.countdowns) next[countdown.STORE_KEY] = countdown.normalize(data.countdowns);
}

module.exports = { APP, ACCEPT_APPS, extraData, validateExtra, extraSummary, applyExtra };
