// Token 粗略估算：中日韩字符每字 1，其他每 4 个字符 1
const CJK = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uffef\u3000-\u303f]/g;

function estimateTokens(text) {
  const s = String(text || '');
  const cjk = (s.match(CJK) || []).length;
  return cjk + Math.ceil((s.length - cjk) / 4);
}

const estimateMessages = (messages) => (messages || []).reduce((sum, m) => sum + 4 + estimateTokens(m.content), 0);

// 保守估算（用于输入长度保护，宁可高估）：中日韩字符每字 1，其他每 3 个字符 1；非字符串内容按 JSON 长度算
function estimateTokensSafe(content) {
  const s = typeof content === 'string' ? content : JSON.stringify(content || '');
  const cjk = (s.match(CJK) || []).length;
  return cjk + Math.ceil((s.length - cjk) / 3);
}

module.exports = { estimateTokens, estimateMessages, estimateTokensSafe };
