// 生图风格词与尺寸
const { localized } = require('../utils/i18n');

// 名称和提示词片段按界面语言取词（locales 的 styles 分区）
const style = (key) => localized({ key }, 'styles.' + key, ['name', 'words']);
const STYLES = ['photo', 'illust', 'poster', 'guofeng', 'cyber', 'water', 'render3d', 'pixel'].map(style);

const SIZES = [
  { ratio: '1:1', size: '1024x1024' },
  { ratio: '3:4', size: '960x1280' },
  { ratio: '4:3', size: '1280x960' },
  { ratio: '9:16', size: '720x1280' },
  { ratio: '16:9', size: '1280x720' }
];

module.exports = { STYLES, SIZES };
