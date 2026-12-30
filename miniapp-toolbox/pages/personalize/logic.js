// 首页个性化页纯函数：常用列表行、可添加的候选、问候预览
const { TOOLS } = require('../../config/tools');
const packs = require('../../config/template-packs');
const prefs = require('../../utils/prefs');
const { greetingInfo } = require('../home/logic');
const { t } = require('../../utils/i18n');

/**
 * 已固定的常用条目（含所在模板包已关闭、首页暂不显示的模板）。
 * @returns {Array<{key: string, name: string, icon: string, kindText: string, hidden: boolean, first: boolean, last: boolean}>}
 */
function pinRows(pins, enabled) {
  const list = prefs.normalizePins(pins).map(prefs.pinItem).filter(Boolean);
  return list.map((x, i) => ({
    key: x.key,
    name: x.name,
    icon: x.icon,
    kindText: x.kind === 'tool' ? t('personalize.kindTool') : t('personalize.kindCopy'),
    hidden: x.kind === 'copy' && !packs.isTemplateEnabled(x.id, enabled),
    first: i === 0,
    last: i === list.length - 1
  }));
}

/**
 * 候选：tab 为 tool 时是全部工具，为 copy 时是已开启的模板包里的模板（按包分组）。
 * @returns {Array<{key: string, title: string, items: Array<{key: string, name: string, on: boolean}>}>}
 */
function candidateGroups(tab, pins, enabled) {
  const on = new Set(prefs.normalizePins(pins));
  if (tab === 'tool') {
    return [
      {
        key: 'tools',
        title: t('personalize.toolsGroup', { n: TOOLS.length }),
        items: TOOLS.map((x) => ({ key: 'tool:' + x.id, name: x.name, on: on.has('tool:' + x.id) }))
      }
    ];
  }
  return packs.PACKS.filter((p) => packs.enabledPackIds(enabled).includes(p.id)).map((p) => ({
    key: p.id,
    title: p.name,
    items: p.templateIds.map((id) => ({
      key: 'copy:' + id,
      name: packs.getAnyTemplate(id).name,
      on: on.has('copy:' + id)
    }))
  }));
}

/** 问候预览：和首页同一个函数 */
const preview = (nickname, now = new Date()) => greetingInfo(now, nickname).greeting;

/** 数量提示，例如「已固定 7 / 8 个」 */
const countText = (pins) => t('personalize.countText', { n: prefs.normalizePins(pins).length, max: prefs.MAX_PINS });

module.exports = { pinRows, candidateGroups, preview, countText };
