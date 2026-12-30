// English locale: split by area in locales/en/*.js and merged here. Keys must match locales/zh.js one to one (checked by a unit test)
// Strings that only the All-in-One Toolbox has live in en/toolbox-*.js and are layered on top (see locales/merge.js)
const { mergeLocale } = require('./merge');

const base = Object.assign(
  {},
  require('./en/core'),
  require('./en/cfg'),
  require('./en/pages'),
  require('./en/chat'),
  require('./en/image'),
  require('./en/tools'),
  require('./en/copy'),
  require('./en/demo')
);

module.exports = mergeLocale(
  base,
  require('./en/toolbox-tools'),
  require('./en/toolbox-packs'),
  require('./en/toolbox-ui'),
  require('./en/cloud')
);
