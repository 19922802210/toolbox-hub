// 统一配置读取与演示模式判定
// 优先读取根目录 config.js（真实配置，被 .gitignore 忽略）；
// 读不到时回退到 config.example.js（全是占位符），因此 clone 后不建 config.js 也能编译，并进入演示模式。
// 注意：小程序里 require 不存在的文件会抛错，所以必须 try/catch 包起来。

// 占位符判定：空值、your-xxx、<xxx>、示例/占位字样都视为未配置
const PLACEHOLDER_RE = /^(your[-_ ]|<|xxx|placeholder|example|todo|changeme)|[<>]|here$/i;

/** 判断某个值是否为未配置（空、非字符串或占位符） */
function isPlaceholder(value) {
  if (typeof value !== 'string') return true;
  const s = value.trim();
  return !s || PLACEHOLDER_RE.test(s);
}

/** 默认加载器：先 config.js，再 config.example.js；两者都失败返回空对象 */
function defaultLoad() {
  try {
    return require('../config.js');
  } catch (e) {
    // config.js 不存在：走占位配置
  }
  try {
    return require('../config.example.js');
  } catch (e) {
    return {};
  }
}

/**
 * 创建配置读取器。load 可注入，便于 Node 单测。
 * @param {Function} [load] 返回 {appid, envId} 的函数
 */
function createConfig(load = defaultLoad) {
  const read = () => {
    let cfg;
    try {
      cfg = load();
    } catch (e) {
      cfg = null;
    }
    return cfg && typeof cfg === 'object' ? cfg : {};
  };
  return {
    /** 环境 ID；未配置时返回空串 */
    getEnvId() {
      const id = read().envId;
      return isPlaceholder(id) ? '' : id.trim();
    },
    /** AppID；未配置时返回空串 */
    getAppId() {
      const id = read().appid;
      return isPlaceholder(id) ? '' : id.trim();
    },
    /** 是否演示模式：环境 ID 未配置即为演示模式 */
    isDemo() {
      return isPlaceholder(read().envId);
    }
  };
}

const shared = createConfig();

module.exports = {
  createConfig,
  isPlaceholder,
  getEnvId: shared.getEnvId,
  getAppId: shared.getAppId,
  isDemo: shared.isDemo
};
