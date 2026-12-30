// English locale: split by area in locales/en/*.js and merged here. Keys must match locales/zh.js one to one (checked by a unit test)
module.exports = Object.assign(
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
