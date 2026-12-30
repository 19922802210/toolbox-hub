// 文案模板包与对话预设分包（综合工具箱）
// 通用办公包 = 开源模板自带的 12 个模板和 5 个预设，始终开启；物业安保包、电商运营包、自媒体包是可选包，
// 在「设置 → 模板包」里开关，开关状态存在 settings.packs（已开启的可选包 id 数组），随数据备份导出。
// 模板 id 全局唯一（草稿、最近使用、收藏、首页常用都按 id 记）；名称、字段、选项、提示词在语言包的 tpl.<id> 分区，
// 与底座模板同一套规则（见 config/copy-templates.js 的 build），英文界面发给模型的提示词也是英文。
// 示例数据只用虚构内容：张三、李四、示例公司、示例广场、示例物业，电话写成 138****0001。
const { TEMPLATES, build } = require('./copy-templates');
const { PROMPT_PRESETS } = require('./chat-presets');
const { localized } = require('../utils/i18n');

const GENERAL = 'general';

// 可选包里的模板结构（字段 type：text 单行 | textarea 多行 | select 单选；def 为 select 缺省时用第几项；fb 为缺省时用语言包 fb 文案的字段）
const PACK_MODEL = {
  property: [
    {
      id: 'safety',
      category: 'office',
      icon: 'shield',
      fb: ['measure'],
      fields: [
        { key: 'site', type: 'text' },
        { key: 'date', type: 'text' },
        { key: 'inspector', type: 'text' },
        { key: 'kind', type: 'select' },
        { key: 'found', type: 'textarea' },
        { key: 'measure', type: 'textarea', required: false }
      ]
    },
    {
      id: 'schedule',
      category: 'office',
      icon: 'calendar',
      fields: [
        { key: 'period', type: 'text' },
        { key: 'team', type: 'text' },
        { key: 'staff', type: 'textarea' },
        { key: 'rule', type: 'textarea', required: false },
        { key: 'format', type: 'select' }
      ]
    },
    {
      id: 'patrol',
      category: 'office',
      icon: 'clock',
      fields: [
        { key: 'time', type: 'text' },
        { key: 'area', type: 'text' },
        { key: 'people', type: 'text' },
        { key: 'found', type: 'textarea' },
        { key: 'handled', type: 'textarea', required: false }
      ]
    },
    {
      id: 'repair',
      category: 'office',
      icon: 'settings',
      fields: [
        { key: 'place', type: 'text' },
        { key: 'device', type: 'text' },
        { key: 'symptom', type: 'textarea' },
        { key: 'level', type: 'select' },
        { key: 'reporter', type: 'text' },
        { key: 'contact', type: 'text', required: false }
      ]
    },
    {
      id: 'drill',
      category: 'office',
      icon: 'alert',
      fields: [
        { key: 'name', type: 'text' },
        { key: 'time', type: 'text' },
        { key: 'people', type: 'text' },
        { key: 'process', type: 'textarea' },
        { key: 'problems', type: 'textarea', required: false },
        { key: 'next', type: 'textarea', required: false }
      ]
    },
    {
      id: 'tenant',
      category: 'office',
      icon: 'doc',
      fields: [
        { key: 'title', type: 'text' },
        { key: 'audience', type: 'select' },
        { key: 'content', type: 'textarea' },
        { key: 'time', type: 'text', required: false },
        { key: 'issuer', type: 'text' },
        { key: 'tone', type: 'select' }
      ]
    }
  ],
  ecommerce: [
    {
      id: 'selling',
      category: 'marketing',
      icon: 'sparkle',
      fields: [
        { key: 'product', type: 'text' },
        { key: 'info', type: 'textarea' },
        { key: 'crowd', type: 'text', required: false },
        { key: 'count', type: 'select', def: 1 }
      ]
    },
    {
      id: 'cs',
      category: 'marketing',
      icon: 'chat',
      fields: [
        { key: 'scene', type: 'select' },
        { key: 'question', type: 'textarea' },
        { key: 'facts', type: 'textarea', required: false },
        { key: 'tone', type: 'select' }
      ]
    },
    {
      id: 'review',
      category: 'marketing',
      icon: 'star',
      fields: [
        { key: 'kind', type: 'select' },
        { key: 'content', type: 'textarea' },
        { key: 'product', type: 'text', required: false },
        { key: 'remedy', type: 'textarea', required: false }
      ]
    },
    {
      id: 'promo',
      category: 'marketing',
      icon: 'sparkle',
      fields: [
        { key: 'event', type: 'text' },
        { key: 'offer', type: 'textarea' },
        { key: 'time', type: 'text' },
        { key: 'channel', type: 'select' },
        { key: 'crowd', type: 'text', required: false }
      ]
    }
  ],
  media: [
    {
      id: 'xhs',
      category: 'marketing',
      icon: 'edit',
      fields: [
        { key: 'topic', type: 'text' },
        { key: 'points', type: 'textarea' },
        { key: 'style', type: 'select' },
        { key: 'words', type: 'text', required: false }
      ]
    },
    {
      id: 'mptitle',
      category: 'marketing',
      icon: 'type',
      fields: [
        { key: 'summary', type: 'textarea' },
        { key: 'crowd', type: 'text', required: false },
        { key: 'style', type: 'select' }
      ]
    },
    {
      id: 'live',
      category: 'marketing',
      icon: 'video',
      fields: [
        { key: 'product', type: 'text' },
        { key: 'points', type: 'textarea' },
        { key: 'offer', type: 'text', required: false },
        { key: 'length', type: 'select', def: 1 }
      ]
    },
    {
      id: 'channels',
      category: 'marketing',
      icon: 'video',
      fields: [
        { key: 'topic', type: 'text' },
        { key: 'style', type: 'select' },
        { key: 'length', type: 'select', def: 1 },
        { key: 'points', type: 'textarea' },
        { key: 'audience', type: 'text', required: false }
      ]
    }
  ]
};

// 可选包附带的对话预设（文案在语言包 presets.<id>）
const PACK_PRESET_IDS = { property: ['infosec'], ecommerce: ['ecom'], media: ['creator'] };
const PACK_ICONS = { general: 'doc', property: 'shield', ecommerce: 'cart', media: 'video' };
const OPTIONAL_IDS = Object.keys(PACK_MODEL);

const PACK_TEMPLATES = [].concat(...OPTIONAL_IDS.map((id) => PACK_MODEL[id])).map(build);
const ALL_TEMPLATES = TEMPLATES.concat(PACK_TEMPLATES);

const preset = (id) => localized({ id }, 'presets.' + id, ['name', 'text']);
const PACK_PRESETS = [].concat(...OPTIONAL_IDS.map((id) => PACK_PRESET_IDS[id])).map(preset);
const ALL_PRESETS = PROMPT_PRESETS.concat(PACK_PRESETS);

const pack = (id, templateIds, presetIds, always) =>
  localized({ id, icon: PACK_ICONS[id], always, templateIds, presetIds }, 'packs.' + id, ['name', 'desc']);

const PACKS = [
  pack(
    GENERAL,
    TEMPLATES.map((x) => x.id),
    PROMPT_PRESETS.map((p) => p.id),
    true
  )
].concat(
  OPTIONAL_IDS.map((id) =>
    pack(
      id,
      PACK_MODEL[id].map((x) => x.id),
      PACK_PRESET_IDS[id],
      false
    )
  )
);

const getPack = (id) => PACKS.find((p) => p.id === id) || null;

/**
 * 规整设置里存的可选包：只留认识的 id、去重、按包的固定顺序排列。不是数组（旧数据没有这个字段）时为空。
 * @param {unknown} raw settings.packs
 * @returns {string[]} 已开启的可选包 id
 */
function normalizePackIds(raw) {
  const list = Array.isArray(raw) ? raw : [];
  return OPTIONAL_IDS.filter((id) => list.includes(id));
}

/** 生效的包：通用办公包 + 已开启的可选包 */
const enabledPackIds = (raw) => [GENERAL].concat(normalizePackIds(raw));

// 参数是「生效的包」列表；没传时只有通用办公包
const activeList = (packIds) => (Array.isArray(packIds) && packIds.length ? packIds : [GENERAL]);

/** 某个模板属于哪个包；不认识返回 null */
function packOfTemplate(templateId) {
  const p = PACKS.find((x) => x.templateIds.includes(templateId));
  return p ? p.id : null;
}

/** 某个预设属于哪个包；不认识返回 null */
function packOfPreset(presetId) {
  const p = PACKS.find((x) => x.presetIds.includes(presetId));
  return p ? p.id : null;
}

/** 按 id 取模板（不管所在的包是否开启：已有的草稿、最近使用和收藏仍能打开） */
const getAnyTemplate = (id) => ALL_TEMPLATES.find((x) => x.id === id) || null;

/** 开启的包里的模板，按包的顺序 */
function templatesFor(packIds) {
  const on = activeList(packIds);
  return ALL_TEMPLATES.filter((x) => on.includes(packOfTemplate(x.id)));
}

/** 开启的包里的对话预设，按包的顺序 */
function presetsFor(packIds) {
  const on = activeList(packIds);
  return ALL_PRESETS.filter((x) => on.includes(packOfPreset(x.id)));
}

const isTemplateEnabled = (id, packIds) => activeList(packIds).includes(packOfTemplate(id));

module.exports = {
  GENERAL,
  OPTIONAL_IDS,
  PACKS,
  PACK_TEMPLATES,
  ALL_TEMPLATES,
  PACK_PRESETS,
  ALL_PRESETS,
  getPack,
  normalizePackIds,
  enabledPackIds,
  packOfTemplate,
  packOfPreset,
  getAnyTemplate,
  templatesFor,
  presetsFor,
  isTemplateEnabled
};
