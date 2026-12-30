// 工具箱 19 个工具：前 11 个来自开源模板，后 8 个是综合工具箱新增的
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
  tool('qrcode', 'qr', '二维码 qr code'),
  // 综合工具箱新增
  tool('rmb', 'yuan', '人民币 大写 金额 千分位 rmb amount uppercase chinese'),
  tool('loan', 'percent', '房贷 贷款 月供 利息 等额本息 等额本金 loan mortgage'),
  tool('countdown', 'hourglass', '倒数日 纪念日 生日 countdown anniversary days'),
  tool('diff', 'diff', '文本对比 差异 diff compare text'),
  tool('radix', 'hash', '进制 二进制 十六进制 radix binary hex base'),
  tool('color', 'palette', '颜色 色值 对比度 color hex rgb hsl contrast'),
  tool('regex', 'regex', '正则 表达式 regex regexp pattern'),
  tool('random', 'dice', '随机 抽签 骰子 random draw dice lottery')
];

module.exports = { TOOLS };
