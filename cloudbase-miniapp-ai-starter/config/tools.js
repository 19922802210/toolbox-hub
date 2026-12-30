// 工具箱 11 个工具
const { localized } = require('../utils/i18n');

// 名称和说明按界面语言取词；keywords 中英文都放，搜索不受界面语言影响
const tool = (id, icon, keywords) =>
  localized({ id, icon, keywords, path: `/pages/tools/${id}/index` }, 'tools.' + id, ['name', 'desc']);

const TOOLS = [
  tool('timestamp', 'clock', 'timestamp 时间 epoch unix date'),
  tool('json', 'code', 'json 校验 format minify validate'),
  tool('wordcount', 'type', '字数 统计 word count characters'),
  tool('textlines', 'text', '去重 排序 dedupe sort lines'),
  tool('case', 'type', '大写 小写 驼峰 upper lower camel snake'),
  tool('url', 'link', 'url encode decode 网址 编码'),
  tool('base64', 'lock', 'base64 编码 encode decode'),
  tool('password', 'key', '密码 password random generator'),
  tool('datediff', 'calendar', '日期 天数 date diff days workdays'),
  tool('unit', 'ruler', '单位 换算 unit convert length weight temperature'),
  tool('qrcode', 'qr', '二维码 qr code')
];

module.exports = { TOOLS };
