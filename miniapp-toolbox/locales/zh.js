// 中文语言包：按区域拆在 locales/zh/*.js，这里合并。en.js 的 key 必须与本文件一一对应（单测检查）
// 综合工具箱独有的文案在 zh/toolbox-*.js，按分区叠加到底座文案上（见 locales/merge.js）
const { mergeLocale } = require('./merge');

const base = Object.assign(
  {},
  require('./zh/core'),
  require('./zh/cfg'),
  require('./zh/pages'),
  require('./zh/chat'),
  require('./zh/image'),
  require('./zh/tools'),
  require('./zh/copy'),
  require('./zh/demo')
);

module.exports = mergeLocale(
  base,
  require('./zh/toolbox-tools'),
  require('./zh/toolbox-packs'),
  require('./zh/toolbox-ui'),
  require('./zh/cloud')
);
