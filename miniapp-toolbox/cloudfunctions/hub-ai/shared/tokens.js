// 云函数共享模块（权威版本在 scripts/cloud-shared/，改完运行 node scripts/sync-cloud-shared.js）。
//
// Token 保守估算与单次输入上限，与小程序端 utils/token.js 的 estimateTokensSafe、
// services/ai-core.js 的 INPUT_TOKEN_LIMIT 保持一致（单测比对）。
// 官方规定生文模型单次输入超过 50k Token 会触发风控暂停使用，这里留出余量取 32k。
'use strict';

const INPUT_TOKEN_LIMIT = 32000;

/**
 * 保守估算（宁可高估）：ASCII 字符每 3 个 1，其他字符（中日韩、emoji、泰文、俄文等）按码点每个 1；
 * 非字符串按 JSON 长度算
 */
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

/** 一组消息的估算 Token（每条另加 4 个格式开销，与小程序端 fitMessages 的口径相同） */
const estimateMessagesSafe = (messages) =>
  (messages || []).reduce((sum, m) => sum + 4 + estimateTokensSafe(m && m.content), 0);

module.exports = { INPUT_TOKEN_LIMIT, estimateTokensSafe, estimateMessagesSafe };
