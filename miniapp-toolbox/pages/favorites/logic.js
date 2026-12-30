// 收藏页纯函数：类型筛选、行整形、菜单
const { formatDateTime } = require('../../utils/format');
const { t } = require('../../utils/i18n');

const FILTERS = [
  {
    key: 'all',
    get name() {
      return t('favorites.filterAll');
    }
  },
  {
    key: 'prompt',
    get name() {
      return t('favorites.filterPrompt');
    }
  },
  {
    key: 'image-prompt',
    get name() {
      return t('favorites.filterImage');
    }
  },
  {
    key: 'copy',
    get name() {
      return t('favorites.filterCopy');
    }
  }
];
const TYPE_KEYS = {
  prompt: 'favorites.filterPrompt',
  'image-prompt': 'favorites.filterImage',
  copy: 'favorites.filterCopy'
};
// 能带入输入框的类型 → 目标页
const CARRY = {
  prompt: {
    target: 'chat',
    get name() {
      return t('favorites.carryChat');
    },
    path: '/pages/chat/index'
  },
  'image-prompt': {
    target: 'image',
    get name() {
      return t('favorites.carryImage');
    },
    path: '/pages/image/index'
  }
};

const filterRows = (current) => FILTERS.map((f) => ({ key: f.key, name: f.name, selected: f.key === current }));

// 按类型筛选并整形；storage.listFavs 已按时间倒序，这里再保证一次
function toRows(favs, type = 'all') {
  return (Array.isArray(favs) ? favs : [])
    .filter((f) => type === 'all' || f.type === type)
    .slice()
    .sort((a, b) => (b.ts || 0) - (a.ts || 0))
    .map((f) => ({
      id: f.id,
      title: f.title || String(f.content).slice(0, 20),
      content: f.content,
      preview: String(f.content).replace(/\s+/g, ' ').slice(0, 80),
      typeName: TYPE_KEYS[f.type] ? t(TYPE_KEYS[f.type]) : t('favorites.typeOther'),
      canCarry: !!CARRY[f.type],
      carryName: CARRY[f.type] ? CARRY[f.type].name : '',
      carryText: CARRY[f.type] ? t('favorites.carry', { name: CARRY[f.type].name }) : '',
      timeText: formatDateTime(f.ts)
    }));
}

function menuItems(row) {
  const items = [{ key: 'copy', text: t('common.copy'), icon: 'copy' }];
  if (row.canCarry) items.push({ key: 'carry', text: row.carryText, icon: 'send' });
  items.push({ key: 'delete', text: t('common.delete'), icon: 'trash', danger: true });
  return items;
}

// 带入：返回 pendingPrompt 对象与跳转路径，不能带入返回 null
function carryPlan(fav) {
  const c = fav && CARRY[fav.type];
  return c ? { pending: { target: c.target, text: fav.content }, path: c.path } : null;
}

module.exports = { FILTERS, filterRows, toRows, menuItems, carryPlan };
