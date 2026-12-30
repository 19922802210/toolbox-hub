// AI 对话：系统提示词预设与快捷提问
// 预设 id 会写进设置和会话里，改名可以，改 id 会让旧会话回落到「通用助手」
const { localized } = require('../utils/i18n');

// 名称和提示词按界面语言取词（locales 的 presets / chips 分区）：英文界面发给模型的系统提示词也是英文
const preset = (id) => localized({ id }, 'presets.' + id, ['name', 'text']);
const chip = (id) => localized({ id }, 'chips.' + id, ['label', 'text']);

const PROMPT_PRESETS = ['general', 'office', 'reviewer', 'translator', 'coder'].map(preset);

const CHIPS = ['weekly', 'notice', 'translate', 'title', 'polish', 'summary', 'mail', 'minutes'].map(chip);

const DEFAULT_PROMPT_ID = 'general';

module.exports = { PROMPT_PRESETS, CHIPS, DEFAULT_PROMPT_ID };
