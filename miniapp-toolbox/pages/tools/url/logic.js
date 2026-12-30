// URL 编解码（纯函数）
// component：encodeURIComponent，适合参数值；full：encodeURI，适合整条网址（保留 : / ? & = # 等）。

const { t } = require('../../../utils/i18n');

function run(text, action, mode) {
  const s = String(text == null ? '' : text);
  if (!s) return { ok: false, message: t('tool_url.empty') };
  const enc = mode === 'full' ? encodeURI : encodeURIComponent;
  const dec = mode === 'full' ? decodeURI : decodeURIComponent;
  try {
    return { ok: true, text: (action === 'decode' ? dec : enc)(s) };
  } catch (e) {
    if (e instanceof URIError || (e && e.name === 'URIError')) {
      return {
        ok: false,
        message: action === 'decode' ? t('tool_url.badEncoding') : t('tool_url.cannotEncode')
      };
    }
    return { ok: false, message: t('tool_url.failed') };
  }
}

module.exports = { run };
