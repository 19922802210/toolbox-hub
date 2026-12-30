// 语言包合并：把「综合工具箱」的扩展文案叠加到底座文案上。
// 普通对象逐层合并（扩展层的 key 优先），数组和字符串整体替换。
// 这样底座的 locales/<lang>/*.js 保持与开源模板一致，工具箱独有的新增与覆盖都集中在 toolbox-*.js 里。
function isPlain(v) {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

function deepMerge(base, ext) {
  const out = Object.assign({}, base);
  Object.keys(ext).forEach((k) => {
    out[k] = isPlain(out[k]) && isPlain(ext[k]) ? deepMerge(out[k], ext[k]) : ext[k];
  });
  return out;
}

/** 依次合并多层文案，返回新对象，不修改参数 */
function mergeLocale(base, ...layers) {
  return layers.reduce((acc, layer) => deepMerge(acc, layer), base);
}

module.exports = { mergeLocale, deepMerge };
