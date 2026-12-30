// 内存版存储适配器
const { createStorage } = require('../utils/storage');

function memory() {
  const map = new Map();
  const adapter = {
    get: (k) => (map.has(k) ? JSON.parse(map.get(k)) : ''),
    set: (k, v) => map.set(k, JSON.stringify(v)),
    remove: (k) => map.delete(k),
    keys: () => [...map.keys()]
  };
  return { map, adapter, storage: createStorage(adapter) };
}

module.exports = { memory };
