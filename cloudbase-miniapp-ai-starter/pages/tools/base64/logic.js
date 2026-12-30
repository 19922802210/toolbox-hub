// Base64 编解码：UTF-8 安全，直接用 utils/base64（纯函数，不依赖 atob）
const b64 = require('../../../utils/base64');
const { t } = require('../../../utils/i18n');

function run(text, action) {
  const s = String(text == null ? '' : text);
  if (!s.trim()) return { ok: false, message: t('tool_base64.empty') };
  try {
    return { ok: true, text: action === 'decode' ? b64.decode(s) : b64.encode(s) };
  } catch (e) {
    if (e && e.code === 'E_BASE64') return { ok: false, message: t('tool_base64.badBase64') };
    return { ok: false, message: t('tool_base64.badUtf8') };
  }
}

module.exports = { run };
