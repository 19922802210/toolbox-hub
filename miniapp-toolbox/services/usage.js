// 本地用量统计（估算值，以云开发控制台为准）
const { storage } = require('../utils/storage');

const zero = () => ({ calls: 0, promptTokens: 0, completionTokens: 0, tokens: 0, images: 0, estimatedCalls: 0 });
const empty = () => ({ v: 1, since: Date.now(), total: zero(), byModel: {} });

function createUsage(store) {
  function record({ model, kind = 'text', promptTokens = 0, completionTokens = 0, estimated = false }) {
    const data = store.get('usage', null) || empty();
    const row = data.byModel[model] || (data.byModel[model] = zero());
    [data.total, row].forEach((t) => {
      t.calls += 1;
      if (kind === 'image') t.images += 1;
      else {
        t.promptTokens += promptTokens;
        t.completionTokens += completionTokens;
        t.tokens += promptTokens + completionTokens;
        if (estimated) t.estimatedCalls += 1;
      }
    });
    return store.set('usage', data);
  }
  function summary() {
    const data = store.get('usage', null) || empty();
    return {
      since: data.since,
      total: Object.assign(zero(), data.total),
      byModel: Object.keys(data.byModel).map((model) => Object.assign({ model }, data.byModel[model]))
    };
  }
  const reset = () => store.remove('usage');
  return { record, summary, reset };
}

module.exports = Object.assign(createUsage(storage), { createUsage });
