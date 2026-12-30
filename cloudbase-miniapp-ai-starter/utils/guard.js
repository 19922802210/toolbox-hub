// 防重复点击（纯函数）

// 前沿触发节流
function throttle(fn, wait = 500, now = Date.now) {
  let last = -Infinity;
  return function (...args) {
    const t = now();
    if (t - last < wait) return undefined;
    last = t;
    return fn.apply(this, args);
  };
}

// 同一个 key 正在执行时，再次调用返回 undefined
function createLocker(onChange) {
  const busy = new Set();
  return function lock(key, asyncFn) {
    if (busy.has(key)) return undefined;
    busy.add(key);
    if (onChange) onChange(key, true);
    const release = () => {
      busy.delete(key);
      if (onChange) onChange(key, false);
    };
    return new Promise((resolve) => resolve(asyncFn())).finally(release);
  };
}

module.exports = { throttle, createLocker };
