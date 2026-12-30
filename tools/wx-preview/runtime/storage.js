/* wx-preview 本地存储：按微信文档模拟 wx.setStorageSync 等接口的行为，只做数据，不碰 DOM，Node 里可以单测。
 * Local storage emulation for wx.*Storage* APIs, following the WeChat docs. Pure data logic, testable in Node.
 *
 * 文档（https://developers.weixin.qq.com/miniprogram/dev/api/storage/wx.setStorageSync.html）：
 *   - 单个 key 最多 1MB，全部数据最多 10MB；超出时写入失败（这里抛错，和真机一样要由调用方 try/catch）
 *   - 只支持原生类型、Date、能用 JSON.stringify 序列化的对象
 *   - 读不存在的 key 返回空字符串
 * 存进去和读出来的都是副本：改返回的对象不会改到存储里。
 * Date 按类型保留（读出来仍是 Date）；对象里嵌套的 Date 按 JSON 规则变成字符串。
 * 大小按 UTF-8 字节数估算，和真机的计算方式可能有出入，只用来让「写满」的分支能在预览里走到。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.__wxStorage = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const KEY_LIMIT = 1024 * 1024;
  const TOTAL_LIMIT = 10 * 1024 * 1024;
  const DATE_TAG = '__wxpDate';

  /** 字符串的 UTF-8 字节数（不依赖 TextEncoder，老环境也能用） */
  function utf8Bytes(s) {
    let n = 0;
    for (let i = 0; i < s.length; i += 1) {
      const c = s.charCodeAt(i);
      if (c < 0x80) n += 1;
      else if (c < 0x800) n += 2;
      else if (c >= 0xd800 && c <= 0xdbff && i + 1 < s.length) {
        n += 4;
        i += 1;
      } else n += 3;
    }
    return n;
  }

  /**
   * 把要存的值变成可以持久化的形式（JSON 文本），不支持的类型直接报错，说明是哪个 key、什么类型。
   * @returns {string}
   */
  function encode(key, value) {
    if (typeof value === 'function' || typeof value === 'symbol' || typeof value === 'bigint') {
      throw new Error(
        `setStorageSync:fail 不支持的数据类型 ${typeof value}（key: ${key}） / unsupported data type ${typeof value} (key: ${key})`
      );
    }
    const wrapped = value instanceof Date ? { [DATE_TAG]: isNaN(value.getTime()) ? null : value.toISOString() } : value;
    let text;
    try {
      text = JSON.stringify(wrapped === undefined ? null : wrapped);
    } catch (e) {
      throw new Error(`setStorageSync:fail 数据无法序列化（key: ${key}）：${e.message} / data cannot be serialized`, {
        cause: e
      });
    }
    return text === undefined ? 'null' : text;
  }

  function decode(text) {
    const v = JSON.parse(text);
    if (v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length === 1 && DATE_TAG in v) {
      return v[DATE_TAG] === null ? new Date(NaN) : new Date(v[DATE_TAG]);
    }
    return v;
  }

  /**
   * 新建一份存储。
   * @param {{texts?: object, values?: object, save?: (texts: object) => void, warn?: (msg: string) => void}} [opts]
   *   texts：之前保存的内容（key → JSON 文本，save 给出的格式）；values：直接给值的预置内容
   *   （URL 的 storage 参数、旧版保存的格式）；save：每次修改后调用，拿到 key → JSON 文本；
   *   save 抛错时只警告一次（例如浏览器的 sessionStorage 写满），内存里的数据照常可用。
   */
  function createStorage(opts) {
    const o = opts || {};
    const warn = o.warn || function () {};
    const items = new Map();
    let total = 0;
    let saveWarned = false;

    const sizeOf = (key, text) => utf8Bytes(key) + utf8Bytes(text);
    const put = (key, text) => {
      const old = items.get(key);
      if (old !== undefined) total -= sizeOf(key, old);
      items.set(key, text);
      total += sizeOf(key, text);
    };
    const save = () => {
      if (!o.save) return;
      try {
        o.save(Object.fromEntries(items));
      } catch (e) {
        if (!saveWarned) {
          saveWarned = true;
          warn(`本地存储没能保存到浏览器（刷新页面后会丢失）：${e.message} / storage could not be persisted`);
        }
      }
    };

    // 坏掉的项跳过并警告，不影响其他 key
    for (const [key, text] of Object.entries(o.texts || {})) {
      try {
        decode(text);
        put(key, text);
      } catch (e) {
        warn(`存储里的「${key}」读不出来，已跳过 / skipped unreadable stored key "${key}"`);
      }
    }
    for (const [key, value] of Object.entries(o.values || {})) {
      try {
        put(key, encode(key, value));
      } catch (e) {
        warn(`预置存储里的「${key}」无法保存，已跳过 / skipped preset key "${key}": ${e.message}`);
      }
    }

    function checkKey(key) {
      if (typeof key !== 'string') {
        throw new Error('setStorageSync:fail parameter error: parameter.key should be String instead of ' + typeof key);
      }
      if (!key) throw new Error('setStorageSync:fail parameter error: parameter.key 不能为空 / should not be empty');
    }

    return {
      KEY_LIMIT,
      TOTAL_LIMIT,
      set(key, value) {
        checkKey(key);
        const text = encode(key, value);
        const bytes = sizeOf(key, text);
        if (bytes > KEY_LIMIT) {
          throw new Error(
            `setStorageSync:fail exceed storage item max length（key: ${key}，约 ${Math.ceil(bytes / 1024)}KB，单个 key 上限 1MB / per-key limit 1MB）`
          );
        }
        const old = items.get(key);
        const next = total - (old === undefined ? 0 : sizeOf(key, old)) + bytes;
        if (next > TOTAL_LIMIT) {
          throw new Error(
            `setStorageSync:fail exceed storage max size（全部数据约 ${Math.ceil(next / 1024)}KB，上限 10MB / total limit 10MB）`
          );
        }
        put(key, text);
        save();
      },
      get(key) {
        const text = items.get(String(key));
        return text === undefined ? '' : decode(text);
      },
      has(key) {
        return items.has(String(key));
      },
      remove(key) {
        const text = items.get(String(key));
        if (text === undefined) return;
        total -= sizeOf(String(key), text);
        items.delete(String(key));
        save();
      },
      clear() {
        items.clear();
        total = 0;
        save();
      },
      info() {
        return { keys: Array.from(items.keys()), currentSize: Math.ceil(total / 1024), limitSize: TOTAL_LIMIT / 1024 };
      },
      /** 整体替换（预览器的 resetStorage 用），值按 set 的规则检查 */
      reset(values) {
        items.clear();
        total = 0;
        for (const [k, v] of Object.entries(values || {})) {
          const text = encode(k, v);
          put(k, text);
        }
        save();
      }
    };
  }

  return { createStorage, utf8Bytes, KEY_LIMIT, TOTAL_LIMIT };
});
