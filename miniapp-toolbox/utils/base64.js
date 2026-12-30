// UTF-8 安全的 Base64（纯函数，不依赖 atob/TextEncoder）
const TABLE = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function fail() {
  const e = new Error(require('./i18n').t('fmt.base64Invalid'));
  e.code = 'E_BASE64';
  throw e;
}

function encode(str) {
  // 孤立代理项换成 U+FFFD，避免 encodeURIComponent 抛错
  const safe = String(str).replace(
    /[\ud800-\udbff](?![\udc00-\udfff])|([^\ud800-\udbff]|^)[\udc00-\udfff]/g,
    (m, p) => (p || '') + '\ufffd'
  );
  const bin = encodeURIComponent(safe).replace(/%([0-9A-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
  let out = '';
  for (let i = 0; i < bin.length; i += 3) {
    const n = (bin.charCodeAt(i) << 16) | ((bin.charCodeAt(i + 1) || 0) << 8) | (bin.charCodeAt(i + 2) || 0);
    out +=
      TABLE[n >> 18] +
      TABLE[(n >> 12) & 63] +
      (i + 1 < bin.length ? TABLE[(n >> 6) & 63] : '=') +
      (i + 2 < bin.length ? TABLE[n & 63] : '=');
  }
  return out;
}

function decode(b64) {
  let s = String(b64).replace(/\s+/g, '');
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(s) || (s.includes('=') && s.length % 4 !== 0)) fail();
  s = s.replace(/=+$/, '');
  if (s.length % 4 === 1) fail();
  let buf = 0;
  let bits = 0;
  let pct = '';
  for (const ch of s) {
    buf = ((buf << 6) | TABLE.indexOf(ch)) & 0xffffff;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      pct += '%' + ((buf >> bits) & 255).toString(16).padStart(2, '0');
    }
  }
  try {
    return decodeURIComponent(pct);
  } catch (e) {
    return fail();
  }
}

module.exports = { encode, decode };
