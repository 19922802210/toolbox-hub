// 综合工具箱的个性化设置（纯函数，不访问 wx）：模板包开关、首页常用、问候称呼
// 三项都存在 settings 里（storage.patchSettings），随数据备份导出：
//   packs    已开启的可选模板包 id 数组，默认 []（只有通用办公包）
//   pins     首页「常用工具」的条目 key 数组，'tool:<工具 id>' 或 'copy:<模板 id>'，最多 8 个；没有这个字段时用默认组合
//   nickname 问候语里的称呼，默认空（只显示「早上好」）
// 读的时候统一规整：旧数据没有字段、值不合法、引用了已删除的工具或模板，都不会让页面出错。
const { TOOLS } = require('../config/tools');
const packs = require('../config/template-packs');
const { t } = require('./i18n');

const MAX_PINS = 8;
const MAX_NICKNAME = 12;
// 默认常用：生活里最常用的 6 个工具 + 1 个办公模板，留一个位置给「添加」
const DEFAULT_PINS = [
  'tool:rmb',
  'tool:loan',
  'tool:countdown',
  'tool:random',
  'tool:qrcode',
  'tool:unit',
  'copy:weekly'
];

const chars = (s) => Array.from(String(s || ''));
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

/**
 * 解析常用条目 key。
 * @returns {{key: string, kind: 'tool'|'copy', id: string, name: string, icon: string, path: string, pack: string|null} | null}
 */
function pinItem(key) {
  const m = /^(tool|copy):([\w-]+)$/.exec(String(key || ''));
  if (!m) return null;
  if (m[1] === 'tool') {
    const tool = TOOLS.find((x) => x.id === m[2]);
    return tool
      ? { key, kind: 'tool', id: tool.id, name: tool.name, icon: tool.icon, path: tool.path, pack: null }
      : null;
  }
  const tpl = packs.getAnyTemplate(m[2]);
  if (!tpl) return null;
  return {
    key,
    kind: 'copy',
    id: tpl.id,
    name: tpl.name,
    icon: tpl.icon,
    path: `/pages/copy/editor/index?id=${tpl.id}`,
    pack: packs.packOfTemplate(tpl.id)
  };
}

/** 规整常用列表：没有字段（旧数据）时用默认组合；去掉不认识的和重复的；最多 8 个 */
function normalizePins(raw) {
  if (!Array.isArray(raw)) return DEFAULT_PINS.slice();
  const out = [];
  raw.forEach((key) => {
    if (typeof key === 'string' && !out.includes(key) && pinItem(key) && out.length < MAX_PINS) out.push(key);
  });
  return out;
}

/** 规整称呼：去掉换行和首尾空格，最多 12 个字 */
function normalizeNickname(raw) {
  if (typeof raw !== 'string') return '';
  return chars(raw.replace(/[\r\n\t]+/g, ' ').trim())
    .slice(0, MAX_NICKNAME)
    .join('');
}

/** 保存前检查称呼：太长时给提示，不悄悄截断 */
function checkNickname(text) {
  const value = String(text === undefined || text === null ? '' : text)
    .replace(/[\r\n\t]+/g, ' ')
    .trim();
  if (chars(value).length > MAX_NICKNAME) return { ok: false, message: t('personalize.nameLong', { n: MAX_NICKNAME }) };
  return { ok: true, value };
}

/**
 * 从设置对象读出个性化设置。
 * @param {object} settings storage.getSettings() 的结果
 * @returns {{packs: string[], enabled: string[], pins: string[], nickname: string}}
 *   packs 为已开启的可选包，enabled 为生效的全部包（含通用办公包）
 */
function read(settings) {
  const s = isObj(settings) ? settings : {};
  return {
    packs: packs.normalizePackIds(s.packs),
    enabled: packs.enabledPackIds(s.packs),
    pins: normalizePins(s.pins),
    nickname: normalizeNickname(s.nickname)
  };
}

/**
 * 首页宫格要显示的常用条目：所在模板包关闭的模板暂时不显示（列表本身保留，重新开启后恢复）。
 */
function visiblePins(pins, enabled) {
  return normalizePins(pins)
    .map(pinItem)
    .filter((x) => x && (x.kind === 'tool' || packs.isTemplateEnabled(x.id, enabled)));
}

/** 添加一个常用条目 */
function addPin(pins, key) {
  const list = normalizePins(pins);
  if (!pinItem(key)) return { ok: false, message: t('personalize.pinUnknown') };
  if (list.includes(key)) return { ok: false, message: t('personalize.pinDup') };
  if (list.length >= MAX_PINS) return { ok: false, message: t('personalize.pinFull', { n: MAX_PINS }) };
  return { ok: true, pins: list.concat(key) };
}

/** 移除一个常用条目 */
function removePin(pins, key) {
  return { ok: true, pins: normalizePins(pins).filter((x) => x !== key) };
}

/** 上移（delta = -1）或下移（delta = 1），到头时不动 */
function movePin(pins, key, delta) {
  const list = normalizePins(pins);
  const i = list.indexOf(key);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= list.length) return { ok: true, pins: list, moved: false };
  const next = list.slice();
  next[i] = list[j];
  next[j] = list[i];
  return { ok: true, pins: next, moved: true };
}

/**
 * 导入备份前检查这三项的类型。缺少字段（旧备份）合法，按默认处理；类型不对返回错误文案。
 * @returns {string[]}
 */
function validateSettings(s) {
  const errors = [];
  if (!isObj(s)) return errors;
  const strList = (v, max) =>
    Array.isArray(v) && v.length <= max && v.every((x) => typeof x === 'string' && x.length <= 64);
  if (s.packs !== undefined && !strList(s.packs, 20)) errors.push(t('backupCheck.packs'));
  if (s.pins !== undefined && !strList(s.pins, 50)) errors.push(t('backupCheck.pins'));
  if (s.nickname !== undefined && !(typeof s.nickname === 'string' && s.nickname.length <= 100))
    errors.push(t('backupCheck.nickname'));
  return errors;
}

module.exports = {
  MAX_PINS,
  MAX_NICKNAME,
  DEFAULT_PINS,
  pinItem,
  normalizePins,
  normalizeNickname,
  checkNickname,
  read,
  visiblePins,
  addPin,
  removePin,
  movePin,
  validateSettings
};
