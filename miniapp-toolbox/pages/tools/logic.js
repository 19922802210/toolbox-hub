// 工具箱首页与各工具共用的纯函数
const { TOOLS } = require('../../config/tools');

// 按关键词过滤工具：匹配名称、说明、关键词，忽略大小写与首尾空格
function filterTools(keyword, list = TOOLS) {
  const k = String(keyword || '')
    .trim()
    .toLowerCase();
  if (!k) return list.slice();
  return list.filter((x) => [x.name, x.desc, x.keywords, x.id].join(' ').toLowerCase().includes(k));
}

// 进入工具页时写入「最近使用」，首页可直接用 path 跳转
function recentEntry(id, list = TOOLS) {
  const t = list.find((x) => x.id === id);
  if (!t) return null;
  return { key: 'tool:' + t.id, type: 'tool', title: t.name, path: t.path };
}

module.exports = { filterTools, recentEntry };
