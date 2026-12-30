// Token 粗略估算：中日韩字符每字 1，其他每 4 个字符 1
const CJK = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uffef\u3000-\u303f]/g;

function estimateTokens(text) {
  const s = String(text || '');
  const cjk = (s.match(CJK) || []).length;
  return cjk + Math.ceil((s.length - cjk) / 4);
}

const estimateMessages = (messages) => (messages || []).reduce((sum, m) => sum + 4 + estimateTokens(m.content), 0);

// 保守估算（用于输入长度保护，宁可高估）：ASCII 字符每 3 个 1，其他字符每个 1（中日韩、emoji、泰文、俄文等，
// 按码点数，emoji 占两个 UTF-16 单元也只算一个字符）；非字符串内容按 JSON 长度算。
// 以前只有 CJK 正则里的字按 1 算，emoji、泰文、扩展 B 区汉字等每 3 个 UTF-16 单元才算 1 个，达不到「宁可高估」
function estimateTokensSafe(content) {
  const s = typeof content === 'string' ? content : JSON.stringify(content || '');
  let ascii = 0;
  let other = 0;
  for (const ch of s) {
    if (ch.charCodeAt(0) < 128) ascii += 1;
    else other += 1;
  }
  return other + Math.ceil(ascii / 3);
}

module.exports = { estimateTokens, estimateMessages, estimateTokensSafe };
