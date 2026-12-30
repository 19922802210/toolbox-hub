// 模板包页纯函数：每个包的开关状态、包含的模板与预设、开关后的提示文字
const packs = require('../../config/template-packs');
const prefs = require('../../utils/prefs');
const { t } = require('../../utils/i18n');

/**
 * 页面行。
 * @param {string[]} optionalOn 已开启的可选包
 * @returns {Array<{id: string, name: string, desc: string, icon: string, always: boolean, on: boolean, templates: string[], presets: string[], countText: string}>}
 */
function packRows(optionalOn) {
  const on = packs.enabledPackIds(optionalOn);
  return packs.PACKS.map((p) => ({
    id: p.id,
    name: p.name,
    desc: p.desc,
    icon: p.icon,
    always: !!p.always,
    on: on.includes(p.id),
    templates: p.templateIds.map((id) => packs.getAnyTemplate(id).name),
    presets: p.presetIds.map((id) => (packs.ALL_PRESETS.find((x) => x.id === id) || {}).name || id),
    countText: t('packsPage.countText', { n: p.templateIds.length, m: p.presetIds.length })
  }));
}

/**
 * 切换一个可选包。
 * @returns {{ok: true, packs: string[], on: boolean} | {ok: false, message: string}}
 */
function toggle(optionalOn, id, on) {
  const pack = packs.getPack(id);
  if (!pack) return { ok: false, message: t('packsPage.unknown') };
  if (pack.always) return { ok: false, message: t('packsPage.alwaysOn') };
  const current = packs.normalizePackIds(optionalOn);
  const next = on ? current.concat(id) : current.filter((x) => x !== id);
  return { ok: true, packs: packs.normalizePackIds(next), on: !!on };
}

/** 关闭某个包时，首页常用里有几个模板会暂时隐藏 */
function hiddenPinCount(pins, id) {
  return prefs
    .normalizePins(pins)
    .map(prefs.pinItem)
    .filter((x) => x && x.kind === 'copy' && x.pack === id).length;
}

/** 开关之后的提示 */
function toggleToast(id, on, hidden) {
  const pack = packs.getPack(id);
  if (on) return t('packsPage.onToast', { name: pack.name });
  return hidden
    ? t('packsPage.offToastPins', { name: pack.name, n: hidden })
    : t('packsPage.offToast', { name: pack.name });
}

module.exports = { packRows, toggle, hiddenPinCount, toggleToast };
