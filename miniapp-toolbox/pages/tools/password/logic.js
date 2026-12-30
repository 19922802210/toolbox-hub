// 随机密码（纯函数）
// 随机源由调用方传入字节数组：页面先 await wx.getRandomValues 取够字节，再交给这里；
// 不可用时用 fallbackBytes（Math.random）并在页面上标注。

const { t } = require('../../../utils/i18n');

const SETS = {
  lower: 'abcdefghijklmnopqrstuvwxyz',
  upper: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
  digit: '0123456789',
  symbol: '!@#$%^&*()-_=+[]{};:,.?'
};
const AMBIGUOUS = /[O0oIl1|]/g;
const MIN_LEN = 4;
const MAX_LEN = 64;

// 需要准备多少随机字节：拒绝采样与洗牌都会消耗，留足余量
function bytesNeeded(length) {
  return Math.max(0, Math.floor(Number(length) || 0)) * 16 + 64;
}

// 降级：用 Math.random 造字节（不是密码学安全的）
function fallbackBytes(n, rnd = Math.random) {
  const out = new Array(n);
  for (let i = 0; i < n; i += 1) out[i] = Math.floor(rnd() * 256);
  return out;
}

// 从字节流里无偏地取 [0, n) 的整数（拒绝采样）
function createPicker(bytes) {
  let idx = 0;
  return function pick(n) {
    const limit = 256 - (256 % n);
    while (idx < bytes.length) {
      const b = bytes[idx];
      idx += 1;
      if (b < limit) return b % n;
    }
    const e = new Error(t('tool_password.errRandom'));
    e.code = 'E_BYTES';
    throw e;
  };
}

// 检查参数，返回人话提示；没问题返回空串
function check(opts) {
  const length = Number(opts && opts.length);
  if (!Number.isInteger(length) || length < MIN_LEN || length > MAX_LEN) {
    return t('tool_password.lengthRange', { min: MIN_LEN, max: MAX_LEN });
  }
  if (!Object.keys(SETS).some((k) => opts[k])) return t('tool_password.pickType');
  return '';
}

// opts: { length, lower, upper, digit, symbol, noAmbiguous }
function generate(opts, bytes) {
  const problem = check(opts);
  if (problem) return { ok: false, message: problem };
  const length = Number(opts.length);
  const groups = Object.keys(SETS)
    .filter((k) => opts[k])
    .map((k) => (opts.noAmbiguous ? SETS[k].replace(AMBIGUOUS, '') : SETS[k]));
  if (!bytes || !bytes.length) return { ok: false, message: t('tool_password.noRandom') };
  const pick = createPicker(bytes);
  try {
    // 每个选中的类型先各取一个，保证至少包含一次
    const chars = groups.map((g) => g[pick(g.length)]);
    const pool = groups.join('');
    while (chars.length < length) chars.push(pool[pick(pool.length)]);
    // Fisher-Yates 洗牌，避免固定位置总是某一类
    for (let i = chars.length - 1; i > 0; i -= 1) {
      const j = pick(i + 1);
      const tmp = chars[i];
      chars[i] = chars[j];
      chars[j] = tmp;
    }
    return {
      ok: true,
      text: chars.join(''),
      poolSize: new Set(pool).size,
      bits: entropyBits(length, new Set(pool).size)
    };
  } catch (e) {
    if (e && e.code === 'E_BYTES') return { ok: false, message: t('tool_password.randomShort') };
    throw e;
  }
}

// 估算熵（比特），仅作强度参考
function entropyBits(length, poolSize) {
  return Math.round(length * Math.log2(poolSize));
}

function strengthLabel(bits) {
  if (bits < 40) return t('tool_password.levelWeak');
  if (bits < 60) return t('tool_password.levelFair');
  if (bits < 80) return t('tool_password.levelGood');
  return t('tool_password.levelStrong');
}

module.exports = { check, SETS, MIN_LEN, MAX_LEN, bytesNeeded, fallbackBytes, generate, entropyBits, strengthLabel };
