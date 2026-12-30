// 中文语言包：按区域拆在 locales/zh/*.js，这里合并。en.js 的 key 必须与本文件一一对应（单测检查）
module.exports = Object.assign(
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
