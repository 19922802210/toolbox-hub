// 首页纯函数：问候、额度概览、入口、最近使用、收藏提示词（不访问 wx，可在 Node 测试）
// 综合工具箱新增：问候称呼、模板包入口、常用工具宫格（utils/prefs）、置顶的倒数日卡片
const { greeting, formatDate, weekday, formatNumber } = require('../../utils/format');
const { TOOLS } = require('../../config/tools');
const packs = require('../../config/template-packs');
const prefs = require('../../utils/prefs');
const countdown = require('../tools/countdown/logic');
const { t } = require('../../utils/i18n');

const getTemplate = packs.getAnyTemplate;

// 主入口：tab 页由 $go 自动用 switchTab
const entry = (id, icon, path) => ({
  id,
  icon,
  path,
  get name() {
    return t('home.entries.' + id);
  }
});
const MAIN_ENTRIES = [
  entry('chat', 'chat', '/pages/chat/index'),
  entry('image', 'image', '/pages/image/index'),
  entry('copy', 'edit', '/pages/copy/index'),
  entry('tools', 'toolbox', '/pages/tools/index')
  // 「我的」在底部 tabBar 里已有，首页不再重复放，四个入口正好一行
];

// 页面里每次现取，保证切换语言后是新文案。enabled：生效的模板包，每个开启的可选包多一个入口，直达文案工坊里的这个包
const mainEntries = (enabled) =>
  MAIN_ENTRIES.map((e) => ({ id: e.id, name: e.name, icon: e.icon, path: e.path })).concat(
    packs
      .normalizePackIds(enabled)
      .map(packs.getPack)
      .map((p) => ({ id: 'pack:' + p.id, name: p.name, icon: p.icon, path: '/pages/copy/index?pack=' + p.id }))
  );

// 11 个工具直达入口
const toolEntries = () => TOOLS.map((x) => ({ id: x.id, name: x.name, icon: x.icon, path: x.path }));

// nickname：设置里的称呼，默认空，只显示「早上好」
function greetingInfo(now = new Date(), nickname = '') {
  const name = prefs.normalizeNickname(nickname);
  const hello = greeting(now);
  return {
    greeting: name ? t('home.greetName', { greeting: hello, name }) : hello,
    dateText: `${formatDate(now.getTime())} ${weekday(now)}`
  };
}

// 额度概览：把 usage.summary() 整形成界面文案，调用次数全是估算时才标全部估算
function overviewFrom(summary) {
  const total = (summary && summary.total) || {};
  const calls = Number(total.calls) || 0;
  const estimated = Number(total.estimatedCalls) || 0;
  return {
    tokens: formatNumber(total.tokens),
    images: Number(total.images) || 0,
    calls,
    note: t('home.note'),
    estimateHint: estimated > 0 ? t('home.estimateHint', { n: estimated }) : ''
  };
}

const RECENT_ICONS = { copy: 'edit', chat: 'chat', image: 'image', tool: 'toolbox' };

// 最近使用的标题：工具和文案模板按当前语言现取，其余用记录里存的标题
function recentTitle(x) {
  const [kind, id] = String(x.key).split(':');
  const item = kind === 'tool' ? TOOLS.find((y) => y.id === id) : kind === 'copy' ? getTemplate(id) : null;
  return (item && item.name) || x.title || x.key;
}

// 最近使用：最多 6 条，按 key 去重、时间倒序。传了 enabled 时，所在模板包已关闭的模板不显示
function recentRows(list, max = 6, enabled) {
  const seen = new Set();
  const rows = [];
  const hidden = (x) => {
    const [kind, id] = String(x.key).split(':');
    return !!enabled && kind === 'copy' && !!getTemplate(id) && !packs.isTemplateEnabled(id, enabled);
  };
  (Array.isArray(list) ? list : [])
    .slice()
    .sort((a, b) => (b.ts || 0) - (a.ts || 0))
    .forEach((x) => {
      if (!x || !x.key || !x.path || seen.has(x.key) || hidden(x)) return;
      seen.add(x.key);
      rows.push({ key: x.key, title: recentTitle(x), path: x.path, icon: RECENT_ICONS[x.type] || 'clock' });
    });
  return rows.slice(0, max);
}

// 收藏提示词入口：prompt 带入对话，image-prompt 带入生图
const PROMPT_TARGET = { prompt: 'chat', 'image-prompt': 'image' };

function promptRows(favs, max = 5) {
  return (Array.isArray(favs) ? favs : [])
    .filter((f) => PROMPT_TARGET[f.type])
    .slice()
    .sort((a, b) => (b.ts || 0) - (a.ts || 0))
    .slice(0, max)
    .map((f) => ({
      id: f.id,
      title: f.title || String(f.content).slice(0, 20),
      text: f.content,
      target: PROMPT_TARGET[f.type],
      targetName: PROMPT_TARGET[f.type] === 'chat' ? t('home.carryChat') : t('home.carryImage')
    }));
}

// 带入目标页的约定对象，目标页 onShow 读取后清空
const pendingFor = (row) => ({ target: row.target, text: row.text });
const targetPath = (row) => (row.target === 'image' ? '/pages/image/index' : '/pages/chat/index');

// 常用工具宫格：设置里固定的工具或模板（最多 8 个），所在模板包关闭的模板暂不显示
const pinRows = (pins, enabled) =>
  prefs.visiblePins(pins, enabled).map((x) => ({ key: x.key, name: x.name, icon: x.icon, path: x.path }));

// 倒数日小卡片：倒数日工具里置顶到首页的条目，最多 3 张
const countdownCards = (raw, now = new Date()) =>
  countdown.homeCards(raw, countdown.todayText(now)).map((x) => ({
    id: x.id,
    title: x.title,
    kind: x.kind,
    label: x.label,
    days: x.days
  }));

module.exports = {
  mainEntries,
  MAIN_ENTRIES,
  toolEntries,
  greetingInfo,
  overviewFrom,
  recentRows,
  promptRows,
  pendingFor,
  targetPath,
  pinRows,
  countdownCards
};
